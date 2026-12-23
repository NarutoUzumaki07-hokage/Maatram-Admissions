import type { ParsedDocumentResult } from "@/lib/parser/parserValidator";

export function documentResult(
  category: string,
  metadata: Record<string, unknown> | undefined,
  parsed: ParsedDocumentResult | null,
  processing?: string,
) {
  if (!metadata || metadata.availability === "missing") return "Missing";
  if (metadata.detectedCategory && metadata.detectedCategory !== category) return "Wrong document";
  if (metadata.unverifiedType) return "Wrong or unknown type";
  if (metadata.state === "failed" || processing === "Failed" || parsed?.status === "Failed") return "OCR failed";
  if (!parsed) return "Pending OCR";
  if (parsed.fields.some(f => /^(layout|document)$/i.test(f.field) && f.verdict === "mismatch")) {
    return "Wrong document";
  }
  const count = parsed.mismatch_count + parsed.conflict_count + parsed.missing_count
    + Number(parsed.total_matches_sum === false);
  if (count) return count === 1 ? "1 issue" : `${count} issues`;
  if (parsed.matched_count) return "Matched";
  return processing === "Completed" ? "No comparisons" : "Pending OCR";
}
