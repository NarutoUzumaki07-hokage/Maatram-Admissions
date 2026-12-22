# FR-07 — Continuous External Google Sheet Export / Backup

## 1. Functional Requirement
Continuously mirror each application's status, stage, eligibility, confirmed total, hold state, and open issue count to a dedicated backup Google Sheet (`EXPORT_SPREADSHEET_ID` / `EXPORT_TAB`). Exports must be durable across server outages and recover pending work without duplicating rows or overwriting a newer version with an older snapshot.

---

## 2. Implementation Plan (System Design 2.0)

> **Status in 2.0:** **Unchanged.** Uses the existing transactional outbox table (`sheet_exports`) and `services/exporter.py`.

1. **Transactional Outbox Enqueue:**
   - Every visible application change (intake in `importer.py`, Vision assessment in `ocr.py`, manual edit/resolution/decision in Server A) atomically increments `applications.version` and inserts `(application_id, version)` into `sheet_exports`.
2. **Continuous Export Worker (`export` worker in `services/exporter.py`):**
   - Claims the oldest unexported record (`exported_at IS NULL AND retry_at <= now()`).
   - Acquires a PostgreSQL transaction/session advisory lock (`pg_try_advisory_lock(application_id)`) so no two exporters write the same row concurrently.
   - Reads the latest `applications` snapshot + active `checks` count.
   - Validates the target backup tab header (`A1:K1` == `COLUMNS`) and checks row `A{id+1}:K{id+1}` in the backup sheet to prevent overwriting a higher `version`.
   - Writes row `A{id+1}:K{id+1}` via Google Sheets `PUT` (`valueInputOption=RAW`) and verifies the echoed response matches `values`.
   - On success: marks `sheet_exports.exported_at = now()` for `version <= current_version`.
   - On failure: increments `attempts` and sets exponential backoff `retry_at = now() + 30s * least(10, attempts + 1)` + `error_code`.

---

## 3. API Design

### Outgoing External API (Server B → Google Sheets)

- **Header & Conflict Read:** `GET https://sheets.googleapis.com/v4/spreadsheets/{EXPORT_SPREADSHEET_ID}/values/{encodedTabRange}`
- **Row Upsert:**
  - `PUT https://sheets.googleapis.com/v4/spreadsheets/{EXPORT_SPREADSHEET_ID}/values/{encodedTabRange}?valueInputOption=RAW&includeValuesInResponse=true`
  - **Request Body:**
  ```json
  {
    "values": [
      [
        "42",
        "9",
        "2026-12-18T04:30:00+00:00",
        "tele_verification_ready",
        "successful",
        "cleared",
        "meets_cutoff",
        "560",
        "False",
        "False",
        "0"
      ]
    ]
  }
  ```
  - **Response Verification:** Ensures `updatedData.values[0]` matches the sent row exactly before acknowledging in Postgres.

### Monitoring Visibility (Server A `GET /api/v1/operations`)

- Reports `pending_exports` (`exported_at IS NULL`) and `export_lag` (`attempts > 0` or `retry_at < now() - interval '10 minutes'`).

---

## 4. Database Tables & Exact Fields

| Table | Exact Columns Used |
|---|---|
| `sheet_exports` | `application_id`, `version`, `attempts`, `retry_at`, `error_code`, `exported_at` |
| `applications` | `id`, `version`, `submitted_at`, `stage`, `ocr_state`, `review_state`, `eligibility`, `confirmed_total`, `on_hold`, `archived_at` |
| `checks` | `application_id`, `severity`, `resolved_at` |

---

## 5. Supporting SQL Queries

```sql
-- 1. Fetch next eligible export application (database/sql/exporter.sql)
SELECT application_id
FROM sheet_exports
WHERE exported_at IS NULL AND retry_at <= now()
ORDER BY retry_at, application_id
LIMIT 1;

-- 2. Acquire per-application advisory lock
SELECT pg_try_advisory_lock(%s);

-- 3. Read authoritative current snapshot
SELECT id, version, submitted_at, stage, ocr_state, review_state, eligibility,
       confirmed_total, on_hold, archived_at IS NOT NULL,
       (SELECT count(*) FROM checks WHERE application_id = a.id AND severity <> 'none' AND resolved_at IS NULL)
FROM applications a
WHERE id = %s;

-- 4. Acknowledge all versions up to exported snapshot
UPDATE sheet_exports
SET exported_at = now(), error_code = NULL
WHERE application_id = %s AND version <= %s AND exported_at IS NULL;

-- 5. Schedule retry on transient Google Sheets error
UPDATE sheet_exports
SET attempts = attempts + 1,
    error_code = %s,
    retry_at = now() + interval '30 seconds' * least(10, attempts + 1)
WHERE application_id = %s AND version <= %s AND exported_at IS NULL;

-- 6. Release advisory lock
SELECT pg_advisory_unlock(%s);
```
