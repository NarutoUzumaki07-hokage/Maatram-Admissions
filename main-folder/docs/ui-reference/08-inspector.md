# Import inspector and General Details

[Reference index](README.md) · [Shared layout](01-shell.md) · [Card catalogue](18-cards.md)

## Entry and outer frame

Open a [preview row](06-preview.md). Backdrop fixed z=50, 50% black, 8px padding or 16px from 768px. Center a warm-white 1152px maximum-width panel, height 88vh, 2px black outline and 6px hard shadow. Make it a clipped column. Keep the yellow, wrapping title bar above the changing body.

**Left to right** — #row · name (fallback Unnamed Applicant), optional classification chip, three segmented buttons, green Approve & Next →, red Flag & Next →, previous, next and close. Active tab black/yellow. Last-row labels Save & Approve and Flag Review. Escape dismisses the certificate layer first, otherwise the whole inspector. Clicking the backdrop also closes. Interior clicks stop bubbling.

The three states are General Details (initial), [OCR & Quality](09-quality.md) with item count, and [Verification & Match](10-match.md). Load preprocessing and OCR items together on mount. Selecting an OCR or verification page loads its encoded raw JSON path. Page selection is shared between those two tabs. The inspector stays mounted on adjacent-row changes, so tab and document selections can carry over.

## General Details

Start with the row's validation notes when present. Inside the scrollable body lay out white section cards with 12px gaps. Use one, two and three columns at base, 768 and 1024px. Each header pairs the numbered title with a compact completeness fraction, using [the S1–S7 rules](18-cards.md).

| Card | Visible fields in order |
|---|---|
| 1 Personal Information | Name, birth date with gender, mobile, email, masked Aadhaar, community |
| 2 Parent & Income | Father, mother, annual income, siblings |
| 3 Address Information | District, pincode, state, address |
| 4 10th Academics | Board, register number, marks over maximum, percentage |
| 5 12th Academics | Board and registration, marks over maximum and percentage, paired subject names and marks below a rule |
| 6 Interested Stream | Large bold stream |
| 7 Document Uploads | Full-width yellow header with Run / Refresh Preprocessor and attached count, optional missing list, five file cards |

Section 7 uses a grid of one, two or five columns at base, 640 and 1024px. Follow the shared category order. Missing is static, red and labelled “Not uploaded in form”. Attached is pale green with a check, attachment badge, optional readability, filename, source link and instruction. The link opens separately. Click, Enter or Space on the card opens [Preprocessor Quality Check](11-certificate.md) at page one.

## Decision semantics

When an OCR item exists, the green and red actions post `{action:"decide", key, decision}` to `/api/ocr` with `approved` or `flagged`. Replace items on success. The code advances if possible even after an HTTP error. With no active item it advances or closes without saving. With an active item at the last row it stays open. These buttons concern OCR triage. They do not represent final admissions approval.

## Visual reference

### Import inspector and General Details

![Import inspector and General Details](screens/general.png)

### General Details scrolled to Section 7

![General Details scrolled to Section 7](screens/general-docs.png)

## Source details

[components/ApplicantInspectorModal.tsx · lines 1–445](../../src/components/ApplicantInspectorModal.tsx#L1-L445)

<details>
<summary>Show original markup and behavior</summary>

```tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import type { MappedApplicant, RecordClassification } from "@/lib/importer/types";
import { getApplicantSectionStatus } from "@/lib/importer/validator";
import type { PreprocessorItem } from "@/lib/preprocessor/preprocessorService";
import type { OcrPageItem } from "@/lib/ocr/ocrService";
import { evaluateOcrConditions } from "@/lib/ocr/conditionEngine";
import { parseAndValidateDocument, type ComparisonVerdict } from "@/lib/parser/parserValidator";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";

export const EXPECTED_DOCS = [
  { key: "10th_marksheet", label: "10th Marksheet" },
  { key: "12th_marksheet", label: "12th Marksheet" },
  { key: "income_certificate", label: "Family Income Certificate" },
  { key: "aadhaar_card", label: "Aadhaar Card" },
  { key: "community_certificate", label: "Community Certificate" },
] as const;

export interface InspectorRecord {
  rowLabel: string;
  classification?: RecordClassification;
  reasons: string[];
  mapped: MappedApplicant;
}

function sectionBadge(status: "complete" | "partial" | "missing"): string {
  if (status === "complete") return "bg-[#16A34A] text-white";
  if (status === "partial") return "bg-[#FFE600] text-black";
  return "bg-[#DC2626] text-white";
}

function sectionLabel(status: "complete" | "partial" | "missing", filled: number, total: number): string {
  if (status === "complete") return `ALL FILLED (${filled}/${total})`;
  if (status === "partial") return `PARTIAL (${filled}/${total})`;
  return `MISSING (0/${total})`;
}

function classificationBadge(c: RecordClassification): string {
  if (c === "Valid") return "bg-[#DDF5E6] text-[#14532D]";
  if (c === "Invalid") return "bg-[#FFE9E5] text-[#991B1B]";
  if (c === "Needs Review") return "bg-[#FFFBEB] text-[#92400E]";
  return "bg-[#F3F1EA] text-black";
}

const CATEGORY_MATCH_TOKENS: Record<string, string[]> = {
  "10th_marksheet": ["10th", "sslc"],
  "12th_marksheet": ["12th", "hsc"],
  aadhaar_card: ["aadhar", "aadhaar"],
  community_certificate: ["community"],
  income_certificate: ["income"],
};

function matchPreprocessedItem(
  prepItems: PreprocessorItem[],
  doc: { category: string; original_filename: string | null; drive_reference: string | null }
): PreprocessorItem | null {
  if (prepItems.length === 0) return null;
  const orig = (doc.original_filename ?? "").toLowerCase();
  if (orig) {
    const exact = prepItems.find((p) => p.original_filename.toLowerCase() === orig);
    if (exact) return exact;
  }
  const tokens = CATEGORY_MATCH_TOKENS[doc.category] ?? [];
  return (
    prepItems.find((p) => {
      const name = p.original_filename.toLowerCase();
      return tokens.some((t) => name.includes(t));
    }) ?? null
  );
}

interface RawOcrJson {
  applicant_id: string | null;
  source_file_reference: string;
  page_number: number;
  engine: string;
  image_width: number;
  image_height: number;
  average_confidence: number;
  detection_count: number;
  low_confidence_count: number;
  full_text: string;
  detections: Array<{
    text: string;
    confidence: number;
    bbox: [number, number, number, number];
    low_confidence: boolean;
  }>;
}

function diagnoseLowConfidence(detections: RawOcrJson["detections"]): Array<{ title: string; detail: string; count: number }> {
  const low = detections.filter((d) => d.low_confidence);
  if (low.length === 0) return [];

  const nonAscii = low.filter((d) => /[^\x20-\x7E]/.test(d.text)).length;
  const tinyFragments = low.filter((d) => d.text.trim().length <= 3).length;
  const symbolHeavy = low.filter((d) => {
    const clean = d.text.replace(/[a-zA-Z0-9\s]/g, "");
    return clean.length > d.text.trim().length * 0.4;
  }).length;
  const other = Math.max(0, low.length - Math.max(nonAscii, tinyFragments, symbolHeavy));

  const reasons: Array<{ title: string; detail: string; count: number }> = [];
  if (nonAscii > 0) {
    reasons.push({
      title: "Regional Script / Non-English Characters",
      detail: "Bilingual headers (e.g., Tamil labels) lower English OCR confidence, while English/numeric fields remain accurate.",
      count: nonAscii,
    });
  }
  if (tinyFragments > 0) {
    reasons.push({
      title: "Tiny Fragments, Seals, or Border Marks",
      detail: "Small 1–3 character marks from stamps, watermarks, or decorative borders were picked up as low-confidence boxes.",
      count: tinyFragments,
    });
  }
  if (symbolHeavy > 0) {
    reasons.push({
      title: "Punctuation / Line Artifacts",
      detail: "Table borders or punctuation clusters reduced score on those regions.",
      count: symbolHeavy,
    });
  }
  if (other > 0 || reasons.length === 0) {
    reasons.push({
      title: "Faint Print or Tight Spacing",
      detail: "Some text regions have light ink, creases, or tightly packed columns; check the red boxes on the image.",
      count: other || low.length,
    });
  }
  return reasons;
}

function verdictBadge(v: ComparisonVerdict): string {
  if (v === "match") return "bg-[#16A34A] text-white";
  if (v === "ocr_conflict" || v === "missing_in_form") return "bg-[#FFE600] text-black";
  return "bg-[#DC2626] text-white";
}

function verdictLabel(v: ComparisonVerdict): string {
  if (v === "match") return "MATCH";
  if (v === "mismatch") return "MISMATCH";
  if (v === "ocr_conflict") return "OCR CONFLICT";
  if (v === "missing_in_form") return "NOT IN FORM";
  if (v === "missing_in_ocr") return "MISSING IN DOC";
  return "OUT OF RANGE";
}

function getGenericDocPillLabel(item: OcrPageItem, idx: number): string {
  const base =
    item.layout_label && item.layout_label !== "Unclassified Layout"
      ? item.layout_label.replace(/\s*\([^)]*\)\s*/g, "")
      : `Document #${idx + 1}`;
  return item.page_number > 1 ? `${base} (p${item.page_number})` : base;
}

export default function ApplicantInspectorModal({
  record,
  canPrev,
  canNext,
  onPrev,
  onNext,
  onClose,
}: {
  record: InspectorRecord;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const [prepItems, setPrepItems] = useState<PreprocessorItem[]>([]);
  const [ocrItems, setOcrItems] = useState<OcrPageItem[]>([]);
  const [runningPrep, setRunningPrep] = useState(false);
  const [runningOcr, setRunningOcr] = useState(false);
  const [prepError, setPrepError] = useState<string | null>(null);
  const [mainTab, setMainTab] = useState<"general" | "ocr" | "parsed">("general");
  const [selectedOcrDocIdx, setSelectedOcrDocIdx] = useState(0);
  const [boxFilter, setBoxFilter] = useState<"key" | "problem" | "all">("key");
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [savingDecision, setSavingDecision] = useState(false);
  const [runningParser, setRunningParser] = useState(false);
  const [showAllParsed, setShowAllParsed] = useState(false);
  const [focusedVerifiedKey, setFocusedVerifiedKey] = useState<string | null>(null);
  const [activeDocPopup, setActiveDocPopup] = useState<{
    label: string;
    driveRef: string | null;
    matched: PreprocessorItem | null;
  } | null>(null);
  const [activePageIdx, setActivePageIdx] = useState(0);
  const [rawOcr, setRawOcr] = useState<RawOcrJson | null>(null);

  const loadPreprocessor = useCallback(async () => {
    try {
      const [prepRes, ocrRes] = await Promise.all([fetch("/api/preprocessor"), fetch("/api/ocr")]);
      if (prepRes.ok) {
        const data = await prepRes.json();
        setPrepItems(data.items ?? []);
      }
      if (ocrRes.ok) {
        const ocrData = await ocrRes.json();
        setOcrItems(ocrData.items ?? []);
      }
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    loadPreprocessor();
  }, [loadPreprocessor]);

  const activeOcrItem = ocrItems[selectedOcrDocIdx] ?? ocrItems[0] ?? null;

  useEffect(() => {
    if ((mainTab !== "ocr" && mainTab !== "parsed") || !activeOcrItem?.relative_raw_json_path) {
      setRawOcr(null);
      return;
    }
    fetch(`/api/ocr/raw?file=${encodeURIComponent(activeOcrItem.relative_raw_json_path)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setRawOcr(d))
      .catch(() => setRawOcr(null));
  }, [mainTab, activeOcrItem]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (activeDocPopup) setActiveDocPopup(null);
      else onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeDocPopup, onClose]);

  async function triggerPreprocessor(action: "resume" | "process") {
    setRunningPrep(true);
    setPrepError(null);
    try {
      // Ensure Block 2 tracking checkpoint exists first, then run Block 3 preprocessor
      await fetch("/api/fetcher/tracking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resume" }),
      });
      const res = await fetch("/api/preprocessor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPrepError(data.error ?? "Preprocessing failed.");
        return;
      }
      const items: PreprocessorItem[] = data.items ?? [];
      setPrepItems(items);
      if (activeDocPopup) {
        setActiveDocPopup((prev) =>
          prev
            ? {
                ...prev,
                matched:
                  items.find((p) => p.doc_id === prev.matched?.doc_id) ??
                  items[0] ??
                  null,
              }
            : null
        );
      }
    } catch (err) {
      setPrepError(err instanceof Error ? err.message : "Network error running preprocessor.");
    } finally {
      setRunningPrep(false);
    }
  }

  async function triggerOcr(action: "resume" | "process") {
    setRunningOcr(true);
    setPrepError(null);
    try {
      const res = await fetch("/api/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPrepError(data.error ?? "OCR failed.");
        return;
      }
      setOcrItems(data.items ?? []);
    } catch (err) {
      setPrepError(err instanceof Error ? err.message : "Network error running OCR.");
    } finally {
      setRunningOcr(false);
    }
  }

  const sections = getApplicantSectionStatus(record.mapped);
  const missingDocs = EXPECTED_DOCS.filter(
    (exp) => !record.mapped.documents.some((d) => d.category === exp.key)
  );

  async function saveTriageDecision(decision: "approved" | "flagged") {
    if (!activeOcrItem) {
      if (canNext) onNext();
      else onClose();
      return;
    }
    setSavingDecision(true);
    try {
      const res = await fetch("/api/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "decide", key: activeOcrItem.key, decision }),
      });
      if (res.ok) {
        const data = await res.json();
        setOcrItems(data.items ?? []);
      }
      if (canNext) onNext();
    } finally {
      setSavingDecision(false);
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-2 md:p-4"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="7-Section Applicant Inspector"
          onClick={(e) => e.stopPropagation()}
          className="bg-[#FAF9F6] border-2 border-black rounded-[2px] shadow-[6px_6px_0_#000] w-full max-w-6xl h-[88vh] flex flex-col overflow-hidden"
        >
          {/* Header with Main Tab Switcher & Priority Save Actions */}
          <div className="bg-[#FFE600] border-b-2 border-black px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 font-mono shrink-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-sm">
                {record.rowLabel} · {record.mapped.personal.full_name || "Unnamed Applicant"}
              </span>
              {record.classification && (
                <span
                  className={`px-2 py-0.5 border border-black rounded-[2px] text-[10px] font-bold ${classificationBadge(
                    record.classification
                  )}`}
                >
                  {record.classification}
                </span>
              )}
              <div className="flex border-2 border-black rounded-[2px] overflow-hidden bg-white ml-1">
                <button
                  type="button"
                  onClick={() => setMainTab("general")}
                  className={`px-3 py-1 text-[11px] font-bold cursor-pointer ${
                    mainTab === "general" ? "bg-black text-[#FFE600]" : "bg-white text-black hover:bg-[#FAF9F6]"
                  }`}
                >
                  1. General Details
                </button>
                <button
                  type="button"
                  onClick={() => setMainTab("ocr")}
                  className={`px-3 py-1 text-[11px] font-bold cursor-pointer border-l-2 border-black ${
                    mainTab === "ocr" ? "bg-black text-[#FFE600]" : "bg-white text-black hover:bg-[#FAF9F6]"
                  }`}
                >
                  2. OCR &amp; Quality ({ocrItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMainTab("parsed")}
                  className={`px-3 py-1 text-[11px] font-bold cursor-pointer border-l-2 border-black ${
                    mainTab === "parsed" ? "bg-black text-[#FFE600]" : "bg-white text-black hover:bg-[#FAF9F6]"
                  }`}
                >
                  3. Verification &amp; Match
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={savingDecision}
                onClick={() => saveTriageDecision("approved")}
                className="px-2.5 py-1 bg-[#16A34A] text-white border border-black rounded-[2px] text-[10px] font-bold cursor-pointer hover:opacity-90 disabled:opacity-50"
              >
                {canNext ? "Approve & Next →" : "Save & Approve"}
              </button>
              <button
                type="button"
                disabled={savingDecision}
                onClick={() => saveTriageDecision("flagged")}
                className="px-2.5 py-1 bg-[#DC2626] text-white border border-black rounded-[2px] text-[10px] font-bold cursor-pointer hover:opacity-90 disabled:opacity-50"
              >
                {canNext ? "Flag & Next →" : "Flag Review"}
              </button>
              <button
                type="button"
                disabled={!canPrev}
                onClick={onPrev}
                className="p-1.5 bg-white border border-black rounded-[2px] cursor-pointer disabled:opacity-40"
                title="Previous applicant"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={!canNext}
                onClick={onNext}
                className="p-1.5 bg-white border border-black rounded-[2px] cursor-pointer disabled:opacity-40"
                title="Next applicant"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 bg-black text-[#FFE600] border border-black rounded-[2px] cursor-pointer"
                title="Close (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body: General Details (7-Section Grid) OR Viewport-Fit OCR Triage OR Parsed & Compared */}
          <div className="p-3 md:p-4 flex-1 overflow-y-auto space-y-3 font-mono text-xs">
```

</details>

[components/ApplicantInspectorModal.tsx · lines 917–1176](../../src/components/ApplicantInspectorModal.tsx#L917-L1176)

<details>
<summary>Show original markup and behavior</summary>

```tsx
            ) : (
              <>
                {record.reasons.length > 0 && (
              <div className="bg-[#FFE9E5] border-2 border-[#DC2626] p-2.5 text-[#991B1B]">
                <b>Validation Notes:</b> {record.reasons.join(" · ")}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* Section 1 */}
              <div className="bg-white border-2 border-black shadow-[3px_3px_0_#000] overflow-hidden">
                <div className={`px-3 py-2 border-b-2 border-black flex items-center justify-between ${sectionBadge(sections[0].status)}`}>
                  <span className="font-bold">1. Personal Information</span>
                  <span className="text-[10px] font-bold">{sectionLabel(sections[0].status, sections[0].filledCount, sections[0].totalCount)}</span>
                </div>
                <div className="p-3 space-y-1.5">
                  <div>Name: <b>{record.mapped.personal.full_name || "—"}</b></div>
                  <div>DOB / Gender: <b>{record.mapped.personal.dob || "—"} · {record.mapped.personal.gender || "—"}</b></div>
                  <div>Mobile: <b>{record.mapped.personal.mobile || "—"}</b></div>
                  <div className="truncate">Email: <b>{record.mapped.personal.email || "—"}</b></div>
                  <div>Aadhaar: <b>{record.mapped.personal.aadhaar_masked || "—"}</b></div>
                  <div>Community: <b>{record.mapped.personal.community || "—"}</b></div>
                </div>
              </div>

              {/* Section 2 */}
              <div className="bg-white border-2 border-black shadow-[3px_3px_0_#000] overflow-hidden">
                <div className={`px-3 py-2 border-b-2 border-black flex items-center justify-between ${sectionBadge(sections[1].status)}`}>
                  <span className="font-bold">2. Parent &amp; Income</span>
                  <span className="text-[10px] font-bold">{sectionLabel(sections[1].status, sections[1].filledCount, sections[1].totalCount)}</span>
                </div>
                <div className="p-3 space-y-1.5">
                  <div>Father: <b>{record.mapped.parents.father_name || "—"}</b></div>
                  <div>Mother: <b>{record.mapped.parents.mother_name || "—"}</b></div>
                  <div>
                    Annual Income:{" "}
                    <b>
                      {record.mapped.parents.annual_family_income !== null
                        ? `Rs. ${record.mapped.parents.annual_family_income.toLocaleString()}`
                        : "—"}
                    </b>
                  </div>
                  <div>Siblings: <b>{record.mapped.parents.num_siblings ?? (record.mapped.parents.sibling_info || "—")}</b></div>
                </div>
              </div>

              {/* Section 3 */}
              <div className="bg-white border-2 border-black shadow-[3px_3px_0_#000] overflow-hidden">
                <div className={`px-3 py-2 border-b-2 border-black flex items-center justify-between ${sectionBadge(sections[2].status)}`}>
                  <span className="font-bold">3. Address Information</span>
                  <span className="text-[10px] font-bold">{sectionLabel(sections[2].status, sections[2].filledCount, sections[2].totalCount)}</span>
                </div>
                <div className="p-3 space-y-1.5">
                  <div>District: <b>{record.mapped.address.district || "—"}</b></div>
                  <div>Pincode: <b>{record.mapped.address.pincode || "—"}</b></div>
                  <div>State: <b>{record.mapped.address.state || "—"}</b></div>
                  <div className="line-clamp-2">
                    Address: <b>{record.mapped.address.permanent_address || record.mapped.address.communication_address || record.mapped.address.door_street || "—"}</b>
                  </div>
                </div>
              </div>

              {/* Section 4 */}
              <div className="bg-white border-2 border-black shadow-[3px_3px_0_#000] overflow-hidden">
                <div className={`px-3 py-2 border-b-2 border-black flex items-center justify-between ${sectionBadge(sections[3].status)}`}>
                  <span className="font-bold">4. 10th Academics</span>
                  <span className="text-[10px] font-bold">{sectionLabel(sections[3].status, sections[3].filledCount, sections[3].totalCount)}</span>
                </div>
                <div className="p-3 space-y-1.5">
                  <div>Board: <b>{record.mapped.academic_10th.board || "—"}</b></div>
                  <div>Register No: <b>{record.mapped.academic_10th.register_number || "—"}</b></div>
                  <div>Marks: <b>{record.mapped.academic_10th.total_marks ?? "—"} / {record.mapped.academic_10th.max_marks ?? "—"}</b></div>
                  <div>Percentage: <b>{record.mapped.academic_10th.percentage !== null ? `${record.mapped.academic_10th.percentage}%` : "—"}</b></div>
                </div>
              </div>

              {/* Section 5 */}
              <div className="bg-white border-2 border-black shadow-[3px_3px_0_#000] overflow-hidden">
                <div className={`px-3 py-2 border-b-2 border-black flex items-center justify-between ${sectionBadge(sections[4].status)}`}>
                  <span className="font-bold">5. 12th Academics</span>
                  <span className="text-[10px] font-bold">{sectionLabel(sections[4].status, sections[4].filledCount, sections[4].totalCount)}</span>
                </div>
                <div className="p-3 space-y-1.5">
                  <div>Board / Reg: <b>{record.mapped.academic_12th.board || "—"} · {record.mapped.academic_12th.register_number || "—"}</b></div>
                  <div>
                    Marks:{" "}
                    <b>
                      {record.mapped.academic_12th.total_marks ?? "—"} / {record.mapped.academic_12th.max_marks ?? "—"} (
                      {record.mapped.academic_12th.percentage !== null ? `${record.mapped.academic_12th.percentage}%` : "—"})
                    </b>
                  </div>
                  <div className="grid grid-cols-2 gap-x-2 text-[11px] pt-1 border-t border-black/15">
                    {record.mapped.academic_12th.subjects.length > 0 ? (
                      record.mapped.academic_12th.subjects.map((s) => (
                        <div key={s.name} className="flex justify-between">
                          <span className="truncate">{s.name}</span>
                          <b>{s.marks}</b>
                        </div>
                      ))
                    ) : (
                      <span className="text-black/50">No subjects mapped</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Section 6 */}
              <div className="bg-white border-2 border-black shadow-[3px_3px_0_#000] overflow-hidden">
                <div className={`px-3 py-2 border-b-2 border-black flex items-center justify-between ${sectionBadge(sections[5].status)}`}>
                  <span className="font-bold">6. Interested Stream</span>
                  <span className="text-[10px] font-bold">{sectionLabel(sections[5].status, sections[5].filledCount, sections[5].totalCount)}</span>
                </div>
                <div className="p-3 text-base font-bold">
                  {record.mapped.interested_stream || "Not Selected"}
                </div>
              </div>
            </div>

            {/* Section 7: Clickable Certificate Cards + File Links + Preprocessor Trigger */}
            <div className="bg-white border-2 border-black shadow-[3px_3px_0_#000] overflow-hidden">
              <div className={`px-3 py-2 border-b-2 border-black flex flex-wrap items-center justify-between gap-2 ${sectionBadge(sections[6].status)}`}>
                <span className="font-bold">7. Document Uploads (Click card to view Preprocessor Result)</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={runningPrep}
                    onClick={() => triggerPreprocessor("resume")}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-black text-[#FFE600] border border-black rounded-[2px] text-[10px] font-bold hover:bg-white hover:text-black cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3" />
                    {runningPrep ? "Running Preprocessor..." : "Run / Refresh Preprocessor"}
                  </button>
                  <span className="text-[10px] font-bold">{record.mapped.documents.length}/5 ATTACHED</span>
                </div>
              </div>

              <div className="p-3 space-y-2.5">
                {prepError && (
                  <div className="bg-[#FEE2E2] border-2 border-[#DC2626] p-2 text-[#991B1B] font-bold">
                    {prepError}
                  </div>
                )}

                {missingDocs.length > 0 && (
                  <div className="bg-[#FEE2E2] border-2 border-[#DC2626] p-2.5 text-[#991B1B] flex items-center gap-2 font-bold">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-[#DC2626]" />
                    <span>
                      Missing Document{missingDocs.length > 1 ? "s" : ""}:{" "}
                      {missingDocs.map((m) => m.label).join(", ")}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                  {EXPECTED_DOCS.map((exp) => {
                    const doc = record.mapped.documents.find((d) => d.category === exp.key);
                    const matchedPrep = doc ? matchPreprocessedItem(prepItems, doc) : null;
                    const isHttpLink = Boolean(doc?.drive_reference && /^https?:\/\//i.test(doc.drive_reference));

                    if (!doc) {
                      return (
                        <div
                          key={exp.key}
                          className="p-2.5 border-2 border-[#DC2626] bg-[#FEF2F2] rounded-[2px] shadow-[2px_2px_0_#DC2626] flex flex-col justify-between gap-1.5"
                        >
                          <div className="flex items-start justify-between gap-1">
                            <span className="font-bold text-[11px]">{exp.label}</span>
                            <XCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
                          </div>
                          <div className="space-y-1">
                            <span className="inline-block px-1.5 py-0.5 bg-[#DC2626] text-white border border-black text-[9px] font-bold">
                              MISSING
                            </span>
                            <div className="text-[10px] text-[#991B1B] font-bold">Not uploaded in form</div>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={exp.key}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setActivePageIdx(0);
                          setActiveDocPopup({
                            label: exp.label,
                            driveRef: doc.drive_reference,
                            matched: matchedPrep,
                          });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setActivePageIdx(0);
                            setActiveDocPopup({
                              label: exp.label,
                              driveRef: doc.drive_reference,
                              matched: matchedPrep,
                            });
                          }
                        }}
                        className="p-2.5 border-2 border-black bg-[#F0FDF4] hover:bg-[#DCFCE7] rounded-[2px] shadow-[2px_2px_0_#000] hover:-translate-y-0.5 transition-all duration-150 cursor-pointer flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="font-bold text-[11px]">{exp.label}</span>
                          <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                        </div>

                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="px-1.5 py-0.5 bg-[#16A34A] text-white border border-black text-[9px] font-bold">
                              ATTACHED
                            </span>
                            {matchedPrep && (
                              <span
                                className={`px-1.5 py-0.5 border border-black text-[9px] font-bold ${
                                  matchedPrep.readability_verdict === "READABLE"
                                    ? "bg-[#FFE600] text-black"
                                    : "bg-[#DC2626] text-white"
                                }`}
                              >
                                {matchedPrep.readability_verdict}
                              </span>
                            )}
                          </div>

                          <div className="text-[10px] truncate text-black/80" title={doc.drive_reference ?? ""}>
                            {doc.original_filename ?? doc.drive_reference}
                          </div>

                          {isHttpLink && (
                            <a
                              href={doc.drive_reference!}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-[#1E40AF] underline hover:text-black"
                            >
                              Open File Link <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          )}

                          <div className="text-[9px] font-bold text-black/65 pt-0.5">
                            Click card → Preprocessor Result
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
              </>
            )}
          </div>
        </div>
      </div>

```

</details>
