"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";

interface FetchLogRow {
  id: string;
  attempt_number: number;
  status: string;
  error_code: string | null;
  error_message: string | null;
  duration_ms: number | null;
  created_at: string;
  applicants?: { full_name?: string } | null;
  applicant_documents?: {
    category?: string;
    original_filename?: string | null;
    storage_path?: string | null;
    file_size_bytes?: number | null;
  } | null;
}

export default function FetcherHistoryPage() {
  const [logs, setLogs] = useState<FetchLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/fetcher/history")
      .then((r) => r.json())
      .then((d) => {
        if (d.error) setError(d.error);
        setLogs(d.logs ?? []);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load fetch history"))
      .finally(() => setLoading(false));
  }, []);

  return (
    <AppShell
      title="Doc Fetcher History"
      subtitle="Audit trail of Google Drive document download attempts, retries, and errors"
    >
      <div className="flex justify-end">
        <Link
          href="/fetcher"
          className="px-3 py-1.5 bg-[#FFC20E] border border-black/10 rounded-xl text-xs font-mono font-bold hover:bg-black hover:text-[#FFC20E]"
        >
          ← Back to Doc Fetcher
        </Link>
      </div>

      {error && (
        <div className="bg-[#F7ECE9] border-2 border-[#DC2626] p-3 text-xs font-mono text-[#7A2E1D]">
          {error}
        </div>
      )}

      <div className="bg-white border border-black/10 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 text-xs font-mono text-black/60">Loading fetch history...</div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-xs font-mono text-black/60">
            No document fetch attempts recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs border-collapse">
              <thead>
                <tr className="bg-[#FAF8F4] border-b border-black/10 text-[10px] uppercase">
                  <th className="p-3">Applicant</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Attempt</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Size</th>
                  <th className="p-3">Duration</th>
                  <th className="p-3">Error / Details</th>
                  <th className="p-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y-[1.5px] divide-black/15">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#FFFBF0]">
                    <td className="p-3 font-bold">{log.applicants?.full_name ?? "—"}</td>
                    <td className="p-3">{log.applicant_documents?.category ?? "—"}</td>
                    <td className="p-3">#{log.attempt_number}</td>
                    <td className="p-3">
                      <span
                        className={`px-1.5 py-0.5 border border-black/10 rounded-xl text-[10px] font-bold uppercase ${
                          log.status === "downloaded"
                            ? "bg-[#ECF3EE] text-[#244B34]"
                            : "bg-[#F7ECE9] text-[#7A2E1D]"
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="p-3">
                      {log.applicant_documents?.file_size_bytes
                        ? `${Math.round(log.applicant_documents.file_size_bytes / 1024)} KB`
                        : "—"}
                    </td>
                    <td className="p-3">{log.duration_ms != null ? `${log.duration_ms} ms` : "—"}</td>
                    <td className="p-3 text-[11px] text-[#7A2E1D] max-w-xs">
                      {log.error_message || (log.applicant_documents?.storage_path ? "Stored in Supabase" : "—")}
                    </td>
                    <td className="p-3 text-black/70">{new Date(log.created_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
