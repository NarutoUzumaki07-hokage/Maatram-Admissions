"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  AvailabilityStatus,
  TrackedDocumentItem,
  TrackingCheckpoint,
  TrackingStatus,
} from "@/lib/fetcher/documentTracker";
import type {
  PreprocessorCheckpoint,
  PreprocessorItem,
} from "@/lib/preprocessor/preprocessorService";
import type { OcrPageItem } from "@/lib/ocr/ocrService";
import type { ParsedDocumentResult } from "@/lib/parser/parserValidator";
import type { ScorerSummary } from "@/lib/scorer/scorerService";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileCheck2,
  Play,
  RotateCcw,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";

function statusBadge(status: TrackingStatus): string {
  if (status === "Completed") return "bg-[#16A34A] text-white";
  if (status === "Pending" || status === "In Progress") return "bg-[#FFC20E] text-black";
  if (status === "Needs Review") return "bg-[#FFC20E] text-black";
  return "bg-[#DC2626] text-white";
}

function availabilityBadge(status: AvailabilityStatus): string {
  if (status === "Available") return "bg-[#16A34A] text-white";
  return "bg-[#DC2626] text-white";
}

function formatBytes(bytes: number | null): string {
  if (bytes === null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function FetchedDocumentsBlock() {
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [preprocessing, setPreprocessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sourceDir, setSourceDir] = useState<string>("");
  const [checkpoint, setCheckpoint] = useState<TrackingCheckpoint | null>(null);
  const [items, setItems] = useState<TrackedDocumentItem[]>([]);

  const [prepCheckpoint, setPrepCheckpoint] = useState<PreprocessorCheckpoint | null>(null);
  const [prepItems, setPrepItems] = useState<PreprocessorItem[]>([]);
  const [ocrItems, setOcrItems] = useState<OcrPageItem[]>([]);
  const [parsedDocs, setParsedDocs] = useState<ParsedDocumentResult[]>([]);
  const [scorerSummary, setScorerSummary] = useState<ScorerSummary | null>(null);
  const [ocrQueueCount, setOcrQueueCount] = useState(0);
  const [selectedPrep, setSelectedPrep] = useState<PreprocessorItem | null>(null);
  const [selectedPageIdx, setSelectedPageIdx] = useState(0);

  const loadState = useCallback(async () => {
    try {
      const [trackRes, prepRes, ocrRes, parserRes, scorerRes] = await Promise.all([
        fetch("/api/fetcher/tracking"),
        fetch("/api/preprocessor"),
        fetch("/api/ocr"),
        fetch("/api/parser"),
        fetch("/api/scorer"),
      ]);
      const trackData = await trackRes.json();
      const prepData = await prepRes.json();
      const ocrData = ocrRes.ok ? await ocrRes.json() : null;
      const parserData = parserRes.ok ? await parserRes.json() : null;
      const scorerData = scorerRes.ok ? await scorerRes.json() : null;

      if (!trackRes.ok) {
        setError(trackData.error ?? "Failed to load fetched documents.");
      } else {
        setSourceDir(trackData.source_dir ?? "");
        setCheckpoint(trackData.checkpoint ?? null);
        setItems(trackData.items ?? []);
      }

      if (prepRes.ok) {
        setPrepCheckpoint(prepData.checkpoint ?? null);
        setPrepItems(prepData.items ?? []);
        setOcrQueueCount((prepData.ocr_queue ?? []).length);
      }
      if (ocrData) {
        setOcrItems(ocrData.items ?? []);
      }
      if (parserData) {
        setParsedDocs(parserData.documents ?? []);
      }
      if (scorerData) {
        setScorerSummary(scorerData.summary ?? null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error loading document tracking.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  useEffect(() => {
    if (!selectedPrep) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSelectedPrep(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedPrep]);

  async function runPreprocessorAction(action: "process" | "resume" | "retry" | "reset") {
    setPreprocessing(true);
    setError(null);
    try {
      const res = await fetch("/api/preprocessor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Preprocessing failed.");
      } else {
        setPrepCheckpoint(data.checkpoint ?? null);
        setPrepItems(data.items ?? []);
        setOcrQueueCount((data.ocr_queue ?? []).length);
        // Auto-run Block 4 OCR on readable preprocessed pages
        const ocrRes = await fetch("/api/ocr", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: action === "reset" ? "reset" : "resume" }),
        });
        if (ocrRes.ok) {
          const ocrData = await ocrRes.json();
          setOcrItems(ocrData.items ?? []);
          const parserRes = await fetch("/api/parser", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: action === "reset" ? "reset" : "run" }),
          });
          if (parserRes.ok) {
            const pData = await parserRes.json();
            setParsedDocs(pData.documents ?? []);
            // Auto-run Block 6 Scorer & Reporter
            const scorerRes = await fetch("/api/scorer", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: action === "reset" ? "reset" : "run" }),
            });
            if (scorerRes.ok) {
              const sData = await scorerRes.json();
              setScorerSummary(sData.summary ?? null);
            }
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error during preprocessing.");
    } finally {
      setPreprocessing(false);
    }
  }

  async function runAction(action: "process" | "resume" | "reset") {
    setProcessing(true);
    setError(null);
    try {
      const res = await fetch("/api/fetcher/tracking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Document tracking action failed.");
      } else {
        setSourceDir(data.source_dir ?? "");
        setCheckpoint(data.checkpoint ?? null);
        setItems(data.items ?? []);

        if (action === "reset") {
          await runPreprocessorAction("reset");
        } else {
          // Auto-preprocess newly completed/available documents
          await runPreprocessorAction("resume");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error during document tracking.");
    } finally {
      setProcessing(false);
    }
  }

  const prepByDocId = new Map(prepItems.map((p) => [p.doc_id, p]));
  const hasPendingOrFailed =
    (checkpoint?.pending_count ?? 0) + (checkpoint?.in_progress_count ?? 0) + (checkpoint?.failed_count ?? 0) > 0;

  return (
    <section className="bg-white border border-black/10 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-black/10 bg-[#FAF8F4] flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 shrink-0" />
            <h2 className="font-bold text-sm">
              Fetched Documents &amp; Preprocessor (Blocks 2 &amp; 3)
            </h2>
          </div>
          <p className="text-[11px] font-mono text-black/65 mt-0.5">
            Source: <code>{sourceDir || "root folder"}</code> · Click any preprocessed row to inspect cleaned pages
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={processing || preprocessing || loading}
            onClick={() => runAction("reset")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-black/10 rounded-xl text-xs font-mono font-bold hover:bg-[#FAF8F4] cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
          <button
            type="button"
            disabled={processing || preprocessing || loading || items.length === 0}
            onClick={() => runAction(hasPendingOrFailed ? "resume" : "process")}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#FFC20E] text-black border border-black/10 rounded-xl text-xs font-mono font-bold hover:bg-black hover:text-[#FFC20E] cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {processing
              ? "Tracking..."
              : preprocessing
              ? "Auto-Preprocessing..."
              : checkpoint?.complete
              ? "Re-Verify & Preprocess"
              : "Run Tracking & Auto-Preprocess"}
          </button>
          <button
            type="button"
            disabled={processing || preprocessing || loading || prepItems.length === 0}
            onClick={() => runPreprocessorAction("retry")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-black text-[#FFC20E] border border-black/10 rounded-xl text-xs font-mono font-bold hover:bg-[#FFC20E] hover:text-black cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {preprocessing ? "Preprocessing..." : "Preprocess / Retry"}
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="p-4 space-y-3 border-b border-black/10/15">
        {error && (
          <div className="bg-[#F7ECE9] border-2 border-[#DC2626] p-3 text-xs font-mono text-[#7A2E1D] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {checkpoint && (
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 font-mono text-xs">
            <div className="bg-[#FAF8F4] border border-black/10 p-2.5">
              <div className="text-[10px] uppercase text-black/65 font-bold">Tracked Docs</div>
              <div className="text-lg font-bold tabular-nums">{checkpoint.total_items}</div>
            </div>
            <div className="bg-[#ECF3EE] border border-black/10 p-2.5">
              <div className="text-[10px] uppercase text-[#244B34] font-bold">Available</div>
              <div className="text-lg font-bold tabular-nums text-[#244B34]">{checkpoint.completed_count}</div>
            </div>
            <div className="bg-[#F7ECE9] border border-black/10 p-2.5">
              <div className="text-[10px] uppercase text-[#7A2E1D] font-bold">Missing / Flagged</div>
              <div className="text-lg font-bold tabular-nums text-[#7A2E1D]">
                {checkpoint.missing_flagged_count}
              </div>
            </div>
            <div className="bg-white border border-black/10 p-2.5">
              <div className="text-[10px] uppercase text-black/65 font-bold">Preprocessed</div>
              <div className="text-lg font-bold tabular-nums">
                {prepCheckpoint?.completed_count ?? 0}/{prepCheckpoint?.total_items ?? 0}
              </div>
            </div>
            <div className="bg-[#ECF3EE] border border-black/10 p-2.5">
              <div className="text-[10px] uppercase text-[#244B34] font-bold">OCR Queue Pages</div>
              <div className="text-lg font-bold tabular-nums text-[#244B34]">{ocrQueueCount}</div>
            </div>
            <div className="bg-white border border-black/10 p-2.5">
              <div className="text-[10px] uppercase text-black/65 font-bold">Block 3 Verdict</div>
              <div className="mt-1">
                <span
                  className={`px-1.5 py-0.5 border border-black/10 rounded-xl text-[10px] font-bold uppercase ${
                    prepCheckpoint?.needs_manual_review
                      ? "bg-[#FFC20E] text-black"
                      : prepCheckpoint?.complete
                      ? "bg-[#16A34A] text-white"
                      : "bg-[#FAF8F4] text-black"
                  }`}
                >
                  {prepCheckpoint?.needs_manual_review
                    ? "Needs Review"
                    : prepCheckpoint?.complete
                    ? "Ready for OCR"
                    : "Pending"}
                </span>
              </div>
            </div>
          </div>
        )}

        {scorerSummary && scorerSummary.total_applicants > 0 && (
          <div className="bg-[#FFC20E] border border-black/10 p-3 rounded-xl flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-bold text-sm">Batch Trust Score: {scorerSummary.average_trust_score}/100</span>
              <span className="px-2 py-0.5 bg-[#16A34A] text-white border border-black/10 font-bold">
                Verified: {scorerSummary.verified_count}
              </span>
              <span className="px-2 py-0.5 bg-[#DC2626] text-white border border-black/10 font-bold">
                Flagged: {scorerSummary.flagged_count}
              </span>
              <span className="px-2 py-0.5 bg-white text-black border border-black/10 font-bold">
                Needs Review: {scorerSummary.needs_review_count}
              </span>
            </div>
            {scorerSummary.manual_review_count > 0 && (
              <Link
                href="/review"
                className="px-2.5 py-1 bg-black text-[#FFC20E] border border-black/10 font-bold text-[11px] hover:bg-white hover:text-black"
              >
                Open Manual Review Queue ({scorerSummary.manual_review_count}) →
              </Link>
            )}
          </div>
        )}

        {checkpoint?.needs_manual_review && (
          <div className="bg-[#FAF4DF] border border-black/10 p-3 text-xs font-mono flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Manual Review Required:</span>{" "}
                {checkpoint.missing_flagged_count} missing/unreadable document item(s) flagged.
                {scorerSummary && scorerSummary.total_applicants > 0 && (
                  <>
                    {" "}· Batch Score: <b>{scorerSummary.average_trust_score}/100</b> (
                    <b>{scorerSummary.manual_review_count}</b> in Manual Review)
                  </>
                )}
              </div>
            </div>
            <Link
              href="/review"
              className="px-2.5 py-1 bg-black text-[#FFC20E] border border-black/10 font-bold text-[11px] hover:bg-[#FFC20E] hover:text-black"
            >
              Open Manual Review Queue →
            </Link>
          </div>
        )}
      </div>

      {/* Document Table */}
      {loading ? (
        <div className="p-6 text-xs font-mono text-black/60">Scanning local documents...</div>
      ) : items.length === 0 ? (
        <div className="p-8 text-center text-xs font-mono text-black/60">
          No documents or applicant references detected yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-xs border-collapse">
            <thead>
              <tr className="bg-[#FAF8F4] border-b border-black/10 text-[10px] uppercase">
                <th className="p-3">Original Filename</th>
                <th className="p-3">Format &amp; Size</th>
                <th className="p-3">Applicant</th>
                <th className="p-3">Availability</th>
                <th className="p-3">Preprocessor (Block 3)</th>
                <th className="p-3">OCR Reader (Block 4)</th>
                <th className="p-3">Parser (Block 5)</th>
                <th className="p-3">Errors / Failure Reason</th>
                <th className="p-3 text-right">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y-[1.5px] divide-black/15">
              {items.map((item) => {
                const prep = prepByDocId.get(item.id);
                return (
                  <tr
                    key={item.id}
                    onClick={() => {
                      if (prep) {
                        setSelectedPrep(prep);
                        setSelectedPageIdx(0);
                      }
                    }}
                    className={`${prep ? "cursor-pointer" : ""} ${
                      item.missing_flag ? "bg-[#FFF8F6]" : "hover:bg-[#FFFBF0]"
                    }`}
                  >
                    <td className="p-3 font-bold">{item.original_filename}</td>
                    <td className="p-3 tabular-nums">
                      {item.file_format} · {formatBytes(item.file_size_bytes)}
                    </td>
                    <td className="p-3">
                      <div className="font-bold">{item.applicant_name}</div>
                      <div className="text-[10px] text-black/60">
                        {item.applicant_id ? item.applicant_id.slice(0, 8) : "No DB UUID"}
                      </div>
                    </td>
                    <td className="p-3">
                      <span
                        className={`px-1.5 py-0.5 border border-black/10 rounded-xl text-[10px] font-bold ${availabilityBadge(
                          item.availability_status
                        )}`}
                      >
                        {item.availability_status}
                      </span>
                    </td>
                    <td className="p-3">
                      {prep ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 border border-black/10 rounded-xl text-[10px] font-bold uppercase ${statusBadge(
                              prep.processing_status
                            )}`}
                          >
                            {prep.processing_status}
                          </span>
                          {prep.readability_verdict !== "PENDING" && (
                            <span
                              className={`px-1.5 py-0.5 border border-black/10 rounded-xl text-[10px] font-bold ${
                                prep.readability_verdict === "READABLE"
                                  ? "bg-[#ECF3EE] text-[#244B34]"
                                  : "bg-[#DC2626] text-white"
                              }`}
                            >
                              {prep.readability_verdict} ({prep.page_count}p)
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-black/45">N/A</span>
                      )}
                    </td>
                    <td className="p-3">
                      {(() => {
                        const docOcrs = ocrItems.filter((o) => o.doc_id === item.id);
                        if (docOcrs.length === 0) return <span className="text-black/45">—</span>;
                        const first = docOcrs[0];
                        return (
                          <div className="flex flex-wrap items-center gap-1">
                            <span
                              className={`px-1.5 py-0.5 border border-black/10 rounded-xl text-[10px] font-bold uppercase ${statusBadge(
                                first.processing_status
                              )}`}
                            >
                              {first.processing_status}
                            </span>
                            {first.average_confidence !== null && (
                              <span className="text-[10px] font-bold">
                                {first.average_confidence}%
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="p-3">
                      {(() => {
                        const p = parsedDocs.find((d) => d.doc_id === item.id);
                        if (!p) return <span className="text-black/45">—</span>;
                        const issues = p.mismatch_count + p.conflict_count + p.missing_count;
                        return (
                          <span
                            className={`px-1.5 py-0.5 border border-black/10 rounded-xl text-[10px] font-bold ${
                              issues > 0 ? "bg-[#DC2626] text-white" : "bg-[#16A34A] text-white"
                            }`}
                          >
                            {issues > 0 ? `${issues} Issue(s)` : `${p.matched_count} Match`}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="p-3 text-[11px] text-[#7A2E1D] max-w-xs">
                      {prep?.errors?.length
                        ? prep.errors[prep.errors.length - 1]
                        : item.failure_reason || "—"}
                    </td>
                    <td className="p-3 text-right">
                      {prep ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedPrep(prep);
                            setSelectedPageIdx(0);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 bg-[#FFC20E] border border-black/10 rounded-xl text-[10px] font-bold hover:bg-black hover:text-[#FFC20E] cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          View
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* On-Click Preprocessor Result Popup Modal */}
      {selectedPrep && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 md:p-6"
          onClick={() => setSelectedPrep(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Preprocessor Result Inspector"
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FAF8F4] border border-black/10 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="bg-[#FFC20E] border-b border-black/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 font-mono">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sm">{selectedPrep.original_filename}</span>
                <span
                  className={`px-2 py-0.5 border border-black/10 text-[10px] font-bold uppercase ${statusBadge(
                    selectedPrep.processing_status
                  )}`}
                >
                  {selectedPrep.processing_status}
                </span>
                <span className="text-[11px] text-black/75">
                  {selectedPrep.applicant_name} · Attempts: {selectedPrep.attempts}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPrep(null)}
                className="p-1.5 bg-black text-[#FFC20E] border border-black/10 rounded-xl cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 font-mono text-xs">
              {selectedPrep.pages.length === 0 ? (
                <div className="bg-white border border-black/10 p-6 text-center text-black/65">
                  No preprocessed pages yet. Click <b>Preprocess / Retry</b> to generate cleaned images.
                </div>
              ) : (
                <>
                  {/* Page Tabs */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {selectedPrep.pages.map((p, idx) => (
                        <button
                          key={p.page_number}
                          type="button"
                          onClick={() => setSelectedPageIdx(idx)}
                          className={`px-2.5 py-1 border border-black/10 text-[11px] font-bold cursor-pointer ${
                            selectedPageIdx === idx ? "bg-[#FFC20E]" : "bg-white hover:bg-[#FAF8F4]"
                          }`}
                        >
                          Page {p.page_number} · {p.readability_status}
                        </button>
                      ))}
                    </div>
                    <div className="text-[11px] text-black/70">
                      Duration: {selectedPrep.duration_ms ?? 0} ms
                    </div>
                  </div>

                  {(() => {
                    const page = selectedPrep.pages[selectedPageIdx] ?? selectedPrep.pages[0];
                    const readable = page.readability_status === "READABLE";
                    return (
                      <div className="space-y-3">
                        <div
                          className={`p-3 border border-black/10 flex flex-wrap items-center justify-between gap-2 ${
                            readable ? "bg-[#ECF3EE] text-[#244B34]" : "bg-[#F7ECE9] text-[#7A2E1D]"
                          }`}
                        >
                          <div className="flex items-center gap-2 font-bold">
                            {readable ? (
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                            ) : (
                              <XCircle className="w-4 h-4 shrink-0" />
                            )}
                            <span>
                              {readable
                                ? "READABLE — Queued for Block 4 OCR Reader"
                                : `UNREADABLE — Sent for Manual Review (${page.readability_reasons.join("; ")})`}
                            </span>
                          </div>
                          <div className="text-[11px]">
                            Input: {page.original_width}×{page.original_height} → Output: {page.output_width}×
                            {page.output_height} · Blur var: {page.blur_variance}
                          </div>
                        </div>

                        <div className="bg-white border border-black/10 p-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={`/api/preprocessor/image?file=${encodeURIComponent(page.relative_image_path)}`}
                            alt={`Preprocessed page ${page.page_number}`}
                            className="max-h-[55vh] mx-auto object-contain border border-black/20"
                          />
                        </div>
                      </div>
                    );
                  })()}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
