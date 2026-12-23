import { toMinutes, type SlotColor, type TvScheduleAssignment, type VolunteerSlot } from "./schedule.ts";

export type VolunteerCommentTag = "verified" | "follow_up" | "unreachable" | "issue" | "note";

export interface VolunteerRecord {
  id: string;
  name: string;
  phone: string;
  email?: string;
  color: SlotColor;
  active: boolean;
  joinedAt: string;
}

export interface VolunteerComment {
  id: string;
  volunteerId: string;
  applicationId: string | null;
  tag: VolunteerCommentTag;
  body: string;
  createdBy: string;
  createdAt: string;
}

export interface VolunteerApplicantRef {
  id: string;
  full_name?: string | null;
  mobile?: string | null;
  district?: string | null;
  gender?: string | null;
}

export interface VolunteerSummary {
  id: string;
  name: string;
  phone: string;
  email: string;
  color: SlotColor;
  active: boolean;
  joinedAt: string;
  assignedCount: number;
  completedCount: number;
  followUpCount: number;
  totalHandled: number;
  commentCount: number;
  upcomingHours: number;
  estimatedCapacity: number;
  isFreeToday: boolean;
  isFreeThisWeek: boolean;
  nextSlot: Pick<VolunteerSlot, "id" | "date" | "startTime" | "endTime"> | null;
}

export interface VolunteerTeamStats {
  total: number;
  freeToday: number;
  freeThisWeek: number;
  totalHours: number;
  assigned: number;
  completed: number;
  totalCapacity: number;
}

export interface VolunteerDossier {
  volunteer: VolunteerSummary;
  assignedApps: Array<{
    assignment: TvScheduleAssignment;
    slot: VolunteerSlot | null;
    applicant: VolunteerApplicantRef | null;
  }>;
  handledApps: Array<{
    assignment: TvScheduleAssignment;
    slot: VolunteerSlot | null;
    applicant: VolunteerApplicantRef | null;
  }>;
  slots: Array<VolunteerSlot & { assignedCount: number; capacity: number }>;
  comments: Array<VolunteerComment & { applicantName: string | null }>;
  availableApplicants: VolunteerApplicantRef[];
}

export const COMMENT_TAG_META: Record<
  VolunteerCommentTag,
  { label: string; bg: string; border: string; ink: string }
> = {
  verified: { label: "Verified", bg: "#E8F2EB", border: "#B2CCB9", ink: "#1F4430" },
  follow_up: { label: "Follow-up", bg: "#FAF2DC", border: "#E5CD84", ink: "#4F3700" },
  unreachable: { label: "Unreachable", bg: "#EDF1F4", border: "#C4CFD8", ink: "#2F414F" },
  issue: { label: "Issue", bg: "#FBECE5", border: "#E4B6A4", ink: "#6E2E1C" },
  note: { label: "Note", bg: "#F3EFE9", border: "#D2C7B7", ink: "#463D31" },
};

const PALETTE_CYCLE: SlotColor[] = ["rust", "blue", "sage", "plum", "ochre", "lavender"];

export function normalizePhone(raw?: string | null): string {
  return (raw ?? "").replace(/\D/g, "").slice(-10);
}

export function makeVolunteerId(name: string, phone: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20);
  const digits = normalizePhone(phone).slice(-4);
  return `vol-${slug || "member"}${digits ? `-${digits}` : ""}`;
}

export function slotDurationHours(slot: Pick<VolunteerSlot, "startTime" | "endTime">): number {
  const mins = Math.max(15, toMinutes(slot.endTime) - toMinutes(slot.startTime));
  return Math.round((mins / 60) * 10) / 10;
}

export function slotMatchesVolunteer(
  slot: Pick<VolunteerSlot, "volunteerName" | "phone">,
  volunteer: Pick<VolunteerRecord, "name" | "phone">
): boolean {
  const sp = normalizePhone(slot.phone);
  const vp = normalizePhone(volunteer.phone);
  if (sp && vp) return sp === vp;
  return slot.volunteerName.trim().toLowerCase() === volunteer.name.trim().toLowerCase();
}

export function resolveVolunteerRecords(
  seeded: readonly VolunteerRecord[],
  slots: readonly VolunteerSlot[]
): VolunteerRecord[] {
  const byPhone = new Map<string, VolunteerRecord>();
  const byName = new Map<string, VolunteerRecord>();
  const out: VolunteerRecord[] = [];

  for (const v of seeded) {
    out.push(v);
    const p = normalizePhone(v.phone);
    if (p) byPhone.set(p, v);
    byName.set(v.name.trim().toLowerCase(), v);
  }

  for (const s of slots) {
    const p = normalizePhone(s.phone);
    const key = s.volunteerName.trim().toLowerCase();
    if ((p && byPhone.has(p)) || byName.has(key)) continue;
    const rec: VolunteerRecord = {
      id: makeVolunteerId(s.volunteerName, s.phone),
      name: s.volunteerName,
      phone: s.phone,
      email: s.email ?? "",
      color: s.color ?? PALETTE_CYCLE[out.length % PALETTE_CYCLE.length],
      active: true,
      joinedAt: `${s.date}T00:00:00.000Z`,
    };
    out.push(rec);
    if (p) byPhone.set(p, rec);
    byName.set(key, rec);
  }

  return out;
}

export function buildVolunteerSummaries(params: {
  volunteers: readonly VolunteerRecord[];
  slots: readonly VolunteerSlot[];
  assignments: readonly TvScheduleAssignment[];
  comments: readonly VolunteerComment[];
  todayIso: string;
  weekEndIso: string;
  avgCallMinutes: number;
}): { volunteers: VolunteerSummary[]; teamStats: VolunteerTeamStats } {
  const { volunteers, slots, assignments, comments, todayIso, weekEndIso, avgCallMinutes } = params;
  const avg = Math.max(5, avgCallMinutes || 10);

  const slotsById = new Map<string, VolunteerSlot>();
  for (const s of slots) slotsById.set(s.id, s);

  const summaries: VolunteerSummary[] = volunteers.map((v) => {
    const mySlots = slots
      .filter((s) => slotMatchesVolunteer(s, v))
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
    const mySlotIds = new Set(mySlots.map((s) => s.id));

    const myAssignments = assignments.filter(
      (a) =>
        mySlotIds.has(a.slotId) ||
        (!slotsById.has(a.slotId) &&
          a.volunteerName.trim().toLowerCase() === v.name.trim().toLowerCase())
    );

    let assignedCount = 0;
    let completedCount = 0;
    let followUpCount = 0;
    for (const a of myAssignments) {
      if (a.status === "completed") completedCount += 1;
      else if (a.status === "follow_up") followUpCount += 1;
      else assignedCount += 1;
    }

    const upcomingSlots = mySlots.filter((s) => s.date >= todayIso);
    const upcomingHours = Math.round(
      upcomingSlots.reduce((sum, s) => sum + slotDurationHours(s), 0) * 10
    ) / 10;
    const estimatedCapacity = upcomingSlots.reduce((sum, s) => {
      const mins = Math.max(15, toMinutes(s.endTime) - toMinutes(s.startTime));
      return sum + Math.max(1, Math.floor(mins / avg));
    }, 0);

    const isFreeToday = mySlots.some((s) => s.date === todayIso);
    const isFreeThisWeek = mySlots.some((s) => s.date >= todayIso && s.date <= weekEndIso);
    const nextSlot = upcomingSlots[0]
      ? {
          id: upcomingSlots[0].id,
          date: upcomingSlots[0].date,
          startTime: upcomingSlots[0].startTime,
          endTime: upcomingSlots[0].endTime,
        }
      : null;

    const commentCount = comments.filter((c) => c.volunteerId === v.id).length;

    return {
      id: v.id,
      name: v.name,
      phone: v.phone,
      email: v.email ?? "",
      color: v.color,
      active: v.active,
      joinedAt: v.joinedAt,
      assignedCount,
      completedCount,
      followUpCount,
      totalHandled: assignedCount + completedCount + followUpCount,
      commentCount,
      upcomingHours,
      estimatedCapacity,
      isFreeToday,
      isFreeThisWeek,
      nextSlot,
    };
  });

  summaries.sort(
    (a, b) =>
      Number(b.isFreeToday) - Number(a.isFreeToday) ||
      b.upcomingHours - a.upcomingHours ||
      a.name.localeCompare(b.name)
  );

  const teamStats: VolunteerTeamStats = {
    total: summaries.length,
    freeToday: summaries.filter((s) => s.isFreeToday).length,
    freeThisWeek: summaries.filter((s) => s.isFreeThisWeek).length,
    totalHours: Math.round(summaries.reduce((sum, s) => sum + s.upcomingHours, 0) * 10) / 10,
    assigned: summaries.reduce((sum, s) => sum + s.assignedCount, 0),
    completed: summaries.reduce((sum, s) => sum + s.completedCount, 0),
    totalCapacity: summaries.reduce((sum, s) => sum + s.estimatedCapacity, 0),
  };

  return { volunteers: summaries, teamStats };
}

export function filterVolunteerSummaries(
  list: readonly VolunteerSummary[],
  query: string,
  filter: string
): VolunteerSummary[] {
  const q = query.trim().toLowerCase();
  const qDigits = normalizePhone(query);

  return list.filter((v) => {
    if (filter === "today" && !v.isFreeToday) return false;
    if (filter === "week" && !v.isFreeThisWeek) return false;
    if (filter === "assigned" && v.assignedCount === 0) return false;
    if (!q) return true;
    return (
      v.name.toLowerCase().includes(q) ||
      v.email.toLowerCase().includes(q) ||
      (qDigits.length > 0 && normalizePhone(v.phone).includes(qDigits))
    );
  });
}

export function buildVolunteerDossier(params: {
  volunteerId: string;
  volunteers: readonly VolunteerRecord[];
  slots: readonly VolunteerSlot[];
  assignments: readonly TvScheduleAssignment[];
  comments: readonly VolunteerComment[];
  applications: readonly VolunteerApplicantRef[];
  todayIso: string;
  weekEndIso: string;
  avgCallMinutes: number;
}): VolunteerDossier | null {
  const { volunteerId, volunteers, slots, assignments, comments, applications, todayIso, weekEndIso, avgCallMinutes } = params;
  const record = volunteers.find((v) => v.id === volunteerId);
  if (!record) return null;

  const { volunteers: summaries } = buildVolunteerSummaries({
    volunteers: [record],
    slots,
    assignments,
    comments,
    todayIso,
    weekEndIso,
    avgCallMinutes,
  });
  const summary = summaries[0];
  const avg = Math.max(5, avgCallMinutes || 10);

  const slotsById = new Map<string, VolunteerSlot>();
  for (const s of slots) slotsById.set(s.id, s);

  const appsById = new Map<string, VolunteerApplicantRef>();
  for (const app of applications) appsById.set(String(app.id), app);

  const mySlots = slots
    .filter((s) => slotMatchesVolunteer(s, record))
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
    .map((s) => {
      const assignedCount = assignments.filter((a) => a.slotId === s.id).length;
      const mins = Math.max(15, toMinutes(s.endTime) - toMinutes(s.startTime));
      const capacity = Math.max(1, Math.floor(mins / avg));
      return { ...s, assignedCount, capacity };
    });

  const mySlotIds = new Set(mySlots.map((s) => s.id));
  const myAssignments = assignments.filter(
    (a) =>
      mySlotIds.has(a.slotId) ||
      (!slotsById.has(a.slotId) &&
        a.volunteerName.trim().toLowerCase() === record.name.trim().toLowerCase())
  );

  const mapAssignment = (assignment: TvScheduleAssignment) => ({
    assignment,
    slot: slotsById.get(assignment.slotId) ?? null,
    applicant: appsById.get(String(assignment.applicationId)) ?? null,
  });

  const assignedApps = myAssignments.filter((a) => a.status === "assigned").map(mapAssignment);
  const handledApps = myAssignments.filter((a) => a.status !== "assigned").map(mapAssignment);

  const myComments = comments
    .filter((c) => c.volunteerId === record.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((c) => ({
      ...c,
      applicantName: c.applicationId ? (appsById.get(String(c.applicationId))?.full_name ?? `Applicant #${c.applicationId}`) : null,
    }));

  return {
    volunteer: summary,
    assignedApps,
    handledApps,
    slots: mySlots,
    comments: myComments,
    availableApplicants: applications.map((a) => ({
      id: String(a.id),
      full_name: a.full_name ?? null,
      mobile: a.mobile ?? null,
      district: a.district ?? null,
      gender: a.gender ?? null,
    })),
  };
}
