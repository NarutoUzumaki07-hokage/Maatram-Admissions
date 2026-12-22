import type { Application } from "./data";

export type Box = [number, number, number, number];
export interface Check {
  path: string;
  result: string;
  form: string | null;
  value: string | null;
  confidence: number | null;
  box: Box | null;
  document: string | null;
  page: number | null;
  open: boolean;
}
export interface Evidence {
  version: string;
  dob: string | null;
  school: string | null;
  year: number | null;
  checks: Check[];
  pages: {
    document: string;
    kind: string;
    page: number;
    boxes: Box[];
    fields: Record<string, string | number>;
  }[];
}
export const reasons: Record<string, string> = {
  mismatch: "The OCR value differs from the application.",
  missing_in_ocr: "OCR could not read this value. Check the original before entering it.",
  missing_in_form: "The application has no value for comparison.",
  low_confidence: "OCR was uncertain. Compare the text with the document.",
  ambiguous: "OCR found more than one possible value.",
  invalid_sum_or_range: "The total or subject marks do not add up or fall outside the expected range.",
  wrong_or_unknown: "The document type could not be verified.",
  unreadable: "The document could not be read.",
  manual_review: "This item needs a manual check.",
  ocr_conflict: "The marks in words and digits disagree.",
  pdf_text_conflict: "The PDF text and the scanned page disagree.",
  multiple_marksheets: "More than one marksheet was submitted.",
  unverified_subject_order: "Check the subject order against the marksheet.",
};

export function label(value: string) {
  return value.replace(/_/g, " ").replace(/^./, s => s.toUpperCase());
}
export function fieldName(path: string) {
  return path.split(".").map(part => ({
    marks10: "Class 10", marks12: "Class 12", dob: "Date of birth", last4: "Last four digits",
    name: "Student name", total: "Total marks",
  }[part] ?? label(part))).join(" · ");
}
export function issueType(result: string) {
  if (/duplicate/i.test(result)) return "Possible duplicate";
  if (/missing|absent/i.test(result)) return "Missing information";
  if (/mismatch|conflict|invalid sum/i.test(result)) return "Mismatch";
  if (/low confidence/i.test(result)) return "Low confidence";
  return "Other checks";
}

export function summary(row: Pick<Application, "queue" | "issues" | "ocr_state">) {
  const flags = row.issues.map(issue => {
    const [path, result] = issue.split(" · ");
    return { path, result: result || issue, type: issueType(issue) };
  });
  const pending = row.queue === "manual_verification" ||
    (row.queue !== "all_clear" && row.queue !== "admin_rejected" && row.queue !== "globally_rejected" &&
      (flags.length > 0 || row.ocr_state === "flagged"));
  const verified = !pending && (row.queue === "all_clear" || row.queue === "ocr_success_pending_approval");
  const types = [...new Set(flags.map(f => f.type))];
  if (pending && !types.length) types.push("Other checks");
  const primary = types.includes("Possible duplicate") ? "Possible duplicate" :
    flags[0]?.type === "Mismatch" && flags[0].path.endsWith(".name") ? "Name mismatch" :
    types[0] === "Other checks" && flags[0] ? label(flags[0].result) : types[0] || "Manual check";
  return { pending, verified, types, primary, fields: new Set(flags.map(f => f.path)).size };
}
