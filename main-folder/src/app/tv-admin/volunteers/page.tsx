"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Check,
  Clock3,
  Copy,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import DashboardLogin from "@/components/DashboardLogin";
import { SurfacePanel } from "@/components/ui";
import { clearAdminSession, readAdminSession, saveAdminSession } from "@/lib/auth/session";
import { SLOT_TONES, addDaysIso, formatTimeShort, getWeekDates, type TvScheduleAssignment, type VolunteerSlot } from "@/lib/tv/schedule";
import type { Application } from "@/app/dashboard/data";
import {
  slotMatchesVolunteer,
  type VolunteerDossier,
  type VolunteerSummary,
  type VolunteerTeamStats,
} from "@/lib/tv/volunteers";
import { TV_NAV } from "../nav";
import { StudentAvatar } from "../StudentAvatar";
import { VerificationTimeline, type VerifiedTimelineItem } from "../VerificationTimeline";
import VerifiedChecklistModal from "../VerifiedChecklistModal";

type DirFilter = "all" | "today" | "week" | "assigned";
type DossierTab = "assigned" | "handled" | "availability";

interface VolunteersPayload {
  volunteers: VolunteerSummary[];
  teamStats: VolunteerTeamStats;
  todayIso: string;
}

interface SchedulePayload {
  slots: VolunteerSlot[];
  assignments: TvScheduleAssignment[];
  applications: Application[];
}

interface DashboardCompletedItem {
  application_id: string;
  full_name: string | null;
  mobile: string | null;
  gender: string | null;
  tv_stage: "unassigned" | "assigned" | "completed";
  volunteer_id: string | null;
  volunteer_name: string | null;
  completed_at: string | null;
}

const MAX_DIRECTORY_CARDS = 9; // 3 cols × 3 rows
const MAX_ASSIGNED_PANEL_CARDS = 6; // 2 cols × 3 rows

function classifyGender(gender?: string | null): "boy" | "girl" | "neutral" {
  const g = (gender ?? "").trim().toLowerCase();
  if (g === "female" || g === "f" || g === "girl") return "girl";
  if (g === "male" || g === "m" || g === "boy") return "boy";
  return "neutral";
}

function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((p) => p[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function formatDayShort(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return {
    weekday: dt.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }),
    day: d,
    month: dt.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
  };
}

function formatCompletedIst(iso: string): string {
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

export default function TvVolunteersPage() {
  const router = useRouter();
  const [authed, setAuthed] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [data, setData] = useState<VolunteersPayload | null>(null);
  const [allSlots, setAllSlots] = useState<VolunteerSlot[]>([]);
  const [allAssignments, setAllAssignments] = useState<TvScheduleAssignment[]>([]);
  const [allApplications, setAllApplications] = useState<Application[]>([]);
  const [dashboardItems, setDashboardItems] = useState<DashboardCompletedItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [pageError, setPageError] = useState("");

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<DirFilter>("all");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [dayOffset, setDayOffset] = useState(0);
  const [focusedVolId, setFocusedVolId] = useState<string | null>(null);
  const [showAllDir, setShowAllDir] = useState(false);
  const [showAllCallsPanel, setShowAllCallsPanel] = useState(false);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [dossier, setDossier] = useState<VolunteerDossier | null>(null);
  const [dossierLoading, setDossierLoading] = useState(false);
  const [dossierError, setDossierError] = useState("");
  const [dossierTab, setDossierTab] = useState<DossierTab>("assigned");
  const [profileAvailDay, setProfileAvailDay] = useState<"today" | "tomorrow">("today");

  const [checklistTarget, setChecklistTarget] = useState<{ id: string; completed: boolean } | null>(null);
  const [creds, setCreds] = useState<{ secret: string; email: string }>({ secret: "", email: "" });

  const secretRef = useRef("");
  const emailRef = useRef("");

  function authHeaders(secret: string, email: string): Record<string, string> {
    const h: Record<string, string> = { Authorization: "Bearer " + secret };
    if (email) h["X-Admin-Email"] = email;
    return h;
  }

  async function loadDirectory(secret: string, email: string) {
    setLoading(true);
    setPageError("");
    try {
      const headers = authHeaders(secret, email);
      const [volRes, schedRes, dashRes] = await Promise.all([
        fetch("/api/tv/volunteers", { headers, cache: "no-store" }),
        fetch("/api/tv/schedule", { headers, cache: "no-store" }),
        fetch("/api/v1/tv/dashboard", { headers, cache: "no-store" }),
      ]);
      if ([400, 401, 403, 503].includes(volRes.status)) {
        const body = (await volRes.json().catch(() => null)) as { error?: string } | null;
        clearAdminSession();
        setAuthed(false);
        setData(null);
        setAuthError(body?.error ?? "Invalid email or password.");
        return;
      }
      if (!volRes.ok) throw new Error();
      const payload = (await volRes.json()) as VolunteersPayload;
      const schedPayload = schedRes.ok
        ? ((await schedRes.json()) as SchedulePayload)
        : { slots: [], assignments: [], applications: [] };
      const dashPayload = dashRes.ok
        ? ((await dashRes.json()) as { items?: DashboardCompletedItem[] })
        : { items: [] };
      secretRef.current = secret;
      emailRef.current = email;
      setCreds({ secret, email });
      saveAdminSession({ email, secret, role: "tv_admin" });
      setData(payload);
      setAllSlots(schedPayload.slots ?? []);
      setAllAssignments(schedPayload.assignments ?? []);
      setAllApplications(schedPayload.applications ?? []);
      setDashboardItems(dashPayload.items ?? []);
      setAuthed(true);
    } catch {
      setPageError("Could not load volunteers. Check the server connection and retry.");
    } finally {
      setLoading(false);
      setAuthLoading(false);
    }
  }

  async function openDossier(volunteerId: string) {
    setActiveId(volunteerId);
    setDossier(null);
    setDossierError("");
    setDossierTab("assigned");
    setProfileAvailDay("today");
    setDossierLoading(true);
    try {
      const res = await fetch(`/api/tv/volunteers/${encodeURIComponent(volunteerId)}`, {
        headers: authHeaders(creds.secret, creds.email),
        cache: "no-store",
      });
      const body = (await res.json().catch(() => null)) as (VolunteerDossier & { error?: string }) | null;
      if (!res.ok || !body) {
        setDossierError(body?.error ?? "Could not load volunteer details.");
        return;
      }
      setDossier(body);
    } catch {
      setDossierError("Could not load volunteer details. Check the connection and retry.");
    } finally {
      setDossierLoading(false);
    }
  }

  function copyValue(key: string, value?: string | null) {
    if (!value) return;
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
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
        void loadDirectory(saved.secret, saved.email);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setActiveId(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const todayIso = data?.todayIso ?? "";
  const selectedDayIso = todayIso ? addDaysIso(todayIso, dayOffset) : "";
  const selectedDayHeading = useMemo(() => {
    if (dayOffset === 0) return "Today’s";
    if (dayOffset === 1) return "Tomorrow’s";
    if (dayOffset === -1) return "Yesterday’s";
    if (!selectedDayIso) return "Selected Day’s";
    const info = formatDayShort(selectedDayIso);
    return `${info.day} ${info.month}`;
  }, [dayOffset, selectedDayIso]);

  const weekDates = useMemo(() => (todayIso ? getWeekDates(todayIso) : []), [todayIso]);

  const rankByVolId = useMemo(() => {
    const sorted = [...(data?.volunteers ?? [])].sort(
      (a, b) =>
        b.completedCount - a.completedCount ||
        b.assignedCount - a.assignedCount ||
        a.name.localeCompare(b.name)
    );
    const map = new Map<string, number>();
    sorted.forEach((v, i) => map.set(v.id, i + 1));
    return map;
  }, [data]);

  const assignedCallsForDay = useMemo(() => {
    const volunteers = data?.volunteers ?? [];
    const slotById = new Map(allSlots.map((s) => [s.id, s]));
    const appById = new Map(allApplications.map((a) => [a.id, a]));
    const byVol = new Map<
      string,
      { volunteer: VolunteerSummary; rank: number; students: Application[] }
    >();

    for (const v of volunteers) {
      byVol.set(v.id, { volunteer: v, rank: rankByVolId.get(v.id) ?? volunteers.length, students: [] });
    }

    for (const asgn of allAssignments) {
      const slot = slotById.get(asgn.slotId);
      if (!slot || !selectedDayIso || slot.date !== selectedDayIso) continue;
      const vol = volunteers.find((v) => slotMatchesVolunteer(slot, v));
      if (!vol) continue;
      const stu = appById.get(asgn.applicationId);
      if (!stu) continue;
      byVol.get(vol.id)?.students.push(stu);
    }

    return Array.from(byVol.values())
      .filter((entry) => entry.students.length > 0 || entry.volunteer.isFreeToday && dayOffset === 0)
      .sort((a, b) => b.students.length - a.students.length || a.rank - b.rank || a.volunteer.name.localeCompare(b.volunteer.name));
  }, [data, allSlots, allAssignments, allApplications, selectedDayIso, rankByVolId, dayOffset]);

  const focusedEntry = useMemo(
    () => (focusedVolId ? assignedCallsForDay.find((e) => e.volunteer.id === focusedVolId) ?? null : null),
    [assignedCallsForDay, focusedVolId]
  );

  const weekStrip = useMemo(() => {
    const volunteers = data?.volunteers ?? [];
    return weekDates.map((date) => {
      const daySlots = allSlots.filter((s) => s.date === date);
      const uniqueColors = Array.from(
        new Set(
          daySlots.map((s) => {
            const matched = volunteers.find((v) => slotMatchesVolunteer(s, v));
            return matched?.color ?? s.color;
          })
        )
      );
      return { date, count: daySlots.length, colors: uniqueColors };
    });
  }, [weekDates, allSlots, data]);

  const filteredVolunteers = useMemo(() => {
    const list = data?.volunteers ?? [];
    const q = query.trim().toLowerCase();
    const qDigits = query.replace(/\D/g, "");
    return list.filter((v) => {
      if (filter === "today" && !v.isFreeToday) return false;
      if (filter === "week" && !v.isFreeThisWeek) return false;
      if (filter === "assigned" && v.assignedCount === 0) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.email.toLowerCase().includes(q) ||
        (qDigits.length > 0 && v.phone.replace(/\D/g, "").includes(qDigits))
      );
    });
  }, [data, query, filter]);

  const extraDir = Math.max(0, filteredVolunteers.length - MAX_DIRECTORY_CARDS);
  const shownDir = showAllDir ? filteredVolunteers : filteredVolunteers.slice(0, MAX_DIRECTORY_CARDS);

  const extraCallsPanel = Math.max(0, assignedCallsForDay.length - MAX_ASSIGNED_PANEL_CARDS);
  const shownCallsPanel = showAllCallsPanel
    ? assignedCallsForDay
    : assignedCallsForDay.slice(0, MAX_ASSIGNED_PANEL_CARDS);

  const completedAtByAppId = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of dashboardItems) {
      if (item.tv_stage === "completed" && item.completed_at) {
        map.set(item.application_id, item.completed_at);
      }
    }
    return map;
  }, [dashboardItems]);

  const dossierTimelineItems = useMemo<VerifiedTimelineItem[]>(() => {
    if (!dossier) return [];
    const volName = dossier.volunteer.name.trim().toLowerCase();
    return dashboardItems
      .filter(
        (item) =>
          item.tv_stage === "completed" &&
          item.completed_at &&
          (item.volunteer_id === dossier.volunteer.id ||
            (item.volunteer_name ?? "").trim().toLowerCase() === volName)
      )
      .map((item) => ({
        application_id: item.application_id,
        full_name: item.full_name,
        mobile: item.mobile,
        gender: item.gender,
        volunteer_name: item.volunteer_name,
        completed_at: item.completed_at!,
      }));
  }, [dossier, dashboardItems]);

  const profileAvailSlots = useMemo(() => {
    if (!dossier || !todayIso) return [];
    const targetDate = profileAvailDay === "today" ? todayIso : addDaysIso(todayIso, 1);
    return dossier.slots.filter((s) => s.date === targetDate);
  }, [dossier, todayIso, profileAvailDay]);

  if (!authed) {
    return (
      <DashboardLogin
        loading={authLoading}
        error={authError}
        onSubmit={(email, password) => {
          setAuthLoading(true);
          setAuthError("");
          void loadDirectory(password, email);
        }}
      />
    );
  }

  const stats = data?.teamStats ?? {
    total: 0,
    freeToday: 0,
    freeThisWeek: 0,
    totalHours: 0,
    assigned: 0,
    completed: 0,
  };
  const dossierTone = dossier
    ? (SLOT_TONES[dossier.volunteer.color] ?? SLOT_TONES.blue)
    : SLOT_TONES.blue;

  return (
    <AppShell
      title="Volunteers"
      subtitle="Tele-verification team directory, call workload, and notes"
      roleLabel="TV Admin"
      navItems={TV_NAV}
      onLogout={handleLogout}
      actions={
        <button
          type="button"
          className="action"
          disabled={loading}
          aria-label="Refresh volunteers"
          onClick={() => void loadDirectory(secretRef.current, emailRef.current)}
        >
          <RefreshCw size={16} className={loading ? "motion-safe:animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      }
    >
      {/* Top Slim Availability Ribbon (matches /tv-admin top banner slot with its own identity) */}
      <section className="rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] px-5 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div>
              <div className="font-serif text-[20px] font-semibold leading-none text-[#24211D]">
                Weekly Coverage
              </div>
              <p className="mt-1 text-xs text-[#6B655D] tabular-nums">
                {stats.freeToday} free today · {stats.totalHours}h total availability
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
            {weekStrip.map((day) => {
              const info = formatDayShort(day.date);
              const isToday = day.date === todayIso;
              return (
                <Link
                  key={day.date}
                  href="/tv-admin/schedule"
                  title={`${info.weekday} ${info.day} ${info.month}: ${day.count} volunteer slot${day.count === 1 ? "" : "s"}`}
                  className={`flex min-w-[54px] flex-col items-center gap-1 rounded-[14px] border px-2.5 py-2 motion-safe:transition-colors ${
                    isToday
                      ? "border-[#B2CCB9] bg-[#EEF7F1] text-[#1F4430]"
                      : "border-[rgba(38,33,27,0.07)] bg-[#FDFCF9] text-[#24211D] hover:border-[rgba(38,33,27,0.2)]"
                  }`}
                >
                  <span className="text-[9px] font-semibold uppercase tracking-wider opacity-75">
                    {info.weekday}
                  </span>
                  <span className="font-serif text-[15px] font-semibold leading-none tabular-nums">
                    {info.day}
                  </span>
                  <div className="flex min-h-[6px] items-center gap-0.5">
                    {day.colors.length === 0 ? (
                      <span className="h-[3px] w-2 rounded-full bg-[#DED9CF]" />
                    ) : (
                      day.colors.slice(0, 4).map((c) => (
                        <span
                          key={c}
                          aria-hidden="true"
                          className="size-1.5 rounded-full"
                          style={{ backgroundColor: (SLOT_TONES[c] ?? SLOT_TONES.blue).dot }}
                        />
                      ))
                    )}
                  </div>
                </Link>
              );
            })}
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

      {/* Main Content: Volunteers Directory (3×3 cap) + Today's Assigned Calls (2×3 interactive grid) */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-4 items-stretch">
        {focusedEntry ? (
          <SurfacePanel
            title={`${focusedEntry.volunteer.name}’s Assigned Students`}
            subtitle={`${selectedDayHeading} calls · ${focusedEntry.students.length} assigned · Double-click card to return`}
            className="flex flex-col"
            headerRight={
              <button
                type="button"
                onClick={() => setFocusedVolId(null)}
                className="inline-flex items-center gap-1 rounded-full border border-[rgba(38,33,27,0.14)] bg-white px-3 py-1.5 text-xs font-semibold text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer"
              >
                <X size={13} />
                Back to volunteers
              </button>
            }
          >
            {focusedEntry.students.length === 0 ? (
              <div className="blank min-h-[240px]">
                <Users size={22} />
                <h2>No assigned calls</h2>
                <p>{focusedEntry.volunteer.name} has no students assigned on this day.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {focusedEntry.students.map((stu) => {
                  const gender = classifyGender(stu.gender);
                  const cardTone =
                    gender === "girl"
                      ? { bg: "#FCF1F5", fill: "#F1C9D8", border: "#E7C5D3", ink: "#5E1F3A" }
                      : gender === "boy"
                        ? { bg: "#F2F7FD", fill: "#CEDFF2", border: "#C8D8EB", ink: "#1E3A5F" }
                        : { bg: "#F7F4EE", fill: "#E2D9C9", border: "#D8CEBE", ink: "#4A3F31" };
                  return (
                    <Link
                      key={stu.id}
                      href={`/applications/${encodeURIComponent(stu.id)}?from=tv-admin`}
                      style={{
                        background: `linear-gradient(155deg, ${cardTone.bg} 0%, ${cardTone.fill} 100%)`,
                        borderColor: cardTone.border,
                        color: cardTone.ink,
                      }}
                      className="flex min-h-[140px] flex-col justify-between rounded-[20px] border p-4 hover:border-[rgba(38,33,27,0.28)] motion-safe:transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <StudentAvatar gender={gender} className="h-12 w-10 shrink-0" />
                        <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold">
                          Assigned
                        </span>
                      </div>
                      <div className="min-w-0 pt-2">
                        <div className="truncate font-serif text-[17px] font-semibold leading-snug text-[#24211D]">
                          {stu.full_name || "Unnamed applicant"}
                        </div>
                        <div className="mt-1 inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums">
                          <Phone size={11} aria-hidden="true" className="opacity-75" />
                          {stu.mobile || "No phone"}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </SurfacePanel>
        ) : (
          <SurfacePanel
            title="Volunteers"
            subtitle={`${stats.total} volunteers · ${stats.assigned + stats.completed} calls tracked`}
            className="flex flex-col"
            headerRight={
              <div className="flex flex-wrap items-center gap-2">
                <label className="relative flex items-center">
                  <Search
                    size={14}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 text-[#6B655D]"
                  />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setShowAllDir(false);
                    }}
                    placeholder="Search name or phone…"
                    className="h-9 w-48 sm:w-52 rounded-full border border-[rgba(38,33,27,0.1)] bg-white pl-8 pr-3 text-xs text-[#24211D] placeholder:text-[#6B655D]"
                  />
                </label>

                <div
                  role="tablist"
                  aria-label="Filter volunteers"
                  className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[rgba(38,33,27,0.09)] bg-white p-1"
                >
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "today", label: "Today" },
                      { id: "week", label: "This Week" },
                      { id: "assigned", label: "Assigned" },
                    ] as const
                  ).map((item) => {
                    const active = filter === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setFilter(item.id);
                          setShowAllDir(false);
                        }}
                        className={`rounded-full px-3 py-1 text-xs font-medium cursor-pointer motion-safe:transition-colors ${
                          active
                            ? "bg-[#24211D] text-[#FFC20E]"
                            : "text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D]"
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            }
          >
            {filteredVolunteers.length === 0 ? (
              <div className="blank min-h-[240px]">
                <Users size={22} />
                <h2>No volunteers match</h2>
                <p>Clear your search or switch filter tabs to see all volunteers.</p>
              </div>
            ) : (
              <div className="relative flex-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {shownDir.map((v) => {
                    const tone = SLOT_TONES[v.color] ?? SLOT_TONES.blue;
                    const doneRatio =
                      v.totalHandled > 0 ? Math.min(100, Math.round((v.completedCount / v.totalHandled) * 100)) : 0;
                    const isSelected = activeId === v.id;

                    return (
                      <div
                        key={v.id}
                        style={{
                          backgroundColor: tone.bg,
                          borderColor: tone.border,
                          color: tone.ink,
                        }}
                        className={`group relative flex min-h-[164px] flex-col justify-between overflow-hidden rounded-[20px] border p-4 motion-safe:transition-[border-color,box-shadow] duration-200 ${
                          isSelected
                            ? "ring-2 ring-[#24211D]/30"
                            : "hover:border-[rgba(38,33,27,0.24)]"
                        }`}
                      >
                        {/* Bottom liquid-fill band showing completed share */}
                        {doneRatio > 0 && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-0 bottom-0 z-0 motion-safe:transition-[height] duration-300 ease-out"
                            style={{
                              height: `${Math.max(14, doneRatio)}%`,
                              backgroundColor: tone.fill,
                            }}
                          />
                        )}

                        <button
                          type="button"
                          onClick={() => void openDossier(v.id)}
                          aria-label={`Open dossier for ${v.name}`}
                          className="absolute inset-0 z-[1] cursor-pointer rounded-[20px] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#2C4768]"
                        />

                        <div className="pointer-events-none relative z-10 flex items-start justify-between gap-2">
                          <span
                            className="grid size-10 shrink-0 place-items-center rounded-full border bg-white/80 font-mono text-xs font-bold"
                            style={{ borderColor: tone.border, color: tone.ink }}
                          >
                            {initialsOf(v.name)}
                          </span>

                          <span
                            className="rounded-full border bg-white/80 px-2.5 py-0.5 text-[10px] font-semibold"
                            style={{
                              borderColor: v.isFreeToday ? "#B2CCB9" : tone.border,
                              color: v.isFreeToday ? "#1F4430" : tone.ink,
                            }}
                          >
                            {v.isFreeToday ? "Available today" : v.isFreeThisWeek ? "Available this week" : "No slots"}
                          </span>
                        </div>

                        <div className="pointer-events-none relative z-10 space-y-1.5 pt-3">
                          <div className="font-serif text-[19px] font-semibold leading-snug text-[#24211D] truncate">
                            {v.name}
                          </div>

                          <div className="flex items-center gap-1.5 whitespace-nowrap">
                            <Phone size={12} aria-hidden="true" className="shrink-0 opacity-75" />
                            <span className="font-mono text-[13px] font-semibold tabular-nums text-[#24211D]">
                              {v.phone || "No phone"}
                            </span>
                            {v.phone && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  copyValue(`card-${v.id}`, v.phone);
                                }}
                                aria-label={`Copy phone number for ${v.name}`}
                                className="pointer-events-auto grid size-6 shrink-0 place-items-center rounded-full bg-white/75 hover:bg-white cursor-pointer"
                              >
                                {copiedKey === `card-${v.id}` ? (
                                  <Check size={11} className="text-[#1F4430]" />
                                ) : (
                                  <Copy size={11} />
                                )}
                              </button>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span
                              className="rounded-full border bg-white/75 px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums"
                              style={{ borderColor: tone.border, color: tone.ink }}
                            >
                              {v.assignedCount} assigned
                            </span>
                            <span
                              className="rounded-full border bg-white/75 px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums"
                              style={{ borderColor: tone.border, color: tone.ink }}
                            >
                              {v.completedCount} done
                            </span>
                            <span className="ml-auto font-mono text-[10px] font-semibold tabular-nums opacity-80">
                              {v.upcomingHours}h free
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {extraDir > 0 && !showAllDir && (
                  <div className="pointer-events-none relative -mt-12 flex items-end justify-center bg-gradient-to-t from-[#FAF8F3] via-[#FAF8F3]/90 to-transparent pt-14 pb-1">
                    <button
                      type="button"
                      onClick={() => setShowAllDir(true)}
                      className="pointer-events-auto cursor-pointer rounded-full border border-[rgba(38,33,27,0.16)] bg-white px-4 py-1.5 text-xs font-semibold text-[#24211D] shadow-sm hover:bg-[#FDF7E3]"
                    >
                      +{extraDir} more
                    </button>
                  </div>
                )}
                {extraDir > 0 && showAllDir && (
                  <div className="mt-4 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowAllDir(false)}
                      className="cursor-pointer rounded-full border border-[rgba(38,33,27,0.14)] bg-white px-4 py-1.5 text-xs font-medium text-[#5C564E] hover:bg-[#F7F4EE]"
                    >
                      Show fewer
                    </button>
                  </div>
                )}
              </div>
            )}
          </SurfacePanel>
        )}

        {/* Right Side Box: Today's Assigned Calls (2 cols × max 3 rows square card grid) */}
        <aside className="flex flex-col">
          <section className="flex h-full flex-col rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] p-5 sm:p-6">
            <header className="mb-4 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="truncate font-serif text-lg sm:text-[19px] font-semibold leading-tight tracking-tight text-[#24211D]">
                  {selectedDayHeading} Assigned Calls
                </h2>
                <p className="mt-1 text-[11px] font-medium tabular-nums text-[#6B655D]">
                  {assignedCallsForDay.length} volunteer{assignedCallsForDay.length === 1 ? "" : "s"} · click to focus
                </p>
              </div>
              <div className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[rgba(38,33,27,0.1)] bg-white p-0.5">
                <button
                  type="button"
                  aria-label="Previous day"
                  title="Previous day"
                  onClick={() => {
                    setDayOffset((d) => d - 1);
                    setFocusedVolId(null);
                    setShowAllCallsPanel(false);
                  }}
                  className="grid size-6 place-items-center rounded-full font-mono text-xs font-bold text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer"
                >
                  &lt;
                </button>
                <button
                  type="button"
                  aria-label="Next day"
                  title="Next day"
                  onClick={() => {
                    setDayOffset((d) => d + 1);
                    setFocusedVolId(null);
                    setShowAllCallsPanel(false);
                  }}
                  className="grid size-6 place-items-center rounded-full font-mono text-xs font-bold text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer"
                >
                  &gt;
                </button>
              </div>
            </header>
            {assignedCallsForDay.length === 0 ? (
              <div className="grid flex-1 min-h-[200px] place-content-center justify-items-center gap-2 rounded-2xl border border-dashed border-black/15 bg-white/70 p-4 text-center text-xs text-[#5C564E]">
                <CalendarDays size={20} className="opacity-70" />
                <p>No assigned calls scheduled for this day.</p>
              </div>
            ) : (
              <div className="relative flex-1">
                <div className="grid grid-cols-2 gap-2.5">
                  {shownCallsPanel.map((entry) => {
                    const tone = SLOT_TONES[entry.volunteer.color] ?? SLOT_TONES.blue;
                    const isFocused = focusedVolId === entry.volunteer.id;
                    const isBlurred = Boolean(focusedVolId && !isFocused);

                    return (
                      <button
                        key={entry.volunteer.id}
                        type="button"
                        onClick={() => setFocusedVolId(entry.volunteer.id)}
                        onDoubleClick={() => setFocusedVolId(null)}
                        title={
                          isFocused
                            ? "Double-click to show all volunteers"
                            : `Click to view ${entry.volunteer.name}’s assigned students`
                        }
                        style={{
                          background: `linear-gradient(155deg, ${tone.bg} 0%, ${tone.fill}55 100%)`,
                          borderColor: isFocused ? "#FFC20E" : tone.border,
                          color: tone.ink,
                        }}
                        className={`flex aspect-square min-w-0 cursor-pointer flex-col justify-between rounded-[20px] border p-3 text-left motion-safe:transition-all duration-200 ${
                          isFocused
                            ? "ring-2 ring-[#FFC20E] shadow-[0_0_16px_rgba(255,194,14,0.65)] scale-[1.01]"
                            : isBlurred
                              ? "blur-[1.5px] opacity-55 hover:opacity-80"
                              : "hover:border-[rgba(38,33,27,0.28)]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1.5 min-w-0">
                          <div className="min-w-0">
                            <div className="truncate font-serif text-[14px] font-semibold leading-tight text-[#24211D]">
                              {entry.volunteer.name}
                            </div>
                            <div className="mt-0.5 truncate font-mono text-[10px] tabular-nums opacity-85">
                              {entry.volunteer.phone || "No phone"}
                            </div>
                          </div>
                          <span
                            className="grid size-6 shrink-0 place-items-center rounded-full bg-white/85 font-mono text-[10px] font-bold tabular-nums"
                            style={{ color: tone.ink }}
                            title={`Leaderboard rank ${entry.rank}`}
                          >
                            {entry.rank}
                          </span>
                        </div>

                        {entry.students.length > 0 ? (
                          <div className="flex items-center -space-x-1.5">
                            {entry.students.slice(0, 3).map((stu) => {
                              const girl = classifyGender(stu.gender) === "girl";
                              return (
                                <span
                                  key={stu.id}
                                  title={stu.full_name ?? `#${stu.id}`}
                                  className={`grid size-6 shrink-0 place-items-center rounded-full border border-white/95 text-[10px] font-bold ${
                                    girl ? "bg-[#F1C9D8] text-[#5E1F3A]" : "bg-[#CEDFF2] text-[#1E3A5F]"
                                  }`}
                                >
                                  {(stu.full_name?.[0] ?? "S").toUpperCase()}
                                </span>
                              );
                            })}
                            {entry.students.length > 3 && (
                              <span
                                title={entry.students.slice(3).map((s) => s.full_name ?? `#${s.id}`).join(", ")}
                                className="grid size-6 shrink-0 place-items-center rounded-full border border-white/95 bg-white/85 font-mono text-[9px] font-semibold text-[#5C564E] tabular-nums"
                              >
                                +{entry.students.length - 3}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[10px] opacity-75">0 assigned</span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {extraCallsPanel > 0 && !showAllCallsPanel && (
                  <div className="pointer-events-none relative -mt-10 flex items-end justify-center bg-gradient-to-t from-[#FAF8F3] via-[#FAF8F3]/90 to-transparent pt-12 pb-1">
                    <button
                      type="button"
                      onClick={() => setShowAllCallsPanel(true)}
                      className="pointer-events-auto cursor-pointer rounded-full border border-[rgba(38,33,27,0.16)] bg-white px-3.5 py-1 text-xs font-semibold text-[#24211D] shadow-sm hover:bg-[#FDF7E3]"
                    >
                      +{extraCallsPanel} more
                    </button>
                  </div>
                )}
                {extraCallsPanel > 0 && showAllCallsPanel && (
                  <div className="mt-3 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowAllCallsPanel(false)}
                      className="cursor-pointer rounded-full border border-[rgba(38,33,27,0.14)] bg-white px-3.5 py-1 text-xs font-medium text-[#5C564E] hover:bg-[#F7F4EE]"
                    >
                      Show fewer
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        </aside>
      </div>

      {/* Mac Terminal Volunteer Profile Popup */}
      {activeId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#24211D]/30 p-3 sm:p-5 backdrop-blur-sm"
          onClick={() => setActiveId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={dossier ? `${dossier.volunteer.name} Profile` : "Volunteer Profile"}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90dvh] w-[min(95vw,1220px)] flex-col overflow-hidden rounded-[24px] border border-black/10 bg-[#FDFCF9]"
          >
            {/* Mac Terminal Header: 3 traffic-light dots + Volunteer Name Profile + Close */}
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4DED4] bg-[#FAF8F3] px-4 py-2.5 sm:px-6 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <span aria-hidden className="flex shrink-0 gap-1.5">
                  <span className="size-3 rounded-full bg-[#FF5F57]" />
                  <span className="size-3 rounded-full bg-[#FEBC2E]" />
                  <span className="size-3 rounded-full bg-[#28C840]" />
                </span>
                <h2 className="truncate font-serif text-lg sm:text-xl font-semibold leading-none text-[#24211D]">
                  {dossier ? `${dossier.volunteer.name} Profile` : "Volunteer Profile"}
                </h2>
                {dossier && (
                  <button
                    type="button"
                    onClick={() => copyValue("modal-phone", dossier.volunteer.phone)}
                    className="hidden sm:inline-flex items-center gap-1 rounded-full border border-black/10 bg-white px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer tabular-nums"
                  >
                    <Phone size={10} className="text-[#5C564E]" />
                    {dossier.volunteer.phone}
                    {copiedKey === "modal-phone" ? <Check size={10} className="text-[#1F4430]" /> : <Copy size={9} className="opacity-60" />}
                  </button>
                )}
                {dossier?.volunteer.email && (
                  <span className="hidden md:inline-flex items-center gap-1 rounded-full border border-black/10 bg-white/80 px-2.5 py-0.5 text-[11px] text-[#5C564E]">
                    <Mail size={10} />
                    {dossier.volunteer.email}
                  </span>
                )}
              </div>

              <button
                type="button"
                aria-label="Close volunteer profile"
                onClick={() => setActiveId(null)}
                className="grid size-8 shrink-0 place-items-center rounded-full border border-black/10 bg-white text-[#24211D] hover:bg-[#F7F4EE] cursor-pointer"
              >
                <X size={16} />
              </button>
            </header>

            {dossierLoading ? (
              <div className="flex min-h-[260px] flex-1 items-center justify-center text-sm text-[#6B655D]">
                Loading volunteer profile…
              </div>
            ) : dossierError || !dossier ? (
              <div className="flex min-h-[260px] flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
                <p className="text-sm font-medium text-[#6E2E1C]">
                  {dossierError || "Volunteer not found."}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveId(null)}
                  className="rounded-full border border-black/15 bg-white px-4 py-2 text-xs font-medium text-[#24211D] cursor-pointer"
                >
                  Close
                </button>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
                {/* Top 2-Column Section: Students (Assigned / Completed) + Availability (Today / Tomorrow) */}
                <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-stretch">
                  {/* Left: Students (Assigned & Completed) */}
                  <SurfacePanel
                    title="Students"
                    subtitle={`${dossier.assignedApps.length} assigned · ${dossier.handledApps.length} completed`}
                    className="flex flex-col"
                    headerRight={
                      <div
                        role="tablist"
                        aria-label="Filter volunteer students"
                        className="inline-flex items-center gap-1 rounded-full border border-black/10 bg-white p-0.5 text-xs"
                      >
                        {(
                          [
                            { id: "assigned", label: "Assigned", count: dossier.assignedApps.length },
                            { id: "handled", label: "Completed", count: dossier.handledApps.length },
                          ] as const
                        ).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            role="tab"
                            aria-selected={dossierTab === t.id}
                            onClick={() => setDossierTab(t.id)}
                            className={`rounded-full px-3 py-1 font-medium cursor-pointer motion-safe:transition-colors ${
                              dossierTab === t.id
                                ? "bg-[#24211D] text-[#FFC20E]"
                                : "text-[#5C564E] hover:text-[#24211D]"
                            }`}
                          >
                            {t.label} <span className="font-mono text-[10px] tabular-nums">{t.count}</span>
                          </button>
                        ))}
                      </div>
                    }
                  >
                    {dossierTab === "handled" ? (
                      dossier.handledApps.length === 0 ? (
                        <div className="rounded-[18px] border border-dashed border-black/15 bg-white/70 px-4 py-8 text-center text-xs text-[#6B655D]">
                          No completed verifications logged yet.
                        </div>
                      ) : (
                        <div className="grid max-h-[270px] grid-cols-1 sm:grid-cols-2 gap-2.5 overflow-y-auto pr-0.5">
                          {dossier.handledApps.map(({ assignment, applicant }) => {
                            const gender = classifyGender(applicant?.gender);
                            const completedAt = completedAtByAppId.get(assignment.applicationId);
                            return (
                              <button
                                key={assignment.id}
                                type="button"
                                onClick={() =>
                                  setChecklistTarget({ id: assignment.applicationId, completed: true })
                                }
                                className="flex items-start justify-between gap-2.5 rounded-[18px] border border-[#B2CCB9] bg-[#EEF7F1] p-3 text-left hover:border-[#7CA688] cursor-pointer motion-safe:transition-colors"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <StudentAvatar gender={gender} className="h-11 w-9 shrink-0" />
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="truncate font-serif text-[15px] font-semibold leading-tight text-[#24211D]">
                                      {applicant?.full_name ?? `Applicant #${assignment.applicationId}`}
                                    </div>
                                    <div className="truncate font-mono text-[10px] font-semibold text-[#1F4430] tabular-nums">
                                      {applicant?.mobile ?? "No phone"}
                                    </div>
                                    {completedAt && (
                                      <div className="truncate font-mono text-[10px] text-[#1F4430]/80 tabular-nums">
                                        {formatCompletedIst(completedAt)}
                                      </div>
                                    )}
                                  </div>
                                </div>
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-semibold text-[#1F4430]">
                                  <UserCheck size={10} />
                                  Completed
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )
                    ) : dossier.assignedApps.length === 0 ? (
                      <div className="rounded-[18px] border border-dashed border-black/15 bg-white/70 px-4 py-8 text-center text-xs text-[#6B655D]">
                        No pending assigned students for {dossier.volunteer.name}.
                      </div>
                    ) : (
                      <div className="grid max-h-[270px] grid-cols-1 sm:grid-cols-2 gap-2.5 overflow-y-auto pr-0.5">
                        {dossier.assignedApps.map(({ assignment, slot, applicant }) => {
                          const gender = classifyGender(applicant?.gender);
                          const cardTone =
                            gender === "girl"
                              ? { bg: "#FCF1F5", border: "#E7C5D3", ink: "#5E1F3A" }
                              : gender === "boy"
                                ? { bg: "#F2F7FD", border: "#C8D8EB", ink: "#1E3A5F" }
                                : { bg: "#F7F4EE", border: "#D8CEBE", ink: "#4A3F31" };
                          return (
                            <button
                              key={assignment.id}
                              type="button"
                              onClick={() =>
                                setChecklistTarget({ id: assignment.applicationId, completed: false })
                              }
                              style={{
                                backgroundColor: cardTone.bg,
                                borderColor: cardTone.border,
                                color: cardTone.ink,
                              }}
                              className="flex items-start justify-between gap-2.5 rounded-[18px] border p-3 text-left hover:border-[rgba(38,33,27,0.28)] cursor-pointer motion-safe:transition-colors"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <StudentAvatar gender={gender} className="h-11 w-9 shrink-0" />
                                <div className="min-w-0 space-y-0.5">
                                  <div className="truncate font-serif text-[15px] font-semibold leading-tight text-[#24211D]">
                                    {applicant?.full_name ?? `Applicant #${assignment.applicationId}`}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-x-2 text-[10px] font-medium">
                                    <span className="font-mono font-semibold text-[#24211D] tabular-nums">
                                      {applicant?.mobile ?? "No phone"}
                                    </span>
                                    {applicant?.district && (
                                      <span className="inline-flex items-center gap-0.5 opacity-80">
                                        <MapPin size={9} />
                                        {applicant.district}
                                      </span>
                                    )}
                                  </div>
                                  {slot && (
                                    <div className="inline-flex items-center gap-1 font-mono text-[10px] opacity-80 tabular-nums">
                                      <Clock3 size={9} />
                                      {formatDayShort(slot.date).day} {formatDayShort(slot.date).month} · {formatTimeShort(slot.startTime)}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </SurfacePanel>

                  {/* Right: Availability (Today / Tomorrow grid cards matching homepage) */}
                  <SurfacePanel
                    title={
                      <span className="text-xl sm:text-[22px]">
                        <span className="rounded-md bg-[#FDF7E3] px-1.5 py-0.5 text-[#4F3700]">
                          {profileAvailDay === "today" ? "Today’s" : "Tomorrow’s"}
                        </span>{" "}
                        Availability
                      </span>
                    }
                    subtitle={`${profileAvailSlots.length} slot${profileAvailSlots.length === 1 ? "" : "s"}`}
                    className="flex flex-col"
                    headerRight={
                      <div
                        role="group"
                        aria-label="Choose availability day"
                        className="inline-flex rounded-full border border-black/10 bg-white p-0.5 text-[11px]"
                      >
                        {(["today", "tomorrow"] as const).map((d) => (
                          <button
                            key={d}
                            type="button"
                            aria-pressed={profileAvailDay === d}
                            onClick={() => setProfileAvailDay(d)}
                            className={`rounded-full px-2.5 py-1 font-medium capitalize cursor-pointer motion-safe:transition-colors ${
                              profileAvailDay === d
                                ? "bg-[#24211D] text-[#FFC20E]"
                                : "text-[#5C564E] hover:text-[#24211D]"
                            }`}
                          >
                            {d}
                          </button>
                        ))}
                      </div>
                    }
                  >
                    {profileAvailSlots.length === 0 ? (
                      <div className="grid flex-1 min-h-[160px] place-content-center justify-items-center gap-1.5 rounded-[18px] border border-dashed border-black/15 bg-white/70 p-4 text-center text-xs text-[#6B655D]">
                        <CalendarDays size={18} className="opacity-70" />
                        <p>No availability {profileAvailDay}.</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2.5">
                        {profileAvailSlots.map((slot) => (
                          <div
                            key={slot.id}
                            style={{
                              backgroundColor: dossierTone.bg,
                              borderColor: dossierTone.border,
                              color: dossierTone.ink,
                            }}
                            className="flex min-w-0 flex-col justify-between gap-2 rounded-[18px] border p-3"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-serif text-sm font-semibold leading-tight text-[#24211D]">
                                {dossier.volunteer.name}
                              </div>
                              <div className="mt-0.5 truncate font-mono text-[10px] tabular-nums opacity-85">
                                {dossier.volunteer.phone}
                              </div>
                            </div>
                            <div className="rounded-lg bg-white/80 px-2 py-1 font-mono text-[10px] font-semibold text-[#24211D] tabular-nums">
                              {formatTimeShort(slot.startTime)} – {formatTimeShort(slot.endTime)}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </SurfacePanel>
                </div>

                {/* Bottom Full-Width Large Rectangle: Student Verification Timeline (Mac terminal calendar) */}
                <VerificationTimeline
                  today={todayIso}
                  items={dossierTimelineItems}
                  onSelect={(appId) => setChecklistTarget({ id: appId, completed: true })}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {checklistTarget && (
        <VerifiedChecklistModal
          key={checklistTarget.id}
          applicationId={checklistTarget.id}
          headers={authHeaders(creds.secret, creds.email)}
          commentsAtTop={checklistTarget.completed}
          onClose={() => {
            setChecklistTarget(null);
            if (creds.secret) void loadDirectory(creds.secret, creds.email);
          }}
        />
      )}
    </AppShell>
  );
}
