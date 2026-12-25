"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Check,
  Clock3,
  Phone,
  RefreshCw,
  Trophy,
  UserCheck,
  Users,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import DashboardLogin from "@/components/DashboardLogin";
import { MeadowBanner, SurfacePanel, type MeadowItem } from "@/components/ui";
import { clearAdminSession, readAdminSession, saveAdminSession } from "@/lib/auth/session";
import type { Application, DashboardData } from "@/app/dashboard/data";
import { SLOT_TONES, formatTimeShort, type SlotColor } from "@/lib/tv/schedule";
import { TV_NAV } from "./nav";
import ApplicantCard, { classifyGender } from "@/components/ApplicantCard";
import { VerificationTimeline, type VerifiedTimelineItem } from "./VerificationTimeline";
import VerifiedChecklistModal from "./VerifiedChecklistModal";

type TvStatus = "pending" | "assigned" | "completed";
type FilterTab = "all" | "pending" | "assigned" | "completed";

interface TvAssignment {
  status: TvStatus;
  volunteerId: string;
  volunteer: string;
}

interface TvVolunteerRow {
  id: string;
  name: string;
  phone?: string | null;
  color?: string | null;
  assigned_count: number;
  completed_count: number;
}

interface TvAvailabilitySlot {
  id: string;
  volunteer_id: string;
  volunteer_name: string;
  phone: string | null;
  color: string | null;
  date: string;
  start_time: string;
  end_time: string;
}

interface TvDashboardItem {
  application_id: string;
  full_name: string | null;
  mobile: string | null;
  gender: string | null;
  tv_stage: "unassigned" | "assigned" | "completed";
  volunteer_id: string | null;
  volunteer_name: string | null;
  completed_at: string | null;
}

interface GroupedVolunteerAvailability {
  volunteerId: string;
  name: string;
  phone: string | null;
  color: SlotColor;
  primaryRange: string;
  extraCount: number;
  allRanges: string;
}

const MAX_APPLICANT_CARDS = 9; // 3 cols × 3 rows
const MAX_AVAILABILITY_CARDS = 6; // 2 cols × 3 rows
const MAX_LEADERBOARD_CARDS = 6; // 2 cols × 3 rows

function istTodayIso(offsetDays = 0): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(
    new Date(Date.now() + offsetDays * 86_400_000)
  );
}

function asSlotColor(color?: string | null): SlotColor {
  if (color && color in SLOT_TONES) return color as SlotColor;
  return "sage";
}

function groupByVolunteer(slots: TvAvailabilitySlot[], targetDate: string): GroupedVolunteerAvailability[] {
  const byVol = new Map<string, TvAvailabilitySlot[]>();
  for (const s of slots) {
    if (s.date !== targetDate) continue;
    const list = byVol.get(s.volunteer_id) ?? [];
    list.push(s);
    byVol.set(s.volunteer_id, list);
  }
  const grouped: GroupedVolunteerAvailability[] = [];
  for (const [volunteerId, list] of byVol.entries()) {
    list.sort((a, b) => a.start_time.localeCompare(b.start_time));
    const ranges = list.map((s) => `${formatTimeShort(s.start_time)} – ${formatTimeShort(s.end_time)}`);
    grouped.push({
      volunteerId,
      name: list[0].volunteer_name,
      phone: list[0].phone,
      color: asSlotColor(list[0].color),
      primaryRange: ranges[0],
      extraCount: Math.max(0, ranges.length - 1),
      allRanges: ranges.join(", "),
    });
  }
  return grouped.sort((a, b) => a.allRanges.localeCompare(b.allRanges) || a.name.localeCompare(b.name));
}

export default function TvAdminPage() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<FilterTab>("all");
  const [selectedId, setSelectedId] = useState<string>("");
  const [assignments, setAssignments] = useState<Record<string, TvAssignment>>({});
  const [assignedByVolunteer, setAssignedByVolunteer] = useState<Record<string, Array<{ id: string; name: string; gender: string | null }>>>({});
  const [tvVolunteers, setTvVolunteers] = useState<TvVolunteerRow[]>([]);
  const [availabilitySlots, setAvailabilitySlots] = useState<TvAvailabilitySlot[]>([]);
  const [timelineItems, setTimelineItems] = useState<VerifiedTimelineItem[]>([]);
  const [todayIso, setTodayIso] = useState<string>("");
  const [tomorrowIso, setTomorrowIso] = useState<string>("");
  const [availDay, setAvailDay] = useState<"today" | "tomorrow">("today");

  const [showAllApps, setShowAllApps] = useState(false);
  const [showAllAvail, setShowAllAvail] = useState(false);
  const [showAllLeaders, setShowAllLeaders] = useState(false);

  const [activeChecklistId, setActiveChecklistId] = useState<string | null>(null);
  const [checklistHeaders, setChecklistHeaders] = useState<Record<string, string>>({});

  const codeRef = useRef("");
  const emailRef = useRef("");

  function authHeaders(secret = codeRef.current, email = emailRef.current): Record<string, string> {
    const headers: Record<string, string> = { Authorization: "Bearer " + secret };
    if (email) headers["X-Admin-Email"] = email;
    return headers;
  }

  async function loadTvState(secret: string, email: string) {
    const res = await fetch("/api/v1/tv/dashboard", {
      headers: authHeaders(secret, email),
      cache: "no-store",
    });
    if (!res.ok) return;
    const body = (await res.json()) as {
      today?: string;
      tomorrow?: string;
      items?: TvDashboardItem[];
      volunteers?: TvVolunteerRow[];
      availability?: TvAvailabilitySlot[];
    };
    const next: Record<string, TvAssignment> = {};
    const byVol: Record<string, Array<{ id: string; name: string; gender: string | null }>> = {};
    const completed: VerifiedTimelineItem[] = [];
    for (const item of body.items ?? []) {
      next[item.application_id] = {
        status: item.tv_stage === "unassigned" ? "pending" : item.tv_stage,
        volunteerId: item.volunteer_id ?? "",
        volunteer: item.volunteer_name ?? "",
      };
      if (item.tv_stage === "assigned" && item.volunteer_id) {
        (byVol[item.volunteer_id] ??= []).push({
          id: item.application_id,
          name: item.full_name || `#${item.application_id}`,
          gender: item.gender,
        });
      }
      if (item.tv_stage === "completed" && item.completed_at) {
        completed.push({
          application_id: item.application_id,
          full_name: item.full_name,
          mobile: item.mobile,
          gender: item.gender,
          volunteer_name: item.volunteer_name,
          completed_at: item.completed_at,
        });
      }
    }
    setAssignments(next);
    setAssignedByVolunteer(byVol);
    setTimelineItems(completed);
    setTvVolunteers(body.volunteers ?? []);
    setAvailabilitySlots(body.availability ?? []);
    if (body.today) setTodayIso(body.today);
    if (body.tomorrow) setTomorrowIso(body.tomorrow);
  }

  async function load(secret: string, email = emailRef.current) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/dashboard", {
        headers: authHeaders(secret, email),
        cache: "no-store",
      });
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
      if (resolvedRole !== "tv_admin" && resolvedRole !== "super_admin") {
        setError("This workspace is for Tele-Verification Admin accounts.");
        return;
      }
      codeRef.current = secret;
      emailRef.current = email;
      saveAdminSession({ email, secret, role: resolvedRole });
      setData(result);
      void loadTvState(secret, email);
    } catch {
      setError("Could not load OCR-verified applications. Check the connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const saved = readAdminSession();
    queueMicrotask(() => {
      setTodayIso(istTodayIso(0));
      setTomorrowIso(istTodayIso(1));
      if (saved && (saved.role === "tv_admin" || saved.role === "super_admin")) {
        void load(saved.secret, saved.email);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function assignVolunteer(appId: string, volunteerId: string) {
    const secret = codeRef.current;
    if (!secret) return;
    setError("");
    const headers: Record<string, string> = {
      ...authHeaders(secret, emailRef.current),
      "Content-Type": "application/json",
    };
    const res = volunteerId
      ? await fetch("/api/v1/tv/assignments", {
          method: "POST",
          headers,
          body: JSON.stringify({ applicationId: appId, volunteerId }),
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

  const verifiedApps = useMemo(() => {
    if (!data) return [] as Application[];
    return data.applications.filter(
      (app) => app.queue === "all_clear" || app.stage === "tele_verification_ready"
    );
  }, [data]);

  function getStatus(appId: string): TvAssignment {
    return assignments[appId] ?? { status: "pending", volunteerId: "", volunteer: "" };
  }

  const counts = useMemo(() => {
    let pending = 0;
    let assigned = 0;
    let completed = 0;
    for (const app of verifiedApps) {
      const s = assignments[app.id]?.status ?? "pending";
      if (s === "completed") completed += 1;
      else if (s === "assigned") assigned += 1;
      else pending += 1;
    }
    return { all: verifiedApps.length, pending, assigned, completed };
  }, [verifiedApps, assignments]);

  const filtered = useMemo(() => {
    if (tab === "all") return verifiedApps;
    return verifiedApps.filter((app) => (assignments[app.id]?.status ?? "pending") === tab);
  }, [verifiedApps, assignments, tab]);

  const extraApps = Math.max(0, filtered.length - MAX_APPLICANT_CARDS);
  const shownApps = showAllApps ? filtered : filtered.slice(0, MAX_APPLICANT_CARDS);

  const selectedAvailDate = availDay === "today" ? todayIso : tomorrowIso;
  const availableVolunteers = useMemo(
    () => groupByVolunteer(availabilitySlots, selectedAvailDate),
    [availabilitySlots, selectedAvailDate]
  );
  const extraAvail = Math.max(0, availableVolunteers.length - MAX_AVAILABILITY_CARDS);
  const shownAvail = showAllAvail ? availableVolunteers : availableVolunteers.slice(0, MAX_AVAILABILITY_CARDS);

  const rankedVolunteers = useMemo(
    () =>
      [...tvVolunteers].sort(
        (a, b) =>
          b.completed_count - a.completed_count ||
          b.assigned_count - a.assigned_count ||
          a.name.localeCompare(b.name)
      ),
    [tvVolunteers]
  );
  const extraLeaders = Math.max(0, rankedVolunteers.length - MAX_LEADERBOARD_CARDS);
  const shownLeaders = showAllLeaders ? rankedVolunteers : rankedVolunteers.slice(0, MAX_LEADERBOARD_CARDS);

  const activeSelected =
    verifiedApps.find((a) => a.id === selectedId) ?? filtered[0] ?? verifiedApps[0] ?? null;

  const meadowItems: MeadowItem[] = useMemo(() => {
    const source = verifiedApps.slice(0, 14);
    if (source.length === 0) {
      return [
        { id: "m-1", tone: "sky", flower: "tulip", completed: false },
        { id: "m-2", tone: "rose", flower: "peach_tulip", completed: false },
        { id: "m-3", tone: "sun", flower: "sunflower", completed: true },
      ];
    }
    return source.map((app) => {
      const g = classifyGender(app.gender);
      const st = assignments[app.id]?.status ?? "pending";
      return {
        id: app.id,
        tone: g === "girl" ? "rose" : g === "boy" ? "sky" : "honey",
        flower: g === "girl" ? "peach_tulip" : g === "boy" ? "tulip" : "marigold",
        completed: st === "completed",
      };
    });
  }, [verifiedApps, assignments]);

  function cycleStatus(appId: string) {
    const current = getStatus(appId);
    if (current.status === "pending" && tvVolunteers[0]) {
      void assignVolunteer(appId, tvVolunteers[0].id);
    } else if (current.status === "assigned") {
      router.push(`/applications/${encodeURIComponent(appId)}?from=tv-admin`);
    }
    setSelectedId(appId);
  }

  function openChecklist(applicationId: string) {
    setChecklistHeaders(authHeaders());
    setActiveChecklistId(applicationId);
  }

  function handleLogout() {
    clearAdminSession();
    codeRef.current = "";
    emailRef.current = "";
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
      title="Tele-Verification"
      subtitle="OCR-verified applicants, volunteer availability, verification timeline, and leaderboard"
      roleLabel="TV Admin"
      navItems={TV_NAV}
      onLogout={handleLogout}
      actions={
        <button
          type="button"
          className="action"
          disabled={loading}
          aria-label="Refresh verified applications"
          onClick={() => void load(codeRef.current)}
        >
          <RefreshCw size={16} className={loading ? "motion-safe:animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      }
    >
      <MeadowBanner items={meadowItems} />

      <div className="space-y-4">
        {/* Row 1: Admissions (max 3 rows) + Today's / Tomorrow's Availability (2 cols × max 3 rows) */}
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-4 items-stretch">
          <SurfacePanel
            title="Admissions"
            subtitle={`${counts.completed} of ${counts.all} completed · ${counts.assigned} assigned`}
            className="flex flex-col"
            headerRight={
              <div
                role="tablist"
                aria-label="Filter applicants by tele-verification status"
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
                        setShowAllApps(false);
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
            }
          >
            {filtered.length === 0 ? (
              <div className="blank min-h-[260px]">
                <Users size={22} />
                <h2>No applicants in this view</h2>
                <p>
                  {counts.all === 0
                    ? "OCR-verified applications will appear here once approved in the OCR dashboard."
                    : "Switch tabs above to see other applicants."}
                </p>
              </div>
            ) : (
              <div className="relative flex-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {shownApps.map((app) => {
                    const gender = classifyGender(app.gender);
                    const assign = getStatus(app.id);
                    const isGirl = gender === "girl";
                    const badgeBg =
                      assign.status === "completed"
                        ? isGirl
                          ? "bg-[#7C2D4F] text-white"
                          : "bg-[#1E3A5F] text-white"
                        : assign.status === "assigned"
                          ? "bg-[#FFC20E] text-[#24211D]"
                          : "bg-white/85 text-[#5C564E] border border-[rgba(38,33,27,0.14)]";

                    return (
                      <ApplicantCard
                        key={app.id}
                        app={app}
                        completed={assign.status === "completed"}
                        isSelected={activeSelected?.id === app.id}
                        detail={assign.volunteer}
                        onOpen={() => {
                          setSelectedId(app.id);
                          router.push(`/applications/${encodeURIComponent(app.id)}?from=tv-admin`);
                        }}
                        status={
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                cycleStatus(app.id);
                              }}
                              title={`Status: ${assign.status} — click to cycle`}
                              aria-label={`Toggle status for ${app.full_name || "applicant"} (currently ${assign.status})`}
                              className={`pointer-events-auto grid size-8 shrink-0 place-items-center rounded-full cursor-pointer motion-safe:transition-colors ${badgeBg}`}
                            >
                              {assign.status === "completed" ? (
                                <Check size={15} strokeWidth={2.5} />
                              ) : assign.status === "assigned" ? (
                                <UserCheck size={14} />
                              ) : (
                                <Clock3 size={14} />
                              )}
                            </button>

                            <span className="rounded-full bg-white/75 px-2.5 py-0.5 text-[10px] font-semibold capitalize text-[#24211D]">
                              {assign.status}
                            </span>
                          </>
                        }
                      />
                    );
                  })}
                </div>

                {extraApps > 0 && !showAllApps && (
                  <div className="pointer-events-none relative -mt-12 flex items-end justify-center bg-gradient-to-t from-[#FAF8F3] via-[#FAF8F3]/90 to-transparent pt-14 pb-1">
                    <button
                      type="button"
                      onClick={() => setShowAllApps(true)}
                      className="pointer-events-auto cursor-pointer rounded-full border border-[rgba(38,33,27,0.16)] bg-white px-4 py-1.5 text-xs font-semibold text-[#24211D] shadow-sm hover:bg-[#FDF7E3]"
                    >
                      +{extraApps} more · Show all
                    </button>
                  </div>
                )}
                {extraApps > 0 && showAllApps && (
                  <div className="mt-4 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowAllApps(false)}
                      className="cursor-pointer rounded-full border border-[rgba(38,33,27,0.14)] bg-white px-4 py-1.5 text-xs font-medium text-[#5C564E] hover:bg-[#F7F4EE]"
                    >
                      Show fewer
                    </button>
                  </div>
                )}
              </div>
            )}
          </SurfacePanel>

          {/* NEW-01: Today's / Tomorrow's Volunteer Availability Grid (2 cols × max 3 rows) */}
          <SurfacePanel
            title={
              <span>
                <span className="rounded-md bg-[#FDF7E3] px-1.5 py-0.5 text-[#4F3700]">
                  {availDay === "today" ? "Today’s" : "Tomorrow’s"}
                </span>{" "}
                Availability
              </span>
            }
            subtitle={`${availableVolunteers.length} volunteer${availableVolunteers.length === 1 ? "" : "s"} available`}
            className="flex h-full flex-col"
            headerRight={
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  role="group"
                  aria-label="Choose availability day"
                  className="inline-flex rounded-full border border-[rgba(38,33,27,0.09)] bg-white p-0.5 text-[11px]"
                >
                  {(["today", "tomorrow"] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={availDay === d}
                      onClick={() => {
                        setAvailDay(d);
                        setShowAllAvail(false);
                      }}
                      className={`rounded-full px-2.5 py-1 font-medium capitalize cursor-pointer motion-safe:transition-colors ${
                        availDay === d
                          ? "bg-[#24211D] text-[#FFC20E]"
                          : "text-[#5C564E] hover:text-[#24211D]"
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
                <Link
                  href="/tv-admin/schedule"
                  title="Open full volunteer calendar"
                  className="inline-flex items-center gap-1 rounded-full border border-[rgba(38,33,27,0.12)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#24211D] hover:bg-[#FDF7E3]"
                >
                  <CalendarDays size={12} />
                  <span>Calendar</span>
                </Link>
              </div>
            }
          >
            {availableVolunteers.length === 0 ? (
              <div className="grid flex-1 min-h-[200px] place-content-center justify-items-center gap-2 rounded-2xl border border-dashed border-black/15 bg-white/70 p-4 text-center text-xs text-[#5C564E]">
                <CalendarDays size={20} className="opacity-70" />
                <p>No volunteers marked available {availDay}.</p>
                <Link
                  href="/tv-admin/schedule"
                  className="rounded-full bg-[#FFC20E] px-3 py-1 font-semibold text-[#24211D] hover:bg-[#EAB000]"
                >
                  View calendar
                </Link>
              </div>
            ) : (
              <div className="relative flex-1">
                <div className="grid grid-cols-2 gap-2.5">
                  {shownAvail.map((vol) => {
                    const tone = SLOT_TONES[vol.color];
                    return (
                      <div
                        key={vol.volunteerId}
                        title={vol.allRanges}
                        style={{
                          backgroundColor: tone.bg,
                          borderColor: tone.border,
                          color: tone.ink,
                        }}
                        className="flex min-w-0 flex-col justify-between gap-2 rounded-[18px] border p-3"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-serif text-sm font-semibold leading-tight text-[#24211D]">
                            {vol.name}
                          </div>
                          <div className="mt-1 inline-flex max-w-full items-center gap-1 truncate font-mono text-[10px] tabular-nums opacity-90">
                            <Phone size={9} className="shrink-0" aria-hidden />
                            <span className="truncate">{vol.phone || "No phone"}</span>
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="rounded-lg bg-white/80 px-2 py-1 font-mono text-[10px] font-semibold leading-tight text-[#24211D] tabular-nums">
                            {vol.primaryRange}
                          </div>
                          {vol.extraCount > 0 && (
                            <div className="text-[10px] font-medium opacity-85">
                              +{vol.extraCount} more slot{vol.extraCount === 1 ? "" : "s"}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {extraAvail > 0 && !showAllAvail && (
                  <div className="pointer-events-none relative -mt-10 flex items-end justify-center bg-gradient-to-t from-[#FAF8F3] via-[#FAF8F3]/90 to-transparent pt-12 pb-1">
                    <button
                      type="button"
                      onClick={() => setShowAllAvail(true)}
                      className="pointer-events-auto cursor-pointer rounded-full border border-[rgba(38,33,27,0.16)] bg-white px-3.5 py-1 text-xs font-semibold text-[#24211D] shadow-sm hover:bg-[#FDF7E3]"
                    >
                      +{extraAvail} more
                    </button>
                  </div>
                )}
                {extraAvail > 0 && showAllAvail && (
                  <div className="mt-3 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowAllAvail(false)}
                      className="cursor-pointer rounded-full border border-[rgba(38,33,27,0.14)] bg-white px-3.5 py-1 text-xs font-medium text-[#5C564E] hover:bg-[#F7F4EE]"
                    >
                      Show fewer
                    </button>
                  </div>
                )}
              </div>
            )}
          </SurfacePanel>
        </div>

        {/* Row 2: Student Verification Timeline Calendar + Volunteers Leaderboard Grid (2 cols × max 3 rows) */}
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-4 items-stretch">
          <VerificationTimeline
            today={todayIso}
            items={timelineItems}
            onSelect={openChecklist}
          />

          <SurfacePanel
            title={
              <span className="inline-flex items-center gap-2">
                <Trophy size={22} className="shrink-0 text-[#9E7510]" aria-hidden="true" />
                <span>Leaderboard</span>
              </span>
            }
            subtitle={`${rankedVolunteers.length} active volunteers`}
            className="flex h-full flex-col"
          >
            {rankedVolunteers.length === 0 ? (
              <div className="grid flex-1 min-h-[180px] place-content-center justify-items-center gap-2 rounded-2xl border border-dashed border-black/15 bg-white/70 p-4 text-center text-xs text-[#5C564E]">
                <Users size={20} className="opacity-70" />
                <p>No active volunteers yet.</p>
              </div>
            ) : (
              <div className="relative flex-1">
                <div className="grid grid-cols-2 gap-2.5">
                  {shownLeaders.map((vol, idx) => {
                    const assignedList = assignedByVolunteer[vol.id] ?? [];
                    const tone = SLOT_TONES[asSlotColor(vol.color)];
                    return (
                      <div
                        key={vol.id}
                        style={{
                          background: `linear-gradient(155deg, ${tone.bg} 0%, ${tone.fill}55 100%)`,
                          borderColor: tone.border,
                          color: tone.ink,
                        }}
                        className="flex min-w-0 flex-col justify-between gap-2.5 rounded-[20px] border p-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="grid size-5 shrink-0 place-items-center rounded-full bg-white/85 font-mono text-[10px] font-bold tabular-nums"
                              style={{ color: tone.ink }}
                            >
                              {idx + 1}
                            </span>
                            <div className="truncate font-serif text-[15px] font-semibold leading-snug text-[#24211D]">
                              {vol.name}
                            </div>
                          </div>
                          <div className="mt-1 inline-flex max-w-full items-center gap-1 truncate font-mono text-[10px] tabular-nums opacity-85">
                            <Phone size={9} className="shrink-0" aria-hidden />
                            <span className="truncate">{vol.phone || "No phone"}</span>
                          </div>
                        </div>

                        {assignedList.length > 0 ? (
                          <div className="flex items-center -space-x-1.5">
                            {assignedList.slice(0, 3).map((stu) => {
                              const girl = classifyGender(stu.gender) === "girl";
                              return (
                                <span
                                  key={stu.id}
                                  title={stu.name}
                                  className={`grid size-6 shrink-0 place-items-center rounded-full border border-white/95 text-[10px] font-bold ${
                                    girl ? "bg-[#F1C9D8] text-[#5E1F3A]" : "bg-[#CEDFF2] text-[#1E3A5F]"
                                  }`}
                                >
                                  {(stu.name[0] ?? "S").toUpperCase()}
                                </span>
                              );
                            })}
                            {assignedList.length > 3 && (
                              <span
                                title={assignedList.slice(3).map((s) => s.name).join(", ")}
                                className="grid size-6 shrink-0 place-items-center rounded-full border border-white/95 bg-white/85 font-mono text-[9px] font-semibold text-[#5C564E] tabular-nums"
                              >
                                +{assignedList.length - 3}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[10px] opacity-75">No assigned</span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {extraLeaders > 0 && !showAllLeaders && (
                  <div className="pointer-events-none relative -mt-10 flex items-end justify-center bg-gradient-to-t from-[#FAF8F3] via-[#FAF8F3]/90 to-transparent pt-12 pb-1">
                    <button
                      type="button"
                      onClick={() => setShowAllLeaders(true)}
                      className="pointer-events-auto cursor-pointer rounded-full border border-[rgba(38,33,27,0.16)] bg-white px-3.5 py-1 text-xs font-semibold text-[#24211D] shadow-sm hover:bg-[#FDF7E3]"
                    >
                      +{extraLeaders} more
                    </button>
                  </div>
                )}
                {extraLeaders > 0 && showAllLeaders && (
                  <div className="mt-3 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowAllLeaders(false)}
                      className="cursor-pointer rounded-full border border-[rgba(38,33,27,0.14)] bg-white px-3.5 py-1 text-xs font-medium text-[#5C564E] hover:bg-[#F7F4EE]"
                    >
                      Show fewer
                    </button>
                  </div>
                )}
              </div>
            )}
          </SurfacePanel>
        </div>
      </div>

      {activeChecklistId && (
        <VerifiedChecklistModal
          key={activeChecklistId}
          applicationId={activeChecklistId}
          headers={checklistHeaders}
          onClose={() => {
            setActiveChecklistId(null);
            if (codeRef.current) void loadTvState(codeRef.current, emailRef.current);
          }}
        />
      )}
    </AppShell>
  );
}
