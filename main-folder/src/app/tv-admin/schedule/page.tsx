"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FilePenLine,
  Link2,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Trash2,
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
  computeSlotCapacity,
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

interface SchedulePayload {
  form: AvailabilityFormConfig | null;
  slots: VolunteerSlot[];
  assignments: TvScheduleAssignment[];
  applications: Application[];
}

const HOUR_PX = 58;
// shortcut: pinned to seeded mock week; switch to new Date() in IST when connected to live DB
const TODAY_ISO = "2026-12-22";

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
  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState("");

  const [anchorDate, setAnchorDate] = useState(TODAY_ISO);
  const [viewMode, setViewMode] = useState<"week" | "day">("week");
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [dragSlotId, setDragSlotId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [formMenuOpen, setFormMenuOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [formDraft, setFormDraft] = useState<Partial<AvailabilityFormConfig>>({});

  const secretRef = useRef("");
  const emailRef = useRef("");

  async function loadSchedule(secret: string, email = emailRef.current) {
    setRefreshing(true);
    setActionError("");
    try {
      const headers: Record<string, string> = { Authorization: "Bearer " + secret };
      if (email) headers["X-Admin-Email"] = email;
      const res = await fetch("/api/tv/schedule", { headers, cache: "no-store" });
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
      secretRef.current = secret;
      emailRef.current = email;
      saveAdminSession({ email, secret, role: "tv_admin" });
      setPayload(data);
      setAuthed(true);
      return true;
    } catch {
      setActionError("Could not load schedule. Check the mock server and retry.");
      return false;
    } finally {
      setRefreshing(false);
      setAuthLoading(false);
    }
  }

  useEffect(() => {
    const saved = readAdminSession();
    if (saved) {
      queueMicrotask(() => {
        setAuthLoading(true);
        void loadSchedule(saved.secret, saved.email);
      });
    }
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
    () => (viewMode === "day" ? [anchorDate] : getWeekDates(anchorDate)),
    [viewMode, anchorDate]
  );

  const visibleSlots = useMemo(() => {
    const set = new Set(visibleDates);
    return (payload?.slots ?? []).filter((s) => {
      if (!set.has(s.date)) return false;
      if (!filterVolunteerParam && !filterNameParam && !filterPhoneParam) return true;
      const slotPhone = normalizePhone(s.phone);
      if (filterPhoneParam && slotPhone) return slotPhone === filterPhoneParam;
      if (filterNameParam) {
        return s.volunteerName.trim().toLowerCase() === filterNameParam.toLowerCase();
      }
      return s.volunteerName.trim().toLowerCase().includes(filterVolunteerParam.toLowerCase());
    });
  }, [payload, visibleDates, filterVolunteerParam, filterNameParam, filterPhoneParam]);

  const activeVolunteerFilterLabel =
    filterNameParam || filterVolunteerParam || filterPhoneParam;

  const { startHour, endHour } = useMemo(
    () => computeWindowBounds(visibleSlots),
    [visibleSlots]
  );
  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, i) => startHour + i),
    [startHour, endHour]
  );

  const dayLayouts = useMemo(() => {
    return visibleDates.map((date) => {
      const daySlots = visibleSlots.filter((s) => s.date === date);
      const layout = layoutDaySlots(daySlots);
      return {
        date,
        slots: daySlots,
        ...layout,
        weight: computeDayWeight(layout.peakConcurrent),
      };
    });
  }, [visibleDates, visibleSlots]);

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

  const unassignedApps = useMemo(
    () => (payload?.applications ?? []).filter((a) => !assignedAppIds.has(a.id)),
    [payload, assignedAppIds]
  );

  const selectedSlot = useMemo(
    () => (payload?.slots ?? []).find((s) => s.id === selectedSlotId) ?? null,
    [payload, selectedSlotId]
  );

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

  async function saveFormChanges(rotateToken = false) {
    if (!payload?.form) return;
    setSavingForm(true);
    setActionError("");
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: "Bearer " + secretRef.current,
      };
      if (emailRef.current) headers["X-Admin-Email"] = emailRef.current;
      const res = await fetch("/api/tv/form", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          title: formDraft.title,
          description: formDraft.description,
          dateFrom: formDraft.dateFrom,
          dateTo: formDraft.dateTo,
          isOpen: formDraft.isOpen,
          avgCallMinutes: Number(formDraft.avgCallMinutes || 10),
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
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: "Bearer " + secretRef.current,
    };
    if (emailRef.current) headers["X-Admin-Email"] = emailRef.current;
    const res = await fetch("/api/tv/assignments", {
      method: "POST",
      headers,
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
    const headers: Record<string, string> = { Authorization: "Bearer " + secretRef.current };
    if (emailRef.current) headers["X-Admin-Email"] = emailRef.current;
    const res = await fetch(`/api/tv/assignments/${encodeURIComponent(assignmentId)}`, {
      method: "DELETE",
      headers,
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

  const gridTemplate = `56px ${dayLayouts.map((d) => `minmax(120px, ${d.weight}fr)`).join(" ")}`;
  const avgCallMinutes = payload?.form?.avgCallMinutes ?? 10;
  const slotTone = selectedSlot ? (SLOT_TONES[selectedSlot.color] ?? SLOT_TONES.blue) : SLOT_TONES.blue;
  const assignedList = selectedSlot ? (assignmentsBySlot[selectedSlot.id] ?? []) : [];
  const cap = selectedSlot ? computeSlotCapacity(selectedSlot, avgCallMinutes) : 1;
  const pct = Math.min(100, Math.round((assignedList.length / cap) * 100));

  return (
    <AppShell
      title="Volunteer Schedule"
      subtitle="Collect volunteer availability and assign OCR-verified calls"
      roleLabel="TV Admin"
      navItems={TV_NAV}
      onLogout={handleLogout}
      hideHeader
    >
      {/* Top Editorial Calendar Header (matches reference screenshot) */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-serif text-3xl sm:text-[34px] font-semibold tracking-tight text-[#24211D] leading-none">
            {formatRangeHeading(visibleDates)}
          </h1>
          <span className="rounded-full bg-[#FAF4DF] border border-[#E5CD84] px-2.5 py-0.5 text-[11px] font-medium text-[#4A3500] tabular-nums">
            {formatHourLabel(startHour)} – {formatHourLabel(endHour)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* < Today > Navigation */}
          <div className="inline-flex items-center rounded-full border border-[rgba(38,33,27,0.1)] bg-white p-0.5">
            <button
              type="button"
              aria-label={viewMode === "week" ? "Previous week" : "Previous day"}
              onClick={() => setAnchorDate((d) => addDaysIso(d, viewMode === "week" ? -7 : -1))}
              className="grid size-8 place-items-center rounded-full text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D] cursor-pointer"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => setAnchorDate(TODAY_ISO)}
              className="px-3 py-1 rounded-full text-xs font-medium text-[#24211D] hover:bg-[#F7F4EE] cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              aria-label={viewMode === "week" ? "Next week" : "Next day"}
              onClick={() => setAnchorDate((d) => addDaysIso(d, viewMode === "week" ? 7 : 1))}
              className="grid size-8 place-items-center rounded-full text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D] cursor-pointer"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          {/* Week / Day Toggle */}
          <div className="inline-flex items-center rounded-full border border-[rgba(38,33,27,0.1)] bg-white p-0.5 text-xs font-medium">
            {(["week", "day"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`rounded-full px-3 py-1.5 capitalize cursor-pointer motion-safe:transition-colors ${
                  viewMode === m ? "bg-[#F7F4EE] text-[#24211D]" : "text-[#6B655D] hover:text-[#24211D]"
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          {/* Refresh */}
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadSchedule(secretRef.current)}
            aria-label="Refresh schedule"
            className="grid size-9 place-items-center rounded-full border border-[rgba(38,33,27,0.1)] bg-white text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={15} className={refreshing ? "motion-safe:animate-spin" : ""} />
          </button>

          {/* Availability Form Split Control (Edit Form + Copy Link) */}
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
                  className="flex w-full items-center gap-2.5 rounded-[14px] px-3 py-2 text-left text-xs font-medium text-[#24211D] hover:bg-white/80 cursor-pointer motion-safe:transition-colors"
                >
                  <FilePenLine size={15} className="text-[#5C564E]" />
                  <span>Edit form details</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleCopyLink}
                  className="flex w-full items-center gap-2.5 rounded-[14px] px-3 py-2 text-left text-xs font-medium text-[#24211D] hover:bg-white/80 cursor-pointer motion-safe:transition-colors"
                >
                  {copied ? (
                    <Check size={15} className="text-[#1F4430]" />
                  ) : (
                    <Copy size={15} className="text-[#5C564E]" />
                  )}
                  <span>{copied ? "Link copied!" : "Copy shareable link"}</span>
                </button>
                {payload?.form?.slugToken && (
                  <a
                    href={`/volunteer/availability/${encodeURIComponent(payload.form.slugToken)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex w-full items-center gap-2.5 rounded-[14px] px-3 py-2 text-left text-xs font-medium text-[#1E3E5E] hover:bg-[#E7F0F9] motion-safe:transition-colors"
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
            Showing availability only for{" "}
            <strong className="font-serif text-[14px] font-semibold">{activeVolunteerFilterLabel}</strong>
            <span className="ml-2 font-mono text-[11px] opacity-80 tabular-nums">
              ({visibleSlots.length} slot{visibleSlots.length === 1 ? "" : "s"} this view)
            </span>
          </span>
          <button
            type="button"
            onClick={() => router.push("/tv-admin/schedule")}
            className="inline-flex items-center gap-1 rounded-full border border-[#9CC0A7] bg-white/80 px-3 py-1 text-[11px] font-semibold text-[#1F4430] hover:bg-white cursor-pointer motion-safe:transition-colors"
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

      {/* Main Rounded Calendar Card (SurfacePanel editorial shell) */}
      <div className="overflow-x-auto rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3]">
        <div className="min-w-[780px]">
          {/* Day Headers */}
          <div
            className="grid border-b border-[rgba(38,33,27,0.08)] bg-[#FAF8F3]"
            style={{ gridTemplateColumns: gridTemplate }}
          >
            <div className="px-2 py-3.5 text-right font-mono text-[10px] font-medium text-[#6B655D]">IST</div>
            {dayLayouts.map((d) => {
              const info = formatShortDay(d.date);
              const isToday = d.date === TODAY_ISO;
              return (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => {
                    setAnchorDate(d.date);
                    setViewMode((m) => (m === "day" && anchorDate === d.date ? "week" : "day"));
                  }}
                  className="flex flex-col items-center gap-1 border-l border-[rgba(38,33,27,0.08)] py-3 hover:bg-[#FDFCF9]/75 cursor-pointer motion-safe:transition-colors"
                >
                  <span className="text-[10px] font-semibold tracking-wider text-[#6B655D]">
                    {info.weekday}
                  </span>
                  <span
                    className={`grid size-8 place-items-center rounded-full font-serif text-lg font-semibold leading-none tabular-nums ${
                      isToday ? "bg-[#467355] text-white" : "text-[#24211D]"
                    }`}
                  >
                    {info.day}
                  </span>
                  <div className="flex min-h-[8px] items-center justify-center gap-1">
                    {d.slots.slice(0, 6).map((s) => (
                      <span
                        key={s.id}
                        aria-hidden="true"
                        className="size-1.5 rounded-full"
                        style={{ backgroundColor: (SLOT_TONES[s.color] ?? SLOT_TONES.blue).dot }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Time Grid Body */}
          <div className="grid" style={{ gridTemplateColumns: gridTemplate }}>
            {/* Time Gutter */}
            <div className="relative bg-[#FAF8F3]">
              {hours.map((h) => (
                <div
                  key={h}
                  className="pr-2.5 text-right font-mono text-[10px] font-medium text-[#6B655D] tabular-nums"
                  style={{ height: HOUR_PX }}
                >
                  <span className="-top-2 relative">{formatHourLabel(h)}</span>
                </div>
              ))}
            </div>

            {/* Day Columns */}
            {dayLayouts.map((day) => {
              const isToday = day.date === TODAY_ISO;
              return (
                <div
                  key={day.date}
                  className={`relative border-l border-[rgba(38,33,27,0.08)] ${
                    isToday ? "bg-[#FDFCF9]" : "bg-[#FDFCFA]"
                  }`}
                  style={{ height: hours.length * HOUR_PX }}
                >
                  {/* Hour Horizontal Hairlines */}
                  {hours.map((h) => (
                    <div
                      key={h}
                      className="border-b border-[rgba(38,33,27,0.06)]"
                      style={{ height: HOUR_PX }}
                    />
                  ))}

                  {/* Volunteer Availability Blocks (PastelTile editorial language) */}
                  {day.items.map((item) => {
                    const topPx = ((item.startMin - startHour * 60) / 60) * HOUR_PX + 2;
                    const heightPx = Math.max(
                      46,
                      ((item.endMin - item.startMin) / 60) * HOUR_PX - 4
                    );
                    // shortcut: caps visible overlap lanes at 3; add "+N more" popover if 4+ volunteers overlap routinely
                    const laneCount = Math.min(item.totalLanes, 3);
                    const laneIdx = Math.min(item.lane, 2);
                    const widthPct = 100 / laneCount;
                    const leftPct = laneIdx * widthPct;
                    const slotAssignments = assignmentsBySlot[item.slot.id] ?? [];
                    const capacity = computeSlotCapacity(item.slot, avgCallMinutes);
                    const fillPct = Math.min(100, Math.round((slotAssignments.length / capacity) * 100));
                    const tone = SLOT_TONES[item.slot.color] ?? SLOT_TONES.blue;
                    const isDragTarget = dragSlotId === item.slot.id;
                    const isSelected = selectedSlotId === item.slot.id;

                    return (
                      <button
                        key={item.slot.id}
                        type="button"
                        onClick={() => setSelectedSlotId(item.slot.id)}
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
                        className={`absolute z-10 overflow-hidden rounded-[16px] border p-2 text-left flex flex-col justify-between cursor-pointer motion-safe:transition-[border-color,box-shadow,background-color] duration-200 ${
                          isDragTarget
                            ? "ring-2 ring-[#FFC20E] ring-offset-1"
                            : isSelected
                              ? "ring-2 ring-[#24211D]/30 ring-offset-1"
                              : "hover:border-[rgba(38,33,27,0.22)]"
                        }`}
                      >
                        {/* Liquid-fill progress band proportional to assigned / capacity */}
                        {fillPct > 0 && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-0 bottom-0 z-0 motion-safe:transition-[height] duration-300 ease-out"
                            style={{
                              height: `${Math.max(14, fillPct)}%`,
                              backgroundColor: tone.fill,
                            }}
                          />
                        )}

                        <div className="relative z-10 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              aria-hidden="true"
                              className="size-1.5 shrink-0 rounded-full"
                              style={{ backgroundColor: tone.dot }}
                            />
                            <span
                              className="truncate font-serif text-[13px] font-semibold leading-tight"
                              style={{ color: tone.ink }}
                            >
                              {item.slot.volunteerName}
                            </span>
                          </div>
                          <div
                            className="mt-0.5 truncate font-mono text-[10px] tabular-nums opacity-80"
                            style={{ color: tone.ink }}
                          >
                            {formatTimeShort(item.slot.startTime)} – {formatTimeShort(item.slot.endTime)}
                          </div>
                        </div>

                        <div className="relative z-10 flex items-center justify-between gap-1 pt-1">
                          <div className="flex items-center -space-x-1">
                            {slotAssignments.slice(0, 4).map((a) => {
                              const stu = appsById[a.applicationId];
                              const girl = isGirl(stu?.gender);
                              return (
                                <span
                                  key={a.id}
                                  title={stu?.full_name ?? `#${a.applicationId}`}
                                  className={`size-4 rounded-full border border-white/90 grid place-items-center text-[8px] font-bold ${
                                    girl ? "bg-[#F1C9D8] text-[#5E1F3A]" : "bg-[#CEDFF2] text-[#1E3A5F]"
                                  }`}
                                >
                                  {(stu?.full_name?.[0] ?? "S").toUpperCase()}
                                </span>
                              );
                            })}
                          </div>
                          <span
                            className="rounded-full bg-white/75 border px-1.5 py-0.5 font-mono text-[9px] font-semibold tabular-nums"
                            style={{ borderColor: tone.border, color: tone.ink }}
                          >
                            {slotAssignments.length}/{capacity}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Single-Volunteer Side Assignment Drawer (editorial SurfacePanel + pastel applicant cards) */}
      {selectedSlot && (
          <div
            className="fixed inset-0 z-50 flex justify-end bg-[#24211D]/20 backdrop-blur-[2px]"
            onClick={() => setSelectedSlotId(null)}
          >
            <aside
              role="dialog"
              aria-modal="true"
              aria-label={`Assign students to ${selectedSlot.volunteerName}`}
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-full max-w-[440px] flex-col border-l border-[rgba(38,33,27,0.12)] bg-[#FDFCF9]"
            >
              {/* Warm Cream Editorial Header */}
              <div className="flex items-start justify-between gap-3 border-b border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] px-6 py-5 shrink-0">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: slotTone.dot }}
                    />
                    <h2 className="font-serif text-[26px] font-semibold leading-none tracking-tight text-[#24211D] truncate">
                      {selectedSlot.volunteerName}
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span
                      className="rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums"
                      style={{
                        backgroundColor: slotTone.bg,
                        borderColor: slotTone.border,
                        color: slotTone.ink,
                      }}
                    >
                      {formatShortDay(selectedSlot.date).day} {formatShortDay(selectedSlot.date).monthShort} ·{" "}
                      {formatTimeShort(selectedSlot.startTime)} – {formatTimeShort(selectedSlot.endTime)}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-[rgba(38,33,27,0.09)] bg-white/80 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#24211D] tabular-nums">
                      <Phone size={11} aria-hidden="true" className="text-[#5C564E]" />
                      {selectedSlot.phone}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close assignment drawer"
                  onClick={() => setSelectedSlotId(null)}
                  className="grid size-9 shrink-0 place-items-center rounded-full border border-[rgba(38,33,27,0.12)] bg-white/80 text-[#24211D] hover:bg-white cursor-pointer motion-safe:transition-colors"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {/* Capacity Inner SurfacePanel */}
                <section className="rounded-[20px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] p-4 space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-serif text-[18px] font-semibold leading-none text-[#24211D]">
                      Slot capacity
                    </h3>
                    <span
                      className="rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums"
                      style={
                        pct >= 100
                          ? { backgroundColor: "#FDF1EB", borderColor: "#E4B6A4", color: "#6E2E1C" }
                          : { backgroundColor: slotTone.bg, borderColor: slotTone.border, color: slotTone.ink }
                      }
                    >
                      {assignedList.length} / {cap} calls
                    </span>
                  </div>
                  <div className="relative h-2.5 w-full overflow-hidden rounded-full border border-[rgba(38,33,27,0.07)] bg-[#FDFCF9]">
                    <div
                      className="h-full rounded-full motion-safe:transition-all duration-300 ease-out"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: pct >= 100 ? "#CF7D63" : slotTone.dot,
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-[#6B655D]">
                    {pct >= 100
                      ? "This window is full. Remove a call or assign to another volunteer."
                      : `${cap - assignedList.length} call slot${cap - assignedList.length === 1 ? "" : "s"} remaining (~${avgCallMinutes} min each).`}
                  </p>
                </section>

                {/* Assigned Students */}
                <section className="space-y-2.5">
                  <header className="flex items-baseline justify-between gap-2 border-b border-[rgba(38,33,27,0.08)] pb-2">
                    <h3 className="font-serif text-[20px] font-semibold leading-none text-[#24211D]">
                      Assigned
                    </h3>
                    <span className="font-mono text-[11px] font-medium text-[#6B655D] tabular-nums">
                      {assignedList.length} scheduled
                    </span>
                  </header>

                  {assignedList.length === 0 ? (
                    <div className="rounded-[20px] border border-dashed border-[rgba(38,33,27,0.16)] bg-[#FAF8F3]/60 px-4 py-5 text-center text-xs text-[#6B655D]">
                      No students assigned yet. Click or drag an applicant below.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {assignedList.map((a) => {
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
                            className="flex items-center justify-between gap-3 rounded-[18px] border p-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <StudentAvatar gender={gender} className="h-11 w-9 shrink-0" />
                              <div className="min-w-0 space-y-0.5">
                                <div className="font-serif text-[15px] font-semibold leading-tight text-[#24211D] truncate">
                                  {stu?.full_name ?? `Applicant #${a.applicationId}`}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium">
                                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#24211D] tabular-nums whitespace-nowrap">
                                    <Phone size={10} aria-hidden="true" className="opacity-75" />
                                    {stu?.mobile ?? "No phone"}
                                  </span>
                                  {stu?.district && (
                                    <span className="inline-flex items-center gap-0.5 opacity-80 truncate max-w-[120px]">
                                      <MapPin size={10} aria-hidden="true" className="shrink-0" />
                                      <span className="truncate">{stu.district}</span>
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              aria-label={`Remove ${stu?.full_name ?? a.applicationId}`}
                              onClick={() => void handleUnassign(a.id)}
                              className="grid size-8 shrink-0 place-items-center rounded-full border border-white/80 bg-white/75 text-[#6E2E1C] hover:bg-white cursor-pointer motion-safe:transition-colors"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Unassigned OCR-Verified Applicants (Click OR Drag onto Calendar) */}
                <section className="space-y-2.5">
                  <header className="flex items-baseline justify-between gap-2 border-b border-[rgba(38,33,27,0.08)] pb-2">
                    <h3 className="font-serif text-[20px] font-semibold leading-none text-[#24211D]">
                      Unassigned verified
                    </h3>
                    <span className="font-mono text-[11px] font-medium text-[#6B655D] tabular-nums">
                      {unassignedApps.length} ready
                    </span>
                  </header>

                  {unassignedApps.length === 0 ? (
                    <div className="flex items-center gap-2 rounded-[18px] bg-[#EEF7F1] border border-[#B2CCB9] px-4 py-3.5 text-xs font-medium text-[#1F4430]">
                      <UserCheck size={15} />
                      All verified applicants are assigned!
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {unassignedApps.map((app) => {
                        const gender = classifyGender(app.gender);
                        const cardTone =
                          gender === "girl"
                            ? { bg: "#FCF1F5", border: "#E7C5D3", ink: "#5E1F3A", btnBorder: "#D9A8BC" }
                            : gender === "boy"
                              ? { bg: "#F2F7FD", border: "#C8D8EB", ink: "#1E3A5F", btnBorder: "#B3C9E3" }
                              : { bg: "#F7F4EE", border: "#D8CEBE", ink: "#4A3F31", btnBorder: "#C7BBA6" };
                        return (
                          <div
                            key={app.id}
                            draggable
                            onDragStart={(e) => e.dataTransfer.setData("text/plain", app.id)}
                            style={{
                              backgroundColor: cardTone.bg,
                              borderColor: cardTone.border,
                              color: cardTone.ink,
                            }}
                            className="flex items-center justify-between gap-3 rounded-[18px] border p-3 cursor-grab active:cursor-grabbing hover:border-[rgba(38,33,27,0.22)] motion-safe:transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <StudentAvatar gender={gender} className="h-11 w-9 shrink-0" />
                              <div className="min-w-0 space-y-0.5">
                                <div className="font-serif text-[15px] font-semibold leading-tight text-[#24211D] truncate">
                                  {app.full_name ?? "Unnamed"}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium">
                                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#24211D] tabular-nums whitespace-nowrap">
                                    <Phone size={10} aria-hidden="true" className="opacity-75" />
                                    {app.mobile ?? "No phone"}
                                  </span>
                                  <span className="inline-flex items-center gap-0.5 opacity-80 truncate max-w-[120px]">
                                    <MapPin size={10} aria-hidden="true" className="shrink-0" />
                                    <span className="truncate">{app.district}</span>
                                  </span>
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleAssign(app.id, selectedSlot.id)}
                              style={{ borderColor: cardTone.btnBorder, color: cardTone.ink }}
                              className="inline-flex shrink-0 items-center gap-1 rounded-full border bg-white/85 px-3 py-1.5 text-[11px] font-semibold hover:bg-white cursor-pointer motion-safe:transition-colors"
                            >
                              <Plus size={12} strokeWidth={2.4} />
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

      {/* Edit Availability Form Modal */}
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
                  Configure dates, call duration, and the shareable link.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close form settings"
                onClick={() => setEditModalOpen(false)}
                className="grid size-8 place-items-center rounded-full border border-[rgba(38,33,27,0.12)] bg-white/80 text-[#24211D] hover:bg-white cursor-pointer motion-safe:transition-colors"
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

              <div className="grid grid-cols-3 gap-2.5">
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
                <label className="block space-y-1 font-medium text-[#5C564E]">
                  Avg call (min)
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={formDraft.avgCallMinutes ?? 10}
                    onChange={(e) =>
                      setFormDraft((d) => ({ ...d, avgCallMinutes: Number(e.target.value) }))
                    }
                    className="w-full rounded-[12px] border border-[rgba(38,33,27,0.12)] bg-white px-2.5 py-2 font-mono text-xs tabular-nums text-[#24211D]"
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
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[rgba(38,33,27,0.12)] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer motion-safe:transition-colors"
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
                className="rounded-full border border-[rgba(38,33,27,0.12)] bg-white/80 px-4 py-2 text-xs font-medium text-[#24211D] hover:bg-white cursor-pointer motion-safe:transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingForm}
                onClick={() => void saveFormChanges(false)}
                className="rounded-full bg-[#FFC20E] px-5 py-2 text-xs font-semibold text-[#24211D] hover:bg-[#EAB000] cursor-pointer disabled:opacity-55 motion-safe:transition-colors"
              >
                {savingForm ? "Saving…" : "Save changes"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
