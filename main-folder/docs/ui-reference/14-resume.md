# Student résumé popup and document viewer

[Reference index](README.md) · [Shared layout](01-shell.md) · [Card catalogue](18-cards.md)

## Entry and geometry

From [Applicants](12-applicants.md), use a fixed z=50 black backdrop at 55% opacity, 8px outer inset and 12px from 768px. Center a 96vw maximum-width, 92vh high flex column. Warm-white background, clipped overflow, 2px edge and radius, 6px black shadow. The outer dialog uses 12px mono.

```none
Black toolbar   Name · stream · district    Trust    Approve    Flag    ‹ › ×
Left half                                  Right half
Identity, score, contacts                  Five compact document buttons
Verification tiles                         ┌──────────────────┬──────────┐
Needs Attention                            │ Contained image  │ Prep     │
Entered vs Read                            │ of first page    │ Fields   │
Personal & Family Record                   │                  │ Subjects │
                                           └──────────────────┴──────────┘
```

Use equal columns from **900px** with a solid 2px divider. Below that stack vertically. The [left panel](15-resume-cards.md) controls the same selected category as the right buttons. Right side starts with five wrapping selectors above the document. Below the selectors use an 8/12 image column and 4/12 scrolling findings column from 768px. This is the actual grid even though the source comment says 70/30. Smaller screens stack those regions. The 1366×768 capture shows the comparison table squeezed by adjacent sections. The 1600×1200 capture shows its rows.

## Interaction and evidence

- Open with 12th marksheet selected. Header shows name, stream, district, optional colored trust chip, green Approve, red Flag, previous, next and X. Append “& Next →” when there is another filtered row. Disable boundary arrows. Escape, backdrop or X closes. The selected category persists when moving through adjacent rows in the same mounted popup.
- Shortened selectors follow 10th, 12th, Income, Aadhaar Card, Community. Active is yellow with a 2px shadow. Absent files say Not uploaded. Mismatches or conflicts show an exclamation. Remaining items show a check, including cases without parsed results.
- A missing form attachment shows FileText, Document Not Uploaded and explanatory copy. An attached file with no prepared page shows a preparation placeholder. Otherwise request the first page from `/api/preprocessor/image?file=…` and center it with contain sizing in the available box. This popup has no page navigator.
- The right rail begins with Preprocessor. Use No file, Pending or a readability tag plus rounded blur variance and page count. Below Document OCR Result render field cards then subject cards. Matches use white/green checks. Missing form values use slate. Conflicting digits and words use amber. Differences use blush and compare the entered and OCR values.
- The separate [ApplicantOcrResultColumn.tsx](../../src/components/ApplicantOcrResultColumn.tsx) is empty. This rail is inline. `InlineOcrBadge` is declared but not mounted.

## Important limits of the original

The parent passes global evidence arrays. Preprocessing selects the first layout match or filename token match. Parsing selects the first matching layout. These are unsafe identity joins for real multi-applicant review. Require verified applicant and document linkage in any live implementation.

The green control posts `accept_entered` and the red **Flag** control posts `reject` to `/api/review` with a fixed reviewer and reason. The code advances or closes after the fetch resolves without checking HTTP success. The source does not provide a final-approval guarantee or a failure popup here. Preserve this distinction when reading the screenshots.

## Visual reference

### Laptop viewport, 1366 × 768

![Laptop viewport, 1366 × 768](screens/resume.png)

### Tall viewport showing the comparison rows, 1600 × 1200

![Tall viewport showing the comparison rows, 1600 × 1200](screens/resume-bottom.png)

### Missing community certificate

![Missing community certificate](screens/resume-missing.png)

## Source details

[components/ApplicantResumeModal.tsx · lines 1–475](../../src/components/ApplicantResumeModal.tsx#L1-L475)

<details>
<summary>Show original markup and behavior</summary>

```tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import type { MappedApplicant } from "@/lib/importer/types";
import type { PreprocessorItem } from "@/lib/preprocessor/preprocessorService";
import type {
  ComparisonVerdict,
  ParsedDocumentResult,
  ParsedFieldComparison,
} from "@/lib/parser/parserValidator";
import type { ApplicantScoreReport } from "@/lib/scorer/scorerService";
import { EXPECTED_DOCS } from "@/components/ApplicantInspectorModal";
import ApplicantResumeLeftPanel from "@/components/ApplicantResumeLeftPanel";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  X,
} from "lucide-react";

const CATEGORY_TOKENS: Record<string, string[]> = {
  "10th_marksheet": ["10th", "sslc"],
  "12th_marksheet": ["12th", "hsc"],
  aadhaar_card: ["aadhar", "aadhaar"],
  community_certificate: ["community"],
  income_certificate: ["income"],
};

function matchByCategory<T extends { layout_type?: string; original_filename?: string }>(
  list: T[],
  category: string
): T | null {
  const byLayout = list.find((item) => item.layout_type === category);
  if (byLayout) return byLayout;
  const tokens = CATEGORY_TOKENS[category] ?? [];
  return (
    list.find((item) => {
      const name = (item.original_filename ?? "").toLowerCase();
      return tokens.some((t) => name.includes(t));
    }) ?? null
  );
}

/**
 * Renders a concise, non-tabular OCR verification badge for key applicant details.
 */
function InlineOcrBadge({
  hasDoc,
  verdict,
  ocrValue,
  confidence,
}: {
  hasDoc: boolean;
  verdict?: ComparisonVerdict | string;
  ocrValue?: string | number | null;
  confidence?: number | null;
}) {
  if (!hasDoc) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 bg-[#FEE2E2] text-[#991B1B] border border-black text-[10px] font-bold">
        Doc not uploaded
      </span>
    );
  }
  if (!verdict) {
    return <span className="text-[10px] text-black/45">OCR pending</span>;
  }
  if (verdict === "match") {
    const conf = confidence != null ? `${Math.round(confidence)}%` : "100%";
    return (
      <span
        title={`OCR confirmed ${conf}`}
        className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#DDF5E6] text-[#14532D] border border-black text-[10px] font-bold cursor-help"
      >
        <Check className="w-3 h-3 shrink-0" />
        Verified
      </span>
    );
  }
  if (verdict === "missing_in_form") {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 bg-[#F1F5F9] text-black/80 border border-black text-[10px] font-bold">
        Not in form · OCR: {ocrValue ?? "—"}
      </span>
    );
  }
  if (verdict === "ocr_conflict") {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#FFE600] text-black border border-black text-[10px] font-bold">
        <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
        OCR Conflict ({ocrValue ?? "?"})
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#DC2626] text-white border border-black text-[10px] font-bold">
      <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
      OCR: {ocrValue ?? "Missing"}
    </span>
  );
}

export default function ApplicantResumeModal({
  applicantId,
  mapped,
  scoreReport,
  prepItems,
  parsedDocs,
  canPrev,
  canNext,
  onPrev,
  onNext,
  onClose,
}: {
  applicantId: string;
  mapped: MappedApplicant;
  scoreReport: ApplicantScoreReport | null;
  prepItems: PreprocessorItem[];
  parsedDocs: ParsedDocumentResult[];
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const [selectedCategory, setSelectedCategory] = useState<string>("12th_marksheet");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const byCat = useMemo(() => {
    const map: Record<string, ParsedDocumentResult | null> = {};
    for (const exp of EXPECTED_DOCS) {
      map[exp.key] = parsedDocs.find((d) => d.layout_type === exp.key) ?? null;
    }
    return map;
  }, [parsedDocs]);

  const hasDoc = (cat: string) => mapped.documents.some((d) => d.category === cat);
  const findField = (cat: string, name: string): ParsedFieldComparison | null =>
    byCat[cat]?.fields.find((f) => f.field === name) ?? null;

  const total12 = findField("12th_marksheet", "12th Total Marks");
  const year12 = findField("12th_marksheet", "12th Year of Passing");
  const reg12 = findField("12th_marksheet", "12th Register No");

  const total10 = findField("10th_marksheet", "10th Total Marks");
  const year10 = findField("10th_marksheet", "10th Year of Passing");
  const reg10 = findField("10th_marksheet", "10th Register No");

  const aadhaarField = findField("aadhaar_card", "Aadhaar Last 4 Digits");
  const communityField = findField("community_certificate", "Community Category");
  const incomeField = findField("income_certificate", "Annual Family Income");

  const activeDocMeta = mapped.documents.find((d) => d.category === selectedCategory);
  const activePrep = matchByCategory(prepItems, selectedCategory);
  const activePrepPage = activePrep?.pages[0] ?? null;
  const activeParsed = byCat[selectedCategory] ?? null;

  async function quickDecide(decision: "accept_entered" | "reject") {
    setSaving(true);
    try {
      await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicant_id: applicantId,
          decision,
          reason:
            decision === "accept_entered"
              ? "Verified from Applicant inspector"
              : "Flagged/Rejected from Applicant inspector",
          reviewer_id: "Admin Reviewer",
        }),
      });
      if (canNext) onNext();
      else onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-2 md:p-3"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Applicant Verification Inspector"
        onClick={(e) => e.stopPropagation()}
        className="bg-[#FAF9F6] border-2 border-black rounded-[2px] shadow-[6px_6px_0_#000] w-full max-w-[96vw] h-[92vh] flex flex-col overflow-hidden font-mono text-xs"
      >
        {/* Top Action Bar */}
        <div className="bg-black text-white border-b-2 border-black px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="font-bold text-sm text-[#FFE600]">{mapped.personal.full_name}</span>
            <span className="text-[11px] text-white/75">
              {mapped.interested_stream ?? "—"} · {mapped.address.district || "Unspecified"}
            </span>
            {scoreReport && (
              <span
                className={`px-2 py-0.5 border border-white text-[10px] font-bold ${
                  scoreReport.verdict === "Verified"
                    ? "bg-[#16A34A] text-white"
                    : scoreReport.verdict === "Flagged"
                    ? "bg-[#DC2626] text-white"
                    : "bg-[#FFE600] text-black"
                }`}
              >
                Trust: {scoreReport.trust_score}/100 · {scoreReport.verdict}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={saving}
              onClick={() => quickDecide("accept_entered")}
              className="px-2.5 py-1 bg-[#16A34A] text-white border border-white text-[10px] font-bold cursor-pointer hover:opacity-90 disabled:opacity-50"
            >
              {canNext ? "Approve & Next →" : "Approve"}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => quickDecide("reject")}
              className="px-2.5 py-1 bg-[#DC2626] text-white border border-white text-[10px] font-bold cursor-pointer hover:opacity-90 disabled:opacity-50"
            >
              {canNext ? "Flag & Next →" : "Flag"}
            </button>
            <button
              type="button"
              disabled={!canPrev}
              onClick={onPrev}
              className="p-1 bg-white text-black border border-black cursor-pointer disabled:opacity-40"
              title="Previous applicant"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canNext}
              onClick={onNext}
              className="p-1 bg-white text-black border border-black cursor-pointer disabled:opacity-40"
              title="Next applicant"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1 bg-[#FFE600] text-black border border-black cursor-pointer"
              title="Close (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Strict 50/50 Viewport-Fitted Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 min-[900px]:grid-cols-2 divide-y-2 min-[900px]:divide-y-0 min-[900px]:divide-x-2 divide-black">
          {/* LEFT 50%: Redesigned Neo-Brutalist Verification & Identity Panel */}
          <ApplicantResumeLeftPanel
            mapped={mapped}
            scoreReport={scoreReport}
            byCat={byCat}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            hasDoc={hasDoc}
            findField={findField}
          />

          {/* RIGHT 50%: Document Tabs + Inner 70/30 Split (Document Image 70% | Document OCR Result 30%) */}
          <div className="p-3 flex flex-col gap-2.5 min-h-0 bg-white">
            {/* 5 Document Selector Pills */}
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {EXPECTED_DOCS.map((exp) => {
                const docPresent = hasDoc(exp.key);
                const parsed = byCat[exp.key];
                const hasIssue =
                  !docPresent || (parsed && parsed.mismatch_count + parsed.conflict_count > 0);
                const active = selectedCategory === exp.key;

                return (
                  <button
                    key={exp.key}
                    type="button"
                    onClick={() => setSelectedCategory(exp.key)}
                    className={`px-2.5 py-1 border-2 border-black text-[10px] font-bold cursor-pointer flex items-center gap-1 ${
                      active
                        ? "bg-[#FFE600] shadow-[2px_2px_0_#000]"
                        : !docPresent
                        ? "bg-[#FEE2E2] text-[#991B1B]"
                        : hasIssue
                        ? "bg-[#FEF2F2] text-[#991B1B]"
                        : "bg-[#DDF5E6] text-[#14532D]"
                    }`}
                  >
                    <span>
                      {exp.label
                        .replace("Family ", "")
                        .replace(" Certificate", "")
                        .replace(" Marksheet", "")}
                    </span>
                    {!docPresent ? (
                      <span>(Not uploaded)</span>
                    ) : hasIssue ? (
                      <span>(!)</span>
                    ) : (
                      <Check className="w-2.5 h-2.5" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Inner 70/30 Split: Document Image (70%) + Document OCR & Preprocessor Panel (30%) */}
            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 gap-2.5">
              {/* 70% Document Preview */}
              <div className="md:col-span-8 bg-[#FAF9F6] border-2 border-black p-2 flex items-center justify-center min-h-0 overflow-hidden">
                {!activeDocMeta ? (
                  <div className="text-center text-[#991B1B] font-bold p-4">
                    <FileText className="w-7 h-7 mx-auto mb-1.5 opacity-60" />
                    Document Not Uploaded
                    <div className="text-[10px] font-normal text-black/60 mt-1">
                      Student did not attach this file in the application form.
                    </div>
                  </div>
                ) : activePrepPage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/preprocessor/image?file=${encodeURIComponent(
                      activePrepPage.relative_image_path
                    )}`}
                    alt={selectedCategory}
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <div className="text-center text-black/60 p-4">
                    Preprocessed image not generated yet.
                  </div>
                )}
              </div>

              {/* 30% Selected Document Preprocessor + OCR Findings */}
              <div className="md:col-span-4 bg-[#FAF9F6] border-2 border-black p-2.5 overflow-y-auto space-y-2.5">
                <div className="border-b border-black/20 pb-1.5">
                  <div className="text-[9px] uppercase font-bold text-black/55">Preprocessor</div>
                  {activeDocMeta ? (
                    activePrep ? (
                      <div className="mt-1 space-y-1">
                        <span
                          className={`inline-block px-1.5 py-0.5 border border-black text-[10px] font-bold ${
                            activePrep.readability_verdict === "READABLE"
                              ? "bg-[#DDF5E6] text-[#14532D]"
                              : "bg-[#FEE2E2] text-[#991B1B]"
                          }`}
                        >
                          {activePrep.readability_verdict}
                        </span>
                        {activePrepPage && (
                          <div className="text-[10px] text-black/75">
                            Sharpness: <b>{Math.round(activePrepPage.blur_variance)}</b> ·{" "}
                            {activePrep.page_count}p
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="text-[10px] text-black/55 mt-0.5">Pending</div>
                    )
                  ) : (
                    <div className="text-[10px] text-[#991B1B] font-bold mt-0.5">No file</div>
                  )}
                </div>

                <div>
                  <div className="text-[9px] uppercase font-bold text-black/55 mb-1.5">
                    Document OCR Result
                  </div>
                  {!activeDocMeta ? (
                    <div className="text-[10px] text-black/60">Nothing to parse.</div>
                  ) : !activeParsed ? (
                    <div className="text-[10px] text-black/60">OCR not run yet.</div>
                  ) : (
                    <div className="space-y-1.5">
                      {activeParsed.fields.map((f) => (
                        <div
                          key={f.field}
                          className={`p-1.5 border border-black text-[10px] ${
                            f.verdict === "match"
                              ? "bg-white"
                              : f.verdict === "missing_in_form"
                              ? "bg-[#F1F5F9]"
                              : "bg-[#FEF2F2]"
                          }`}
                        >
                          <div className="font-bold text-black/75">{f.field}</div>
                          {f.verdict === "match" ? (
                            <div className="flex items-center justify-between mt-0.5 font-bold text-[#14532D]">
                              <span>{f.ocr_value ?? f.form_value}</span>
                              <Check className="w-3 h-3" />
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 mt-0.5 font-bold text-[#991B1B] flex-wrap">
                              <span>{f.form_value ?? "Not entered"}</span>
                              <ArrowRight className="w-2.5 h-2.5 shrink-0" />
                              <span>OCR: {f.ocr_value ?? "?"}</span>
                            </div>
                          )}
                        </div>
                      ))}

                      {activeParsed.subjects.map((sub) => (
                        <div
                          key={sub.subject}
                          className={`p-1.5 border border-black text-[10px] ${
                            sub.verdict === "match"
                              ? "bg-white"
                              : sub.verdict === "missing_in_form"
                              ? "bg-[#F1F5F9]"
                              : sub.verdict === "ocr_conflict"
                              ? "bg-[#FFFBEB]"
                              : "bg-[#FEF2F2]"
                          }`}
                        >
                          <div className="flex items-center justify-between font-bold">
                            <span>{sub.subject}</span>
                            {sub.verdict === "match" && (
                              <span className="text-[#14532D] inline-flex items-center gap-0.5">
                                {sub.ocr_marks} <Check className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                          {sub.verdict === "missing_in_form" && (
                            <div className="text-black/70 mt-0.5">
                              Not entered in form · OCR: <b>{sub.ocr_marks}</b>
                            </div>
                          )}
                          {sub.verdict === "ocr_conflict" && (
                            <div className="text-[#92400E] mt-0.5">
                              Digits {sub.ocr_digits ?? "?"} ≠ Words {sub.ocr_words_value ?? "?"}
                            </div>
                          )}
                          {(sub.verdict === "mismatch" || sub.verdict === "out_of_range") && (
                            <div className="text-[#991B1B] font-bold mt-0.5 flex items-center gap-1">
                              <span>Form {sub.form_marks ?? "—"}</span>
                              <ArrowRight className="w-2.5 h-2.5 shrink-0" />
                              <span>OCR {sub.ocr_marks ?? "?"}</span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
```

</details>
