"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import ApplicantInspectorModal, { EXPECTED_DOCS } from "@/components/ApplicantInspectorModal";
import type { ImportReport, PreviewSummary, RecordClassification, ValidatedRecord } from "@/lib/importer/types";
import { getApplicantSectionStatus } from "@/lib/importer/validator";
import type { PreprocessorItem } from "@/lib/preprocessor/preprocessorService";
import {
  CheckCircle2,
  AlertTriangle,
  Download,
  Loader2,
  X,
  Eye,
  Check,
  AlertCircle,
} from "lucide-react";

interface PreviewPayload {
  preview: PreviewSummary;
  dbWarning?: string | null;
  parseErrors?: string[];
}

type StatusFilter = "All" | RecordClassification;

function classificationBadge(c: RecordClassification): string {
  if (c === "Valid") return "bg-[#ECF3EE] text-[#244B34]";
  if (c === "Invalid") return "bg-[#F7ECE9] text-[#7A2E1D]";
  if (c === "Needs Review") return "bg-[#FAF4DF] text-[#4A3500]";
  return "bg-[#F3F1EA] text-black";
}

function sectionBadge(status: "complete" | "partial" | "missing"): string {
  if (status === "complete") return "bg-[#16A34A] text-white";
  if (status === "partial") return "bg-[#FFC20E] text-black";
  return "bg-[#DC2626] text-white";
}

export default function ImporterPreviewPage() {
  const [payload, setPayload] = useState<PreviewPayload | null>(null);
  const [selectedRow, setSelectedRow] = useState<ValidatedRecord | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [includeNeedsReview, setIncludeNeedsReview] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [unreadableCount, setUnreadableCount] = useState(0);

  useEffect(() => {
    queueMicrotask(() => {
      const raw = sessionStorage.getItem("maatram_importer_preview");
      if (!raw) return;
      try {
        setPayload(JSON.parse(raw));
      } catch {
        setPayload(null);
      }
    });
    fetch("/api/preprocessor")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.items) return;
        const bad = (d.items as PreprocessorItem[]).filter(
          (i) => i.readability_verdict === "UNREADABLE" || i.processing_status === "Failed"
        );
        if (bad.length > 0) {
          console.warn("[Import Preview] Unreadable/failed documents detected by Preprocessor:", bad);
        }
        setUnreadableCount(bad.length);
      })
      .catch(() => {});
  }, []);

  const filteredRecords = useMemo(() => {
    const records = payload?.preview.records ?? [];
    if (statusFilter === "All") return records;
    return records.filter((r) => r.classification === statusFilter);
  }, [payload, statusFilter]);

  const selectedIndex = selectedRow
    ? filteredRecords.findIndex((r) => r.row_number === selectedRow.row_number)
    : -1;

  async function handleConfirmImport() {
    if (!payload) return;
    setCommitting(true);
    setCommitError(null);
    try {
      const res = await fetch("/api/importer/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preview: payload.preview, includeNeedsReview }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCommitError(data.error ?? "Import failed.");
        return;
      }
      setReport(data.report);
    } catch (err) {
      setCommitError(err instanceof Error ? err.message : "Network error during import.");
    } finally {
      setCommitting(false);
    }
  }

  function downloadReportCsv() {
    if (!report) return;
    const lines = [
      "batch_id,filename,status,total_processed,successfully_imported,skipped_duplicates,invalid_records,failed_records,duration_ms,imported_at",
      [
        report.batch_id,
        `"${report.filename}"`,
        report.status,
        report.total_processed,
        report.successfully_imported,
        report.skipped_duplicates,
        report.invalid_records,
        report.failed_records,
        report.duration_ms,
        report.imported_at,
      ].join(","),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `import_report_${report.batch_id.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!payload) {
    return (
      <AppShell title="Import Preview" subtitle="Review mapped fields and validation results">
        <div className="bg-white border border-black/10 rounded-xl p-8 text-center space-y-3">
          <div className="font-bold text-sm">No CSV preview loaded yet</div>
          <p className="text-xs font-mono text-black/65">
            Upload a Google Forms CSV file first to inspect mapped records before importing.
          </p>
          <Link
            href="/importer"
            className="inline-block bg-[#FFC20E] border border-black/10 px-4 py-2 rounded-xl text-xs font-mono font-bold"
          >
            Go to CSV Importer →
          </Link>
        </div>
      </AppShell>
    );
  }

  const { preview, dbWarning } = payload;

  const kpiCards: Array<{ key: StatusFilter; label: string; count: number; bg: string; text: string }> = [
    { key: "All", label: "Total Detected", count: preview.total_records, bg: "bg-white", text: "text-black" },
    { key: "Valid", label: "Valid", count: preview.valid_count, bg: "bg-[#ECF3EE]", text: "text-[#244B34]" },
    { key: "Invalid", label: "Invalid", count: preview.invalid_count, bg: "bg-[#F7ECE9]", text: "text-[#7A2E1D]" },
    { key: "Duplicate", label: "Duplicate", count: preview.duplicate_count, bg: "bg-[#F3F1EA]", text: "text-black" },
    { key: "Needs Review", label: "Needs Review", count: preview.needs_review_count, bg: "bg-[#FAF4DF]", text: "text-[#4A3500]" },
  ];

  return (
    <AppShell
      title="Import Preview & Confirmation"
      subtitle={`${preview.filename} · ${preview.total_records} rows detected · Click any KPI to filter or row to inspect 7 sections`}
    >
      {dbWarning && (
        <div className="bg-[#FAF4DF] border border-black/10 p-3 rounded-xl text-xs font-mono flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
          <span>Duplicate DB check skipped: {dbWarning}</span>
        </div>
      )}

      {unreadableCount > 0 && (
        <div className="bg-[#F7ECE9] border-2 border-[#DC2626] p-3 rounded-xl text-xs font-mono text-[#7A2E1D] flex items-center gap-2 font-bold">
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#DC2626]" />
          <span>
            Document Quality Alert: {unreadableCount} preprocessed document(s) flagged as UNREADABLE / unclear. Click an applicant → Section 7 card to review.
          </span>
        </div>
      )}

      {report && (
        <section className="bg-[#ECF3EE] border border-black/10 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-sm">
              <CheckCircle2 className="w-5 h-5 text-[#244B34]" />
              Import Complete — Batch {report.batch_id.slice(0, 8)}
            </div>
            <button
              type="button"
              onClick={downloadReportCsv}
              className="inline-flex items-center gap-1.5 bg-black text-[#FFC20E] px-3 py-1.5 rounded-xl text-xs font-mono font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download Report CSV
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 font-mono text-xs">
            <div className="bg-white border border-black/10 p-2">Processed: <b>{report.total_processed}</b></div>
            <div className="bg-white border border-black/10 p-2">Imported: <b className="text-[#244B34]">{report.successfully_imported}</b></div>
            <div className="bg-white border border-black/10 p-2">Duplicates: <b>{report.skipped_duplicates}</b></div>
            <div className="bg-white border border-black/10 p-2">Invalid: <b>{report.invalid_records}</b></div>
            <div className="bg-white border border-black/10 p-2">Failed: <b>{report.failed_records}</b></div>
            <div className="bg-white border border-black/10 p-2">Duration: <b>{report.duration_ms} ms</b></div>
          </div>
        </section>
      )}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 font-mono">
        {kpiCards.map((card) => {
          const active = statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setStatusFilter(card.key)}
              className={`text-left ${card.bg} border border-black/10 p-3 rounded-xl cursor-pointer transition-all duration-150 ${
                active
                  ? " ring-2 ring-[#FFC20E] -translate-y-0.5"
                  : " opacity-85 hover:opacity-100"
              }`}
            >
              <div className={`text-[10px] uppercase font-bold ${card.text}`}>{card.label}</div>
              <div className={`text-2xl font-bold mt-1 tabular-nums ${card.text}`}>{card.count}</div>
            </button>
          );
        })}
      </div>

      {!report && (
        <div className="bg-white border border-black/10 p-3.5 rounded-xl flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs font-mono cursor-pointer">
            <input
              type="checkbox"
              checked={includeNeedsReview}
              onChange={(e) => setIncludeNeedsReview(e.target.checked)}
              className="w-4 h-4 accent-black"
            />
            Also import &ldquo;Needs Review&rdquo; records ({preview.needs_review_count})
          </label>

          <button
            type="button"
            disabled={committing || (preview.valid_count === 0 && (!includeNeedsReview || preview.needs_review_count === 0))}
            onClick={handleConfirmImport}
            className="inline-flex items-center gap-2 bg-[#FFC20E] border border-black/10 px-4 py-2 rounded-xl text-xs font-mono font-bold hover:bg-black hover:text-[#FFC20E] cursor-pointer disabled:opacity-50"
          >
            {committing && <Loader2 className="w-4 h-4 animate-spin" />}
            {committing ? "Importing to Supabase..." : "Confirm & Import to Supabase"}
          </button>
        </div>
      )}

      {commitError && (
        <div className="bg-[#F7ECE9] border-2 border-[#DC2626] p-3 text-xs font-mono text-[#7A2E1D]">
          {commitError}
        </div>
      )}

      <div className="bg-white border border-black/10 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 border-b border-black/10 flex flex-wrap items-center justify-between gap-2 font-mono text-xs bg-white">
          <div className="font-bold uppercase">
            Parsed Applicants ({filteredRecords.length}
            {statusFilter !== "All" ? ` · ${statusFilter}` : ""})
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 bg-[#16A34A] border border-black/10 inline-block" /> Filled
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 bg-[#FFC20E] border border-black/10 inline-block" /> Partial
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 bg-[#DC2626] border border-black/10 inline-block" /> Missing
            </span>
            {statusFilter !== "All" && (
              <button
                type="button"
                onClick={() => setStatusFilter("All")}
                className="underline font-bold cursor-pointer ml-2"
              >
                Show All ({preview.total_records})
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto max-h-[520px]">
          <table className="w-full text-left font-mono text-xs border-collapse">
            <thead className="sticky top-0 bg-[#FAF8F4] border-b border-black/10 text-[10px] uppercase">
              <tr>
                <th className="p-2.5">#</th>
                <th className="p-2.5">Applicant</th>
                <th className="p-2.5">Stream</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5">Form Sections (S1–S7)</th>
                <th className="p-2.5">Status Badges</th>
                <th className="p-2.5 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y-[1.5px] divide-black/15">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-black/60">
                    No applicants match the &ldquo;{statusFilter}&rdquo; filter.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => {
                  const sections = getApplicantSectionStatus(rec.mapped);
                  const missingDocs = EXPECTED_DOCS.filter(
                    (exp) => !rec.mapped.documents.some((d) => d.category === exp.key)
                  );
                  return (
                    <tr
                      key={rec.row_number}
                      onClick={() => setSelectedRow(rec)}
                      className="cursor-pointer hover:bg-[#FFFBF0] transition-colors duration-150"
                    >
                      <td className="p-2.5 tabular-nums">{rec.row_number}</td>
                      <td className="p-2.5 font-bold">{rec.mapped.personal.full_name || "—"}</td>
                      <td className="p-2.5">{rec.mapped.interested_stream ?? "—"}</td>
                      <td className="p-2.5">
                        <span
                          className={`px-1.5 py-0.5 border border-black/10 rounded-xl text-[10px] font-bold ${classificationBadge(
                            rec.classification
                          )}`}
                        >
                          {rec.classification}
                        </span>
                      </td>
                      <td className="p-2.5">
                        <div className="flex flex-wrap gap-1">
                          {sections.map((s) => (
                            <span
                              key={s.section}
                              title={`${s.title}: ${s.filledCount}/${s.totalCount}`}
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 border border-black/10 rounded-xl text-[10px] font-bold ${sectionBadge(
                                s.status
                              )}`}
                            >
                              {s.status === "complete" ? (
                                <Check className="w-2.5 h-2.5" />
                              ) : s.status === "partial" ? (
                                <AlertCircle className="w-2.5 h-2.5" />
                              ) : (
                                <X className="w-2.5 h-2.5" />
                              )}
                              {s.shortLabel}
                            </span>
                          ))}
                        </div>
                        {missingDocs.length > 0 && (
                          <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#DC2626] text-white border border-black/10 rounded-xl text-[10px] font-bold">
                            <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                            Missing: {missingDocs.map((m) => m.label).join(", ")}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5">
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {rec.reasons.length === 0 ? (
                            <span className="px-1.5 py-0.5 bg-[#ECF3EE] text-[#244B34] border border-black/10 rounded-xl text-[10px] font-bold">
                              READY FOR SCORE
                            </span>
                          ) : (
                            rec.reasons.slice(0, 2).map((reason, rIdx) => (
                              <span
                                key={rIdx}
                                className="px-1.5 py-0.5 bg-[#F7ECE9] text-[#7A2E1D] border border-black/10 rounded-xl text-[10px] font-bold"
                              >
                                {reason.length > 28 ? `${reason.slice(0, 28)}…` : reason}
                              </span>
                            ))
                          )}
                          {(rec.classification === "Needs Review" || rec.classification === "Invalid") && (
                            <span className="px-1.5 py-0.5 bg-black text-[#FFC20E] border border-black/10 rounded-xl text-[10px] font-bold">
                              MANUAL REVIEW
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-2.5 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedRow(rec);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 bg-[#FFC20E] border border-black/10 rounded-xl text-[10px] font-bold hover:bg-black hover:text-[#FFC20E] cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedRow && (
        <ApplicantInspectorModal
          record={{
            rowLabel: `#${selectedRow.row_number}`,
            classification: selectedRow.classification,
            reasons: selectedRow.reasons,
            mapped: selectedRow.mapped,
          }}
          canPrev={selectedIndex > 0}
          canNext={selectedIndex >= 0 && selectedIndex < filteredRecords.length - 1}
          onPrev={() => selectedIndex > 0 && setSelectedRow(filteredRecords[selectedIndex - 1])}
          onNext={() =>
            selectedIndex >= 0 &&
            selectedIndex < filteredRecords.length - 1 &&
            setSelectedRow(filteredRecords[selectedIndex + 1])
          }
          onClose={() => setSelectedRow(null)}
        />
      )}
    </AppShell>
  );
}
