# Maatram KK360 Admissions — System Design 2.0 (Cloudflare Workers AI Vision)

System Design 2.0 replaces local `RapidOCR` (`onnxruntime` / `rapidocr_onnxruntime`) with a **\$0.00 Cloudflare Workers AI Vision** microservice (`@cf/meta/llama-3.2-11b-vision-instruct` on Cloudflare Workers Free Tier), while keeping the **Importer**, **Google Drive Downloader**, **existing PostgreSQL database**, and **Next.js Super Admin Dashboard (`Server A`)** intact.

## 2.0 End-to-End Architecture

```text
Google Forms ─▶ Google Sheets ─▶ [1. Importer (unchanged)] ─▶ PostgreSQL (existing schema)
                                                                     │
Google Drive ◀────────────────── [2. Downloader / Fetcher (unchanged)]
                                        │
                                        ▼
                         [3. Preprocessor (updated for Vision)]
               (PDF/Image → upright RGB JPEG, max 1024–1280px, q=80, data URL)
                                        │
                                        ▼  POST /api/extract (1–5 images, X-API-Key)
                [4. Cloudflare Workers AI OCR Worker (TypeScript / Wrangler)]
          (@cf/meta/llama-3.2-11b-vision-instruct · Promise.allSettled · temp=0 · <=250 tok)
                                        │
                                        ▼  Strict Minified JSON + Confidence
                         [5. Parser & Validator (adapted)]
        (Strip honorifics, map caste codes, mask Aadhaar last4, verify sums & <490 rule)
                                        │
                                        ▼
                         PostgreSQL (ocr_pages, checks, applications)
                                        │
                                        ▼
                         [6. Next.js Server A] ◀──▶ Super Admin Browser
```

## Component Delta (1.0 → 2.0)

| Component | 1.0 (RapidOCR) | 2.0 (Cloudflare Workers AI Vision) |
|---|---|---|
| **Importer** | `ocr-backend/services/importer.py` | **Unchanged** (`FR-01`) |
| **Downloader (Fetcher)** | `ocr-backend/services/fetcher.py` | **Unchanged** (`FR-01`, `FR-10`) |
| **Preprocessor** | Deskew + median blur + binary `adaptiveThreshold` at 2000px | **Updated:** Render PDF pages / EXIF-transpose images to upright **RGB JPEG (`1024px–1280px` max edge, quality ~80%, `< 2 MB` base64 data URL)** — zero binary thresholding (`FR-02`) |
| **OCR Engine** | Local `RapidOCR` ONNX (`services/recognition.py`) | **Replaced:** Remote `POST /api/extract` on **Cloudflare Worker (`applicant-ocr-worker`)** using `@cf/meta/llama-3.2-11b-vision-instruct` (`FR-02`, [cloudflare-ocr-worker.md](./cloudflare-ocr-worker.md)) |
| **Parser & Validator** | Spatial box clustering (`lines`, `adjacent_name`, `marks`) | **Adapted:** Parse & sanitize Cloudflare Vision JSON, map `"high"\|"medium"\|"low"` → `95\|82\|55`, normalize names/caste/subjects, run DB `expectations` checks (`FR-02`, `FR-03`) |
| **PostgreSQL Database** | `applications`, `academics`, `subject_marks`, `documents`, `jobs`, `ocr_pages`, `checks`, `events`, `sheet_exports`, `work_files`, `worker_health`, `verification_queue` | **Kept unchanged** — Vision JSON saved in `ocr_pages.extracted_fields`; `redacted_detections` stores `[]` (no bbox dependency) |
| **Next.js Server A** | Dashboard, Review modal, CRUD | **Kept** — consumes the same Postgres tables & `ocr_pages.extracted_fields` (`FR-04`..`FR-09`) |

## Cloudflare Free Tier Budget & Hard Constraints

- **Daily Limits:** 10,000 Workers AI Neurons/day · 100,000 Worker requests/day · 10 ms CPU/request · 128 MB RAM isolate.
- **Zero Heavy Dependencies in Worker:** Never bundle `onnxruntime`, `tesseract.js`, `pdf-lib`, `pdfjs-dist`, `sharp`, or `canvas` inside the Cloudflare Worker. All PDF splitting, resizing, and JPEG encoding happen upstream in the Python Preprocessor (or frontend client).
- **Neuron Efficiency:** `temperature: 0`, `max_tokens: 250`, minified JSON (~20–27 Neurons/image → ~370–500 pages/day free).
- **Quota Handling:** `429` / error `4006` (`DAILY_FREE_QUOTA_EXCEEDED`, resets `00:00 UTC`) triggers clean job requeue with backoff rather than marking valid documents failed.

## Specifications & Functional Requirement Plans

- **Cloudflare Worker Spec & Contract:** [cloudflare-ocr-worker.md](./cloudflare-ocr-worker.md)
- **Master Implementation Plan:** [plan.md](./plan.md)
- [FR-01 — Fetch Applicant Submissions & Drive Documents](./FR-01-fetch-submissions.md)
- [FR-02 — Preprocess, Cloudflare Vision Extraction, Parse & Validate](./FR-02-preprocess-vision-parse-validate.md)
- [FR-03 — Global Rejection Rule (`12th Total < 490`)](./FR-03-global-rejection-rule.md)
- [FR-04 — Super Admin Dashboard & Queue Views](./FR-04-super-admin-dashboard.md)
- [FR-05 — Manual Verification & Issue Resolution](./FR-05-manual-verification.md)
- [FR-06 — Server Health, Heartbeats & Audit History](./FR-06-server-health-and-history.md)
- [FR-07 — Continuous External Google Sheet Export / Backup](./FR-07-external-sheet-export.md)
- [FR-08 — Automatic Eligibility & Explicit Manual Advancement](./FR-08-automatic-and-manual-advancement.md)
- [FR-09 — Super Admin CRUD & Controlled Reopen](./FR-09-super-admin-crud.md)
- [FR-10 — Local Retention & Verified Cleanup](./FR-10-local-retention-and-cleanup.md)
