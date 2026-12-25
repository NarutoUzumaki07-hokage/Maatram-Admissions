"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ResultDialog from "./ResultDialog";
import { useRouter } from "next/navigation";
import { Check, Flag, Phone, RefreshCw, Search, X } from "lucide-react";
import AppShell from "@/components/AppShell";
import DashboardLogin from "@/components/DashboardLogin";
import { clearAdminSession, readAdminSession, saveAdminSession } from "@/lib/auth/session";
import type { ResultRowSummary } from "@/lib/tv/checklist";
import { TV_NAV } from "../nav";
import { StudentAvatar } from "../StudentAvatar";

interface ResultsPayload {
  rows: ResultRowSummary[];
  counts: {
    selected: number;
    rejected: number;
    pending: number;
    pvFlaggedSelected: number;
    totalPvFlagsSelected: number;
  };
  flagBreakdown: Array<{ key: string; label: string; count: number }>;
}

const MAX_CARDS_PER_SIDE = 12; // 3 columns × 4 rows

function classifyGender(gender?: string | null): "boy" | "girl" | "neutral" {
  const g = (gender ?? "").trim().toLowerCase();
  if (g === "female" || g === "f" || g === "girl") return "girl";
  if (g === "male" || g === "m" || g === "boy") return "boy";
  return "neutral";
}

function studentCardTone(gender?: string | null) {
  const g = classifyGender(gender);
  if (g === "girl") return { bg: "#FCF1F5", fill: "#F1C9D8", border: "#E7C5D3", ink: "#5E1F3A" };
  if (g === "boy") return { bg: "#F2F7FD", fill: "#CEDFF2", border: "#C8D8EB", ink: "#1E3A5F" };
  return { bg: "#F7F4EE", fill: "#E2D9C9", border: "#D9CEBE", ink: "#463D31" };
}

function formatVerifiedAtIst(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function filterResultRows(rows: ResultRowSummary[], query: string, onlyFlagged: boolean) {
  const q = query.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  return rows.filter((r) => {
    if (onlyFlagged && r.pvFlags.length === 0) return false;
    if (!q) return true;
    return (
      r.fullName.toLowerCase().includes(q) ||
      r.district.toLowerCase().includes(q) ||
      r.volunteerName.toLowerCase().includes(q) ||
      (qDigits.length > 0 && (r.mobile ?? "").replace(/\D/g, "").includes(qDigits))
    );
  });
}

function ResultsColumn({
  title,
  kind,
  rows,
  query,
  onQueryChange,
  onlyFlagged,
  onToggleFlagged,
  showAll,
  onToggleShowAll,
  activeAppId,
  onOpen,
}: {
  title: string;
  kind: "selected" | "rejected";
  rows: ResultRowSummary[];
  query: string;
  onQueryChange: (q: string) => void;
  onlyFlagged: boolean;
  onToggleFlagged: () => void;
  showAll: boolean;
  onToggleShowAll: () => void;
  activeAppId: string | null;
  onOpen: (id: string) => void;
}) {
  const isSelected = kind === "selected";
  const extra = Math.max(0, rows.length - MAX_CARDS_PER_SIDE);
  const shown = showAll ? rows : rows.slice(0, MAX_CARDS_PER_SIDE);

  return (
    <section className="flex h-full min-w-0 flex-col rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] p-4 sm:p-5">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-serif text-xl sm:text-[22px] font-semibold leading-none tracking-tight text-[#24211D]">
            {title}
          </h2>
          <p className="mt-1 text-[11px] font-medium text-[#6B655D] tabular-nums">
            {rows.length} student{rows.length === 1 ? "" : "s"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <label className="relative flex items-center">
            <Search size={13} aria-hidden="true" className="pointer-events-none absolute left-2.5 text-[#6B655D]" />
            <input
              type="search"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Search…"
              aria-label={`Search ${title}`}
              className="h-8 w-36 sm:w-40 rounded-full border border-[rgba(38,33,27,0.1)] bg-white pl-7 pr-2.5 text-xs text-[#24211D] placeholder:text-[#6B655D]"
            />
          </label>
          <button
            type="button"
            aria-pressed={onlyFlagged}
            onClick={onToggleFlagged}
            className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold cursor-pointer motion-safe:transition-colors ${
              onlyFlagged
                ? "border-[#E8D28C] bg-[#FDF7E3] text-[#4F3700]"
                : "border-[rgba(38,33,27,0.1)] bg-white text-[#5C564E] hover:bg-[#F7F4EE]"
            }`}
          >
            <Flag size={11} />
            Flagged
          </button>
        </div>
      </header>

      {rows.length === 0 ? (
        <div className="grid flex-1 min-h-[200px] place-content-center justify-items-center gap-1.5 rounded-[18px] border border-dashed border-black/15 bg-white/60 p-4 text-center text-xs text-[#6B655D]">
          {isSelected ? <Check size={18} className="opacity-70" /> : <X size={18} className="opacity-70" />}
          <p>No {kind} students match.</p>
        </div>
      ) : (
        <div className="relative flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            {shown.map((row) => {
              const gender = classifyGender(row.gender);
              const tone = studentCardTone(row.gender);
              const flagCount = row.pvFlags.length;
              return (
                <button
                  key={row.applicationId}
                  type="button"
                  onClick={() => onOpen(row.applicationId)}
                  style={{ backgroundColor: tone.bg, borderColor: tone.border, color: tone.ink }}
                  className={`flex min-h-[146px] min-w-0 cursor-pointer flex-col justify-between rounded-[18px] border p-3 text-left motion-safe:transition-[border-color,box-shadow] duration-200 ${
                    activeAppId === row.applicationId
                      ? "ring-2 ring-[#24211D]/25"
                      : "hover:border-[rgba(38,33,27,0.28)]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1">
                      <span
                        title={isSelected ? "Selected" : "Rejected"}
                        className={`grid size-6 shrink-0 place-items-center rounded-full border ${
                          isSelected
                            ? "border-[#B9D4C0] bg-[#EEF7F1] text-[#1F4430]"
                            : "border-[#E4B6A4] bg-[#FDF1EB] text-[#6E2E1C]"
                        }`}
                      >
                        {isSelected ? <Check size={12} strokeWidth={2.6} /> : <X size={12} strokeWidth={2.6} />}
                      </span>
                      {flagCount > 0 && (
                        <span className="inline-flex items-center gap-0.5 rounded-full border border-[#E8D28C] bg-[#FDF7E3] px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#4F3700] tabular-nums">
                          <Flag size={8} aria-hidden="true" />
                          {flagCount}
                        </span>
                      )}
                    </div>
                    <StudentAvatar gender={gender} className="h-11 w-9 shrink-0 -mt-0.5 -mr-0.5" />
                  </div>

                  <div className="min-w-0 space-y-1 pt-2">
                    <div className="truncate font-serif text-[14px] font-semibold leading-tight text-[#24211D]">
                      {row.fullName}
                    </div>
                    <div className="inline-flex max-w-full items-center gap-1 truncate font-mono text-[10px] font-semibold text-[#24211D] tabular-nums">
                      <Phone size={9} aria-hidden="true" className="shrink-0 opacity-75" />
                      <span className="truncate">{row.mobile ?? "No contact"}</span>
                    </div>
                    <div className="space-y-0.5 pt-0.5 text-[9.5px] leading-tight opacity-85">
                      <div className="truncate font-mono tabular-nums">
                        {formatVerifiedAtIst(row.completedAt ?? row.updatedAt)}
                      </div>
                      <div className="truncate font-medium">
                        By {row.volunteerName}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {extra > 0 && !showAll && (
            <div className="pointer-events-none relative -mt-12 flex items-end justify-center bg-gradient-to-t from-[#FAF8F3] via-[#FAF8F3]/90 to-transparent pt-14 pb-1">
              <button
                type="button"
                onClick={onToggleShowAll}
                className="pointer-events-auto cursor-pointer rounded-full border border-[rgba(38,33,27,0.16)] bg-white px-4 py-1.5 text-xs font-semibold text-[#24211D] shadow-sm hover:bg-[#FDF7E3]"
              >
                +{extra} more
              </button>
            </div>
          )}
          {extra > 0 && showAll && (
            <div className="mt-3 flex justify-center">
              <button
                type="button"
                onClick={onToggleShowAll}
                className="cursor-pointer rounded-full border border-[rgba(38,33,27,0.14)] bg-white px-4 py-1 text-xs font-medium text-[#5C564E] hover:bg-[#F7F4EE]"
              >
                Show fewer
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default function TvResultsPage() {
  const router = useRouter();
  const [authed, setAuthed] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [data, setData] = useState<ResultsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [pageError, setPageError] = useState("");

  const [selectedQuery, setSelectedQuery] = useState("");
  const [selectedFlagged, setSelectedFlagged] = useState(false);
  const [showAllSelected, setShowAllSelected] = useState(false);

  const [rejectedQuery, setRejectedQuery] = useState("");
  const [rejectedFlagged, setRejectedFlagged] = useState(false);
  const [showAllRejected, setShowAllRejected] = useState(false);

  const [activeAppId, setActiveAppId] = useState<string | null>(null);
  const [requestHeaders, setRequestHeaders] = useState<Record<string, string>>({});
  const [creds, setCreds] = useState<{ secret: string; email: string }>({ secret: "", email: "" });

  const secretRef = useRef("");
  const emailRef = useRef("");

  function authHeaders(secret: string, email: string): Record<string, string> {
    const h: Record<string, string> = { Authorization: "Bearer " + secret };
    if (email) h["X-Admin-Email"] = email;
    return h;
  }

  async function loadResults(secret: string, email: string) {
    setLoading(true);
    setPageError("");
    try {
      const res = await fetch("/api/tv/results", { headers: authHeaders(secret, email), cache: "no-store" });
      if ([400, 401, 403, 503].includes(res.status)) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        clearAdminSession();
        setAuthed(false);
        setData(null);
        setAuthError(body?.error ?? "Invalid email or password.");
        return;
      }
      if (!res.ok) throw new Error();
      const payload = (await res.json()) as ResultsPayload;
      secretRef.current = secret;
      emailRef.current = email;
      setCreds({ secret, email });
      saveAdminSession({ email, secret, role: "tv_admin" });
      setData(payload);
      setAuthed(true);
    } catch {
      setPageError("Could not load TV results. Check the server connection and retry.");
    } finally {
      setLoading(false);
      setAuthLoading(false);
    }
  }

  function openVerification(appId: string) {
    setRequestHeaders(authHeaders(creds.secret, creds.email));
    setActiveAppId(appId);
  }

  function handleLogout() {
    clearAdminSession();
    secretRef.current = "";
    emailRef.current = "";
    setAuthed(false);
    setData(null);
    router.push("/dashboard");
  }

  useEffect(() => {
    const saved = readAdminSession();
    queueMicrotask(() => {
      if (saved && (saved.role === "tv_admin" || saved.role === "super_admin")) {
        void loadResults(saved.secret, saved.email);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedRows = useMemo(
    () =>
      filterResultRows(
        (data?.rows ?? []).filter((r) => r.decision === "selected"),
        selectedQuery,
        selectedFlagged
      ),
    [data, selectedQuery, selectedFlagged]
  );

  const rejectedRows = useMemo(
    () =>
      filterResultRows(
        (data?.rows ?? []).filter((r) => r.decision === "rejected"),
        rejectedQuery,
        rejectedFlagged
      ),
    [data, rejectedQuery, rejectedFlagged]
  );

  if (!authed) {
    return (
      <DashboardLogin
        loading={authLoading}
        error={authError}
        onSubmit={(email, password) => {
          setAuthLoading(true);
          setAuthError("");
          void loadResults(password, email);
        }}
      />
    );
  }

  const counts = data?.counts ?? {
    selected: 0,
    rejected: 0,
    pending: 0,
    pvFlaggedSelected: 0,
    totalPvFlagsSelected: 0,
  };

  return (
    <AppShell
      title="TV Results"
      subtitle="Tele-verification decisions"
      roleLabel="TV Admin"
      navItems={TV_NAV}
      onLogout={handleLogout}
      hideHeader
    >
      {/* Compact TV Results Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-[#24211D] leading-none">
          TV Results
        </h1>
        <button
          type="button"
          className="action"
          disabled={loading}
          aria-label="Refresh results"
          onClick={() => void loadResults(creds.secret, creds.email)}
        >
          <RefreshCw size={15} className={loading ? "motion-safe:animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Slim Horizontal Decisions Ribbon (matches Volunteers Weekly Coverage strip) */}
      <section className="rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] px-5 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="font-serif text-[20px] font-semibold leading-none text-[#24211D]">
              Tele-Verification Decisions
            </div>
            <p className="mt-1 text-xs text-[#6B655D]">
              Click any student to inspect the checklist and handoff flags.
            </p>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto py-0.5">
            {[
              { label: "Selected", value: counts.selected, cls: "border-[#B2CCB9] bg-[#EEF7F1] text-[#1F4430]" },
              { label: "Rejected", value: counts.rejected, cls: "border-[#E4B6A4] bg-[#FDF1EB] text-[#6E2E1C]" },
              { label: "PV Flags", value: counts.totalPvFlagsSelected, cls: "border-[#E8D28C] bg-[#FDF7E3] text-[#4F3700]" },
            ].map((tile) => (
              <div
                key={tile.label}
                className={`flex min-w-[78px] flex-col items-center gap-0.5 rounded-[14px] border px-3 py-2 ${tile.cls}`}
              >
                <span className="text-[9px] font-semibold uppercase tracking-wider opacity-80">
                  {tile.label}
                </span>
                <span className="font-serif text-[17px] font-semibold leading-none tabular-nums">
                  {tile.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {pageError && (
        <div
          role="alert"
          className="rounded-[18px] border border-[#E4B6A4] bg-[#FDF1EB] px-4 py-2.5 text-xs font-medium text-[#6E2E1C]"
        >
          {pageError}
        </div>
      )}

      {/* 50/50 Split: Selected Students | Rejected Students (each capped at 4 rows × 3 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
        <ResultsColumn
          title="Selected Students"
          kind="selected"
          rows={selectedRows}
          query={selectedQuery}
          onQueryChange={(q) => {
            setSelectedQuery(q);
            setShowAllSelected(false);
          }}
          onlyFlagged={selectedFlagged}
          onToggleFlagged={() => {
            setSelectedFlagged((v) => !v);
            setShowAllSelected(false);
          }}
          showAll={showAllSelected}
          onToggleShowAll={() => setShowAllSelected((v) => !v)}
          activeAppId={activeAppId}
          onOpen={openVerification}
        />

        <ResultsColumn
          title="Rejected Students"
          kind="rejected"
          rows={rejectedRows}
          query={rejectedQuery}
          onQueryChange={(q) => {
            setRejectedQuery(q);
            setShowAllRejected(false);
          }}
          onlyFlagged={rejectedFlagged}
          onToggleFlagged={() => {
            setRejectedFlagged((v) => !v);
            setShowAllRejected(false);
          }}
          showAll={showAllRejected}
          onToggleShowAll={() => setShowAllRejected((v) => !v)}
          activeAppId={activeAppId}
          onOpen={openVerification}
        />
      </div>

      {activeAppId && (
        <ResultDialog
          applicationId={activeAppId}
          headers={requestHeaders}
          onClose={() => setActiveAppId(null)}
        />
      )}
    </AppShell>
  );
}
