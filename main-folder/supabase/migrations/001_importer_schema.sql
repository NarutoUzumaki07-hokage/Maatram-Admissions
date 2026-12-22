-- Maatram OCR Validation Engine — Module 1: Importer Schema
-- Run this migration in your Supabase SQL Editor or via `supabase db push`.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Import Batches
CREATE TABLE IF NOT EXISTS public.import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type TEXT NOT NULL DEFAULT 'csv' CHECK (source_type IN ('csv', 'google_sheets')),
  filename TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL DEFAULT 0,
  total_rows INTEGER NOT NULL DEFAULT 0,
  valid_count INTEGER NOT NULL DEFAULT 0,
  invalid_count INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  needs_review_count INTEGER NOT NULL DEFAULT 0,
  imported_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'preview' CHECK (status IN ('preview', 'importing', 'completed', 'failed')),
  duration_ms INTEGER,
  error_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Applicants (Core Personal & Intake Metadata)
CREATE TABLE IF NOT EXISTS public.applicants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  import_batch_id UUID NOT NULL REFERENCES public.import_batches(id) ON DELETE RESTRICT,
  source_submission_id TEXT NOT NULL UNIQUE,
  source_timestamp TIMESTAMPTZ,
  raw_row JSONB NOT NULL,
  full_name TEXT NOT NULL,
  dob DATE,
  gender TEXT,
  blood_group TEXT,
  aadhaar_masked TEXT,
  aadhaar_hash TEXT,
  mobile TEXT NOT NULL,
  email TEXT NOT NULL,
  nationality TEXT,
  community TEXT,
  interested_stream TEXT NOT NULL CHECK (interested_stream IN ('Engineering', 'Arts')),
  status TEXT NOT NULL DEFAULT 'imported',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_applicants_batch ON public.applicants(import_batch_id);
CREATE INDEX IF NOT EXISTS idx_applicants_stream ON public.applicants(interested_stream);
CREATE INDEX IF NOT EXISTS idx_applicants_email ON public.applicants(email);

-- 3. Parent, Guardian & Sibling Details
CREATE TABLE IF NOT EXISTS public.applicant_parents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id UUID NOT NULL UNIQUE REFERENCES public.applicants(id) ON DELETE CASCADE,
  father_name TEXT,
  father_occupation TEXT,
  father_mobile TEXT,
  mother_name TEXT,
  mother_occupation TEXT,
  mother_mobile TEXT,
  guardian_details TEXT,
  annual_family_income NUMERIC(12, 2),
  sibling_info TEXT,
  num_siblings INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Address Information
CREATE TABLE IF NOT EXISTS public.applicant_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id UUID NOT NULL UNIQUE REFERENCES public.applicants(id) ON DELETE CASCADE,
  door_street TEXT,
  village_town TEXT,
  district TEXT,
  state TEXT,
  pincode TEXT,
  communication_address TEXT,
  permanent_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_applicant_addresses_district ON public.applicant_addresses(district);

-- 5. Academic Details (10th and 12th distinguishable via `level`)
CREATE TABLE IF NOT EXISTS public.applicant_academics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id UUID NOT NULL REFERENCES public.applicants(id) ON DELETE CASCADE,
  level TEXT NOT NULL CHECK (level IN ('10th', '12th')),
  school_name TEXT,
  board TEXT,
  year_of_passing INTEGER,
  register_number TEXT,
  group_combination TEXT,
  subjects JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_marks NUMERIC(6, 2),
  max_marks NUMERIC(6, 2),
  percentage NUMERIC(5, 2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (applicant_id, level)
);

-- 6. Document Metadata References (No binaries stored; for future Fetcher module)
CREATE TABLE IF NOT EXISTS public.applicant_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id UUID NOT NULL REFERENCES public.applicants(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (
    category IN (
      '10th_marksheet',
      '12th_marksheet',
      'income_certificate',
      'aadhaar_card',
      'community_certificate'
    )
  ),
  original_filename TEXT,
  drive_reference TEXT,
  source_submission_id TEXT NOT NULL,
  upload_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  fetch_status TEXT NOT NULL DEFAULT 'pending_fetch',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (applicant_id, category)
);

-- 7. Per-Row Import Audit Records
CREATE TABLE IF NOT EXISTS public.import_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  import_batch_id UUID NOT NULL REFERENCES public.import_batches(id) ON DELETE CASCADE,
  row_number INTEGER NOT NULL,
  source_submission_id TEXT,
  applicant_id UUID REFERENCES public.applicants(id) ON DELETE SET NULL,
  classification TEXT NOT NULL CHECK (classification IN ('Valid', 'Invalid', 'Duplicate', 'Needs Review')),
  import_outcome TEXT NOT NULL DEFAULT 'pending' CHECK (
    import_outcome IN ('pending', 'imported', 'skipped_duplicate', 'invalid', 'failed')
  ),
  validation_errors JSONB NOT NULL DEFAULT '[]'::jsonb,
  raw_row JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_import_records_batch ON public.import_records(import_batch_id);

-- Atomic single-applicant import RPC (prevents partial applicant records)
CREATE OR REPLACE FUNCTION public.import_applicant_atomic(
  p_batch_id UUID,
  p_applicant JSONB,
  p_parents JSONB,
  p_address JSONB,
  p_academic_10th JSONB,
  p_academic_12th JSONB,
  p_documents JSONB
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_applicant_id UUID;
  v_doc JSONB;
BEGIN
  INSERT INTO public.applicants (
    import_batch_id,
    source_submission_id,
    source_timestamp,
    raw_row,
    full_name,
    dob,
    gender,
    blood_group,
    aadhaar_masked,
    aadhaar_hash,
    mobile,
    email,
    nationality,
    community,
    interested_stream
  )
  VALUES (
    p_batch_id,
    p_applicant->>'source_submission_id',
    NULLIF(p_applicant->>'source_timestamp', '')::TIMESTAMPTZ,
    p_applicant->'raw_row',
    p_applicant->>'full_name',
    NULLIF(p_applicant->>'dob', '')::DATE,
    NULLIF(p_applicant->>'gender', ''),
    NULLIF(p_applicant->>'blood_group', ''),
    NULLIF(p_applicant->>'aadhaar_masked', ''),
    NULLIF(p_applicant->>'aadhaar_hash', ''),
    p_applicant->>'mobile',
    p_applicant->>'email',
    NULLIF(p_applicant->>'nationality', ''),
    NULLIF(p_applicant->>'community', ''),
    p_applicant->>'interested_stream'
  )
  RETURNING id INTO v_applicant_id;

  INSERT INTO public.applicant_parents (
    applicant_id, father_name, father_occupation, father_mobile,
    mother_name, mother_occupation, mother_mobile,
    guardian_details, annual_family_income, sibling_info, num_siblings
  )
  VALUES (
    v_applicant_id,
    NULLIF(p_parents->>'father_name', ''),
    NULLIF(p_parents->>'father_occupation', ''),
    NULLIF(p_parents->>'father_mobile', ''),
    NULLIF(p_parents->>'mother_name', ''),
    NULLIF(p_parents->>'mother_occupation', ''),
    NULLIF(p_parents->>'mother_mobile', ''),
    NULLIF(p_parents->>'guardian_details', ''),
    NULLIF(p_parents->>'annual_family_income', '')::NUMERIC,
    NULLIF(p_parents->>'sibling_info', ''),
    NULLIF(p_parents->>'num_siblings', '')::INTEGER
  );

  INSERT INTO public.applicant_addresses (
    applicant_id, door_street, village_town, district, state, pincode,
    communication_address, permanent_address
  )
  VALUES (
    v_applicant_id,
    NULLIF(p_address->>'door_street', ''),
    NULLIF(p_address->>'village_town', ''),
    NULLIF(p_address->>'district', ''),
    NULLIF(p_address->>'state', ''),
    NULLIF(p_address->>'pincode', ''),
    NULLIF(p_address->>'communication_address', ''),
    NULLIF(p_address->>'permanent_address', '')
  );

  INSERT INTO public.applicant_academics (
    applicant_id, level, school_name, board, year_of_passing, register_number,
    group_combination, subjects, total_marks, max_marks, percentage
  )
  VALUES (
    v_applicant_id,
    '10th',
    NULLIF(p_academic_10th->>'school_name', ''),
    NULLIF(p_academic_10th->>'board', ''),
    NULLIF(p_academic_10th->>'year_of_passing', '')::INTEGER,
    NULLIF(p_academic_10th->>'register_number', ''),
    NULL,
    COALESCE(p_academic_10th->'subjects', '[]'::jsonb),
    NULLIF(p_academic_10th->>'total_marks', '')::NUMERIC,
    NULLIF(p_academic_10th->>'max_marks', '')::NUMERIC,
    NULLIF(p_academic_10th->>'percentage', '')::NUMERIC
  );

  INSERT INTO public.applicant_academics (
    applicant_id, level, school_name, board, year_of_passing, register_number,
    group_combination, subjects, total_marks, max_marks, percentage
  )
  VALUES (
    v_applicant_id,
    '12th',
    NULLIF(p_academic_12th->>'school_name', ''),
    NULLIF(p_academic_12th->>'board', ''),
    NULLIF(p_academic_12th->>'year_of_passing', '')::INTEGER,
    NULLIF(p_academic_12th->>'register_number', ''),
    NULLIF(p_academic_12th->>'group_combination', ''),
    COALESCE(p_academic_12th->'subjects', '[]'::jsonb),
    NULLIF(p_academic_12th->>'total_marks', '')::NUMERIC,
    NULLIF(p_academic_12th->>'max_marks', '')::NUMERIC,
    NULLIF(p_academic_12th->>'percentage', '')::NUMERIC
  );

  FOR v_doc IN SELECT * FROM jsonb_array_elements(COALESCE(p_documents, '[]'::jsonb))
  LOOP
    INSERT INTO public.applicant_documents (
      applicant_id, category, original_filename, drive_reference, source_submission_id, upload_metadata
    )
    VALUES (
      v_applicant_id,
      v_doc->>'category',
      NULLIF(v_doc->>'original_filename', ''),
      NULLIF(v_doc->>'drive_reference', ''),
      p_applicant->>'source_submission_id',
      COALESCE(v_doc->'upload_metadata', '{}'::jsonb)
    );
  END LOOP;

  RETURN v_applicant_id;
END;
$$;

-- Enable Row Level Security (RLS) on all tables.
-- Server-side Route Handlers use SUPABASE_SERVICE_ROLE_KEY (bypasses RLS safely).
ALTER TABLE public.import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applicants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applicant_parents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applicant_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applicant_academics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applicant_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_records ENABLE ROW LEVEL SECURITY;
