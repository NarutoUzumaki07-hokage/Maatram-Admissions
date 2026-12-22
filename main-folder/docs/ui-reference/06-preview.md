# Import Preview & Confirmation

[Reference index](README.md) · [Shared layout](01-shell.md) · [Card catalogue](18-cards.md)

## Route and states

`/importer/preview` reads `maatram_importer_preview` from sessionStorage in a microtask. Missing or malformed data produces the “Import Preview” header and one centered card with a Go to CSV Importer → link. With a payload the header becomes “Import Preview & Confirmation”. Its subtitle shows filename, total rows and filter/inspection instructions.

Render these items in order and omit inactive ones.

1. Optional database warning. Independently read preprocessing items. Count each item once if unreadable or failed. A nonzero result displays a quality warning pointing to Section 7. The count spans the preprocessing response.
2. On successful commit show a green report headed by the first eight batch ID characters and Download Report CSV. Place Processed, Imported, Duplicates, Invalid, Failed and Duration across two columns, six from 640px. The generated filename is `import_report_<first eight>.csv`.
3. Five clickable summary cards in two columns, five from 768px. Total Detected is white, Valid mint, Invalid blush, Duplicate grey, Needs Review cream. Each selects its classification. Total resets. Highlight the selection with a yellow ring and raised shadow. Filter by classification without reordering.
4. Until a report exists, show an unchecked Also import “Needs Review” records box with count and the yellow Confirm & Import to Supabase button. Enable when valid records exist or the checkbox is checked with at least one review record. During commit disable the action, spin and show Importing to Supabase…. POST `{preview, includeNeedsReview}` to `/api/importer/commit`. **The whole preview goes to commit even when the table is filtered.** Error remains inline. Success replaces commit controls but keeps filters and records.
5. Parsed Applicants heading uses filtered count and optional selected category. At right add filled/partial/missing legend and Show All with total only during filtering. The table scrolls within 520px. Columns are #, Applicant, Stream, Status, Form Sections (S1–S7), Status Badges, Inspect.

## Row rules

Show row number, mapped name, stream, tinted classification, seven [section badges](18-cards.md) and missing categories. With no reasons show READY FOR SCORE. Otherwise show at most two reasons truncated after 28 characters. Add MANUAL REVIEW for Invalid or Needs Review. Show a filter-specific empty row when no matches exist. Row or Inspect opens [the inspector](08-inspector.md) and stops duplicate clicks. Locate the current row by row number. Previous and Next follow the filtered array and disable at its ends.

## Visual reference

### No session payload

![No session payload](screens/empty-preview.png)

### Import Preview & Confirmation

![Import Preview & Confirmation](screens/preview.png)

### Unreadable document warning

![Unreadable document warning](screens/quality-alert.png)

### Successful commit and report

![Successful commit and report](screens/commit.png)

## Source details

[app/importer/preview/page.tsx · lines 1–430](../../src/app/importer/preview/page.tsx#L1-L430)

<details>
<summary>Show original markup and behavior</summary>

```tsx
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
  if (c === "Valid") return "bg-[#DDF5E6] text-[#14532D]";
  if (c === "Invalid") return "bg-[#FFE9E5] text-[#991B1B]";
  if (c === "Needs Review") return "bg-[#FFFBEB] text-[#92400E]";
  return "bg-[#F3F1EA] text-black";
}

function sectionBadge(status: "complete" | "partial" | "missing"): string {
  if (status === "complete") return "bg-[#16A34A] text-white";
  if (status === "partial") return "bg-[#FFE600] text-black";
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
        <div className="bg-white border-2 border-black rounded-[2px] shadow-[4px_4px_0_#000] p-8 text-center space-y-3">
          <div className="font-bold text-sm">No CSV preview loaded yet</div>
          <p className="text-xs font-mono text-black/65">
            Upload a Google Forms CSV file first to inspect mapped records before importing.
          </p>
          <Link
            href="/importer"
            className="inline-block bg-[#FFE600] border-2 border-black px-4 py-2 rounded-[2px] shadow-[2px_2px_0_#000] text-xs font-mono font-bold"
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
    { key: "Valid", label: "Valid", count: preview.valid_count, bg: "bg-[#DDF5E6]", text: "text-[#14532D]" },
    { key: "Invalid", label: "Invalid", count: preview.invalid_count, bg: "bg-[#FFE9E5]", text: "text-[#991B1B]" },
    { key: "Duplicate", label: "Duplicate", count: preview.duplicate_count, bg: "bg-[#F3F1EA]", text: "text-black" },
    { key: "Needs Review", label: "Needs Review", count: preview.needs_review_count, bg: "bg-[#FFFBEB]", text: "text-[#92400E]" },
  ];

  return (
    <AppShell
      title="Import Preview & Confirmation"
      subtitle={`${preview.filename} · ${preview.total_records} rows detected · Click any KPI to filter or row to inspect 7 sections`}
    >
      {dbWarning && (
        <div className="bg-[#FFFBEB] border-2 border-black p-3 rounded-[2px] text-xs font-mono flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
          <span>Duplicate DB check skipped: {dbWarning}</span>
        </div>
      )}

      {unreadableCount > 0 && (
        <div className="bg-[#FEE2E2] border-2 border-[#DC2626] p-3 rounded-[2px] text-xs font-mono text-[#991B1B] flex items-center gap-2 font-bold">
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#DC2626]" />
          <span>
            Document Quality Alert: {unreadableCount} preprocessed document(s) flagged as UNREADABLE / unclear. Click an applicant → Section 7 card to review.
          </span>
        </div>
      )}

      {report && (
        <section className="bg-[#DDF5E6] border-2 border-black rounded-[2px] shadow-[4px_4px_0_#000] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-sm">
              <CheckCircle2 className="w-5 h-5 text-[#14532D]" />
              Import Complete — Batch {report.batch_id.slice(0, 8)}
            </div>
            <button
              type="button"
              onClick={downloadReportCsv}
              className="inline-flex items-center gap-1.5 bg-black text-[#FFE600] px-3 py-1.5 rounded-[2px] text-xs font-mono font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download Report CSV
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 font-mono text-xs">
            <div className="bg-white border border-black p-2">Processed: <b>{report.total_processed}</b></div>
            <div className="bg-white border border-black p-2">Imported: <b className="text-[#14532D]">{report.successfully_imported}</b></div>
            <div className="bg-white border border-black p-2">Duplicates: <b>{report.skipped_duplicates}</b></div>
            <div className="bg-white border border-black p-2">Invalid: <b>{report.invalid_records}</b></div>
            <div className="bg-white border border-black p-2">Failed: <b>{report.failed_records}</b></div>
            <div className="bg-white border border-black p-2">Duration: <b>{report.duration_ms} ms</b></div>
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
              className={`text-left ${card.bg} border-2 border-black p-3 rounded-[2px] cursor-pointer transition-all duration-150 ${
                active
                  ? "shadow-[4px_4px_0_#000] ring-2 ring-[#FFE600] -translate-y-0.5"
                  : "shadow-[3px_3px_0_#000] opacity-85 hover:opacity-100"
              }`}
            >
              <div className={`text-[10px] uppercase font-bold ${card.text}`}>{card.label}</div>
              <div className={`text-2xl font-bold mt-1 tabular-nums ${card.text}`}>{card.count}</div>
            </button>
          );
        })}
      </div>

      {!report && (
        <div className="bg-white border-2 border-black p-3.5 rounded-[2px] shadow-[3px_3px_0_#000] flex flex-wrap items-center justify-between gap-3">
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
            className="inline-flex items-center gap-2 bg-[#FFE600] border-2 border-black px-4 py-2 rounded-[2px] shadow-[3px_3px_0_#000] text-xs font-mono font-bold hover:bg-black hover:text-[#FFE600] cursor-pointer disabled:opacity-50"
          >
            {committing && <Loader2 className="w-4 h-4 animate-spin" />}
            {committing ? "Importing to Supabase..." : "Confirm & Import to Supabase"}
          </button>
        </div>
      )}

      {commitError && (
        <div className="bg-[#FFE9E5] border-2 border-[#DC2626] p-3 text-xs font-mono text-[#991B1B]">
          {commitError}
        </div>
      )}

      <div className="bg-white border-2 border-black rounded-[2px] shadow-[4px_4px_0_#000] overflow-hidden">
        <div className="px-4 py-2.5 border-b-2 border-black flex flex-wrap items-center justify-between gap-2 font-mono text-xs bg-white">
          <div className="font-bold uppercase">
            Parsed Applicants ({filteredRecords.length}
            {statusFilter !== "All" ? ` · ${statusFilter}` : ""})
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 bg-[#16A34A] border border-black inline-block" /> Filled
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 bg-[#FFE600] border border-black inline-block" /> Partial
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 bg-[#DC2626] border border-black inline-block" /> Missing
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
            <thead className="sticky top-0 bg-[#FAF9F6] border-b-[1.5px] border-black text-[10px] uppercase">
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
                      className="cursor-pointer hover:bg-[#FFFDF2] transition-colors duration-150"
                    >
                      <td className="p-2.5 tabular-nums">{rec.row_number}</td>
                      <td className="p-2.5 font-bold">{rec.mapped.personal.full_name || "—"}</td>
                      <td className="p-2.5">{rec.mapped.interested_stream ?? "—"}</td>
                      <td className="p-2.5">
                        <span
                          className={`px-1.5 py-0.5 border border-black rounded-[2px] text-[10px] font-bold ${classificationBadge(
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
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 border-[1.5px] border-black rounded-[2px] text-[10px] font-bold ${sectionBadge(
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
                          <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#DC2626] text-white border border-black rounded-[2px] text-[10px] font-bold">
                            <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                            Missing: {missingDocs.map((m) => m.label).join(", ")}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5">
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {rec.reasons.length === 0 ? (
                            <span className="px-1.5 py-0.5 bg-[#DDF5E6] text-[#14532D] border border-black rounded-[2px] text-[10px] font-bold">
                              READY FOR SCORE
                            </span>
                          ) : (
                            rec.reasons.slice(0, 2).map((reason, rIdx) => (
                              <span
                                key={rIdx}
                                className="px-1.5 py-0.5 bg-[#FEE2E2] text-[#991B1B] border border-black rounded-[2px] text-[10px] font-bold"
                              >
                                {reason.length > 28 ? `${reason.slice(0, 28)}…` : reason}
                              </span>
                            ))
                          )}
                          {(rec.classification === "Needs Review" || rec.classification === "Invalid") && (
                            <span className="px-1.5 py-0.5 bg-black text-[#FFE600] border border-black rounded-[2px] text-[10px] font-bold">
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
                          className="inline-flex items-center gap-1 px-2 py-1 bg-[#FFE600] border border-black rounded-[2px] text-[10px] font-bold hover:bg-black hover:text-[#FFE600] cursor-pointer"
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
```

</details>
