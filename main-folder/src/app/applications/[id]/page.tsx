"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Check, Users } from "lucide-react";
import AppShell from "@/components/AppShell";
import ApplicantResumeModal from "@/components/ApplicantResumeModal";
import DashboardLogin from "@/components/DashboardLogin";
import { getRoleMeta, type DashboardRole } from "@/lib/auth/roles";
import { clearAdminSession, readAdminSession, saveAdminSession } from "@/lib/auth/session";
import { buildDashboardModalData } from "@/app/dashboard/toResumeModalData";
import { TV_NAV } from "@/app/tv-admin/nav";
import type { DashboardData } from "@/app/dashboard/data";

type TvStatus = "unassigned" | "assigned" | "completed";

interface TvVolunteerOption {
  id: string;
  name: string;
}

interface TvAssignment {
  status: TvStatus;
  volunteerId: string;
}

function safeDecodeId(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export default function ApplicationDetailPage() {
  return (
    <Suspense fallback={<p role="status" className="p-6 text-sm text-[#6B655D]">Loading application…</p>}>
      <ApplicationDetail />
    </Suspense>
  );
}

function ApplicationDetail() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const fromParam = searchParams.get("from");
  const decodedId = safeDecodeId(typeof params.id === "string" ? params.id : "");

  const [data, setData] = useState<DashboardData>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [role, setRole] = useState<DashboardRole>("super_admin");
  const [assignments, setAssignments] = useState<Record<string, TvAssignment>>({});
  const [tvVolunteers, setTvVolunteers] = useState<TvVolunteerOption[]>([]);
  const codeRef = useRef("");
  const emailRef = useRef("");

  async function loadTvState(secret: string, email: string) {
    const headers: Record<string, string> = { Authorization: "Bearer " + secret };
    if (email) headers["X-Admin-Email"] = email;
    const res = await fetch("/api/v1/tv/dashboard", { headers, cache: "no-store" });
    if (!res.ok) return;
    const body = (await res.json()) as {
      items?: Array<{ application_id: string; tv_stage: TvStatus; volunteer_id: string | null }>;
      volunteers?: Array<{ id: string; name: string }>;
    };
    const nextMap: Record<string, TvAssignment> = {};
    for (const item of body.items ?? []) {
      nextMap[item.application_id] = {
        status: item.tv_stage,
        volunteerId: item.volunteer_id ?? "",
      };
    }
    setAssignments(nextMap);
    setTvVolunteers((body.volunteers ?? []).map((v) => ({ id: v.id, name: v.name })));
  }

  async function load(secret: string, email = emailRef.current) {
    setLoading(true);
    setError("");
    try {
      const headers: Record<string, string> = { Authorization: "Bearer " + secret };
      if (email) headers["X-Admin-Email"] = email;
      const response = await fetch("/api/dashboard", { headers, cache: "no-store" });
      if (response.status === 400 || response.status === 401 || response.status === 403 || response.status === 503) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        clearAdminSession();
        setData(undefined);
        codeRef.current = "";
        setError(body?.error ?? "Invalid email or password.");
        return;
      }
      if (!response.ok) throw new Error();
      const result: DashboardData = await response.json();
      const resolvedRole = result.role ?? "super_admin";
      codeRef.current = secret;
      emailRef.current = email;
      saveAdminSession({ email, secret, role: resolvedRole });
      setRole(resolvedRole);
      setAccessCode(secret);
      setData(result);
      if (resolvedRole === "tv_admin") void loadTvState(secret, email);
    } catch {
      setError("Could not load this application. Check the connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const saved = readAdminSession();
    queueMicrotask(() => {
      if (saved) void load(saved.secret, saved.email);
    });
  }, []);

  async function updateAssignment(appId: string, nextVolunteerId: string) {
    const secret = codeRef.current;
    if (!secret) return;
    setError("");
    const headers: Record<string, string> = {
      Authorization: "Bearer " + secret,
      "Content-Type": "application/json",
    };
    if (emailRef.current) headers["X-Admin-Email"] = emailRef.current;
    const res = nextVolunteerId
      ? await fetch("/api/v1/tv/assignments", {
          method: "POST",
          headers,
          body: JSON.stringify({ applicationId: appId, volunteerId: nextVolunteerId }),
        })
      : await fetch(`/api/v1/tv/assignments/${encodeURIComponent(appId)}`, {
          method: "DELETE",
          headers,
        });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Could not update assignment.");
      return;
    }
    await loadTvState(secret, emailRef.current);
  }

  function handleLogout() {
    clearAdminSession();
    codeRef.current = "";
    emailRef.current = "";
    setAccessCode("");
    setData(undefined);
    setError("");
    router.push("/dashboard");
  }

  const isTv = fromParam === "tv-admin" || role === "tv_admin";
  const sourceView = fromParam === "ocr" || fromParam === "history" ? fromParam : null;
  const backHref = isTv ? "/tv-admin" : sourceView ? `/dashboard?view=${sourceView}` : "/dashboard";
  const backLabel = isTv ? "Back to Admissions" : "Back to Dashboard";
  const fromQuery = isTv ? "tv-admin" : sourceView ?? "dashboard";

  const visibleList = useMemo(() => {
    if (!data) return [];
    if (isTv) {
      return data.applications.filter(
        (app) => app.queue === "all_clear" || app.stage === "tele_verification_ready"
      );
    }
    return data.applications;
  }, [data, isTv]);

  const activeApp = useMemo(() => {
    if (!data) return null;
    return data.applications.find((app) => String(app.id) === decodedId) ?? null;
  }, [data, decodedId]);

  const activeIndex = activeApp
    ? visibleList.findIndex((app) => String(app.id) === String(activeApp.id))
    : -1;

  const modalData = useMemo(() => {
    if (!activeApp) return null;
    return {
      applicantId: activeApp.id,
      ...buildDashboardModalData(activeApp, undefined, null),
    };
  }, [activeApp]);

  if (!data) {
    return (
      <DashboardLogin
        loading={loading}
        error={error}
        onSubmit={(email, password) => void load(password, email)}
      />
    );
  }

  const currentAssignment: TvAssignment = activeApp
    ? (assignments[activeApp.id] ?? { status: "unassigned", volunteerId: "" })
    : { status: "unassigned", volunteerId: "" };

  return (
    <AppShell
      title={activeApp?.full_name || "Application"}
      subtitle={activeApp ? `#${activeApp.id} · ${activeApp.district}` : `Application #${decodedId}`}
      roleLabel={isTv ? "TV Admin" : getRoleMeta(role).label}
      navItems={isTv ? TV_NAV : undefined}
      onLogout={handleLogout}
      hideHeader={Boolean(activeApp && modalData)}
    >
      {error && (
        <p role="alert" className="text-sm text-[#7A2E1D]">
          {error}
        </p>
      )}
      {!activeApp || !modalData ? (
        <div className="rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#F6F3EC] p-8 text-center space-y-3">
          <div className="mx-auto grid size-11 place-items-center rounded-full bg-white text-[#5C564E] border border-[rgba(38,33,27,0.08)]">
            <Users size={20} />
          </div>
          <h2 className="font-serif text-xl font-semibold text-[#24211D]">Application not found</h2>
          <p className="text-sm text-[#6B655D]">
            No application matching <span className="font-mono">#{decodedId}</span> was found in the active queue.
          </p>
          <button
            type="button"
            onClick={() => router.push(backHref)}
            className="mt-2 inline-flex items-center rounded-full bg-[#FFC20E] px-5 py-2 text-xs font-semibold text-[#24211D] hover:bg-[#EAB000] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
          >
            {backLabel}
          </button>
        </div>
      ) : (
        <ApplicantResumeModal
          key={activeApp.id}
          layout="page"
          backLabel={backLabel}
          applicantId={modalData.applicantId}
          mapped={modalData.mapped}
          scoreReport={modalData.scoreReport}
          prepItems={modalData.prepItems}
          parsedDocs={modalData.parsedDocs}
          accessCode={accessCode}
          adminEmail={emailRef.current || undefined}
          docIdByCategory={modalData.docIdByCategory}
          canPrev={activeIndex > 0}
          canNext={activeIndex >= 0 && activeIndex < visibleList.length - 1}
          isAlreadyApproved={activeApp.queue === "all_clear"}
          applicationMeta={{
            version: activeApp.version,
            eligibility: activeApp.eligibility,
            totalSource: activeApp.total_source,
            confirmedTotal: activeApp.confirmed_total,
            queue: activeApp.queue,
            onHold: activeApp.on_hold,
            ocrEngine: activeApp.ocr_engine,
            checks: activeApp.checks,
          }}
          onPrev={() => {
            if (activeIndex > 0) {
              router.push(`/applications/${encodeURIComponent(visibleList[activeIndex - 1].id)}?from=${fromQuery}`);
            }
          }}
          onNext={() => {
            if (activeIndex >= 0 && activeIndex < visibleList.length - 1) {
              router.push(`/applications/${encodeURIComponent(visibleList[activeIndex + 1].id)}?from=${fromQuery}`);
            }
          }}
          onRefresh={() => {
            if (!isTv && codeRef.current) void load(codeRef.current);
          }}
          onDecision={() => {
            if (!isTv && codeRef.current) void load(codeRef.current);
          }}
          onClose={() => router.push(backHref)}
          footerSlot={
            isTv ? (
              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor="app-assign-volunteer">
                  Assign volunteer
                </label>
                <select
                  id="app-assign-volunteer"
                  value={currentAssignment.volunteerId}
                  disabled={currentAssignment.status === "completed"}
                  onChange={(e) => void updateAssignment(activeApp.id, e.target.value)}
                  className="rounded-[10px] border border-[rgba(38,33,27,0.14)] bg-white px-3 py-2 text-xs font-medium text-[#24211D] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#2C4768]"
                >
                  <option value="">Unassigned</option>
                  {tvVolunteers.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
                <span
                  className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#FAF4DF] border border-[#E8D28C] px-3 py-2 text-xs font-semibold text-[#4F3700]"
                >
                  <Check size={14} />
                  {currentAssignment.status === "completed"
                    ? "Completed"
                    : currentAssignment.status === "assigned"
                      ? "Assigned"
                      : "Unassigned"}
                </span>
              </div>
            ) : undefined
          }
        />
      )}
    </AppShell>
  );
}
