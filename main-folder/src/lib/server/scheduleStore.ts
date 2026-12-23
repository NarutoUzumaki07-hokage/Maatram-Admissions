import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import {
  computeSlotCapacity, slotError, volunteerSchedule, type SlotTimes, type AvailabilityFormConfig,
  type SlotColor, type TvScheduleAssignment, type VolunteerSlot,
} from "../tv/schedule";
import type { VolunteerRecord } from "../tv/volunteers";

import { buildDashboardModalData } from "../../app/dashboard/toResumeModalData";
import type { Application } from "../../app/dashboard/data";
import type { TeleVerificationRecord } from "../tv/checklist";
import { submissionError, toVerification, type Submission } from "../tv/interview";

interface ScheduleDb {
  teleVerifications?: TeleVerificationRecord[];
  volunteers?: VolunteerRecord[];
  availabilityForm?: AvailabilityFormConfig;
  volunteerSlots?: VolunteerSlot[];
  tvScheduleAssignments?: TvScheduleAssignment[];
  applications?: Array<Record<string, unknown>>;
}

const DB_PATH = path.join(process.cwd(), "mock", "db.json");
const COLORS: SlotColor[] = ["rust", "blue", "sage", "plum", "ochre", "lavender"];

function mockBaseUrl(): string | null {
  const raw = process.env.MOCK_JSON_SERVER_URL?.trim().replace(/\/+$/, "");
  return raw || null;
}

function readLocalDb(): ScheduleDb {
  return JSON.parse(readFileSync(DB_PATH, "utf8")) as ScheduleDb;
}

function writeLocalDb(db: ScheduleDb): void {
  writeFileSync(DB_PATH, JSON.stringify(db, null, 2), "utf8");
}

export async function readScheduleData() {
  const base = mockBaseUrl();
  if (base) {
    try {
      const res = await fetch(`${base}/schedule`, {
        cache: "no-store",
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) return (await res.json()) as {
        form: AvailabilityFormConfig | null;
        slots: VolunteerSlot[];
        assignments: TvScheduleAssignment[];
        applications: Array<Record<string, unknown>>;
      };
    } catch {
      // shortcut: fall back to mock/db.json on disk when the local JSON server isn't running
    }
  }
  const db = readLocalDb();
  return {
    form: db.availabilityForm ?? null,
    slots: db.volunteerSlots ?? [],
    assignments: db.tvScheduleAssignments ?? [],
    applications: (db.applications ?? []).filter(
      (a) => a.queue === "all_clear" || a.stage === "tele_verification_ready"
    ),
  };
}

export async function updateAvailabilityForm(patch: {
  title?: string;
  description?: string;
  dateFrom?: string;
  dateTo?: string;
  isOpen?: boolean;
  avgCallMinutes?: number;
  rotateToken?: boolean;
}): Promise<AvailabilityFormConfig | null> {
  const base = mockBaseUrl();
  if (base) {
    try {
      const res = await fetch(`${base}/tv-form`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
        cache: "no-store",
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        const body = (await res.json()) as { form: AvailabilityFormConfig };
        return body.form;
      }
    } catch {
      // fall through to local file
    }
  }
  const db = readLocalDb();
  const current = db.availabilityForm;
  if (!current) return null;
  const updated: AvailabilityFormConfig = {
    ...current,
    title: patch.title ?? current.title,
    description: patch.description ?? current.description,
    dateFrom: patch.dateFrom ?? current.dateFrom,
    dateTo: patch.dateTo ?? current.dateTo,
    isOpen: patch.isOpen ?? current.isOpen,
    avgCallMinutes: patch.avgCallMinutes ?? current.avgCallMinutes,
    slugToken: patch.rotateToken ? randomBytes(8).toString("hex") : current.slugToken,
    updatedAt: new Date().toISOString(),
  };
  db.availabilityForm = updated;
  writeLocalDb(db);
  return updated;
}

export async function submitPublicAvailability(payload: {
  token: string;
  name: string;
  phone: string;
  email?: string;
  slots: Array<{ date: string; startTime: string; endTime: string }>;
}): Promise<{ ok: true; created: VolunteerSlot[] } | { ok: false; status: number; error: string }> {
  const base = mockBaseUrl();
  if (base) {
    try {
      const res = await fetch(`${base}/public-availability`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        cache: "no-store",
        signal: AbortSignal.timeout(2000),
      });
      const body = (await res.json()) as { created?: VolunteerSlot[]; error?: string };
      if (!res.ok) return { ok: false, status: res.status, error: body.error ?? "Could not save availability." };
      return { ok: true, created: body.created ?? [] };
    } catch {
      // fall through to local file
    }
  }
  const db = readLocalDb();
  const form = db.availabilityForm;
  if (!form || payload.token !== form.slugToken) {
    return { ok: false, status: 404, error: "Availability form not found." };
  }
  if (!form.isOpen) {
    return { ok: false, status: 403, error: "This availability form is currently closed." };
  }
  db.volunteerSlots = db.volunteerSlots ?? [];
  const color = COLORS[db.volunteerSlots.length % COLORS.length];
  const created: VolunteerSlot[] = payload.slots.map((s) => ({
    id: "slot-" + randomBytes(4).toString("hex"),
    volunteerName: payload.name,
    phone: payload.phone,
    email: payload.email ?? "",
    date: s.date,
    startTime: s.startTime,
    endTime: s.endTime,
    color,
  }));
  db.volunteerSlots.push(...created);
  writeLocalDb(db);
  return { ok: true, created };
}

export async function assignStudentToSlot(
  applicationId: string,
  slotId: string
): Promise<{ ok: true; assignment: TvScheduleAssignment } | { ok: false; status: number; error: string }> {
  const base = mockBaseUrl();
  if (base) {
    try {
      const res = await fetch(`${base}/tv-assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId, slotId }),
        cache: "no-store",
        signal: AbortSignal.timeout(2000),
      });
      const body = (await res.json()) as { assignment?: TvScheduleAssignment; error?: string };
      if (!res.ok) return { ok: false, status: res.status, error: body.error ?? "Could not assign applicant." };
      return { ok: true, assignment: body.assignment! };
    } catch {
      // fall through to local file
    }
  }
  const db = readLocalDb();
  db.tvScheduleAssignments = db.tvScheduleAssignments ?? [];
  if (db.tvScheduleAssignments.some((a) => a.applicationId === applicationId)) {
    return { ok: false, status: 409, error: "Applicant is already assigned to another slot." };
  }
  const slot = (db.volunteerSlots ?? []).find((s) => s.id === slotId);
  if (!slot) return { ok: false, status: 404, error: "Volunteer slot not found." };
  const assignment: TvScheduleAssignment = {
    id: "asgn-" + randomBytes(4).toString("hex"),
    applicationId,
    slotId,
    volunteerName: slot.volunteerName,
    status: "assigned",
    assignedAt: new Date().toISOString(),
  };
  db.tvScheduleAssignments.push(assignment);
  writeLocalDb(db);
  return { ok: true, assignment };
}

export async function removeStudentAssignment(assignmentId: string): Promise<void> {
  const base = mockBaseUrl();
  if (base) {
    try {
      const res = await fetch(`${base}/tv-assignments/${encodeURIComponent(assignmentId)}`, {
        method: "DELETE",
        cache: "no-store",
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) return;
    } catch {
      // fall through to local file
    }
  }
  const db = readLocalDb();
  db.tvScheduleAssignments = (db.tvScheduleAssignments ?? []).filter((a) => a.id !== assignmentId);
  writeLocalDb(db);
}

export type AvailabilityChange =
  | { action: "save"; id?: string; times: SlotTimes }
  | { action: "delete"; id: string };

// shortcut: the development account shares mock/db.json with the local schedule server, replace with the schedule database for production.
export function volunteerDashboard(volunteerId: string, change?: AvailabilityChange) {
  const db = readLocalDb();
  const volunteer = db.volunteers?.find(v => v.id === volunteerId && v.active);
  if (!volunteer) return { error: "Volunteer account unavailable." };
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
  const allSlots = db.volunteerSlots ??= [];
  const { slots, assignments } = volunteerSchedule(volunteerId, allSlots, db.tvScheduleAssignments ?? []);
  if (change) {
    const current = slots.find(s => s.id === change.id);
    if (change.id && (!current || current.date < today)) return { error: "Slot unavailable." };
    const booked = assignments.filter(a => a.slotId === change.id);
    if (change.action === "delete") {
      if (!current || booked.length) return { error: "Ask an admin to reassign these calls before deleting this slot." };
      db.volunteerSlots = allSlots.filter(s => s !== current);
    } else {
      const { times } = change;
      const error = slotError(times, slots, today, change.id);
      if (error) return { error };
      if (booked.length && current?.date !== times.date) return { error: "Booked calls must stay on their assigned day." };
      if (booked.length > computeSlotCapacity(times, db.availabilityForm?.avgCallMinutes ?? 10)) {
        return { error: "Allow enough time for the calls already assigned." };
      }
      if (current) Object.assign(current, times);
      else allSlots.push({
        id: "slot-" + randomBytes(8).toString("hex"), volunteerId, volunteerName: volunteer.name,
        phone: volunteer.phone, email: volunteer.email, color: volunteer.color, ...times,
      });
    }
    writeLocalDb(db);
  }

  const mine = (db.volunteerSlots ?? []).filter(s => s.volunteerId === volunteerId)
    .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  const applications = new Map(db.applications?.map(app => [String(app.id), app]));
  const calls = assignments.flatMap(assignment => {
    const app = applications.get(assignment.applicationId);
    const slot = mine.find(s => s.id === assignment.slotId);
    if (!slot || !app || (app.queue !== "all_clear" && app.stage !== "tele_verification_ready")) return [];
    return [{
      outcome: db.teleVerifications?.find(v => v.applicationId === assignment.applicationId && v.volunteerName === volunteer.name)?.outcome,
      id: assignment.applicationId, date: slot.date, startTime: slot.startTime, endTime: slot.endTime,
      status: assignment.status === "follow_up" ? "pending" as const : assignment.status,
      full_name: String(app.full_name || "Unnamed applicant"), gender: String(app.gender || ""),
      mobile: String(app.mobile || ""), district: String(app.district || ""),
      stream: String(app.preferred_stream || ""), marks: app.confirmed_total == null ? null : Number(app.confirmed_total),
    }];
  }).sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  return {
    role: "tv_volunteer" as const, name: volunteer.name, today, calls,
    slots: mine.filter(s => s.date >= today).map(({ id, date, startTime, endTime, color }) => ({
      id, date, startTime, endTime, color, booked: assignments.filter(a => a.slotId === id).length,
    })),
  };
}

export type VolunteerDashboard = Extract<ReturnType<typeof volunteerDashboard>, { role: "tv_volunteer" }>;

export function volunteerInterview(volunteerId: string, id: string, input?: Submission) {
  const db = readLocalDb();
  const volunteer = db.volunteers?.find(v => v.id === volunteerId && v.active);
  const { assignments } = volunteerSchedule(volunteerId, db.volunteerSlots ?? [], db.tvScheduleAssignments ?? []);
  const assignment = assignments.find(a => a.applicationId === id);
  const app = db.applications?.find(a => String(a.id) === id) as (Application & { parent_status?: string }) | undefined;
  if (!volunteer || !assignment || !app || (app.queue !== "all_clear" && app.stage !== "tele_verification_ready")) {
    return { error: "This application is not available in your assignments.", status: 404 };
  }
  const records = db.teleVerifications ??= [];
  const index = records.findIndex(v => v.applicationId === id);
  const previous = records[index];
  const locked = assignment.status === "completed" || !!previous && (previous.decision !== "pending" || previous.outcome === "flag");
  const own = previous?.volunteerName === volunteer.name ? previous : undefined;
  const limits = {
    tenth: app.academics?.find(a => a.grade === 10)?.maximum_marks ?? 500,
    twelfth: app.academics?.find(a => a.grade === 12)?.maximum_marks ?? app.maximum_marks ?? 600,
  };
  if (input) {
    if (locked || previous !== own || input.version !== (own?.version ?? 0)) {
      return { error: "This verification changed. Reopen the student before continuing.", status: 409 };
    }
    const error = submissionError(input, limits);
    if (error) return { error, status: 400 };
    const result = toVerification(id, volunteer.name, input);
    if (previous) records[index] = result;
    else records.push(result);
    assignment.status = result.decision === "pending" ? "follow_up" : "completed";
    writeLocalDb(db);
    return { saved: true };
  }
  const resume = buildDashboardModalData({
    ...app, documents: app.documents.map(doc => ({ ...doc, drive_file_id: null })),
  }, undefined, null);
  return { detail: {
    id, resume, limits, volunteer: volunteer.name, locked, version: own?.version ?? 0,
    interview: own?.interview, outcome: own?.outcome, reason: own?.reason, updatedAt: own?.updatedAt,
    parentStatus: typeof app.parent_status === "string" ? app.parent_status : "",
  } };
}

export type InterviewDetail = NonNullable<ReturnType<typeof volunteerInterview>["detail"]>;
