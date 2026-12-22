-- name: schema_probe
SELECT a.submission_hash, j.processing_step, j.ocr_attempts, f.released_at, h.heartbeat
FROM applications a, jobs j, work_files f, worker_health h
LIMIT 0;

-- name: heartbeat
INSERT INTO worker_health(worker,error_code) VALUES (%s,%s)
ON CONFLICT (worker) DO UPDATE SET heartbeat=now(),error_code=excluded.error_code;

-- name: counts
SELECT count(*) FILTER (WHERE state='queued'),
count(*) FILTER (WHERE state='running'),
extract(epoch FROM now()-min(ready_at))::int,
count(*) FILTER (WHERE lease_until<now())
FROM jobs WHERE state IN ('queued','running');

-- name: overdue
SELECT count(*) FROM work_files WHERE cleanup_ready AND deleted_at IS NULL
AND (released_at IS NULL OR released_at<now()-interval '15 minutes');

-- name: workers
SELECT min(heartbeat),count(*) FILTER (WHERE error_code IS NULL
AND heartbeat>now()-interval '2 minutes') FROM worker_health WHERE worker=ANY(%s);

-- name: lag
SELECT EXISTS (SELECT FROM sheet_exports WHERE exported_at IS NULL AND
(attempts>0 OR retry_at<now()-interval '10 minutes'));
