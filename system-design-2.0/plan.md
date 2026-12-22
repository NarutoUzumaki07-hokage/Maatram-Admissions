# Maatram KK360 Admissions 2.0 — Master Implementation Plan

Structured end-to-end delivery plan combining the **Zero-Cost Cloudflare Workers AI Vision OCR Worker** (`@cf/meta/llama-3.2-11b-vision-instruct`) with the existing **Google Sheets Importer**, **Google Drive Downloader**, **PostgreSQL Database**, and **Next.js Super Admin Dashboard**.

---

## 1. Architecture & Responsibility Boundaries

| Layer | Runtime | Role | Status in 2.0 |
|---|---|---|---|
| **Intake & Downloader** | Python (`ocr-backend`) | Poll Google Sheets (`importer.py`), download Drive files (`fetcher.py`), track `work_files` | **Unchanged** |
| **Preprocessor** | Python (`ocr-backend`) | Split PDFs into pages, EXIF-transpose, resize to `1024px–1280px` longest edge, RGB JPEG (`q=80`), encode `data:image/jpeg;base64,...` (`< 2 MB`) | **Updated for Vision** |
| **OCR Extraction Worker** | Cloudflare Worker (TypeScript / Wrangler) | `POST /api/extract` (`1..5` images via `Promise.allSettled()`, `env.AI.run`, `temp=0`, `max_tokens=250`, minified JSON) & `GET /health` | **New (Replaces RapidOCR)** |
| **Parser & Validator** | Python (`ocr-backend`) | Sanitize JSON, normalize names/dates/caste/subjects, mask Aadhaar to `last4`, validate against DB `expectations`, emit `ocr_pages` & `checks` | **Adapted for Vision JSON** |
| **Central Database** | PostgreSQL (existing schema) | Stores `applications`, `academics`, `subject_marks`, `documents`, `jobs`, `ocr_pages`, `checks`, `events`, `sheet_exports`, `work_files`, `worker_health` | **Unchanged** |
| **Super Admin App (`Server A`)** | Next.js (App Router) | Authenticated dashboard, review popup (`OCR-results` \| `All-details`), CRUD, hold/approve/reject, operations health | **Kept** |

---

## 2. Phase-Wise Delivery Plan (`backend-features-development` Workflow)

### Phase 1 — Discovery, Contracts & Quota Guardrails
- Lock API contracts in [cloudflare-ocr-worker.md](./cloudflare-ocr-worker.md):
  - `POST /api/extract` (`X-API-Key`, max 5 images/request, `< 2 MB`/image base64, `Promise.allSettled`, `429 DAILY_FREE_QUOTA_EXCEEDED`).
  - `GET /health`.
- Confirm free-tier budget: ~20–27 Neurons/image (`max_tokens: 250`, `temperature: 0`) = ~370–500 pages/day within 10,000 Neurons/day; handle `429` / error `4006` cleanly via job requeue.
- Verify `SHEET_DATE_ORDER=DMY` in `ocr-backend/.env` for Indian `DD/MM/YYYY` form dates.

### Phase 2 — Deploy Cloudflare OCR Worker (`applicant-ocr-worker`)
- Scaffold TypeScript Wrangler project (`wrangler.jsonc`, `src/index.ts`, `src/ocr.ts`, `src/types.ts`) with zero heavy dependencies.
- Accept Meta Llama 3.2 Vision license once (`npx wrangler ai run @cf/meta/llama-3.2-11b-vision-instruct --json '{"prompt":"agree"}'`).
- Set `API_SECRET` via `npx wrangler secret put API_SECRET` and deploy (`npx wrangler deploy`).

### Phase 3 — Update Python Preprocessor, Vision Client, Parser & Validator
- **Preprocessor (`services/preprocessor.py`):** Render PDF pages or images to `1024px–1280px` RGB JPEG (quality 80), verify size `< 2 MB`, strip binary thresholding.
- **Vision Client (`services/vision_client.py`):** Replace `services/recognition.py` (`RapidOCR`); call `POST /api/extract` (batching multi-page documents up to 5 pages per call) with retry/backoff on `429` (`reset_utc: "00:00 UTC"`).
- **Parser & Validator (`services/parser.py`, `services/validation.py`):**
  - Parse Vision JSON (`document_type`, `full_name`, `date_of_birth`, `id_number`, `issue_date`, `confidence` + optional `doc_kind` academic/certificate fields).
  - Map `"high" | "medium" | "low"` confidence to `95.0 | 82.0 | 55.0` for Postgres `ocr_pages.confidence` and `checks.confidence`.
  - Apply normalization (strip `Selvan`/`Thiru`, map `Backward Class` → `BC`, mask Aadhaar to `last4`, verify 10th/12th subject sums and `< 490` cutoff).

### Phase 4 — Wire Server A Operations, Testing & Rollout
- Add Cloudflare Worker `/health` probe into Server A `GET /api/v1/operations` alongside Server B `/internal/v1/health`.
- Automated tests:
  - Worker unit tests (payload validation, fence stripping, `parse_error` fallback, `429`/code `4006` handling, `X-API-Key` enforcement).
  - Python parser/validator unit tests against synthetic Vision JSON responses + live integration test on sample documents (`var/ocr/1`).
- Canary rollout: run with `OCR_WORKERS=1` first, verify Neuron consumption & accuracy on 10 applications, then enable scheduled `import`/`fetch`/`ocr`/`export`.

---

## 3. Functional Requirement Plans

| FR | Title | Key Tables | Plan Document |
|---|---|---|---|
| **FR-01** | Fetch Applicant Submissions & Drive Documents | `applications`, `academics`, `subject_marks`, `documents`, `jobs`, `work_files`, `events` | [FR-01-fetch-submissions.md](./FR-01-fetch-submissions.md) |
| **FR-02** | Preprocess, Cloudflare Vision, Parse & Validate | `ocr_pages`, `checks`, `documents`, `jobs`, `applications`, `academics`, `subject_marks` | [FR-02-preprocess-vision-parse-validate.md](./FR-02-preprocess-vision-parse-validate.md) |
| **FR-03** | Global Rejection Rule (`12th Total < 490`) | `applications`, `verification_queue`, `checks`, `documents`, `events` | [FR-03-global-rejection-rule.md](./FR-03-global-rejection-rule.md) |
| **FR-04** | Super Admin Dashboard & Queue Views | `verification_queue`, `applications`, `academics`, `subject_marks`, `documents`, `ocr_pages`, `checks` | [FR-04-super-admin-dashboard.md](./FR-04-super-admin-dashboard.md) |
| **FR-05** | Manual Verification & Issue Resolution | `checks`, `applications`, `documents`, `jobs`, `ocr_pages`, `events`, `sheet_exports` | [FR-05-manual-verification.md](./FR-05-manual-verification.md) |
| **FR-06** | Server Health, Heartbeats & Audit History | `worker_health`, `jobs`, `work_files`, `sheet_exports`, `events` | [FR-06-server-health-and-history.md](./FR-06-server-health-and-history.md) |
| **FR-07** | Continuous External Sheet Export / Backup | `sheet_exports`, `applications`, `checks` | [FR-07-external-sheet-export.md](./FR-07-external-sheet-export.md) |
| **FR-08** | Automatic Eligibility & Manual Advancement | `applications`, `documents`, `jobs`, `checks`, `events`, `sheet_exports` | [FR-08-automatic-and-manual-advancement.md](./FR-08-automatic-and-manual-advancement.md) |
| **FR-09** | Super Admin CRUD & Controlled Reopen | `applications`, `academics`, `subject_marks`, `documents`, `jobs`, `checks`, `events` | [FR-09-super-admin-crud.md](./FR-09-super-admin-crud.md) |
| **FR-10** | Local Retention & Verified Cleanup | `work_files`, `jobs`, `documents` | [FR-10-local-retention-and-cleanup.md](./FR-10-local-retention-and-cleanup.md) |
