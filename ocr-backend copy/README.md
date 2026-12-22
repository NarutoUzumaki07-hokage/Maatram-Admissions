# KK360 · Server B

One FastAPI process supervises Google Sheets intake, Drive downloads, OCR, cleanup and backup. PostgreSQL coordinates all work. The dashboard and admission decisions belong to [Server A](../system-design/api-server-a.md).

## Where to look

| Folder or file | Responsibility |
| --- | --- |
| [main.py](main.py) | Create the FastAPI app, register routes and start the supervisor through the app lifespan. |
| [routes](routes/health.py) | Map the only HTTP endpoint, `GET /internal/v1/health`, to its controller. |
| [controllers](controllers/health.py) | Check the bearer token and return the HTTP response. |
| [services](services/) | Handle intake, downloads, OCR, validation, cleanup, export and health reporting. |
| [workers](workers/) | Start, supervise and dispatch background tasks directly to services. |
| [database](database/) | Run parameterized queries from [database/sql](database/sql/) and manage job claims and leases. |
| [run.py](run.py) | Run individual tasks or start the same server with `python run.py serve`. |
| [tests](tests/) | Exercise the pipeline with synthetic inputs. |

The SQL files under `database/sql/` contain named queries used at runtime. Apply only the schema and setup scripts shown below.

## Start locally

Run commands from `ocr-backend` on one private host with Python 3.12. The server and CLI automatically read `.env` beside `main.py`. Existing environment variables take precedence. Keep this file private. For deployments, supply secrets through the host environment.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

For a local test, use a dedicated PostgreSQL database. Paste its complete connection string into `DATABASE_URL` in the existing `.env`. Keep the provider's TLS parameters. If building a URL manually, percent-encode special characters in the username and password. A fresh checkout needs these settings in `ocr-backend/.env`.

```dotenv
DATABASE_URL='postgresql://USER:PASSWORD@HOST:5432/DATABASE'
SPREADSHEET_ID='replace-with-response-sheet-id'
SHEET_NAME='Form Responses 1'
SHEET_DATE_ORDER=MDY
HEALTH_TOKEN=''
FETCH_WORKERS=5
OCR_WORKERS=3
CLEANUP_ENABLED=0
```

For a fresh checkout, generate a private `HEALTH_TOKEN` with `python -c "import secrets; print(secrets.token_urlsafe(32))"`. Keep an existing token if one was already generated.

Run `python run.py check-db` with the project dependencies installed. It uses a read-only transaction to check the connection and selected worker columns without returning applicant rows, contacting Google or starting workers. It does not check write permissions. If connected but the schema is missing, verify the target database before setup.

The following setup commands use an administrator connection supplied separately as a shell variable. The psql client does not load the Python project's `.env`.

```powershell
# New empty database only
psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f ../system-design/schema.sql

# New or existing KK360 database with the shared schema
psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f database/setup.sql
```

Stop workers and back up an existing database first. The worker migration is repeatable. If jobs existed before processing_step was introduced, verify their stage before restart. Old submissions without submission_hash require reconciliation before applying edited rows. Use a separate restricted runtime login. Keep approval columns and the ability to change review decisions outside its grants.

For local keyless access, sign in to Google Application Default Credentials as the service account you can impersonate. A successful gcloud CLI token test alone does not set up Python credentials.

```powershell
gcloud auth application-default login --impersonate-service-account=SERVICE_ACCOUNT_EMAIL
```

Share the input Sheet and its uploaded files with that account as Viewer. Give it Editor access only to a separate backup spreadsheet. Keep credentials outside the repository. For a deployed service use the host's workload identity.

```powershell
# Starting the server begins live intake, downloads and OCR.
# Set these only after preparing the separate backup tab described below.
# $env:EXPORT_SPREADSHEET_ID = 'replace-with-backup-sheet-id'
# $env:EXPORT_TAB = 'Backup'
.\.venv\Scripts\python.exe main.py
```

Run a single instance per database on localhost port 8000. Do not multiply the supervisor with Uvicorn workers. Limit access to the runtime directory to the service account. Use encrypted storage. Stop with Ctrl+C. Restart after changing flags. Supply the same health token to both servers and rotate it together. Use TLS at the private proxy if the servers are on separate hosts.

## Check the service

In a shell with the same HEALTH_TOKEN set explicitly, call the [private health endpoint](../system-design/api-server-b.md).

```powershell
Invoke-RestMethod 'http://127.0.0.1:8000/internal/v1/health' -Headers @{Authorization="Bearer $env:HEALTH_TOKEN"}
```

Missing authentication returns 401, invalid tokens 403 and database failures 503. A 200 response includes worker heartbeat, queue counts, oldest pending age and overdue cleanup count. Expect degraded while models start, if export is disabled, on failed or stale workers (two minutes), expired claims, cleanup backlog, export problems or less than 1 GiB free. Inspect worker_health for the individual heartbeat and last error. Long tasks can report stale until the next cycle.

## Watch the stages

The terminal shows a timestamp and process ID for each stage. `IMPORT` reports committed rows, duplicates and rejections. Follow the same app and job numbers from `FETCH` through `OCR`. The OCR line shows the expected document, detected layout, lowest page confidence, review flags and the application's current OCR state. A high confidence value measures how well the text was read. Check the layout separately. `wrong_or_unknown` covers both conflicting types and an unrecognized layout.

To follow the saved test run from the project root, use `Get-Content .\ocr-backend\var\live-test.log -Wait`. Press Ctrl+C to stop watching. The server normally writes to the terminal. To save a new run from `ocr-backend`, after configuring Google credentials, run the following command once in place of the normal start command.

```powershell
New-Item -ItemType Directory -Force var | Out-Null
.\.venv\Scripts\python.exe main.py 2>&1 | Tee-Object -FilePath .\var\server.log
```

Keep logs private. To verify the final queue without reading form answers, use this read-only query.

```sql
SELECT id, ocr_state, queue, stage FROM verification_queue ORDER BY id;
```

## What runs

| Process | Work |
| --- | --- |
| Import | Scan the sheet every 30 seconds. Commit each application, two grades, subject marks, slots, issues, jobs, event and export intent together. |
| Fetch | Five independent workers by default. Claim a document, check its Drive revision, byte count and checksum, then queue OCR. |
| OCR | Three processes by default. Each keeps one RapidOCR model loaded. Workers claim separate documents. |
| Cleanup | Every 30 seconds, evaluate both release flags and the job state. |
| Export | When configured, send pending status updates to the backup Sheet and retry failures. |

For one-off runs, use `python run.py import`, `fetch`, `ocr`, `cleanup` or `export` in the virtual environment. Import and cleanup run once. The other commands drain currently eligible work. The optional `python run.py check-sheets PATH_TO_ENV_FILE` only tests public sample access with VITE_GOOGLE_API_KEY.

## Input and review rules

- The [importer](services/importer.py) accepts the original [59 ordered headers](services/headers.json) and the 60-column Form Responses 1 layout. It checks the full header sequence before importing. See the [column mapping](../system-design/database.md).
- For the 60-column layout, the four group marks are Maths, Physics, Chemistry and Computer Science. New imports store named subject slots. Anonymous group slots in earlier imports and the 59-column sample require manual review before confirmation. The final upload is optional. An uploaded income certificate goes through OCR and requires manual review because no income verification rule is defined.
- Before the first import, consider adding a protected `submission_id` column in BI for the current sheet or BH for the original sample. Set its values once and keep the tab name stable. An identical replay is skipped. Reusing an ID with changed data rejects the row for reconciliation. Without IDs, the full trimmed row determines identity, so edits create separate submissions. This does not identify a person across submissions.
- The sample uses month/day/year, 24-hour submission times with seconds and India time. Set DMY for day/month/year. Check dates and duplicate subject headers before going live. A malformed row rolls back independently. The importer reports its row number.
- Required documents are the two marksheets, community certificate and Aadhaar. Missing, denied or invalid documents get checks. Drive accepts PDFs up to 30 pages and single-frame PNG, JPEG or WebP, up to 15 MiB. Images over 40 megapixels fail processing.
- OpenCV checks shape, size and sharpness, corrects small text skew, conditionally filters noise, thresholds pages and crops large blank margins. PDFs render up to 200 DPI and 2600 pixels on the long side. Image orientation uses EXIF. Bounding boxes refer to the upright image scaled to at most 2000 pixels on the long side before deskew.
- The parser matches subjects by name and locates the final marks column using its heading. Every page must match the expected layout. Embedded PDF text can flag a conflict but cannot validate a field. Check grade totals, digit words, name, DOB, Aadhaar last four digits and community. Unrecognized layouts, missing values and conflicting numbers require review. Support is limited for multilingual, rotated and multi-column scans. Calibrate formats and thresholds on reviewed samples before making real eligibility decisions.
- A document uses the lowest page mean. Below 80 or any missing page score triggers review. Critical fields require at least 90. Only a single clean matching 12th marksheet with a valid sum on the 600-point scale can confirm the total. PostgreSQL flags confirmed totals below 490. Admin confirmation is preserved. Approval always belongs to Server A.

## Recovery and retention

A five-minute lease is renewed during active work, up to twenty renewals. Expired claims can be recovered. A stale attempt cannot commit. Transfer and OCR errors retry after 30, 120 and 300 seconds. Inspect jobs.error_code and checks after exhaustion.

Each file lives under `var/ocr/<application_id>/<job_id>/<fetch_attempt>/original`. OCR retries reuse that attempt. Processing happens in memory. Persisted page data contains detection boxes, scores and selected parsed fields. Treat all data as sensitive.

Successful OCR releases the original in the same transaction as the saved results. Failed or superseded fetch attempts can be released separately. Cleanup requires CLEANUP_ENABLED=1, work_files.cleanup_ready, matching host and an eligible job state. Default cleanup is off. Monitor disk usage and enable it after verifying Drive revision access. Terminal OCR errors retain originals for investigation. Review those separately before release.

## Backup Sheet

Create a dedicated tab named Backup with the following eleven headers in A1:K1. Allow enough rows for the highest application ID plus one. Never sort the tab or insert rows. Separate test and production backups.

```text
application_id	version	submitted_at	stage	ocr_state	review_state	eligibility	confirmed_total	on_hold	archived	open_issues
```

The exporter writes literal values to row ID + 1. It verifies Google's returned values before acknowledging pending versions. Conflicting IDs, newer versions or wrong headers stop the write. This is a status mirror. Maintain separate encrypted database backups for full recovery.

## Tests

Install `httpx` for FastAPI TestClient. Set TEST_DATABASE_URL to a disposable PostgreSQL database and run `python -m unittest -v`. Database tests create separate schemas and use synthetic fixtures. Discard the database afterwards. Without TEST_DATABASE_URL the database tests skip.

## OCR performance

Run `python -m tests.benchmark_ocr path/to/one.pdf path/to/two.png` with representative test files. It runs six process and thread combinations locally. It reports elapsed time including startup, individual document timings, recognized layouts and field names for single-page inputs. Optional psutil supplies memory estimates. The benchmark does not compare against form values or update the database.

Worker logs include render, preprocessing, detection, orientation, recognition, validation and database timings in milliseconds. The final duration includes commit time. Stage totals can differ because of conversion and scheduling overhead.
