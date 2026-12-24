-- Maatram KK360 — System Design 3.0 Canonical PostgreSQL Schema
-- Root schema combining:
--   Part A: Existing Super Admin / Importer / OCR / Verification schema (authoritative)
--   Part B: Proposed Tele-Verification (TV) Admin Homepage tables (PENDING APPROVAL)
-- Note: Volunteer weekly availability & custom form builder tables will be added in Prompt 3.

BEGIN;

-- ============================================================================
-- PART A: EXISTING CORE SCHEMA (Super Admin, Importer, OCR, Verification)
-- ============================================================================

CREATE TABLE IF NOT EXISTS applications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_key text NOT NULL UNIQUE,
  submitted_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  submission_hash text,
  full_name text,
  date_of_birth date,
  aadhaar_last4 text CHECK (aadhaar_last4 ~ '^[0-9]{4}$'),
  mobile text,
  email text,
  nationality text,
  community text,
  gender text,
  blood_group text,
  father_name text,
  father_occupation text,
  father_mobile text,
  mother_name text,
  mother_occupation text,
  mother_mobile text,
  guardian_details text,
  annual_family_income numeric(14,2) CHECK (annual_family_income >= 0),
  has_siblings boolean,
  sibling_count integer CHECK (sibling_count >= 0),
  sibling_details text,
  street text,
  village_town text,
  district text,
  state text,
  pincode text,
  same_address boolean,
  permanent_address text,
  preferred_stream text,
  ocr_state text NOT NULL DEFAULT 'processing' CHECK (ocr_state IN ('processing','successful','flagged')),
  review_state text NOT NULL DEFAULT 'pending' CHECK (review_state IN ('pending','cleared','rejected')),
  approved_by text CHECK (btrim(approved_by) <> ''),
  approved_at timestamptz,
  stage text GENERATED ALWAYS AS (
    CASE WHEN approved_at IS NULL THEN 'verification' ELSE 'tele_verification_ready' END
  ) STORED,
  on_hold boolean NOT NULL DEFAULT false,
  confirmed_total integer CHECK (confirmed_total >= 0),
  total_source text CHECK (total_source IN ('matched_marksheet','admin_marksheet')),
  CHECK ((confirmed_total IS NULL) = (total_source IS NULL)),
  CHECK ((approved_at IS NULL) = (approved_by IS NULL)),
  CHECK ((approved_at IS NOT NULL) = (review_state = 'cleared')),
  CHECK (approved_at IS NULL OR (confirmed_total IS NOT NULL AND confirmed_total >= 490
    AND ocr_state <> 'processing' AND NOT on_hold)),
  eligibility text GENERATED ALWAYS AS (
    CASE
      WHEN confirmed_total IS NULL THEN 'unresolved'
      WHEN confirmed_total < 490 THEN 'globally_rejected'
      ELSE 'meets_cutoff'
    END
  ) STORED,
  version bigint NOT NULL DEFAULT 1,
  archived_at timestamptz
);
CREATE INDEX IF NOT EXISTS stage_counts ON applications(stage, review_state) WHERE archived_at IS NULL;

CREATE OR REPLACE VIEW verification_queue AS
SELECT id, stage, ocr_state, on_hold, eligibility,
  CASE WHEN eligibility = 'globally_rejected' THEN 'globally_rejected'
       WHEN review_state = 'rejected' THEN 'admin_rejected'
       WHEN approved_at IS NOT NULL THEN 'all_clear'
       WHEN ocr_state = 'processing' THEN 'processing'
       WHEN ocr_state = 'flagged' OR confirmed_total IS NULL THEN 'manual_verification'
       ELSE 'ocr_success_pending_approval' END AS queue
FROM applications WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS academics (
  application_id bigint REFERENCES applications(id),
  grade smallint CHECK (grade IN (10,12)),
  school text,
  board text,
  passing_year integer,
  register_number text,
  subject_group text,
  reported_total integer,
  maximum_marks integer,
  percentage numeric,
  PRIMARY KEY (application_id, grade)
);

CREATE TABLE IF NOT EXISTS subject_marks (
  application_id bigint,
  grade smallint,
  subject_slot text,
  reported_mark integer,
  PRIMARY KEY (application_id, grade, subject_slot),
  FOREIGN KEY (application_id, grade) REFERENCES academics(application_id, grade)
);

CREATE TABLE IF NOT EXISTS documents (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id bigint NOT NULL REFERENCES applications(id),
  kind text NOT NULL,
  slot integer NOT NULL DEFAULT 1 CHECK (slot > 0),
  drive_file_id text,
  drive_revision text,
  storage_key text,
  availability text NOT NULL DEFAULT 'pending'
    CHECK (availability IN ('pending','available','missing','denied','invalid','unreadable')),
  UNIQUE (id, application_id),
  UNIQUE (application_id, kind, slot)
);

CREATE TABLE IF NOT EXISTS jobs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id bigint NOT NULL REFERENCES applications(id),
  document_id bigint NOT NULL,
  FOREIGN KEY (document_id, application_id) REFERENCES documents(id, application_id),
  UNIQUE (id, application_id),
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','running','done','failed')),
  processing_step text NOT NULL DEFAULT 'fetch' CHECK (processing_step IN ('fetch','ocr')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  ocr_attempts integer NOT NULL DEFAULT 0 CHECK (ocr_attempts >= 0),
  ready_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  finished_at timestamptz,
  error_code text,
  CHECK ((state = 'running') = (lease_until IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS active_job ON jobs(document_id) WHERE state IN ('queued','running');
CREATE INDEX IF NOT EXISTS ready_jobs ON jobs(ready_at, id) WHERE state = 'queued';

CREATE TABLE IF NOT EXISTS work_files (
  job_id bigint REFERENCES jobs(id),
  attempt integer CHECK (attempt > 0),
  host_id text NOT NULL,
  cleanup_ready boolean NOT NULL DEFAULT false,
  released_at timestamptz,
  deleted_at timestamptz,
  PRIMARY KEY (job_id, attempt),
  CHECK (deleted_at IS NULL OR cleanup_ready)
);

CREATE TABLE IF NOT EXISTS worker_health (
  worker text PRIMARY KEY,
  heartbeat timestamptz NOT NULL DEFAULT now(),
  error_code text
);

CREATE TABLE IF NOT EXISTS ocr_pages (
  job_id bigint REFERENCES jobs(id),
  page integer CHECK (page > 0),
  layout text,
  confidence numeric CHECK (confidence BETWEEN 0 AND 100),
  redacted_detections jsonb NOT NULL,
  extracted_fields jsonb NOT NULL,
  PRIMARY KEY (job_id, page)
);

CREATE TABLE IF NOT EXISTS checks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id bigint NOT NULL REFERENCES applications(id),
  job_id bigint,
  page integer,
  field_path text NOT NULL,
  confidence numeric CHECK (confidence BETWEEN 0 AND 100),
  resolved_by text,
  resolved_at timestamptz,
  resolution text,
  CHECK ((resolved_at IS NULL) = (resolved_by IS NULL) AND (resolved_at IS NULL) = (resolution IS NULL)),
  result text NOT NULL,
  form_value text,
  extracted_value text,
  bbox jsonb,
  severity text NOT NULL CHECK (severity IN ('none','low','medium','high')),
  checked_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (job_id, application_id) REFERENCES jobs(id, application_id),
  CHECK (page IS NULL OR job_id IS NOT NULL),
  FOREIGN KEY (job_id, page) REFERENCES ocr_pages(job_id, page)
);
CREATE INDEX IF NOT EXISTS application_checks ON checks(application_id, checked_at DESC);
CREATE INDEX IF NOT EXISTS active_checks ON checks(application_id)
  WHERE severity <> 'none' AND resolved_at IS NULL;

CREATE TABLE IF NOT EXISTS events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id bigint REFERENCES applications(id),
  actor text NOT NULL,
  action text NOT NULL,
  reason text,
  details jsonb NOT NULL DEFAULT '{}',
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS history ON events(application_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS sheet_exports (
  application_id bigint REFERENCES applications(id),
  version bigint,
  attempts integer NOT NULL DEFAULT 0,
  retry_at timestamptz NOT NULL DEFAULT now(),
  error_code text,
  exported_at timestamptz,
  PRIMARY KEY (application_id, version)
);
CREATE INDEX IF NOT EXISTS pending_exports ON sheet_exports(retry_at) WHERE exported_at IS NULL;


-- ============================================================================
-- PART B: TELE-VERIFICATION (TV) ADMIN HOMEPAGE (NEW — PENDING APPROVAL)
-- ============================================================================

-- Minimal volunteer identity table so TV assignments & verifications have a real FK.
-- Weekly availability slots & custom form builder tables are deferred to Prompt 3.
CREATE TABLE IF NOT EXISTS volunteers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (btrim(name) <> ''),
  phone text NOT NULL,
  phone_normalized text GENERATED ALWAYS AS (right(regexp_replace(phone, '\D', '', 'g'), 10)) STORED,
  email text,
  color text NOT NULL DEFAULT 'blue'
    CHECK (color IN ('rust','blue','sage','plum','ochre','lavender')),
  active boolean NOT NULL DEFAULT true,
  joined_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT volunteers_phone_norm_unique UNIQUE (phone_normalized)
);

-- One active assignment per approved application.
-- TV stage derivation:
--   No row in tv_assignments           -> 'unassigned'
--   status = 'assigned'                -> 'assigned' (same as pending)
--   status = 'completed'               -> 'completed'
-- note: slot_id FK will be linked once volunteer_slots is designed in Prompt 3.
CREATE TABLE IF NOT EXISTS tv_assignments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id bigint NOT NULL UNIQUE REFERENCES applications(id),
  volunteer_id bigint NOT NULL REFERENCES volunteers(id),
  slot_id bigint, -- nullable until Prompt 3 adds volunteer_slots(id) FK
  status text NOT NULL DEFAULT 'assigned'
    CHECK (status IN ('assigned','completed')),
  assigned_by text NOT NULL CHECK (btrim(assigned_by) <> ''),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CHECK ((status = 'completed') = (completed_at IS NOT NULL))
);
-- Fast lookup for Volunteer Dashboard ("my assigned applications")
CREATE INDEX IF NOT EXISTS idx_tv_assignments_volunteer_status
  ON tv_assignments(volunteer_id, status);
-- Fast lookup for TV Admin homepage daily progress counters ("assigned today", "completed today")
CREATE INDEX IF NOT EXISTS idx_tv_assignments_assigned_at
  ON tv_assignments(assigned_at);
CREATE INDEX IF NOT EXISTS idx_tv_assignments_completed_at
  ON tv_assignments(completed_at) WHERE completed_at IS NOT NULL;

-- Structured Tele-Verification record (1:1 with applications).
-- Matches JSON server `teleVerifications` & `checklist.ts` / `interview.ts`.
CREATE TABLE IF NOT EXISTS tele_verifications (
  application_id bigint PRIMARY KEY REFERENCES applications(id),
  volunteer_id bigint REFERENCES volunteers(id),
  decision text NOT NULL DEFAULT 'pending'
    CHECK (decision IN ('pending','selected','rejected')),
  outcome text
    CHECK (outcome IS NULL OR outcome IN ('approve','reject','hold','flag')),
  reason text,
  schooling_type text
    CHECK (schooling_type IS NULL OR schooling_type IN ('govt_75','matric','cbse','other')),
  schooling_answer text,
  housing_type text
    CHECK (housing_type IS NULL OR housing_type IN ('owned','rental','other')),
  has_properties boolean NOT NULL DEFAULT false,
  property_note text,
  monthly_revenue_text text,
  course_choice text,
  course_reason text,
  extra_pv_note text,
  interview jsonb NOT NULL DEFAULT '{}'::jsonb,
  comments text,
  comments_edited_at timestamptz,
  decided_by text CHECK (btrim(decided_by) <> ''),
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  version bigint NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_tele_verifications_decision
  ON tele_verifications(decision, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_tele_verifications_volunteer
  ON tele_verifications(volunteer_id);

-- Per-section verification checklist (6 rows per application:
-- family, marks_totals, schooling, course, income, housing).
-- Supports popup writing ("verified" / "doubtful" / "mismatch" + PV handoff flags).
CREATE TABLE IF NOT EXISTS tv_checklist_items (
  application_id bigint NOT NULL REFERENCES tele_verifications(application_id) ON DELETE CASCADE,
  item_key text NOT NULL
    CHECK (item_key IN ('family','marks_totals','schooling','course','income','housing')),
  state text NOT NULL DEFAULT 'verified'
    CHECK (state IN ('verified','doubtful','mismatch')),
  quick_reasons text[] NOT NULL DEFAULT '{}',
  note text NOT NULL DEFAULT '',
  send_to_pv boolean NOT NULL DEFAULT false,
  pv_resolved boolean NOT NULL DEFAULT false,
  pv_note text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (application_id, item_key)
);
CREATE INDEX IF NOT EXISTS idx_tv_checklist_pv_handoff
  ON tv_checklist_items(application_id)
  WHERE send_to_pv = true AND pv_resolved = false;

-- Single authoritative view for the TV Admin homepage & daily progress counters.
-- Only includes Super Admin approved applications (`queue = 'all_clear'`).
CREATE OR REPLACE VIEW tv_queue AS
SELECT
  a.id AS application_id,
  a.full_name,
  a.gender,
  a.mobile,
  a.district,
  a.preferred_stream,
  a.confirmed_total,
  a.approved_at,
  CASE
    WHEN ta.id IS NULL THEN 'unassigned'
    WHEN ta.status = 'completed' THEN 'completed'
    ELSE 'assigned'
  END AS tv_stage,
  ta.id AS assignment_id,
  ta.volunteer_id,
  v.name AS volunteer_name,
  ta.slot_id,
  ta.assigned_at,
  ta.completed_at,
  coalesce(tv.decision, 'pending') AS tv_decision,
  tv.outcome AS tv_outcome,
  tv.version AS tv_version,
  tv.updated_at AS tv_updated_at
FROM verification_queue q
JOIN applications a ON a.id = q.id
LEFT JOIN tv_assignments ta ON ta.application_id = a.id
LEFT JOIN volunteers v ON v.id = ta.volunteer_id
LEFT JOIN tele_verifications tv ON tv.application_id = a.id
WHERE q.queue = 'all_clear';


-- ============================================================================
-- PART C: VOLUNTEER COLLECTION & WEEKLY AVAILABILITY (PROMPT 3 — PENDING APPROVAL)
-- ============================================================================

-- Required for PostgreSQL EXCLUDE USING gist to prevent same-volunteer slot overlaps.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1. Weekly availability form header (one form per 1-week collection window).
CREATE TABLE IF NOT EXISTS availability_forms (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug_token text NOT NULL UNIQUE CHECK (btrim(slug_token) <> ''),
  title text NOT NULL CHECK (btrim(title) <> ''),
  description text NOT NULL DEFAULT '',
  date_from date NOT NULL,
  date_to date NOT NULL,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  is_open boolean NOT NULL DEFAULT true,
  avg_call_minutes integer NOT NULL DEFAULT 10 CHECK (avg_call_minutes BETWEEN 5 AND 60),
  created_by text NOT NULL CHECK (btrim(created_by) <> ''),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version bigint NOT NULL DEFAULT 1,
  CHECK (date_to >= date_from),
  CHECK ((date_to - date_from) <= 13) -- prevents accidentally opening a multi-month form
);
CREATE INDEX IF NOT EXISTS idx_availability_forms_window
  ON availability_forms(date_from, date_to);

-- 2. Admin-editable custom form fields (separate table so fields can be added/edited/disabled).
--    field_key is immutable after creation so historical submission JSON keys never break.
CREATE TABLE IF NOT EXISTS availability_form_fields (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  form_id bigint NOT NULL REFERENCES availability_forms(id) ON DELETE CASCADE,
  field_key text NOT NULL CHECK (field_key ~ '^[a-z][a-z0-9_]{1,48}$'),
  label text NOT NULL CHECK (btrim(label) <> ''),
  field_type text NOT NULL CHECK (
    field_type IN ('text','textarea','number','select','multiselect','boolean','date','email','phone')
  ),
  placeholder text,
  options jsonb NOT NULL DEFAULT '[]'::jsonb, -- allowed choices for select/multiselect
  is_required boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,   -- soft-hide instead of DELETE to preserve history
  field_version integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (form_id, field_key)
);
CREATE INDEX IF NOT EXISTS idx_form_fields_active_order
  ON availability_form_fields(form_id, sort_order) WHERE is_active = true;

-- 3. One submission per volunteer per weekly form (supports re-submit/edit cleanly).
CREATE TABLE IF NOT EXISTS availability_submissions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  form_id bigint NOT NULL REFERENCES availability_forms(id),
  volunteer_id bigint NOT NULL REFERENCES volunteers(id),
  submitted_name text NOT NULL CHECK (btrim(submitted_name) <> ''),
  submitted_phone text NOT NULL,
  submitted_email text,
  custom_answers jsonb NOT NULL DEFAULT '{}'::jsonb, -- keyed by field_key
  schema_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb, -- field labels/types as seen at submit time
  submitted_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version bigint NOT NULL DEFAULT 1,
  UNIQUE (form_id, volunteer_id)
);
CREATE INDEX IF NOT EXISTS idx_availability_submissions_volunteer
  ON availability_submissions(volunteer_id, submitted_at DESC);

-- 4. Individual availability slots (1 day -> many slots; 1 week -> many slots;
--    many volunteers can book the same date/time; SAME volunteer cannot overlap).
CREATE TABLE IF NOT EXISTS volunteer_slots (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  form_id bigint REFERENCES availability_forms(id),
  submission_id bigint REFERENCES availability_submissions(id) ON DELETE CASCADE,
  volunteer_id bigint NOT NULL REFERENCES volunteers(id),
  slot_date date NOT NULL,
  start_time time NOT NULL, -- local time in form.timezone (Asia/Kolkata)
  end_time time NOT NULL,   -- local time in form.timezone (Asia/Kolkata)
  slot_minutes int4range GENERATED ALWAYS AS (
    int4range(
      (EXTRACT(EPOCH FROM start_time) / 60)::int,
      (EXTRACT(EPOCH FROM end_time) / 60)::int,
      '[)'
    )
  ) STORED,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_time > start_time),
  CHECK ((EXTRACT(EPOCH FROM (end_time - start_time)) / 60) >= 30),
  -- DB-enforced guarantee: one volunteer can never have overlapping active slots on the same day.
  -- Different volunteers CAN overlap freely.
  CONSTRAINT volunteer_no_overlapping_slots
    EXCLUDE USING gist (
      volunteer_id WITH =,
      slot_date WITH =,
      slot_minutes WITH &&
    ) WHERE (is_active = true)
);
-- Fast lookup for calendar grid / side panel ("who is free on date X / week W?")
CREATE INDEX IF NOT EXISTS idx_volunteer_slots_date_active
  ON volunteer_slots(slot_date, start_time, end_time) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_volunteer_slots_volunteer_date
  ON volunteer_slots(volunteer_id, slot_date) WHERE is_active = true;

-- Link tv_assignments.slot_id (from Part B) to volunteer_slots(id).
ALTER TABLE tv_assignments
  DROP CONSTRAINT IF EXISTS fk_tv_assignments_slot;
ALTER TABLE tv_assignments
  ADD CONSTRAINT fk_tv_assignments_slot
  FOREIGN KEY (slot_id) REFERENCES volunteer_slots(id) ON DELETE SET NULL;

-- Helpful view: volunteers who have vs. have not submitted for a given form/week.
CREATE OR REPLACE VIEW volunteer_weekly_status AS
SELECT
  f.id AS form_id,
  f.date_from,
  f.date_to,
  v.id AS volunteer_id,
  v.name AS volunteer_name,
  v.phone,
  v.active,
  (sub.id IS NOT NULL) AS has_submitted,
  sub.submitted_at,
  count(s.id) FILTER (WHERE s.is_active = true)::int AS active_slot_count,
  coalesce(
    sum(EXTRACT(EPOCH FROM (s.end_time - s.start_time)) / 3600.0) FILTER (WHERE s.is_active = true),
    0
  )::numeric(6,2) AS total_hours
FROM availability_forms f
CROSS JOIN volunteers v
LEFT JOIN availability_submissions sub
  ON sub.form_id = f.id AND sub.volunteer_id = v.id
LEFT JOIN volunteer_slots s
  ON s.volunteer_id = v.id
 AND s.slot_date BETWEEN f.date_from AND f.date_to
 AND s.is_active = true
WHERE v.active = true
GROUP BY f.id, v.id, sub.id;


-- ============================================================================
-- PART D: VOLUNTEER CHECKLIST, FLAGS & COMMENTS NORMALIZATION (PROMPT 4 — PENDING APPROVAL)
-- ============================================================================
-- Redesigns flag & comment storage so:
--   1. One section can have 0..N flags (field-level OR whole-section) AND its own section note.
--   2. Flags are never lost or merged into `tv_checklist_items.quick_reasons text[]`.
--   3. Admin/volunteer comments are append-only rows with author, tag, and timestamp.
--   4. `tele_verifications.outcome` ('hold' | 'flag') surfaces review-needed calls without
--      adding redundant status columns to `tv_assignments`.

CREATE TABLE IF NOT EXISTS tv_flags (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id bigint NOT NULL REFERENCES tele_verifications(application_id) ON DELETE CASCADE,
  step_key text NOT NULL
    CHECK (step_key IN ('family','schooling','course','income','housing')),
  field_key text, -- NULL = whole-section flag; non-NULL = specific field (e.g. 'tenth','annual','monthly')
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  severity text NOT NULL DEFAULT 'doubtful'
    CHECK (severity IN ('doubtful','mismatch','info')),
  send_to_pv boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true, -- soft-hide if volunteer changes an answer that hides the field
  resolved_by text,
  resolved_at timestamptz,
  resolution_note text,
  created_by text NOT NULL CHECK (btrim(created_by) <> ''),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((resolved_at IS NULL) = (resolved_by IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_tv_flags_app_active
  ON tv_flags(application_id, step_key) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_tv_flags_pv_open
  ON tv_flags(application_id)
  WHERE is_active = true AND send_to_pv = true AND resolved_at IS NULL;

-- Append-only comment log (replaces JSON Server `volunteerComments` and prevents overwriting notes).
CREATE TABLE IF NOT EXISTS tv_comments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id bigint REFERENCES applications(id) ON DELETE CASCADE, -- NULL = general volunteer note
  volunteer_id bigint NOT NULL REFERENCES volunteers(id),
  flag_id bigint REFERENCES tv_flags(id) ON DELETE SET NULL, -- optional link to the flag it discusses
  tag text NOT NULL DEFAULT 'note'
    CHECK (tag IN ('verified','follow_up','unreachable','issue','note')),
  body text NOT NULL CHECK (btrim(body) <> '' AND char_length(body) <= 1000),
  created_by text NOT NULL CHECK (btrim(created_by) <> ''),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tv_comments_app
  ON tv_comments(application_id, created_at DESC) WHERE application_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tv_comments_volunteer
  ON tv_comments(volunteer_id, created_at DESC);

-- Upgraded tv_queue view adds open_flag_count and needs_admin_review without breaking Part B columns.
CREATE OR REPLACE VIEW tv_queue_v2 AS
SELECT
  q.*,
  coalesce(f.open_flag_count, 0)::int AS open_flag_count,
  coalesce(cm.comment_count, 0)::int AS comment_count,
  (q.tv_outcome IN ('flag','hold') OR coalesce(f.open_flag_count, 0) > 0) AS needs_admin_review
FROM tv_queue q
LEFT JOIN (
  SELECT application_id, count(*)::int AS open_flag_count
  FROM tv_flags
  WHERE is_active = true AND resolved_at IS NULL
  GROUP BY application_id
) f ON f.application_id = q.application_id
LEFT JOIN (
  SELECT application_id, count(*)::int AS comment_count
  FROM tv_comments
  WHERE application_id IS NOT NULL
  GROUP BY application_id
) cm ON cm.application_id = q.application_id;


-- ============================================================================
-- PART E: VOLUNTEER ACCOUNT AUTO-CREATION & PERSISTENT SESSIONS
-- ============================================================================
-- Default initial password ("Welcome") MUST be stored only as a salted scrypt hash
-- and paired with must_change_password = true so first login forces a password change.

ALTER TABLE volunteers
  ADD COLUMN IF NOT EXISTS password_hash text,
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS account_created_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_login_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS idx_volunteers_email_unique
  ON volunteers (lower(btrim(email)))
  WHERE email IS NOT NULL AND btrim(email) <> '';

CREATE TABLE IF NOT EXISTS volunteer_sessions (
  token_hash text PRIMARY KEY, -- SHA-256 hex of opaque HTTP-only cookie token
  volunteer_id bigint NOT NULL REFERENCES volunteers(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_volunteer_sessions_expiry
  ON volunteer_sessions(expires_at);

COMMIT;
