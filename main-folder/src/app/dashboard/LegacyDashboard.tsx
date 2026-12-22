"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowUpRight, BadgeCheck, CircleAlert, Clock3, MapPin, SlidersHorizontal,
  UserRoundX, Users, RefreshCw, CircleX,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import DashboardNav from "@/components/DashboardNav";
import ApplicantInspectorModal, { EXPECTED_DOCS } from "@/components/ApplicantInspectorModal";
import ApplicantResumeModal from "@/components/ApplicantResumeModal";
import { toMappedApplicant, type ApplicantDbRow } from "@/lib/applicants/mapper";
import { applicantState } from "@/lib/applicants/state";
import type { ScorerState } from "@/lib/scorer/scorerService";
import type { OcrState } from "@/lib/ocr/ocrService";
import type { ParsedDocumentResult } from "@/lib/parser/parserValidator";
import type { PreprocessorItem } from "@/lib/preprocessor/preprocessorService";
import { readData } from "./readData";

async function loadApplicants(signal: AbortSignal) {
  const rows: ApplicantDbRow[] = [];
  while (true) {
    const { applicants } = await readData<{ applicants: ApplicantDbRow[] }>(
      "/api/applicants?offset=" + rows.length, signal
    );
    rows.push(...applicants);
    if (applicants.length < 100) return rows;
  }
}

export default function DashboardPage() {
  return <Suspense fallback={<p role="status">Loading dashboard…</p>}><Dashboard/></Suspense>;
}

function Dashboard() {
  const param = useSearchParams().get("view");
  const view = param === "ocr" || param === "rejected" ? param : "approved";
  const title = { approved: "Approved applicants", rejected: "Globally rejected", ocr: "OCR server" }[view];
  const [rows, setRows] = useState<ApplicantDbRow[]>([]);
  const [scores, setScores] = useState<ScorerState["reports"]>([]);
  const [pages, setPages] = useState<OcrState["items"]>([]);
  const [prep, setPrep] = useState<PreprocessorItem[]>([]);
  const [parsed, setParsed] = useState<ParsedDocumentResult[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const [district, setDistrict] = useState("");
  const [marks, setMarks] = useState("");
  const [selected, select] = useState<string | null>(null);
  const [docError, setDocError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    Promise.all([
      loadApplicants(signal), readData<ScorerState>("/api/scorer", signal),
      readData<OcrState>("/api/ocr", signal),
    ]).then(([rows, scores, ocr]) => {
      setRows(rows);
      setScores(scores.reports);
      setPages(ocr.items);
      setStatus("ready");
    }).catch(() => {
      if (!signal.aborted) setStatus("failed");
    });
    Promise.all([
      readData<{ items: PreprocessorItem[] }>("/api/preprocessor", signal),
      readData<{ documents: ParsedDocumentResult[] }>("/api/parser", signal),
    ]).then(([prep, parser]) => {
      setPrep(prep.items);
      setParsed(parser.documents);
      setDocError(false);
    }).catch(() => {
      if (!signal.aborted) setDocError(true);
    });
    return () => controller.abort();
  }, [attempt]);

  const entries = useMemo(() => {
    const reports = new Map(scores.map(r => [r.applicant_id, r]));
    const byApplicant = Map.groupBy(pages, p => p.applicant_id);
    return rows.map(row => {
      const mapped = toMappedApplicant(row);
      const missing = EXPECTED_DOCS.filter(exp => !mapped.documents.some(d =>
        d.category === exp.key && (d.original_filename?.trim() || d.drive_reference?.trim())
      )).map(exp => exp.label);
      const report = reports.get(row.id);
      const state = applicantState(row, report, byApplicant.get(row.id) ?? [], missing);
      const { percentage, total_marks, max_marks } = mapped.academic_12th;
      const percent = percentage ?? (total_marks != null && max_marks ? 100 * total_marks / max_marks : null);
      return { row, mapped, report, ...state, percent, district: mapped.address.district?.trim() || "Unspecified" };
    });
  }, [rows, scores, pages]);

  const districts = [...new Set(entries.map(e => e.district))].sort();
  const filtered = entries.filter(e => (view === "ocr" || e[view]) &&
    (!district || e.district === district) &&
    (!marks || (e.percent != null && (marks === "below" ? e.percent < 60 : e.percent >= Number(marks)))));
  const index = filtered.findIndex(e => e.row.id === selected);
  const current = filtered[index];
  const navigation = {
    canPrev: index > 0, canNext: index < filtered.length - 1,
    onPrev: () => select(filtered[index - 1].row.id),
    onNext: () => select(filtered[index + 1].row.id),
    onClose: () => select(null),
  };
  const retry = () => {
    setStatus("loading");
    setAttempt(n => n + 1);
  };
  return (
    <AppShell title={title} actions={
      <div className="filters">
        <SlidersHorizontal size={17} aria-hidden/>
        <select aria-label="District" value={district} onChange={e => setDistrict(e.target.value)}>
          <option value="">All districts</option>
          {districts.map(d => <option key={d}>{d}</option>)}
        </select>
        <select aria-label="Class 12 marks" value={marks} onChange={e => setMarks(e.target.value)}>
          <option value="">All marks</option>
          {[90, 80, 70, 60].map(m => <option key={m} value={m}>{m}% and above</option>)}
          <option value="below">Below 60%</option>
        </select>
      </div>
    }>
      <DashboardNav view={view}/>
      {status === "loading" ? (
        <div className="student-grid" role="status" aria-label="Loading applicants">
          {[1,2,3].map(i => <div key={i} className="aspect-square rounded-3xl bg-neutral-100 motion-safe:animate-pulse"/>)}
        </div>
      ) : status === "failed" ? (
        <div role="alert" className="blank">
          <CircleAlert/><h2>Applicant data unavailable</h2>
          <p>Check the database and OCR connections, then try again.</p>
          <div className="flex items-center gap-4">
            <button className="action" onClick={retry}><RefreshCw size={16}/>Retry</button>
            <Link className="underline" href="/importer/history">Server health</Link>
          </div>
        </div>
      ) : (
        <>
          {docError && <p role="alert">Document previews unavailable. <button className="underline" onClick={retry}>Retry</button></p>}
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-neutral-600" aria-live="polite">
            <Users size={17}/>{filtered.length} {filtered.length === 1 ? "applicant" : "applicants"}
            {view === "ocr" && <span> · {filtered.filter(e => e.issues.length).length} flagged</span>}
            {(district || marks) && <button className="ml-auto underline" onClick={() => { setDistrict(""); setMarks(""); }}>Clear filters</button>}
          </div>
          {!filtered.length && <div className="blank">
            <Users/><h2>{district || marks ? "No matching applicants" : "No records here yet"}</h2>
            {district || marks ? <p>Try another district or marks range.</p> :
              <Link className="action" href={rows.length ? "/dashboard?view=ocr" : "/importer"}>{rows.length ? "View OCR records" : "Import CSV"}</Link>}
          </div>}
          <div className="student-grid">
            {filtered.map(({ row, report, district, percent, clear, issues }) => {
              const pending = !clear && !issues.length;
              const [label, color, Icon] = view === "approved" ? ["Approved", "yellow", BadgeCheck] as const :
                view === "rejected" ? ["Rejected", "red", UserRoundX] as const :
                clear ? ["Verified", "green", BadgeCheck] as const :
                pending ? ["OCR pending", "gray", Clock3] as const : ["Flagged", "red", CircleAlert] as const;
              const reason = view === "rejected" ? row.review_reason || issues[0] : view === "ocr" ? issues[0] : null;
              return (
                <button key={row.id} className={"student " + color} onClick={() => select(row.id)}>
                  <span className="flex items-center justify-between">
                    <span className="status"><Icon size={16}/>{label}</span>
                    <span className="open-record"><ArrowUpRight size={20}/></span>
                  </span>
                  <span className="block min-w-0">
                    <span className="block truncate text-xs font-medium tracking-wide uppercase">{row.interested_stream} · {row.source_submission_id}</span>
                    <strong className="line-clamp-2">{row.full_name || "Unnamed applicant"}</strong>
                    <span className="flex items-center gap-1 text-sm"><MapPin size={15}/><span className="truncate">{district}</span></span>
                    {reason && <span className="mt-2 flex items-center gap-1 text-sm font-medium" title={reason}>
                      <CircleX className="shrink-0" size={15}/><span className="truncate">{reason}</span>
                      {view === "ocr" && issues.length > 1 && <span>+{issues.length - 1}</span>}
                    </span>}
                  </span>
                  <span className="metrics">
                    <span>Class 12<b>{percent == null ? "—" : Number(percent.toFixed(1)) + "%"}</b></span>
                    <span>Trust score<b>{report ? report.trust_score + "/100" : "—"}</b></span>
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
      {current && (view === "ocr" ?
        <ApplicantInspectorModal key={selected} {...navigation}
          record={{ applicantId: current.row.id, rowLabel: current.row.source_submission_id, reasons: current.issues, mapped: current.mapped }}
          onClose={() => { select(null); retry(); }}/> :
        <ApplicantResumeModal key={selected} {...navigation} applicantId={current.row.id} mapped={current.mapped}
          scoreReport={current.report ?? null} prepItems={prep} parsedDocs={parsed}
          onDecision={(decision, reason) => setRows(rows => rows.map(row => row.id === selected ?
            { ...row, review_decision: decision, review_reason: reason } : row))}/>
      )}
    </AppShell>
  );
}
