import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import type { TvScheduleAssignment, VolunteerSlot } from "../tv/schedule";
import {
  buildVolunteerDossier,
  buildVolunteerSummaries,
  filterVolunteerSummaries,
  resolveVolunteerRecords,
  type VolunteerApplicantRef,
  type VolunteerComment,
  type VolunteerCommentTag,
  type VolunteerDossier,
  type VolunteerRecord,
  type VolunteerSummary,
  type VolunteerTeamStats,
} from "../tv/volunteers";

interface VolunteerDb {
  volunteers?: VolunteerRecord[];
  volunteerSlots?: VolunteerSlot[];
  tvScheduleAssignments?: TvScheduleAssignment[];
  volunteerComments?: VolunteerComment[];
  applications?: Array<VolunteerApplicantRef & { queue?: string; stage?: string }>;
  availabilityForm?: { avgCallMinutes?: number };
}

const DB_PATH = path.join(process.cwd(), "mock", "db.json");
// shortcut: pinned to seeded mock week; switch to new Date() in IST when connected to live DB
const TODAY_ISO = "2026-12-22";
const WEEK_END_ISO = "2026-12-27";

function mockBaseUrl(): string | null {
  const raw = process.env.MOCK_JSON_SERVER_URL?.trim().replace(/\/+$/, "");
  return raw || null;
}

function readLocalDb(): VolunteerDb {
  return JSON.parse(readFileSync(DB_PATH, "utf8")) as VolunteerDb;
}

function writeLocalDb(db: VolunteerDb): void {
  writeFileSync(DB_PATH, JSON.stringify(db, null, 2), "utf8");
}

async function readRawVolunteerData() {
  const base = mockBaseUrl();
  if (base) {
    try {
      const res = await fetch(`${base}/volunteers-raw`, {
        cache: "no-store",
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        return (await res.json()) as {
          volunteers: VolunteerRecord[];
          slots: VolunteerSlot[];
          assignments: TvScheduleAssignment[];
          comments: VolunteerComment[];
          applications: VolunteerApplicantRef[];
          avgCallMinutes: number;
        };
      }
    } catch {
      // shortcut: fall back to mock/db.json on disk when the local JSON server isn't running
    }
  }
  const db = readLocalDb();
  return {
    volunteers: db.volunteers ?? [],
    slots: db.volunteerSlots ?? [],
    assignments: db.tvScheduleAssignments ?? [],
    comments: db.volunteerComments ?? [],
    applications: (db.applications ?? []).filter(
      (a) => a.queue === "all_clear" || a.stage === "tele_verification_ready"
    ),
    avgCallMinutes: db.availabilityForm?.avgCallMinutes ?? 10,
  };
}

export async function verificationVolunteer(name: string, applicationId: string) {
  const raw = await readRawVolunteerData();
  const matches = resolveVolunteerRecords(raw.volunteers, raw.slots).filter(v => v.name === name);
  if (matches.length !== 1) return { phone: null, comments: [] };
  const [volunteer] = matches;
  const comments = raw.comments
    .filter(c => c.volunteerId === volunteer.id && c.applicationId === applicationId && c.createdBy === name)
    .map(c => c.body);
  return { phone: volunteer.phone, comments };
}

export async function listVolunteers(params: {
  query?: string;
  filter?: string;
}): Promise<{ volunteers: VolunteerSummary[]; teamStats: VolunteerTeamStats; todayIso: string }> {
  const raw = await readRawVolunteerData();
  const resolved = resolveVolunteerRecords(raw.volunteers, raw.slots);
  const { volunteers, teamStats } = buildVolunteerSummaries({
    volunteers: resolved,
    slots: raw.slots,
    assignments: raw.assignments,
    comments: raw.comments,
    todayIso: TODAY_ISO,
    weekEndIso: WEEK_END_ISO,
    avgCallMinutes: raw.avgCallMinutes,
  });
  return {
    volunteers: filterVolunteerSummaries(volunteers, params.query ?? "", params.filter ?? "all"),
    teamStats,
    todayIso: TODAY_ISO,
  };
}

export async function getVolunteerDossier(volunteerId: string): Promise<VolunteerDossier | null> {
  const raw = await readRawVolunteerData();
  const resolved = resolveVolunteerRecords(raw.volunteers, raw.slots);
  return buildVolunteerDossier({
    volunteerId,
    volunteers: resolved,
    slots: raw.slots,
    assignments: raw.assignments,
    comments: raw.comments,
    applications: raw.applications,
    todayIso: TODAY_ISO,
    weekEndIso: WEEK_END_ISO,
    avgCallMinutes: raw.avgCallMinutes,
  });
}

export async function addVolunteerComment(input: {
  volunteerId: string;
  applicationId: string | null;
  tag: VolunteerCommentTag;
  body: string;
  createdBy: string;
}): Promise<{ ok: true; comment: VolunteerComment } | { ok: false; status: number; error: string }> {
  const dossier = await getVolunteerDossier(input.volunteerId);
  if (!dossier) return { ok: false, status: 404, error: "Volunteer not found." };

  const base = mockBaseUrl();
  if (base) {
    try {
      const res = await fetch(`${base}/volunteer-comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        cache: "no-store",
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        const body = (await res.json()) as { comment: VolunteerComment };
        return { ok: true, comment: body.comment };
      }
    } catch {
      // fall through to local file
    }
  }

  const db = readLocalDb();
  db.volunteerComments = db.volunteerComments ?? [];
  const comment: VolunteerComment = {
    id: "cmt-" + randomBytes(4).toString("hex"),
    volunteerId: input.volunteerId,
    applicationId: input.applicationId,
    tag: input.tag,
    body: input.body.trim(),
    createdBy: input.createdBy,
    createdAt: new Date().toISOString(),
  };
  db.volunteerComments.push(comment);
  writeLocalDb(db);
  return { ok: true, comment };
}
