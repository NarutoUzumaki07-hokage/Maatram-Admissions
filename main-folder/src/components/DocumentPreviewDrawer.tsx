"use client";

import type { PreprocessorItem } from "@/lib/preprocessor/preprocessorService";
import type { ParsedDocumentResult } from "@/lib/parser/parserValidator";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  FileText,
  RefreshCw,
  X,
} from "lucide-react";

export interface DocumentPreviewDrawerProps {
  open: boolean;
  applicantId: string;
  applicantName: string;
  docLabel: string;
  summaryHeadline: string;
  hasFile: boolean;
  originalFilename?: string | null;
  driveReference?: string | null;
  prepItem: PreprocessorItem | null;
  parsedDoc: ParsedDocumentResult | null;
  docPreview: { url: string; isPdf: boolean } | null;
  loadingPreview: boolean;
  canRetry: boolean;
  saving: boolean;
  onRetry: () => void;
  onClose: () => void;
}

function getFieldTone(verdict: string): string {
  if (verdict === "match") return "bg-[#FAF8F3] border-[rgba(38,33,27,0.08)]";
  if (verdict === "missing_in_form") return "bg-[#EEF5FC] border-[#BED5EB]";
  if (verdict === "ocr_conflict") return "bg-[#FDF7E3] border-[#E8D28C]";
  return "bg-[#FDF1EB] border-[#E9C0B0]";
}

function getHighlightLine(parsedDoc: ParsedDocumentResult): string | null {
  const keyField = parsedDoc.fields.find((f) => /\b(total|income)\b/i.test(f.field));
  if (keyField) {
    const val = keyField.ocr_value ?? keyField.form_value;
    if (val) return `${keyField.field}: ${val}`;
  }
  if (parsedDoc.ocr_printed_total != null) {
    return `Printed total: ${parsedDoc.ocr_printed_total}`;
  }
  return null;
}

export default function DocumentPreviewDrawer({
  open,
  applicantId,
  applicantName,
  docLabel,
  summaryHeadline,
  hasFile,
  originalFilename,
  driveReference,
  prepItem,
  parsedDoc,
  docPreview,
  loadingPreview,
  canRetry,
  saving,
  onRetry,
  onClose,
}: DocumentPreviewDrawerProps) {
  if (!open) return null;

  const prepPage = prepItem?.pages[0] ?? null;
  const safeDriveUrl =
    driveReference && /^https?:\/\//i.test(driveReference) ? driveReference : null;

  const totalMismatch = parsedDoc?.total_matches_sum === false;
  const needsAttention = summaryHeadline !== "Matched";
  const highlightLine = parsedDoc ? getHighlightLine(parsedDoc) : null;
  const summaryTone =
    parsedDoc && (parsedDoc.mismatch_count > 0 || totalMismatch)
      ? "bg-[#FDF1EB] border-[#E9C0B0] text-[#6E2E1C]"
      : needsAttention
        ? "bg-[#FDF7E3] border-[#E8D28C] text-[#4F3700]"
        : "bg-[#EEF7F1] border-[#B9D4C0] text-[#1F4430]";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#24211D]/30 backdrop-blur-[2px]"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${docLabel} preview`}
        onClick={(e) => e.stopPropagation()}
        className="motion-safe:starting:translate-x-full motion-safe:transition-transform motion-safe:duration-300 ease-out w-full max-w-[min(96vw,1120px)] h-full flex flex-col border-l border-[rgba(38,33,27,0.12)] bg-[#FDFCF9]"
      >
        {/* Header */}
        <header className="bg-[#FAF8F3] border-b border-[rgba(38,33,27,0.09)] px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="font-serif text-xl font-semibold text-[#24211D] leading-tight truncate">
              {docLabel}
            </h3>
            <p className="text-xs text-[#6B655D] mt-0.5 truncate">
              {applicantName} · <span className="font-mono tabular-nums">#{applicantId}</span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canRetry && (
              <button
                type="button"
                disabled={saving}
                onClick={onRetry}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E8D28C] bg-[#FDF7E3] px-3 py-1.5 text-xs font-semibold text-[#4F3700] hover:bg-[#FFC20E] hover:text-[#24211D] cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3E5E] motion-safe:transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry OCR
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document preview"
              className="grid size-8 place-items-center rounded-full border border-[rgba(38,33,27,0.12)] bg-white text-[#24211D] hover:bg-[#F7F4EE] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3E5E] motion-safe:transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Side-by-side body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(340px,0.85fr)] overflow-hidden">
          {/* LEFT: Full-height vertical portrait document view */}
          <div className="bg-[#F7F4EE] p-4 flex items-center justify-center overflow-auto min-h-[320px] lg:min-h-0 lg:h-full">
            {!hasFile ? (
              <div className="max-w-xs text-center rounded-[20px] border border-[#E9C0B0] bg-[#FDF1EB] p-6">
                <FileText
                  className="w-8 h-8 mx-auto mb-2 text-[#6E2E1C] opacity-75"
                  aria-hidden="true"
                />
                <p className="font-serif text-base font-semibold text-[#6E2E1C]">
                  Document Not Uploaded
                </p>
                <p className="text-xs text-[#5C564E] mt-1 leading-relaxed">
                  The applicant did not attach this file in the application form.
                </p>
              </div>
            ) : prepPage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/preprocessor/image?file=${encodeURIComponent(
                  prepPage.relative_image_path,
                )}`}
                alt={docLabel}
                className="h-full max-h-full w-auto max-w-full rounded-[16px] border border-[rgba(38,33,27,0.1)] bg-white object-contain"
              />
            ) : docPreview?.isPdf ? (
              <iframe
                src={docPreview.url}
                title={docLabel}
                className="w-full h-full min-h-[560px] rounded-[16px] border border-[rgba(38,33,27,0.1)] bg-white"
              />
            ) : docPreview && !docPreview.isPdf ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={docPreview.url}
                alt={docLabel}
                className="h-full max-h-full w-auto max-w-full rounded-[16px] border border-[rgba(38,33,27,0.1)] bg-white object-contain"
              />
            ) : loadingPreview ? (
              <div className="text-center text-sm text-[#5C564E] p-6">
                Loading document preview…
              </div>
            ) : (
              <div className="max-w-sm text-center rounded-[20px] border border-[rgba(38,33,27,0.09)] bg-[#FAF8F3] p-6 space-y-3">
                <FileText
                  className="w-8 h-8 mx-auto text-[#6B655D] opacity-70"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <p className="font-serif text-base font-semibold text-[#24211D]">
                    Preview unavailable
                  </p>
                  <p className="text-xs text-[#5C564E] break-all">
                    {originalFilename ?? docLabel}
                  </p>
                </div>
                {safeDriveUrl && (
                  <a
                    href={safeDriveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#FFC20E] px-4 py-2 text-xs font-semibold text-[#24211D] hover:bg-[#EAB000] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3E5E] motion-safe:transition-colors"
                  >
                    Open Source File
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            )}
          </div>

          {/* RIGHT: Independent scroll OCR inspection column */}
          <div className="overflow-y-auto p-5 bg-[#FDFCF9] lg:border-l border-[rgba(38,33,27,0.08)] space-y-4">
            {/* 1. Status header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(38,33,27,0.08)] pb-3">
              <h4 className="font-serif text-lg font-semibold text-[#24211D]">OCR Results</h4>
              {hasFile && prepItem ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      prepItem.readability_verdict === "READABLE"
                        ? "bg-[#EEF7F1] border-[#B9D4C0] text-[#1F4430]"
                        : "bg-[#FDF1EB] border-[#E9C0B0] text-[#6E2E1C]"
                    }`}
                  >
                    {prepItem.readability_verdict}
                  </span>
                  {prepPage && (
                    <span className="font-mono text-[11px] text-[#5C564E] tabular-nums">
                      Sharpness {Math.round(prepPage.blur_variance)} · {prepItem.page_count}p
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-xs text-[#6B655D]">
                  {hasFile ? "Preprocessor pending" : "No file uploaded"}
                </span>
              )}
            </div>

            {!hasFile ? (
              <p className="text-xs text-[#5C564E]">Nothing to parse for this document.</p>
            ) : !parsedDoc ? (
              <div className="rounded-[18px] border border-[#BED5EB] bg-[#EEF5FC] p-4 text-xs text-[#1E3E5E]">
                {summaryHeadline}
              </div>
            ) : (
              <>
                {/* 2. Quick Attention Summary card */}
                <section className={`rounded-[18px] border p-4 space-y-1.5 ${summaryTone}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {needsAttention ? (
                        <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      <span className="font-serif text-[15px] font-semibold leading-snug">
                        {summaryHeadline}
                      </span>
                    </div>
                    <span className="rounded-full bg-white/75 px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums shrink-0">
                      {parsedDoc.matched_count} matched
                    </span>
                  </div>
                  {(highlightLine || totalMismatch || parsedDoc.missing_count > 0) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs opacity-90 pl-6">
                      {highlightLine && (
                        <span className="font-mono font-semibold tabular-nums">
                          {highlightLine}
                        </span>
                      )}
                      {totalMismatch && (
                        <span className="font-mono tabular-nums">
                          Sum: {parsedDoc.computed_subject_sum ?? "?"} vs printed{" "}
                          {parsedDoc.ocr_printed_total ?? "?"}
                        </span>
                      )}
                      {parsedDoc.missing_count > 0 && (
                        <span className="font-mono tabular-nums">
                          {parsedDoc.missing_count} missing
                        </span>
                      )}
                    </div>
                  )}
                </section>

                {/* 3a. Extracted Fields */}
                {parsedDoc.fields.length > 0 && (
                  <section className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h5 className="font-serif text-base font-semibold text-[#24211D]">
                        Extracted fields
                      </h5>
                      <span className="rounded-full bg-[#F8F6F0] border border-[rgba(38,33,27,0.08)] px-2.5 py-0.5 font-mono text-[11px] text-[#5C564E] tabular-nums">
                        {parsedDoc.fields.length}
                      </span>
                    </div>
                    <div className="space-y-2">
                      {parsedDoc.fields.map((f) => (
                        <div
                          key={f.field}
                          className={`rounded-[14px] border px-3.5 py-2.5 text-xs ${getFieldTone(f.verdict)}`}
                        >
                          <div className="font-medium text-[#5C564E]">{f.field}</div>
                          {f.verdict === "match" ? (
                            <div className="mt-0.5 flex items-center justify-between gap-2 font-mono font-semibold text-[#1F4430] tabular-nums">
                              <span className="break-words">{f.ocr_value ?? f.form_value}</span>
                              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            </div>
                          ) : f.verdict === "missing_in_form" ? (
                            <div className="mt-0.5 font-mono text-[#1E3E5E] tabular-nums break-words">
                              Not in form · OCR: <b>{f.ocr_value ?? "?"}</b>
                            </div>
                          ) : (
                            <div
                              className={`mt-0.5 flex flex-wrap items-center gap-1.5 font-mono font-semibold tabular-nums ${
                                f.verdict === "ocr_conflict" ? "text-[#4F3700]" : "text-[#6E2E1C]"
                              }`}
                            >
                              <span>{f.form_value ?? "Not entered"}</span>
                              <ArrowRight className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>OCR: {f.ocr_value ?? "?"}</span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* 3b. Subject Marks */}
                {parsedDoc.subjects.length > 0 && (
                  <section className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h5 className="font-serif text-base font-semibold text-[#24211D]">
                        Subject marks
                      </h5>
                      <span className="rounded-full bg-[#F8F6F0] border border-[rgba(38,33,27,0.08)] px-2.5 py-0.5 font-mono text-[11px] text-[#5C564E] tabular-nums">
                        {parsedDoc.subjects.length}
                      </span>
                    </div>
                    <div className="space-y-2">
                      {parsedDoc.subjects.map((sub) => (
                        <div
                          key={sub.subject}
                          className={`rounded-[14px] border px-3.5 py-2.5 text-xs ${getFieldTone(sub.verdict)}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-[#24211D]">{sub.subject}</span>
                            {sub.verdict === "match" && (
                              <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#1F4430] tabular-nums">
                                {sub.ocr_marks}
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              </span>
                            )}
                          </div>
                          {sub.verdict === "missing_in_form" && (
                            <div className="mt-0.5 font-mono text-[#1E3E5E] tabular-nums">
                              Not in form · OCR: <b>{sub.ocr_marks ?? "?"}</b>
                            </div>
                          )}
                          {sub.verdict === "ocr_conflict" && (
                            <div className="mt-0.5 font-mono font-semibold text-[#4F3700] tabular-nums">
                              Digits {sub.ocr_digits ?? "?"} ≠ Words {sub.ocr_words_value ?? "?"}
                            </div>
                          )}
                          {(sub.verdict === "mismatch" ||
                            sub.verdict === "out_of_range" ||
                            sub.verdict === "missing_in_ocr") && (
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono font-semibold text-[#6E2E1C] tabular-nums">
                              <span>Form {sub.form_marks ?? "—"}</span>
                              <ArrowRight className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>OCR {sub.ocr_marks ?? "?"}</span>
                            </div>
                          )}
                          {sub.note && (
                            <p className="mt-1 text-[11px] text-[#5C564E]">{sub.note}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {parsedDoc.fields.length === 0 && parsedDoc.subjects.length === 0 && (
                  <p className="text-xs text-[#5C564E]">
                    No structured fields or subject marks were extracted from this document.
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
