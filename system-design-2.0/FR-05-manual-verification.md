# FR-05 — Manual Verification, Evidence Inspection & Issue Resolution

## 1. Functional Requirement
Flag applications whenever a required document is missing, unreadable, wrong-type, below confidence thresholds, or has field/mark mismatches. Present submitted form data, original document preview, Cloudflare Vision extracted JSON, and open issues side-by-side to the Super Admin. Allow the Super Admin to resolve individual checks (recording reviewer, choice, reason, and timestamp) or retry failed extraction before deciding advancement.

---

## 2. Implementation Plan (System Design 2.0)

1. **Automated Flagging (`FR-02`):**
   - Any non-`'none'` severity row in `checks` where `resolved_at IS NULL`, any `documents.availability <> 'available'`, or `confirmed_total IS NULL` keeps `applications.ocr_state = 'flagged'` and places the record in `verification_queue.queue = 'manual_verification'`.
2. **Side-by-Side Inspection (`Server A`):**
   - Super Admin views `ApplicantResumeModal` (`OCR-results` & `All-details` tabs) with the authenticated document viewer (`GET /api/v1/applications/{id}/documents/{docId}/pages/{page}` or `/api/dashboard/document`) alongside Vision `extracted_fields` and `checks`.
3. **Resolving Issues (`PUT /checks/{checkId}/resolution`):**
   - Resolving one check records `resolved_by`, `resolved_at = now()`, `resolution`, increments `applications.version`, writes an `events` audit entry, and enqueues `sheet_exports`.
   - Resolving one of two issues leaves the second issue open; resolving all issues does **not** automatically approve the application (explicit approval under `FR-08` is still required).
4. **Retrying Failed Extraction (`POST /documents/{docId}/retries`):**
   - If a Drive download or Cloudflare Vision job failed (`jobs.state = 'failed'`), Server A can re-queue a new `jobs` row (or reset the failed job) for Server B to pick up.

---

## 3. API Design

### A. Resolve Single Check

- **Endpoint:** `PUT /api/v1/applications/{application_id}/checks/{check_id}/resolution`
- **Request Headers:** `X-Application-Version: <bigint>`, `X-CSRF-Token: <token>`
- **Request Body:**
```json
{
  "choice": "accept_document",
  "reason": "Verified student name directly from the original certificate."
}
```
*(Allowed `choice`: `"accept_form"` | `"accept_document"` | `"verified_manually"`)*
- **Response (`200 OK`):**
```json
{
  "check_id": "81",
  "resolved_by": "super_admin@maatram.org",
  "resolved_at": "2026-12-18T12:40:00Z",
  "resolution": "accept_document: Verified student name directly from the original certificate.",
  "remaining_open_checks": 1,
  "ocr_state": "flagged",
  "queue": "manual_verification",
  "version": "9"
}
```

### B. Retry Failed Document Job

- **Endpoint:** `POST /api/v1/applications/{application_id}/documents/{document_id}/retries`
- **Request Headers:** `X-Application-Version: <bigint>`, `X-CSRF-Token: <token>`
- **Response (`202 Accepted`):**
```json
{
  "job_id": "204",
  "document_id": "102",
  "state": "queued",
  "processing_step": "fetch",
  "version": "10"
}
```

### C. Authenticated Document Preview

- **Endpoint:** `GET /api/v1/applications/{application_id}/documents/{document_id}/pages/{page}` *(and `/api/dashboard/document?applicationId=...&documentId=...`)*
- **Response (`200 OK`):** Binary PDF or PNG/JPEG image (`Cache-Control: private, no-store`), or `422 EVIDENCE_UNAVAILABLE` if unavailable.

---

## 4. Database Tables & Exact Fields

| Table | Exact Columns Used |
|---|---|
| `checks` | `id`, `application_id`, `job_id`, `page`, `field_path`, `result`, `form_value`, `extracted_value`, `confidence`, `severity`, `resolved_by`, `resolved_at`, `resolution` |
| `applications` | `id`, `ocr_state`, `confirmed_total`, `version`, `archived_at` |
| `documents` | `id`, `application_id`, `kind`, `availability`, `drive_file_id`, `drive_revision` |
| `jobs` | `id`, `application_id`, `document_id`, `state`, `processing_step`, `ready_at`, `error_code` |
| `ocr_pages` | `job_id`, `page`, `layout`, `confidence`, `extracted_fields` |
| `events` | `application_id`, `actor`, `action`, `reason`, `details`, `occurred_at` |
| `sheet_exports` | `application_id`, `version` |

---

## 5. Supporting SQL Queries

```sql
-- 1. Lock application with optimistic version check
SELECT id, version, review_state, confirmed_total
FROM applications
WHERE id = $1 AND version = $2 AND archived_at IS NULL
FOR UPDATE;

-- 2. Resolve a single check belonging to the application
UPDATE checks
SET resolved_by = $1,
    resolved_at = now(),
    resolution = $2
WHERE id = $3 AND application_id = $4 AND resolved_at IS NULL
RETURNING id, field_path, resolved_at;

-- 3. Re-evaluate ocr_state after resolution
UPDATE applications
SET ocr_state = CASE
      WHEN EXISTS (SELECT FROM jobs WHERE application_id = $1 AND state IN ('queued','running')) THEN 'processing'
      WHEN EXISTS (SELECT FROM checks WHERE application_id = $1 AND severity <> 'none' AND resolved_at IS NULL)
        OR EXISTS (SELECT FROM documents WHERE application_id = $1 AND availability <> 'available')
        OR confirmed_total IS NULL THEN 'flagged'
      ELSE 'successful'
    END,
    version = version + 1
WHERE id = $1
RETURNING ocr_state, version;

-- 4. Queue a retry for a failed document job (when no active job exists)
INSERT INTO jobs (application_id, document_id, state, processing_step, ready_at)
SELECT $1, d.id, 'queued',
       CASE WHEN d.availability = 'available' THEN 'ocr' ELSE 'fetch' END,
       now()
FROM documents d
WHERE d.id = $2 AND d.application_id = $1 AND d.drive_file_id IS NOT NULL
RETURNING id, state, processing_step;

-- 5. Record audit event and export intent in same transaction
INSERT INTO events (application_id, actor, action, reason, details)
VALUES ($1, $2, 'check_resolved', $3, $4::jsonb);

INSERT INTO sheet_exports (application_id, version) VALUES ($1, $2);
```
