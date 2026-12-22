"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import FetchedDocumentsBlock from "@/components/FetchedDocumentsBlock";
import { Upload, AlertTriangle } from "lucide-react";

interface BatchRow {
  id: string;
  filename: string;
  total_rows: number;
  imported_count: number;
  skipped_count: number;
  failed_count: number;
  status: string;
  duration_ms: number | null;
  created_at: string;
}

export default function DashboardPage() {
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [stats, setStats] = useState<{
    totalApplicants: number;
    totalImportedRecords: number;
    latestBatch: BatchRow | null;
  }>({ totalApplicants: 0, totalImportedRecords: 0, latestBatch: null });

  useEffect(() => {
    fetch("/api/importer/history")
      .then((r) => r.json())
      .then((data) => {
        if (data.error) setError(data.error);
        setConfigured(Boolean(data.configured));
        setBatches(data.batches ?? []);
        if (data.stats) setStats(data.stats);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load dashboard"))
      .finally(() => setLoading(false));
  }, []);

  return (
    <AppShell
      title="Importer Dashboard"
      subtitle="Overview of imported applicant batches and Supabase intake state"
    >
      {!configured && !loading && (
        <div className="bg-[#FAF4DF] border border-black/10 p-4 rounded-xl flex items-start gap-3 text-xs font-mono">
          <AlertTriangle className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">Supabase environment variables not configured yet</div>
            <p className="text-black/75 mt-1">
              You can still upload and validate CSVs in <Link href="/importer" className="underline font-bold">/importer</Link>.
              To persist records, set <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
              <code>SUPABASE_SERVICE_ROLE_KEY</code> in <code>.env.local</code> and run the SQL migration.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="bg-[#F7ECE9] border-2 border-[#DC2626] p-3 text-xs font-mono text-[#7A2E1D]">
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#FFC20E] border border-black/10 p-4 rounded-xl">
          <div className="text-[10px] font-mono uppercase font-bold text-black/75">
            Total Applicants
          </div>
          <div className="text-3xl font-mono font-bold mt-1 tabular-nums">
            {loading ? "—" : stats.totalApplicants.toLocaleString()}
          </div>
        </div>

        <div className="bg-white border border-black/10 p-4 rounded-xl">
          <div className="text-[10px] font-mono uppercase font-bold text-black/70">
            Total Imported Records
          </div>
          <div className="text-3xl font-mono font-bold mt-1 tabular-nums">
            {loading ? "—" : stats.totalImportedRecords.toLocaleString()}
          </div>
        </div>

        <div className="bg-white border border-black/10 p-4 rounded-xl">
          <div className="text-[10px] font-mono uppercase font-bold text-black/70">
            Latest Import Status
          </div>
          <div className="text-lg font-mono font-bold mt-2 uppercase">
            {loading ? "—" : stats.latestBatch?.status ?? "No Imports Yet"}
          </div>
        </div>

        <div className="bg-white border border-black/10 p-4 rounded-xl flex flex-col justify-between">
          <div className="text-[10px] font-mono uppercase font-bold text-black/70">
            Quick Action
          </div>
          <Link
            href="/importer"
            className="mt-2 inline-flex items-center justify-center gap-2 bg-black text-[#FFC20E] border border-black/10 px-3 py-2 rounded-xl text-xs font-mono font-bold hover:bg-[#FFC20E] hover:text-black transition-colors"
          >
            <Upload className="w-4 h-4" />
            Upload CSV
          </Link>
        </div>
      </div>

      {/* Block 2: Fetched Documents Tracking */}
      <FetchedDocumentsBlock />

      {/* Recent Import Batches */}
      <section className="bg-white border border-black/10 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-black/10 flex items-center justify-between">
          <h2 className="font-bold text-sm">Recent Import Batches</h2>
          <Link href="/importer/history" className="text-xs font-mono underline font-bold">
            View all →
          </Link>
        </div>

        {loading ? (
          <div className="p-6 text-xs font-mono text-black/60">Loading batches...</div>
        ) : batches.length === 0 ? (
          <div className="p-8 text-center text-xs font-mono text-black/60">
            No import batches yet. Start by uploading a Google Forms CSV in{" "}
            <Link href="/importer" className="underline font-bold text-black">
              CSV Importer
            </Link>
            .
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs border-collapse">
              <thead>
                <tr className="bg-[#FAF8F4] border-b border-black/10 text-[10px] uppercase">
                  <th className="p-3">File</th>
                  <th className="p-3">Rows</th>
                  <th className="p-3">Imported</th>
                  <th className="p-3">Duplicates</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y-[1.5px] divide-black/20">
                {batches.slice(0, 8).map((b) => (
                  <tr key={b.id} className="hover:bg-[#FFFBF0]">
                    <td className="p-3 font-bold">{b.filename}</td>
                    <td className="p-3 tabular-nums">{b.total_rows}</td>
                    <td className="p-3 tabular-nums text-[#244B34] font-bold">{b.imported_count}</td>
                    <td className="p-3 tabular-nums">{b.skipped_count}</td>
                    <td className="p-3">
                      <span className="px-1.5 py-0.5 border border-black/10 rounded-xl text-[10px] font-bold uppercase bg-[#ECF3EE]">
                        {b.status}
                      </span>
                    </td>
                    <td className="p-3 text-black/70">
                      {new Date(b.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  );
}
