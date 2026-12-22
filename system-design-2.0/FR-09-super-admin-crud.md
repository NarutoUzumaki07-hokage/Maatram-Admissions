# FR-09 — Super Admin Authenticated CRUD & Controlled Reopen

## 1. Functional Requirement
Next.js (`Server A`) provides authenticated Super Admin Create, Read, Update, and Delete (soft archive via `archived_at`) operations over applications stored in PostgreSQL. Every write must be attributable to an authenticated session actor, protect against concurrent edits via `X-Application-Version`, preserve audit history, and re-trigger validation when form values or document links change.

---

## 2. Implementation Plan (System Design 2.0)

1. **Authentication & Security:**
   - All `/api/v1/*` routes enforce a same-origin `HttpOnly`, `Secure`, `SameSite=Lax` Super Admin session cookie and validate `Origin` + `X-CSRF-Token` on mutations. Actor identity comes from the server session—never from client request bodies.
2. **Create (`POST /api/v1/applications`):**
   - Allows manual Super Admin intake using a deterministic `source_key` derived from an idempotency UUID (`admin:<uuid>`).
   - Inserts `applications`, `academics`, `subject_marks`, all 4 required `documents` slots (plus optional `income_certificate`), queued `jobs`, and `events`/`sheet_exports`.
3. **Update / Correction (`PATCH /api/v1/applications/{id}`):**
   - Applies partial profile updates, grade mark-list replacements, or document link replacements under `FOR UPDATE` + `X-Application-Version`.
   - If already decided (`approved_at IS NOT NULL` or `review_state = 'rejected'`), requires `reopen: true` + `reason`, which clears `approved_at`, `approved_by`, resets `review_state = 'pending'`, supersedes stale checks, and queues fresh Cloudflare Vision jobs for affected documents.
4. **Archive (`DELETE /api/v1/applications/{id}`):**
   - Rejects with `409 JOB_ACTIVE` if any document job is `queued` or `running`.
   - Sets `applications.archived_at = now()`, increments `version`, writes an `'archived'` event + `sheet_exports` row, and excludes archived rows from `verification_queue`.

---

## 3. API Design

### A. Manual Application Create (`POST /api/v1/applications`)

- **Request Headers:** `X-CSRF-Token: <token>`, `Content-Type: application/json`
- **Request Body:**
```json
{
  "request_id": "550e8400-e29b-41d4-a716-446655440000",
  "personal": { "full_name": "Balaji S", "date_of_birth": "2007-04-11", "aadhaar_last4": "6017", "mobile": "9345520768", "email": "balaji@example.com", "community": "BC" },
  "address": { "district": "Virudhunagar", "state": "Tamil Nadu", "pincode": "626124" },
  "preferred_stream": "Engineering",
  "academics": [
    { "grade": 10, "reported_total": 441, "maximum_marks": 500, "subjects": { "Tamil": 89, "English": 94, "Mathematics": 73, "Science": 92, "Social_Science": 93 } },
    { "grade": 12, "reported_total": 560, "maximum_marks": 600, "subjects": { "Tamil": 95, "English": 87, "Physics": 97, "Chemistry": 96, "Computer_Science": 98, "Mathematics": 87 } }
  ],
  "documents": [
    { "kind": "aadhaar", "drive_file_id": "..." },
    { "kind": "marks10", "drive_file_id": "..." },
    { "kind": "marks12", "drive_file_id": "..." },
    { "kind": "community_certificate", "drive_file_id": "..." }
  ]
}
```
- **Response:** `201 Created` (or `200 OK` on idempotent retry with same `request_id`).

### B. Edit / Correct Application (`PATCH /api/v1/applications/{application_id}`)

- **Request Headers:** `X-Application-Version: <bigint>`, `X-CSRF-Token: <token>`
- **Request Body:**
```json
{
  "reopen": false,
  "reason": "Corrected spelling of father name per student request.",
  "personal": { "father_name": "Senthilvel N" }
}
```
- **Response (`200 OK`):** Updated application summary + incremented `version`.

### C. Soft Archive (`DELETE /api/v1/applications/{application_id}`)

- **Request Headers:** `X-Application-Version: <bigint>`, `X-CSRF-Token: <token>`
- **Response:** `204 No Content` (history preserved in `events`).

---

## 4. Database Tables & Exact Fields

| Table | Exact Columns Used |
|---|---|
| `applications` | `id`, `source_key`, `submitted_at`, all profile columns, `ocr_state`, `review_state`, `approved_by`, `approved_at`, `confirmed_total`, `total_source`, `version`, `archived_at` |
| `academics` | `application_id`, `grade`, `school`, `board`, `passing_year`, `register_number`, `subject_group`, `reported_total`, `maximum_marks`, `percentage` |
| `subject_marks` | `application_id`, `grade`, `subject_slot`, `reported_mark` |
| `documents` | `id`, `application_id`, `kind`, `slot`, `drive_file_id`, `drive_revision`, `availability` |
| `jobs` | `id`, `application_id`, `document_id`, `state`, `processing_step` |
| `checks` | `application_id`, `field_path`, `resolved_by`, `resolved_at`, `resolution` |
| `events` | `application_id`, `actor`, `action`, `reason`, `details` |
| `sheet_exports` | `application_id`, `version` |

---

## 5. Supporting SQL Queries

```sql
-- 1. Lock application & check version before update/archive
SELECT id, version, review_state, approved_at
FROM applications
WHERE id = $1 AND archived_at IS NULL
FOR UPDATE;

-- 2. Controlled reopen when editing a previously decided record
UPDATE applications
SET review_state = 'pending',
    approved_by = NULL,
    approved_at = NULL,
    confirmed_total = CASE WHEN $2::boolean THEN NULL ELSE confirmed_total END,
    total_source = CASE WHEN $2::boolean THEN NULL ELSE total_source END,
    ocr_state = 'processing',
    version = version + 1
WHERE id = $1
RETURNING version;

-- 3. Soft archive (only when no active jobs exist)
UPDATE applications
SET archived_at = now(),
    version = version + 1
WHERE id = $1
  AND version = $2
  AND archived_at IS NULL
  AND NOT EXISTS (SELECT FROM jobs WHERE application_id = $1 AND state IN ('queued', 'running'))
RETURNING id, archived_at, version;

-- 4. Supersede stale checks on edited fields/documents
UPDATE checks
SET resolved_by = $1,
    resolved_at = now(),
    resolution = 'superseded_by_admin_edit'
WHERE application_id = $2 AND resolved_at IS NULL AND field_path LIKE $3;
```
