# OCR Validation App — Step-by-Step Pipeline Process

This document explains the end-to-end, block-by-block processing pipeline in `ocr-validation-app`: **what each step does**, **how it works under the hood**, and **what artifacts/checkpoints it produces**.

---

## High-Level Flow

```text
Google Forms CSV
  │
  ▼  [Block 1: CSV Importer]
Supabase (`applicants`, `applicant_documents`, `import_batches`)
  │
  ▼  [Block 2: Document Fetcher]
Downloaded PDFs / Images + `.fetched-docs-checkpoint.json`
  │
  ▼  [Block 3: Image Preprocessor]
Cleaned PNGs (`preprocessed/`) + Layout Features + `.preprocessor-checkpoint.json`
  │
  ▼  [Block 4: OCR Reader & Condition Engine]
Raw OCR JSONs (`ocr_results/`) + Layout Classification + `.ocr-checkpoint.json`
  │
  ▼  [Block 5: Parser & Validator]
Parsed & Cross-Checked JSONs (`parsed_results/`) + `.parser-checkpoint.json`
  │
  ▼  [Block 6: Deterministic Scorer]
Trust Score (0–100) + Verdict + `reports/<applicant_id>.json` + `.scorer-checkpoint.json`
  │
  ▼  [Block 7: Manual Review & Applicant Views]
Human Review Queue + Decisions (`.review-decisions.json`)
```

---

## Step 1: CSV Importer (Block 1)

**Purpose:** Ingest applicant form responses from a Google Forms CSV export, validate and normalize fields, deduplicate, and store applicants plus their document links in Supabase.

### How it works:
1. **CSV Parsing** ([`csvParser.ts`](src/lib/importer/csvParser.ts)):
   - Strips UTF-8 BOM (`\uFEFF`) and parses the CSV using `papaparse` (`header: true`, `skipEmptyLines: "greedy"`), trimming headers and cell values.
   - Tolerates extra/missing columns (`TooManyFields` / `TooFewFields` filtered out) and drops completely empty rows.
2. **Header Mapping** ([`fieldMapping.ts`](src/lib/importer/fieldMapping.ts)):
   - Maps arbitrary Google Form column headers to internal schema keys case-insensitively using alias matching across 8 categories (Metadata, Personal Information, Parent/Guardian, Address, 10th Academics, 12th Academics, Interested Stream, Document References).
3. **Validation & Privacy Normalization** ([`validator.ts`](src/lib/importer/validator.ts)):
   - Validates mobile numbers (Indian 10-digit starting with `6–9`, optional `+91`), emails, and 6-digit pincodes via `zod`.
   - Normalizes dates (`YYYY-MM-DD`, `DD/MM/YYYY`, `DD-MM-YYYY`) to ISO format.
   - **PII protection:** Masks 12-digit Aadhaar numbers to `XXXX-XXXX-<last4>` and stores a SHA-256 hash instead of plaintext.
   - Checks `source_submission_id` against existing `applicants` rows in Supabase (in chunks of 200) to flag duplicates.
4. **Batch Commit** ([`importerService.ts`](src/lib/importer/importerService.ts)):
   - Creates an `import_batches` audit row, inserts valid (and optionally `needs_review`) records into `applicants` and `applicant_documents`, writes `import_records` audit rows, and updates batch counts and status (`completed` / `failed`).

---

## Step 2: Document Fetcher (Block 2)

**Purpose:** Download applicant-submitted documents (10th/12th marksheets, Aadhaar, Community/Income certificates) from Google Drive links into local storage and/or Supabase Storage, while tracking availability and retries.

### How it works:
1. **Drive File ID Extraction** ([`driveUrlParser.ts`](src/lib/fetcher/driveUrlParser.ts)):
   - Extracts the Google Drive file ID from `/open?id=...`, `/file/d/...`, `/d/...`, or bare 25–80 character IDs.
2. **Browser-Based Download Worker** ([`workers/drive_fetcher.py`](workers/drive_fetcher.py) via [`playwrightBridge.ts`](src/lib/fetcher/playwrightBridge.ts)):
   - Spawns a Python Playwright worker using a persistent Google Chrome user profile (`.chrome-profile`) so authenticated Drive files can be downloaded.
   - If Google sign-in is required in headless mode, it raises a sign-in prompt so the user can authenticate via the visible Chrome profile (`/api/fetcher/auth`).
   - Detects Drive error pages (missing/deleted, permission denied, expired link, quota exceeded) and classifies retryable vs. permanent failures.
3. **File Validation** ([`workers/drive_fetcher.py`](workers/drive_fetcher.py)):
   - Checks file size (`> 0` and `<= 15 MB`).
   - Inspects **file magic bytes** (`%PDF-`, JPEG `\xff\xd8\xff`, PNG, WEBP) and explicitly rejects HTML error pages (`<!doctype`, `<html`) disguised as downloads.
4. **Storage & Checkpointing** ([`fetcherService.ts`](src/lib/fetcher/fetcherService.ts), [`documentTracker.ts`](src/lib/fetcher/documentTracker.ts)):
   - Uploads valid files to Supabase Storage (`applicant-documents` bucket) and records fetch attempts in `fetch_logs`.
   - Tracks per-document status (`Completed`, `Pending`, `Failed`, `missing_flag`) in `.fetched-docs-checkpoint.json`.

---

## Step 3: Image Preprocessor (Block 3)

**Purpose:** Convert fetched PDFs and images into clean, standardized grayscale/binary PNGs suitable for OCR, filter out unreadable/blurry scans, and extract visual layout hints without touching original files.

### How it works:
1. **Eligibility Sync** ([`preprocessorService.ts`](src/lib/preprocessor/preprocessorService.ts)):
   - Picks up documents from Block 2 where `processing_status === "Completed"` and `availability_status === "Available"`.
2. **Page Rendering & OpenCV Pipeline** ([`workers/preprocessor.py`](workers/preprocessor.py)):
   - Renders PDF pages using **PyMuPDF (`fitz`)** at `200 DPI` (configurable via `PREPROCESSOR_PDF_DPI`) or loads image files directly.
   - **Grayscale conversion** (`cv2.cvtColor(..., COLOR_BGR2GRAY)`).
   - **Readability Check (before thresholding):** Computes Laplacian variance (`cv2.Laplacian(gray, CV_64F).var()`) and dimensions. Marks a page `UNREADABLE` if `blur_var < 45.0` (`PREPROCESSOR_MIN_BLUR_VAR`) or dimensions are below `400x300` (`PREPROCESSOR_MIN_WIDTH` / `PREPROCESSOR_MIN_HEIGHT`).
   - **Deskewing:** Estimates text skew via `cv2.minAreaRect` on inverted Otsu-thresholded pixels and rotates back if skew is between `0.4°` and `15.0°`.
   - **Denoising:** Applies `cv2.fastNlMeansDenoising(h=10, templateWindowSize=7, searchWindowSize=21)`.
   - **Adaptive Thresholding:** Uses `cv2.adaptiveThreshold` (`ADAPTIVE_THRESH_GAUSSIAN_C`, block size `31`, `C=11`) to handle uneven phone-camera lighting.
   - **Border Cropping & Scaling:** Crops outer white margins (`pad=16`) and resizes to a standard width of `1600px` (`PREPROCESSOR_TARGET_WIDTH`).
3. **Visual Layout Feature Extraction**:
   - Computes `aspect_ratio`, morphological horizontal/vertical `table_line_density`, and `qr_detected` (`cv2.QRCodeDetector`), assigning a `layout_hint`: `"id_card"`, `"tabular_marksheet"`, or `"certificate_portrait"`.
4. **Output:**
   - Saves cleaned PNGs to `preprocessed/<applicant_id>/` and state to `.preprocessor-checkpoint.json`.
   - Builds the `ocr_queue` containing only `READABLE` pages.

---

## Step 4: OCR Reader & Condition Engine (Block 4)

**Purpose:** Extract raw text, bounding boxes, and per-detection confidence scores from every readable preprocessed page, and classify document layout/quality before parsing.

### How it works:
1. **OCR Execution** ([`workers/ocr_reader.py`](workers/ocr_reader.py) via [`ocrService.ts`](src/lib/ocr/ocrService.ts)):
   - Runs **RapidOCR (`rapidocr_onnxruntime`)** on each `READABLE` PNG from Block 3.
   - For each detected text polygon, normalizes the bounding box to `[x1, y1, x2, y2]` and converts confidence to a percentage (`0–100`).
   - Flags detections below `80.0%` (`OCR_LOW_CONF_THRESHOLD`) as `low_confidence: true`.
   - Writes an immutable raw JSON file to `ocr_results/<applicant_id>/<doc_id>_p<page>.json` containing `full_text`, `average_confidence`, `detection_count`, `low_confidence_count`, and all `detections`.
2. **Condition Engine** ([`conditionEngine.ts`](src/lib/ocr/conditionEngine.ts)):
   - Classifies the document layout (`10th_marksheet`, `12th_marksheet`, `aadhaar_card`, `community_certificate`, `income_certificate`, or `unknown`) by matching regex anchors on the OCR text combined with Block 3's `layout_hint`.
   - Tags detections as `key`, `problem`, or `normal` and assigns a page-level condition verdict (`Auto-Pass`, `Needs Review`, `Critical Issue`).
   - Saves state to `.ocr-checkpoint.json`.

---

## Step 5: Parser & Cross-Field Validator (Block 5)

**Purpose:** Turn raw OCR text and bounding boxes into structured subject marks and identity fields, then cross-check them against the applicant's submitted Google Form data.

### How it works ([`parserService.ts`](src/lib/parser/parserService.ts), [`parserValidator.ts`](src/lib/parser/parserValidator.ts)):
1. **Row Clustering:**
   - Groups OCR detections into horizontal rows by bounding-box Y-center (`tolerancePx = 22`).
2. **Subject & Marks Extraction (Marksheets):**
   - Matches canonical subject names (`Tamil`, `English`, `Mathematics`, `Physics`, `Chemistry`, `Computer Science`, `Biology`, `Social Science`, `Science`) via `SUBJECT_ALIASES`.
   - Extracts numeric marks and digit-by-digit English mark words (e.g., `"ZERO EIGHT NINE"` → `89`) using `parseNumberWords`.
   - Detects internal OCR conflicts when printed digits and printed words on the same row disagree (`ocr_conflict`).
   - Sums extracted subject marks and compares against the OCR-printed grand total (`total_matches_sum`).
3. **Cross-Checking Against Form Data:**
   - Compares each extracted subject mark and identity field (name, DOB, community, Aadhaar last-4, etc.) against the applicant record from Block 1.
   - Assigns per-item verdicts: `match`, `mismatch`, `ocr_conflict`, `missing_in_ocr`, `missing_in_form`, or `out_of_range`.
4. **Output:**
   - Writes structured comparison JSONs to `parsed_results/<applicant_id>/<doc_id>_p<page>.json` and updates `.parser-checkpoint.json`.

---

## Step 6: Deterministic Scorer (Block 6)

**Purpose:** Combine signals from Blocks 2–5 into a single deterministic **Trust Score (0–100)**, **Verdict**, **Severity**, and pinpoint the exact disputed document/field/bounding box for reviewers.

### How it works ([`scorerService.ts`](src/lib/scorer/scorerService.ts), [`scorerRunner.ts`](src/lib/scorer/scorerRunner.ts)):
Starting from `score = 100`, `scoreApplicant()` applies deterministic deductions:
- **Block 5 Mismatches / Out-of-range:** `-25` per mismatched subject or field (`hasMismatchOrSumFail = true`).
- **Block 5 OCR Digit/Word Conflict:** `-10` per conflict (`hasMinorConfidence = true`).
- **Block 5 Marksheet Sum Mismatch:** `-15` if `total_matches_sum === false` (`hasMismatchOrSumFail = true`).
- **Block 2 Missing / Unreadable Reference:** `-15` per `missing_flag` document (`hasMissingOrUnreadable = true`).
- **Block 3 Unreadable Scan:** `-10` per `UNREADABLE` document (`hasMissingOrUnreadable = true`).
- **Block 4 Low Average OCR Confidence:** `-10` if applicant average OCR confidence `< 75%` (`hasMinorConfidence = true`).

Score is clamped to `[0, 100]`, and the final verdict/severity is assigned:
- **`Flagged` (`HIGH`):** Any mismatch, out-of-range mark, or marksheet sum failure.
- **`Needs Review` (`MEDIUM`):** Any missing document reference or unreadable scan.
- **`Needs Review` (`LOW`):** Minor OCR confidence issues or `score < 85`.
- **`Verified` (`NONE`):** Everything else (skips manual review).

**Output:** Saves `reports/<applicant_id>.json` and `.scorer-checkpoint.json`.

---

## Step 7: Manual Review & Applicant Views (Block 7)

**Purpose:** Present flagged and needs-review applicants to human reviewers with side-by-side form values, preprocessed images, and bounding-box highlights, and record final decisions.

### How it works ([`reviewService.ts`](src/lib/review/reviewService.ts)):
1. **Queue Construction (`buildManualReviewQueue`):**
   - Filters out `Verified` applicants (`in_manual_review === false`).
   - Merges existing decisions from `.review-decisions.json`.
   - Sorts `pending` cases before `resolved` cases, and within each group sorts by severity: `HIGH` → `MEDIUM` → `LOW`.
2. **Reviewer Actions:**
   - Reviewers inspect the disputed document image, bounding box (`disputed_bbox`), `entered_value`, and `uploaded_value` in the UI (`/review` and `/applicants`).
   - Submits a decision (`accept_entered`, `accept_uploaded`, or `reject`) with a reason and reviewer ID, persisted to `.review-decisions.json`.
