export type SlotColor = "rust" | "blue" | "sage" | "plum" | "ochre" | "lavender";

export interface AvailabilityFormConfig {
  slugToken: string;
  title: string;
  description: string;
  dateFrom: string;
  dateTo: string;
  isOpen: boolean;
  avgCallMinutes: number;
  updatedAt?: string;
}

export interface VolunteerSlot {
  volunteerId?: string;
  id: string;
  volunteerName: string;
  phone: string;
  email?: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM (24h, IST)
  endTime: string; // HH:MM (24h, IST)
  color: SlotColor;
}

export interface TvScheduleAssignment {
  id: string;
  applicationId: string;
  slotId: string;
  volunteerName: string;
  status: "assigned" | "completed" | "follow_up";
  assignedAt?: string;
}

export interface PositionedSlot {
  slot: VolunteerSlot;
  startMin: number;
  endMin: number;
  lane: number;
  totalLanes: number;
}

// Soft watercolor pastel tokens aligned with design.md / PastelTile (all dark ink >= 4.5:1 on bg & fill)
export const SLOT_TONES: Record<
  SlotColor,
  { bg: string; fill: string; border: string; ink: string; dot: string }
> = {
  rust: { bg: "#FDF1EB", fill: "#F7D8CB", border: "#E9C0B0", ink: "#6E2E1C", dot: "#D47F64" },
  blue: { bg: "#EEF5FC", fill: "#D2E4F6", border: "#BED5EB", ink: "#1E3E5E", dot: "#5B96CC" },
  sage: { bg: "#EEF7F1", fill: "#CEE4D4", border: "#B9D4C0", ink: "#1F4430", dot: "#5F9B72" },
  plum: { bg: "#FCF0F5", fill: "#F5D2E0", border: "#EABBD0", ink: "#5E1F3A", dot: "#C66E88" },
  ochre: { bg: "#FDF7E3", fill: "#F6E4AA", border: "#E8D28C", ink: "#4F3700", dot: "#D4A12A" },
  lavender: { bg: "#F3F0FA", fill: "#DCD4EE", border: "#C6BFE0", ink: "#3A2F63", dot: "#8A7AC0" },
};

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

export function formatTimeShort(hhmm: string): string {
  const mins = toMinutes(hhmm);
  const h24 = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const suffix = h24 >= 12 ? "pm" : "am";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return m === 0 ? `${h12} ${suffix}` : `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function formatHourLabel(hour: number): string {
  const h24 = ((hour % 24) + 24) % 24;
  const suffix = h24 >= 12 ? "pm" : "am";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12} ${suffix}`;
}

export function computeWindowBounds(slots: readonly VolunteerSlot[]): {
  startHour: number;
  endHour: number;
} {
  let startHour = 9;
  let endHour = 21;
  for (const s of slots) {
    const startMin = toMinutes(s.startTime);
    const endMin = toMinutes(s.endTime);
    if (startMin < startHour * 60) startHour = Math.max(0, Math.floor(startMin / 60));
    if (endMin > endHour * 60) endHour = Math.min(24, Math.ceil(endMin / 60));
  }
  return { startHour, endHour };
}

/**
 * Greedy lane packing per connected overlap cluster so concurrent slots sit side-by-side
 * with zero overlap (matching Google Calendar / reference layout).
 */
export function layoutDaySlots(slots: readonly VolunteerSlot[]): {
  items: PositionedSlot[];
  peakConcurrent: number;
} {
  const sorted = slots
    .map((slot) => ({
      slot,
      startMin: toMinutes(slot.startTime),
      endMin: Math.max(toMinutes(slot.startTime) + 15, toMinutes(slot.endTime)),
    }))
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  const items: PositionedSlot[] = [];
  let cluster: PositionedSlot[] = [];
  let laneEnds: number[] = [];
  let clusterMaxEnd = -1;
  let peakConcurrent = 0;

  function flushCluster() {
    const total = Math.max(1, laneEnds.length);
    if (total > peakConcurrent) peakConcurrent = total;
    for (const c of cluster) {
      c.totalLanes = total;
      items.push(c);
    }
    cluster = [];
    laneEnds = [];
    clusterMaxEnd = -1;
  }

  for (const entry of sorted) {
    if (cluster.length > 0 && entry.startMin >= clusterMaxEnd) {
      flushCluster();
    }
    let lane = laneEnds.findIndex((end) => end <= entry.startMin);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(entry.endMin);
    } else {
      laneEnds[lane] = entry.endMin;
    }
    if (entry.endMin > clusterMaxEnd) clusterMaxEnd = entry.endMin;
    cluster.push({ ...entry, lane, totalLanes: 1 });
  }
  if (cluster.length > 0) flushCluster();

  return { items, peakConcurrent };
}

export function computeDayWeight(peakConcurrent: number): number {
  if (peakConcurrent <= 1) return 1;
  if (peakConcurrent === 2) return 1.45;
  return 1.9;
}

export function computeSlotCapacity(slot: Pick<VolunteerSlot, "startTime" | "endTime">, avgCallMinutes: number): number {
  const duration = Math.max(15, toMinutes(slot.endTime) - toMinutes(slot.startTime));
  const avg = Math.max(5, avgCallMinutes || 10);
  return Math.max(1, Math.floor(duration / avg));
}

export function getWeekDates(anchorIso: string): string[] {
  const [y, m, d] = anchorIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0 = Sun, 1 = Mon
  const offsetToMon = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + offsetToMon);

  const out: string[] = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(dt);
    cur.setUTCDate(dt.getUTCDate() + i);
    out.push(cur.toISOString().slice(0, 10));
  }
  return out;
}

export function addDaysIso(iso: string, delta: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

export type SlotTimes = Pick<VolunteerSlot, "date" | "startTime" | "endTime">;

export function slotError(
  times: SlotTimes, slots: VolunteerSlot[], today: string, id?: string
): string | null {
  if (times.date < today) return "Choose today or a future date.";
  if (toMinutes(times.endTime) - toMinutes(times.startTime) < 30) return "Allow at least 30 minutes.";
  if (slots.some(s => s.id !== id && s.date === times.date &&
    times.startTime < s.endTime && times.endTime > s.startTime)) {
    return "This overlaps another availability slot.";
  }
  return null;
}

export function volunteerSchedule(
  volunteerId: string, slots: VolunteerSlot[], assignments: TvScheduleAssignment[]
) {
  const mine = slots.filter(s => s.volunteerId === volunteerId);
  const ids = new Set(mine.map(slot => slot.id));
  return { slots: mine, assignments: assignments.filter(a => ids.has(a.slotId)) };
}

interface PersonalActivity {
  today: string;
  calls: { date: string; status: string }[];
}

export function volunteerActivityWeeks({ today, calls }: PersonalActivity) {
  const end = addDaysIso(today, 6 - new Date(today).getUTCDay());
  const start = addDaysIso(end, 1 - 18 * 7);
  return Array.from({ length: 18 }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const key = addDaysIso(start, week * 7 + weekday);
      const day = calls.filter(c => c.date === key);
      const verified = day.filter(c => c.status === "completed").length;
      const followUp = day.filter(c => c.status === "pending").length;
      return {
        key, label: new Date(key).toLocaleDateString("en-IN", { timeZone: "UTC", dateStyle: "medium" }),
        calls: verified + followUp, verified, followUp,
        level: Math.min(4, verified + followUp),
      };
    })
  );
}
