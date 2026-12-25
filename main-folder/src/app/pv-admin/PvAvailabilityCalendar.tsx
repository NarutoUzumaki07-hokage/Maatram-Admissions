"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  MapPin,
  Maximize2,
  Phone,
  X,
} from "lucide-react";
import { classifyGender } from "@/components/ApplicantCard";
import { SurfacePanel } from "@/components/ui";
import { StudentAvatar } from "@/app/tv-admin/StudentAvatar";
import type { Application } from "@/app/dashboard/data";
import type { PvStatus, PvVolunteer } from "@/lib/pv/summary";
import {
  SLOT_TONES,
  addDaysIso,
  computeWindowBounds,
  formatHourLabel,
  formatTimeShort,
  getWeekDates,
  layoutDaySlots,
  toMinutes,
  type SlotColor,
  type VolunteerSlot,
} from "@/lib/tv/schedule";
import { DistrictBadge } from "./DistrictFilterRail";

export interface PvAvailabilitySlot {
  id: string;
  volunteerId: string;
  volunteerName: string;
  phone: string;
  district: string;
  date: string;
  startTime: string;
  endTime: string;
  capacity: number;
  assigned: number;
  color: SlotColor;
}

export interface PvVerifiedTimelineItem {
  applicationId: string;
  fullName: string;
  mobile: string;
  district: string;
  volunteerName: string;
  volunteerPhone?: string;
  completedAt: string;
}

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
  if (!dates.length) return "Schedule & Timeline";
  const first = formatShortDay(dates[0]);
  const last = formatShortDay(dates[dates.length - 1]);
  if (dates.length === 1) return `${first.day} ${first.monthShort}`;
  return `${first.day} ${first.monthShort} – ${last.day} ${last.monthShort}`;
}

function ScheduleGrid({
  todayIso,
  visibleDates,
  slots,
  verifiedItems,
  hourPx,
  onToggleDay,
  onSelectSlot,
  onOpenVerifiedStudent,
}: {
  todayIso: string;
  visibleDates: string[];
  slots: PvAvailabilitySlot[];
  verifiedItems: PvVerifiedTimelineItem[];
  hourPx: number;
  onToggleDay: (iso: string) => void;
  onSelectSlot: (slot: PvAvailabilitySlot) => void;
  onOpenVerifiedStudent?: (applicationId: string) => void;
}) {
  const slotById = useMemo(() => new Map(slots.map((s) => [s.id, s])), [slots]);
  const asVolunteerSlots = useMemo<VolunteerSlot[]>(
    () =>
      slots.map((s) => ({
        id: s.id,
        volunteerId: s.volunteerId,
        volunteerName: s.volunteerName,
        phone: s.phone,
        date: s.date,
        startTime: s.startTime,
        endTime: s.endTime,
        color: (SLOT_TONES[s.color] ? s.color : "blue") as SlotColor,
      })),
    [slots],
  );

  const visibleSlots = useMemo(
    () => asVolunteerSlots.filter((s) => visibleDates.includes(s.date) && s.date >= todayIso),
    [asVolunteerSlots, visibleDates, todayIso],
  );

  const verifiedEvents = useMemo(() => {
    const out: Array<{
      item: PvVerifiedTimelineItem;
      date: string;
      time: string;
      startMin: number;
    }> = [];
    for (const item of verifiedItems) {
      const parts = toIstParts(item.completedAt);
      if (!parts || parts.date >= todayIso || !visibleDates.includes(parts.date)) continue;
      out.push({ item, date: parts.date, time: parts.time, startMin: toMinutes(parts.time) });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
  }, [verifiedItems, todayIso, visibleDates]);

  const { startHour, endHour } = useMemo(() => {
    const pseudoVerified = verifiedEvents.map((ev) => ({
      date: ev.date,
      startTime: ev.time,
      endTime: `${String(Math.min(23, Math.floor((ev.startMin + 60) / 60))).padStart(2, "0")}:00`,
    }));
    const raw = computeWindowBounds([...visibleSlots, ...pseudoVerified]);
    if (visibleSlots.length === 0 && verifiedEvents.length === 0) {
      return { startHour: 9, endHour: 17 };
    }
    return {
      startHour: Math.max(6, Math.min(raw.startHour, 9)),
      endHour: Math.min(22, Math.max(raw.endHour, 18)),
    };
  }, [visibleSlots, verifiedEvents]);

  const hours = useMemo(
    () => Array.from({ length: Math.max(1, endHour - startHour) }, (_, i) => startHour + i),
    [startHour, endHour],
  );

  const dayLayouts = useMemo(
    () =>
      visibleDates.map((date) => {
        const isPast = Boolean(todayIso && date < todayIso);
        const daySlots = isPast ? [] : visibleSlots.filter((s) => s.date === date);
        const dayVerified = isPast ? verifiedEvents.filter((ev) => ev.date === date) : [];
        return { date, isPast, slots: daySlots, verified: dayVerified, items: layoutDaySlots(daySlots).items };
      }),
    [visibleDates, visibleSlots, verifiedEvents, todayIso],
  );

  const gridTemplate =
    visibleDates.length === 1
      ? "46px minmax(0, 1fr)"
      : `46px repeat(${visibleDates.length}, minmax(0, 1fr))`;

  return (
    <div className="overflow-x-auto rounded-[20px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3]">
      <div className={visibleDates.length > 1 ? "min-w-[600px] lg:min-w-0" : ""}>
        <div
          className="grid border-b border-[rgba(38,33,27,0.08)] bg-[#FAF8F3]"
          style={{ gridTemplateColumns: gridTemplate }}
        >
          <div className="px-1.5 py-2.5 text-right font-mono text-[9px] font-medium text-[#6B655D]">
            IST
          </div>
          {dayLayouts.map((d) => {
            const info = formatShortDay(d.date);
            const isToday = d.date === todayIso;
            return (
              <button
                key={d.date}
                type="button"
                onClick={() => onToggleDay(d.date)}
                title="Click to focus this day / return to week"
                className={`flex flex-col items-center gap-0.5 border-l border-[rgba(38,33,27,0.08)] py-2 cursor-pointer motion-safe:transition-colors ${
                  isToday
                    ? "bg-[#FDF7E3]/65"
                    : d.isPast
                      ? "bg-[#F3F1EA]/70 opacity-90 hover:opacity-100"
                      : "hover:bg-[#FDFCF9]/80"
                }`}
              >
                <span className="text-[9px] font-semibold tracking-wider text-[#6B655D]">
                  {info.weekday}
                </span>
                <span
                  className={`grid size-7 place-items-center rounded-full font-serif text-[15px] font-semibold leading-none tabular-nums ${
                    isToday
                      ? "bg-[#244B34] text-white ring-2 ring-[#FFC20E] shadow-[0_0_14px_rgba(255,194,14,0.65)]"
                      : "text-[#24211D]"
                  }`}
                >
                  {info.day}
                </span>
                <div className="flex min-h-[12px] items-center justify-center gap-1">
                  {d.isPast ? (
                    d.verified.length > 0 && (
                      <span className="rounded-full bg-[#EEF7F1] px-1.5 font-mono text-[8.5px] font-semibold text-[#1F4430] tabular-nums">
                        {d.verified.length} verified
                      </span>
                    )
                  ) : (
                    d.slots.slice(0, 5).map((s) => (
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

        <div className="grid" style={{ gridTemplateColumns: gridTemplate }}>
          <div className="relative bg-[#FAF8F3]">
            {hours.map((h) => (
              <div
                key={h}
                className="pr-1.5 text-right font-mono text-[9px] font-medium text-[#6B655D] tabular-nums"
                style={{ height: hourPx }}
              >
                <span className="relative -top-1.5">{formatHourLabel(h)}</span>
              </div>
            ))}
          </div>

          {dayLayouts.map((day) => {
            const isToday = day.date === todayIso;
            const byHour = new Map<number, typeof day.verified>();
            if (day.isPast) {
              for (const ev of day.verified) {
                const h = Math.floor(ev.startMin / 60);
                const list = byHour.get(h) ?? [];
                list.push(ev);
                byHour.set(h, list);
              }
            }

            return (
              <div
                key={day.date}
                className={`relative border-l border-[rgba(38,33,27,0.08)] ${
                  isToday
                    ? "bg-[#FFFDF5] shadow-[inset_0_0_0_1px_rgba(255,194,14,0.3)]"
                    : day.isPast
                      ? "bg-[#F5F3EC]/70 opacity-90"
                      : "bg-[#FDFCFA]"
                }`}
                style={{ height: hours.length * hourPx }}
              >
                {hours.map((h) => (
                  <div
                    key={h}
                    className="border-b border-[rgba(38,33,27,0.06)]"
                    style={{ height: hourPx }}
                  />
                ))}

                {/* Past days: Student Verified cards at actual verification hour */}
                {day.isPast &&
                  Array.from(byHour.entries()).map(([hour, group]) => {
                    const topPx = Math.max(0, (hour - startHour) * hourPx + 2);
                    return (
                      <div key={hour} style={{ top: topPx }} className="absolute inset-x-0.5 z-10 space-y-0.5">
                        {group.map(({ item, time }) => (
                          <button
                            key={item.applicationId}
                            type="button"
                            onClick={() => onOpenVerifiedStudent?.(item.applicationId)}
                            title={`${item.fullName} · ${item.mobile || "No phone"} · Verified by ${item.volunteerName}${item.volunteerPhone ? ` (${item.volunteerPhone})` : ""} at ${formatTimeShort(time)} IST`}
                            className="flex w-full flex-col rounded-[10px] border border-[#B2CCB9] bg-[#EEF7F1] px-1.5 py-1 text-left text-[#1F4430] hover:border-[#609571] cursor-pointer motion-safe:transition-colors"
                          >
                            <span className="truncate font-serif text-[10.5px] font-semibold leading-tight text-[#24211D]">
                              {item.fullName}
                            </span>
                            <span className="inline-flex items-center gap-0.5 truncate font-mono text-[8.5px] tabular-nums opacity-90">
                              <Phone size={7.5} className="shrink-0" aria-hidden="true" />
                              {item.mobile || "No phone"}
                            </span>
                            <span className="truncate text-[8.5px] opacity-85">
                              By {item.volunteerName} · {formatTimeShort(time)}
                            </span>
                          </button>
                        ))}
                      </div>
                    );
                  })}

                {/* Today & future days: Volunteer Availability blocks (click opens side drawer) */}
                {!day.isPast &&
                  day.items.map((item) => {
                    const full = slotById.get(item.slot.id);
                    if (!full) return null;
                    const topPx = ((item.startMin - startHour * 60) / 60) * hourPx + 2;
                    const heightPx = Math.max(
                      38,
                      ((item.endMin - item.startMin) / 60) * hourPx - 4,
                    );
                    const laneCount = Math.min(item.totalLanes, 2);
                    const laneIdx = Math.min(item.lane, 1);
                    const widthPct = 100 / laneCount;
                    const leftPct = laneIdx * widthPct;
                    const fillPct = Math.min(
                      100,
                      Math.round((full.assigned / Math.max(1, full.capacity)) * 100),
                    );
                    const tone = SLOT_TONES[item.slot.color] ?? SLOT_TONES.blue;

                    return (
                      <button
                        key={item.slot.id}
                        type="button"
                        onClick={() => onSelectSlot(full)}
                        title={`${full.volunteerName} · ${full.district} · ${formatTimeShort(full.startTime)}–${formatTimeShort(full.endTime)} (${full.assigned}/${full.capacity})`}
                        style={{
                          top: topPx,
                          height: heightPx,
                          left: `calc(${leftPct}% + 2px)`,
                          width: `calc(${widthPct}% - 4px)`,
                          backgroundColor: tone.bg,
                          borderColor: tone.border,
                          color: tone.ink,
                        }}
                        className="absolute z-10 flex flex-col justify-between overflow-hidden rounded-[12px] border p-1.5 text-left cursor-pointer hover:brightness-95 motion-safe:transition"
                      >
                        {fillPct > 0 && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-0 bottom-0 z-0"
                            style={{ height: `${Math.max(16, fillPct)}%`, backgroundColor: tone.fill }}
                          />
                        )}
                        <div className="relative z-10 flex min-w-0 items-center gap-1">
                          <span
                            aria-hidden="true"
                            className="size-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: tone.dot }}
                          />
                          <span className="truncate font-serif text-[11px] font-semibold leading-tight text-[#24211D]">
                            {full.volunteerName}
                          </span>
                        </div>
                        <div className="relative z-10 flex items-center justify-between gap-1 text-[9px] font-mono tabular-nums">
                          <span className="truncate opacity-85">
                            {formatTimeShort(full.startTime)}–{formatTimeShort(full.endTime)}
                          </span>
                          <span className="shrink-0 rounded-full bg-white/85 px-1.5 py-0.5 font-semibold text-[#24211D]">
                            {full.assigned}/{full.capacity}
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
  );
}

export default function PvAvailabilityCalendar({
  slots,
  selectedDistrict,
  verifiedItems = [],
  applications,
  metaById,
  volunteers,
  onAssign,
  onOpenStudent,
  onOpenVerifiedStudent,
}: {
  slots: PvAvailabilitySlot[];
  selectedDistrict: string;
  verifiedItems?: PvVerifiedTimelineItem[];
  applications?: Application[];
  metaById?: Record<string, { status: PvStatus; volunteerId: string; volunteerName: string }>;
  volunteers?: PvVolunteer[];
  onAssign?: (appId: string, volunteerId: string) => void | Promise<void>;
  onOpenStudent?: (appId: string) => void;
  onOpenVerifiedStudent?: (applicationId: string) => void;
}) {
  const [todayIso, setTodayIso] = useState("");
  const [anchorOverride, setAnchorOverride] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"week" | "day">("week");
  const [modalOpen, setModalOpen] = useState(false);
  const [drawerSlot, setDrawerSlot] = useState<PvAvailabilitySlot | null>(null);
  const [drawerTab, setDrawerTab] = useState<"available" | "assigned">("available");
  const [showAllDrawerCards, setShowAllDrawerCards] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    queueMicrotask(() => setTodayIso(istTodayIso()));
  }, []);

  const anchorDate = anchorOverride ?? todayIso;
  const tomorrowIso = todayIso ? addDaysIso(todayIso, 1) : "";

  const visibleDates = useMemo(
    () => (!anchorDate ? [] : viewMode === "day" ? [anchorDate] : getWeekDates(anchorDate)),
    [anchorDate, viewMode],
  );
  const filteredSlots = useMemo(() => {
    const target = selectedDistrict.trim().toLowerCase();
    if (!target) return slots;
    return slots.filter((s) => s.district.trim().toLowerCase() === target);
  }, [slots, selectedDistrict]);
  const filteredVerified = useMemo(() => {
    const target = selectedDistrict.trim().toLowerCase();
    if (!target) return verifiedItems;
    return verifiedItems.filter((v) => v.district.trim().toLowerCase() === target);
  }, [verifiedItems, selectedDistrict]);
  const visibleCount = useMemo(
    () => filteredSlots.filter((s) => visibleDates.includes(s.date) && s.date >= todayIso).length,
    [filteredSlots, visibleDates, todayIso],
  );

  const drawerVol = useMemo(
    () => (drawerSlot && volunteers ? volunteers.find((v) => v.id === drawerSlot.volunteerId) ?? null : null),
    [drawerSlot, volunteers],
  );
  const drawerVolSlots = useMemo(
    () =>
      !drawerSlot
        ? []
        : slots
            .filter((s) => s.volunteerId === drawerSlot.volunteerId)
            .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)),
    [slots, drawerSlot],
  );
  const drawerTodaySlots = useMemo(
    () => (todayIso ? drawerVolSlots.filter((s) => s.date === todayIso) : []),
    [drawerVolSlots, todayIso],
  );
  const drawerTomorrowSlots = useMemo(
    () => (tomorrowIso ? drawerVolSlots.filter((s) => s.date === tomorrowIso) : []),
    [drawerVolSlots, tomorrowIso],
  );
  const drawerUpcomingSlots = useMemo(
    () => (todayIso ? drawerVolSlots.filter((s) => s.date > todayIso) : drawerVolSlots),
    [drawerVolSlots, todayIso],
  );
  const drawerAssignedStudents = useMemo(() => {
    if (!drawerSlot || !applications || !metaById) return [];
    return applications.filter((a) => metaById[a.id]?.volunteerId === drawerSlot.volunteerId);
  }, [drawerSlot, applications, metaById]);
  const drawerAvailableStudents = useMemo(() => {
    if (!drawerSlot || !applications || !metaById) return [];
    const target = drawerSlot.district.trim().toLowerCase();
    return applications
      .filter((a) => {
        if ((a.district || "").trim().toLowerCase() !== target) return false;
        const m = metaById[a.id];
        return m?.volunteerId !== drawerSlot.volunteerId && m?.status !== "completed" && m?.status !== "selected";
      })
      .sort((a, b) => {
        const aUn = metaById[a.id]?.volunteerId ? 1 : 0;
        const bUn = metaById[b.id]?.volunteerId ? 1 : 0;
        return aUn - bUn || (a.full_name || "").localeCompare(b.full_name || "");
      });
  }, [drawerSlot, applications, metaById]);

  const activeDrawerList = drawerTab === "assigned" ? drawerAssignedStudents : drawerAvailableStudents;
  const visibleDrawerCards = showAllDrawerCards ? activeDrawerList : activeDrawerList.slice(0, 4);

  function openDrawer(slot: PvAvailabilitySlot) {
    setDrawerSlot(slot);
    setDrawerTab("available");
    setShowAllDrawerCards(false);
  }

  function copyPhone(phone: string) {
    navigator.clipboard?.writeText(phone).catch(() => {});
    setCopiedPhone(phone);
    setTimeout(() => setCopiedPhone((cur) => (cur === phone ? null : cur)), 1500);
  }

  useEffect(() => {
    const node = dialogRef.current;
    if (!modalOpen || !node) return;
    if (!node.open) node.showModal();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      node.close();
      document.body.style.overflow = prev;
    };
  }, [modalOpen]);

  function toggleDay(iso: string) {
    if (viewMode === "day" && anchorDate === iso) setViewMode("week");
    else {
      setAnchorOverride(iso);
      setViewMode("day");
    }
  }

  const controls = (inModal: boolean) => (
    <div className="flex flex-wrap items-center gap-1.5">
      <div className="inline-flex items-center rounded-full border border-[rgba(38,33,27,0.1)] bg-white p-0.5">
        <button
          type="button"
          onClick={() => anchorDate && setAnchorOverride(addDaysIso(anchorDate, viewMode === "day" ? -1 : -7))}
          aria-label="Previous period"
          className="grid size-7 place-items-center rounded-full text-[#5C564E] hover:bg-[#F7F4EE] cursor-pointer"
        >
          <ChevronLeft size={14} />
        </button>
        <button
          type="button"
          onClick={() => {
            setAnchorOverride(null);
            setViewMode("week");
          }}
          className="rounded-full px-2.5 py-1 text-[11px] font-medium text-[#24211D] hover:bg-[#F7F4EE] cursor-pointer"
        >
          This Week
        </button>
        <button
          type="button"
          onClick={() => anchorDate && setAnchorOverride(addDaysIso(anchorDate, viewMode === "day" ? 1 : 7))}
          aria-label="Next period"
          className="grid size-7 place-items-center rounded-full text-[#5C564E] hover:bg-[#F7F4EE] cursor-pointer"
        >
          <ChevronRight size={14} />
        </button>
      </div>
      {!inModal && (
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(38,33,27,0.12)] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer"
        >
          <Maximize2 size={12} aria-hidden="true" />
          Expand
        </button>
      )}
    </div>
  );

  const drawerTone = drawerSlot ? (SLOT_TONES[drawerSlot.color] ?? SLOT_TONES.blue) : SLOT_TONES.blue;

  return (
    <>
      <SurfacePanel
        title="Schedule & Timeline"
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            <span>{formatRangeHeading(visibleDates)}</span>
            {selectedDistrict && <DistrictBadge name={selectedDistrict} />}
            <span className="font-mono tabular-nums">
              {visibleCount} slot{visibleCount === 1 ? "" : "s"}
            </span>
          </span>
        }
        headerRight={controls(false)}
        className="h-full"
      >
        <ScheduleGrid
          todayIso={todayIso}
          visibleDates={visibleDates}
          slots={filteredSlots}
          verifiedItems={filteredVerified}
          hourPx={34}
          onToggleDay={toggleDay}
          onSelectSlot={openDrawer}
          onOpenVerifiedStudent={onOpenVerifiedStudent}
        />
      </SurfacePanel>

      {/* Right-side volunteer drawer matching map page screenshot */}
      {drawerSlot && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#24211D]/20 backdrop-blur-[2px]"
          onClick={() => setDrawerSlot(null)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`Volunteer ${drawerSlot.volunteerName}`}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-[390px] flex-col overflow-hidden border-l border-[rgba(38,33,27,0.08)] bg-[#FAF8F3]"
          >
            <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[rgba(38,33,27,0.08)] px-4 py-2.5">
              <div className="min-w-0">
                <h2 className="truncate font-serif text-[17px] font-semibold leading-tight text-[#24211D]">
                  {drawerSlot.volunteerName}
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#5C564E]">
                  <button
                    type="button"
                    onClick={() => copyPhone(drawerSlot.phone)}
                    className="inline-flex items-center gap-1 font-mono font-semibold text-[#24211D] tabular-nums cursor-pointer"
                  >
                    <Phone size={10} aria-hidden="true" />
                    {drawerSlot.phone}
                    {copiedPhone === drawerSlot.phone ? (
                      <Check size={10} className="text-[#1F4430]" />
                    ) : (
                      <Copy size={9} className="opacity-60" />
                    )}
                  </button>
                  {drawerVol && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-[#EEF7F1] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1F4430] tabular-nums">
                      {drawerVol.pvCount} PV
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close volunteer drawer"
                onClick={() => setDrawerSlot(null)}
                className="grid size-8 shrink-0 place-items-center rounded-full border border-[rgba(38,33,27,0.12)] bg-white text-[#24211D] hover:bg-[#F7F4EE] cursor-pointer"
              >
                <X size={14} />
              </button>
            </header>

            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5">
              {/* Compact clicked-slot toast pill */}
              <div
                role="status"
                className="flex items-center justify-between gap-2 rounded-full border px-3 py-1 text-[10.5px]"
                style={{ backgroundColor: drawerTone.bg, borderColor: drawerTone.border, color: drawerTone.ink }}
              >
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-medium">
                  <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: drawerTone.dot }} />
                  <span className="truncate">
                    Clicked: <strong className="font-semibold text-[#24211D]">{formatShortDay(drawerSlot.date).weekday} {formatShortDay(drawerSlot.date).day} {formatShortDay(drawerSlot.date).monthShort}</strong> ·{" "}
                    <span className="font-mono tabular-nums">
                      {formatTimeShort(drawerSlot.startTime)}–{formatTimeShort(drawerSlot.endTime)}
                    </span>
                  </span>
                </span>
                <span className="shrink-0 font-mono font-semibold tabular-nums">
                  {drawerSlot.assigned}/{drawerSlot.capacity}
                </span>
              </div>

              {/* Applicants card matching map drawer */}
              {applications && metaById ? (
                <div className="space-y-2.5 rounded-[18px] border border-[rgba(38,33,27,0.09)] bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-serif text-[14px] font-semibold text-[#24211D]">
                      {drawerTab === "available"
                        ? `Available ${drawerSlot.district}`
                        : "Assigned Applicants"}
                    </h3>
                    <div className="inline-flex rounded-full border border-[rgba(38,33,27,0.09)] bg-[#FAF8F3] p-0.5 text-[10px]">
                      <button
                        type="button"
                        aria-pressed={drawerTab === "available"}
                        onClick={() => {
                          setDrawerTab("available");
                          setShowAllDrawerCards(false);
                        }}
                        className={`rounded-full px-2.5 py-0.5 font-medium cursor-pointer ${
                          drawerTab === "available" ? "bg-[#24211D] text-[#FFC20E]" : "text-[#5C564E]"
                        }`}
                      >
                        Available ({drawerAvailableStudents.length})
                      </button>
                      <button
                        type="button"
                        aria-pressed={drawerTab === "assigned"}
                        onClick={() => {
                          setDrawerTab("assigned");
                          setShowAllDrawerCards(false);
                        }}
                        className={`rounded-full px-2.5 py-0.5 font-medium cursor-pointer ${
                          drawerTab === "assigned" ? "bg-[#24211D] text-[#FFC20E]" : "text-[#5C564E]"
                        }`}
                      >
                        Assigned ({drawerAssignedStudents.length})
                      </button>
                    </div>
                  </div>

                  {activeDrawerList.length === 0 ? (
                    <p className="rounded-[12px] bg-[#FAF8F3] p-3 text-center text-xs text-[#6B655D]">
                      No students in this list yet.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {visibleDrawerCards.map((st) => {
                        const meta = metaById[st.id];
                        const gender = classifyGender(st.gender);
                        const isAssignedToThisVol = meta?.volunteerId === drawerSlot.volunteerId;
                        const isAssignedOther = Boolean(meta?.volunteerId && !isAssignedToThisVol);

                        return (
                          <div
                            key={st.id}
                            className={`flex min-w-0 flex-col justify-between gap-2 rounded-[14px] border p-2.5 ${
                              gender === "girl"
                                ? "border-[#F3BBD5] bg-[#FFF0F7]"
                                : "border-[#BDD4F7] bg-[#EFF6FF]"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => (onOpenStudent ?? onOpenVerifiedStudent)?.(st.id)}
                              className="min-w-0 space-y-1 text-left cursor-pointer"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <StudentAvatar gender={gender} className="h-8 w-7 shrink-0" />
                                <span
                                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold capitalize ${
                                    isAssignedToThisVol
                                      ? "bg-[#DCFCE7] text-[#14532D]"
                                      : isAssignedOther
                                        ? "bg-[#FDF7E3] text-[#4F3700]"
                                        : "bg-white/85 text-[#5C564E]"
                                  }`}
                                >
                                  {meta?.status ?? "pending"}
                                </span>
                              </div>
                              <div className="truncate font-serif text-[13px] font-semibold leading-tight text-[#24211D]">
                                {st.full_name || `Applicant #${st.id}`}
                              </div>
                              <div className="truncate font-mono text-[9.5px] text-[#5C564E] tabular-nums">
                                {st.mobile || "No phone"}
                              </div>
                            </button>

                            {onAssign && (
                              <button
                                type="button"
                                onClick={() =>
                                  void onAssign(st.id, isAssignedToThisVol ? "" : drawerSlot.volunteerId)
                                }
                                className={`w-full rounded-full px-2 py-1 text-[10px] font-semibold cursor-pointer motion-safe:transition-colors ${
                                  isAssignedToThisVol
                                    ? "border border-[#E4B6A4] bg-white/90 text-[#6E2E1C] hover:bg-[#FDF1EB]"
                                    : isAssignedOther
                                      ? "border border-[#E5CD84] bg-[#FDF7E3] text-[#4F3700] hover:bg-[#FFC20E]"
                                      : "border border-[#72A481] bg-white/95 text-[#1F4430] hover:bg-[#FFC20E] hover:text-[#24211D]"
                                }`}
                              >
                                {isAssignedToThisVol ? "Remove" : isAssignedOther ? "Reassign" : "Assign"}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {activeDrawerList.length > 4 && (
                    <button
                      type="button"
                      onClick={() => setShowAllDrawerCards((v) => !v)}
                      className="w-full rounded-full border border-[rgba(38,33,27,0.1)] bg-[#FAF8F3] py-1 text-[10.5px] font-semibold text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer"
                    >
                      {showAllDrawerCards ? "Show top 4" : `+${activeDrawerList.length - 4} more`}
                    </button>
                  )}
                </div>
              ) : (
                <Link
                  href={`/pv-admin/districts?district=${encodeURIComponent(drawerSlot.district)}`}
                  onClick={() => setDrawerSlot(null)}
                  className="inline-flex w-full items-center justify-center rounded-full bg-[#FFC20E] px-4 py-2 text-xs font-semibold text-[#24211D] hover:bg-[#EAB000]"
                >
                  Available students {drawerSlot.district}
                </Link>
              )}

              {/* Collapsed Quick Availability Summary (Today / Tomorrow) matching map drawer */}
              <div className="shrink-0 space-y-2 rounded-[18px] border border-[rgba(38,33,27,0.09)] bg-white p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-serif text-[14px] font-semibold text-[#24211D]">
                    <CalendarDays size={14} aria-hidden="true" className="text-[#4F3700]" />
                    Availability
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerSlot(null);
                      setModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[rgba(38,33,27,0.12)] bg-[#FAF8F3] px-2.5 py-1 text-[10px] font-semibold text-[#24211D] hover:bg-[#FFC20E] cursor-pointer"
                  >
                    <Maximize2 size={10} aria-hidden="true" />
                    Full calendar
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
                  <div
                    className={`rounded-[12px] border px-2.5 py-1.5 ${
                      drawerTodaySlots.length > 0
                        ? "border-[#86C39A] bg-[#EEF7F1] text-[#1F4430]"
                        : "border-[rgba(38,33,27,0.08)] bg-[#F7F4EE] text-[#6B655D]"
                    }`}
                  >
                    <span className="block font-semibold">Today</span>
                    <span className="font-mono text-[10px] tabular-nums">
                      {drawerTodaySlots.length > 0
                        ? `${formatTimeShort(drawerTodaySlots[0].startTime)}–${formatTimeShort(drawerTodaySlots[0].endTime)}`
                        : "Not available"}
                    </span>
                  </div>
                  <div
                    className={`rounded-[12px] border px-2.5 py-1.5 ${
                      drawerTomorrowSlots.length > 0
                        ? "border-[#86C39A] bg-[#EEF7F1] text-[#1F4430]"
                        : "border-[rgba(38,33,27,0.08)] bg-[#F7F4EE] text-[#6B655D]"
                    }`}
                  >
                    <span className="block font-semibold">Tomorrow</span>
                    <span className="font-mono text-[10px] tabular-nums">
                      {drawerTomorrowSlots.length > 0
                        ? `${formatTimeShort(drawerTomorrowSlots[0].startTime)}–${formatTimeShort(drawerTomorrowSlots[0].endTime)}`
                        : "Not available"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[10px] text-[#6B655D]">
                  <span className="inline-flex items-center gap-1">
                    <MapPin size={10} aria-hidden="true" />
                    {drawerSlot.district}
                  </span>
                  <span className="font-mono tabular-nums">
                    {drawerUpcomingSlots.length} upcoming · {drawerVolSlots.length} slot{drawerVolSlots.length === 1 ? "" : "s"}
                  </span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {modalOpen && (
        <dialog
          ref={dialogRef}
          aria-label="Expanded schedule and timeline calendar"
          onCancel={(e) => {
            e.preventDefault();
            setModalOpen(false);
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
          className="m-auto h-[80dvh] w-[80vw] max-w-none overflow-hidden rounded-[24px] border border-black/10 bg-[#FDFCF9] text-[#24211D] backdrop:bg-[#24211D]/30 backdrop:backdrop-blur-sm"
        >
          <div className="flex h-full flex-col">
            <header className="flex flex-wrap items-center gap-3 border-b border-[#E4DED4] bg-[#FAF8F3] px-5 py-3">
              <span aria-hidden="true" className="flex shrink-0 gap-1.5">
                <i className="size-3 rounded-full bg-[#E48572]" />
                <i className="size-3 rounded-full bg-[#EDBC51]" />
                <i className="size-3 rounded-full bg-[#7FB293]" />
              </span>
              <div className="mr-auto flex min-w-0 flex-wrap items-center gap-2">
                <h2 className="font-serif text-lg font-semibold leading-tight text-[#24211D]">
                  Schedule &amp; Timeline
                </h2>
                {selectedDistrict && <DistrictBadge name={selectedDistrict} />}
                <span className="text-xs text-[#6B655D]">
                  {formatRangeHeading(visibleDates)} · {visibleCount} slot{visibleCount === 1 ? "" : "s"}
                </span>
              </div>
              {controls(true)}
              <button
                type="button"
                aria-label="Close expanded calendar"
                onClick={() => setModalOpen(false)}
                className="grid size-8 shrink-0 place-items-center rounded-full border border-black/10 bg-white hover:bg-[#F7F4EE] cursor-pointer"
              >
                <X size={15} />
              </button>
            </header>
            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              <ScheduleGrid
                todayIso={todayIso}
                visibleDates={visibleDates}
                slots={filteredSlots}
                verifiedItems={filteredVerified}
                hourPx={54}
                onToggleDay={toggleDay}
                onSelectSlot={(slot) => {
                  setModalOpen(false);
                  openDrawer(slot);
                }}
                onOpenVerifiedStudent={(appId) => {
                  setModalOpen(false);
                  onOpenVerifiedStudent?.(appId);
                }}
              />
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
