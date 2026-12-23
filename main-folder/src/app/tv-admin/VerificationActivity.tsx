"use client";

import { useMemo } from "react";
import { VerificationActivity as ActivityGrid, type ActivityDay } from "@/components/VerificationActivity";

const VOLUNTEER_POOL = ["Priya R.", "Arjun K.", "Divya S.", "Karthik M.", "Sneha P."];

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

export function VerificationActivity({ liveCompleted, liveAssigned }: { liveCompleted: number; liveAssigned: number }) {
  const weeks = useMemo(() => buildMockWeeks(liveCompleted, liveAssigned), [liveCompleted, liveAssigned]);
  return <ActivityGrid weeks={weeks} />;
}
