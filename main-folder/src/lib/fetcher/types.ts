import type { DocumentCategory } from "../importer/types.ts";

export type FetchStatus =
  | "pending_fetch"
  | "downloading"
  | "downloaded"
  | "missing"
  | "permission_denied"
  | "invalid_reference"
  | "failed";

export interface DocumentRow {
  id: string;
  applicant_id: string;
  category: DocumentCategory;
  original_filename: string | null;
  drive_reference: string | null;
  source_submission_id: string;
  fetch_status: FetchStatus;
  storage_bucket: string | null;
  storage_path: string | null;
  file_size_bytes: number | null;
  mime_type: string | null;
  sha256_hash: string | null;
  fetch_attempts: number;
  last_error: string | null;
  fetched_at: string | null;
}

export interface FetchAttemptResult {
  document_id: string;
  applicant_id: string;
  category: DocumentCategory;
  status: FetchStatus;
  skipped_duplicate?: boolean;
  storage_path?: string | null;
  file_size_bytes?: number | null;
  mime_type?: string | null;
  error?: string | null;
}

export interface FetcherDashboardStats {
  total_applicants: number;
  documents_detected: number;
  successfully_downloaded: number;
  failed_downloads: number;
  pending_downloads: number;
}

export interface ApplicantFetchSummary {
  applicant_id: string;
  full_name: string;
  interested_stream: string;
  source_submission_id: string;
  documents: DocumentRow[];
}
