# FR-08 — Automatic Eligibility & Explicit Manual Advancement / Hold

## 1. Functional Requirement
Automatic processing (Cloudflare Vision + rule validation) advances eligible applications into `ocr_success_pending_approval`, and holds (`on_hold`) allow processing to continue while blocking final approval. **Every** transition into `all_clear` (`stage = 'tele_verification_ready'`) requires an explicit Super Admin approval action. Releasing a hold leaves approval pending, and repeated approvals must be idempotent/version-safe.

---

## 2. Implementation Plan (System Design 2.0)

1. **Automated Pre-Check Only (`Server B`):**
   - Server B can set `ocr_state = 'successful'` and `confirmed_total` when Vision extraction matches all rules, moving the application to `verification_queue.queue = 'ocr_success_pending_approval'`.
   - Server B **never** sets `approved_at`, `approved_by`, or `review_state = 'cleared'`.
2. **Hold / Release Control (`Server A`):**
   - `PUT /api/v1/applications/{id}/hold` toggles `applications.on_hold` (`true`/`false`) with a required `reason` on hold.
   - Releasing a hold never approves; it returns the record to `ocr_success_pending_approval` or `manual_verification`.
3. **Explicit Approval / Rejection (`Server A` + Database Guard Trigger):**
   - `POST /api/v1/applications/{id}/decisions` executes inside an optimistic-locked transaction (`X-Application-Version`).
   - Database constraints + `guard_approval()` trigger enforce:
     - Not archived (`archived_at IS NULL`)
     - All 4 required document kinds exist (`marks10`, `marks12`, `community_certificate`, `aadhaar`) and `availability = 'available'`
     - Latest job for every document is `'done'` and no active jobs (`queued`/`running`) remain
     - No unresolved non-`'none'` `checks` remain
     - `confirmed_total IS NOT NULL AND confirmed_total >= 490`
     - `NOT on_hold` and `ocr_state <> 'processing'`
   - Manual rejection (`decision = 'reject'`) requires a `reason`, sets `review_state = 'rejected'`, and remains separate from `globally_rejected`.

---

## 3. API Design

### A. Hold or Release Application

- **Endpoint:** `PUT /api/v1/applications/{application_id}/hold`
- **Request Headers:** `X-Application-Version: <bigint>`, `X-CSRF-Token: <token>`
- **Request Body:**
```json
{
  "on_hold": true,
  "reason": "Waiting for student to upload clearer income certificate."
}
```
- **Response (`200 OK`):**
```json
{
  "id": "42",
  "on_hold": true,
  "queue": "manual_verification",
  "stage": "verification",
  "version": "10"
}
```

### B. Approve or Reject Application

- **Endpoint:** `POST /api/v1/applications/{application_id}/decisions`
- **Request Headers:** `X-Application-Version: <bigint>`, `X-CSRF-Token: <token>`
- **Request Body (Approve):**
```json
{
  "decision": "approve"
}
```
- **Request Body (Reject):**
```json
{
  "decision": "reject",
  "reason": "Duplicate submission with altered marksheet."
}
```
- **Response (`200 OK`):**
```json
{
  "id": "42",
  "review_state": "cleared",
  "queue": "all_clear",
  "stage": "tele_verification_ready",
  "approved_by": "super_admin@maatram.org",
  "approved_at": "2026-12-18T12:50:00Z",
  "version": "11"
}
```
- **Error Responses:** `409 APPROVAL_BLOCKED` (if hold, active jobs, open checks, missing docs, or total `< 490`), `409 VERSION_CONFLICT`, `428 Precondition Required`.

---

## 4. Database Tables & Exact Fields

| Table / Trigger | Exact Columns Used |
|---|---|
| `applications` | `id`, `ocr_state`, `review_state`, `on_hold`, `confirmed_total`, `eligibility`, `approved_by`, `approved_at`, `stage`, `version`, `archived_at` |
| `documents` | `id`, `application_id`, `kind`, `availability` |
| `jobs` | `id`, `application_id`, `document_id`, `state` |
| `checks` | `application_id`, `severity`, `resolved_at` |
| `guard_approval()` | Trigger on `applications` (`BEFORE INSERT OR UPDATE OF approved_at, approved_by, review_state`) |
| `events` | `application_id`, `actor`, `action`, `reason`, `details` |
| `sheet_exports` | `application_id`, `version` |

---

## 5. Supporting SQL Queries

```sql
-- 1. Toggle hold with optimistic locking (Server A)
UPDATE applications
SET on_hold = $1,
    version = version + 1
WHERE id = $2 AND version = $3 AND archived_at IS NULL
RETURNING id, on_hold, version;

-- 2. Explicit Super Admin approval (guarded by CHECK constraints & guard_approval trigger)
UPDATE applications
SET review_state = 'cleared',
    approved_by = $1,
    approved_at = now(),
    version = version + 1
WHERE id = $2
  AND version = $3
  AND archived_at IS NULL
  AND review_state = 'pending'
  AND NOT on_hold
  AND ocr_state <> 'processing'
  AND confirmed_total >= 490
RETURNING id, review_state, approved_by, approved_at, stage, version;

-- 3. Explicit Super Admin rejection
UPDATE applications
SET review_state = 'rejected',
    approved_by = NULL,
    approved_at = NULL,
    version = version + 1
WHERE id = $1
  AND version = $2
  AND archived_at IS NULL
  AND eligibility <> 'globally_rejected'
RETURNING id, review_state, stage, version;

-- 4. Write audit event & export outbox in the same transaction
INSERT INTO events (application_id, actor, action, reason, details)
VALUES ($1, $2, $3, $4, $5::jsonb);

INSERT INTO sheet_exports (application_id, version) VALUES ($1, $2);
```
