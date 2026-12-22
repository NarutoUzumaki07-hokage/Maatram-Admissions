-- name: next_job
SELECT j.id,j.application_id,j.document_id,d.drive_file_id,j.attempts
FROM jobs j JOIN documents d ON (d.id,d.application_id)=(j.document_id,j.application_id)
JOIN applications a ON a.id=j.application_id
WHERE a.archived_at IS NULL AND a.review_state='pending' AND processing_step='fetch'
  AND ((j.state='queued' AND ready_at<=now()) OR (j.state='running' AND lease_until<now()))
ORDER BY ready_at,j.id LIMIT 1 FOR UPDATE OF j SKIP LOCKED;

-- name: claim
UPDATE jobs SET state='running',attempts=%s,lease_until=now()+interval '5 minutes'
WHERE id=%s;

-- name: release_old
UPDATE work_files SET cleanup_ready=true,released_at=now() WHERE job_id=%s AND NOT cleanup_ready;

-- name: track
INSERT INTO work_files(job_id,attempt,host_id) VALUES (%s,%s,%s);

-- name: lock_application
SELECT version FROM applications WHERE id=%s AND archived_at IS NULL
AND review_state='pending' FOR UPDATE;

-- name: lock_job
SELECT id FROM jobs WHERE id=%s AND application_id=%s AND attempts=%s
AND state='running' AND processing_step='fetch' AND lease_until>clock_timestamp() FOR UPDATE;

-- name: finish
UPDATE jobs SET state=%s,processing_step=%s,lease_until=NULL,error_code=%s,
ready_at=now()+%s*interval '1 second',finished_at=CASE WHEN %s THEN now() END WHERE id=%s;

-- name: update_document
UPDATE documents SET availability=%s,drive_revision=%s
WHERE id=%s AND application_id=%s AND drive_file_id=%s;

-- name: release
UPDATE work_files SET cleanup_ready=true,released_at=now() WHERE job_id=%s AND attempt=%s;

-- name: issue
INSERT INTO checks(application_id,job_id,field_path,result,severity)
VALUES (%s,%s,%s,%s,'high');

-- name: cleanable
SELECT j.application_id,w.job_id,w.attempt FROM work_files w JOIN jobs j ON j.id=w.job_id
WHERE w.host_id=%s AND w.cleanup_ready AND w.deleted_at IS NULL
  AND (w.attempt<j.attempts OR j.state IN ('done','failed') OR
       (j.state='queued' AND j.processing_step='fetch'))
FOR UPDATE OF w SKIP LOCKED;

-- name: deleted
UPDATE work_files SET deleted_at=now() WHERE job_id=%s AND attempt=%s;
