"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2, X } from "lucide-react";
import { SurfacePanel } from "@/components/ui";
import {
  SLOT_TONES,
  addDaysIso,
  computeWindowBounds,
  formatHourLabel,
  formatTimeShort,
  getWeekDates,
  layoutDaySlots,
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

function ScheduleGrid({
  visibleDates,
  slots,
  hourPx,
  onToggleDay,
}: {
  visibleDates: string[];
  slots: PvAvailabilitySlot[];
  hourPx: number;
  onToggleDay: (iso: string) => void;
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
    () => asVolunteerSlots.filter((s) => visibleDates.includes(s.date)),
    [asVolunteerSlots, visibleDates],
  );

  const { startHour, endHour } = useMemo(() => {
    const raw = computeWindowBounds(visibleSlots);
    // Keep the embedded preview compact around actual slots (default 9am–6pm instead of tall empty bands)
    if (visibleSlots.length === 0) return { startHour: 9, endHour: 17 };
    return {
      startHour: Math.max(6, Math.min(raw.startHour, 9)),
      endHour: Math.min(22, Math.max(raw.endHour, 18)),
    };
  }, [visibleSlots]);

  const hours = useMemo(
    () => Array.from({ length: Math.max(1, endHour - startHour) }, (_, i) => startHour + i),
    [startHour, endHour],
  );

  const dayLayouts = useMemo(
    () =>
      visibleDates.map((date) => {
        const daySlots = visibleSlots.filter((s) => s.date === date);
        return { date, slots: daySlots, items: layoutDaySlots(daySlots).items };
      }),
    [visibleDates, visibleSlots],
  );

  const gridTemplate =
    visibleDates.length === 1
      ? "46px minmax(0, 1fr)"
      : `46px repeat(${visibleDates.length}, minmax(0, 1fr))`;

  return (
    <div className="overflow-x-auto rounded-[20px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3]">
      <div className={visibleDates.length > 1 ? "min-w-[600px] lg:min-w-0" : ""}>
        {/* Day Headers (exact TV Schedule style: weekday, Lora day, sage today dot, volunteer dots) */}
        <div
          className="grid border-b border-[rgba(38,33,27,0.08)] bg-[#FAF8F3]"
          style={{ gridTemplateColumns: gridTemplate }}
        >
          <div className="px-1.5 py-2.5 text-right font-mono text-[9px] font-medium text-[#6B655D]">
            IST
          </div>
          {dayLayouts.map((d) => {
            const info = formatShortDay(d.date);
            const isToday = d.date === TODAY_ISO;
            return (
              <button
                key={d.date}
                type="button"
                onClick={() => onToggleDay(d.date)}
                title="Click to focus this day / return to week"
                className="flex flex-col items-center gap-0.5 border-l border-[rgba(38,33,27,0.08)] py-2 hover:bg-[#FDFCF9]/80 cursor-pointer motion-safe:transition-colors"
              >
                <span className="text-[9px] font-semibold tracking-wider text-[#6B655D]">
                  {info.weekday}
                </span>
                <span
                  className={`grid size-7 place-items-center rounded-full font-serif text-[15px] font-semibold leading-none tabular-nums ${
                    isToday ? "bg-[#467355] text-white" : "text-[#24211D]"
                  }`}
                >
                  {info.day}
                </span>
                <div className="flex min-h-[7px] items-center justify-center gap-1">
                  {d.slots.slice(0, 5).map((s) => (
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

        {/* Hourly Time Grid */}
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
            const isToday = day.date === TODAY_ISO;
            return (
              <div
                key={day.date}
                className={`relative border-l border-[rgba(38,33,27,0.08)] ${
                  isToday ? "bg-[#FDFCF9]" : "bg-[#FDFCFA]"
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

                {day.items.map((item) => {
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
                    <div
                      key={item.slot.id}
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
                      className="absolute z-10 flex flex-col justify-between overflow-hidden rounded-[12px] border p-1.5"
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
                    </div>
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
}: {
  slots: PvAvailabilitySlot[];
  selectedDistrict: string;
}) {
  const [anchorDate, setAnchorDate] = useState(TODAY_ISO);
  const [viewMode, setViewMode] = useState<"week" | "day">("week");
  const [modalOpen, setModalOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const visibleDates = useMemo(
    () => (viewMode === "day" ? [anchorDate] : getWeekDates(anchorDate)),
    [anchorDate, viewMode],
  );
  const filteredSlots = useMemo(() => {
    const target = selectedDistrict.trim().toLowerCase();
    if (!target) return slots;
    return slots.filter((s) => s.district.trim().toLowerCase() === target);
  }, [slots, selectedDistrict]);
  const visibleCount = useMemo(
    () => filteredSlots.filter((s) => visibleDates.includes(s.date)).length,
    [filteredSlots, visibleDates],
  );

  useEffect(() => {
    const node = dialogRef.current;
    if (!modalOpen || !node) return;
    node.showModal();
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
      setAnchorDate(iso);
      setViewMode("day");
    }
  }

  const controls = (inModal: boolean) => (
    <div className="flex flex-wrap items-center gap-1.5">
      <div className="inline-flex items-center rounded-full border border-[rgba(38,33,27,0.1)] bg-white p-0.5">
        <button
          type="button"
          onClick={() => setAnchorDate((d) => addDaysIso(d, viewMode === "day" ? -1 : -7))}
          aria-label="Previous period"
          className="grid size-7 place-items-center rounded-full text-[#5C564E] hover:bg-[#F7F4EE] cursor-pointer"
        >
          <ChevronLeft size={14} />
        </button>
        <button
          type="button"
          onClick={() => {
            setAnchorDate(TODAY_ISO);
            setViewMode("week");
          }}
          className="rounded-full px-2.5 py-1 text-[11px] font-medium text-[#24211D] hover:bg-[#F7F4EE] cursor-pointer"
        >
          Today
        </button>
        <button
          type="button"
          onClick={() => setAnchorDate((d) => addDaysIso(d, viewMode === "day" ? 1 : 7))}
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

  return (
    <>
      <SurfacePanel
        title="Volunteer Availability"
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
          visibleDates={visibleDates}
          slots={filteredSlots}
          hourPx={34}
          onToggleDay={toggleDay}
        />
      </SurfacePanel>

      {modalOpen && (
        <dialog
          ref={dialogRef}
          aria-label="Expanded volunteer availability calendar"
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
                  Volunteer Availability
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
                visibleDates={visibleDates}
                slots={filteredSlots}
                hourPx={54}
                onToggleDay={toggleDay}
              />
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
