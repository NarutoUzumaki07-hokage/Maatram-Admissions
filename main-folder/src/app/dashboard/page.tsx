"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowUpRight, BadgeCheck, MapPin, SlidersHorizontal,
  UserRoundX, Users, RefreshCw, CircleX, Activity, History,
} from "lucide-react";
import StudentRecords from "./StudentRecords";
import AppShell from "@/components/AppShell";
import DashboardLogin from "@/components/DashboardLogin";
import DashboardNav from "@/components/DashboardNav";
import { getRoleMeta, type DashboardRole } from "@/lib/auth/roles";
import { clearAdminSession, readAdminSession, saveAdminSession } from "@/lib/auth/session";
import { matchesView, queueLabel, type Application, type DashboardData } from "./data";

export default function DashboardPage() {
  return <Suspense fallback={<p role="status">Loading dashboard…</p>}><Dashboard/></Suspense>;
}

function Dashboard() {
  const router = useRouter();
  const param = useSearchParams().get("view");
  const view = param === "approved" || param === "rejected" || param === "history" ? param : "ocr";
  const title = { approved: "Approved applicants", rejected: "Globally rejected", ocr: "OCR server", history: "OCR server" }[view];
  const [data, setData] = useState<DashboardData>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [district, setDistrict] = useState("");
  const [marks, setMarks] = useState("");
  const [role, setRole] = useState<DashboardRole>("super_admin");
  const code = useRef("");
  const activeEmail = useRef("");

  async function load(secret: string, email = activeEmail.current) {
    setLoading(true);
    setError("");
    try {
      const headers: Record<string, string> = {
        Authorization: "Bearer " + secret,
      };
      if (email) headers["X-Admin-Email"] = email;
      const response = await fetch("/api/dashboard", {
        headers,
        cache: "no-store",
      });
      if (response.status === 400 || response.status === 401 || response.status === 403 || response.status === 503) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        clearAdminSession();
        setData(undefined);
        code.current = "";
        setError(body?.error ?? "Invalid email or password.");
        return;
      }
      if (!response.ok) throw new Error();
      const result: DashboardData = await response.json();
      const resolvedRole = result.role ?? "super_admin";
      code.current = secret;
      activeEmail.current = email;
      saveAdminSession({ email, secret, role: resolvedRole });
      if (resolvedRole === "tv_admin") {
        router.push("/tv-admin");
        return;
      }
      setRole(resolvedRole);
      setData(result);
    } catch {
      setError("Could not refresh the dashboard. Check the database connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const saved = readAdminSession();
    if (saved) queueMicrotask(() => void load(saved.secret, saved.email));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleLogout() {
    clearAdminSession();
    code.current = "";
    activeEmail.current = "";
    setData(undefined);
    setError("");
  }

  if (!data) return (
    <DashboardLogin
      loading={loading}
      error={error}
      onSubmit={(email, password) => void load(password, email)}
    />
  );

  const { applications, health } = data;
  const districts = [...new Set(applications.map(e => e.district))].sort();
  const filtered = applications.filter(e => matchesView(e, view) &&
    (!district || e.district === district) &&
    (!marks || (e.percent != null && (marks === "below" ? e.percent < 60 : e.percent >= Number(marks)))));
  const imports = applications.filter(a => a.imported_at).sort((a,b) => b.imported_at!.localeCompare(a.imported_at!));

  function inspect(row: Application) {
    router.push(`/applications/${encodeURIComponent(row.id)}?from=dashboard`);
  }

  return (
    <AppShell title={title} roleLabel={getRoleMeta(role).label} onLogout={handleLogout} actions={
      !(view === "ocr" && reviewing) && <div className="filters">
        {view !== "history" && <>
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
        </>}
        <button className="action" disabled={loading} aria-label="Refresh data" title="Refresh data" onClick={() => load(code.current)}>
          <RefreshCw size={17} className={loading ? "motion-safe:animate-spin" : ""}/>
        </button>
      </div>
    }>
      <DashboardNav
        view={view}
        toolbarRight={
          <div className="flex flex-wrap items-center gap-2.5 text-xs font-medium text-[#5C564E]" aria-live="polite">
            <span className="stage-dots hidden sm:inline-flex" aria-hidden="true" title="Imported · OCR · Review · Approved">
              <span style={{ background: "#CFDCEF" }} />
              <span style={{ background: "#D1CCE8" }} />
              <span style={{ background: "#F3E2A6" }} />
              <span style={{ background: "#C6DACB" }} />
            </span>
            {view !== "history" && !(view === "ocr" && reviewing) && (
              <>
                {view !== "ocr" && <span className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(38,33,27,0.09)] bg-white px-3 py-1 text-xs font-medium text-[#24211D]">
                  <Users size={13} />
                  {filtered.length} {filtered.length === 1 ? "applicant" : "applicants"}
                </span>}
                {(district || marks) && (
                  <button
                    className="rounded-full border border-[#E5CD84] bg-[#FAF4DF] px-3 py-1 text-xs font-medium text-[#4A3500] hover:bg-[#FFC20E] motion-safe:transition-colors"
                    onClick={() => { setDistrict(""); setMarks(""); }}
                  >
                    Clear filters
                  </button>
                )}
              </>
            )}
            <span className="text-[11px] text-[#6B655D]">
              Updated {new Date(health.checked_at).toLocaleTimeString()}
            </span>
            <button
              className="underline decoration-[rgba(38,33,27,0.28)] underline-offset-2 hover:text-[#24211D]"
              onClick={handleLogout}
            >
              Lock
            </button>
          </div>
        }
      />
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {view === "history" ? (
        <div className="grid items-start gap-5 lg:grid-cols-[2fr_3fr]">
          <section className="monitor space-y-3">
            <h2><Activity size={21}/>Server health</h2>
            <p>PostgreSQL · Connected at last refresh</p>
            <p>OCR workers · {health.workers ? health.healthy + " of " + health.workers + " healthy" : "No heartbeats recorded"}</p>
            {health.last_heartbeat && <p>Last heartbeat · {new Date(health.last_heartbeat).toLocaleString()}</p>}
            <p>Jobs · {health.queued} queued · {health.running} running · {health.failed} failed</p>
            {health.vision_worker && (
              <p>
                Cloudflare Vision ·{" "}
                {health.vision_worker.status === "ok"
                  ? `Online (${health.vision_worker.model ?? "Llama 3.2 Vision"})`
                  : health.vision_worker.status === "unconfigured"
                    ? "Not configured (using RapidOCR)"
                    : "Unreachable"}
              </p>
            )}
          </section>
          <section className="monitor">
            <h2><History size={21}/>Import history</h2>
            {!imports.length && <p>No recorded imports for active applications.</p>}
            {imports.map(row => (
              <button key={row.id} onClick={() => inspect(row)} className="block w-full border-t border-neutral-200 py-4 text-left hover:bg-neutral-50">
                <b>#{row.id} · {row.full_name || "Unnamed applicant"}</b>
                <p>{new Date(row.imported_at!).toLocaleString()} · {row.documents.length} documents · {row.issues.length} open checks</p>
              </button>
            ))}
          </section>
        </div>
      ) : view === "ocr" ? (
        <StudentRecords rows={filtered} applications={applications} loading={loading}
          accessCode={() => code.current} prepItems={[]} inspect={inspect}
          setReviewing={setReviewing} scope={district + "|" + marks}/>
      ) : !filtered.length ? (
        <div className="blank"><Users/><h2>{district || marks ? "No matching applicants" : "No records in this queue"}</h2></div>
      ) : (
        <div className="student-grid">
          {filtered.map(row => {
            const { id, district, percent, issues } = row;
            const [color, Icon] = view === "approved" ? ["green", BadgeCheck] as const : ["red", UserRoundX] as const;
            const reason = view === "rejected" ? "Confirmed marks below 490" : issues[0];
            const totalDocs = Math.max(5, row.documents.length);
            const readyDocs = row.documents.filter(d => d.availability === "available").length;
            const fillPct = Math.min(100, Math.round((readyDocs / totalDocs) * 100));
            const circumference = 94.25;
            const ringOffset = circumference * (1 - fillPct / 100);
            return (
              <button
                key={id}
                className={"student " + color}
                style={{ "--fill": `${Math.max(fillPct, 14) * 0.56}%` } as React.CSSProperties}
                onClick={() => inspect(row)}
              >
                <span className="flex items-center justify-between">
                  <span className="status">
                    <span className="ring-badge">
                      <svg className="ring-track" viewBox="0 0 34 34" aria-hidden="true">
                        <circle cx="17" cy="17" r="15" fill="none" stroke="currentColor" strokeOpacity="0.16" strokeWidth="2" />
                        <circle
                          cx="17"
                          cy="17"
                          r="15"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeDasharray={circumference}
                          strokeDashoffset={ringOffset}
                        />
                      </svg>
                      <Icon size={15} />
                    </span>
                    <span>{queueLabel(row)} · {readyDocs}/{totalDocs}</span>
                  </span>
                  <span className="open-record"><ArrowUpRight size={16} /></span>
                </span>
                <span className="block min-w-0">
                  <span className="block truncate font-mono text-[11px] font-medium text-[#5C564E]">{row.preferred_stream || "Application"} · #{id}</span>
                  <strong className="line-clamp-2">{row.full_name || "Unnamed applicant"}</strong>
                  <span className="flex items-center gap-1 text-xs text-[#5C564E]"><MapPin size={13}/><span className="truncate">{district}</span></span>
                  {reason && <span className="mt-2 flex items-center gap-1 text-xs font-medium text-[#7A2E1D]" title={reason}>
                    <CircleX className="shrink-0" size={13}/><span className="truncate">{reason}</span>
                  </span>}
                </span>
                <span className="metrics">
                  <span>Class 12<b>{percent == null ? "—" : Number(percent.toFixed(1)) + "%"}</b></span>
                  <span>Documents<b>{row.documents.length}</b></span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
