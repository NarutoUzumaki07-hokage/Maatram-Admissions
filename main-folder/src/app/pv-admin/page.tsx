"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Clock3, Flag, RefreshCw, UserCheck, Users } from "lucide-react";
import AppShell from "@/components/AppShell";
import DashboardLogin from "@/components/DashboardLogin";
import ApplicantCard, { classifyGender } from "@/components/ApplicantCard";
import { MeadowBanner, SurfacePanel, type MeadowItem } from "@/components/ui";
import { clearAdminSession, readAdminSession, saveAdminSession } from "@/lib/auth/session";
import type { DashboardRole } from "@/lib/auth/roles";
import type { Application } from "@/app/dashboard/data";
import { buildDistrictRollups, type PvStatus, type PvVolunteer } from "@/lib/pv/summary";
import { seedPvMeta, type PvMeta } from "@/lib/pv/mockData";
import { PV_NAV } from "./nav";
import DistrictFilterRail, { DistrictBadge } from "./DistrictFilterRail";
import VolunteerLeaderboard from "./VolunteerLeaderboard";
import PvAvailabilityCalendar, {
  type PvAvailabilitySlot,
  type PvVerifiedTimelineItem,
} from "./PvAvailabilityCalendar";
import PvResultDialog from "./PvResultDialog";
import VerifiedChecklistModal from "@/app/tv-admin/VerifiedChecklistModal";

type FilterTab = "all" | PvStatus;
const PAGE_SIZE = 9; // 3 cols × 3 rows

interface PvAssignmentRow {
  applicationId: string;
  status: PvStatus;
  volunteerId: string;
  volunteerName: string;
}

interface TvVerificationRaw {
  applicationId: string;
  volunteerName?: string;
  volunteerPhone?: string;
  comments?: string;
  completedAt?: string;
  updatedAt?: string;
  items?: Array<{ key: string; state: "verified" | "doubtful" | "mismatch"; note?: string }>;
}

interface PvDashboardPayload {
  role?: DashboardRole;
  source?: "json_server" | "disk_fallback";
  districts: string[];
  volunteers: PvVolunteer[];
  assignments: PvAssignmentRow[];
  availabilitySlots?: PvAvailabilitySlot[];
  teleVerifications: TvVerificationRaw[];
  applications: Application[];
}

export default function PvAdminPage() {
  return (
    <Suspense fallback={<p role="status" className="p-6 text-sm text-[#6B655D]">Loading PV dashboard…</p>}>
      <PvAdminInner />
    </Suspense>
  );
}

function PvAdminInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const selectedDistrict = searchParams.get("district") ?? "";

  const [data, setData] = useState<PvDashboardPayload>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<FilterTab>("all");
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [activeAppId, setActiveAppId] = useState<string | null>(null);
  const [checklistAppId, setChecklistAppId] = useState<string | null>(null);
  const [sessionCreds, setSessionCreds] = useState<{ code: string; email: string }>({ code: "", email: "" });
  const codeRef = useRef("");
  const emailRef = useRef("");

  async function load(secret: string, email = emailRef.current) {
    setLoading(true);
    setError("");
    try {
      const headers: Record<string, string> = { Authorization: "Bearer " + secret };
      if (email) headers["X-Admin-Email"] = email;
      const response = await fetch("/api/pv/dashboard", { headers, cache: "no-store" });
      if ([400, 401, 403, 503].includes(response.status)) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        clearAdminSession();
        setData(undefined);
        codeRef.current = "";
        setError(body?.error ?? "Invalid email or password.");
        return;
      }
      if (!response.ok) throw new Error();
      const result: PvDashboardPayload = await response.json();
      const resolvedRole = result.role ?? "pv_admin";
      codeRef.current = secret;
      emailRef.current = email;
      setSessionCreds({ code: secret, email });
      saveAdminSession({ email, secret, role: resolvedRole });
      setData(result);
    } catch {
      setError("Could not load PV mock data. Check that mock:server is running and try again.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const saved = readAdminSession();
    queueMicrotask(() => {
      if (saved && (saved.role === "pv_admin" || saved.role === "super_admin")) {
        void load(saved.secret, saved.email);
      }
    });
  }, []);

  function setDistrict(district: string) {
    setVisibleLimit(PAGE_SIZE);
    setTab("all");
    const params = new URLSearchParams(searchParams.toString());
    if (district) params.set("district", district);
    else params.delete("district");
    const qs = params.toString();
    router.replace(qs ? `/pv-admin?${qs}` : "/pv-admin", { scroll: false });
  }

  const pvApps = useMemo(() => data?.applications ?? [], [data]);
  const volunteers = useMemo(() => data?.volunteers ?? [], [data]);
  const districts = useMemo(() => data?.districts ?? [], [data]);
  const availabilitySlots = useMemo(() => data?.availabilitySlots ?? [], [data]);

  const metaById = useMemo(() => {
    const assignMap = new Map((data?.assignments ?? []).map((a) => [String(a.applicationId), a]));
    const tvMap = new Map((data?.teleVerifications ?? []).map((t) => [String(t.applicationId), t]));
    const map: Record<string, PvMeta> = {};

    for (const app of pvApps) {
      const base = seedPvMeta(app, volunteers);
      const asgn = assignMap.get(String(app.id));
      const tv = tvMap.get(String(app.id));
      const checklist = base.checklist.map((item) => {
        const live = tv?.items?.find((i) => i.key === item.key);
        return live ? { ...item, state: live.state, note: live.note ?? item.note } : item;
      });
      map[app.id] = {
        ...base,
        status: asgn?.status ?? base.status,
        volunteerId: asgn?.volunteerId ?? base.volunteerId,
        volunteerName: asgn?.volunteerName ?? base.volunteerName,
        tvVolunteer: tv?.volunteerName || base.tvVolunteer,
        tvNotes: tv?.comments?.trim() || base.tvNotes,
        checklist,
      };
    }
    return map;
  }, [data, pvApps, volunteers]);

  const districtRollups = useMemo(
    () =>
      buildDistrictRollups(
        districts,
        pvApps.map((app) => ({
          id: app.id,
          district: app.district,
          pvStatus: metaById[app.id]?.status ?? "pending",
          volunteerId: metaById[app.id]?.volunteerId,
          flagCount: metaById[app.id]?.tvFlags.length ?? 0,
        })),
        volunteers,
      ),
    [districts, pvApps, metaById, volunteers],
  );

  const districtApps = useMemo(() => {
    if (!selectedDistrict) return pvApps;
    const target = selectedDistrict.trim().toLowerCase();
    return pvApps.filter((app) => (app.district || "").trim().toLowerCase() === target);
  }, [pvApps, selectedDistrict]);

  const counts = useMemo(() => {
    let pending = 0;
    let assigned = 0;
    let completed = 0;
    for (const app of districtApps) {
      const s = metaById[app.id]?.status ?? "pending";
      if (s === "completed") completed += 1;
      else if (s === "assigned") assigned += 1;
      else pending += 1;
    }
    return { all: districtApps.length, pending, assigned, completed };
  }, [districtApps, metaById]);

  const filtered = useMemo(() => {
    if (tab === "all") return districtApps;
    return districtApps.filter((app) => (metaById[app.id]?.status ?? "pending") === tab);
  }, [districtApps, metaById, tab]);

  const shownCards = filtered.slice(0, visibleLimit);
  const activeApp = activeAppId ? pvApps.find((a) => a.id === activeAppId) ?? null : null;

  const verifiedTimelineItems = useMemo<PvVerifiedTimelineItem[]>(() => {
    const appById = new Map(pvApps.map((a) => [String(a.id), a]));
    const out: PvVerifiedTimelineItem[] = [];
    for (const tv of data?.teleVerifications ?? []) {
      const ts = tv.completedAt || tv.updatedAt;
      if (!ts) continue;
      const app = appById.get(String(tv.applicationId));
      if (!app) continue;
      out.push({
        applicationId: String(tv.applicationId),
        fullName: app.full_name || `Applicant #${tv.applicationId}`,
        mobile: app.mobile || "",
        district: app.district || "",
        volunteerName: tv.volunteerName || "TV Volunteer",
        volunteerPhone: tv.volunteerPhone,
        completedAt: ts,
      });
    }
    return out;
  }, [data, pvApps]);

  const meadowItems: MeadowItem[] = useMemo(() => {
    const source = districtApps.slice(0, 14);
    if (source.length === 0) {
      return [
        { id: "m-1", tone: "sky", flower: "tulip", completed: false },
        { id: "m-2", tone: "rose", flower: "peach_tulip", completed: false },
        { id: "m-3", tone: "sun", flower: "sunflower", completed: true },
      ];
    }
    return source.map((app) => {
      const g = classifyGender(app.gender);
      const st = metaById[app.id]?.status ?? "pending";
      return {
        id: app.id,
        tone: g === "girl" ? "rose" : g === "boy" ? "sky" : "honey",
        flower: g === "girl" ? "peach_tulip" : g === "boy" ? "tulip" : "marigold",
        completed: st === "completed",
      };
    });
  }, [districtApps, metaById]);

  async function cycleStatus(appId: string) {
    const cur = metaById[appId];
    if (!cur || !codeRef.current) return;
    const nextStatus: PvStatus =
      cur.status === "pending" ? "assigned" : cur.status === "assigned" ? "completed" : "pending";
    const app = pvApps.find((a) => a.id === appId);
    const matchingVol = volunteers.find(
      (v) => v.district.toLowerCase() === (app?.district || "").toLowerCase(),
    );
    const volunteerId = nextStatus === "pending" ? "" : cur.volunteerId || matchingVol?.id || "";
    const volunteerName = nextStatus === "pending" ? "" : cur.volunteerName || matchingVol?.name || "";

    const headers: Record<string, string> = {
      Authorization: "Bearer " + codeRef.current,
      "Content-Type": "application/json",
    };
    if (emailRef.current) headers["X-Admin-Email"] = emailRef.current;

    const res = await fetch("/api/pv/assignments", {
      method: "POST",
      headers,
      body: JSON.stringify({ applicationId: appId, status: nextStatus, volunteerId, volunteerName }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Could not save PV status.");
      return;
    }
    setError("");
    await load(codeRef.current, emailRef.current);
  }

  async function assignVolunteer(appId: string, volunteerId: string) {
    const cur = metaById[appId];
    if (!cur || !codeRef.current) return;
    const vol = volunteerId ? volunteers.find((v) => v.id === volunteerId) : undefined;
    const nextStatus: PvStatus = volunteerId
      ? cur.status === "completed" || cur.status === "selected"
        ? cur.status
        : "assigned"
      : "pending";
    const headers: Record<string, string> = {
      Authorization: "Bearer " + codeRef.current,
      "Content-Type": "application/json",
    };
    if (emailRef.current) headers["X-Admin-Email"] = emailRef.current;

    const res = await fetch("/api/pv/assignments", {
      method: "POST",
      headers,
      body: JSON.stringify({
        applicationId: appId,
        status: nextStatus,
        volunteerId,
        volunteerName: vol?.name ?? "",
      }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Could not update assignment.");
      return;
    }
    setError("");
    await load(codeRef.current, emailRef.current);
  }

  function handleLogout() {
    clearAdminSession();
    codeRef.current = "";
    emailRef.current = "";
    setSessionCreds({ code: "", email: "" });
    setData(undefined);
    router.push("/dashboard");
  }

  if (!data) {
    return (
      <DashboardLogin
        loading={loading}
        error={error}
        onSubmit={(email, password) => void load(password, email)}
      />
    );
  }

  return (
    <AppShell
      title="Physical Verification"
      subtitle={`District-scoped applicants · ${data.source === "json_server" ? "JSON Server live" : "mock/db.json fallback"}`}
      roleLabel="PV Admin"
      navItems={PV_NAV}
      onLogout={handleLogout}
      actions={
        <button
          type="button"
          className="action"
          disabled={loading}
          aria-label="Refresh applications"
          onClick={() => void load(codeRef.current)}
        >
          <RefreshCw size={16} className={loading ? "motion-safe:animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      }
    >
      {error && (
        <div role="alert" className="rounded-[16px] border border-[#E4B6A4] bg-[#FDF1EB] px-4 py-2.5 text-xs font-medium text-[#6E2E1C]">
          {error}
        </div>
      )}

      <MeadowBanner items={meadowItems} />

      <div className="space-y-4">
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_336px]">
          <div className="order-1 xl:order-2">
            <DistrictFilterRail
              rows={districtRollups}
              selectedDistrict={selectedDistrict}
              onSelectDistrict={setDistrict}
            />
          </div>

          <div className="order-2 xl:order-1">
            <SurfacePanel
              title={selectedDistrict ? "Applicants" : "All Students"}
              subtitle={
                <span className="inline-flex flex-wrap items-center gap-2">
                  {selectedDistrict && <DistrictBadge name={selectedDistrict} />}
                  <span className="font-mono tabular-nums">
                    {counts.all} students · {counts.pending} pending · {counts.assigned} assigned · {counts.completed} completed
                  </span>
                </span>
              }
              headerRight={
                <div className="flex flex-wrap items-center gap-2">
                  {selectedDistrict && (
                    <button
                      type="button"
                      onClick={() => setDistrict("")}
                      className="rounded-full border border-[rgba(38,33,27,0.12)] bg-white px-3 py-1.5 text-xs font-medium text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D] cursor-pointer"
                    >
                      Clear district
                    </button>
                  )}
                  <div
                    role="tablist"
                    aria-label="Filter applicants by physical verification status"
                    className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[rgba(38,33,27,0.09)] bg-white p-1"
                  >
                    {(
                      [
                        { id: "all", label: "All", count: counts.all },
                        { id: "pending", label: "Pending", count: counts.pending },
                        { id: "assigned", label: "Assigned", count: counts.assigned },
                        { id: "completed", label: "Completed", count: counts.completed },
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
                            setVisibleLimit(PAGE_SIZE);
                          }}
                          className={`rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer motion-safe:transition-colors ${
                            active
                              ? "bg-[#24211D] text-[#FFC20E]"
                              : "text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D]"
                          }`}
                        >
                          {item.label}{" "}
                          <span className="font-mono tabular-nums opacity-85">{item.count}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              }
            >
              {shownCards.length === 0 ? (
                <div className="blank min-h-[260px]">
                  <Users size={22} />
                  <h2>No applicants in this view</h2>
                  <p>
                    {selectedDistrict
                      ? `No verified applicants matched ${selectedDistrict} for this tab.`
                      : "Select a district on the right or switch tabs above."}
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                    {shownCards.map((app) => {
                      const gender = classifyGender(app.gender);
                      const meta = metaById[app.id];
                      const isGirl = gender === "girl";
                      const badgeBg =
                        meta.status === "completed"
                          ? isGirl
                            ? "bg-[#7C2D4F] text-white"
                            : "bg-[#1E3A5F] text-white"
                          : meta.status === "assigned"
                            ? "bg-[#FFC20E] text-[#24211D]"
                            : "bg-white/85 text-[#5C564E] border border-[rgba(38,33,27,0.14)]";

                      return (
                        <ApplicantCard
                          key={app.id}
                          app={app}
                          state={meta.status === "selected" ? "completed" : meta.status}
                          completed={meta.status === "completed"}
                          isSelected={activeAppId === app.id}
                          detail={meta.volunteerName}
                          onOpen={() => setActiveAppId(app.id)}
                          badge={
                            meta.tvFlags.length > 0 ? (
                              <span
                                title={`${meta.tvFlags.length} TV flag${meta.tvFlags.length === 1 ? "" : "s"}`}
                                className="inline-flex items-center gap-0.5 rounded-full border border-[#E5CD84] bg-[#FDF7E3] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#4F3700] tabular-nums"
                              >
                                <Flag size={9} aria-hidden="true" />
                                {meta.tvFlags.length}
                              </span>
                            ) : undefined
                          }
                          status={
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void cycleStatus(app.id);
                                }}
                                title={`PV status: ${meta.status} — click to cycle`}
                                aria-label={`Toggle PV status for ${app.full_name || "applicant"}`}
                                className={`pointer-events-auto grid size-8 shrink-0 place-items-center rounded-full cursor-pointer motion-safe:transition-colors ${badgeBg}`}
                              >
                                {meta.status === "completed" ? (
                                  <Check size={15} strokeWidth={2.5} />
                                ) : meta.status === "assigned" ? (
                                  <UserCheck size={14} />
                                ) : (
                                  <Clock3 size={14} />
                                )}
                              </button>
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold capitalize ${
                                  meta.status === "assigned"
                                    ? "bg-[#FFC20E]/85 text-[#24211D]"
                                    : meta.status === "completed"
                                      ? "bg-[#244B34]/12 text-[#1F4430]"
                                      : "bg-white/75 text-[#24211D]"
                                }`}
                              >
                                {meta.status}
                              </span>
                            </>
                          }
                        />
                      );
                    })}
                  </div>

                  {(filtered.length > shownCards.length || visibleLimit > PAGE_SIZE) && (
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      {filtered.length > shownCards.length && (
                        <button
                          type="button"
                          onClick={() => setVisibleLimit((n) => n + PAGE_SIZE)}
                          className="rounded-full border border-[rgba(38,33,27,0.14)] bg-white px-5 py-2 text-xs font-semibold text-[#24211D] hover:bg-[#FAF4DF] cursor-pointer"
                        >
                          Show {Math.min(PAGE_SIZE, filtered.length - shownCards.length)} more ({filtered.length - shownCards.length} left)
                        </button>
                      )}
                      {visibleLimit > PAGE_SIZE && (
                        <button
                          type="button"
                          onClick={() => setVisibleLimit(PAGE_SIZE)}
                          className="rounded-full border border-[rgba(38,33,27,0.14)] bg-white px-5 py-2 text-xs font-medium text-[#5C564E] hover:bg-[#F7F4EE] cursor-pointer"
                        >
                          Show fewer
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </SurfacePanel>
          </div>
        </div>

        {/* Row 2: Split layout matching TV Admin — Availability Calendar (left) + Leaderboard (right) */}
        <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-[minmax(0,1fr)_336px]">
          <PvAvailabilityCalendar
            slots={availabilitySlots}
            selectedDistrict={selectedDistrict}
            verifiedItems={verifiedTimelineItems}
            applications={pvApps}
            metaById={metaById}
            volunteers={volunteers}
            onAssign={assignVolunteer}
            onOpenStudent={(id) => setActiveAppId(id)}
            onOpenVerifiedStudent={(id) => setChecklistAppId(id)}
          />
          <VolunteerLeaderboard volunteers={volunteers} selectedDistrict={selectedDistrict} />
        </div>
      </div>

      {activeApp && metaById[activeApp.id] && (
        <PvResultDialog
          key={activeApp.id}
          app={activeApp}
          meta={metaById[activeApp.id]}
          accessCode={sessionCreds.code || undefined}
          adminEmail={sessionCreds.email || undefined}
          onClose={() => setActiveAppId(null)}
        />
      )}

      {checklistAppId && (
        <VerifiedChecklistModal
          key={checklistAppId}
          applicationId={checklistAppId}
          headers={{
            Authorization: "Bearer " + sessionCreds.code,
            ...(sessionCreds.email ? { "X-Admin-Email": sessionCreds.email } : {}),
          }}
          commentsAtTop
          readOnly
          onClose={() => setChecklistAppId(null)}
        />
      )}
    </AppShell>
  );
}
