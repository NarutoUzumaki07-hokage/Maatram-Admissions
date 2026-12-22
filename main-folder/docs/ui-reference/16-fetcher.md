# Document Fetcher

[Reference index](README.md) · [Shared layout](01-shell.md) · [Card catalogue](18-cards.md)

## Route and content

Enter `/fetcher` directly. Heading “Module 2 — Document Fetcher”. Subtitle explains retrieval from Google Drive into Supabase Storage. The shared brand still says Module 1. No sidebar link targets this page. Load `GET /api/fetcher/status` for configuration, profile, aggregate stats and applicant summaries.

1. Use a 16px-padded white profile banner with a 4px hard shadow. A green check or amber globe precedes “Chrome Playwright Profile” and Initialized or Sign-In Required. Secondary copy prioritizes missing configuration, otherwise describes the saved session or prompts for sign-in. Controls wrap opposite this content. Include [Fetch History](16b-fetch-history.md), yellow Sign In with Chrome or Check / Re-Sign In Chrome and black/yellow Fetch Pending & Retry Failed.
2. Optional red failure and green success bands follow. Then show five static 3px-shadow cards with 14px padding, 12px gaps, 10px uppercase labels and 24px bold mono values. Use two columns below 1024px, five above. Sequence yellow Total Applicants, white Docs Detected, mint Downloaded, blush Failed, cream Pending. Loading uses dashes.
3. White table card titled Applicant-wise Document Status with compact All, Pending, Downloaded, Failed buttons. Yellow marks the active choice. Show the loading line or empty CSV-import hint as appropriate. Columns are Applicant (name and stream), Documents (5 Categories), Errors and Action.
4. Wrap category badges in document order. Abbreviate to 10th, 12th, Income, Aadhaar and Community. Downloaded is mint, pending_fetch and downloading amber, all others red. Hover title uses storage path, last error, then status. Join category-specific errors with a pipe. End with Fetch / Retry.

## State and transitions

Pending means any pending_fetch. Downloaded requires at least one document and every document downloaded. Failed means any failed, missing, permission_denied or invalid_reference. An applicant can appear in multiple filters. Downloading alone does not qualify as pending.

Sign-in posts to `/api/fetcher/auth`, disables during sign-in or a run and displays Waiting for Sign-In…. Bulk posts `includeFailed: true` to `/api/fetcher/run` and also requires configuration and pending or failed counts. Per-row retry adds `applicantId` and disables when running or unconfigured. Show processed and downloaded counts and reload status on success. External Chrome authentication is outside the Next.js UI.

## Visual reference

### Document Fetcher

![Document Fetcher](screens/fetcher.png)

## Source details

[app/fetcher/page.tsx · lines 1–299](../../src/app/fetcher/page.tsx#L1-L299)

<details>
<summary>Show original markup and behavior</summary>

```tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import type { ApplicantFetchSummary, FetcherDashboardStats, FetchStatus } from "@/lib/fetcher/types";
import { CloudDownload, RefreshCw, AlertTriangle, CheckCircle2, Globe } from "lucide-react";

const CATEGORY_LABELS: Record<string, string> = {
  "10th_marksheet": "10th",
  "12th_marksheet": "12th",
  income_certificate: "Income",
  aadhaar_card: "Aadhaar",
  community_certificate: "Community",
};

function badgeStyle(status: FetchStatus): string {
  if (status === "downloaded") return "bg-[#DDF5E6] text-[#14532D]";
  if (status === "pending_fetch" || status === "downloading") return "bg-[#FFFBEB] text-[#92400E]";
  return "bg-[#FFE9E5] text-[#991B1B]";
}

export default function FetcherDashboardPage() {
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [profileInitialized, setProfileInitialized] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "pending" | "downloaded" | "failed">("all");
  const [stats, setStats] = useState<FetcherDashboardStats>({
    total_applicants: 0,
    documents_detected: 0,
    successfully_downloaded: 0,
    failed_downloads: 0,
    pending_downloads: 0,
  });
  const [applicants, setApplicants] = useState<ApplicantFetchSummary[]>([]);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/fetcher/status");
      const data = await res.json();
      if (data.error) setError(data.error);
      setConfigured(Boolean(data.configured));
      setProfileInitialized(Boolean(data.profileInitialized));
      if (data.stats) setStats(data.stats);
      setApplicants(data.applicants ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Fetcher dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  async function triggerChromeSignIn() {
    setSigningIn(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/fetcher/auth", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Chrome sign-in failed.");
      } else {
        setNotice("Google Drive session verified in persistent Chrome profile.");
        await loadStatus();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error launching Chrome.");
    } finally {
      setSigningIn(false);
    }
  }

  async function triggerFetch(opts: { applicantId?: string; includeFailed?: boolean }) {
    setRunning(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/fetcher/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Fetch run failed.");
      } else {
        const count = (data.results ?? []).length;
        const okCount = (data.results ?? []).filter((r: { status: string }) => r.status === "downloaded").length;
        setNotice(`Processed ${count} document(s): ${okCount} downloaded.`);
        await loadStatus();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error during fetch.");
    } finally {
      setRunning(false);
    }
  }

  const filteredApplicants = applicants.filter((a) => {
    if (filter === "all") return true;
    if (filter === "pending") return a.documents.some((d) => d.fetch_status === "pending_fetch");
    if (filter === "downloaded") return a.documents.every((d) => d.fetch_status === "downloaded") && a.documents.length > 0;
    return a.documents.some((d) =>
      ["failed", "missing", "permission_denied", "invalid_reference"].includes(d.fetch_status)
    );
  });

  return (
    <AppShell
      title="Module 2 — Document Fetcher"
      subtitle="Retrieve applicant documents from Google Drive into Supabase Storage"
    >
      {/* Persistent Chrome Playwright Session Banner */}
      <div className="bg-white border-2 border-black rounded-[2px] shadow-[4px_4px_0_#000] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs font-mono">
          {profileInitialized ? (
            <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0" />
          ) : (
            <Globe className="w-5 h-5 text-[#D97706] shrink-0" />
          )}
          <div>
            <div className="font-bold">
              Chrome Playwright Profile: {profileInitialized ? "Initialized" : "Sign-In Required"}
            </div>
            <div className="text-black/65 text-[11px]">
              {!configured
                ? "Configure Supabase .env variables first."
                : profileInitialized
                  ? "Downloads run through authenticated Chrome using the persistent browser profile."
                  : "Open Chrome to sign in to Google Drive once; your session will be saved in the persistent profile."}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/fetcher/history"
            className="px-3 py-2 bg-[#FAF9F6] border-2 border-black rounded-[2px] shadow-[2px_2px_0_#000] text-xs font-mono font-bold hover:bg-[#FFE600]"
          >
            Fetch History
          </Link>
          <button
            type="button"
            disabled={signingIn || running}
            onClick={triggerChromeSignIn}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#FFE600] border-2 border-black rounded-[2px] shadow-[2px_2px_0_#000] text-xs font-mono font-bold hover:bg-black hover:text-[#FFE600] cursor-pointer disabled:opacity-50"
          >
            <Globe className="w-4 h-4" />
            {signingIn ? "Waiting for Sign-In..." : profileInitialized ? "Check / Re-Sign In Chrome" : "Sign In with Chrome"}
          </button>
          <button
            type="button"
            disabled={running || signingIn || !configured || stats.pending_downloads + stats.failed_downloads === 0}
            onClick={() => triggerFetch({ includeFailed: true })}
            className="inline-flex items-center gap-2 px-4 py-2 bg-black text-[#FFE600] border-2 border-black rounded-[2px] shadow-[2px_2px_0_#000] text-xs font-mono font-bold hover:bg-[#FFE600] hover:text-black cursor-pointer disabled:opacity-50"
          >
            {running ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CloudDownload className="w-4 h-4" />}
            {running ? "Fetching..." : "Fetch Pending & Retry Failed"}
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-[#FFE9E5] border-2 border-[#DC2626] p-3 text-xs font-mono text-[#991B1B] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="bg-[#DDF5E6] border-2 border-black p-3 text-xs font-mono text-[#14532D] font-bold">
          {notice}
        </div>
      )}

      {/* 5 Required Dashboard KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 font-mono">
        <div className="bg-[#FFE600] border-2 border-black p-3.5 shadow-[3px_3px_0_#000]">
          <div className="text-[10px] uppercase font-bold text-black/75">Total Applicants</div>
          <div className="text-2xl font-bold mt-1">{loading ? "—" : stats.total_applicants}</div>
        </div>
        <div className="bg-white border-2 border-black p-3.5 shadow-[3px_3px_0_#000]">
          <div className="text-[10px] uppercase font-bold text-black/65">Docs Detected</div>
          <div className="text-2xl font-bold mt-1">{loading ? "—" : stats.documents_detected}</div>
        </div>
        <div className="bg-[#DDF5E6] border-2 border-black p-3.5 shadow-[3px_3px_0_#000]">
          <div className="text-[10px] uppercase font-bold text-[#14532D]">Downloaded</div>
          <div className="text-2xl font-bold mt-1 text-[#14532D]">
            {loading ? "—" : stats.successfully_downloaded}
          </div>
        </div>
        <div className="bg-[#FFE9E5] border-2 border-black p-3.5 shadow-[3px_3px_0_#000]">
          <div className="text-[10px] uppercase font-bold text-[#991B1B]">Failed</div>
          <div className="text-2xl font-bold mt-1 text-[#991B1B]">
            {loading ? "—" : stats.failed_downloads}
          </div>
        </div>
        <div className="bg-[#FFFBEB] border-2 border-black p-3.5 shadow-[3px_3px_0_#000]">
          <div className="text-[10px] uppercase font-bold text-[#92400E]">Pending</div>
          <div className="text-2xl font-bold mt-1 text-[#92400E]">
            {loading ? "—" : stats.pending_downloads}
          </div>
        </div>
      </div>

      {/* Filter Bar + Applicant-wise Document Status */}
      <section className="bg-white border-2 border-black rounded-[2px] shadow-[4px_4px_0_#000] overflow-hidden">
        <div className="px-4 py-3 border-b-2 border-black flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-sm">Applicant-wise Document Status</h2>
          <div className="flex items-center gap-1 font-mono text-[11px]">
            {(["all", "pending", "downloaded", "failed"] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-2.5 py-1 border border-black rounded-[2px] font-bold uppercase cursor-pointer ${filter === key ? "bg-[#FFE600]" : "bg-[#FAF9F6] hover:bg-white"
                  }`}
              >
                {key}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="p-6 text-xs font-mono text-black/60">Loading applicant documents...</div>
        ) : filteredApplicants.length === 0 ? (
          <div className="p-8 text-center text-xs font-mono text-black/60">
            No applicants match this filter. Import applicants via CSV Importer first.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs border-collapse">
              <thead>
                <tr className="bg-[#FAF9F6] border-b-[1.5px] border-black text-[10px] uppercase">
                  <th className="p-3">Applicant</th>
                  <th className="p-3">Documents (5 Categories)</th>
                  <th className="p-3">Errors</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y-[1.5px] divide-black/15">
                {filteredApplicants.map((app) => {
                  const errors = app.documents
                    .filter((d) => d.last_error)
                    .map((d) => `${CATEGORY_LABELS[d.category] ?? d.category}: ${d.last_error}`);
                  return (
                    <tr key={app.applicant_id} className="hover:bg-[#FFFDF2]">
                      <td className="p-3">
                        <div className="font-bold">{app.full_name}</div>
                        <div className="text-[10px] text-black/60">{app.interested_stream}</div>
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-1.5">
                          {app.documents.map((doc) => (
                            <span
                              key={doc.id}
                              title={doc.storage_path || doc.last_error || doc.fetch_status}
                              className={`px-1.5 py-0.5 border border-black rounded-[2px] text-[10px] font-bold ${badgeStyle(
                                doc.fetch_status
                              )}`}
                            >
                              {CATEGORY_LABELS[doc.category] ?? doc.category}: {doc.fetch_status}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="p-3 text-[11px] text-[#991B1B] max-w-xs">
                        {errors.length > 0 ? errors.join(" | ") : "—"}
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          disabled={running || !configured}
                          onClick={() => triggerFetch({ applicantId: app.applicant_id, includeFailed: true })}
                          className="px-2.5 py-1 bg-[#FFE600] border-[1.5px] border-black rounded-[2px] text-[10px] font-bold hover:bg-black hover:text-[#FFE600] cursor-pointer disabled:opacity-40"
                        >
                          Fetch / Retry
                        </button>
                      </td>
                    </tr>
                  );
                })}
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
