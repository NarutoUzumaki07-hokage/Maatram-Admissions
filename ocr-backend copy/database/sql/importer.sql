-- name: application
INSERT INTO applications
(source_key,submission_hash,submitted_at,full_name,date_of_birth,aadhaar_last4,mobile,email,
 nationality,community,gender,blood_group,father_name,father_occupation,
 father_mobile,mother_name,mother_occupation,mother_mobile,guardian_details,
 annual_family_income,has_siblings,sibling_count,sibling_details,street,
 village_town,district,state,pincode,same_address,permanent_address,preferred_stream)
VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
ON CONFLICT (source_key) DO NOTHING RETURNING id;

-- name: existing_hash
SELECT submission_hash FROM applications WHERE source_key=%s;

-- name: academic
INSERT INTO academics
(application_id,grade,school,board,passing_year,register_number,subject_group,
 reported_total,maximum_marks,percentage) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s);

-- name: mark
INSERT INTO subject_marks VALUES (%s,%s,%s,%s);

-- name: document
INSERT INTO documents(application_id,kind,slot,drive_file_id,availability)
VALUES (%s,%s,%s,%s,%s) RETURNING id;

-- name: job
INSERT INTO jobs(application_id,document_id) VALUES (%s,%s);

-- name: issue
INSERT INTO checks(application_id,field_path,result,severity)
VALUES (%s,%s,%s,'high');

-- name: flag_missing
UPDATE applications SET ocr_state='flagged' WHERE id=%s
AND NOT EXISTS (SELECT FROM jobs WHERE application_id=%s);

-- name: event
INSERT INTO events(application_id,actor,action) VALUES (%s,'importer','imported');

-- name: export
INSERT INTO sheet_exports(application_id,version) VALUES (%s,1);
