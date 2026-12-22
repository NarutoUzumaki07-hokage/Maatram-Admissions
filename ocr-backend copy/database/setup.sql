-- Server B migration, safe to repeat after the shared schema.
BEGIN;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS processing_step text NOT NULL DEFAULT 'fetch'
  CHECK (processing_step IN ('fetch','ocr'));
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS ocr_attempts integer NOT NULL DEFAULT 0;
ALTER TABLE work_files ADD COLUMN IF NOT EXISTS released_at timestamptz;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS submission_hash text;
CREATE TABLE IF NOT EXISTS worker_health (
  worker text PRIMARY KEY,
  heartbeat timestamptz NOT NULL DEFAULT now(),
  error_code text
);
CREATE INDEX IF NOT EXISTS active_checks ON checks(application_id)
  WHERE severity <> 'none' AND resolved_at IS NULL;
COMMIT;
