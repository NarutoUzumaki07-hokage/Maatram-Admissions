# Doc Fetcher History

[Reference index](README.md) · [Shared layout](01-shell.md) · [Card catalogue](18-cards.md)

## Route and structure

`/fetcher/history` → “Doc Fetcher History”. Subtitle describes Google Drive attempts, retries and errors. Place a right-aligned yellow ← Back to Doc Fetcher link with 12×6px padding, 2px hard shadow and black/yellow hover. It returns to [Fetcher](16-fetcher.md). Show an optional inline error then the [standard table](18-cards.md). Load `GET /api/fetcher/history` and use the returned logs in order.

| Column | Display rule |
|---|---|
| Applicant | Related applicant full name or dash |
| Category | Related document category key or dash |
| Attempt | Prefix number with # |
| Status | Small uppercase bordered tag. Mint only for downloaded. All other statuses blush. |
| Size | Round file bytes divided by 1024 to nearest KB. Zero and missing become dash. |
| Duration | Milliseconds including zero. Null becomes dash. |
| Error / Details | Error message first, then Stored in Supabase when a storage path exists, otherwise dash |
| Timestamp | Localized date and time |

Loading and “No document fetch attempts recorded yet.” replace table contents. Rows are read-only and horizontally scrollable. Retries belong to the parent page.

## Visual reference

### Doc Fetcher History

![Doc Fetcher History](screens/fetcher-history.png)

## Source details

[app/fetcher/history/page.tsx · lines 1–118](../../src/app/fetcher/history/page.tsx#L1-L118)

<details>
<summary>Show original markup and behavior</summary>

```tsx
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
          className="px-3 py-1.5 bg-[#FFE600] border-2 border-black rounded-[2px] shadow-[2px_2px_0_#000] text-xs font-mono font-bold hover:bg-black hover:text-[#FFE600]"
        >
          ← Back to Doc Fetcher
        </Link>
      </div>

      {error && (
        <div className="bg-[#FFE9E5] border-2 border-[#DC2626] p-3 text-xs font-mono text-[#991B1B]">
          {error}
        </div>
      )}

      <div className="bg-white border-2 border-black rounded-[2px] shadow-[4px_4px_0_#000] overflow-hidden">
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
                <tr className="bg-[#FAF9F6] border-b-[1.5px] border-black text-[10px] uppercase">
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
                  <tr key={log.id} className="hover:bg-[#FFFDF2]">
                    <td className="p-3 font-bold">{log.applicants?.full_name ?? "—"}</td>
                    <td className="p-3">{log.applicant_documents?.category ?? "—"}</td>
                    <td className="p-3">#{log.attempt_number}</td>
                    <td className="p-3">
                      <span
                        className={`px-1.5 py-0.5 border border-black rounded-[2px] text-[10px] font-bold uppercase ${
                          log.status === "downloaded"
                            ? "bg-[#DDF5E6] text-[#14532D]"
                            : "bg-[#FFE9E5] text-[#991B1B]"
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
                    <td className="p-3 text-[11px] text-[#991B1B] max-w-xs">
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
```

</details>
