# Maatram KK360 Super Admin dashboard

Design the first page before wiring authentication. The visual direction is bright yellow, black and white neobrutalism. The page layout and navigation are still open. Use synthetic data for design work and keep real applicant records behind authenticated access.

## Existing UI

The reference app lives in [first_copy/ocr-validation-app](first_copy/ocr-validation-app). Paths below are relative to its `src/` directory.

- [Dashboard](first_copy/ocr-validation-app/src/app/dashboard/page.tsx) currently shows CSV import history, batch statistics and fetched documents. Replacing it would affect the importer workflow. Decide where that workflow belongs before changing the route.
- [Applicants](first_copy/ocr-validation-app/src/app/applicants/page.tsx) searches by name, email, mobile or submission ID and filters by stream through `/api/applicants`. It builds district cards from the returned rows and combines them with preprocessor, parser and scorer results. It opens `ApplicantResumeModal` for detail. District counts reflect the current filters.
- [AppShell](first_copy/ocr-validation-app/src/components/AppShell.tsx) provides a title, subtitle, Lucide icons, active links, a desktop sidebar and horizontal mobile navigation. Its branding and links are shared across importer screens. Changing them globally would affect those screens.
- In [components](first_copy/ocr-validation-app/src/components), `ApplicantResumeModal` handles document comparisons and posts to `/api/review`. `ApplicantResumeLeftPanel` presents applicant details, marks and field comparisons. `ApplicantInspectorModal` exports `EXPECTED_DOCS` and supports OCR diagnostics and reruns. `FetchedDocumentsBlock` tracks files and triggers pipeline work. `ApplicantOcrResultColumn.tsx` is empty.

### Visual references

The applicant view already uses Tailwind classes for bright yellow `#FFE600`, black text, white panels, 2px black borders, 2px corners and hard black shadows offset by 2–3px. The shell uses an off-white `#FAF9F6` canvas. For the requested palette, start with white surfaces and reserve yellow for selected controls and primary actions. Pair bold headings with compact monospace labels. Keep status text, keyboard focus and selected states readable without relying on color.

## What the first page needs to communicate

The Super Admin needs to see which applications need attention and which are ready for Tele Verification. **Every All Clear case requires explicit approval**, including a successful OCR result.

The [verification_queue view](system-design/schema.sql) assigns each unarchived application to one queue. Rows below follow its precedence.

| Queue key | Meaning and next action |
| --- | --- |
| `globally_rejected` | Confirmed Grade 12 total below 490. Show the reason. |
| `admin_rejected` | Show the Super Admin’s rejection reason separately. |
| `all_clear` | Approved through either review path. Show reviewer, time and original OCR outcome. This is the handoff list. |
| `processing` | Inspect progress and retries. |
| `manual_verification` | OCR flagged the case or the confirmed total is missing. Check original evidence and record each resolution and reason. |
| `ocr_success_pending_approval` | Inspect the result and approve or reject. |

A hold can overlap a queue. Processing continues, but approval requires release. Releasing a hold leaves approval pending. Approval also requires completed processing, current evidence, no unresolved issues and a confirmed total of at least 490. A disputed total remains unknown until verified against the original marksheet.

Initial review triggers include a document score below 80, a critical field below 90, missing scores, unreadable evidence or mismatches. Compare unrounded scores. A high average can hide a failing document. The [functional requirements](system-design/requirements/functional-requirements.md) list calibration and board-specific cutoff questions for rollout. Caller assignment and contact are outside this delivery.

## Data and authentication for later integration

The [architecture](system-design/architecture.md) assigns the browser UI, access checks and review decisions to Next.js (Server A). Python FastAPI (Server B) handles Sheets intake, Drive downloads, OCR and planned exports. Both use PostgreSQL. The browser talks to A.

The [Server A routes](system-design/api-server-a.md) and [OpenAPI contract](system-design/openapi.yaml) describe the target API. The reference app currently has no `src/app/api/v1` routes.

- `GET /api/v1/dashboard` returns `as_of`, `active_applications`, `by_queue`, `by_stage`, `held`, `failed_jobs` and `applications_with_issues`. The six queue counts should sum to active applications. Stage counts describe the same population across `verification` and `tele_verification_ready`. Keep failed jobs separate from application counts.
- `GET /api/v1/applications` supplies filtered queue summaries. Use `/api/v1/applications/{application_id}` for evidence, blockers and version. Events and operations have separate endpoints.
- Authenticate through the identity provider and enforce Super Admin access on every request. Use a same-origin Secure, HttpOnly, SameSite session cookie. Check Origin and CSRF tokens on writes, derive the actor from the session and reject stale decisions. Preserve audit history and use redacted evidence.
- The [pilot targets](system-design/requirements/non-functional-requirements.md) propose 25-row pages and p95 list/detail reads within 500 ms excluding images. These targets are unmeasured. Keep unmasked Aadhaar out of stored OCR results, logs, exports and public files.
