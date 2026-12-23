import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import type {
  AvailabilityFormConfig,
  SlotColor,
  TvScheduleAssignment,
  VolunteerSlot,
} from "../tv/schedule";

interface ScheduleDb {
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
