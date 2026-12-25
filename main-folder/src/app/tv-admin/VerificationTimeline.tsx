"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Maximize2,
  Phone,
  RectangleVertical,
  X,
} from "lucide-react";
import { PASTEL_PALETTE } from "@/components/ui";
import { classifyGender } from "@/components/ApplicantCard";
import {
  addDaysIso,
  computeWindowBounds,
  formatHourLabel,
  formatTimeShort,
  getWeekDates,
  toMinutes,
} from "@/lib/tv/schedule";

export interface VerifiedTimelineItem {
  application_id: string;
  full_name: string | null;
  mobile: string | null;
  gender?: string | null;
  volunteer_name: string | null;
  completed_at: string;
}

interface PositionedEvent {
  item: VerifiedTimelineItem;
  date: string;
  time: string;
  verifiedLabel: string;
  startMin: number;
}

function toIstParts(iso: string): { date: string; time: string; label: string } | null {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(dt);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(dt);
  const label = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(dt);
  return { date, time, label };
}

function dayParts(date: string) {
  const dt = new Date(`${date}T00:00:00Z`);
  return {
    weekday: dt.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" }).toUpperCase(),
    day: dt.getUTCDate(),
  };
}

const iconBtn =
  "grid size-7 shrink-0 place-items-center rounded-full border border-black/10 bg-white/85 text-[#24211D] hover:bg-white hover:border-black/25 cursor-pointer motion-safe:transition-colors aria-pressed:bg-[#24211D] aria-pressed:text-[#FFC20E] aria-pressed:border-[#24211D]";

export function VerificationTimeline({
  today,
  items,
  onSelect,
}: {
  today: string;
  items: VerifiedTimelineItem[];
  onSelect: (applicationId: string) => void;
}) {
  const [anchorOverride, setAnchorOverride] = useState<string | null>(null);
  const [daily, setDaily] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const modalRef = useRef<HTMLDialogElement>(null);

  const anchor = anchorOverride ?? today;

  useEffect(() => {
    if (!expanded) return;
    const node = modalRef.current;
    if (!node) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    node.showModal();
    return () => {
      node.close();
      document.body.style.overflow = prev;
    };
  }, [expanded]);

  const events = useMemo<PositionedEvent[]>(() => {
    const out: PositionedEvent[] = [];
    for (const item of items) {
      const parts = toIstParts(item.completed_at);
      if (!parts) continue;
      out.push({
        item,
        date: parts.date,
        time: parts.time,
        verifiedLabel: parts.label,
        startMin: toMinutes(parts.time),
      });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
  }, [items]);

  const dates = useMemo(
    () => (!anchor ? [] : daily ? [anchor] : getWeekDates(anchor)),
    [daily, anchor]
  );
  const visible = useMemo(
    () => events.filter((ev) => dates.includes(ev.date)),
    [events, dates]
  );

  const { startHour, endHour } = useMemo(() => {
    if (visible.length === 0) return { startHour: 9, endHour: 18 };
    const bounds = computeWindowBounds(
      visible.map((ev) => ({
        date: ev.date,
        startTime: ev.time,
        endTime: `${String(Math.min(23, Math.floor((ev.startMin + 60) / 60))).padStart(2, "0")}:00`,
      }))
    );
    return {
      startHour: Math.min(bounds.startHour, 9),
      endHour: Math.max(bounds.endHour, 18),
    };
  }, [visible]);

  const ticks = Array.from({ length: Math.max(1, endHour - startHour) }, (_, i) => startHour + i);
  const heading = dates.length
    ? new Intl.DateTimeFormat("en-IN", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }).formatRange(new Date(`${dates[0]}T00:00:00Z`), new Date(`${dates[dates.length - 1]}T00:00:00Z`))
    : "";
  const previous = anchor ? addDaysIso(anchor, -dates.length) : "";
  const next = anchor ? addDaysIso(anchor, dates.length) : "";

  function renderCalendar(inModal: boolean) {
    const hourHeight = inModal ? 72 : 52;
    const minGridWidth = daily ? 0 : inModal ? 820 : 620;

    return (
      <div className="flex h-full min-w-0 flex-col overflow-hidden rounded-[24px] border border-black/10 bg-[#FAF8F3]">
        {/* Compact Mac-style header with icon controls */}
        <header className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span aria-hidden className="flex shrink-0 gap-1.5">
              <span className="size-2.5 rounded-full bg-[#FF5F57]" />
              <span className="size-2.5 rounded-full bg-[#FEBC2E]" />
              <span className="size-2.5 rounded-full bg-[#28C840]" />
            </span>
            <h2 className="truncate font-serif text-base font-semibold leading-none text-[#24211D] sm:text-lg">
              Student Verification Timeline
            </h2>
            <span className="hidden shrink-0 rounded-full bg-[#F6E6AC] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#4A3500] tabular-nums sm:inline">
              {heading} · {visible.length}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              className={iconBtn}
              aria-label="Previous period"
              title="Previous"
              onClick={() => setAnchorOverride(previous)}
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              className={iconBtn}
              aria-label="Jump to today"
              title="Today"
              onClick={() => setAnchorOverride(null)}
            >
              <CalendarCheck2 size={13} />
            </button>
            <button
              type="button"
              className={iconBtn}
              aria-label="Next period"
              title="Next"
              onClick={() => setAnchorOverride(next)}
            >
              <ChevronRight size={14} />
            </button>

            <span aria-hidden className="mx-1 h-4 w-px bg-black/10" />

            <button
              type="button"
              className={iconBtn}
              aria-label="Week view"
              aria-pressed={!daily}
              title="Week view"
              onClick={() => setDaily(false)}
            >
              <Columns3 size={13} />
            </button>
            <button
              type="button"
              className={iconBtn}
              aria-label="Day view"
              aria-pressed={daily}
              title="Day view"
              onClick={() => setDaily(true)}
            >
              <RectangleVertical size={13} />
            </button>

            <span aria-hidden className="mx-1 h-4 w-px bg-black/10" />

            {inModal ? (
              <button
                type="button"
                className={iconBtn}
                aria-label="Close expanded calendar"
                title="Close"
                onClick={() => setExpanded(false)}
              >
                <X size={14} />
              </button>
            ) : (
              <button
                type="button"
                className={iconBtn}
                aria-label="Expand calendar"
                title="Expand"
                onClick={() => setExpanded(true)}
              >
                <Maximize2 size={13} />
              </button>
            )}
          </div>
        </header>

        {/* Always-horizontal calendar grid (scrolls horizontally only on very narrow panes) */}
        <div
          className={`flex-1 overflow-auto overscroll-contain border-t border-black/10 ${
            inModal ? "max-h-[78dvh]" : "max-h-[380px]"
          }`}
        >
          <div
            className="grid"
            style={{
              minWidth: minGridWidth || undefined,
              gridTemplateColumns: `46px repeat(${dates.length}, minmax(0, 1fr))`,
            }}
          >
            {/* Sticky IST hour rail */}
            <div className="sticky left-0 z-[2] border-r border-black/[0.08] bg-[#FAF8F3] text-right font-mono text-[10px] text-[#5C564E]">
              <div className="sticky top-0 z-[3] grid h-11 place-items-center border-b border-black/[0.08] bg-[#FAF8F3] text-[9px] font-semibold">
                IST
              </div>
              {ticks.map((hour) => (
                <div
                  key={hour}
                  style={{ height: hourHeight }}
                  className="pr-1.5 pt-0.5 leading-none"
                >
                  {formatHourLabel(hour)}
                </div>
              ))}
            </div>

            {/* Day columns */}
            {dates.map((date) => {
              const { weekday, day } = dayParts(date);
              const dayEvents = visible.filter((ev) => ev.date === date);
              const isToday = date === today;
              const byHour = new Map<number, PositionedEvent[]>();
              for (const ev of dayEvents) {
                const h = Math.floor(ev.startMin / 60);
                const list = byHour.get(h) ?? [];
                list.push(ev);
                byHour.set(h, list);
              }

              return (
                <section
                  key={date}
                  className="min-w-0 border-r border-black/[0.08] last:border-r-0"
                >
                  <div className="sticky top-0 z-[1] flex h-11 items-center justify-center gap-1 border-b border-black/[0.08] bg-[#FAF8F3] px-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAnchorOverride(date);
                        setDaily(true);
                      }}
                      className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold cursor-pointer hover:underline ${
                        isToday ? "bg-[#244B34] text-white" : "text-[#24211D]"
                      }`}
                    >
                      <span className="opacity-75">{weekday}</span>
                      <span className="font-mono tabular-nums">{day}</span>
                    </button>
                    {dayEvents.length > 0 && (
                      <span className="font-mono text-[9px] font-semibold text-[#5C564E] tabular-nums">
                        ({dayEvents.length})
                      </span>
                    )}
                  </div>

                  <div className="relative bg-white">
                    {ticks.map((hour) => (
                      <div
                        key={hour}
                        style={{ height: hourHeight }}
                        className="border-t border-black/[0.06] first:border-t-0"
                      />
                    ))}

                    {Array.from(byHour.entries()).map(([hour, group]) => {
                      const topPx = Math.max(0, (hour - startHour) * hourHeight + 2);
                      return (
                        <div
                          key={hour}
                          style={{ top: topPx }}
                          className="absolute inset-x-0.5 z-[1] space-y-0.5"
                        >
                          {group.map((ev) => {
                            const g = classifyGender(ev.item.gender);
                            const tone = PASTEL_PALETTE[g === "girl" ? "rose" : g === "boy" ? "sky" : "sage"];
                            return (
                              <button
                                key={ev.item.application_id}
                                type="button"
                                onClick={() => onSelect(ev.item.application_id)}
                                style={{
                                  backgroundColor: tone.bg,
                                  borderColor: tone.softRing,
                                  color: tone.ink,
                                }}
                                title={`${ev.item.full_name || "Student"} · ${ev.item.mobile || "No phone"} · Verified ${ev.verifiedLabel}`}
                                className="flex w-full cursor-pointer flex-col justify-center rounded-lg border px-1.5 py-1 text-left hover:brightness-95 focus-visible:outline-2 focus-visible:outline-[#24211D] motion-safe:transition"
                              >
                                <span className="truncate text-[10px] font-semibold leading-tight text-[#24211D]">
                                  {ev.item.full_name || `#${ev.item.application_id}`}
                                </span>
                                <span className="inline-flex items-center gap-0.5 truncate font-mono text-[9px] leading-tight tabular-nums opacity-90">
                                  <Phone size={8} className="shrink-0" aria-hidden />
                                  {ev.item.mobile || "—"}
                                </span>
                                <span className="truncate font-mono text-[9px] font-medium leading-tight opacity-80">
                                  {formatTimeShort(ev.time)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {renderCalendar(false)}
      {expanded && (
        <dialog
          ref={modalRef}
          aria-label="Expanded student verification timeline"
          onCancel={(e) => {
            e.preventDefault();
            setExpanded(false);
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setExpanded(false);
          }}
          className="m-auto w-[96vw] max-w-[1380px] bg-transparent p-0 backdrop:bg-[#24211D]/35 backdrop:backdrop-blur-sm"
        >
          {renderCalendar(true)}
        </dialog>
      )}
    </>
  );
}
