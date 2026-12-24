import { getWritePool } from "./adminDb.ts";
import { addTvCommentDb } from "./tvInterviewDb.ts";
import type { SlotColor, TvScheduleAssignment, VolunteerSlot } from "../tv/schedule";
import {
  buildVolunteerDossier,
  buildVolunteerSummaries,
  filterVolunteerSummaries,
  type VolunteerApplicantRef,
  type VolunteerComment,
  type VolunteerCommentTag,
  type VolunteerDossier,
  type VolunteerRecord,
  type VolunteerSummary,
  type VolunteerTeamStats,
} from "../tv/volunteers";

function todayAndWeekEndIst(): { todayIso: string; weekEndIso: string } {
  const todayIso = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
  const [y, m, d] = todayIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 6));
  return { todayIso, weekEndIso: dt.toISOString().slice(0, 10) };
}

async function readRawVolunteerData() {
  const pool = getWritePool();
  if (!pool) {
    return {
      volunteers: [] as VolunteerRecord[],
      slots: [] as VolunteerSlot[],
      assignments: [] as TvScheduleAssignment[],
      comments: [] as VolunteerComment[],
      applications: [] as VolunteerApplicantRef[],
      avgCallMinutes: 10,
    };
  }
  const client = await pool.connect();
  try {
    const [volRes, slotRes, asgnRes, cmtRes, appRes, formRes] = await Promise.all([
      client.query(
        `SELECT id::text, name, phone, email, color, active, joined_at
         FROM volunteers ORDER BY name ASC`
      ),
      client.query(
        `SELECT s.id::text, s.volunteer_id::text, v.name AS volunteer_name,
                v.phone, v.email, v.color, s.slot_date::text AS date,
                to_char(s.start_time, 'HH24:MI') AS start_time,
                to_char(s.end_time, 'HH24:MI') AS end_time
         FROM volunteer_slots s
         JOIN volunteers v ON v.id = s.volunteer_id
         WHERE s.is_active = true`
      ),
      client.query(
        `SELECT ta.id::text, ta.application_id::text, ta.slot_id::text,
                v.name AS volunteer_name, ta.status, ta.assigned_at
         FROM tv_assignments ta
         JOIN volunteers v ON v.id = ta.volunteer_id`
      ),
      client.query(
        `SELECT id::text, volunteer_id::text, application_id::text, tag, body, created_by, created_at
         FROM tv_comments ORDER BY created_at DESC`
      ),
      client.query(
        `SELECT a.id::text AS id, a.full_name, a.mobile,
                coalesce(nullif(trim(a.district), ''), 'Unspecified') AS district, a.gender
         FROM verification_queue q
         JOIN applications a ON a.id = q.id
         WHERE q.queue = 'all_clear'`
      ),
      client.query(
        `SELECT avg_call_minutes FROM availability_forms ORDER BY date_from DESC, id DESC LIMIT 1`
      ),
    ]);

    return {
      volunteers: volRes.rows.map((v) => ({
        id: String(v.id),
        name: String(v.name),
        phone: String(v.phone),
        email: v.email ? String(v.email) : "",
        color: (v.color as SlotColor) || "blue",
        active: Boolean(v.active),
        joinedAt: String(v.joined_at),
      })),
      slots: slotRes.rows.map((s) => ({
        id: String(s.id),
        volunteerId: String(s.volunteer_id),
        volunteerName: String(s.volunteer_name),
        phone: String(s.phone ?? ""),
        email: String(s.email ?? ""),
        date: String(s.date),
        startTime: String(s.start_time),
        endTime: String(s.end_time),
        color: (s.color as SlotColor) || "blue",
      })),
      assignments: asgnRes.rows.map((a) => ({
        id: String(a.id),
        applicationId: String(a.application_id),
        slotId: a.slot_id ? String(a.slot_id) : "",
        volunteerName: String(a.volunteer_name),
        status: (a.status === "completed" ? "completed" : "assigned") as TvScheduleAssignment["status"],
        assignedAt: a.assigned_at ? String(a.assigned_at) : undefined,
      })),
      comments: cmtRes.rows.map((c) => ({
        id: String(c.id),
        volunteerId: String(c.volunteer_id),
        applicationId: c.application_id ? String(c.application_id) : null,
        tag: c.tag as VolunteerCommentTag,
        body: String(c.body),
        createdBy: String(c.created_by),
        createdAt: String(c.created_at),
      })),
      applications: appRes.rows.map((a) => ({
        id: String(a.id),
        full_name: a.full_name ? String(a.full_name) : null,
        mobile: a.mobile ? String(a.mobile) : null,
        district: a.district ? String(a.district) : null,
        gender: a.gender ? String(a.gender) : null,
      })),
      avgCallMinutes: Number(formRes.rows[0]?.avg_call_minutes ?? 10),
    };
  } finally {
    client.release();
  }
}

export async function listVolunteers(params: {
  query?: string;
  filter?: string;
}): Promise<{ volunteers: VolunteerSummary[]; teamStats: VolunteerTeamStats; todayIso: string }> {
  const { todayIso, weekEndIso } = todayAndWeekEndIst();
  const raw = await readRawVolunteerData();
  const { volunteers, teamStats } = buildVolunteerSummaries({
    volunteers: raw.volunteers,
    slots: raw.slots,
    assignments: raw.assignments,
    comments: raw.comments,
    todayIso,
    weekEndIso,
    avgCallMinutes: raw.avgCallMinutes,
  });
  return {
    volunteers: filterVolunteerSummaries(volunteers, params.query ?? "", params.filter ?? "all"),
    teamStats,
    todayIso,
  };
}

export async function getVolunteerDossier(volunteerId: string): Promise<VolunteerDossier | null> {
  const { todayIso, weekEndIso } = todayAndWeekEndIst();
  const raw = await readRawVolunteerData();
  return buildVolunteerDossier({
    volunteerId,
    volunteers: raw.volunteers,
    slots: raw.slots,
    assignments: raw.assignments,
    comments: raw.comments,
    applications: raw.applications,
    todayIso,
    weekEndIso,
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
  if (!/^\d+$/.test(input.volunteerId)) {
    return { ok: false, status: 400, error: "Invalid volunteer id." };
  }
  const res = await addTvCommentDb({
    volunteerId: input.volunteerId,
    applicationId: input.applicationId && /^\d+$/.test(input.applicationId) ? input.applicationId : null,
    tag: input.tag,
    body: input.body,
    createdBy: input.createdBy,
  });
  if (!res.ok) return { ok: false, status: res.status, error: res.error };
  const c = res.comment;
  return {
    ok: true,
    comment: {
      id: String(c.id),
      volunteerId: String(c.volunteer_id),
      applicationId: c.application_id ? String(c.application_id) : null,
      tag: c.tag as VolunteerCommentTag,
      body: String(c.body),
      createdBy: String(c.created_by),
      createdAt: String(c.created_at),
    },
  };
}
