# System Design 3.0 — 1. System Architecture: Super Admin Dashboard (Through OCR Validation & Verification)

> **Scope:** Super Admin Dashboard → Student Records → Verification Pop-ups (`ApplicantResumeModal`, `ApplicantAllDetailsView`, `DocumentPreviewDrawer`) → Student Drive Links → OCR Validation (`checks`, `ocr_pages`) → Manual Verification & Approval/Reject/Hold/Reopen/Archive.
>
> **Status:** Pre-production backend rewrite audit & target architecture.
> **Out of scope here:** Tele-verification (TV), Physical Verification (PV), Volunteer scheduling (separate docs later).

---

## 1. Current-State Verdict (Dev vs. Production Reality)

| Area | Current State | Production Ready? |
|---|---|---|
| **Dashboard Reads (`GET /api/dashboard`)** | `MOCK_JSON_SERVER_URL` is set in `main-folder/.env.local`. `fetchMockResource("dashboard")` runs **before** PostgreSQL, so reads bypass Postgres and come from JSON Server / `mock/db.json`. | **No** (split-brain with writes) |
| **Application Writes (`/api/v1/applications/*`)** | Wired directly to PostgreSQL via `getWritePool()` (`pg` + `DATABASE_URL`) with transactions, `version` optimistic locking, `events` audit log, and `sheet_exports`. | **Partial** (hardcoded `super_admin` actor, no DELETE) |
| **Fallback Review Route (`/api/review`)** | Unauthenticated; reads/writes local disk JSON (`reviewService`) and `mock/db.json`. `ApplicantResumeModal` silently falls back to it if `accessCode`/`version` is absent. | **No** (remove before prod) |
| **Document Previews (`/api/dashboard/document`)** | Reads files from local disk (`../ocr-backend/var/ocr/<appId>/<docId>/<attempt>/original`). | **No** (breaks in cloud/serverless) |
| **Database Schema** | **Two conflicting schemas exist**: `system-design/schema.sql` (`applications`, used by Dashboard + v1 API) and `main-folder/supabase/migrations/001_importer_schema.sql` (`applicants`, used by `/api/applicants`). `002_fetcher_schema.sql` is empty. | **No** (must pick one authoritative schema) |
| **CRUD Coverage** | Read ✅ · Create ❌ (importer only) · Update 🟡 (API exists, UI missing check-resolve & field-edit buttons) · Delete/Archive ❌ (column `archived_at` exists, no API route). | **No** |

---

## 2. Target Production Architecture (Single Source of Truth)

```text
Google Forms / CSV Intake
        │
        ▼
  Python Importer / Worker (ocr-backend)
        │  writes applications, academics, subject_marks, documents, jobs, events
        ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │                  PostgreSQL (Single Authoritative DB)               │
  │  applications · academics · subject_marks · documents · jobs        │
  │  ocr_pages · checks · events · sheet_exports · worker_health        │
  │  work_files · verification_queue (VIEW)                             │
  └───────────────▲───────────────────────────────────────▲─────────────┘
                  │ reads/writes OCR                      │ reads/writes Admin
                  │                                       │
  Cloudflare OCR Worker                       Next.js Server A (API Routes)
  (@cf/meta/llama-3.2-11b-vision-instruct)    - GET  /api/dashboard
                                              - GET  /api/dashboard/document
  Object Storage / Google Drive               - PATCH /api/v1/applications/:id
  (signed URL / authenticated stream)         - DELETE /api/v1/applications/:id (soft archive)
        ▲                                     - PUT  /api/v1/applications/:id/checks/:checkId/resolution
        └─────────────────────────────────────- PUT  /api/v1/applications/:id/confirmed-total
                                              - POST /api/v1/applications/:id/decisions
                                              - POST /api/v1/applications/:id/documents/:docId/retries
                                              - POST /api/v1/applications/:id/reopen
                                                      │
                                                      ▼
                                        Super Admin Browser UI
                                        - Dashboard Queues & Records Table
                                        - ApplicantResumeModal (OCR Results / All Sections)
                                        - DocumentPreviewDrawer (Preview + Vision Findings + Check Resolve)
```

---

## 3. Database Schema Verification Matrix

Authoritative schema: **`system-design/schema.sql`** + **`ocr-backend/database/setup.sql`**.

### 3.1 Status & Verification Columns (Every Small Detail Checked)

| UI Detail / Concept | Table.Column | Exact Allowed Values / Type | Status |
|---|---|---|---|
| **OCR Status** | `applications.ocr_state` | `'processing' \| 'successful' \| 'flagged'` | ✅ Exists |
| **Review Status (Approved / Rejected / Pending)** | `applications.review_state` | `'pending' \| 'cleared' \| 'rejected'` | ✅ Exists |
| **Enrolled Status** | *(Missing)* | Not in `review_state` or `verification_queue` | ❌ **Gap** — add `'enrolled'` or confirm if enrolled belongs to post-TV/PV stage |
| **On Hold** | `applications.on_hold` | `boolean NOT NULL DEFAULT false` | ✅ Exists |
| **Eligibility (`< 490` global reject)** | `applications.eligibility` | GENERATED: `'unresolved' \| 'globally_rejected' \| 'meets_cutoff'` | ✅ Exists |
| **Pipeline Stage** | `applications.stage` | GENERATED: `'verification' \| 'tele_verification_ready'` | ✅ Exists |
| **Computed Queue** | `verification_queue.queue` (VIEW) | `'processing' \| 'ocr_success_pending_approval' \| 'manual_verification' \| 'all_clear' \| 'globally_rejected' \| 'admin_rejected'` | ✅ Exists |
| **Confirmed 12th Total & Source** | `applications.confirmed_total`, `applications.total_source` | `integer`, `'matched_marksheet' \| 'admin_marksheet'` | ✅ Exists |
| **Approved By / At** | `applications.approved_by`, `applications.approved_at` | `text`, `timestamptz` (guarded by `CHECK` + `guard_approval()` trigger) | ✅ Exists |
| **Optimistic Concurrency** | `applications.version` | `bigint NOT NULL DEFAULT 1` | ✅ Exists |
| **Soft Delete** | `applications.archived_at` | `timestamptz` | ✅ Column exists, **❌ no DELETE endpoint** |
| **Was Verified (per OCR Check)** | `checks.resolved_by`, `checks.resolved_at`, `checks.resolution` | `text`, `timestamptz`, `text` (paired CHECK constraint) | ✅ Exists, **❌ omitted from `GET /api/dashboard`** |
| **OCR Check Details** | `checks.field_path`, `result`, `form_value`, `extracted_value`, `confidence`, `severity`, `bbox`, `page`, `job_id`, `checked_at` | typed columns + `jsonb` | ✅ Exists, **❌ `bbox`, `page`, `job_id`, `checked_at` omitted from `GET /api/dashboard`** |
| **Student Drive Link** | `documents.drive_file_id`, `documents.drive_revision`, `documents.availability` | `text`, `text`, `'pending' \| 'available' \| 'missing' \| 'denied' \| 'invalid' \| 'unreadable'` | ✅ Exists (`drive_revision` & `slot` omitted from `GET /api/dashboard`) |
| **Parent Mobile Numbers** | *(Missing in `applications`)* | `father_mobile`, `mother_mobile` exist in `applications` in `schema.sql` | ✅ Exists in DB, **❌ omitted from `GET /api/dashboard`** |
| **Audit Trail** | `events` | `application_id`, `actor`, `action`, `reason`, `details jsonb`, `occurred_at` | ✅ Exists |
| **Sheet Backup Outbox** | `sheet_exports` | `application_id`, `version`, `attempts`, `retry_at`, `error_code`, `exported_at` | ✅ Exists |
| **Job Queue & Worker Health** | `jobs`, `work_files`, `worker_health` | `processing_step ('fetch'\|'ocr')`, `ocr_attempts`, `heartbeat`, `error_code` | ✅ Exists |

### 3.2 Recommended Small Schema Additions (Additive, Zero-Downtime)

1. **Resolve `enrolled` / post-admission status** (only if Super Admin tracks enrollment here): keep `applications.review_state` focused on verification (`'pending' | 'cleared' | 'rejected'`), and add an explicit admission/enrollment table or column in a later phase (do not overload OCR verification state).
2. **Add `documents.storage_key TEXT`** (nullable) if migrating fetched originals from local disk (`ocr-backend/var/ocr/...`) to S3 / Cloudflare R2 / Supabase Storage so `GET /api/dashboard/document` works in production without depending on local files.
3. **Add real admin identity columns** or pass authenticated email from session into `events.actor`, `checks.resolved_by`, and `applications.approved_by` (stop hardcoding `'super_admin'`).
4. **Consolidate schemas:** Deprecate `main-folder/supabase/migrations/001_importer_schema.sql` (`applicants`) or make `system-design/schema.sql` (`applications`) the single canonical schema for the whole repo. Remove the empty `002_fetcher_schema.sql`.

---

## 4. CRUD & API Contract (Super Admin — Through Verification)

| Operation | Method & Route | Auth | DB Tables Touched | Status |
|---|---|---|---|---|
| **List Dashboard & Health** | `GET /api/dashboard` | `checkDashboardReadAuth` | `verification_queue`, `applications`, `academics`, `subject_marks`, `checks`, `documents`, `jobs`, `ocr_pages`, `events`, `worker_health` | Remove `fetchMockResource` bypass in prod; add missing columns (`resolved_by`, `resolution`, `father_mobile`, `mother_mobile`, `review_state`, `drive_revision`, `bbox`, `page`, `checked_at`) |
| **Preview Document** | `GET /api/dashboard/document` | `checkDashboardReadAuth` | `documents` (+ object storage / Drive stream) | Replace local disk path read with storage/Drive stream |
| **Edit Applicant Fields** | `PATCH /api/v1/applications/:id` | Admin + `X-Application-Version` | `applications`, `checks` (optional resolve), `events` | Exists; wire UI edit form |
| **Archive / Soft Delete** | `DELETE /api/v1/applications/:id` | Admin + `X-Application-Version` | `applications.archived_at`, `events` | **Must build** (soft-delete only, preserves audit trail) |
| **Resolve Single OCR Check** | `PUT /api/v1/applications/:id/checks/:checkId/resolution` | Admin + `X-Application-Version` | `checks`, `applications`, `events`, `sheet_exports` | Exists; **wire UI buttons** in `ApplicantResumeModal` / `DocumentPreviewDrawer` |
| **Confirm 12th Total** | `PUT /api/v1/applications/:id/confirmed-total` | Admin + `X-Application-Version` | `applications`, `checks`, `events`, `verification_queue` | Exists |
| **Approve / Reject / Hold / Unhold** | `POST /api/v1/applications/:id/decisions` | Admin + `X-Application-Version` | `applications`, `events`, `sheet_exports` | Exists (`guard_approval()` trigger enforces hard invariants) |
| **Reopen Decision** | `POST /api/v1/applications/:id/reopen` | Admin + `X-Application-Version` | `applications`, `events` | Exists |
| **Retry Document Fetch/OCR** | `POST /api/v1/applications/:id/documents/:docId/retries` | Admin + `X-Application-Version` | `jobs`, `applications`, `events` | Exists |

---

## 5. Recommended Rewrite Sequence (Step-by-Step, No Big Bang)

1. **Step 1 — Lock DB as Single Source of Truth:** Unset `MOCK_JSON_SERVER_URL` in production, gate `fetchMockResource` behind `process.env.NODE_ENV === "development"` (or delete it), and remove the unauthenticated `/api/review` fallback from `ApplicantResumeModal.tsx`.
2. **Step 2 — Complete `GET /api/dashboard` Payload:** Return the missing columns (`resolved_by`, `resolution`, `review_state`, `father_mobile`, `mother_mobile`, `drive_revision`, `slot`, `bbox`, `page`, `checked_at`) so pop-ups show exact verification history.
3. **Step 3 — Wire Check Resolution & Archive (DELETE):**
   - Add **Accept Form / Accept Document / Mark Verified** controls in `DocumentPreviewDrawer` / `ApplicantResumeModal` calling `PUT .../checks/:checkId/resolution`.
   - Add `DELETE /api/v1/applications/:id` (soft-archive via `archived_at = now()`, requires reason + `X-Application-Version`, writes `events`).
4. **Step 4 — Real Admin Actor & Auth Hygiene:** Replace hardcoded `'super_admin'` with authenticated admin email in all v1 write routes. Add auth checks to any remaining unprotected routes (`/api/applicants`, `/api/review`).
5. **Step 5 — Cloud Document Previews:** Add `documents.storage_key` (or Drive proxy) so `GET /api/dashboard/document` works outside local disk.
6. **Step 6 — Schema & Code Cleanup:** Reconcile `001_importer_schema.sql` vs `system-design/schema.sql`, delete empty `002_fetcher_schema.sql`, and remove dead/duplicated helpers.
