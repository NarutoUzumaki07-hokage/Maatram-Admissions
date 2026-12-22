import type { ApplicantDbRow } from "./mapper.ts";
import type { ApplicantScoreReport } from "../scorer/scorerService.ts";
import type { OcrPageItem } from "../ocr/ocrService.ts";

export function applicantState(
  row: Pick<ApplicantDbRow, "status" | "review_decision">,
  report: Pick<ApplicantScoreReport, "verdict" | "reasons"> | undefined,
  pages: Pick<OcrPageItem, "review_decision" | "processing_status" | "low_confidence_count" | "average_confidence">[],
  missing: string[],
) {
  const issues = [...(report?.reasons ?? []), ...missing.map(label => "Missing " + label)];
  for (const page of pages) {
    if (page.review_decision === "flagged") issues.push("Document flagged by reviewer");
    if (page.processing_status === "Failed") issues.push("OCR failed");
    if (page.processing_status === "Needs Review") issues.push("Document needs review");
    if (page.review_decision !== "approved" &&
        (page.low_confidence_count > 0 || (page.average_confidence ?? 100) < 75)) {
      issues.push("Low OCR confidence");
    }
  }
  if (report && report.verdict !== "Verified" && !issues.length) issues.push(report.verdict);
  const pending = !pages.length || pages.some(p => p.processing_status !== "Completed");
  const clear = !issues.length && !pending && report?.verdict === "Verified";
  const status = row.status?.toLowerCase();
  const rejected = row.review_decision ? row.review_decision === "reject" :
    status === "rejected" || status === "globally_rejected";
  const approved = !rejected && (Boolean(row.review_decision) || status === "approved" || clear);
  return { approved, rejected, clear, issues: [...new Set(issues)] };
}
