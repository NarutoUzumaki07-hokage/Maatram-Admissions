"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  BadgeCheck,
  History,
  RefreshCw,
  SlidersHorizontal,
  UserRoundX,
  Users,
} from "lucide-react";
import ApplicantCard from "@/components/ApplicantCard";
import ApplicantResumeModal from "@/components/ApplicantResumeModal";
import { buildDashboardModalData } from "./toResumeModalData";
import StudentRecords from "./StudentRecords";
import AppShell from "@/components/AppShell";
import DashboardLogin from "@/components/DashboardLogin";
import DashboardNav from "@/components/DashboardNav";
import {
  MeadowBanner,
  SurfacePanel,
  type MeadowItem,
  type PastelTone,
} from "@/components/ui";
import { getRoleMeta, type DashboardRole } from "@/lib/auth/roles";
import { clearAdminSession, readAdminSession, saveAdminSession } from "@/lib/auth/session";
import { matchesView, queueLabel, type Application, type DashboardData } from "./data";

export default function DashboardPage() {
  return (
    <Suspense fallback={<p role="status" className="p-6 text-sm text-[#6B655D]">Loading dashboard…</p>}>
      <Dashboard />
    </Suspense>
  );
}

function Dashboard() {
  const router = useRouter();
  const param = useSearchParams().get("view");
  const view =
    param === "ocr" || param === "rejected" || param === "history" ? param : "approved";
  const title = {
    approved: "Approved applicants",
    rejected: "Globally rejected",
    ocr: "OCR server",
    history: "Health & history",
  }[view];

  const [data, setData] = useState<DashboardData>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [district, setDistrict] = useState("");
  const [marks, setMarks] = useState("");
  const [role, setRole] = useState<DashboardRole>("super_admin");
  const [accessCode, setAccessCode] = useState("");
  const [selectedId, setSelectedId] = useState<string>();
  const activeEmail = useRef("");

  async function load(secret: string, email = activeEmail.current) {
    setLoading(true);
    setError("");
    try {
      if (process.env.NODE_ENV === "development" && email.toLowerCase() === "volunteer@example.test") {
        const login = await fetch("/api/volunteer", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.toLowerCase(), password: secret }),
        });
        if (!login.ok) { setError("Could not sign in with those volunteer credentials."); return; }
        clearAdminSession();
        router.push("/volunteer");
        return;
      }
      const headers: Record<string, string> = {
        Authorization: "Bearer " + secret,
      };
      if (email) headers["X-Admin-Email"] = email;
      const response = await fetch("/api/dashboard", {
        headers,
        cache: "no-store",
      });
      if (
        response.status === 400 ||
        response.status === 401 ||
        response.status === 403 ||
        response.status === 503
      ) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        clearAdminSession();
        setData(undefined);
        setAccessCode("");
        setSelectedId(undefined);
        setError(body?.error ?? "Invalid email or password.");
        return;
      }
      if (!response.ok) throw new Error();
      const result: DashboardData = await response.json();
      const resolvedRole = result.role ?? "super_admin";
      setAccessCode(secret);
      activeEmail.current = email;
      saveAdminSession({ email, secret, role: resolvedRole });
      if (resolvedRole === "tv_admin") {
        router.push("/tv-admin");
        return;
      }
      if (resolvedRole === "pv_admin") {
        router.push("/pv-admin");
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
    setAccessCode("");
    setSelectedId(undefined);
    activeEmail.current = "";
    setData(undefined);
    setError("");
  }

  function inspect(row: Application) {
    router.push(`/applications/${encodeURIComponent(row.id)}?from=${view}`);
  }

  const meadowItems: MeadowItem[] = useMemo(() => {
    const apps = data?.applications ?? [];
    if (apps.length === 0) {
      return [
        { id: "m-1", tone: "sky", flower: "tulip", completed: false },
        { id: "m-2", tone: "sage", flower: "spire", completed: true },
        { id: "m-3", tone: "sun", flower: "sunflower", completed: true },
      ];
    }
    const toneCycle: PastelTone[] = ["sky", "sage", "lavender", "peach", "honey", "mint", "rose", "sun"];
    return apps.slice(0, 14).map((app, idx) => ({
      id: app.id,
      tone:
        app.queue === "all_clear"
          ? "sage"
          : app.queue === "globally_rejected" || app.queue === "admin_rejected"
            ? "rose"
            : toneCycle[idx % toneCycle.length],
      completed: app.queue === "all_clear" || app.ocr_state === "successful",
    }));
  }, [data]);

  if (!data) {
    return (
      <DashboardLogin
        loading={loading}
        error={error}
        onSubmit={(email, password) => void load(password, email)}
      />
    );
  }

  const { applications, health } = data;
  const districts = [...new Set(applications.map((e) => e.district))].sort();
  const filtered = applications.filter(
    (e) =>
      matchesView(e, view) &&
      (!district || e.district === district) &&
      (!marks || (e.percent != null && (marks === "below" ? e.percent < 60 : e.percent >= Number(marks))))
  );
  const selectedIndex = filtered.findIndex((row) => row.id === selectedId);
  const selected = filtered[selectedIndex];
  const StatusIcon = view === "approved" ? BadgeCheck : UserRoundX;
  const imports = applications
    .filter((a) => a.imported_at)
    .sort((a, b) => b.imported_at!.localeCompare(a.imported_at!));

  return (
    <AppShell
      title={title}
      roleLabel={getRoleMeta(role).label}
      onLogout={handleLogout}
      actions={
        !(view === "ocr" && reviewing) && (
          <div className="filters">
            {view !== "history" && (
              <>
                <SlidersHorizontal size={17} aria-hidden />
                <select aria-label="District" value={district} onChange={(e) => setDistrict(e.target.value)}>
                  <option value="">All districts</option>
                  {districts.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
                <select aria-label="Class 12 marks" value={marks} onChange={(e) => setMarks(e.target.value)}>
                  <option value="">All marks</option>
                  {[90, 80, 70, 60].map((m) => (
                    <option key={m} value={m}>
                      {m}% and above
                    </option>
                  ))}
                  <option value="below">Below 60%</option>
                </select>
              </>
            )}
            {view === "ocr" && <a href="/importer" className="action">Import CSV</a>}
            <button
              className="action"
              disabled={loading}
              aria-label="Refresh data"
              title="Refresh data"
              onClick={() => void load(accessCode)}
            >
              <RefreshCw size={17} className={loading ? "motion-safe:animate-spin" : ""} />
            </button>
          </div>
        )
      }
    >
      <DashboardNav
        view={view}
        toolbarRight={
          <div className="flex flex-wrap items-center gap-2.5 text-xs font-medium text-[#5C564E]" aria-live="polite">
            <span
              className="stage-dots hidden sm:inline-flex"
              aria-hidden="true"
              title="Imported · OCR · Review · Approved"
            >
              <span style={{ background: "#D2E4F6" }} />
              <span style={{ background: "#DAD5EF" }} />
              <span style={{ background: "#F6E6AC" }} />
              <span style={{ background: "#CDE2D3" }} />
            </span>
            {view !== "history" && !(view === "ocr" && reviewing) && (
              <>
                {view !== "ocr" && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(38,33,27,0.08)] bg-white px-3 py-1 text-xs font-medium text-[#24211D]">
                    <Users size={13} />
                    {filtered.length} {filtered.length === 1 ? "applicant" : "applicants"}
                  </span>
                )}
                {(district || marks) && (
                  <button
                    className="rounded-full border border-[#E8D28C] bg-[#FDF7E3] px-3 py-1 text-xs font-medium text-[#4F3700] hover:bg-[#FFC20E] motion-safe:transition-colors"
                    onClick={() => {
                      setDistrict("");
                      setMarks("");
                    }}
                  >
                    Clear filters
                  </button>
                )}
              </>
            )}
            <span className="text-[11px] font-mono text-[#6B655D] tabular-nums">
              Updated {new Date(health.checked_at).toLocaleTimeString()}
            </span>
          </div>
        }
      />

      {error && (
        <div
          role="alert"
          className="rounded-[18px] border border-[#E4B6A4] bg-[#FDF1EB] px-4 py-2.5 text-xs font-medium text-[#6E2E1C]"
        >
          {error}
        </div>
      )}

      {(view === "approved" || view === "rejected") && <MeadowBanner items={meadowItems} />}

      {view === "history" ? (
        <div className="grid items-start gap-4 lg:grid-cols-[2fr_3fr]">
          <SurfacePanel title="Server health" subtitle="Live backend & OCR worker status" className="space-y-3 text-sm text-[#5C564E]">
            <p className="flex justify-between gap-2 border-t border-[rgba(38,33,27,0.07)] pt-3">
              <span>PostgreSQL</span>
              <strong className="font-mono text-xs text-[#1F4430]">Connected</strong>
            </p>
            <p className="flex justify-between gap-2 border-t border-[rgba(38,33,27,0.07)] pt-3">
              <span>OCR workers</span>
              <strong className="font-mono text-xs text-[#24211D]">
                {health.workers ? `${health.healthy} of ${health.workers} healthy` : "No heartbeats recorded"}
              </strong>
            </p>
            {health.last_heartbeat && (
              <p className="flex justify-between gap-2 border-t border-[rgba(38,33,27,0.07)] pt-3">
                <span>Last heartbeat</span>
                <strong className="font-mono text-xs text-[#24211D] tabular-nums">
                  {new Date(health.last_heartbeat).toLocaleString()}
                </strong>
              </p>
            )}
            <p className="flex justify-between gap-2 border-t border-[rgba(38,33,27,0.07)] pt-3">
              <span>Jobs</span>
              <strong className="font-mono text-xs text-[#24211D] tabular-nums">
                {health.queued} queued · {health.running} running · {health.failed} failed
              </strong>
            </p>
            {health.vision_worker && (
              <p className="flex justify-between gap-2 border-t border-[rgba(38,33,27,0.07)] pt-3">
                <span>Cloudflare Vision</span>
                <strong className="font-mono text-xs text-[#24211D]">
                  {health.vision_worker.status === "ok"
                    ? `Online (${health.vision_worker.model ?? "Llama 3.2 Vision"})`
                    : health.vision_worker.status === "unconfigured"
                      ? "RapidOCR fallback"
                      : "Unreachable"}
                </strong>
              </p>
            )}
          </SurfacePanel>

          <SurfacePanel title="Import history" subtitle={`${imports.length} recorded import${imports.length === 1 ? "" : "s"}`}>
            {!imports.length ? (
              <div className="blank min-h-[160px]">
                <History size={22} />
                <p>No recorded imports for active applications.</p>
              </div>
            ) : (
              <div className="divide-y divide-[rgba(38,33,27,0.08)]">
                {imports.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => inspect(row)}
                    className="flex w-full items-center justify-between gap-3 py-3.5 text-left hover:bg-white/60 px-2 rounded-[12px] cursor-pointer motion-safe:transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-serif text-[16px] font-semibold text-[#24211D] truncate">
                        {row.full_name || "Unnamed applicant"}
                      </div>
                      <p className="font-mono text-[11px] text-[#6B655D] tabular-nums">
                        #{row.id} · {new Date(row.imported_at!).toLocaleString()} · {row.documents.length} docs · {row.issues.length} open
                      </p>
                    </div>
                    <ArrowUpRight size={15} className="shrink-0 text-[#5C564E]" />
                  </button>
                ))}
              </div>
            )}
          </SurfacePanel>
        </div>
      ) : view === "ocr" ? (
        <StudentRecords
          rows={filtered}
          applications={applications}
          loading={loading}
          accessCode={() => accessCode}
          prepItems={[]}
          inspect={inspect}
          setReviewing={setReviewing}
          scope={district + "|" + marks}
        />
      ) : (
        <SurfacePanel
          title={title}
          subtitle={view === "approved" ? "Approved for tele-verification" : "Confirmed Class 12 total below 490"}
        >
          {!filtered.length ? (
            <div className="blank min-h-[220px]">
              <Users size={22} />
              <h2>{district || marks ? "No matching applicants" : "No records in this queue"}</h2>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.map((row) => (
                <ApplicantCard
                  key={row.id}
                  app={row}
                  completed={view === "approved"}
                  detail={row.confirmed_total != null ? `Class 12 · ${row.confirmed_total}/${row.maximum_marks ?? 600}` : undefined}
                  onOpen={() => setSelectedId(row.id)}
                  status={
                    <>
                      <span className={`grid size-8 shrink-0 place-items-center rounded-full text-white ${view === "approved" ? "bg-[#244B34]" : "bg-[#853D31]"}`}>
                        <StatusIcon size={15} aria-hidden />
                      </span>
                      <span className="rounded-full bg-white/75 px-2.5 py-0.5 text-[10px] font-semibold text-[#24211D]">
                        {queueLabel(row)}
                      </span>
                    </>
                  }
                />
              ))}
            </div>
          )}
          {selected && (
            <ApplicantResumeModal
              key={selected.id}
              applicantId={selected.id}
              {...buildDashboardModalData(selected, undefined, null)}
              accessCode={accessCode}
              adminEmail={activeEmail.current || undefined}
              isAlreadyApproved={selected.queue === "all_clear"}
              applicationMeta={{
                version: selected.version,
                eligibility: selected.eligibility,
                totalSource: selected.total_source,
                confirmedTotal: selected.confirmed_total,
                queue: selected.queue,
                onHold: selected.on_hold,
                ocrEngine: selected.ocr_engine,
                checks: selected.checks,
              }}
              canPrev={selectedIndex > 0}
              canNext={selectedIndex < filtered.length - 1}
              onPrev={() => setSelectedId(filtered[selectedIndex - 1]?.id)}
              onNext={() => setSelectedId(filtered[selectedIndex + 1]?.id)}
              onRefresh={() => void load(accessCode)}
              onDecision={() => void load(accessCode)}
              onClose={() => setSelectedId(undefined)}
            />
          )}
        </SurfacePanel>
      )}
    </AppShell>
  );
}
