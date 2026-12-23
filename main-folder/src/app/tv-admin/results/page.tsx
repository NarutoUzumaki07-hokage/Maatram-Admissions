"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ResultDialog from "./ResultDialog";
import { useRouter } from "next/navigation";
import { Flag, MapPin, Phone, Pin, RefreshCw, Search, X } from "lucide-react";
import AppShell from "@/components/AppShell";
import DashboardLogin from "@/components/DashboardLogin";
import { SurfacePanel } from "@/components/ui";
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

export default function TvResultsPage() {
  const router = useRouter();
  const [authed, setAuthed] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [data, setData] = useState<ResultsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [pageError, setPageError] = useState("");

  const [tab, setTab] = useState<"selected" | "rejected" | "pending">("selected");
  const [flagFilter, setFlagFilter] = useState<string>("");
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [query, setQuery] = useState("");

  const [activeAppId, setActiveAppId] = useState<string | null>(null);
  const [requestHeaders, setRequestHeaders] = useState<Record<string, string>>({});

  const secretRef = useRef("");
  const emailRef = useRef("");

  function authHeaders(secret = secretRef.current, email = emailRef.current): Record<string, string> {
    const h: Record<string, string> = { Authorization: "Bearer " + secret };
    if (email) h["X-Admin-Email"] = email;
    return h;
  }

  async function loadResults(secret: string, email = emailRef.current) {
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
      saveAdminSession({ email, secret, role: "tv_admin" });
      setData(payload);
      setAuthed(true);
    } catch {
      setPageError("Could not load TV results. Check the mock server and retry.");
    } finally {
      setLoading(false);
      setAuthLoading(false);
    }
  }

  function openVerification(appId: string) {
    setRequestHeaders(authHeaders());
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

  const filteredRows = useMemo(() => {
    const all = data?.rows ?? [];
    const q = query.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");
    return all.filter((r) => {
      if (r.decision !== tab) return false;
      if (onlyFlagged && r.pvFlags.length === 0) return false;
      if (flagFilter && !r.pvFlags.some((f) => f.key === flagFilter)) return false;
      if (!q) return true;
      return (
        r.fullName.toLowerCase().includes(q) ||
        r.district.toLowerCase().includes(q) ||
        r.volunteerName.toLowerCase().includes(q) ||
        (qDigits.length > 0 && (r.mobile ?? "").replace(/\D/g, "").includes(qDigits))
      );
    });
  }, [data, tab, onlyFlagged, flagFilter, query]);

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
  const flagBreakdown = data?.flagBreakdown ?? [];
  const maxBreakdown = Math.max(1, ...flagBreakdown.map((b) => b.count));

  return (
    <AppShell
      title="TV Results"
      subtitle="Tele-verification decisions and requests for review"
      roleLabel="TV Admin"
      navItems={TV_NAV}
      onLogout={handleLogout}
      actions={
        <button
          type="button"
          className="action"
          disabled={loading}
          aria-label="Refresh results"
          onClick={() => void loadResults(secretRef.current, emailRef.current)}
        >
          <RefreshCw size={16} className={loading ? "motion-safe:animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      }
    >
      {/* Top Slim Horizontal Banner (same rhythm as /tv-admin & /tv-admin/volunteers) */}
      <section className="rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] px-5 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="font-serif text-[20px] font-semibold leading-none text-[#24211D]">
              Tele-Verification Decisions
            </div>
            <p className="mt-1 text-xs text-[#6B655D]">
              Click any student to review the mandatory checklist and Physical Verification handoff flags.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[#B9D4C0] bg-[#EEF7F1] px-3 py-1 font-mono text-[11px] font-semibold text-[#1F4430] tabular-nums">
              {counts.selected} selected
            </span>
            <span className="rounded-full border border-[#E4B6A4] bg-[#FDF1EB] px-3 py-1 font-mono text-[11px] font-semibold text-[#6E2E1C] tabular-nums">
              {counts.rejected} rejected
            </span>
            <span className="rounded-full border border-[#E8D28C] bg-[#FDF7E3] px-3 py-1 font-mono text-[11px] font-semibold text-[#4F3700] tabular-nums">
              {counts.totalPvFlagsSelected} PV flags
            </span>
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

      {/* Main Content: Selected/Rejected Cards + Handoff Pulse Side Box */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_316px] gap-4 items-start">
        <SurfacePanel
          title={tab === "selected" ? "Selected Students" : tab === "pending" ? "Needs review" : "Rejected Students"}
          subtitle={`${filteredRows.length} shown · ${tab === "selected" ? `${counts.pvFlaggedSelected} with PV flags` : tab === "pending" ? "flagged by volunteers" : "archived TV checklist"}`}
          headerRight={
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative flex items-center">
                <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-3 text-[#6B655D]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search name or phone…"
                  className="h-9 w-44 sm:w-48 rounded-full border border-[rgba(38,33,27,0.1)] bg-white pl-8 pr-3 text-xs text-[#24211D] placeholder:text-[#6B655D]"
                />
              </label>

              <button
                type="button"
                aria-pressed={onlyFlagged}
                onClick={() => setOnlyFlagged((v) => !v)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium cursor-pointer motion-safe:transition-colors ${
                  onlyFlagged
                    ? "border-[#E8D28C] bg-[#FDF7E3] text-[#4F3700]"
                    : "border-[rgba(38,33,27,0.09)] bg-white text-[#5C564E] hover:bg-[#F7F4EE]"
                }`}
              >
                <Flag size={12} />
                PV flagged
              </button>

              <div
                role="tablist"
                aria-label="Filter verification results"
                className="inline-flex flex-wrap items-center gap-1 rounded-[20px] border border-[rgba(38,33,27,0.09)] bg-white p-1"
              >
                {(
                  [
                    { id: "selected", label: "Selected", count: counts.selected },
                    { id: "rejected", label: "Rejected", count: counts.rejected },
                    { id: "pending", label: "Review", count: counts.pending ?? 0 },
                  ] as const
                ).map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setTab(item.id);
                        setOnlyFlagged(false);
                        setFlagFilter("");
                      }}
                      className={`rounded-full px-2 sm:px-3 py-1 text-xs font-medium cursor-pointer motion-safe:transition-colors ${
                        active
                          ? "bg-[#24211D] text-[#FFC20E]"
                          : "text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D]"
                      }`}
                    >
                      {item.label}{" "}
                      <span className="font-mono text-[11px] tabular-nums opacity-85">{item.count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          }
        >
          {flagFilter && (
            <div className="mb-3.5 flex items-center justify-between gap-2 rounded-[14px] border border-[#E8D28C] bg-[#FDF7E3] px-3.5 py-2 text-xs font-medium text-[#4F3700]">
              <span>Filtering by PV flag: <strong>{flagBreakdown.find((b) => b.key === flagFilter)?.label ?? flagFilter}</strong></span>
              <button
                type="button"
                onClick={() => setFlagFilter("")}
                className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer"
              >
                <X size={11} /> Clear
              </button>
            </div>
          )}

          {filteredRows.length === 0 ? (
            <div className="blank min-h-[240px]">
              <Pin size={22} />
              <h2>No applicants in this view</h2>
              <p>Clear filters or choose another results tab.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredRows.map((row) => {
                const gender = classifyGender(row.gender);
                const tone = studentCardTone(row.gender);
                const isSelected = row.decision === "selected";
                const flagCount = row.pvFlags.length;

                return (
                  <div
                    key={row.applicationId}
                    style={{ backgroundColor: tone.bg, borderColor: tone.border, color: tone.ink }}
                    className={`group relative flex min-h-[178px] flex-col justify-between overflow-hidden rounded-[20px] border p-4 motion-safe:transition-[border-color,box-shadow] duration-200 ${
                      activeAppId === row.applicationId
                        ? "ring-2 ring-[#24211D]/25"
                        : "hover:border-[rgba(38,33,27,0.24)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void openVerification(row.applicationId)}
                      aria-label={`Open tele-verification checklist for ${row.fullName}`}
                      className="absolute inset-0 z-[1] cursor-pointer rounded-[20px] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#2C4768]"
                    />

                    {/* Top row: Selected/Rejected pin + PV Flag pill, StudentAvatar top-right */}
                    <div className="pointer-events-none relative z-10 flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                            isSelected
                              ? "border-[#B9D4C0] bg-[#EEF7F1] text-[#1F4430]"
                              : "border-[#E4B6A4] bg-[#FDF1EB] text-[#6E2E1C]"
                          }`}
                        >
                          <Pin size={10} aria-hidden="true" />
                          {isSelected ? "Selected" : row.decision === "pending" ? "Review" : "Rejected"}
                        </span>
                        {flagCount > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#E8D28C] bg-[#FDF7E3] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#4F3700] tabular-nums">
                            <Flag size={9} aria-hidden="true" />
                            {flagCount} PV
                          </span>
                        )}
                      </div>
                      <StudentAvatar gender={gender} className="h-14 w-12 shrink-0 -mt-1 -mr-1" />
                    </div>

                    {/* Bottom content: Lora name, full phone, district + volunteer + checks count */}
                    <div className="pointer-events-none relative z-10 space-y-1.5 pt-2">
                      <div className="font-serif text-[18px] font-semibold leading-snug text-[#24211D] line-clamp-1">
                        {row.fullName}
                      </div>
                      <div className="flex items-center gap-1.5 whitespace-nowrap">
                        <Phone size={12} aria-hidden="true" className="shrink-0 opacity-75" />
                        <span className="font-mono text-[13px] font-semibold text-[#24211D] tabular-nums">
                          {row.mobile ?? "No contact"}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 text-[11px] font-medium">
                        <span className="inline-flex items-center gap-1 truncate max-w-[140px] opacity-85">
                          <MapPin size={11} aria-hidden="true" className="shrink-0" />
                          <span className="truncate">{row.district}</span>
                        </span>
                        <span className="rounded-full bg-white/80 border border-[rgba(38,33,27,0.08)] px-2 py-0.5 text-[10px] font-semibold text-[#24211D]">
                          {row.volunteerName}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SurfacePanel>

        {/* Right Side Box: Handoff Pulse (clickable flag filters for Selected students) */}
        <aside className="space-y-4">
          <SurfacePanel
            title="Handoff Pulse"
            subtitle={`${counts.totalPvFlagsSelected} flagged item${counts.totalPvFlagsSelected === 1 ? "" : "s"} for Physical Verification`}
            className="space-y-3.5"
          >
            {flagBreakdown.length === 0 ? (
              <div className="rounded-[16px] border border-[#B9D4C0] bg-[#EEF7F1] p-3.5 text-xs font-medium text-[#1F4430]">
                No PV handoff flags across selected students.
              </div>
            ) : (
              <div className="space-y-2">
                {flagBreakdown.map((item) => {
                  const active = flagFilter === item.key;
                  const pct = Math.round((item.count / maxBreakdown) * 100);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setTab("selected");
                        setFlagFilter((prev) => (prev === item.key ? "" : item.key));
                      }}
                      className={`w-full rounded-[16px] border p-3 text-left cursor-pointer motion-safe:transition-colors ${
                        active
                          ? "border-[#E8D28C] bg-[#FDF7E3]"
                          : "border-[rgba(38,33,27,0.08)] bg-white hover:border-[rgba(38,33,27,0.2)]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#24211D] truncate">{item.label}</span>
                        <span className="font-mono text-[11px] font-semibold text-[#4F3700] tabular-nums">
                          {item.count}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#F7F4EE]">
                        <div
                          className="h-full rounded-full bg-[#D4A12A]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="border-t border-[rgba(38,33,27,0.08)] pt-3 text-[11px] leading-relaxed text-[#6B655D]">
              Rental housing automatically adds an <strong className="text-[#24211D]">EB Card Required</strong> check so Physical Verification never misses it.
            </div>
          </SurfacePanel>
        </aside>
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
