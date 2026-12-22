# Import History

[Reference index](README.md) · [Shared layout](01-shell.md) · [Card catalogue](18-cards.md)

## Route and construction

`/importer/history` is accessible through the fourth sidebar link and dashboard View all. Use the heading “Import History” and subtitle “Audit trail of CSV import batches, timestamps, and outcomes”. No secondary toolbar. GET `/api/importer/history` and render every batch in response order.

Use a red-bordered error above the white 4px-shadow panel when needed. Inside, choose Loading import history… with 24px inset, a centered “No import batches recorded yet.” with 32px inset, or the horizontally scrolling [standard table](18-cards.md).

| Position | Cell |
|---|---|
| 1–2 | First eight ID characters in muted text, then full bold filename |
| 3–5 | Total, bold green imported count, skipped duplicates |
| 6–7 | Invalid and dark red failed counts |
| 8 | Truthy duration followed by ms, otherwise dash, including zero |
| 9–10 | Bold uppercase plain status, local timestamp |

Use a warm-white 10px header, 12px mono body, 12px padding and 1.5px separators. Rows highlight on hover. There is no row action, export or pagination. File size and error summary are in the type but omitted from the table.

## Visual reference

### Import History

![Import History](screens/importer-history.png)

## Source details

[app/importer/history/page.tsx · lines 1–94](../../src/app/importer/history/page.tsx#L1-L94)

<details>
<summary>Show original markup and behavior</summary>

```tsx
"use client";

import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";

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

export default function ImporterHistoryPage() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/importer/history")
      .then((r) => r.json())
      .then((d) => {
        if (d.error) setError(d.error);
        setBatches(d.batches ?? []);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load history"))
      .finally(() => setLoading(false));
  }, []);

  return (
    <AppShell
      title="Import History"
      subtitle="Audit trail of CSV import batches, timestamps, and outcomes"
    >
      {error && (
        <div className="bg-[#FFE9E5] border-2 border-[#DC2626] p-3 text-xs font-mono text-[#991B1B]">
          {error}
        </div>
      )}

      <div className="bg-white border-2 border-black rounded-[2px] shadow-[4px_4px_0_#000] overflow-hidden">
        {loading ? (
          <div className="p-6 text-xs font-mono text-black/60">Loading import history...</div>
        ) : batches.length === 0 ? (
          <div className="p-8 text-center text-xs font-mono text-black/60">
            No import batches recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs border-collapse">
              <thead>
                <tr className="bg-[#FAF9F6] border-b-[1.5px] border-black text-[10px] uppercase">
                  <th className="p-3">Batch ID</th>
                  <th className="p-3">Filename</th>
                  <th className="p-3">Total</th>
                  <th className="p-3">Imported</th>
                  <th className="p-3">Duplicates</th>
                  <th className="p-3">Invalid</th>
                  <th className="p-3">Failed</th>
                  <th className="p-3">Duration</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y-[1.5px] divide-black/15">
                {batches.map((b) => (
                  <tr key={b.id} className="hover:bg-[#FFFDF2]">
                    <td className="p-3 text-black/70">{b.id.slice(0, 8)}</td>
                    <td className="p-3 font-bold">{b.filename}</td>
                    <td className="p-3">{b.total_rows}</td>
                    <td className="p-3 text-[#14532D] font-bold">{b.imported_count}</td>
                    <td className="p-3">{b.skipped_count}</td>
                    <td className="p-3">{b.invalid_count}</td>
                    <td className="p-3 text-[#991B1B]">{b.failed_count}</td>
                    <td className="p-3">{b.duration_ms ? `${b.duration_ms} ms` : "—"}</td>
                    <td className="p-3 uppercase font-bold">{b.status}</td>
                    <td className="p-3 text-black/70">{new Date(b.created_at).toLocaleString()}</td>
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
