# FR-10 — Local File Retention, Lease Safety & Verified Cleanup

## 1. Functional Requirement
Store downloaded Google Drive documents and temporary artifacts locally on the Python worker host only while downloading and running Cloudflare Workers AI Vision + validation. Flag files as cleanup-ready only **after** database results are committed, delete them safely via a dedicated cleanup worker when `CLEANUP_ENABLED=1`, record `deleted_at`, and retry failed deletions without deleting active evidence.

---

## 2. Implementation Plan (System Design 2.0)

> **Status in 2.0:** **Unchanged.** Reuses `work_files` lease & cleanup tracking (`services/fetcher.py` + `database/sql/fetcher.sql`).

1. **Isolated Attempt Directories:**
   - Fetcher creates `var/ocr/{application_id}/{job_id}/{attempt}/` (`mode=0o700`), writes `download.part`, validates file integrity, and renames to `original`.
   - Inserts a `work_files(job_id, attempt, host_id)` row with `cleanup_ready = false` before downloading.
   - Because System Design 2.0 converts PDF/image pages **in memory** inside `prepare_for_vision()` right before calling Cloudflare Workers AI Vision, no permanent preprocessed PNG copies accumulate on disk.
2. **Release After DB Commit:**
   - Only inside the final atomic transaction where `ocr_pages`, `checks`, and `jobs.state = 'done'` commit (`services/ocr.py`) does Server B set `work_files.cleanup_ready = true, released_at = now()`.
   - A failed database write rolls back `cleanup_ready`, preserving active files for retry.
3. **Cleanup Worker (`cleanup`, every 30s):**
   - When `CLEANUP_ENABLED=1`, claims `work_files` rows on the current `host_id` (`FOR UPDATE OF w SKIP LOCKED`) where `cleanup_ready = true AND deleted_at IS NULL` and the attempt is superseded (`w.attempt < j.attempts`) or finished (`j.state IN ('done','failed')`) or re-queued for fetch.
   - Unlinks `download.part` and `original`, then sets `work_files.deleted_at = now()`.
   - Note: `Server A` previews after cleanup fetch the pinned `documents.drive_revision` from Google Drive (or local file if `CLEANUP_ENABLED=0`).

---

## 3. API Design

### Operations Visibility (Server A `GET /api/v1/operations` ← Server B `GET /internal/v1/health`)

- **Field:** `overdue_cleanups` (`integer`)
- **Alert Condition:** `cleanup_ready = true AND deleted_at IS NULL AND (released_at IS NULL OR released_at < now() - interval '15 minutes')` sets Server B health `status = "degraded"` with reason `"cleanup_overdue"`.

---

## 4. Database Tables & Exact Fields

| Table | Exact Columns Used |
|---|---|
| `work_files` | `job_id`, `attempt`, `host_id`, `cleanup_ready`, `released_at`, `deleted_at` |
| `jobs` | `id`, `state`, `processing_step`, `attempts` |
| `documents` | `id`, `drive_file_id`, `drive_revision` |

---

## 5. Supporting SQL Queries

```sql
-- 1. Register local attempt workspace before download (database/sql/fetcher.sql)
INSERT INTO work_files (job_id, attempt, host_id)
VALUES (%s, %s, %s);

-- 2. Release old attempt files on retry
UPDATE work_files
SET cleanup_ready = true, released_at = now()
WHERE job_id = %s AND NOT cleanup_ready;

-- 3. Release current attempt only when Vision/OCR DB commit succeeds (database/sql/ocr.sql)
UPDATE work_files
SET cleanup_ready = true, released_at = now()
WHERE job_id = %s AND attempt = %s;

-- 4. Claim cleanable files owned by this worker host
SELECT j.application_id, w.job_id, w.attempt
FROM work_files w
JOIN jobs j ON j.id = w.job_id
WHERE w.host_id = %s
  AND w.cleanup_ready
  AND w.deleted_at IS NULL
  AND (w.attempt < j.attempts OR j.state IN ('done', 'failed') OR (j.state = 'queued' AND j.processing_step = 'fetch'))
FOR UPDATE OF w SKIP LOCKED;

-- 5. Mark cleanup verified
UPDATE work_files
SET deleted_at = now()
WHERE job_id = %s AND attempt = %s;
```
