export interface DashboardAcademic {
  grade: number;
  school: string | null;
  board: string | null;
  passing_year: number | null;
  register_number: string | null;
  subject_group: string | null;
  reported_total: number | null;
  maximum_marks: number | null;
  percentage: number | null;
}

export interface DashboardSubjectMark {
  grade: number;
  subject_slot: string;
  reported_mark: number | null;
}

export interface DashboardOcrPage {
  page: number;
  layout: string | null;
  confidence: number | null;
  extracted_fields: Record<string, string | number | null>;
}

export interface DashboardDocument {
  id?: string;
  kind: string;
  slot?: number;
  availability: string;
  drive_file_id?: string | null;
  drive_revision?: string | null;
  state: string | null;
  confidence: number | null;
  ocr_pages?: DashboardOcrPage[];
}

export interface DashboardCheck {
  id?: string;
  job_id?: string | null;
  page?: number | null;
  field_path: string;
  result: string;
  form_value: string | null;
  extracted_value: string | null;
  confidence: number | null;
  bbox?: number[] | null;
  severity: string | null;
  resolved_by?: string | null;
  resolved_at: string | null;
  resolution?: string | null;
  checked_at?: string | null;
}

export interface Application {
  id: string;
  source_key?: string | null;
  submitted_at?: string | null;
  received_at?: string | null;
  full_name: string | null;
  date_of_birth?: string | null;
  gender?: string | null;
  aadhaar_last4?: string | null;
  mobile?: string | null;
  email?: string | null;
  community?: string | null;
  nationality?: string | null;
  blood_group?: string | null;
  father_name?: string | null;
  father_occupation?: string | null;
  father_mobile?: string | null;
  mother_name?: string | null;
  mother_occupation?: string | null;
  mother_mobile?: string | null;
  guardian_details?: string | null;
  annual_family_income?: number | null;
  sibling_count?: number | null;
  sibling_details?: string | null;
  street?: string | null;
  village_town?: string | null;
  district: string;
  state?: string | null;
  pincode?: string | null;
  same_address?: boolean | null;
  permanent_address?: string | null;
  preferred_stream: string | null;
  queue: "all_clear" | "globally_rejected" | "admin_rejected" | "manual_verification" | "processing" | "ocr_success_pending_approval";
  ocr_state: "processing" | "successful" | "flagged";
  review_state?: "pending" | "cleared" | "rejected";
  on_hold: boolean;
  confirmed_total: number | null;
  total_source?: "matched_marksheet" | "admin_marksheet" | null;
  eligibility?: "unresolved" | "globally_rejected" | "meets_cutoff";
  stage?: "verification" | "tele_verification_ready";
  version?: string;
  ocr_engine?: string | null;
  approved_at: string | null;
  approved_by: string | null;
  reported_total: number | null;
  maximum_marks: number | null;
  percent: number | null;
  imported_at: string | null;
  issues: string[];
  academics?: DashboardAcademic[];
  subjects?: DashboardSubjectMark[];
  checks?: DashboardCheck[];
  documents: DashboardDocument[];
}

import type { DashboardRole } from "@/lib/auth/roles";

export interface DashboardData {
  role?: DashboardRole;
  applications: Application[];
  health: {
    checked_at: string;
    workers: number;
    healthy: number;
    last_heartbeat: string | null;
    running: number;
    queued: number;
    failed: number;
    vision_worker?: {
      configured: boolean;
      status: "ok" | "unreachable" | "unconfigured";
      model: string | null;
    };
  };
}

export function queueLabel(row: Pick<Application, "queue" | "on_hold">) {
  const label = {
    all_clear: "Approved",
    globally_rejected: "Globally rejected",
    admin_rejected: "Admin rejected",
    manual_verification: "Needs review",
    processing: "Processing",
    ocr_success_pending_approval: "Pending approval",
  }[row.queue];
  return row.on_hold ? label + " · On hold" : label;
}

export function matchesView(row: Pick<Application, "queue">, view: string) {
  if (view === "approved") return row.queue === "all_clear";
  if (view === "rejected") return row.queue === "globally_rejected";
  return true;
}
