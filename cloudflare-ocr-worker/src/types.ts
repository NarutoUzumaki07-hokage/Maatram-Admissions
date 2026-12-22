export type DocumentKind =
  | "aadhaar"
  | "marks10"
  | "marks12"
  | "community_certificate"
  | "income_certificate";

export interface Env {
  AI: Ai;
  ALLOWED_ORIGIN?: string;
  PRIMARY_MODEL?: string;
  MAX_IMAGES_PER_REQUEST?: string;
  API_SECRET?: string;
}

export interface ExtractDocumentInput {
  doc_id: string;
  doc_kind?: DocumentKind;
  image_data_url: string;
}

export interface ExtractRequest {
  applicant_id: string;
  documents: ExtractDocumentInput[];
}

export type ExtractResultItem =
  | {
      doc_id: string;
      status: "success";
      data: Record<string, unknown>;
    }
  | {
      doc_id: string;
      status: "parse_error";
      raw_text: string;
    }
  | {
      doc_id: string;
      status: "error";
      error: string;
    };

export interface ExtractResponse {
  applicant_id: string;
  processed_count: number;
  elapsed_ms: number;
  results: ExtractResultItem[];
}
