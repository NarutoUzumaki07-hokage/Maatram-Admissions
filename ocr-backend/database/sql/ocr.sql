-- name: identity
SELECT full_name,date_of_birth,aadhaar_last4,community,annual_family_income FROM applications WHERE id=%s;

-- name: totals
SELECT reported_total,maximum_marks FROM academics
WHERE application_id=%s AND grade=%s;

-- name: subjects
SELECT subject_slot,reported_mark FROM subject_marks WHERE application_id=%s AND grade=%s;

-- name: next_job
SELECT j.id,j.application_id,j.document_id,d.kind,d.drive_revision,j.attempts,j.ocr_attempts
FROM jobs j JOIN documents d ON d.id=j.document_id
JOIN applications a ON a.id=j.application_id
JOIN work_files w ON w.job_id=j.id AND w.attempt=j.attempts
WHERE w.host_id=%s AND NOT w.cleanup_ready AND a.archived_at IS NULL
  AND a.review_state='pending' AND j.processing_step='ocr'
  AND ((j.state='queued' AND ready_at<=now()) OR (j.state='running' AND lease_until<now()))
ORDER BY ready_at,j.id LIMIT 1 FOR UPDATE OF j SKIP LOCKED;

-- name: claim
UPDATE jobs SET state='running',ocr_attempts=%s,lease_until=now()+interval '5 minutes'
WHERE id=%s;

-- name: lock_application
SELECT id FROM applications WHERE id=%s AND archived_at IS NULL
AND review_state='pending' FOR UPDATE;

-- name: lock_job
SELECT j.id FROM jobs j JOIN documents d ON d.id=j.document_id
WHERE j.id=%s AND j.application_id=%s AND j.state='running' AND j.processing_step='ocr'
  AND j.ocr_attempts=%s AND j.attempts=%s AND j.lease_until>clock_timestamp()
  AND d.drive_revision IS NOT DISTINCT FROM %s FOR UPDATE OF j;

-- name: retry
UPDATE jobs SET state='queued',lease_until=NULL,error_code=%s,
ready_at=now()+%s*interval '1 second' WHERE id=%s;

-- name: count_sheets
SELECT count(*) FROM documents WHERE application_id=%s AND kind='marks12';

-- name: confirm
UPDATE applications SET confirmed_total=%s,total_source='matched_marksheet'
WHERE id=%s AND total_source IS NULL AND NOT EXISTS (
    SELECT FROM checks WHERE application_id=%s AND severity<>'none' AND resolved_at IS NULL
    AND field_path LIKE 'marks12.%%');

-- name: page
INSERT INTO ocr_pages(job_id,page,layout,confidence,redacted_detections,extracted_fields)
VALUES %s;

-- name: check
INSERT INTO checks(application_id,job_id,page,field_path,result,confidence,
bbox,form_value,extracted_value,severity) VALUES %s;

-- name: unreadable
UPDATE documents SET availability='unreadable' WHERE id=%s;

-- name: finish
UPDATE jobs SET state=%s,lease_until=NULL,finished_at=now(),error_code=%s WHERE id=%s;

-- name: release
UPDATE work_files SET cleanup_ready=true,released_at=now()
WHERE job_id=%s AND attempt=%s;
