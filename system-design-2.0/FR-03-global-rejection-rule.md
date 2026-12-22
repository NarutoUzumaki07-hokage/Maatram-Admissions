# FR-03 — Global Rejection Rule (`12th Confirmed Total < 490`)

## 1. Functional Requirement
Any application whose confirmed Class 12 marksheet total is strictly below `490` (`confirmed_total < 490`) is globally rejected. A score of exactly `490` is **not** rejected by this rule (`< 490`, never `<= 490`). Globally rejected applications cannot advance to `tele_verification_ready` / `all_clear` and must remain visible in the Super Admin dashboard's dedicated queue.

---

## 2. Implementation Plan (System Design 2.0)

1. **Automated Confirmation Path (`FR-02` Vision + Validation):**
   - When the `marks12` document has `count_sheets = 1` and **every** `marks12.*` check passes (`result = 'match'`, subject sum == total, confidence thresholds met), Server B writes `confirmed_total = expected.total` and `total_source = 'matched_marksheet'`.
   - If any check disagrees (e.g., Form says `510` and Cloudflare Vision reads `480`), `confirmed_total` remains `NULL` until the Super Admin inspects the original marksheet.
2. **Manual Confirmation Path (`FR-05` / Server A):**
   - Super Admin inspects the marksheet and calls `PUT /api/v1/applications/{application_id}/confirmed-total` with `{ confirmed_total, reason }`.
   - Server A sets `confirmed_total` and `total_source = 'admin_marksheet'` inside an optimistic-locked transaction (`X-Application-Version`).
3. **Database-Enforced Rule (`applications.eligibility` + `verification_queue` + `CHECK` constraint):**
   - PostgreSQL automatically computes `eligibility` as a `GENERATED ALWAYS AS` column:
     - `NULL` → `'unresolved'`
     - `< 490` → `'globally_rejected'`
     - `>= 490` → `'meets_cutoff'`
   - The `applications` table `CHECK` constraint (`approved_at IS NULL OR (confirmed_total IS NOT NULL AND confirmed_total >= 490 ...)`) prevents any approval when `< 490`.
   - The `verification_queue` view places `'globally_rejected'` at highest precedence so rejected records stay visible under **Globally rejected** regardless of other flags.

---

## 3. API Design

### Confirm / Verify 12th Total (Server A)

- **Endpoint:** `PUT /api/v1/applications/{application_id}/confirmed-total`
- **Request Headers:**
  - `X-Application-Version: <bigint>` (Required; returns `428` if missing, `409 VERSION_CONFLICT` if stale)
  - `X-CSRF-Token: <token>`
  - `Content-Type: application/json`
- **Request Body:**
```json
{
  "confirmed_total": 489,
  "reason": "Verified printed total and subject sum directly from the original Class 12 marksheet."
}
```
- **Response (`200 OK`):**
```json
{
  "id": "42",
  "confirmed_total": 489,
  "total_source": "admin_marksheet",
  "eligibility": "globally_rejected",
  "queue": "globally_rejected",
  "stage": "verification",
  "version": "8"
}
```
- **Error Responses:**
  - `409 APPROVAL_BLOCKED` if trying to approve a record where `eligibility = 'globally_rejected'`.
  - `422 EVIDENCE_UNAVAILABLE` if no current readable `marks12` document exists.

### Read Globally Rejected Queue (Server A)

- **Endpoint:** `GET /api/v1/applications?queue=globally_rejected` *(or `/api/dashboard` filtered by `queue === 'globally_rejected'`)*
- **Response (`200 OK`):**
```json
{
  "items": [
    {
      "id": "42",
      "full_name": "Student Name",
      "confirmed_total": 489,
      "reported_total": 510,
      "eligibility": "globally_rejected",
      "queue": "globally_rejected",
      "stage": "verification"
    }
  ],
  "next_cursor": null
}
```

---

## 4. Database Tables & Exact Fields

| Table / View | Exact Columns Used |
|---|---|
| `applications` | `id`, `confirmed_total`, `total_source` (`'matched_marksheet'` \| `'admin_marksheet'`), `eligibility` (generated `'unresolved'` \| `'globally_rejected'` \| `'meets_cutoff'`), `stage` (generated `'verification'` \| `'tele_verification_ready'`), `approved_at`, `approved_by`, `ocr_state`, `on_hold`, `version`, `archived_at` |
| `checks` | `application_id`, `field_path`, `result`, `severity`, `resolved_by`, `resolved_at`, `resolution` |
| `documents` | `application_id`, `kind` (`'marks12'`), `availability` |
| `events` | `application_id`, `actor`, `action`, `reason`, `details`, `occurred_at` |
| `sheet_exports` | `application_id`, `version` |
| `verification_queue` | `id`, `stage`, `ocr_state`, `on_hold`, `eligibility`, `queue` |

---

## 5. Supporting SQL Queries

```sql
-- 1. Automated confirmation from clean marks12 Vision extraction (database/sql/ocr.sql)
UPDATE applications
SET confirmed_total = %s, total_source = 'matched_marksheet'
WHERE id = %s
  AND total_source IS NULL
  AND NOT EXISTS (
    SELECT FROM checks
    WHERE application_id = %s AND severity <> 'none' AND resolved_at IS NULL AND field_path LIKE 'marks12.%%'
  );

-- 2. Manual confirmation by Super Admin (Server A)
UPDATE applications
SET confirmed_total = $1,
    total_source = 'admin_marksheet',
    version = version + 1
WHERE id = $2 AND version = $3 AND archived_at IS NULL
RETURNING id, confirmed_total, total_source, eligibility, stage, version;

-- 3. Resolve open marks12 total checks in the same transaction
UPDATE checks
SET resolved_by = $1,
    resolved_at = now(),
    resolution = $2
WHERE application_id = $3
  AND resolved_at IS NULL
  AND (field_path = 'marks12.total' OR field_path = '12');

-- 4. Query globally rejected queue
SELECT a.id::text, a.full_name, a.district, a.confirmed_total, ac.reported_total,
       a.eligibility, q.queue, a.stage, a.version
FROM verification_queue q
JOIN applications a ON a.id = q.id
LEFT JOIN academics ac ON ac.application_id = a.id AND ac.grade = 12
WHERE q.queue = 'globally_rejected'
ORDER BY a.received_at DESC, a.id DESC;
```
