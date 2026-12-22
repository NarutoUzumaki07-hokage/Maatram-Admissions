export type RecordClassification = "Valid" | "Invalid" | "Duplicate" | "Needs Review";

export type DocumentCategory =
  | "10th_marksheet"
  | "12th_marksheet"
  | "income_certificate"
  | "aadhaar_card"
  | "community_certificate";

export interface SubjectMark {
  name: string;
  marks: number | null;
}

export interface DocumentReference {
  category: DocumentCategory;
  original_filename: string | null;
  drive_reference: string | null;
  source_submission_id: string;
  upload_metadata: Record<string, unknown>;
}

export interface MappedApplicant {
  source_submission_id: string;
  source_timestamp: string | null;
  raw_row: Record<string, string>;
  personal: {
    full_name: string;
    dob: string | null;
    gender: string | null;
    blood_group: string | null;
    aadhaar_masked: string | null;
    aadhaar_hash: string | null;
    mobile: string;
    email: string;
    nationality: string | null;
    community: string | null;
  };
  parents: {
    father_name: string | null;
    father_occupation: string | null;
    father_mobile: string | null;
    mother_name: string | null;
    mother_occupation: string | null;
    mother_mobile: string | null;
    guardian_details: string | null;
    annual_family_income: number | null;
    sibling_info: string | null;
    num_siblings: number | null;
  };
  address: {
    door_street: string | null;
    village_town: string | null;
    district: string | null;
    state: string | null;
    pincode: string | null;
    communication_address: string | null;
    permanent_address: string | null;
  };
  academic_10th: {
    school_name: string | null;
    board: string | null;
    year_of_passing: number | null;
    register_number: string | null;
    subjects: SubjectMark[];
    total_marks: number | null;
    max_marks: number | null;
    percentage: number | null;
  };
  academic_12th: {
    school_name: string | null;
    board: string | null;
    year_of_passing: number | null;
    register_number: string | null;
    group_combination: string | null;
    subjects: SubjectMark[];
    total_marks: number | null;
    max_marks: number | null;
    percentage: number | null;
  };
  interested_stream: "Engineering" | "Arts" | null;
  documents: DocumentReference[];
}

export interface ValidatedRecord {
  row_number: number;
  classification: RecordClassification;
  reasons: string[];
  mapped: MappedApplicant;
}

export interface PreviewSummary {
  filename: string;
  file_size_bytes: number;
  headers_detected: string[];
  mapped_fields: Record<string, string>;
  unmapped_headers: string[];
  missing_expected_fields: string[];
  total_records: number;
  valid_count: number;
  invalid_count: number;
  duplicate_count: number;
  needs_review_count: number;
  records: ValidatedRecord[];
}

export interface ImportReport {
  batch_id: string;
  filename: string;
  status: "completed" | "failed";
  total_processed: number;
  successfully_imported: number;
  skipped_duplicates: number;
  invalid_records: number;
  failed_records: number;
  duration_ms: number;
  imported_at: string;
  errors: Array<{ row_number: number; source_submission_id: string; reason: string }>;
}
