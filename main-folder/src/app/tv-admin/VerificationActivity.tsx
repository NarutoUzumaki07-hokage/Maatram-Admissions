"use client";

import { useMemo, useState } from "react";
import { Calendar, CheckCircle2, Clock3, PhoneCall, UserCheck } from "lucide-react";
import { SurfacePanel } from "@/components/ui";

interface ActivityDay {
  key: string;
  label: string;
  calls: number;
  verified: number;
  followUp: number;
  avgMinutes: number;
  topVolunteer: string;
  level: 0 | 1 | 2 | 3 | 4;
}

const VOLUNTEER_POOL = ["Priya R.", "Arjun K.", "Divya S.", "Karthik M.", "Sneha P."];
const DAY_LABELS = ["", "Mon", "", "Wed", "", "Fri", ""];

const LEVEL_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "#EDE9DF",
  1: "#D4EBD9",
  2: "#A3D1AE",
  3: "#58986A",
  4: "#244B34",
};

function buildMockWeeks(liveCompleted: number, liveAssigned: number): ActivityDay[][] {
  const weeks = 18;
  const totalDays = weeks * 7;
  const baseDate = new Date(2026, 11, 22); // 2026-12-22
  const days: ActivityDay[] = [];

  for (let i = totalDays - 1; i >= 0; i--) {
    const d = new Date(baseDate);
    d.setDate(baseDate.getDate() - i);
    const seed = (i * 17 + d.getDate() * 7 + d.getMonth() * 13) % 19;
    const isToday = i === 0;
    const baseCalls = isToday
      ? Math.max(2, liveCompleted + liveAssigned)
      : seed < 4
        ? 0
        : seed < 8
          ? 2
          : seed < 13
            ? 5
            : seed < 17
              ? 8
              : 12;

    const verified = isToday ? liveCompleted : Math.max(0, Math.round(baseCalls * 0.75));
    const followUp = Math.max(0, baseCalls - verified);
    const level: 0 | 1 | 2 | 3 | 4 =
      baseCalls === 0 ? 0 : baseCalls <= 2 ? 1 : baseCalls <= 5 ? 2 : baseCalls <= 9 ? 3 : 4;

    days.push({
      key: d.toISOString().slice(0, 10),
      label: d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }),
      calls: baseCalls,
      verified,
      followUp,
      avgMinutes: baseCalls === 0 ? 0 : 4 + (seed % 5),
      topVolunteer: VOLUNTEER_POOL[seed % VOLUNTEER_POOL.length],
      level,
    });
  }

  const grid: ActivityDay[][] = [];
  for (let w = 0; w < weeks; w++) {
    grid.push(days.slice(w * 7, w * 7 + 7));
  }
  return grid;
}

export function VerificationActivity({
  liveCompleted,
  liveAssigned,
}: {
  liveCompleted: number;
  liveAssigned: number;
}) {
  const weeks = useMemo(
    () => buildMockWeeks(liveCompleted, liveAssigned),
    [liveCompleted, liveAssigned]
  );

  const allDays = useMemo(() => weeks.flat(), [weeks]);
  const totalCalls = useMemo(() => allDays.reduce((sum, d) => sum + d.calls, 0), [allDays]);
  const activeDays = useMemo(() => allDays.filter((d) => d.calls > 0).length, [allDays]);

  const [selectedKey, setSelectedKey] = useState<string>(() => allDays[allDays.length - 1]?.key ?? "");
  const selectedDay = allDays.find((d) => d.key === selectedKey) ?? allDays[allDays.length - 1];

  return (
    <SurfacePanel
      title="Verification Activity"
      subtitle={`${totalCalls} tele-verification calls across ${activeDays} active days`}
      className="h-full flex flex-col justify-between gap-4"
      headerRight={
        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#6B655D]">
          <span>Less</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              aria-hidden="true"
              className="size-3 rounded-[3px] border border-[rgba(38,33,27,0.08)]"
              style={{ backgroundColor: LEVEL_COLORS[lvl] }}
            />
          ))}
          <span>More</span>
        </div>
      }
    >
      {/* Consistency Heatmap Grid */}
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex items-start gap-2 min-w-max">
          <div className="grid grid-rows-7 gap-1.5 pr-1 text-[10px] font-medium text-[#6B655D]">
            {DAY_LABELS.map((lbl, idx) => (
              <span key={idx} className="h-3.5 leading-[14px]">
                {lbl}
              </span>
            ))}
          </div>

          <div
            role="grid"
            aria-label="Daily tele-verification consistency heatmap"
            className="flex gap-1.5"
          >
            {weeks.map((week, wi) => (
              <div key={wi} className="grid grid-rows-7 gap-1.5">
                {week.map((day) => {
                  const isSelected = selectedDay?.key === day.key;
                  return (
                    <button
                      key={day.key}
                      type="button"
                      onClick={() => setSelectedKey(day.key)}
                      title={`${day.label}: ${day.calls} calls (${day.verified} verified)`}
                      aria-label={`${day.label}: ${day.calls} tele-verification calls`}
                      aria-pressed={isSelected}
                      style={{ backgroundColor: LEVEL_COLORS[day.level] }}
                      className={`size-3.5 rounded-[4px] border border-[rgba(38,33,27,0.08)] cursor-pointer motion-safe:transition-transform hover:scale-110 ${
                        isSelected ? "ring-2 ring-[#24211D] ring-offset-1 ring-offset-[#F6F3EC]" : ""
                      }`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Selected Day Analytical Breakdown */}
      {selectedDay && (
        <div className="rounded-2xl border border-[rgba(38,33,27,0.08)] bg-white p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#24211D]">
              <Calendar size={14} className="text-[#5C564E]" />
              <span>{selectedDay.label}</span>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF4DF] px-2.5 py-0.5 text-[11px] font-medium text-[#4A3500]">
              <UserCheck size={12} />
              Lead: {selectedDay.calls > 0 ? selectedDay.topVolunteer : "No calls logged"}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded-xl bg-[#FAF8F4] px-3 py-2">
              <div className="flex items-center gap-1 text-[11px] text-[#6B655D]">
                <PhoneCall size={11} />
                Calls
              </div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-[#24211D] tabular-nums">
                {selectedDay.calls}
              </div>
            </div>
            <div className="rounded-xl bg-[#ECF3EE] px-3 py-2">
              <div className="flex items-center gap-1 text-[11px] text-[#244B34]">
                <CheckCircle2 size={11} />
                Verified
              </div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-[#244B34] tabular-nums">
                {selectedDay.verified}
              </div>
            </div>
            <div className="rounded-xl bg-[#F7ECE9] px-3 py-2">
              <div className="text-[11px] text-[#7A2E1D]">Follow-up</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-[#7A2E1D] tabular-nums">
                {selectedDay.followUp}
              </div>
            </div>
            <div className="rounded-xl bg-[#EEF2F7] px-3 py-2">
              <div className="flex items-center gap-1 text-[11px] text-[#2C4768]">
                <Clock3 size={11} />
                Avg Call
              </div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-[#2C4768] tabular-nums">
                {selectedDay.avgMinutes ? `${selectedDay.avgMinutes}m` : "—"}
              </div>
            </div>
          </div>
        </div>
      )}
    </SurfacePanel>
  );
}
