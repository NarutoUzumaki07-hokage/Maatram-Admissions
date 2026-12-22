# FR-01 — Fetch Applicant Submissions & Linked Drive Documents

## 1. Functional Requirement
Server B (`ocr-backend`) polls Google Sheets for newly submitted Google Form rows, persists the application and academic records into PostgreSQL before any document vision/OCR runs, and downloads each linked Google Drive document through the Drive API with revision and checksum verification. Duplicate polls of the same submission must produce exactly one application, and a download failure on one document must leave the application visible in the dashboard.

---

## 2. Implementation Plan (System Design 2.0)

> **Status in 2.0:** **Unchanged.** The existing Importer (`services/importer.py`) and Fetcher/Downloader (`services/fetcher.py`) remain intact.

1. **Scheduled Sheet Intake (`import` worker, every 30s):**
   - Reads the configured Google Sheet (`SPREADSHEET_ID` / `SHEET_NAME`) using Google Sheets API (`spreadsheets.readonly`).
   - Validates the exact column order (`RESPONSE_HEADERS` / `headers.json`) and computes deterministic `source_key` + `submission_hash` (SHA-256).
   - Inside a single DB transaction per row:
     - Inserts `applications`, `academics` (Grade 10 & Grade 12), `subject_marks`, `documents` (`marks10`, `marks12`, `aadhaar`, `community_certificate`, optional `income_certificate`), queued `jobs` (`processing_step='fetch'`), any import-time `checks`, an `'imported'` `events` row, and a `sheet_exports` outbox row.
2. **Drive Downloader (`fetch` workers, 5 parallel processes):**
   - Claims one `processing_step='fetch'` job with `FOR UPDATE OF j SKIP LOCKED` and renews its 5-minute `lease_until` while downloading.
   - Calls Google Drive API (`v3/files/{fileId}`) for metadata (`size`, `md5Checksum`, `headRevisionId`), streams bytes up to `15 MiB` into `var/ocr/{application_id}/{job_id}/{attempt}/download.part`, verifies byte size + MD5 + PDF/image structure (`pymupdf` / `PIL`), and atomically renames to `original`.
   - On success, updates `documents.availability = 'available'`, `documents.drive_revision`, and advances the job (`state='queued'`, `processing_step='ocr'`).
   - On failure (`403`, `404`, invalid file, transient network error), marks `documents.availability` (`denied`, `missing`, `invalid`, or `pending` for retry with backoff) and writes a `checks` row without hiding the application.

---

## 3. API Design

### A. Outgoing External APIs (Server B → Google)

| Interface | Method & Endpoint | Request / Params | Response Fields Used |
|---|---|---|---|
| **Google Sheets Read** | `GET https://sheets.googleapis.com/v4/spreadsheets/{spreadsheetId}/values/{range}` | `Authorization: Bearer <Google OAuth>`, `range="'Form Responses 1'!A:BI"` | `values: string[][]` |
| **Drive File Metadata** | `GET https://www.googleapis.com/drive/v3/files/{fileId}` | `fields=size,md5Checksum,headRevisionId&supportsAllDrives=true` | `size`, `md5Checksum`, `headRevisionId` |
| **Drive Media Download** | `GET https://www.googleapis.com/drive/v3/files/{fileId}` | `alt=media&supportsAllDrives=true` | Binary stream (PDF / PNG / JPEG / WEBP, `<= 15 MiB`) |

### B. Read Visibility on Server A (`Next.js`)

**`GET /api/v1/applications?queue=processing`** (or `GET /api/dashboard`)

- **Request Headers:** Cookie session (`HttpOnly`, `SameSite=Lax`) or `Authorization: Bearer <DASHBOARD_ACCESS_CODE>`
- **Response (`200 OK`):**
```json
{
  "items": [
    {
      "id": "42",
      "full_name": "Balaji S",
      "preferred_stream": "Engineering",
      "district": "Virudhunagar",
      "queue": "processing",
      "ocr_state": "processing",
      "stage": "verification",
      "documents": [
        { "id": "101", "kind": "aadhaar", "availability": "available", "state": "queued" },
        { "id": "102", "kind": "marks12", "availability": "missing", "state": "failed" }
      ],
      "imported_at": "2026-12-18T04:30:00Z"
    }
  ],
  "next_cursor": null
}
```

---

## 4. Database Tables & Exact Fields

| Table | Exact Columns Used |
|---|---|
| `applications` | `id`, `source_key` (unique), `submission_hash`, `submitted_at`, `received_at`, `full_name`, `date_of_birth`, `aadhaar_last4`, `mobile`, `email`, `nationality`, `community`, `gender`, `blood_group`, `father_name`, `father_occupation`, `father_mobile`, `mother_name`, `mother_occupation`, `mother_mobile`, `guardian_details`, `annual_family_income`, `has_siblings`, `sibling_count`, `sibling_details`, `street`, `village_town`, `district`, `state`, `pincode`, `same_address`, `permanent_address`, `preferred_stream`, `ocr_state`, `version` |
| `academics` | `application_id`, `grade`, `school`, `board`, `passing_year`, `register_number`, `subject_group`, `reported_total`, `maximum_marks`, `percentage` |
| `subject_marks` | `application_id`, `grade`, `subject_slot`, `reported_mark` |
| `documents` | `id`, `application_id`, `kind`, `slot`, `drive_file_id`, `drive_revision`, `availability` |
| `jobs` | `id`, `application_id`, `document_id`, `state`, `processing_step`, `attempts`, `ready_at`, `lease_until`, `finished_at`, `error_code` |
| `work_files` | `job_id`, `attempt`, `host_id`, `cleanup_ready`, `released_at` |
| `checks` | `application_id`, `job_id`, `field_path`, `result`, `severity` |
| `events` | `application_id`, `actor`, `action`, `details`, `reason`, `occurred_at` |
| `sheet_exports` | `application_id`, `version` |

---

## 5. Supporting SQL Queries

```sql
-- 1. Idempotent application intake (database/sql/importer.sql)
INSERT INTO applications (
  source_key, submission_hash, submitted_at, full_name, date_of_birth, aadhaar_last4, mobile, email,
  nationality, community, gender, blood_group, father_name, father_occupation,
  father_mobile, mother_name, mother_occupation, mother_mobile, guardian_details,
  annual_family_income, has_siblings, sibling_count, sibling_details, street,
  village_town, district, state, pincode, same_address, permanent_address, preferred_stream
) VALUES (%s, ..., %s)
ON CONFLICT (source_key) DO NOTHING
RETURNING id;

-- 2. Insert academics, subject_marks, documents, and initial fetch jobs
INSERT INTO academics (application_id, grade, school, board, passing_year, register_number, subject_group, reported_total, maximum_marks, percentage)
VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s);

INSERT INTO subject_marks VALUES (%s, %s, %s, %s);

INSERT INTO documents (application_id, kind, slot, drive_file_id, availability)
VALUES (%s, %s, %s, %s, %s) RETURNING id;

INSERT INTO jobs (application_id, document_id) VALUES (%s, %s);

-- 3. Claim next Drive download job safely (database/sql/fetcher.sql)
SELECT j.id, j.application_id, j.document_id, d.drive_file_id, j.attempts
FROM jobs j
JOIN documents d ON (d.id, d.application_id) = (j.document_id, j.application_id)
JOIN applications a ON a.id = j.application_id
WHERE a.archived_at IS NULL
  AND a.review_state = 'pending'
  AND processing_step = 'fetch'
  AND ((j.state = 'queued' AND ready_at <= now()) OR (j.state = 'running' AND lease_until < now()))
ORDER BY ready_at, j.id
LIMIT 1
FOR UPDATE OF j SKIP LOCKED;

-- 4. Mark download ready and advance job to Vision/OCR step
UPDATE documents
SET availability = %s, drive_revision = %s
WHERE id = %s AND application_id = %s AND drive_file_id = %s;

UPDATE jobs
SET state = 'queued', processing_step = 'ocr', lease_until = NULL, error_code = NULL, ready_at = now()
WHERE id = %s;
```
