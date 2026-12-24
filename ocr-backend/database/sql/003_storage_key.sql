-- System Design 3.0 additive migration: allow cloud object storage keys for fetched originals.
BEGIN;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS storage_key text;
COMMIT;
