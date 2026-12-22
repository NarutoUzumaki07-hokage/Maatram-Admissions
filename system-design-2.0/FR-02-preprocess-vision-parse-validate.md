# FR-02 — Preprocess, Cloudflare Workers AI Vision Extraction, Parse & Validate

## 1. Functional Requirement
Check each downloaded file's type, dimensions, aspect ratio, orientation, and readability; extract all document fields and subject marks; parse and normalize them against the submitted application; record confidence scores, extracted page evidence, mismatches, missing fields, and unreadable/wrong-document flags in PostgreSQL.

---

## 2. Implementation Plan (System Design 2.0)

> **Status in 2.0:**
> - **Preprocessor (`services/preprocessor.py`):** **Updated to match Cloudflare Vision Worker's Pre-Processing Contract.** Uses `pymupdf` / `PIL` on Python Server B (never inside Cloudflare Worker!) to convert PDFs into individual RGB JPEG pages, EXIF-transpose, resize to **1024px–1280px** on the longest edge (JPEG quality ~80%), verify blur/dimensions/aspect ratio and `< 2 MB` base64 size, and encode as `data:image/jpeg;base64,...`. **No binary thresholding (`adaptiveThreshold`).**
> - **Cloudflare Workers AI Vision (`services/vision_client.py` + `applicant-ocr-worker`):** **Replaces `RapidOCR` (`services/recognition.py`) completely.** Sends `1..5` preprocessed page data URLs per batch to `POST /api/extract` running `@cf/meta/llama-3.2-11b-vision-instruct` (`temperature: 0`, `max_tokens: 250`, `Promise.allSettled()`, `~20–27 Neurons/image`).
> - **Parser & Validator (`services/parser.py`, `services/validation.py`):** **Adapted for Vision JSON.** Maps Worker responses (`status: "success" | "parse_error"`, `confidence: "high" | "medium" | "low"` → `95.0 | 82.0 | 55.0`), masks any `id_number` to `last4`, strips honorifics (`Selvan`/`Thiru`), normalizes caste codes (`Backward Class → BC`) and dates (`DD-MM-YYYY → YYYY-MM-DD`), verifies 10th/12th subject sums and ranges, and writes `ocr_pages` + `checks`.

### Processing Flow per Claimed Job (`processing_step = 'ocr'`)
1. Python worker claims a queued `processing_step = 'ocr'` job (`FOR UPDATE OF j SKIP LOCKED`), increments `ocr_attempts`, and starts lease renewal (`renew()`).
2. **Preprocess:** `prepare_for_vision(path)` converts pages `1..N` (`<= 30`) into upright `1024–1280px` RGB JPEG Data URLs (`< 2 MB` each) + optional embedded PDF layout hints (`hints`).
3. **Cloudflare Vision Batch (`<= 5` pages/call):** Calls `POST {CLOUDFLARE_OCR_WORKER_URL}/api/extract` with `X-API-Key`.
   - If HTTP `429` (`DAILY_FREE_QUOTA_EXCEEDED`, `reset_utc: "00:00 UTC"`): re-queue job with backoff (`ready_at`) without marking the document invalid or exhausting attempts prematurely.
   - If an item returns `status: "parse_error"`: emit `('page', 'unreadable', ...)` or retry up to max attempts.
4. **Parse & Normalize (`services/parser.py`):**
   - Maps `data.document_type` → canonical layout (`aadhaar`, `marks10`, `marks12`, `community_certificate`, `income_certificate`, `unknown`).
   - Masks `id_number` (`XXXX-XXXX-1234`) so only `last4` (`1234`) is ever retained.
   - Converts `"high"` → `95.0`, `"medium"` → `82.0`, `"low"` → `55.0`.
5. **Validate (`services/validation.py`):** Compares parsed fields against `expectations(cur, app, kind)` (`applications`, `academics`, `subject_marks`) and produces `match`, `low_confidence` (`< 90` field or `< 80` page), `mismatch`, `missing_in_ocr`, `missing_in_form`, `invalid_sum_or_range`, `wrong_or_unknown`, `unverified_subject_order`.
6. **Commit Atomically:** Locks `applications`, inserts `ocr_pages` (`redacted_detections = '[]'`, `extracted_fields = <JSON>`) and `checks`, confirms `marks12` total if all checks pass, marks `jobs.state = 'done'` + `work_files.cleanup_ready = true`, and updates `applications.ocr_state`.

---

## 3. API Design

### A. Outgoing Batch Call (Python Server B → Cloudflare Worker)

- **Endpoint:** `POST {CLOUDFLARE_OCR_WORKER_URL}/api/extract`
- **Headers:**
  - `Content-Type: application/json`
  - `X-API-Key: <API_SECRET>`
- **Request Body (`1..5` pages):**
```json
{
  "applicant_id": "42",
  "documents": [
    {
      "doc_id": "101_p1",
      "doc_kind": "aadhaar",
      "image_data_url": "data:image/jpeg;base64,/9j/4AAQ..."
    }
  ]
}
```
- **Response (`200 OK`):**
```json
{
  "applicant_id": "42",
  "processed_count": 1,
  "elapsed_ms": 2340,
  "results": [
    {
      "doc_id": "101_p1",
      "status": "success",
      "data": {
        "document_type": "ID Card",
        "full_name": "BALAJI S",
        "date_of_birth": "11-04-2007",
        "id_number": "XXXX-XXXX-6017",
        "issue_date": "08-12-2015",
        "confidence": "high"
      }
    }
  ]
}
```
- **Quota Exhausted Response (`429 Too Many Requests`):**
```json
{
  "error": "DAILY_FREE_QUOTA_EXCEEDED",
  "reset_utc": "00:00 UTC"
}
```

### B. Read Evidence API (Next.js Server A → Browser)

- **Endpoint:** `GET /api/v1/applications/{application_id}` *(and `/api/dashboard`)*
- Returns `documents[].ocr_pages` (`page`, `layout`, `confidence`, `extracted_fields`) and `checks[]` (`field_path`, `result`, `form_value`, `extracted_value`, `confidence`, `severity`).

---

## 4. Database Tables & Exact Fields

| Table | Exact Columns Used |
|---|---|
| `applications` | `id`, `full_name`, `date_of_birth`, `aadhaar_last4`, `community`, `annual_family_income`, `ocr_state`, `review_state`, `confirmed_total`, `total_source`, `version`, `archived_at` |
| `academics` | `application_id`, `grade`, `reported_total`, `maximum_marks` |
| `subject_marks` | `application_id`, `grade`, `subject_slot`, `reported_mark` |
| `documents` | `id`, `application_id`, `kind`, `drive_revision`, `availability` |
| `jobs` | `id`, `application_id`, `document_id`, `state`, `processing_step`, `attempts`, `ocr_attempts`, `ready_at`, `lease_until`, `finished_at`, `error_code` |
| `work_files` | `job_id`, `attempt`, `host_id`, `cleanup_ready`, `released_at` |
| `ocr_pages` | `job_id`, `page`, `layout`, `confidence`, `redacted_detections` (`'[]'::jsonb`), `extracted_fields` (JSONB) |
| `checks` | `application_id`, `job_id`, `page`, `field_path`, `result`, `confidence`, `bbox` (`NULL` for VLM), `form_value`, `extracted_value`, `severity` |

---

## 5. Supporting SQL Queries

```sql
-- 1. Claim next Vision/OCR job (database/sql/ocr.sql)
SELECT j.id, j.application_id, j.document_id, d.kind, d.drive_revision, j.attempts, j.ocr_attempts
FROM jobs j
JOIN documents d ON d.id = j.document_id
JOIN applications a ON a.id = j.application_id
JOIN work_files w ON w.job_id = j.id AND w.attempt = j.attempts
WHERE w.host_id = %s
  AND NOT w.cleanup_ready
  AND a.archived_at IS NULL
  AND a.review_state = 'pending'
  AND j.processing_step = 'ocr'
  AND ((j.state = 'queued' AND ready_at <= now()) OR (j.state = 'running' AND lease_until < now()))
ORDER BY ready_at, j.id
LIMIT 1
FOR UPDATE OF j SKIP LOCKED;

-- 2. Re-queue on transient error or 429 DAILY_FREE_QUOTA_EXCEEDED
UPDATE jobs
SET state = 'queued', lease_until = NULL, error_code = %s, ready_at = now() + %s * interval '1 second'
WHERE id = %s;

-- 3. Load expected application/academic values for validation
SELECT full_name, date_of_birth, aadhaar_last4, community, annual_family_income
FROM applications WHERE id = %s;

SELECT reported_total, maximum_marks FROM academics WHERE application_id = %s AND grade = %s;
SELECT subject_slot, reported_mark FROM subject_marks WHERE application_id = %s AND grade = %s;

-- 4. Persist Vision page JSON and comparison checks atomically
INSERT INTO ocr_pages (job_id, page, layout, confidence, redacted_detections, extracted_fields)
VALUES %s;

INSERT INTO checks (application_id, job_id, page, field_path, result, confidence, bbox, form_value, extracted_value, severity)
VALUES %s;

-- 5. Recompute aggregate ocr_state (database/sql/jobs.sql)
UPDATE applications SET ocr_state = CASE
  WHEN EXISTS (SELECT FROM jobs WHERE application_id = %s AND state IN ('queued','running')) THEN 'processing'
  WHEN EXISTS (SELECT FROM checks WHERE application_id = %s AND severity <> 'none' AND resolved_at IS NULL)
    OR EXISTS (SELECT FROM documents WHERE application_id = %s AND availability <> 'available')
    OR confirmed_total IS NULL THEN 'flagged'
  ELSE 'successful'
END
WHERE id = %s
RETURNING ocr_state;
```
