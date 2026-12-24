-- ============================================================================
-- Maatram KK360 — System Design 3.0 Mock / Seed Test Data (Safe & Idempotent)
-- ============================================================================
-- Purpose: Populate PostgreSQL with realistic test data spanning:
--   - All Super Admin queues: all_clear (x3), manual_verification (x1),
--     ocr_success_pending_approval (x1), globally_rejected (x1)
--   - All 5 supplied Google Drive document links per application
--   - Complete academics, subject_marks, jobs, ocr_pages, checks (resolved & open)
--   - 3 volunteers (default password: "Welcome", salted scrypt hashes, must_change_password = true)
--   - 1 active weekly availability form + 2 custom fields + submissions + slots (starting today IST)
--   - TV assignments (unassigned, assigned, completed), tele_verifications, tv_checklist_items,
--     tv_flags, tv_comments, worker_health, and events audit rows
--
-- Usage:
--   Run AFTER applying system design 3.0/schema.sql (Parts A-E).
--   All seeded rows use source_key LIKE 'SEED-APP-%' and phone/email test values
--   so you can delete them cleanly later if needed.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;

  -- Application IDs
  a1 bigint; -- all_clear -> TV unassigned
  a2 bigint; -- all_clear -> TV assigned (with open flag + comment)
  a3 bigint; -- all_clear -> TV completed (selected)
  a4 bigint; -- manual_verification (open OCR mismatch + low confidence)
  a5 bigint; -- ocr_success_pending_approval (ready for Super Admin Approve)
  a6 bigint; -- globally_rejected (12th total 468 < 490)

  -- Volunteer IDs
  v1 bigint;
  v2 bigint;
  v3 bigint;

  -- Availability Form & Submission IDs
  f_id bigint;
  sub1 bigint;
  sub2 bigint;
  sub3 bigint;
  slot1 bigint;
  slot2 bigint;
  slot3 bigint;

  -- Helper variables for loop
  rec record;
  d_id bigint;
  j_id bigint;
  flag_id bigint;
  v_doc_pairs text[][] := ARRAY[
    ARRAY['marks10',               '1Y0qei-liMtwrh4NGY5HSMHDTeWGvj8Td'],
    ARRAY['marks12',               '1Y5s7_xrPpJ0IEtCAf3piE1-AJuTPEYwY'],
    ARRAY['aadhaar',               '1tE29dNHXy1ncDAIDOxIY5T-dpjYOo0vS'],
    ARRAY['community_certificate', '1kZq7qZUNqSpqOL4JA6UmtgDRIjVv370p'],
    ARRAY['income_certificate',    '1TFZ2gz9dq1YZ7ks_vX-ll1jJ8dDFuXfs']
  ];
  i int;
BEGIN
  -- --------------------------------------------------------------------------
  -- 1. Skip if already seeded (idempotent guard)
  -- --------------------------------------------------------------------------
  IF EXISTS (SELECT 1 FROM applications WHERE source_key = 'SEED-APP-001') THEN
    RAISE NOTICE 'Seed data already exists (SEED-APP-001 found). Skipping.';
    RETURN;
  END IF;

  -- --------------------------------------------------------------------------
  -- 2. Applications (inserted as pending first so guard_approval() passes cleanly)
  -- --------------------------------------------------------------------------
  INSERT INTO applications (
    source_key, submitted_at, full_name, date_of_birth, aadhaar_last4, mobile, email,
    nationality, community, gender, blood_group,
    father_name, father_occupation, father_mobile, mother_name, mother_occupation, mother_mobile,
    annual_family_income, has_siblings, sibling_count, sibling_details,
    street, village_town, district, state, pincode, same_address, permanent_address,
    preferred_stream, ocr_state, review_state, confirmed_total, total_source
  ) VALUES (
    'SEED-APP-001', now() - interval '5 days', 'Arun Kumar S', '2008-04-12', '4821',
    '9876501001', 'arun.seed@maatram.test', 'Indian', 'MBC', 'Male', 'O+',
    'Senthil K', 'Daily wage worker', '9876501011', 'Kavitha S', 'Homemaker', '9876501021',
    85000.00, true, 1, '1 younger sister in Class 9',
    '14 Gandhi Street', 'Alanganallur', 'Madurai', 'Tamil Nadu', '625501', true,
    '14 Gandhi Street, Alanganallur, Madurai, TN 625501',
    'Engineering', 'successful', 'pending', 542, 'matched_marksheet'
  ) RETURNING id INTO a1;

  INSERT INTO applications (
    source_key, submitted_at, full_name, date_of_birth, aadhaar_last4, mobile, email,
    nationality, community, gender, blood_group,
    father_name, father_occupation, father_mobile, mother_name, mother_occupation, mother_mobile,
    annual_family_income, has_siblings, sibling_count, sibling_details,
    street, village_town, district, state, pincode, same_address, permanent_address,
    preferred_stream, ocr_state, review_state, confirmed_total, total_source
  ) VALUES (
    'SEED-APP-002', now() - interval '4 days', 'Divya Lakshmi R', '2008-07-21', '7314',
    '9876501002', 'divya.seed@maatram.test', 'Indian', 'BC', 'Female', 'B+',
    'Ramesh M', 'Auto driver', '9876501012', 'Meenakshi R', 'Tailor', '9876501022',
    110000.00, true, 1, '1 elder brother studying B.Sc',
    '8 Anna Nagar', 'Sattur', 'Virudhunagar', 'Tamil Nadu', '626203', true,
    '8 Anna Nagar, Sattur, Virudhunagar, TN 626203',
    'Engineering', 'successful', 'pending', 558, 'matched_marksheet'
  ) RETURNING id INTO a2;

  INSERT INTO applications (
    source_key, submitted_at, full_name, date_of_birth, aadhaar_last4, mobile, email,
    nationality, community, gender, blood_group,
    father_name, father_occupation, father_mobile, mother_name, mother_occupation, mother_mobile,
    annual_family_income, has_siblings, sibling_count, sibling_details,
    street, village_town, district, state, pincode, same_address, permanent_address,
    preferred_stream, ocr_state, review_state, confirmed_total, total_source
  ) VALUES (
    'SEED-APP-003', now() - interval '4 days', 'Karthik Raj P', '2008-02-09', '1950',
    '9876501003', 'karthik.seed@maatram.test', 'Indian', 'SC', 'Male', 'A+',
    'Palanivel T', 'Mason', '9876501013', 'Selvi P', 'Agricultural worker', NULL,
    72000.00, false, 0, NULL,
    '22 Kamaraj Road', 'Karur', 'Karur', 'Tamil Nadu', '639001', true,
    '22 Kamaraj Road, Karur, TN 639001',
    'Arts', 'successful', 'pending', 521, 'matched_marksheet'
  ) RETURNING id INTO a3;

  INSERT INTO applications (
    source_key, submitted_at, full_name, date_of_birth, aadhaar_last4, mobile, email,
    nationality, community, gender, blood_group,
    father_name, father_occupation, father_mobile, mother_name, mother_occupation, mother_mobile,
    annual_family_income, has_siblings, sibling_count, sibling_details,
    street, village_town, district, state, pincode, same_address, permanent_address,
    preferred_stream, ocr_state, review_state, confirmed_total, total_source
  ) VALUES (
    'SEED-APP-004', now() - interval '2 days', 'Meena Sundaram', '2008-11-03', '6042',
    '9876501004', 'meena.seed@maatram.test', 'Indian', 'MBC', 'Female', 'AB+',
    'Sundaram V', 'Shop helper', '9876501014', 'Lakshmi S', 'Housekeeping', NULL,
    95000.00, true, 2, '2 younger siblings in school',
    '5 Temple View', 'Kumbakonam', 'Thanjavur', 'Tamil Nadu', '612001', true,
    '5 Temple View, Kumbakonam, Thanjavur, TN 612001',
    'Engineering', 'flagged', 'pending', NULL, NULL
  ) RETURNING id INTO a4;

  INSERT INTO applications (
    source_key, submitted_at, full_name, date_of_birth, aadhaar_last4, mobile, email,
    nationality, community, gender, blood_group,
    father_name, father_occupation, father_mobile, mother_name, mother_occupation, mother_mobile,
    annual_family_income, has_siblings, sibling_count, sibling_details,
    street, village_town, district, state, pincode, same_address, permanent_address,
    preferred_stream, ocr_state, review_state, confirmed_total, total_source
  ) VALUES (
    'SEED-APP-005', now() - interval '1 day', 'Surya M', '2008-05-19', '8839',
    '9876501005', 'surya.seed@maatram.test', 'Indian', 'BC', 'Male', 'O-',
    'Murugan N', 'Electrician', '9876501015', 'Vani M', 'Homemaker', NULL,
    120000.00, true, 1, '1 younger brother in Class 11',
    '31 Nehru Street', 'Salem', 'Salem', 'Tamil Nadu', '636001', true,
    '31 Nehru Street, Salem, TN 636001',
    'Engineering', 'successful', 'pending', 536, 'matched_marksheet'
  ) RETURNING id INTO a5;

  INSERT INTO applications (
    source_key, submitted_at, full_name, date_of_birth, aadhaar_last4, mobile, email,
    nationality, community, gender, blood_group,
    father_name, father_occupation, father_mobile, mother_name, mother_occupation, mother_mobile,
    annual_family_income, has_siblings, sibling_count, sibling_details,
    street, village_town, district, state, pincode, same_address, permanent_address,
    preferred_stream, ocr_state, review_state, confirmed_total, total_source
  ) VALUES (
    'SEED-APP-006', now() - interval '1 day', 'Nithya P', '2008-09-27', '3107',
    '9876501006', 'nithya.seed@maatram.test', 'Indian', 'MBC', 'Female', 'B-',
    'Prakash D', 'Farmer', '9876501016', 'Shanthi P', 'Farmer', NULL,
    68000.00, false, 0, NULL,
    '9 River Road', 'Erode', 'Erode', 'Tamil Nadu', '638001', true,
    '9 River Road, Erode, TN 638001',
    'Arts', 'successful', 'pending', 468, 'matched_marksheet'
  ) RETURNING id INTO a6;

  -- --------------------------------------------------------------------------
  -- 3. Academics & Subject Marks (Grades 10 & 12)
  -- --------------------------------------------------------------------------
  INSERT INTO academics (application_id, grade, school, board, passing_year, register_number, subject_group, reported_total, maximum_marks, percentage) VALUES
    (a1, 10, 'Govt Hr Sec School, Alanganallur', 'TN State Board', 2024, '10A001', NULL, 462, 500, 92.40),
    (a1, 12, 'Govt Hr Sec School, Alanganallur', 'TN State Board', 2026, '12A001', 'Maths-Physics-Chem-CS', 542, 600, 90.33),
    (a2, 10, 'Govt Girls Hr Sec School, Sattur', 'TN State Board', 2024, '10A002', NULL, 475, 500, 95.00),
    (a2, 12, 'Govt Girls Hr Sec School, Sattur', 'TN State Board', 2026, '12A002', 'Maths-Physics-Chem-Bio', 558, 600, 93.00),
    (a3, 10, 'Municipal Hr Sec School, Karur', 'TN State Board', 2024, '10A003', NULL, 438, 500, 87.60),
    (a3, 12, 'Municipal Hr Sec School, Karur', 'TN State Board', 2026, '12A003', 'Commerce-Accountancy', 521, 600, 86.83),
    (a4, 10, 'Town Hr Sec School, Kumbakonam', 'TN State Board', 2024, '10A004', NULL, 449, 500, 89.80),
    (a4, 12, 'Town Hr Sec School, Kumbakonam', 'TN State Board', 2026, '12A004', 'Maths-Physics-Chem-CS', 540, 600, 90.00),
    (a5, 10, 'Govt Boys Hr Sec School, Salem', 'TN State Board', 2024, '10A005', NULL, 456, 500, 91.20),
    (a5, 12, 'Govt Boys Hr Sec School, Salem', 'TN State Board', 2026, '12A005', 'Maths-Physics-Chem-Bio', 536, 600, 89.33),
    (a6, 10, 'Govt Hr Sec School, Erode', 'TN State Board', 2024, '10A006', NULL, 405, 500, 81.00),
    (a6, 12, 'Govt Hr Sec School, Erode', 'TN State Board', 2026, '12A006', 'Commerce-Economics', 468, 600, 78.00);

  INSERT INTO subject_marks (application_id, grade, subject_slot, reported_mark) VALUES
    (a1, 12, 'tamil', 88), (a1, 12, 'english', 90), (a1, 12, 'maths', 95), (a1, 12, 'physics', 89), (a1, 12, 'chemistry', 87), (a1, 12, 'computer_science', 93),
    (a2, 12, 'tamil', 92), (a2, 12, 'english', 94), (a2, 12, 'maths', 96), (a2, 12, 'physics', 91), (a2, 12, 'chemistry', 90), (a2, 12, 'biology', 95),
    (a3, 12, 'tamil', 85), (a3, 12, 'english', 84), (a3, 12, 'commerce', 90), (a3, 12, 'accountancy', 89), (a3, 12, 'economics', 87), (a3, 12, 'computer_app', 86),
    (a4, 12, 'tamil', 88), (a4, 12, 'english', 86), (a4, 12, 'maths', 92), (a4, 12, 'physics', 90), (a4, 12, 'chemistry', 91), (a4, 12, 'computer_science', 93),
    (a5, 12, 'tamil', 87), (a5, 12, 'english', 88), (a5, 12, 'maths', 93), (a5, 12, 'physics', 90), (a5, 12, 'chemistry', 88), (a5, 12, 'biology', 90),
    (a6, 12, 'tamil', 76), (a6, 12, 'english', 74), (a6, 12, 'commerce', 81), (a6, 12, 'accountancy', 79), (a6, 12, 'economics', 78), (a6, 12, 'business_maths', 80);

  -- --------------------------------------------------------------------------
  -- 4. Documents (all 5 real Google Drive IDs) + Jobs + OCR Pages + Checks
  -- --------------------------------------------------------------------------
  FOR rec IN
    SELECT id, full_name, aadhaar_last4, community, annual_family_income, confirmed_total, ocr_state
    FROM applications WHERE id IN (a1, a2, a3, a4, a5, a6)
    ORDER BY id
  LOOP
    FOR i IN 1..array_length(v_doc_pairs, 1) LOOP
      INSERT INTO documents (application_id, kind, slot, drive_file_id, availability)
      VALUES (rec.id, v_doc_pairs[i][1], 1, v_doc_pairs[i][2], 'available')
      RETURNING id INTO d_id;

      INSERT INTO jobs (application_id, document_id, state, processing_step, attempts, ocr_attempts, finished_at)
      VALUES (rec.id, d_id, 'done', 'ocr', 1, 1, now() - interval '2 hours')
      RETURNING id INTO j_id;

      INSERT INTO ocr_pages (job_id, page, layout, confidence, redacted_detections, extracted_fields)
      VALUES (
        j_id,
        1,
        v_doc_pairs[i][1],
        CASE WHEN rec.id = a4 AND v_doc_pairs[i][1] = 'marks12' THEN 71.5 ELSE 95.4 END,
        '[]'::jsonb,
        CASE v_doc_pairs[i][1]
          WHEN 'marks10' THEN jsonb_build_object('name', rec.full_name, 'total', 462)
          WHEN 'marks12' THEN jsonb_build_object('name', rec.full_name, 'total', CASE WHEN rec.id = a4 THEN 532 ELSE coalesce(rec.confirmed_total, 540) END)
          WHEN 'aadhaar' THEN jsonb_build_object('name', rec.full_name, 'last4', rec.aadhaar_last4)
          WHEN 'community_certificate' THEN jsonb_build_object('name', rec.full_name, 'community', rec.community)
          ELSE jsonb_build_object('name', rec.full_name, 'income', rec.annual_family_income::int)
        END
      );

      -- Matching checks for clean apps; unresolved mismatch + low confidence for a4 (manual_verification)
      IF rec.id = a4 AND v_doc_pairs[i][1] = 'marks12' THEN
        INSERT INTO checks (application_id, job_id, page, field_path, confidence, result, form_value, extracted_value, severity)
        VALUES
          (rec.id, j_id, 1, 'marks12.total', 71.5, 'mismatch', '540', '532', 'high'),
          (rec.id, j_id, 1, 'marks12.name',  68.2, 'low_confidence', 'Meena Sundaram', 'Meena S.', 'medium');
      ELSIF v_doc_pairs[i][1] = 'marks12' THEN
        INSERT INTO checks (application_id, job_id, page, field_path, confidence, result, form_value, extracted_value, severity)
        VALUES (rec.id, j_id, 1, 'marks12.total', 96.1, 'match', coalesce(rec.confirmed_total::text, '540'), coalesce(rec.confirmed_total::text, '540'), 'none');
      ELSIF v_doc_pairs[i][1] = 'aadhaar' THEN
        INSERT INTO checks (application_id, job_id, page, field_path, confidence, result, form_value, extracted_value, severity)
        VALUES (rec.id, j_id, 1, 'aadhaar.last4', 97.0, 'match', rec.aadhaar_last4, rec.aadhaar_last4, 'none');
      END IF;
    END LOOP;

    INSERT INTO events (application_id, actor, action, reason, details)
    VALUES
      (rec.id, 'importer', 'imported', 'Mock seed import', '{"source":"seed_mock_data.sql"}'::jsonb),
      (rec.id, 'ocr_worker', 'assessed', 'Mock Vision OCR completed', '{"engine":"cloudflare_llama_3_2_vision"}'::jsonb);
  END LOOP;

  -- Now approve a1, a2, a3 (passes guard_approval() trigger cleanly!)
  UPDATE applications
  SET review_state = 'cleared',
      approved_by = 'super_admin@maatram.org',
      approved_at = now() - interval '6 hours',
      version = version + 1
  WHERE id IN (a1, a2, a3);

  INSERT INTO events (application_id, actor, action, reason, details) VALUES
    (a1, 'super_admin@maatram.org', 'approved', 'All OCR checks matched', '{}'::jsonb),
    (a2, 'super_admin@maatram.org', 'approved', 'All OCR checks matched', '{}'::jsonb),
    (a3, 'super_admin@maatram.org', 'approved', 'All OCR checks matched', '{}'::jsonb);

  -- --------------------------------------------------------------------------
  -- 5. Volunteers (salted scrypt hashes for default password: "Welcome")
  -- --------------------------------------------------------------------------
  INSERT INTO volunteers (name, phone, email, color, active, password_hash, must_change_password, account_created_at)
  VALUES (
    'Priya R.', '9876500001', 'priya.vol@maatram.test', 'sage', true,
    '6019d9c8b42b73bea56cf1296f92d693:caf0f545fe1338f34db7346055f55cca083a4ecbde06eb410e552cd51cad7a77ca4bf43b567390270bd3bf3138a7e8c6baae5f5523c4cde1d655a8e1f378f603',
    true, now()
  ) RETURNING id INTO v1;

  INSERT INTO volunteers (name, phone, email, color, active, password_hash, must_change_password, account_created_at)
  VALUES (
    'Arjun K.', '9876500002', 'arjun.vol@maatram.test', 'blue', true,
    'f950fe2e3e5a13bae5fa99c76184dcb1:45348145e4e55db1492925c79ad16db651b945c53ef6bac260e8104e6ea0b3f534696c0df5769f28385079fae60024b2196d57ce16fb865a9035877729536b03',
    true, now()
  ) RETURNING id INTO v2;

  INSERT INTO volunteers (name, phone, email, color, active, password_hash, must_change_password, account_created_at)
  VALUES (
    'Divya S.', '9876500003', 'divya.vol@maatram.test', 'lavender', true,
    '1507f500a108ca5b0875872d3dbac96b:ec5969058396d3a53d3480f7f50a6ad07eeef5c00f8e0e78e84dfcf4870578b9f93706eaf6a6eac656a6bf578af0382f8d5b98e5fc0067821cc29b04fceadc36',
    true, now()
  ) RETURNING id INTO v3;

  -- --------------------------------------------------------------------------
  -- 6. Weekly Availability Form, Custom Fields, Submissions & Slots
  -- --------------------------------------------------------------------------
  INSERT INTO availability_forms (slug_token, title, description, date_from, date_to, timezone, is_open, avg_call_minutes, created_by)
  VALUES (
    'seed-week-tv-2026',
    'Weekly TV Availability (Test)',
    'Share your call slots for this week.',
    v_today, v_today + 6, 'Asia/Kolkata', true, 10, 'tv_admin@maatram.org'
  ) RETURNING id INTO f_id;

  INSERT INTO availability_form_fields (form_id, field_key, label, field_type, options, is_required, sort_order) VALUES
    (f_id, 'preferred_language', 'Preferred call language', 'select', '["Tamil","English","Both"]'::jsonb, true, 1),
    (f_id, 'notes', 'Any timing constraints?', 'textarea', '[]'::jsonb, false, 2);

  INSERT INTO availability_submissions (form_id, volunteer_id, submitted_name, submitted_phone, submitted_email, custom_answers)
  VALUES (f_id, v1, 'Priya R.', '9876500001', 'priya.vol@maatram.test', '{"preferred_language":"Tamil"}'::jsonb)
  RETURNING id INTO sub1;

  INSERT INTO availability_submissions (form_id, volunteer_id, submitted_name, submitted_phone, submitted_email, custom_answers)
  VALUES (f_id, v2, 'Arjun K.', '9876500002', 'arjun.vol@maatram.test', '{"preferred_language":"Both"}'::jsonb)
  RETURNING id INTO sub2;

  INSERT INTO availability_submissions (form_id, volunteer_id, submitted_name, submitted_phone, submitted_email, custom_answers)
  VALUES (f_id, v3, 'Divya S.', '9876500003', 'divya.vol@maatram.test', '{"preferred_language":"English"}'::jsonb)
  RETURNING id INTO sub3;

  INSERT INTO volunteer_slots (form_id, submission_id, volunteer_id, slot_date, start_time, end_time)
  VALUES (f_id, sub1, v1, v_today, '10:00', '12:00') RETURNING id INTO slot1;

  INSERT INTO volunteer_slots (form_id, submission_id, volunteer_id, slot_date, start_time, end_time)
  VALUES (f_id, sub1, v1, v_today + 1, '18:00', '20:00');

  INSERT INTO volunteer_slots (form_id, submission_id, volunteer_id, slot_date, start_time, end_time)
  VALUES (f_id, sub2, v2, v_today, '10:00', '12:00') RETURNING id INTO slot2;

  INSERT INTO volunteer_slots (form_id, submission_id, volunteer_id, slot_date, start_time, end_time)
  VALUES (f_id, sub3, v3, v_today + 2, '14:00', '16:00') RETURNING id INTO slot3;

  -- --------------------------------------------------------------------------
  -- 7. TV Assignments (a1 stays unassigned; a2 assigned w/ flag; a3 completed)
  -- --------------------------------------------------------------------------
  INSERT INTO tv_assignments (application_id, volunteer_id, slot_id, status, assigned_by, assigned_at)
  VALUES (a2, v1, slot1, 'assigned', 'tv_admin@maatram.org', now() - interval '2 hours');

  INSERT INTO tv_assignments (application_id, volunteer_id, slot_id, status, assigned_by, assigned_at, completed_at)
  VALUES (a3, v2, slot2, 'completed', 'tv_admin@maatram.org', now() - interval '3 hours', now() - interval '30 minutes');

  -- a2: in-progress verification flagged for TV Admin review
  INSERT INTO tele_verifications (
    application_id, volunteer_id, decision, outcome, reason,
    schooling_type, housing_type, has_properties, monthly_revenue_text,
    course_choice, course_reason, interview, decided_by, version
  ) VALUES (
    a2, v1, 'pending', 'flag', 'Need TV Admin review on parent income',
    'govt_75', 'rental', false, '12000',
    'Engineering', 'Wants to study Computer Science',
    '{"answers":{"parents":"Both parents alive","father":"Ramesh M","mother":"Meenakshi R","tenth":"475","twelfth":"558","annual":"110000","home":"Rental"},"confirmed":["father","mother","tenth","twelfth"],"fees":[],"done":["family","schooling"],"notes":{"income":"Seasonal tailoring income varies."},"flags":[{"step":"income","field":"monthly","reason":"Verify actual monthly tailoring income"}]}'::jsonb,
    'priya.vol@maatram.test', 1
  );

  INSERT INTO tv_checklist_items (application_id, item_key, state, note, send_to_pv) VALUES
    (a2, 'family',       'verified', '', false),
    (a2, 'marks_totals', 'verified', '', false),
    (a2, 'schooling',    'verified', '', false),
    (a2, 'course',       'verified', '', false),
    (a2, 'income',       'doubtful', 'Seasonal tailoring income varies.', true),
    (a2, 'housing',      'verified', 'Rented house — EB card needed on PV.', true);

  INSERT INTO tv_flags (application_id, step_key, field_key, reason, severity, send_to_pv, created_by)
  VALUES (a2, 'income', 'monthly', 'Verify actual monthly tailoring income', 'doubtful', true, 'priya.vol@maatram.test')
  RETURNING id INTO flag_id;

  INSERT INTO tv_comments (application_id, volunteer_id, flag_id, tag, body, created_by) VALUES
    (a2, v1, flag_id, 'follow_up', 'Mother said orders peak only during festival months; confirm on visit.', 'priya.vol@maatram.test'),
    (NULL, v1, NULL, 'note', 'Strong communicator, handles Tamil calls comfortably.', 'tv_admin@maatram.org');

  -- a3: completed verification (selected)
  INSERT INTO tele_verifications (
    application_id, volunteer_id, decision, outcome, reason,
    schooling_type, housing_type, has_properties, monthly_revenue_text,
    course_choice, course_reason, decided_by, completed_at, version
  ) VALUES (
    a3, v2, 'selected', 'approve', 'All 6 sections verified over phone call.',
    'govt_75', 'owned', false, '9000',
    'Arts', 'Interested in B.Com and CA',
    'arjun.vol@maatram.test', now() - interval '30 minutes', 2
  );

  INSERT INTO tv_checklist_items (application_id, item_key, state, note, send_to_pv) VALUES
    (a3, 'family',       'verified', '', false),
    (a3, 'marks_totals', 'verified', '', false),
    (a3, 'schooling',    'verified', '', false),
    (a3, 'course',       'verified', '', false),
    (a3, 'income',       'verified', '', false),
    (a3, 'housing',      'verified', '', false);

  INSERT INTO tv_comments (application_id, volunteer_id, tag, body, created_by)
  VALUES (a3, v2, 'verified', 'All details confirmed with father Palanivel.', 'arjun.vol@maatram.test');

  -- --------------------------------------------------------------------------
  -- 8. Worker Health Heartbeat
  -- --------------------------------------------------------------------------
  INSERT INTO worker_health (worker, heartbeat, error_code)
  VALUES ('ocr-worker-seed-1', now(), NULL)
  ON CONFLICT (worker) DO UPDATE SET heartbeat = now(), error_code = NULL;

END $$;

COMMIT;
