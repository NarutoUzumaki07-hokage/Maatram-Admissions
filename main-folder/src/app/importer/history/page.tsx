"use client";

import { useEffect, useState } from "react";
import { Activity, ChevronDown, FileSpreadsheet, RefreshCw } from "lucide-react";
import AppShell from "@/components/AppShell";
import DashboardNav from "@/components/DashboardNav";
import type { OcrState } from "@/lib/ocr/ocrService";
import { readData } from "@/app/dashboard/readData";

interface Batch {
  id: string;
  filename: string;
  file_size_bytes: number;
  total_rows: number;
  imported_count: number;
  skipped_count: number;
  invalid_count: number;
  failed_count: number;
  status: string;
  duration_ms: number | null;
  error_summary: string | null;
  created_at: string;
}

interface ImportRow {
  row_number: number;
  source_submission_id: string | null;
  classification: string;
  import_outcome: string;
  validation_errors: string[];
}

function BatchRecords({ id, page, changePage }: { id: string; page: number; changePage: (n: number) => void }) {
  const [data, setData] = useState<{ records: ImportRow[]; count: number }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    readData<{ records: ImportRow[]; count: number }>(
      "/api/importer/history?batch=" + encodeURIComponent(id) + "&page=" + page, controller.signal
    ).then(setData).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [id, page]);
  if (failed) return <p role="alert">Could not load records. Reopen the batch to retry.</p>;
  if (!data) return <p role="status">Loading records…</p>;
  if (!data.records.length) return <p>No row details saved for this batch.</p>;
  return (
    <>
      {data.records.map(row => (
        <div className="border-t border-neutral-200 py-3" key={row.row_number}>
          <b>Row {row.row_number} · {row.source_submission_id || "No submission ID"}</b>
          <p className="capitalize">{row.classification} · {row.import_outcome.replaceAll("_", " ")}</p>
          {row.validation_errors.map((error, i) => <p key={i} className="text-red-800">{error}</p>)}
        </div>
      ))}
      {data.count > 25 && <div className="flex items-center justify-between">
        <button className="action" disabled={!page} onClick={() => changePage(page - 1)}>Previous</button>
        {page + 1} / {Math.ceil(data.count / 25)}
        <button className="action" disabled={(page + 1) * 25 >= data.count} onClick={() => changePage(page + 1)}>Next</button>
      </div>}
    </>
  );
}

function ServerOverview() {
  const [ocr, setOcr] = useState<OcrState["checkpoint"] | null>();
  const [batches, setBatches] = useState<Batch[] | null>();
  const [open, setOpen] = useState<string>();
  const [page, changePage] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    readData<OcrState>("/api/ocr", signal).then(data => setOcr(data.checkpoint))
      .catch(() => { if (!signal.aborted) setOcr(null); });
    readData<{ batches: Batch[] }>("/api/importer/history", signal).then(data => setBatches(data.batches))
      .catch(() => { if (!signal.aborted) setBatches(null); });
    return () => controller.abort();
  }, []);

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[2fr_3fr]">
      <section className="monitor">
        <h2><Activity size={21}/>Server health</h2>
        {([["OCR API", ocr], ["Import database", batches]] as const).map(([label, result]) => (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 py-4" key={label}>
            {label}
            <b className={result === undefined ? "" : result ? "text-emerald-800" : "text-red-800"}>
              {result === undefined ? "Checking…" : result ? "Online" : "Unavailable"}
            </b>
          </div>
        ))}
        {ocr && <>
          <p className="mt-6 mb-2 font-semibold">OCR pages · {ocr.completed_count} of {ocr.total_pages} complete</p>
          <progress aria-label="OCR pages completed" className="w-full accent-emerald-600" value={ocr.completed_count} max={ocr.total_pages || 1}/>
          <dl className="my-5 grid grid-cols-2 gap-3">
            {Object.entries({ Pending: ocr.pending_count, Failed: ocr.failed_count,
              "Needs review": ocr.needs_review_count, "Low confidence": ocr.low_confidence_pages }).map(([label, count]) => (
              <div className="rounded-xl bg-neutral-100 p-3" key={label}><dt>{label}</dt><dd className="text-2xl font-bold">{count}</dd></div>
            ))}
          </dl>
          <p>Last OCR run · {ocr.last_run_at ? new Date(ocr.last_run_at).toLocaleString() : "No runs yet"}</p>
        </>}
      </section>
      <section className="monitor">
        <h2><FileSpreadsheet size={21}/>Import history</h2>
        {batches === undefined ? <p role="status">Loading batches…</p> :
          batches === null ? <p role="alert">Import database unavailable. Check the connection and refresh.</p> :
          !batches.length ? <p>No imports yet.</p> :
          batches.map(b => (
            <div className="border-t border-neutral-200" key={b.id}>
              <button className="w-full py-4 text-left hover:bg-neutral-50" aria-expanded={open === b.id}
                onClick={() => { changePage(0); setOpen(open === b.id ? undefined : b.id); }}>
                <span className="flex items-center justify-between gap-2 font-bold">{b.filename}
                  <ChevronDown className={open === b.id ? "rotate-180" : ""} size={18}/>
                </span>
                <span className="my-1 block text-xs text-neutral-600">{new Date(b.created_at).toLocaleString()} · {b.status}</span>
                <span>{b.total_rows} records · {b.imported_count} imported · {b.skipped_count} duplicates · {b.invalid_count} invalid · {b.failed_count} failed</span>
              </button>
              {open === b.id && <div className="rounded-xl bg-neutral-50 p-4">
                <p className="mb-3 text-xs">Batch {b.id.slice(0,8)} · {b.file_size_bytes} bytes · {b.duration_ms ?? "—"} ms</p>
                {b.error_summary && <p className="text-red-800">{b.error_summary}</p>}
                <BatchRecords id={b.id} key={page} page={page} changePage={changePage}/>
              </div>}
            </div>
          ))}
      </section>
    </div>
  );
}

export default function ImporterHistoryPage() {
  const [revision, refresh] = useState(0);
  return (
    <AppShell title="OCR server" actions={<button className="action" onClick={() => refresh(n => n + 1)}><RefreshCw size={16}/>Refresh</button>}>
      <DashboardNav view="history"/>
      <ServerOverview key={revision}/>
    </AppShell>
  );
}
