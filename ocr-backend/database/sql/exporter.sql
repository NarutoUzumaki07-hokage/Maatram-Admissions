-- name: pending
SELECT application_id FROM sheet_exports WHERE exported_at IS NULL
AND retry_at<=now() ORDER BY retry_at,application_id LIMIT 1;

-- name: lock
SELECT pg_try_advisory_lock(%s);

-- name: snapshot
SELECT id,version,submitted_at,stage,ocr_state,review_state,eligibility,
confirmed_total,on_hold,archived_at IS NOT NULL,
(SELECT count(*) FROM checks WHERE application_id=a.id AND severity<>'none' AND resolved_at IS NULL)
FROM applications a WHERE id=%s;

-- name: retry
UPDATE sheet_exports SET attempts=attempts+1,error_code=%s,
retry_at=now()+interval '30 seconds'*least(10,attempts+1)
WHERE application_id=%s AND version<=%s AND exported_at IS NULL;

-- name: acknowledge
UPDATE sheet_exports SET exported_at=now(),error_code=NULL
WHERE application_id=%s AND version<=%s AND exported_at IS NULL;

-- name: unlock
SELECT pg_advisory_unlock(%s);
