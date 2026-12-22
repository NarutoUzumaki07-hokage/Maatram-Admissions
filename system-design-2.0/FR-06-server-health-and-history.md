# FR-06 — Server Health, Worker Heartbeats & Processing History

## 1. Functional Requirement
Display the health of both the Next.js application server (`Server A`) and the Python FastAPI + Cloudflare Vision worker supervisor (`Server B`), including individual worker heartbeats, job backlog counts (`queued`, `running`, `failed`), expired leases, cleanup delays, export lag, stage counts, and immutable historical audit logs (`events`). A stalled worker must be flagged as degraded even while FastAPI continues responding to HTTP requests.

---

## 2. Implementation Plan (System Design 2.0)

1. **Worker Heartbeats (`worker_health`):**
   - Every Server B background worker (`import`, `cleanup`, `fetch-*`, `ocr-*`, optional `export`) calls `beat(db, worker_name, error_code)` on every cycle.
   - `services/health.py` evaluates `healthy_workers` (`heartbeat > now() - interval '2 minutes'` and `error_code IS NULL`), `expired_jobs` (`state='running' AND lease_until < now()`), `overdue_cleanups`, `low_disk` (`< 1 GiB`), and `export_lag`.
2. **Server B & Cloudflare Worker Health (`GET /internal/v1/health` + `GET {CLOUDFLARE_OCR_WORKER_URL}/health`):**
   - Server B health endpoint is protected by a 32+ char `HEALTH_TOKEN` bearer secret; returns `200` (`healthy` or `degraded`), `401`/`403` on auth failure, or `503` if Postgres is down.
   - Server A / Server B probes Cloudflare OCR Worker `GET /health` (`200 OK` `{ "status": "ok", "model": "@cf/meta/llama-3.2-11b-vision-instruct" }`) and surfaces `DAILY_FREE_QUOTA_EXCEEDED` (`429`) in `jobs.error_code` if the daily 10,000-Neuron cap is reached.
3. **Server A Aggregation (`GET /api/v1/operations` & `GET /api/v1/events`):**
   - Server A probes Postgres + `sheet_exports` lag + Server B `/internal/v1/health` (short timeout so Server B downtime shows cleanly without hanging the dashboard).
   - Server A serves the historical audit timeline from `events` via `GET /api/v1/events` (and `import` history in `/dashboard?view=history`).

---

## 3. API Design

### A. Server B Internal Health (`GET /internal/v1/health`)

- **Request Headers:** `Authorization: Bearer <HEALTH_TOKEN>`
- **Response (`200 OK`):**
```json
{
  "status": "healthy",
  "observed_at": "2026-12-18T12:45:00Z",
  "worker_heartbeat": "2026-12-18T12:44:52Z",
  "queued_jobs": 2,
  "running_jobs": 1,
  "oldest_pending_seconds": 14,
  "overdue_cleanups": 0
}
```

### B. Server A Combined Operations (`GET /api/v1/operations`)

- **Response (`200 OK`):**
```json
{
  "server_a": { "status": "healthy", "database": "connected" },
  "server_b": {
    "reachable": true,
    "status": "degraded",
    "reasons": ["workers_unhealthy"],
    "workers": { "total": 9, "healthy": 8 },
    "jobs": { "queued": 2, "running": 1, "failed": 0, "expired": 0 },
    "overdue_cleanups": 0
  },
  "cloudflare_vision": {
    "reachable": true,
    "status": "ok",
    "model": "@cf/meta/llama-3.2-11b-vision-instruct"
  },
  "exports": { "pending": 1, "lagging": false }
}
```

### C. Audit & Processing History (`GET /api/v1/events`)

- **Query Parameters:** `application_id`, `action`, `cursor`, `limit` (`1..100`)
- **Response (`200 OK`):**
```json
{
  "items": [
    {
      "id": "901",
      "application_id": "42",
      "actor": "ocr",
      "action": "assessed",
      "reason": null,
      "details": {
        "job_id": 103,
        "provider": "cloudflare_vision",
        "confidence": 96.5,
        "pages": 1,
        "issues": 0,
        "duration_ms": 1420
      },
      "occurred_at": "2026-12-18T12:44:10Z"
    }
  ],
  "next_cursor": null
}
```

---

## 4. Database Tables & Exact Fields

| Table | Exact Columns Used |
|---|---|
| `worker_health` | `worker`, `heartbeat`, `error_code` |
| `jobs` | `id`, `state`, `ready_at`, `lease_until`, `error_code` |
| `work_files` | `job_id`, `attempt`, `cleanup_ready`, `released_at`, `deleted_at` |
| `sheet_exports` | `application_id`, `version`, `attempts`, `retry_at`, `exported_at`, `error_code` |
| `events` | `id`, `application_id`, `actor`, `action`, `reason`, `details`, `occurred_at` |
| `verification_queue` | `id`, `stage`, `queue` |

---

## 5. Supporting SQL Queries

```sql
-- 1. Record worker heartbeat (database/sql/health.sql)
INSERT INTO worker_health (worker, error_code)
VALUES (%s, %s)
ON CONFLICT (worker) DO UPDATE
SET heartbeat = now(), error_code = excluded.error_code;

-- 2. Job queue, lease expiry, and worker health probe
SELECT
  count(*) FILTER (WHERE state = 'queued')::int AS queued,
  count(*) FILTER (WHERE state = 'running')::int AS running,
  count(*) FILTER (WHERE state = 'failed')::int AS failed,
  extract(epoch FROM now() - min(ready_at))::int AS oldest_pending_seconds,
  count(*) FILTER (WHERE state = 'running' AND lease_until < now())::int AS expired_leases
FROM jobs
WHERE state IN ('queued', 'running', 'failed');

SELECT min(heartbeat) AS oldest_heartbeat,
       count(*) FILTER (WHERE error_code IS NULL AND heartbeat > now() - interval '2 minutes')::int AS healthy_workers
FROM worker_health
WHERE worker = ANY(%s);

-- 3. Overdue local cleanup count
SELECT count(*)::int
FROM work_files
WHERE cleanup_ready AND deleted_at IS NULL
  AND (released_at IS NULL OR released_at < now() - interval '15 minutes');

-- 4. Paginated event history feed (Server A)
SELECT id::text, application_id::text, actor, action, reason, details, occurred_at
FROM events
WHERE ($1::bigint IS NULL OR application_id = $1)
  AND ($2::text IS NULL OR action = $2)
ORDER BY occurred_at DESC, id DESC
LIMIT $3;
```
