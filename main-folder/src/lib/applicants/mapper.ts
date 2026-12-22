import type { ReviewDecisionType } from "@/lib/review/reviewService";
import type { DocumentCategory, MappedApplicant, SubjectMark } from "@/lib/importer/types";

export interface ApplicantDbRow {
  id: string;
  status: string;
  review_decision: ReviewDecisionType | null;
  review_reason: string | null;
  source_submission_id: string;
  source_timestamp: string | null;
  full_name: string;
  dob: string | null;
  gender: string | null;
  mobile: string;
  email: string;
  community: string | null;
  aadhaar_masked: string | null;
  interested_stream: "Engineering" | "Arts";
  created_at: string;
  applicant_parents?: {
    father_name?: string | null;
    father_occupation?: string | null;
    father_mobile?: string | null;
    mother_name?: string | null;
    mother_occupation?: string | null;
    mother_mobile?: string | null;
    guardian_details?: string | null;
    annual_family_income?: number | null;
    sibling_info?: string | null;
    num_siblings?: number | null;
  } | null;
  applicant_addresses?: {
    door_street?: string | null;
    village_town?: string | null;
    district?: string | null;
    state?: string | null;
    pincode?: string | null;
    communication_address?: string | null;
    permanent_address?: string | null;
  } | null;
  applicant_academics?: Array<{
    level: "10th" | "12th";
    school_name?: string | null;
    board?: string | null;
    year_of_passing?: number | null;
    register_number?: string | null;
    group_combination?: string | null;
    total_marks: number | null;
    max_marks: number | null;
    percentage?: number | null;
    subjects: SubjectMark[];
  }>;
  applicant_documents?: Array<{
    category: DocumentCategory;
    original_filename: string | null;
    drive_reference: string | null;
  }>;
}

export function toMappedApplicant(a: ApplicantDbRow): MappedApplicant {
  const ac10 = a.applicant_academics?.find((x) => x.level === "10th");
  const ac12 = a.applicant_academics?.find((x) => x.level === "12th");
  return {
    source_submission_id: a.source_submission_id,
    source_timestamp: a.source_timestamp,
    raw_row: {},
    personal: {
      full_name: a.full_name,
      dob: a.dob,
      gender: a.gender,
      blood_group: null,
      aadhaar_masked: a.aadhaar_masked,
      aadhaar_hash: null,
      mobile: a.mobile,
      email: a.email,
      nationality: null,
      community: a.community,
    },
    parents: {
      father_name: a.applicant_parents?.father_name ?? null,
      father_occupation: a.applicant_parents?.father_occupation ?? null,
      father_mobile: a.applicant_parents?.father_mobile ?? null,
      mother_name: a.applicant_parents?.mother_name ?? null,
      mother_occupation: a.applicant_parents?.mother_occupation ?? null,
      mother_mobile: a.applicant_parents?.mother_mobile ?? null,
      guardian_details: a.applicant_parents?.guardian_details ?? null,
      annual_family_income: a.applicant_parents?.annual_family_income ?? null,
      sibling_info: a.applicant_parents?.sibling_info ?? null,
      num_siblings: a.applicant_parents?.num_siblings ?? null,
    },
    address: {
      door_street: a.applicant_addresses?.door_street ?? null,
      village_town: a.applicant_addresses?.village_town ?? null,
      district: a.applicant_addresses?.district ?? null,
      state: a.applicant_addresses?.state ?? null,
      pincode: a.applicant_addresses?.pincode ?? null,
      communication_address: a.applicant_addresses?.communication_address ?? null,
      permanent_address: a.applicant_addresses?.permanent_address ?? null,
    },
    academic_10th: {
      school_name: ac10?.school_name ?? null,
      board: ac10?.board ?? null,
      year_of_passing: ac10?.year_of_passing ?? null,
      register_number: ac10?.register_number ?? null,
      subjects: ac10?.subjects ?? [],
      total_marks: ac10?.total_marks ?? null,
      max_marks: ac10?.max_marks ?? null,
      percentage: ac10?.percentage ?? null,
    },
    academic_12th: {
      school_name: ac12?.school_name ?? null,
      board: ac12?.board ?? null,
      year_of_passing: ac12?.year_of_passing ?? null,
      register_number: ac12?.register_number ?? null,
      group_combination: ac12?.group_combination ?? null,
      subjects: ac12?.subjects ?? [],
      total_marks: ac12?.total_marks ?? null,
      max_marks: ac12?.max_marks ?? null,
      percentage: ac12?.percentage ?? null,
    },
    interested_stream: a.interested_stream,
    documents: (a.applicant_documents ?? []).map((d) => ({
      category: d.category,
      original_filename: d.original_filename,
      drive_reference: d.drive_reference,
      source_submission_id: a.source_submission_id,
      upload_metadata: {},
    })),
  };
}
