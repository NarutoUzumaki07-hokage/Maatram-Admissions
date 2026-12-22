-- name: bump_version
UPDATE applications SET version=version+1 WHERE id=%s RETURNING version;

-- name: enqueue_export
INSERT INTO sheet_exports(application_id,version) VALUES (%s,%s);

-- name: record_event
INSERT INTO events(application_id,actor,action,details,reason)
VALUES (%s,%s,%s,%s,%s);

-- name: aggregate
UPDATE applications SET ocr_state=CASE
WHEN EXISTS (SELECT FROM jobs WHERE application_id=%s AND state IN ('queued','running'))
  THEN 'processing'
WHEN EXISTS (SELECT FROM checks WHERE application_id=%s AND severity <> 'none' AND resolved_at IS NULL)
  OR EXISTS (SELECT FROM documents WHERE application_id=%s AND availability <> 'available')
  OR confirmed_total IS NULL THEN 'flagged'
ELSE 'successful' END WHERE id=%s RETURNING ocr_state;

-- name: renew
UPDATE jobs SET lease_until=now()+interval '5 minutes'
WHERE id=%s AND state='running' AND processing_step=%s
AND (CASE WHEN processing_step='ocr' THEN ocr_attempts ELSE attempts END)=%s
AND lease_until>clock_timestamp();
