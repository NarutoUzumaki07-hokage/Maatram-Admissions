"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FilePenLine,
  Link2,
  Phone,
  Plus,
  RefreshCw,
  Trash2,
  Trophy,
  UserCheck,
  X,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import DashboardLogin from "@/components/DashboardLogin";
import { clearAdminSession, readAdminSession, saveAdminSession } from "@/lib/auth/session";
import {
  SLOT_TONES,
  addDaysIso,
  computeDayWeight,
  computeWindowBounds,
  formatHourLabel,
  formatTimeShort,
  getWeekDates,
  layoutDaySlots,
  type AvailabilityFormConfig,
  type TvScheduleAssignment,
  type VolunteerSlot,
} from "@/lib/tv/schedule";
import type { Application } from "@/app/dashboard/data";
import { normalizePhone } from "@/lib/tv/volunteers";
import { TV_NAV } from "../nav";
import { StudentAvatar } from "../StudentAvatar";
import VerifiedChecklistModal from "../VerifiedChecklistModal";

interface SchedulePayload {
  form: AvailabilityFormConfig | null;
  slots: VolunteerSlot[];
  assignments: TvScheduleAssignment[];
  applications: Application[];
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

interface TvVolunteerRank {
  id: string;
  name: string;
  phone: string | null;
  color: string | null;
  assigned_count: number;
  completed_count: number;
}

interface CompletedTimelineEvent {
  applicationId: string;
  fullName: string;
  mobile: string;
  gender: string | null;
  volunteerId: string | null;
  volunteerName: string | null;
  date: string;
  time: string;
  startMin: number;
}

const HOUR_PX = 58;

function istTodayIso(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
}

function toIstParts(iso: string): { date: string; time: string } | null {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return {
    date: new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(dt),
    time: new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(dt),
  };
}

function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

function formatShortDay(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return {
    weekday: dt.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }).toUpperCase(),
    day: d,
    monthShort: dt.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
  };
}

function formatRangeHeading(dates: string[]) {
  if (!dates.length) return "Volunteer Schedule";
  const first = formatShortDay(dates[0]);
  const last = formatShortDay(dates[dates.length - 1]);
  if (dates.length === 1) return `${first.day} ${first.monthShort}`;
  return `${first.day} ${first.monthShort} – ${last.day} ${last.monthShort}`;
}

function classifyGender(gender?: string | null): "boy" | "girl" | "neutral" {
  const g = (gender ?? "").trim().toLowerCase();
  if (g === "female" || g === "f" || g === "girl") return "girl";
  if (g === "male" || g === "m" || g === "boy") return "boy";
  return "neutral";
}

function isGirl(gender?: string | null) {
  return classifyGender(gender) === "girl";
}

export default function TvSchedulePage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="p-6 text-sm text-[#6B655D]">
          Loading schedule…
        </p>
      }
    >
      <TvScheduleInner />
    </Suspense>
  );
}

function TvScheduleInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const filterVolunteerParam = searchParams.get("volunteer")?.trim() ?? "";
  const filterNameParam = searchParams.get("name")?.trim() ?? "";
  const filterPhoneParam = normalizePhone(searchParams.get("phone"));

  const [authed, setAuthed] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [payload, setPayload] = useState<SchedulePayload | null>(null);
  const [dashboardItems, setDashboardItems] = useState<TvDashboardItem[]>([]);
  const [rankedVolunteers, setRankedVolunteers] = useState<TvVolunteerRank[]>([]);
  const [todayIso, setTodayIso] = useState<string>("");
  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState("");

  const [anchorOverride, setAnchorOverride] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"week" | "day">("week");
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [assignedFilter, setAssignedFilter] = useState<"today" | "upcoming">("today");
  const [dragSlotId, setDragSlotId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [formMenuOpen, setFormMenuOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [formDraft, setFormDraft] = useState<Partial<AvailabilityFormConfig>>({});

  const [activeChecklistId, setActiveChecklistId] = useState<string | null>(null);
  const [checklistHeaders, setChecklistHeaders] = useState<Record<string, string>>({});
  const [creds, setCreds] = useState<{ secret: string; email: string }>({ secret: "", email: "" });

  const secretRef = useRef("");
  const emailRef = useRef("");
  const anchorDate = anchorOverride ?? todayIso;

  function authHeaders(secret: string, email: string): Record<string, string> {
    const h: Record<string, string> = { Authorization: "Bearer " + secret };
    if (email) h["X-Admin-Email"] = email;
    return h;
  }

  async function loadSchedule(secret: string, email: string) {
    setRefreshing(true);
    setActionError("");
    try {
      const headers = authHeaders(secret, email);
      const [res, dashRes] = await Promise.all([
        fetch("/api/tv/schedule", { headers, cache: "no-store" }),
        fetch("/api/v1/tv/dashboard", { headers, cache: "no-store" }),
      ]);
      if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 503) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        clearAdminSession();
        setAuthed(false);
        setPayload(null);
        setAuthError(body?.error ?? "Invalid email or password.");
        return false;
      }
      if (!res.ok) throw new Error();
      const data = (await res.json()) as SchedulePayload;
      if (dashRes.ok) {
        const dashBody = (await dashRes.json()) as {
          today?: string;
          items?: TvDashboardItem[];
          volunteers?: TvVolunteerRank[];
        };
        if (dashBody.today) setTodayIso(dashBody.today);
        setDashboardItems(dashBody.items ?? []);
        setRankedVolunteers(
          [...(dashBody.volunteers ?? [])].sort(
            (a, b) =>
              b.completed_count - a.completed_count ||
              b.assigned_count - a.assigned_count ||
              a.name.localeCompare(b.name)
          )
        );
      }
      secretRef.current = secret;
      emailRef.current = email;
      setCreds({ secret, email });
      saveAdminSession({ email, secret, role: "tv_admin" });
      setPayload(data);
      setAuthed(true);
      return true;
    } catch {
      setActionError("Could not load schedule. Check the server connection and retry.");
      return false;
    } finally {
      setRefreshing(false);
      setAuthLoading(false);
    }
  }

  useEffect(() => {
    const saved = readAdminSession();
    queueMicrotask(() => {
      setTodayIso(istTodayIso());
      if (saved) {
        setAuthLoading(true);
        void loadSchedule(saved.secret, saved.email);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSelectedSlotId(null);
        setEditModalOpen(false);
        setFormMenuOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const visibleDates = useMemo(
    () => (!anchorDate ? [] : viewMode === "day" ? [anchorDate] : getWeekDates(anchorDate)),
    [viewMode, anchorDate]
  );

  const hasVolunteerFilter = Boolean(filterVolunteerParam || filterNameParam || filterPhoneParam);
  const activeVolunteerFilterLabel =
    filterNameParam || filterVolunteerParam || filterPhoneParam;

  function matchesVolunteerFilter(name: string | null | undefined, phone?: string | null) {
    if (!hasVolunteerFilter) return true;
    const normPhone = normalizePhone(phone);
    if (filterPhoneParam && normPhone) return normPhone === filterPhoneParam;
    if (filterNameParam) {
      return (name ?? "").trim().toLowerCase() === filterNameParam.toLowerCase();
    }
    return (name ?? "").trim().toLowerCase().includes(filterVolunteerParam.toLowerCase());
  }

  const visibleSlots = useMemo(() => {
    const set = new Set(visibleDates);
    return (payload?.slots ?? []).filter(
      (s) => set.has(s.date) && matchesVolunteerFilter(s.volunteerName, s.phone)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload, visibleDates, filterVolunteerParam, filterNameParam, filterPhoneParam]);

  const completedEvents = useMemo<CompletedTimelineEvent[]>(() => {
    const out: CompletedTimelineEvent[] = [];
    const volPhoneById = new Map(rankedVolunteers.map((v) => [v.id, v.phone ?? ""]));
    for (const item of dashboardItems) {
      if (item.tv_stage !== "completed" || !item.completed_at) continue;
      if (hasVolunteerFilter) {
        const volPhone = item.volunteer_id ? volPhoneById.get(item.volunteer_id) : "";
        if (!matchesVolunteerFilter(item.volunteer_name, volPhone)) continue;
      }
      const parts = toIstParts(item.completed_at);
      if (!parts) continue;
      out.push({
        applicationId: item.application_id,
        fullName: item.full_name || `#${item.application_id}`,
        mobile: item.mobile || "—",
        gender: item.gender,
        volunteerId: item.volunteer_id,
        volunteerName: item.volunteer_name,
        date: parts.date,
        time: parts.time,
        startMin: toMin(parts.time),
      });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboardItems, rankedVolunteers, filterVolunteerParam, filterNameParam, filterPhoneParam]);

  const visibleCompleted = useMemo(() => {
    const set = new Set(visibleDates);
    return completedEvents.filter((ev) => set.has(ev.date));
  }, [completedEvents, visibleDates]);

  const { startHour, endHour } = useMemo(() => {
    const pseudoSlots = visibleCompleted.map((ev) => ({
      date: ev.date,
      startTime: ev.time,
      endTime: `${String(Math.min(23, Math.floor((ev.startMin + 60) / 60))).padStart(2, "0")}:00`,
    }));
    return computeWindowBounds([...visibleSlots, ...pseudoSlots]);
  }, [visibleSlots, visibleCompleted]);

  const hours = useMemo(
    () => Array.from({ length: Math.max(1, endHour - startHour) }, (_, i) => startHour + i),
    [startHour, endHour]
  );

  const dayLayouts = useMemo(() => {
    return visibleDates.map((date) => {
      const isPast = date < todayIso;
      const daySlots = isPast ? [] : visibleSlots.filter((s) => s.date === date);
      const dayCompleted = visibleCompleted.filter((ev) => ev.date === date);
      const layout = layoutDaySlots(daySlots);
      return {
        date,
        isPast,
        slots: daySlots,
        completed: dayCompleted,
        ...layout,
        weight: computeDayWeight(Math.max(layout.peakConcurrent, dayCompleted.length > 0 ? 1 : 0)),
      };
    });
  }, [visibleDates, visibleSlots, visibleCompleted, todayIso]);

  const assignmentsBySlot = useMemo(() => {
    const map: Record<string, TvScheduleAssignment[]> = {};
    for (const a of payload?.assignments ?? []) {
      (map[a.slotId] ??= []).push(a);
    }
    return map;
  }, [payload]);

  const assignedAppIds = useMemo(
    () => new Set((payload?.assignments ?? []).map((a) => a.applicationId)),
    [payload]
  );

  const appsById = useMemo(() => {
    const map: Record<string, Application> = {};
    for (const a of payload?.applications ?? []) map[a.id] = a;
    return map;
  }, [payload]);

  const slotById = useMemo(() => {
    const map: Record<string, VolunteerSlot> = {};
    for (const s of payload?.slots ?? []) map[s.id] = s;
    return map;
  }, [payload]);

  const unassignedApps = useMemo(
    () => (payload?.applications ?? []).filter((a) => !assignedAppIds.has(a.id)),
    [payload, assignedAppIds]
  );

  const selectedSlot = useMemo(
    () => (payload?.slots ?? []).find((s) => s.id === selectedSlotId) ?? null,
    [payload, selectedSlotId]
  );

  const selectedVolunteerInfo = useMemo(() => {
    if (!selectedSlot) return null;
    const rankIdx = rankedVolunteers.findIndex(
      (v) =>
        (selectedSlot.volunteerId && v.id === selectedSlot.volunteerId) ||
        v.name.trim().toLowerCase() === selectedSlot.volunteerName.trim().toLowerCase()
    );
    const volSlots = (payload?.slots ?? [])
      .filter((s) => {
        if (selectedSlot.volunteerId && s.volunteerId) {
          return s.volunteerId === selectedSlot.volunteerId;
        }
        return s.volunteerName.trim().toLowerCase() === selectedSlot.volunteerName.trim().toLowerCase();
      })
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
    const volSlotIds = new Set(volSlots.map((s) => s.id));
    const upcomingSlots = volSlots.filter((s) => s.date >= todayIso);
    const volAssignments = (payload?.assignments ?? []).filter((a) => volSlotIds.has(a.slotId));
    const filteredAssigned = volAssignments.filter((a) => {
      const slot = slotById[a.slotId];
      if (!slot) return false;
      return assignedFilter === "today" ? slot.date === todayIso : slot.date > todayIso;
    });
    const verifiedCount = completedEvents.filter(
      (ev) =>
        (selectedSlot.volunteerId && ev.volunteerId === selectedSlot.volunteerId) ||
        (ev.volunteerName ?? "").trim().toLowerCase() === selectedSlot.volunteerName.trim().toLowerCase()
    ).length;

    return {
      rank: rankIdx >= 0 ? rankIdx + 1 : null,
      upcomingSlots,
      filteredAssigned,
      verifiedCount,
    };
  }, [selectedSlot, rankedVolunteers, payload, slotById, assignedFilter, todayIso, completedEvents]);

  function shareUrl(token?: string) {
    if (!token || typeof window === "undefined") return "";
    return `${window.location.origin}/volunteer/availability/${encodeURIComponent(token)}`;
  }

  function handleCopyLink() {
    const link = shareUrl(payload?.form?.slugToken);
    if (!link) return;
    void navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  function openEditModal() {
    if (payload?.form) setFormDraft({ ...payload.form });
    setFormMenuOpen(false);
    setEditModalOpen(true);
  }

  function openVolunteerCalendar(name: string, phone: string) {
    setSelectedSlotId(null);
    const params = new URLSearchParams();
    params.set("name", name);
    if (phone) params.set("phone", phone);
    router.push(`/tv-admin/schedule?${params.toString()}`);
  }

  function openChecklist(applicationId: string) {
    setChecklistHeaders(authHeaders(creds.secret, creds.email));
    setActiveChecklistId(applicationId);
  }

  async function saveFormChanges(rotateToken = false) {
    if (!payload?.form) return;
    setSavingForm(true);
    setActionError("");
    try {
      const res = await fetch("/api/tv/form", {
        method: "PATCH",
        headers: { ...authHeaders(creds.secret, creds.email), "Content-Type": "application/json" },
        body: JSON.stringify({
          title: formDraft.title,
          description: formDraft.description,
          dateFrom: formDraft.dateFrom,
          dateTo: formDraft.dateTo,
          isOpen: formDraft.isOpen,
          rotateToken,
        }),
      });
      const body = (await res.json().catch(() => null)) as { form?: AvailabilityFormConfig; error?: string } | null;
      if (!res.ok || !body?.form) {
        setActionError(body?.error ?? "Could not update form.");
        return;
      }
      setPayload((prev) => (prev ? { ...prev, form: body.form! } : prev));
      setFormDraft(body.form);
      if (!rotateToken) setEditModalOpen(false);
    } finally {
      setSavingForm(false);
    }
  }

  async function handleAssign(applicationId: string, slotId: string) {
    setActionError("");
    const res = await fetch("/api/tv/assignments", {
      method: "POST",
      headers: { ...authHeaders(creds.secret, creds.email), "Content-Type": "application/json" },
      body: JSON.stringify({ applicationId, slotId }),
    });
    const body = (await res.json().catch(() => null)) as { assignment?: TvScheduleAssignment; error?: string } | null;
    if (!res.ok || !body?.assignment) {
      setActionError(body?.error ?? "Could not assign applicant.");
      return;
    }
    setPayload((prev) =>
      prev ? { ...prev, assignments: [...prev.assignments, body.assignment!] } : prev
    );
  }

  async function handleUnassign(assignmentId: string) {
    setActionError("");
    const res = await fetch(`/api/tv/assignments/${encodeURIComponent(assignmentId)}`, {
      method: "DELETE",
      headers: authHeaders(creds.secret, creds.email),
    });
    if (!res.ok) {
      setActionError("Could not unassign applicant.");
      return;
    }
    setPayload((prev) =>
      prev ? { ...prev, assignments: prev.assignments.filter((a) => a.id !== assignmentId) } : prev
    );
  }

  function handleLogout() {
    clearAdminSession();
    secretRef.current = "";
    emailRef.current = "";
    setAuthed(false);
    setPayload(null);
    router.push("/dashboard");
  }

  if (!authed) {
    return (
      <DashboardLogin
        loading={authLoading}
        error={authError}
        onSubmit={(email, password) => {
          setAuthLoading(true);
          setAuthError("");
          void loadSchedule(password, email);
        }}
      />
    );
  }

  const gridTemplate = `52px ${dayLayouts.map((d) => `minmax(120px, ${d.weight}fr)`).join(" ")}`;
  const slotTone = selectedSlot ? (SLOT_TONES[selectedSlot.color] ?? SLOT_TONES.blue) : SLOT_TONES.blue;

  return (
    <AppShell
      title="Volunteer Schedule"
      subtitle="Collect volunteer availability and inspect completed verifications"
      roleLabel="TV Admin"
      navItems={TV_NAV}
      onLogout={handleLogout}
      hideHeader
    >
      {/* Simple Top Bar with Back Arrow */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Back to previous page"
            onClick={() => router.back()}
            className="grid size-9 shrink-0 place-items-center rounded-full border border-[rgba(38,33,27,0.12)] bg-white text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer motion-safe:transition-colors"
          >
            <ArrowLeft size={16} />
          </button>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-[#24211D] leading-none">
            Volunteer Schedule
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadSchedule(creds.secret, creds.email)}
            aria-label="Refresh schedule"
            className="grid size-9 place-items-center rounded-full border border-[rgba(38,33,27,0.1)] bg-white text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={15} className={refreshing ? "motion-safe:animate-spin" : ""} />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setFormMenuOpen((v) => !v)}
              className="inline-flex items-center gap-2 rounded-full bg-[#FFC20E] px-4 py-2 text-xs font-semibold text-[#24211D] hover:bg-[#EAB000] cursor-pointer motion-safe:transition-colors"
            >
              <Link2 size={14} />
              Availability Form
            </button>
            {formMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-11 z-40 w-60 rounded-[20px] border border-[rgba(38,33,27,0.1)] bg-[#FAF8F3] p-1.5 space-y-1"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={openEditModal}
                  className="flex w-full items-center gap-2.5 rounded-[14px] px-3 py-2 text-left text-xs font-medium text-[#24211D] hover:bg-white/80 cursor-pointer"
                >
                  <FilePenLine size={15} className="text-[#5C564E]" />
                  <span>Edit form details</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleCopyLink}
                  className="flex w-full items-center gap-2.5 rounded-[14px] px-3 py-2 text-left text-xs font-medium text-[#24211D] hover:bg-white/80 cursor-pointer"
                >
                  {copied ? <Check size={15} className="text-[#1F4430]" /> : <Copy size={15} className="text-[#5C564E]" />}
                  <span>{copied ? "Link copied!" : "Copy shareable link"}</span>
                </button>
                {payload?.form?.slugToken && (
                  <a
                    href={`/volunteer/availability/${encodeURIComponent(payload.form.slugToken)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex w-full items-center gap-2.5 rounded-[14px] px-3 py-2 text-left text-xs font-medium text-[#1E3E5E] hover:bg-[#E7F0F9]"
                  >
                    <ExternalLink size={15} />
                    <span>Open public form</span>
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {activeVolunteerFilterLabel && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[18px] border border-[#B2CCB9] bg-[#EEF7F1] px-4 py-2.5 text-xs font-medium text-[#1F4430]">
          <span>
            Viewing calendar for{" "}
            <strong className="font-serif text-[14px] font-semibold">{activeVolunteerFilterLabel}</strong>
            <span className="ml-2 font-mono text-[11px] opacity-85 tabular-nums">
              ({visibleSlots.length} open slot{visibleSlots.length === 1 ? "" : "s"} · {visibleCompleted.length} verified this view)
            </span>
          </span>
          <button
            type="button"
            onClick={() => router.push("/tv-admin/schedule")}
            className="inline-flex items-center gap-1 rounded-full border border-[#9CC0A7] bg-white/80 px-3 py-1 text-[11px] font-semibold text-[#1F4430] hover:bg-white cursor-pointer"
          >
            <X size={12} />
            Show all volunteers
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-[#DCB5A9] bg-[#F7ECE9] px-4 py-2.5 text-xs font-medium text-[#7A2E1D]"
        >
          {actionError}
        </div>
      )}

      {/* Mac Pop-up Terminal–style Calendar */}
      <div className="overflow-hidden rounded-[24px] border border-black/10 bg-[#FAF8F3]">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.08] px-4 py-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <span aria-hidden className="flex shrink-0 gap-1.5">
              <span className="size-2.5 rounded-full bg-[#FF5F57]" />
              <span className="size-2.5 rounded-full bg-[#FEBC2E]" />
              <span className="size-2.5 rounded-full bg-[#28C840]" />
            </span>
            <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#24211D] leading-none">
              {formatRangeHeading(visibleDates)}
            </h2>
            <span className="hidden rounded-full bg-[#F6E6AC] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#4A3500] tabular-nums sm:inline">
              {formatHourLabel(startHour)} – {formatHourLabel(endHour)} IST
            </span>
            {viewMode === "day" && (
              <button
                type="button"
                onClick={() => setViewMode("week")}
                className="inline-flex items-center gap-1 rounded-full border border-black/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer"
              >
                <ArrowLeft size={12} />
                Back to Week
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* < This Week > Navigation */}
            <div className="inline-flex items-center rounded-full border border-black/10 bg-white p-0.5">
              <button
                type="button"
                aria-label={viewMode === "week" ? "Previous week" : "Previous day"}
                title={viewMode === "week" ? "Previous week" : "Previous day"}
                onClick={() => setAnchorOverride(addDaysIso(anchorDate, viewMode === "week" ? -7 : -1))}
                className="grid size-7 place-items-center rounded-full text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D] cursor-pointer"
              >
                <ChevronLeft size={15} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setAnchorOverride(null);
                  setViewMode("week");
                }}
                className="px-2.5 py-1 rounded-full text-xs font-medium text-[#24211D] hover:bg-[#F7F4EE] cursor-pointer"
              >
                This Week
              </button>
              <button
                type="button"
                aria-label={viewMode === "week" ? "Next week" : "Next day"}
                title={viewMode === "week" ? "Next week" : "Next day"}
                onClick={() => setAnchorOverride(addDaysIso(anchorDate, viewMode === "week" ? 7 : 1))}
                className="grid size-7 place-items-center rounded-full text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D] cursor-pointer"
              >
                <ChevronRight size={15} />
              </button>
            </div>

            <div className="inline-flex items-center rounded-full border border-black/10 bg-white p-0.5 text-xs font-medium">
              {(["week", "day"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={viewMode === m}
                  onClick={() => setViewMode(m)}
                  className="rounded-full px-2.5 py-1 capitalize cursor-pointer text-[#5C564E] aria-pressed:bg-[#24211D] aria-pressed:text-[#FFC20E] motion-safe:transition-colors"
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        </header>

        <div className="overflow-x-auto">
          <div className="min-w-[780px]">
            {/* Day Headers */}
            <div
              className="grid border-b border-[rgba(38,33,27,0.08)] bg-[#FAF8F3]"
              style={{ gridTemplateColumns: gridTemplate }}
            >
              <div className="px-2 py-3 text-right font-mono text-[10px] font-medium text-[#6B655D]">
                IST
              </div>
              {dayLayouts.map((d) => {
                const info = formatShortDay(d.date);
                const isToday = d.date === todayIso;
                return (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => {
                      setAnchorOverride(d.date);
                      setViewMode((m) => (m === "day" && anchorDate === d.date ? "week" : "day"));
                    }}
                    className={`flex flex-col items-center gap-1 border-l border-[rgba(38,33,27,0.08)] py-2.5 cursor-pointer motion-safe:transition-colors ${
                      isToday ? "bg-[#FDF7E3]/55" : "hover:bg-[#FDFCF9]/75"
                    }`}
                  >
                    <span className="text-[10px] font-semibold tracking-wider text-[#6B655D]">
                      {info.weekday}
                    </span>
                    <span
                      className={`grid size-8 place-items-center rounded-full font-serif text-lg font-semibold leading-none tabular-nums ${
                        isToday
                          ? "bg-[#244B34] text-white ring-2 ring-[#FFC20E] shadow-[0_0_14px_rgba(255,194,14,0.65)]"
                          : "text-[#24211D]"
                      }`}
                    >
                      {info.day}
                    </span>
                    <div className="flex min-h-[14px] items-center justify-center gap-1">
                      {d.isPast ? (
                        <span className="rounded-full bg-[#EEF7F1] px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#1F4430] tabular-nums">
                          {d.completed.length} verified
                        </span>
                      ) : (
                        d.slots.slice(0, 6).map((s) => (
                          <span
                            key={s.id}
                            aria-hidden="true"
                            className="size-1.5 rounded-full"
                            style={{ backgroundColor: (SLOT_TONES[s.color] ?? SLOT_TONES.blue).dot }}
                          />
                        ))
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Hourly Time Grid */}
            <div className="grid" style={{ gridTemplateColumns: gridTemplate }}>
              <div className="relative bg-[#FAF8F3]">
                {hours.map((h) => (
                  <div
                    key={h}
                    className="pr-2 text-right font-mono text-[10px] font-medium text-[#6B655D] tabular-nums"
                    style={{ height: HOUR_PX }}
                  >
                    <span className="-top-2 relative">{formatHourLabel(h)}</span>
                  </div>
                ))}
              </div>

              {dayLayouts.map((day) => {
                const isToday = day.date === todayIso;
                // Group completed timeline events by hour on past/completed days
                const completedByHour = new Map<number, CompletedTimelineEvent[]>();
                if (day.isPast) {
                  for (const ev of day.completed) {
                    const h = Math.floor(ev.startMin / 60);
                    const list = completedByHour.get(h) ?? [];
                    list.push(ev);
                    completedByHour.set(h, list);
                  }
                }

                return (
                  <div
                    key={day.date}
                    className={`relative border-l border-[rgba(38,33,27,0.08)] ${
                      isToday
                        ? "bg-[#FFFDF5] shadow-[inset_0_0_0_1px_rgba(255,194,14,0.35)]"
                        : day.isPast
                          ? "bg-[#F7F5EF]/60"
                          : "bg-[#FDFCFA]"
                    }`}
                    style={{ height: hours.length * HOUR_PX }}
                  >
                    {hours.map((h) => (
                      <div
                        key={h}
                        className="border-b border-[rgba(38,33,27,0.06)]"
                        style={{ height: HOUR_PX }}
                      />
                    ))}

                    {/* COMPLETED DAYS: Student Verification Timeline */}
                    {day.isPast &&
                      Array.from(completedByHour.entries()).map(([hour, group]) => {
                        const topPx = Math.max(0, (hour - startHour) * HOUR_PX + 2);
                        return (
                          <div
                            key={hour}
                            style={{ top: topPx }}
                            className="absolute inset-x-1 z-10 space-y-1"
                          >
                            {group.map((ev) => {
                              const girl = isGirl(ev.gender);
                              return (
                                <button
                                  key={ev.applicationId}
                                  type="button"
                                  onClick={() => openChecklist(ev.applicationId)}
                                  title={`${ev.fullName} · ${ev.mobile} · Verified ${formatTimeShort(ev.time)} IST`}
                                  className={`flex w-full flex-col rounded-xl border px-2 py-1 text-left cursor-pointer hover:brightness-95 ${
                                    girl
                                      ? "border-[#E7C5D3] bg-[#FCF1F5] text-[#5E1F3A]"
                                      : "border-[#C8D8EB] bg-[#F2F7FD] text-[#1E3A5F]"
                                  }`}
                                >
                                  <span className="truncate text-[10px] font-semibold leading-tight text-[#24211D]">
                                    {ev.fullName}
                                  </span>
                                  <span className="inline-flex items-center gap-1 truncate font-mono text-[9px] tabular-nums opacity-85">
                                    <Phone size={8} className="shrink-0" aria-hidden />
                                    {ev.mobile}
                                  </span>
                                  <span className="font-mono text-[9px] font-medium opacity-75">
                                    {formatTimeShort(ev.time)}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        );
                      })}

                    {/* UPCOMING / TODAY: Volunteer Availability Blocks (NO slot capacity!) */}
                    {!day.isPast &&
                      day.items.map((item) => {
                        const topPx = ((item.startMin - startHour * 60) / 60) * HOUR_PX + 2;
                        const heightPx = Math.max(
                          48,
                          ((item.endMin - item.startMin) / 60) * HOUR_PX - 4
                        );
                        const laneCount = Math.min(item.totalLanes, 3);
                        const laneIdx = Math.min(item.lane, 2);
                        const widthPct = 100 / laneCount;
                        const leftPct = laneIdx * widthPct;
                        const slotAssignments = assignmentsBySlot[item.slot.id] ?? [];
                        const tone = SLOT_TONES[item.slot.color] ?? SLOT_TONES.blue;
                        const isDragTarget = dragSlotId === item.slot.id;
                        const isSelected = selectedSlotId === item.slot.id;

                        return (
                          <button
                            key={item.slot.id}
                            type="button"
                            onClick={() => {
                              setAssignedFilter(item.slot.date === todayIso ? "today" : "upcoming");
                              setSelectedSlotId(item.slot.id);
                            }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDragSlotId(item.slot.id);
                            }}
                            onDragLeave={() => setDragSlotId((prev) => (prev === item.slot.id ? null : prev))}
                            onDrop={(e) => {
                              e.preventDefault();
                              setDragSlotId(null);
                              const appId = e.dataTransfer.getData("text/plain");
                              if (appId) void handleAssign(appId, item.slot.id);
                            }}
                            style={{
                              top: topPx,
                              height: heightPx,
                              left: `calc(${leftPct}% + 3px)`,
                              width: `calc(${widthPct}% - 6px)`,
                              backgroundColor: tone.bg,
                              borderColor: tone.border,
                              color: tone.ink,
                            }}
                            className={`absolute z-10 overflow-hidden rounded-[16px] border p-2 text-left flex flex-col justify-between cursor-pointer motion-safe:transition-[border-color,box-shadow] duration-200 ${
                              isDragTarget
                                ? "ring-2 ring-[#FFC20E] ring-offset-1"
                                : isSelected
                                  ? "ring-2 ring-[#24211D]/35 ring-offset-1"
                                  : "hover:border-[rgba(38,33,27,0.25)]"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  aria-hidden="true"
                                  className="size-1.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: tone.dot }}
                                />
                                <span className="truncate font-serif text-[13px] font-semibold leading-tight text-[#24211D]">
                                  {item.slot.volunteerName}
                                </span>
                              </div>
                              <div className="mt-0.5 truncate font-mono text-[10px] tabular-nums opacity-80">
                                {formatTimeShort(item.slot.startTime)} – {formatTimeShort(item.slot.endTime)}
                              </div>
                            </div>

                            {slotAssignments.length > 0 && (
                              <div className="flex items-center -space-x-1 pt-1">
                                {slotAssignments.slice(0, 3).map((a) => {
                                  const stu = appsById[a.applicationId];
                                  const girl = isGirl(stu?.gender);
                                  return (
                                    <span
                                      key={a.id}
                                      title={stu?.full_name ?? `#${a.applicationId}`}
                                      className={`size-4.5 rounded-full border border-white/90 grid place-items-center text-[8px] font-bold ${
                                        girl ? "bg-[#F1C9D8] text-[#5E1F3A]" : "bg-[#CEDFF2] text-[#1E3A5F]"
                                      }`}
                                    >
                                      {(stu?.full_name?.[0] ?? "S").toUpperCase()}
                                    </span>
                                  );
                                })}
                                {slotAssignments.length > 3 && (
                                  <span className="size-4.5 rounded-full border border-white/90 bg-white/85 grid place-items-center font-mono text-[8px] font-semibold text-[#5C564E]">
                                    +{slotAssignments.length - 3}
                                  </span>
                                )}
                              </div>
                            )}
                          </button>
                        );
                      })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Redesigned Volunteer Sidebar / Drawer */}
      {selectedSlot && selectedVolunteerInfo && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#24211D]/20 backdrop-blur-[2px]"
          onClick={() => setSelectedSlotId(null)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`Volunteer details for ${selectedSlot.volunteerName}`}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-[460px] flex-col border-l border-[rgba(38,33,27,0.12)] bg-[#FDFCF9]"
          >
            {/* Header: Name, Phone, Leaderboard Rank */}
            <div className="flex items-start justify-between gap-3 border-b border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] px-5 py-4 shrink-0">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span
                    aria-hidden="true"
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: slotTone.dot }}
                  />
                  <h2 className="font-serif text-[24px] font-semibold leading-none tracking-tight text-[#24211D] truncate">
                    {selectedSlot.volunteerName}
                  </h2>
                  {selectedVolunteerInfo.rank != null && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#E5CD84] bg-[#FDF7E3] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#4F3700] tabular-nums">
                      <Trophy size={11} />
                      #{selectedVolunteerInfo.rank}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-full border border-[rgba(38,33,27,0.09)] bg-white/85 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#24211D] tabular-nums">
                    <Phone size={11} aria-hidden="true" className="text-[#5C564E]" />
                    {selectedSlot.phone || "No phone"}
                  </span>
                  <span className="rounded-full border border-[#B2CCB9] bg-[#EEF7F1] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#1F4430] tabular-nums">
                    {selectedVolunteerInfo.verifiedCount} verified
                  </span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close volunteer sidebar"
                onClick={() => setSelectedSlotId(null)}
                className="grid size-9 shrink-0 place-items-center rounded-full border border-[rgba(38,33,27,0.12)] bg-white/80 text-[#24211D] hover:bg-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Assigned Section: Small Card + Today / Upcoming Dropdown + 2-col Square Card Grid */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2 rounded-[16px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <h3 className="font-serif text-[18px] font-semibold leading-none text-[#24211D]">
                      Assigned
                    </h3>
                    <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-[#5C564E] tabular-nums border border-black/[0.08]">
                      {selectedVolunteerInfo.filteredAssigned.length}
                    </span>
                  </div>
                  <select
                    aria-label="Filter assigned students"
                    value={assignedFilter}
                    onChange={(e) => setAssignedFilter(e.target.value as "today" | "upcoming")}
                    className="rounded-full border border-black/15 bg-white px-3 py-1 text-xs font-semibold text-[#24211D] cursor-pointer"
                  >
                    <option value="today">Today</option>
                    <option value="upcoming">Upcoming</option>
                  </select>
                </div>

                {selectedVolunteerInfo.filteredAssigned.length === 0 ? (
                  <div className="rounded-[18px] border border-dashed border-[rgba(38,33,27,0.16)] bg-[#FAF8F3]/60 px-4 py-5 text-center text-xs text-[#6B655D]">
                    No students assigned for {assignedFilter}.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    {selectedVolunteerInfo.filteredAssigned.map((a) => {
                      const stu = appsById[a.applicationId];
                      const gender = classifyGender(stu?.gender);
                      const cardTone =
                        gender === "girl"
                          ? { bg: "#FCF1F5", fill: "#F1C9D8", border: "#E7C5D3", ink: "#5E1F3A" }
                          : gender === "boy"
                            ? { bg: "#F2F7FD", fill: "#CEDFF2", border: "#C8D8EB", ink: "#1E3A5F" }
                            : { bg: "#F7F4EE", fill: "#E2D9C9", border: "#D8CEBE", ink: "#4A3F31" };
                      return (
                        <div
                          key={a.id}
                          style={{
                            background: `linear-gradient(155deg, ${cardTone.bg} 0%, ${cardTone.fill} 100%)`,
                            borderColor: cardTone.border,
                            color: cardTone.ink,
                          }}
                          className="flex aspect-square min-w-0 flex-col justify-between rounded-[18px] border p-3"
                        >
                          <div className="flex items-start justify-between gap-1">
                            <StudentAvatar gender={gender} className="h-11 w-9 shrink-0" />
                            <button
                              type="button"
                              aria-label={`Remove ${stu?.full_name ?? a.applicationId}`}
                              onClick={() => void handleUnassign(a.id)}
                              className="grid size-7 shrink-0 place-items-center rounded-full border border-white/80 bg-white/80 text-[#6E2E1C] hover:bg-white cursor-pointer"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-serif text-[14px] font-semibold leading-tight text-[#24211D]">
                              {stu?.full_name ?? `#${a.applicationId}`}
                            </div>
                            <div className="mt-0.5 truncate font-mono text-[10px] font-medium tabular-nums">
                              {stu?.mobile ?? "No phone"}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Upcoming Availability Section */}
              <section className="space-y-2.5">
                <header className="flex items-center justify-between gap-2 border-b border-[rgba(38,33,27,0.08)] pb-2">
                  <h3 className="font-serif text-[18px] font-semibold leading-none text-[#24211D]">
                    Upcoming Availability
                  </h3>
                  <button
                    type="button"
                    onClick={() => openVolunteerCalendar(selectedSlot.volunteerName, selectedSlot.phone)}
                    className="inline-flex items-center gap-1 rounded-full border border-black/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer"
                  >
                    <CalendarDays size={12} />
                    Open calendar
                  </button>
                </header>

                {selectedVolunteerInfo.upcomingSlots.length === 0 ? (
                  <p className="text-xs text-[#6B655D]">No upcoming availability slots.</p>
                ) : (
                  <div className="space-y-2">
                    {selectedVolunteerInfo.upcomingSlots.map((slot) => {
                      const d = formatShortDay(slot.date);
                      const slotAsgns = assignmentsBySlot[slot.id] ?? [];
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => openVolunteerCalendar(slot.volunteerName, slot.phone)}
                          style={{
                            backgroundColor: slotTone.bg,
                            borderColor: slotTone.border,
                            color: slotTone.ink,
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-[16px] border p-3 text-left cursor-pointer hover:brightness-95"
                        >
                          <div className="min-w-0">
                            <div className="font-serif text-[14px] font-semibold text-[#24211D]">
                              {d.weekday}, {d.day} {d.monthShort}
                              {slot.date === todayIso && (
                                <span className="ml-1.5 rounded-full bg-[#244B34] px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white">
                                  Today
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[11px] tabular-nums opacity-85">
                              {formatTimeShort(slot.startTime)} – {formatTimeShort(slot.endTime)}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center -space-x-1.5">
                            {slotAsgns.slice(0, 3).map((a) => {
                              const stu = appsById[a.applicationId];
                              const girl = isGirl(stu?.gender);
                              return (
                                <span
                                  key={a.id}
                                  title={stu?.full_name ?? `#${a.applicationId}`}
                                  className={`grid size-6 place-items-center rounded-full border border-white/95 text-[10px] font-bold ${
                                    girl ? "bg-[#F1C9D8] text-[#5E1F3A]" : "bg-[#CEDFF2] text-[#1E3A5F]"
                                  }`}
                                >
                                  {(stu?.full_name?.[0] ?? "S").toUpperCase()}
                                </span>
                              );
                            })}
                            {slotAsgns.length > 3 && (
                              <span className="grid size-6 place-items-center rounded-full border border-white/95 bg-white font-mono text-[9px] font-semibold text-[#5C564E]">
                                +{slotAsgns.length - 3}
                              </span>
                            )}
                            {slotAsgns.length === 0 && (
                              <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-medium">
                                0 assigned
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Unassigned verified applicants (assign to this slot) */}
              <section className="space-y-2.5">
                <header className="flex items-baseline justify-between gap-2 border-b border-[rgba(38,33,27,0.08)] pb-2">
                  <h3 className="font-serif text-[18px] font-semibold leading-none text-[#24211D]">
                    Assign verified
                  </h3>
                  <span className="font-mono text-[11px] font-medium text-[#6B655D] tabular-nums">
                    {unassignedApps.length} ready
                  </span>
                </header>

                {unassignedApps.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-[16px] bg-[#EEF7F1] border border-[#B2CCB9] px-3.5 py-2.5 text-xs font-medium text-[#1F4430]">
                    <UserCheck size={14} />
                    All verified applicants are assigned!
                  </div>
                ) : (
                  <div className="space-y-2">
                    {unassignedApps.slice(0, 6).map((app) => {
                      const gender = classifyGender(app.gender);
                      return (
                        <div
                          key={app.id}
                          draggable
                          onDragStart={(e) => e.dataTransfer.setData("text/plain", app.id)}
                          className={`flex items-center justify-between gap-2 rounded-[16px] border p-2.5 cursor-grab active:cursor-grabbing ${
                            gender === "girl"
                              ? "border-[#E7C5D3] bg-[#FCF1F5]"
                              : gender === "boy"
                                ? "border-[#C8D8EB] bg-[#F2F7FD]"
                                : "border-[#D8CEBE] bg-[#F7F4EE]"
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <StudentAvatar gender={gender} className="h-9 w-8 shrink-0" />
                            <div className="min-w-0">
                              <div className="truncate font-serif text-[14px] font-semibold text-[#24211D]">
                                {app.full_name ?? "Unnamed"}
                              </div>
                              <div className="font-mono text-[10px] text-[#5C564E] tabular-nums">
                                {app.mobile ?? "No phone"}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleAssign(app.id, selectedSlot.id)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-black/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer"
                          >
                            <Plus size={12} />
                            Assign
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </aside>
        </div>
      )}

      {/* Edit Availability Form Modal (Avg call / capacity field removed) */}
      {editModalOpen && payload?.form && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#24211D]/25 p-4 backdrop-blur-[2px]"
          onClick={() => setEditModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Edit volunteer availability form"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-[24px] border border-[rgba(38,33,27,0.12)] bg-[#FAF8F3] p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-2 border-b border-[rgba(38,33,27,0.08)] pb-3.5">
              <div>
                <h2 className="font-serif text-[24px] font-semibold leading-none tracking-tight text-[#24211D]">
                  Availability Form
                </h2>
                <p className="mt-1 text-xs text-[#6B655D]">
                  Configure dates and the shareable link.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close form settings"
                onClick={() => setEditModalOpen(false)}
                className="grid size-8 place-items-center rounded-full border border-[rgba(38,33,27,0.12)] bg-white/80 text-[#24211D] hover:bg-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block space-y-1 font-medium text-[#5C564E]">
                Form title
                <input
                  type="text"
                  value={formDraft.title ?? ""}
                  onChange={(e) => setFormDraft((d) => ({ ...d, title: e.target.value }))}
                  className="w-full rounded-[12px] border border-[rgba(38,33,27,0.12)] bg-white px-3 py-2 text-sm text-[#24211D]"
                />
              </label>

              <label className="block space-y-1 font-medium text-[#5C564E]">
                Instructions for volunteers
                <textarea
                  rows={2}
                  value={formDraft.description ?? ""}
                  onChange={(e) => setFormDraft((d) => ({ ...d, description: e.target.value }))}
                  className="w-full rounded-[12px] border border-[rgba(38,33,27,0.12)] bg-white px-3 py-2 text-sm text-[#24211D]"
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1 font-medium text-[#5C564E]">
                  From date
                  <input
                    type="date"
                    value={formDraft.dateFrom ?? ""}
                    onChange={(e) => setFormDraft((d) => ({ ...d, dateFrom: e.target.value }))}
                    className="w-full rounded-[12px] border border-[rgba(38,33,27,0.12)] bg-white px-2.5 py-2 text-xs text-[#24211D]"
                  />
                </label>
                <label className="block space-y-1 font-medium text-[#5C564E]">
                  To date
                  <input
                    type="date"
                    value={formDraft.dateTo ?? ""}
                    onChange={(e) => setFormDraft((d) => ({ ...d, dateTo: e.target.value }))}
                    className="w-full rounded-[12px] border border-[rgba(38,33,27,0.12)] bg-white px-2.5 py-2 text-xs text-[#24211D]"
                  />
                </label>
              </div>

              <label className="flex items-center justify-between rounded-[14px] border border-[rgba(38,33,27,0.08)] bg-[#FDFCF9] px-3.5 py-2.5 font-medium text-[#24211D]">
                <span>Accepting responses</span>
                <input
                  type="checkbox"
                  checked={Boolean(formDraft.isOpen)}
                  onChange={(e) => setFormDraft((d) => ({ ...d, isOpen: e.target.checked }))}
                  className="size-4 accent-[#467355]"
                />
              </label>

              <div className="rounded-[16px] border border-[rgba(38,33,27,0.08)] bg-[#FDFCF9] p-3.5 space-y-2">
                <div className="text-[11px] font-medium text-[#6B655D]">Shareable public link</div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 truncate rounded-[10px] border border-[rgba(38,33,27,0.08)] bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#24211D]">
                    /volunteer/availability/{payload.form.slugToken}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[rgba(38,33,27,0.12)] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer"
                  >
                    {copied ? <Check size={12} /> : <Copy size={12} />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <button
                  type="button"
                  disabled={savingForm}
                  onClick={() => void saveFormChanges(true)}
                  className="text-[11px] font-medium text-[#6E2E1C] underline underline-offset-2 cursor-pointer"
                >
                  Rotate link token (invalidates old link)
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[rgba(38,33,27,0.08)] pt-4">
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="rounded-full border border-[rgba(38,33,27,0.12)] bg-white/80 px-4 py-2 text-xs font-medium text-[#24211D] hover:bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingForm}
                onClick={() => void saveFormChanges(false)}
                className="rounded-full bg-[#FFC20E] px-5 py-2 text-xs font-semibold text-[#24211D] hover:bg-[#EAB000] cursor-pointer disabled:opacity-55"
              >
                {savingForm ? "Saving…" : "Save changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {activeChecklistId && (
        <VerifiedChecklistModal
          key={activeChecklistId}
          applicationId={activeChecklistId}
          headers={checklistHeaders}
          onClose={() => {
            setActiveChecklistId(null);
            if (creds.secret) void loadSchedule(creds.secret, creds.email);
          }}
        />
      )}
    </AppShell>
  );
}
