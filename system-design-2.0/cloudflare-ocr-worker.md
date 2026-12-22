# Cloudflare Workers AI OCR Service (`applicant-ocr-worker`)

API contract, runtime constraints, and deployment specification for the serverless Vision OCR microservice replacing local RapidOCR.

---

## 1. Platform Constraints & Neuron Budget

- **Model:** `@cf/meta/llama-3.2-11b-vision-instruct` (`env.PRIMARY_MODEL`)
- **Free Tier Caps:** 10,000 Neurons/day · 100,000 requests/day · 10 ms CPU/request · 128 MB RAM isolate · max 50 subrequests/invocation.
- **Zero Heavy Dependencies:** Only `wrangler`, `@cloudflare/workers-types`, and `typescript`. No `onnxruntime`, `tesseract.js`, `pdf-lib`, `pdfjs-dist`, `sharp`, or `canvas`.
- **Upstream Pre-Processing Contract:** Callers (`ocr-backend` Preprocessor or frontend client) MUST convert PDFs to single-page JPEG/PNG images, resize to **1024px–1280px** longest edge (JPEG quality ~80%), and send base64 Data URLs under **~2 MB** each.
- **Token Conservation:** `temperature: 0`, `max_tokens: 250`, minified JSON (~20–27 Neurons/image → ~370–500 images/day free).

---

## 2. Project Layout & `wrangler.jsonc`

```text
cloudflare-ocr-worker/
├── wrangler.jsonc
├── package.json
├── tsconfig.json
└── src/
    ├── index.ts   # Fetch router, CORS, X-API-Key auth, validation, Promise.allSettled batching
    ├── ocr.ts     # env.AI.run() call, prompt selection, fence stripping & JSON sanitization
    └── types.ts   # Env bindings, request/response & error interfaces
```

```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "applicant-ocr-worker",
  "main": "src/index.ts",
  "compatibility_date": "2026-12-01",
  "ai": {
    "binding": "AI"
  },
  "vars": {
    "ALLOWED_ORIGIN": "*",
    "PRIMARY_MODEL": "@cf/meta/llama-3.2-11b-vision-instruct",
    "MAX_IMAGES_PER_REQUEST": "5"
  }
}
```

---

## 3. API Contract

### `GET /health`
- **Auth:** Public (or `X-API-Key` optional).
- **Response (`200 OK`):**
```json
{
  "status": "ok",
  "model": "@cf/meta/llama-3.2-11b-vision-instruct"
}
```

### `POST /api/extract`
- **Auth:** `X-API-Key: <env.API_SECRET>` (returns `401 Unauthorized` when `API_SECRET` is configured and header is missing/invalid).
- **Method Guard:** Only `POST` and `OPTIONS` (CORS preflight); other methods return `405 Method Not Allowed`.
- **Request Body:**
```json
{
  "applicant_id": "APP-2026-001",
  "documents": [
    {
      "doc_id": "doc_1",
      "doc_kind": "aadhaar",
      "image_data_url": "data:image/jpeg;base64,/9j/4AAQ..."
    }
  ]
}
```
  - `documents`: required non-empty array, length `1..5` (`MAX_IMAGES_PER_REQUEST`).
  - `doc_kind` *(optional)*: `"aadhaar" | "marks10" | "marks12" | "community_certificate" | "income_certificate"` — selects the compact minified JSON schema extension (base schema stays default when omitted).
  - `image_data_url`: required string matching `^data:image/(jpeg|jpg|png|webp);base64,` with decoded/base64 size `< 2 MB`.

- **Success Response (`200 OK`):**
```json
{
  "applicant_id": "APP-2026-001",
  "processed_count": 1,
  "elapsed_ms": 2340,
  "results": [
    {
      "doc_id": "doc_1",
      "status": "success",
      "data": {
        "document_type": "ID Card",
        "full_name": "ARUN KUMAR",
        "date_of_birth": "14-05-2002",
        "id_number": "XXXX-XXXX-1234",
        "issue_date": null,
        "confidence": "high"
      }
    }
  ]
}
```
- **Per-Item Parse Failure (`200 OK`, isolated via `Promise.allSettled`):**
```json
{
  "doc_id": "doc_2",
  "status": "parse_error",
  "raw_text": "..."
}
```
- **Error Responses:**
  - `400 Bad Request` (`INVALID_PAYLOAD` / `IMAGE_TOO_LARGE` / `INVALID_DATA_URL`)
  - `401 Unauthorized` (`UNAUTHORIZED`)
  - `405 Method Not Allowed` (`METHOD_NOT_ALLOWED`)
  - `429 Too Many Requests` (when `env.AI.run` throws quota `429` or code `4006`):
    ```json
    {
      "error": "DAILY_FREE_QUOTA_EXCEEDED",
      "reset_utc": "00:00 UTC"
    }
    ```

---

## 4. Document Prompt Strategy (`max_tokens: 250`, `temperature: 0`)

- **Base Schema (Default / `aadhaar`):**
  `{"document_type":null,"full_name":null,"date_of_birth":null,"id_number":null,"issue_date":null,"confidence":"high|medium|low"}`
- **Extended Minified Schemas (when `doc_kind` is supplied by `ocr-backend`):**
  - `marks10` / `marks12`: `{"document_type":"marks10|marks12","full_name":null,"register_number":null,"passing_year":null,"total":null,"subjects":{"Tamil":null,"English":null},"confidence":"high|medium|low"}` *(all printed subject totals as integer values)*.
  - `community_certificate`: `{"document_type":"community_certificate","full_name":null,"community":null,"caste":null,"issue_date":null,"confidence":"high|medium|low"}`.
  - `income_certificate`: `{"document_type":"income_certificate","full_name":null,"annual_income":null,"issue_date":null,"confidence":"high|medium|low"}`.

---

## 5. Deployment Runbook

```bash
npm install
npx wrangler login
# One-time Meta Llama 3.2 Vision license acceptance:
npx wrangler ai run @cf/meta/llama-3.2-11b-vision-instruct --json '{"prompt":"agree"}'
npx wrangler secret put API_SECRET
npx wrangler deploy
```
