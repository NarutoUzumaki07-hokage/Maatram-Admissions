# Importer Dashboard

[Reference index](README.md) · [Shared layout](01-shell.md) · [Card catalogue](18-cards.md)

## Route and reading order

`/dashboard` → Importer Dashboard → “Overview of imported applicant batches and Supabase intake state”. Mount [shell](01-shell.md). Fetch `GET /api/importer/history` once. Read `configured`, `stats`, `batches` and optional `error`. The tracking block loads independently.

1. After loading, missing configuration yields a pale amber warning with AlertTriangle, a bold Supabase message, link to CSV Importer and configuration guidance. Display any error as its own red-bordered band. Neither replaces the rest of the page.
2. Create four equal 16px-padded cards, gap 12px. One column below 640px, two up to 1023px, four above. Use 10px uppercase mono labels. Total Applicants uses solid yellow, then Total Imported Records uses white. Both use 30px bold locale-formatted tabular figures. Latest Import Status uses 18px uppercase, fallback “No Imports Yet”. All three use an em dash while loading. Quick Action has a black Upload CSV link in yellow with Upload icon and inverted hover colors.
3. Insert [Fetched Documents & Preprocessor](03-tracking.md) including its own controls, score and optional review notice. This block sits between the metrics and batch history.
4. Recent Import Batches is a clipped white 4px-shadow panel. Place 14px heading and right-aligned underlined View all → linking to [Import History](07-import-history.md) on a 16×12px bar. Body shows loading copy, a centered empty message with importer link, or the first eight batches in response order.

| Column | Display |
|---|---|
| File | Bold filename |
| Rows | Total rows |
| Imported | Bold dark green count |
| Duplicates | Skipped count |
| Status | Always pale green, uppercase 10px with black 1px edge |
| Timestamp | Local date and time |

The table uses 12px cell padding and pale yellow hover. Rows do not drill down. Check that a ninth record appears only in history and that a tracking error leaves this table intact.

## Visual reference

### Importer Dashboard

![Importer Dashboard](screens/dashboard.png)

### Unconfigured storage and empty history

![Unconfigured storage and empty history](screens/dashboard-empty.png)

## Source details

[app/dashboard/page.tsx · lines 1–172](../../src/app/dashboard/page.tsx#L1-L172)

<details>
<summary>Show original markup and behavior</summary>

```tsx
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
        <div className="bg-[#FFFBEB] border-2 border-black p-4 rounded-[2px] shadow-[3px_3px_0_#000] flex items-start gap-3 text-xs font-mono">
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
        <div className="bg-[#FFE9E5] border-2 border-[#DC2626] p-3 text-xs font-mono text-[#991B1B]">
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#FFE600] border-2 border-black p-4 rounded-[2px] shadow-[4px_4px_0_#000]">
          <div className="text-[10px] font-mono uppercase font-bold text-black/75">
            Total Applicants
          </div>
          <div className="text-3xl font-mono font-bold mt-1 tabular-nums">
            {loading ? "—" : stats.totalApplicants.toLocaleString()}
          </div>
        </div>

        <div className="bg-white border-2 border-black p-4 rounded-[2px] shadow-[4px_4px_0_#000]">
          <div className="text-[10px] font-mono uppercase font-bold text-black/70">
            Total Imported Records
          </div>
          <div className="text-3xl font-mono font-bold mt-1 tabular-nums">
            {loading ? "—" : stats.totalImportedRecords.toLocaleString()}
          </div>
        </div>

        <div className="bg-white border-2 border-black p-4 rounded-[2px] shadow-[4px_4px_0_#000]">
          <div className="text-[10px] font-mono uppercase font-bold text-black/70">
            Latest Import Status
          </div>
          <div className="text-lg font-mono font-bold mt-2 uppercase">
            {loading ? "—" : stats.latestBatch?.status ?? "No Imports Yet"}
          </div>
        </div>

        <div className="bg-white border-2 border-black p-4 rounded-[2px] shadow-[4px_4px_0_#000] flex flex-col justify-between">
          <div className="text-[10px] font-mono uppercase font-bold text-black/70">
            Quick Action
          </div>
          <Link
            href="/importer"
            className="mt-2 inline-flex items-center justify-center gap-2 bg-black text-[#FFE600] border-2 border-black px-3 py-2 rounded-[2px] text-xs font-mono font-bold hover:bg-[#FFE600] hover:text-black transition-colors"
          >
            <Upload className="w-4 h-4" />
            Upload CSV
          </Link>
        </div>
      </div>

      {/* Block 2: Fetched Documents Tracking */}
      <FetchedDocumentsBlock />

      {/* Recent Import Batches */}
      <section className="bg-white border-2 border-black rounded-[2px] shadow-[4px_4px_0_#000] overflow-hidden">
        <div className="px-4 py-3 border-b-2 border-black flex items-center justify-between">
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
                <tr className="bg-[#FAF9F6] border-b-[1.5px] border-black text-[10px] uppercase">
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
                  <tr key={b.id} className="hover:bg-[#FFFDF2]">
                    <td className="p-3 font-bold">{b.filename}</td>
                    <td className="p-3 tabular-nums">{b.total_rows}</td>
                    <td className="p-3 tabular-nums text-[#14532D] font-bold">{b.imported_count}</td>
                    <td className="p-3 tabular-nums">{b.skipped_count}</td>
                    <td className="p-3">
                      <span className="px-1.5 py-0.5 border border-black rounded-[2px] text-[10px] font-bold uppercase bg-[#DDF5E6]">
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
```

</details>
