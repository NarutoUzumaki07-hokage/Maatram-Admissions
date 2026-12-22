"use client";

import { useEffect, useState } from "react";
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
  applicantId?: string;
  rowLabel: string;
  classification?: RecordClassification;
  reasons: string[];
  mapped: MappedApplicant;
}

function sectionBadge(status: "complete" | "partial" | "missing"): string {
  if (status === "complete") return "bg-[#16A34A] text-white";
  if (status === "partial") return "bg-[#FFC20E] text-black";
  return "bg-[#DC2626] text-white";
}

function sectionLabel(status: "complete" | "partial" | "missing", filled: number, total: number): string {
  if (status === "complete") return `ALL FILLED (${filled}/${total})`;
  if (status === "partial") return `PARTIAL (${filled}/${total})`;
  return `MISSING (0/${total})`;
}

function classificationBadge(c: RecordClassification): string {
  if (c === "Valid") return "bg-[#ECF3EE] text-[#244B34]";
  if (c === "Invalid") return "bg-[#F7ECE9] text-[#7A2E1D]";
  if (c === "Needs Review") return "bg-[#FAF4DF] text-[#4A3500]";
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

function verdictBadge(v: ComparisonVerdict): string {
  if (v === "match") return "bg-[#16A34A] text-white";
  if (v === "ocr_conflict" || v === "missing_in_form") return "bg-[#FFC20E] text-black";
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
  const [allPrep, setPrepItems] = useState<PreprocessorItem[]>([]);
  const [allOcr, setOcrItems] = useState<OcrPageItem[]>([]);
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
  const [raw, setRaw] = useState<{ path: string; data: RawOcrJson } | null>(null);
  const [decisionError, setDecisionError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([fetch("/api/preprocessor", options), fetch("/api/ocr", options)])
      .then(async ([prepRes, ocrRes]) => {
        if (prepRes.ok) setPrepItems((await prepRes.json()).items ?? []);
        if (ocrRes.ok) setOcrItems((await ocrRes.json()).items ?? []);
        if (!prepRes.ok || !ocrRes.ok) setPrepError("Some document data could not be loaded.");
      })
      .catch(() => {
        if (!controller.signal.aborted) setPrepError("Document data could not be loaded.");
      });
    return () => controller.abort();
  }, []);

  const prepItems = record.applicantId ? allPrep.filter(p => p.applicant_id === record.applicantId) : allPrep;
  const ocrItems = record.applicantId ? allOcr.filter(p => p.applicant_id === record.applicantId) : allOcr;
  const activeOcrItem = ocrItems[selectedOcrDocIdx] ?? ocrItems[0] ?? null;

  const path = mainTab === "ocr" || mainTab === "parsed" ? activeOcrItem?.relative_raw_json_path : null;
  const rawOcr = raw && raw.path === path ? raw.data : null;
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    fetch("/api/ocr/raw?file=" + encodeURIComponent(path), { signal: controller.signal })
      .then(r => r.ok ? r.json() : null)
      .then(data => setRaw(data ? { path, data } : null))
      .catch(() => { if (!controller.signal.aborted) setRaw(null); });
    return () => controller.abort();
  }, [path]);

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
                  (record.applicantId ? items.find(p => p.applicant_id === record.applicantId) : items[0]) ??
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
    if (!activeOcrItem) return;
    setDecisionError(false);
    setSavingDecision(true);
    try {
      const res = await fetch("/api/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "decide", key: activeOcrItem.key, decision }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setOcrItems(data.items ?? []);
      if (canNext) onNext();
    } catch {
      setDecisionError(true);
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
          className="bg-[#FAF8F4] border border-black/10 rounded-xl w-full max-w-6xl h-[88vh] flex flex-col overflow-hidden"
        >
          {/* Header with Main Tab Switcher & Priority Save Actions */}
          <div className="bg-[#FFC20E] border-b border-black/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 font-mono shrink-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-sm">
                {record.rowLabel} · {record.mapped.personal.full_name || "Unnamed Applicant"}
              </span>
              {record.classification && (
                <span
                  className={`px-2 py-0.5 border border-black/10 rounded-xl text-[10px] font-bold ${classificationBadge(
                    record.classification
                  )}`}
                >
                  {record.classification}
                </span>
              )}
              <div className="flex border border-black/10 rounded-xl overflow-hidden bg-white ml-1">
                <button
                  type="button"
                  onClick={() => setMainTab("general")}
                  className={`px-3 py-1 text-[11px] font-bold cursor-pointer ${
                    mainTab === "general" ? "bg-black text-[#FFC20E]" : "bg-white text-black hover:bg-[#FAF8F4]"
                  }`}
                >
                  1. General Details
                </button>
                <button
                  type="button"
                  onClick={() => setMainTab("ocr")}
                  className={`px-3 py-1 text-[11px] font-bold cursor-pointer border-l border-black/10 ${
                    mainTab === "ocr" ? "bg-black text-[#FFC20E]" : "bg-white text-black hover:bg-[#FAF8F4]"
                  }`}
                >
                  2. OCR &amp; Quality ({ocrItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMainTab("parsed")}
                  className={`px-3 py-1 text-[11px] font-bold cursor-pointer border-l border-black/10 ${
                    mainTab === "parsed" ? "bg-black text-[#FFC20E]" : "bg-white text-black hover:bg-[#FAF8F4]"
                  }`}
                >
                  3. Verification &amp; Match
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {decisionError && <span role="alert" className="text-xs text-red-900">Decision could not be saved. Try again.</span>}
              <button
                type="button"
                disabled={savingDecision || !activeOcrItem}
                onClick={() => saveTriageDecision("approved")}
                className="px-2.5 py-1 bg-[#16A34A] text-white border border-black/10 rounded-xl text-[10px] font-bold cursor-pointer hover:opacity-90 disabled:opacity-50"
              >
                {canNext ? "Approve & Next →" : "Save & Approve"}
              </button>
              <button
                type="button"
                disabled={savingDecision || !activeOcrItem}
                onClick={() => saveTriageDecision("flagged")}
                className="px-2.5 py-1 bg-[#DC2626] text-white border border-black/10 rounded-xl text-[10px] font-bold cursor-pointer hover:opacity-90 disabled:opacity-50"
              >
                {canNext ? "Flag & Next →" : "Flag Review"}
              </button>
              <button
                type="button"
                disabled={!canPrev}
                onClick={onPrev}
                className="p-1.5 bg-white border border-black/10 rounded-xl cursor-pointer disabled:opacity-40"
                title="Previous applicant"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={!canNext}
                onClick={onNext}
                className="p-1.5 bg-white border border-black/10 rounded-xl cursor-pointer disabled:opacity-40"
                title="Next applicant"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 bg-black text-[#FFC20E] border border-black/10 rounded-xl cursor-pointer"
                title="Close (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body: General Details (7-Section Grid) OR Viewport-Fit OCR Triage OR Parsed & Compared */}
          <div className="p-3 md:p-4 flex-1 overflow-y-auto space-y-3 font-mono text-xs">
            {mainTab === "parsed" ? (
              <div className="h-full flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex flex-wrap gap-1.5">
                    {ocrItems.map((item, idx) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          setSelectedOcrDocIdx(idx);
                          setShowAllParsed(false);
                          setFocusedVerifiedKey(null);
                        }}
                        className={`px-2.5 py-1 border border-black/10 text-[11px] font-bold cursor-pointer ${
                          selectedOcrDocIdx === idx ? "bg-[#FFC20E]" : "bg-white hover:bg-[#FAF8F4]"
                        }`}
                      >
                        {getGenericDocPillLabel(item, idx)}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={runningParser || ocrItems.length === 0}
                    onClick={async () => {
                      setRunningParser(true);
                      try {
                        await fetch("/api/parser", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ action: "run" }),
                        });
                      } finally {
                        setRunningParser(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-black text-[#FFC20E] border border-black/10 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3" />
                    {runningParser ? "Saving..." : "Save Checkpoint"}
                  </button>
                </div>

                {!activeOcrItem || !rawOcr ? (
                  <div className="bg-white border border-black/10 p-6 text-center text-black/65">
                    {ocrItems.length === 0
                      ? "Run OCR & Quality (Tab 2) first to verify and match document values."
                      : "Loading verification..."}
                  </div>
                ) : (() => {
                  const matchedPrep = prepItems.find((p) => p.doc_id === activeOcrItem.doc_id);
                  const prepPage = matchedPrep?.pages.find((p) => p.page_number === activeOcrItem.page_number);
                  const parsed = parseAndValidateDocument({
                    docId: activeOcrItem.doc_id,
                    sourceFileReference: activeOcrItem.source_file_reference,
                    pageNumber: activeOcrItem.page_number,
                    fullText: rawOcr.full_text,
                    detections: rawOcr.detections,
                    layoutFeatures: prepPage?.layout_features,
                    applicant: record.mapped,
                  });

                  const allRows = [
                    ...parsed.subjects.map((s) => ({
                      key: s.subject,
                      label: s.subject,
                      typed: s.form_marks !== null ? String(s.form_marks) : "—",
                      doc: s.ocr_marks !== null ? String(s.ocr_marks) : "—",
                      note: s.note,
                      verdict: s.verdict,
                      bbox: s.bbox,
                    })),
                    ...parsed.fields.map((f) => ({
                      key: f.field,
                      label: f.field,
                      typed: f.form_value ?? "—",
                      doc: f.ocr_value ?? "—",
                      note: null as string | null,
                      verdict: f.verdict,
                      bbox: f.bbox,
                    })),
                  ];

                  const problemRows = allRows.filter((r) => r.verdict !== "match");
                  const matchedRows = allRows.filter((r) => r.verdict === "match");
                  const firstMismatch = problemRows.find((r) => r.verdict === "mismatch");
                  const firstConflict = problemRows.find((r) => r.verdict === "ocr_conflict");
                  const issuesCount = problemRows.length + (parsed.total_matches_sum === false ? 1 : 0);
                  const visibleRows = showAllParsed ? allRows : problemRows;

                  return (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 flex-1 min-h-0">
                      {/* Left 50%: Document Proof with Verified Field Highlights */}
                      <div className="bg-white border border-black/10 p-2 flex items-center justify-center overflow-hidden max-h-[65vh]">
                        <div className="relative h-full max-h-[61vh] flex items-center justify-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={`/api/preprocessor/image?file=${encodeURIComponent(activeOcrItem.cleaned_image_path)}`}
                            alt={activeOcrItem.source_file_reference}
                            className="max-h-[61vh] w-auto object-contain block"
                          />
                          <svg
                            viewBox={`0 0 ${rawOcr.image_width} ${rawOcr.image_height}`}
                            className="absolute inset-0 w-full h-full pointer-events-none"
                          >
                            {allRows.map((r) => {
                              if (!r.bbox) return null;
                              const [x0, y0, x1, y1] = r.bbox;
                              const isFocused = focusedVerifiedKey === r.key;
                              const isMatch = r.verdict === "match";
                              return (
                                <rect
                                  key={r.key}
                                  x={x0 - 4}
                                  y={y0 - 4}
                                  width={Math.max(4, x1 - x0 + 8)}
                                  height={Math.max(4, y1 - y0 + 8)}
                                  fill={isFocused ? "rgba(255,230,0,0.45)" : isMatch ? "rgba(22,163,74,0.12)" : "rgba(220,38,38,0.18)"}
                                  stroke={isFocused ? "#FFC20E" : isMatch ? "#16A34A" : "#DC2626"}
                                  strokeWidth={isFocused ? 6 : 3}
                                />
                              );
                            })}
                          </svg>
                        </div>
                      </div>

                      {/* Right 50%: Conditional Highlighted Summary + Exception Cards */}
                      <div className="flex flex-col gap-2.5 overflow-y-auto max-h-[65vh]">
                        {/* 1-Line Verdict Banner */}
                        <div
                          className={`p-3 border border-black/10 flex flex-wrap items-center justify-between gap-2 ${
                            issuesCount === 0 ? "bg-[#16A34A] text-white" : "bg-[#DC2626] text-white"
                          }`}
                        >
                          <div className="font-bold text-sm">
                            {issuesCount === 0
                              ? `ALL MATCHED (${matchedRows.length}/${allRows.length})`
                              : `${issuesCount} ISSUE(S) — CHECK REQUIRED`}
                          </div>
                          {allRows.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setShowAllParsed((v) => !v)}
                              className="px-2.5 py-1 bg-white text-black border border-black/10 text-[10px] font-bold cursor-pointer"
                            >
                              {showAllParsed ? `Issues Only (${problemRows.length})` : `Show All (${allRows.length})`}
                            </button>
                          )}
                        </div>

                        {/* Deterministic Conditional Highlighted Summary (No AI) */}
                        <div className="bg-white border border-black/10 p-3 leading-relaxed text-xs">
                          {firstMismatch ? (
                            <span>
                              <mark className="bg-[#F7ECE9] text-[#7A2E1D] px-1 font-bold">{problemRows.length} issue</mark>{" "}
                              found: Student typed{" "}
                              <mark className="bg-[#FFC20E] px-1 font-bold">{firstMismatch.typed}</mark> for{" "}
                              <mark className="bg-[#FFC20E] px-1 font-bold">{firstMismatch.label}</mark>, but document shows{" "}
                              <mark className="bg-[#F7ECE9] text-[#7A2E1D] px-1 font-bold">{firstMismatch.doc}</mark>.
                            </span>
                          ) : firstConflict ? (
                            <span>
                              Verify{" "}
                              <mark className="bg-[#FFC20E] px-1 font-bold">{firstConflict.label}</mark>: Printed words confirm{" "}
                              <mark className="bg-[#ECF3EE] text-[#244B34] px-1 font-bold">{firstConflict.doc}</mark>{" "}
                              {parsed.total_matches_sum && parsed.computed_subject_sum !== null && (
                                <>
                                  and marks sum to{" "}
                                  <mark className="bg-[#ECF3EE] text-[#244B34] px-1 font-bold">{parsed.computed_subject_sum}</mark>
                                </>
                              )}
                              .
                            </span>
                          ) : matchedRows.length > 0 ? (
                            <span>
                              All{" "}
                              <mark className="bg-[#ECF3EE] text-[#244B34] px-1 font-bold">{matchedRows.length} checked fields</mark>{" "}
                              match the application form
                              {parsed.total_matches_sum && parsed.computed_subject_sum !== null && (
                                <>
                                  {" "}and sum check{" "}
                                  <mark className="bg-[#FFC20E] px-1 font-bold">
                                    {parsed.computed_subject_sum} = {parsed.ocr_printed_total ?? parsed.ocr_printed_total_words}
                                  </mark>{" "}
                                  passed
                                </>
                              )}
                              .
                            </span>
                          ) : (
                            <span>
                              Document layout identified as{" "}
                              <mark className="bg-[#FFC20E] px-1 font-bold">{parsed.layout_type.replace(/_/g, " ")}</mark>; no form marks to compare.
                            </span>
                          )}
                        </div>

                        {/* Matched Pills Summary */}
                        {matchedRows.length > 0 && !showAllParsed && (
                          <div className="bg-white border border-black/10 p-2.5 flex flex-wrap items-center gap-1.5">
                            {matchedRows.map((m) => (
                              <button
                                key={m.key}
                                type="button"
                                onClick={() => setFocusedVerifiedKey((cur) => (cur === m.key ? null : m.key))}
                                className={`px-2 py-0.5 border border-black/10 text-[11px] font-bold cursor-pointer ${
                                  focusedVerifiedKey === m.key
                                    ? "bg-[#FFC20E] text-black"
                                    : "bg-[#ECF3EE] text-[#244B34]"
                                }`}
                              >
                                {m.label}: {m.doc} ✓
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Exception-First Issue Cards (Click to Highlight on Image) */}
                        {visibleRows.length > 0 && (
                          <div className="space-y-2">
                            {visibleRows.map((row) => (
                              <div
                                key={row.key}
                                onClick={() => setFocusedVerifiedKey((cur) => (cur === row.key ? null : row.key))}
                                className={`border border-black/10 p-2.5 flex flex-wrap items-center justify-between gap-2 cursor-pointer ${
                                  focusedVerifiedKey === row.key ? "bg-[#FFC20E]" : "bg-white hover:bg-[#FFFBF0]"
                                }`}
                                title="Click to highlight on document image"
                              >
                                <div>
                                  <div className="font-bold text-xs">
                                    {row.label}: Typed{" "}
                                    <mark className="bg-[#FFC20E] px-1">{row.typed}</mark> vs Doc{" "}
                                    <mark className="bg-[#F7ECE9] px-1">{row.doc}</mark>
                                  </div>
                                  {row.note && <div className="text-[10px] text-[#7A2E1D] mt-0.5">{row.note}</div>}
                                </div>
                                <span className={`px-2 py-0.5 border border-black/10 text-[10px] font-bold ${verdictBadge(row.verdict)}`}>
                                  {verdictLabel(row.verdict)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            ) : mainTab === "ocr" ? (
              <div className="h-full flex flex-col gap-2.5">
                {ocrItems.length === 0 ? (
                  <div className="bg-white border border-black/10 p-6 text-center space-y-3">
                    <div className="font-bold">No OCR details generated yet.</div>
                    <button
                      type="button"
                      disabled={runningOcr || runningPrep}
                      onClick={async () => {
                        await triggerPreprocessor("resume");
                        await triggerOcr("resume");
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FFC20E] border border-black/10 font-bold cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-4 h-4" />
                      {runningPrep || runningOcr ? "Running Preprocessor & OCR..." : "Run Preprocessor & OCR Now"}
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                      <div className="flex flex-wrap gap-1.5">
                        {ocrItems.map((item, idx) => (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => {
                              setSelectedOcrDocIdx(idx);
                              setActiveTagFilter(null);
                            }}
                            className={`px-2 py-1 border border-black/10 text-[11px] font-bold cursor-pointer ${
                              selectedOcrDocIdx === idx ? "bg-[#FFC20E]" : "bg-white hover:bg-[#FAF8F4]"
                            }`}
                          >
                            {getGenericDocPillLabel(item, idx)}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {(["key", "problem", "all"] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => {
                              setBoxFilter(mode);
                              setActiveTagFilter(null);
                            }}
                            className={`px-2 py-1 border border-black/10 text-[10px] font-bold uppercase cursor-pointer ${
                              boxFilter === mode ? "bg-black text-[#FFC20E]" : "bg-white"
                            }`}
                          >
                            {mode === "key" ? "Key Fields" : mode === "problem" ? "Problems Only" : "All Boxes"}
                          </button>
                        ))}
                      </div>
                    </div>

                    {activeOcrItem && (() => {
                      const matchedPrep = prepItems.find((p) => p.doc_id === activeOcrItem.doc_id);
                      const prepPage = matchedPrep?.pages.find((p) => p.page_number === activeOcrItem.page_number);
                      const condition = rawOcr
                        ? evaluateOcrConditions({
                            fullText: rawOcr.full_text,
                            detections: rawOcr.detections,
                            averageConfidence: activeOcrItem.average_confidence ?? 0,
                            layoutFeatures: prepPage?.layout_features,
                          })
                        : null;

                      return (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 flex-1 min-h-0">
                          {/* Left 50%: Viewport-Locked Image with Filtered Highlighter Boxes */}
                          <div className="bg-white border border-black/10 p-2 flex items-center justify-center overflow-hidden max-h-[65vh]">
                            <div className="relative h-full max-h-[61vh] flex items-center justify-center">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={`/api/preprocessor/image?file=${encodeURIComponent(activeOcrItem.cleaned_image_path)}`}
                                alt={activeOcrItem.source_file_reference}
                                className="max-h-[61vh] w-auto object-contain block"
                              />
                              {rawOcr && condition && (
                                <svg
                                  viewBox={`0 0 ${rawOcr.image_width} ${rawOcr.image_height}`}
                                  className="absolute inset-0 w-full h-full pointer-events-none"
                                >
                                  {condition.tagged_detections.map((d) => {
                                    if (activeTagFilter && d.tag !== activeTagFilter) return null;
                                    if (!activeTagFilter) {
                                      if (boxFilter === "key" && d.kind !== "key") return null;
                                      if (boxFilter === "problem" && d.kind !== "problem") return null;
                                    }
                                    const [x0, y0, x1, y1] = d.bbox;
                                    const isKey = d.kind === "key";
                                    const isProb = d.kind === "problem";
                                    return (
                                      <rect
                                        key={d.index}
                                        x={x0}
                                        y={y0}
                                        width={Math.max(2, x1 - x0)}
                                        height={Math.max(2, y1 - y0)}
                                        fill={isKey ? "rgba(255,230,0,0.32)" : "none"}
                                        stroke={isKey ? "#16A34A" : isProb ? "#DC2626" : "#64748B"}
                                        strokeWidth={isKey || isProb ? 4 : 1.5}
                                      />
                                    );
                                  })}
                                </svg>
                              )}
                            </div>
                          </div>

                          {/* Right 50%: Compact Viewport-Fit Condition Engine Triage */}
                          <div className="flex flex-col gap-2.5 overflow-y-auto max-h-[65vh]">
                            {condition ? (
                              <>
                                {/* 1. Layout & Verdict Banner */}
                                <div
                                  className={`p-3 border border-black/10 flex items-center justify-between gap-2 ${
                                    condition.verdict === "Auto-Pass"
                                      ? "bg-[#16A34A] text-white"
                                      : condition.verdict === "Needs Review"
                                      ? "bg-[#FFC20E] text-black"
                                      : "bg-[#DC2626] text-white"
                                  }`}
                                >
                                  <div>
                                    <div className="font-bold text-sm">{condition.verdict} · {activeOcrItem.average_confidence ?? 0}%</div>
                                    <div className="text-[11px] opacity-95">
                                      Layout: <b>{condition.layout_label}</b> ({condition.layout_confidence})
                                    </div>
                                  </div>
                                  {activeOcrItem.review_decision && (
                                    <span className="px-2 py-0.5 bg-black text-[#FFC20E] text-[10px] font-bold uppercase">
                                      {activeOcrItem.review_decision}
                                    </span>
                                  )}
                                </div>

                                {/* 2. Highlighted Important Words Only */}
                                <div className="bg-white border border-black/10 p-3 space-y-2">
                                  <div className="font-bold uppercase text-[10px] text-black/70">
                                    Important Highlighted Fields (Condition Engine)
                                  </div>
                                  {condition.key_fields.length === 0 ? (
                                    <div className="text-[11px] text-[#7A2E1D] font-bold">
                                      No key numeric/ID anchors matched this layout.
                                    </div>
                                  ) : (
                                    <div className="grid grid-cols-2 gap-1.5">
                                      {condition.key_fields.map((kf, i) => (
                                        <div
                                          key={`${kf.label}-${i}`}
                                          className={`px-2 py-1.5 border border-black/10 ${
                                            kf.ok ? "bg-[#FFC20E]" : "bg-[#F7ECE9] text-[#7A2E1D]"
                                          }`}
                                        >
                                          <div className="text-[9px] uppercase font-bold opacity-75">{kf.label}</div>
                                          <div className="font-bold text-xs truncate">{kf.value}</div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                {/* 3. 1-Line Condition Breakdown Chips (Click to Highlight Boxes) */}
                                <div className="bg-white border border-black/10 p-3 space-y-2">
                                  <div className="flex items-center justify-between">
                                    <span className="font-bold uppercase text-[10px] text-black/70">
                                      Why Boxes Were Flagged (Click chip to isolate)
                                    </span>
                                    {activeTagFilter && (
                                      <button
                                        type="button"
                                        onClick={() => setActiveTagFilter(null)}
                                        className="text-[10px] underline font-bold cursor-pointer"
                                      >
                                        Clear
                                      </button>
                                    )}
                                  </div>
                                  {condition.breakdown.length === 0 ? (
                                    <div className="text-[#244B34] font-bold text-[11px]">0 problem regions detected.</div>
                                  ) : (
                                    <div className="flex flex-wrap gap-1.5">
                                      {condition.breakdown.map((b) => (
                                        <button
                                          key={b.tag}
                                          type="button"
                                          onClick={() =>
                                            setActiveTagFilter((cur) => (cur === b.tag ? null : b.tag))
                                          }
                                          className={`px-2 py-1 border border-black/10 text-[10px] font-bold cursor-pointer ${
                                            activeTagFilter === b.tag
                                              ? "bg-black text-[#FFC20E]"
                                              : b.severity === "critical"
                                              ? "bg-[#DC2626] text-white"
                                              : b.severity === "warning"
                                              ? "bg-[#FFC20E] text-black"
                                              : "bg-[#FAF8F4] text-black"
                                          }`}
                                        >
                                          {b.tag}: {b.count}
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </>
                            ) : (
                              <div className="bg-white border border-black/10 p-4 text-black/60">
                                Loading Condition Engine diagnostics...
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </>
                )}
              </div>
            ) : (
              <>
                {record.reasons.length > 0 && (
              <div className="bg-[#F7ECE9] border-2 border-[#DC2626] p-2.5 text-[#7A2E1D]">
                <b>Validation Notes:</b> {record.reasons.join(" · ")}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* Section 1 */}
              <div className="bg-white border border-black/10 overflow-hidden">
                <div className={`px-3 py-2 border-b border-black/10 flex items-center justify-between ${sectionBadge(sections[0].status)}`}>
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
              <div className="bg-white border border-black/10 overflow-hidden">
                <div className={`px-3 py-2 border-b border-black/10 flex items-center justify-between ${sectionBadge(sections[1].status)}`}>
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
              <div className="bg-white border border-black/10 overflow-hidden">
                <div className={`px-3 py-2 border-b border-black/10 flex items-center justify-between ${sectionBadge(sections[2].status)}`}>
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
              <div className="bg-white border border-black/10 overflow-hidden">
                <div className={`px-3 py-2 border-b border-black/10 flex items-center justify-between ${sectionBadge(sections[3].status)}`}>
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
              <div className="bg-white border border-black/10 overflow-hidden">
                <div className={`px-3 py-2 border-b border-black/10 flex items-center justify-between ${sectionBadge(sections[4].status)}`}>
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
              <div className="bg-white border border-black/10 overflow-hidden">
                <div className={`px-3 py-2 border-b border-black/10 flex items-center justify-between ${sectionBadge(sections[5].status)}`}>
                  <span className="font-bold">6. Interested Stream</span>
                  <span className="text-[10px] font-bold">{sectionLabel(sections[5].status, sections[5].filledCount, sections[5].totalCount)}</span>
                </div>
                <div className="p-3 text-base font-bold">
                  {record.mapped.interested_stream || "Not Selected"}
                </div>
              </div>
            </div>

            {/* Section 7: Clickable Certificate Cards + File Links + Preprocessor Trigger */}
            <div className="bg-white border border-black/10 overflow-hidden">
              <div className={`px-3 py-2 border-b border-black/10 flex flex-wrap items-center justify-between gap-2 ${sectionBadge(sections[6].status)}`}>
                <span className="font-bold">7. Document Uploads (Click card to view Preprocessor Result)</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={runningPrep}
                    onClick={() => triggerPreprocessor("resume")}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-black text-[#FFC20E] border border-black/10 rounded-xl text-[10px] font-bold hover:bg-white hover:text-black cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3" />
                    {runningPrep ? "Running Preprocessor..." : "Run / Refresh Preprocessor"}
                  </button>
                  <span className="text-[10px] font-bold">{record.mapped.documents.length}/5 ATTACHED</span>
                </div>
              </div>

              <div className="p-3 space-y-2.5">
                {prepError && (
                  <div className="bg-[#F7ECE9] border-2 border-[#DC2626] p-2 text-[#7A2E1D] font-bold">
                    {prepError}
                  </div>
                )}

                {missingDocs.length > 0 && (
                  <div className="bg-[#F7ECE9] border-2 border-[#DC2626] p-2.5 text-[#7A2E1D] flex items-center gap-2 font-bold">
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
                          className="p-2.5 border-2 border-[#DC2626] bg-[#FEF2F2] rounded-xl shadow-[2px_2px_0_#DC2626] flex flex-col justify-between gap-1.5"
                        >
                          <div className="flex items-start justify-between gap-1">
                            <span className="font-bold text-[11px]">{exp.label}</span>
                            <XCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
                          </div>
                          <div className="space-y-1">
                            <span className="inline-block px-1.5 py-0.5 bg-[#DC2626] text-white border border-black/10 text-[9px] font-bold">
                              MISSING
                            </span>
                            <div className="text-[10px] text-[#7A2E1D] font-bold">Not uploaded in form</div>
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
                        className="p-2.5 border border-black/10 bg-[#F0FDF4] hover:bg-[#DCFCE7] rounded-xl hover:-translate-y-0.5 transition-all duration-150 cursor-pointer flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="font-bold text-[11px]">{exp.label}</span>
                          <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                        </div>

                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="px-1.5 py-0.5 bg-[#16A34A] text-white border border-black/10 text-[9px] font-bold">
                              ATTACHED
                            </span>
                            {matchedPrep && (
                              <span
                                className={`px-1.5 py-0.5 border border-black/10 text-[9px] font-bold ${
                                  matchedPrep.readability_verdict === "READABLE"
                                    ? "bg-[#FFC20E] text-black"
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

      {/* Layered 50/50 Preprocessor Result Popup (z-60) */}
      {activeDocPopup && (
        <div
          className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-3 md:p-6"
          onClick={() => setActiveDocPopup(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Certificate Preprocessor Result"
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FAF8F4] border border-black/10 rounded-xl w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden font-mono text-xs"
          >
            <div className="bg-[#FFC20E] border-b border-black/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sm">{activeDocPopup.label} — Preprocessor Quality Check</span>
                {activeDocPopup.driveRef && /^https?:\/\//i.test(activeDocPopup.driveRef) && (
                  <a
                    href={activeDocPopup.driveRef}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-black/10 text-[10px] font-bold underline"
                  >
                    Source Link <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveDocPopup(null)}
                className="p-1.5 bg-black text-[#FFC20E] border border-black/10 rounded-xl cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto">
              {!activeDocPopup.matched || activeDocPopup.matched.pages.length === 0 ? (
                <div className="bg-white border border-black/10 p-6 text-center space-y-3">
                  <div className="font-bold">This document has not been checked yet.</div>
                  <p className="text-black/65 text-[11px]">
                    Click below to clean the image and verify it is readable before OCR.
                  </p>
                  <button
                    type="button"
                    disabled={runningPrep}
                    onClick={() => triggerPreprocessor("process")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FFC20E] border border-black/10 font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-4 h-4" />
                    {runningPrep ? "Checking Document..." : "Check & Clean Document Now"}
                  </button>
                </div>
              ) : (
                (() => {
                  const matched = activeDocPopup.matched!;
                  const page = matched.pages[activePageIdx] ?? matched.pages[0];
                  const readable = page.readability_status === "READABLE";
                  const tooBlurry = page.readability_reasons.some((r) => r.toLowerCase().includes("blurry"));
                  const tooSmall = page.readability_reasons.some((r) => r.toLowerCase().includes("small"));

                  if (!readable) {
                    console.warn(
                      `[Preprocessor Quality Warning] ${activeDocPopup.label} (${matched.original_filename}) Page ${page.page_number}:`,
                      page.readability_reasons
                    );
                  }

                  return (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                      {/* Left 50%: Cleaned Document Viewer */}
                      <div className="space-y-2.5">
                        {matched.pages.length > 1 && (
                          <div className="flex flex-wrap gap-1.5">
                            {matched.pages.map((p, idx) => (
                              <button
                                key={p.page_number}
                                type="button"
                                onClick={() => setActivePageIdx(idx)}
                                className={`px-2.5 py-1 border border-black/10 text-[11px] font-bold cursor-pointer ${
                                  activePageIdx === idx ? "bg-[#FFC20E]" : "bg-white"
                                }`}
                              >
                                Page {p.page_number}
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="bg-white border border-black/10 p-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={`/api/preprocessor/image?file=${encodeURIComponent(page.relative_image_path)}`}
                            alt={`Cleaned ${activeDocPopup.label}`}
                            className="w-full max-h-[58vh] object-contain border border-black/15"
                          />
                        </div>
                      </div>

                      {/* Right 50%: Non-Technical Plain-English Summary */}
                      <div className="space-y-3">
                        <div
                          className={`p-3.5 border border-black/10 flex items-center gap-2.5 ${
                            readable ? "bg-[#16A34A] text-white" : "bg-[#DC2626] text-white"
                          }`}
                        >
                          {readable ? (
                            <CheckCircle2 className="w-5 h-5 shrink-0" />
                          ) : (
                            <XCircle className="w-5 h-5 shrink-0" />
                          )}
                          <div>
                            <div className="font-bold text-sm">
                              {readable ? "Clear & Ready for Next Step" : "Action Needed — Document Unclear"}
                            </div>
                            <div className="text-[11px] opacity-90">
                              {readable
                                ? "This document passed quality checks and is queued for data reading."
                                : "This document may not be read accurately. Admin review is required."}
                            </div>
                          </div>
                        </div>

                        <div className="bg-white border border-black/10 p-3.5 space-y-2.5">
                          <div className="font-bold uppercase text-[11px] border-b border-black/20 pb-1.5">
                            Quality Checklist
                          </div>

                          <div className="flex items-start gap-2">
                            {tooBlurry ? (
                              <XCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                            ) : (
                              <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                            )}
                            <div>
                              <div className="font-bold">Clarity &amp; Focus</div>
                              <div className="text-[11px] text-black/70">
                                {tooBlurry
                                  ? "Image looks too blurry or out of focus to read text reliably."
                                  : "Text and details look sharp and easy to read."}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-start gap-2">
                            {tooSmall ? (
                              <XCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                            ) : (
                              <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                            )}
                            <div>
                              <div className="font-bold">Image Size &amp; Framing</div>
                              <div className="text-[11px] text-black/70">
                                {tooSmall
                                  ? "Image is too small or low-resolution — details may be cut off."
                                  : "Full page captured at good resolution."}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-start gap-2">
                            <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                            <div>
                              <div className="font-bold">Lighting &amp; Cleanup</div>
                              <div className="text-[11px] text-black/70">
                                Uneven shadows fixed, background noise removed, and borders trimmed.
                              </div>
                            </div>
                          </div>

                          <div className="flex items-start gap-2">
                            <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                            <div>
                              <div className="font-bold">Pages Found</div>
                              <div className="text-[11px] text-black/70">
                                {matched.page_count} page{matched.page_count === 1 ? "" : "s"} prepared from{" "}
                                <b>{matched.original_filename}</b>.
                              </div>
                            </div>
                          </div>
                        </div>

                        {!readable && (
                          <div className="bg-[#FEF2F2] border-2 border-[#DC2626] p-3 text-[#7A2E1D] space-y-1">
                            <div className="font-bold flex items-center gap-1.5">
                              <AlertTriangle className="w-4 h-4 shrink-0" />
                              Recommended Admin Action
                            </div>
                            <p className="text-[11px]">
                              Ask the applicant to re-upload a clear, well-lit photo or PDF of their{" "}
                              <b>{activeDocPopup.label}</b>.
                            </p>
                          </div>
                        )}

                        <div className="text-[10px] text-black/55 pt-1">
                          File: {matched.original_filename} · Page {page.page_number}/{matched.page_count} ·{" "}
                          {page.output_width}×{page.output_height}px · Processed in {matched.duration_ms ?? 0} ms
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
