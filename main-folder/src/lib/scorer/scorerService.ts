import fs from "fs";
import path from "path";
import type { TrackedDocumentItem } from "../fetcher/documentTracker.ts";
import type { PreprocessorItem } from "../preprocessor/preprocessorService.ts";
import type { OcrPageItem } from "../ocr/ocrService.ts";
import type { ParsedDocumentResult } from "../parser/parserValidator.ts";

export const RULES_VERSION = "v1.0.0";

export type ApplicantVerdict = "Verified" | "Flagged" | "Needs Review";
export type ReviewSeverity = "HIGH" | "MEDIUM" | "LOW" | "NONE";

export interface ApplicantScoreReport {
  applicant_id: string;
  applicant_name: string;
  trust_score: number;
  verdict: ApplicantVerdict;
  severity: ReviewSeverity;
  in_manual_review: boolean;
  rules_version: string;
  reasons: string[];
  caller_note: string;
  disputed_doc_id: string | null;
  disputed_image_path: string | null;
  disputed_bbox: [number, number, number, number] | null;
  disputed_field: string | null;
  entered_value: string | null;
  uploaded_value: string | null;
  created_at: string;
}

export interface ScorerSummary {
  rules_version: string;
  total_applicants: number;
  average_trust_score: number;
  verified_count: number;
  flagged_count: number;
  needs_review_count: number;
  manual_review_count: number;
  last_run_at: string | null;
}

export interface ScorerState {
  summary: ScorerSummary;
  reports: ApplicantScoreReport[];
}

export function getReportsDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), "reports");
}

export function getScorerCheckpointPath(): string {
  return path.join(/*turbopackIgnore: true*/ process.cwd(), ".scorer-checkpoint.json");
}

export function loadScorerCheckpoint(): ScorerState | null {
  const cpPath = getScorerCheckpointPath();
  if (!fs.existsSync(cpPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(cpPath, "utf8"));
  } catch {
    return null;
  }
}

export function saveScorerCheckpoint(state: ScorerState): void {
  fs.writeFileSync(getScorerCheckpointPath(), JSON.stringify(state, null, 2), "utf8");
}

export function clearScorerCheckpoint(): void {
  const cpPath = getScorerCheckpointPath();
  if (fs.existsSync(cpPath)) fs.unlinkSync(cpPath);
}

/**
 * Pure deterministic scorer combining Block 2–5 signals for a single applicant.
 */
export function scoreApplicant(params: {
  applicantId: string;
  applicantName: string;
  trackedItems: TrackedDocumentItem[];
  prepItems: PreprocessorItem[];
  ocrItems: OcrPageItem[];
  parsedDocs: ParsedDocumentResult[];
  now?: string;
}): ApplicantScoreReport {
  const { applicantId, applicantName, trackedItems, prepItems, ocrItems, parsedDocs, now = new Date().toISOString() } = params;

  let score = 100;
  const reasons: string[] = [];
  let hasMismatchOrSumFail = false;
  let hasMissingOrUnreadable = false;
  let hasMinorConfidence = false;

  let disputedDocId: string | null = null;
  let disputedImagePath: string | null = null;
  let disputedBbox: [number, number, number, number] | null = null;
  let disputedField: string | null = null;
  let enteredValue: string | null = null;
  let uploadedValue: string | null = null;
  let callerNote = "All checks passed";

  // 1. Block 5 Parser & Validator checks (High Severity)
  for (const doc of parsedDocs) {
    for (const sub of doc.subjects) {
      if (sub.verdict === "mismatch" || sub.verdict === "out_of_range") {
        score -= 25;
        hasMismatchOrSumFail = true;
        const msg = `${sub.subject}: entered ${sub.form_marks ?? "—"}, marksheet says ${sub.ocr_marks ?? "—"}`;
        reasons.push(msg);
        if (!disputedField) {
          disputedDocId = doc.doc_id;
          disputedField = sub.subject;
          enteredValue = sub.form_marks !== null ? String(sub.form_marks) : "—";
          uploadedValue = sub.ocr_marks !== null ? String(sub.ocr_marks) : "—";
          disputedBbox = sub.bbox;
          callerNote = msg;
        }
      } else if (sub.verdict === "ocr_conflict") {
        score -= 10;
        hasMinorConfidence = true;
        reasons.push(`${sub.subject}: ${sub.note ?? "OCR digit/word conflict"}`);
      }
    }

    for (const fld of doc.fields) {
      if (fld.verdict === "mismatch") {
        score -= 25;
        hasMismatchOrSumFail = true;
        const msg = `${fld.field}: entered ${fld.form_value ?? "—"}, document says ${fld.ocr_value ?? "—"}`;
        reasons.push(msg);
        if (!disputedField) {
          disputedDocId = doc.doc_id;
          disputedField = fld.field;
          enteredValue = fld.form_value;
          uploadedValue = fld.ocr_value;
          disputedBbox = fld.bbox;
          callerNote = msg;
        }
      }
    }

    if (doc.total_matches_sum === false) {
      score -= 15;
      hasMismatchOrSumFail = true;
      reasons.push(`Marksheet sum mismatch (${doc.computed_subject_sum} vs ${doc.ocr_printed_total ?? doc.ocr_printed_total_words})`);
    }
  }

  // 2. Block 2 Missing Documents / References (Medium Severity)
  const missingItems = trackedItems.filter((t) => t.missing_flag);
  if (missingItems.length > 0) {
    score -= 15 * missingItems.length;
    hasMissingOrUnreadable = true;
    const msg = `${missingItems.length} missing or unreadable document reference(s)`;
    reasons.push(msg);
    if (!disputedField) callerNote = msg;
  }

  // 3. Block 3 Unreadable Scans (Medium Severity)
  const unreadablePrep = prepItems.filter((p) => p.readability_verdict === "UNREADABLE");
  if (unreadablePrep.length > 0) {
    score -= 10 * unreadablePrep.length;
    hasMissingOrUnreadable = true;
    const msg = `${unreadablePrep.length} document(s) unreadable for OCR`;
    reasons.push(msg);
    if (!disputedDocId) {
      disputedDocId = unreadablePrep[0].doc_id;
      disputedImagePath = unreadablePrep[0].pages[0]?.relative_image_path ?? null;
      disputedField = unreadablePrep[0].original_filename;
      callerNote = msg;
    }
  }

  // 4. Block 4 Low OCR Confidence (Low/Medium Severity)
  if (ocrItems.length > 0) {
    const avgOcr = ocrItems.reduce((s, o) => s + (o.average_confidence ?? 0), 0) / ocrItems.length;
    if (avgOcr < 75) {
      score -= 10;
      hasMinorConfidence = true;
      reasons.push(`Low average OCR confidence (${avgOcr.toFixed(1)}%)`);
      if (!disputedDocId) {
        disputedDocId = ocrItems[0].doc_id;
        disputedImagePath = ocrItems[0].cleaned_image_path;
        callerNote = `Low OCR confidence (${avgOcr.toFixed(1)}%)`;
      }
    }
  }

  if (disputedDocId && !disputedImagePath) {
    const matchOcr = ocrItems.find((o) => o.doc_id === disputedDocId);
    disputedImagePath = matchOcr?.cleaned_image_path ?? null;
  }

  score = Math.max(0, Math.min(100, score));

  let verdict: ApplicantVerdict = "Verified";
  let severity: ReviewSeverity = "NONE";
  if (hasMismatchOrSumFail) {
    verdict = "Flagged";
    severity = "HIGH";
  } else if (hasMissingOrUnreadable) {
    verdict = "Needs Review";
    severity = "MEDIUM";
  } else if (hasMinorConfidence || score < 85) {
    verdict = "Needs Review";
    severity = "LOW";
  }

  return {
    applicant_id: applicantId,
    applicant_name: applicantName,
    trust_score: score,
    verdict,
    severity,
    in_manual_review: verdict !== "Verified",
    rules_version: RULES_VERSION,
    reasons,
    caller_note: callerNote,
    disputed_doc_id: disputedDocId,
    disputed_image_path: disputedImagePath,
    disputed_bbox: disputedBbox,
    disputed_field: disputedField,
    entered_value: enteredValue,
    uploaded_value: uploadedValue,
    created_at: now,
  };
}

export function computeScorerSummary(reports: ApplicantScoreReport[], lastRunAt: string | null): ScorerSummary {
  const total = reports.length;
  const avg = total > 0 ? Math.round(reports.reduce((s, r) => s + r.trust_score, 0) / total) : 0;
  return {
    rules_version: RULES_VERSION,
    total_applicants: total,
    average_trust_score: avg,
    verified_count: reports.filter((r) => r.verdict === "Verified").length,
    flagged_count: reports.filter((r) => r.verdict === "Flagged").length,
    needs_review_count: reports.filter((r) => r.verdict === "Needs Review").length,
    manual_review_count: reports.filter((r) => r.in_manual_review).length,
    last_run_at: lastRunAt,
  };
}

export function saveApplicantReport(report: ApplicantScoreReport): void {
  const dir = getReportsDir();
  fs.mkdirSync(dir, { recursive: true });
  const safeId = report.applicant_id.replace(/[^a-zA-Z0-9._-]/g, "_");
  fs.writeFileSync(path.join(/*turbopackIgnore: true*/ dir, `${safeId}.json`), JSON.stringify(report, null, 2), "utf8");
}
