import { randomBytes } from "node:crypto";
import { getWritePool } from "./adminDb.ts";
import {
  submitPublicAvailabilityDb,
} from "./availabilityDb.ts";
import {
  addVolunteerSlotDb,
  deleteVolunteerSlotDb,
  getVolunteerDashboardDb,
  updateVolunteerSlotDb,
} from "./volunteerPortalDb.ts";
import { getInterviewDetailDb, saveInterviewDb } from "./tvInterviewDb.ts";
import { createTvAssignment } from "./tvDb.ts";
import { buildDashboardModalData } from "../../app/dashboard/toResumeModalData";
import type { Application } from "../../app/dashboard/data";
import type {
  AvailabilityFormConfig,
  SlotColor,
  SlotTimes,
  TvScheduleAssignment,
  VolunteerSlot,
} from "../tv/schedule";
import type { Interview, Submission } from "../tv/interview";

function todayIst(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export async function readScheduleData() {
  const pool = getWritePool();
  if (!pool) return { form: null, slots: [], assignments: [], applications: [] };

  const client = await pool.connect();
  try {
    const [formRes, slotsRes, asgnRes, appsRes] = await Promise.all([
      client.query(
        `SELECT id::text, slug_token, title, description, date_from::text, date_to::text,
                is_open, avg_call_minutes, updated_at
         FROM availability_forms
         ORDER BY date_from DESC, id DESC
         LIMIT 1`
      ),
      client.query(
        `SELECT s.id::text, s.volunteer_id::text, v.name AS volunteer_name,
                v.phone, v.email, v.color,
                s.slot_date::text AS date,
                to_char(s.start_time, 'HH24:MI') AS start_time,
                to_char(s.end_time, 'HH24:MI') AS end_time
         FROM volunteer_slots s
         JOIN volunteers v ON v.id = s.volunteer_id
         WHERE s.is_active = true
         ORDER BY s.slot_date ASC, s.start_time ASC, v.name ASC`
      ),
      client.query(
        `SELECT ta.id::text, ta.application_id::text, ta.slot_id::text,
                v.name AS volunteer_name, ta.status, ta.assigned_at
         FROM tv_assignments ta
         JOIN volunteers v ON v.id = ta.volunteer_id
         ORDER BY ta.assigned_at DESC`
      ),
      client.query(
        `SELECT a.id::text AS id, a.full_name, a.gender, a.mobile, a.email,
                coalesce(nullif(trim(a.district), ''), 'Unspecified') AS district,
                a.preferred_stream, a.confirmed_total, a.approved_at,
                q.queue, q.stage, q.ocr_state, q.on_hold, q.eligibility
         FROM verification_queue q
         JOIN applications a ON a.id = q.id
         WHERE q.queue = 'all_clear'
         ORDER BY a.approved_at ASC NULLS LAST, a.id ASC`
      ),
    ]);

    const f = formRes.rows[0];
    const form: AvailabilityFormConfig | null = f
      ? {
          slugToken: String(f.slug_token),
          title: String(f.title),
          description: String(f.description ?? ""),
          dateFrom: String(f.date_from),
          dateTo: String(f.date_to),
          isOpen: Boolean(f.is_open),
          avgCallMinutes: Number(f.avg_call_minutes ?? 10),
          updatedAt: f.updated_at ? String(f.updated_at) : undefined,
        }
      : null;

    const slots: VolunteerSlot[] = slotsRes.rows.map((s) => ({
      id: String(s.id),
      volunteerId: String(s.volunteer_id),
      volunteerName: String(s.volunteer_name),
      phone: String(s.phone ?? ""),
      email: String(s.email ?? ""),
      date: String(s.date),
      startTime: String(s.start_time),
      endTime: String(s.end_time),
      color: (s.color as SlotColor) || "blue",
    }));

    const assignments: TvScheduleAssignment[] = asgnRes.rows.map((a) => ({
      id: String(a.id),
      applicationId: String(a.application_id),
      slotId: a.slot_id ? String(a.slot_id) : "",
      volunteerName: String(a.volunteer_name),
      status: a.status === "completed" ? "completed" : "assigned",
      assignedAt: a.assigned_at ? String(a.assigned_at) : undefined,
    }));

    return { form, slots, assignments, applications: appsRes.rows };
  } finally {
    client.release();
  }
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
  const pool = getWritePool();
  if (!pool) return null;
  const client = await pool.connect();
  try {
    const existing = await client.query(
      `SELECT id::text FROM availability_forms ORDER BY date_from DESC, id DESC LIMIT 1`
    );
    if (!existing.rows.length) {
      const today = todayIst();
      const inserted = await client.query(
        `INSERT INTO availability_forms (
           slug_token, title, description, date_from, date_to, is_open, avg_call_minutes, created_by
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'tv_admin')
         RETURNING slug_token, title, description, date_from::text, date_to::text,
                   is_open, avg_call_minutes, updated_at`,
        [
          randomBytes(8).toString("hex"),
          patch.title ?? "Weekly TV Availability",
          patch.description ?? "",
          patch.dateFrom ?? today,
          patch.dateTo ?? today,
          patch.isOpen ?? true,
          patch.avgCallMinutes ?? 10,
        ]
      );
      const r = inserted.rows[0];
      return {
        slugToken: String(r.slug_token),
        title: String(r.title),
        description: String(r.description ?? ""),
        dateFrom: String(r.date_from),
        dateTo: String(r.date_to),
        isOpen: Boolean(r.is_open),
        avgCallMinutes: Number(r.avg_call_minutes ?? 10),
        updatedAt: String(r.updated_at),
      };
    }

    const res = await client.query(
      `UPDATE availability_forms
       SET title = coalesce($1, title),
           description = coalesce($2, description),
           date_from = coalesce($3::date, date_from),
           date_to = coalesce($4::date, date_to),
           is_open = coalesce($5, is_open),
           avg_call_minutes = coalesce($6, avg_call_minutes),
           slug_token = CASE WHEN $7::boolean THEN $8 ELSE slug_token END,
           updated_at = now(),
           version = version + 1
       WHERE id = $9
       RETURNING slug_token, title, description, date_from::text, date_to::text,
                 is_open, avg_call_minutes, updated_at`,
      [
        patch.title ?? null,
        patch.description ?? null,
        patch.dateFrom ?? null,
        patch.dateTo ?? null,
        patch.isOpen ?? null,
        patch.avgCallMinutes ?? null,
        Boolean(patch.rotateToken),
        patch.rotateToken ? randomBytes(8).toString("hex") : null,
        existing.rows[0].id,
      ]
    );
    const r = res.rows[0];
    return {
      slugToken: String(r.slug_token),
      title: String(r.title),
      description: String(r.description ?? ""),
      dateFrom: String(r.date_from),
      dateTo: String(r.date_to),
      isOpen: Boolean(r.is_open),
      avgCallMinutes: Number(r.avg_call_minutes ?? 10),
      updatedAt: String(r.updated_at),
    };
  } finally {
    client.release();
  }
}

export async function submitPublicAvailability(payload: {
  token: string;
  name: string;
  phone: string;
  email: string;
  slots: Array<{ date: string; startTime: string; endTime: string }>;
}) {
  return submitPublicAvailabilityDb(payload.token, payload);
}

export async function assignStudentToSlot(
  applicationId: string,
  slotId: string,
  actor = "tv_admin"
): Promise<{ ok: true; assignment: TvScheduleAssignment } | { ok: false; status: number; error: string }> {
  const pool = getWritePool();
  if (!pool) return { ok: false, status: 503, error: "Database configuration missing" };
  const client = await pool.connect();
  let volunteerId: string;
  let volunteerName: string;
  try {
    const slotRes = await client.query(
      `SELECT s.volunteer_id::text, v.name
       FROM volunteer_slots s JOIN volunteers v ON v.id = s.volunteer_id
       WHERE s.id = $1 AND s.is_active = true LIMIT 1`,
      [slotId]
    );
    if (!slotRes.rows.length) {
      return { ok: false, status: 404, error: "Volunteer slot not found." };
    }
    volunteerId = String(slotRes.rows[0].volunteer_id);
    volunteerName = String(slotRes.rows[0].name);
  } finally {
    client.release();
  }
  const res = await createTvAssignment({ applicationId, volunteerId, slotId, actor }, pool);
  if (!res.ok) return res;
  return {
    ok: true,
    assignment: {
      id: String(res.assignment.id),
      applicationId: String(res.assignment.application_id),
      slotId,
      volunteerName,
      status: "assigned",
      assignedAt: String(res.assignment.assigned_at),
    },
  };
}

export async function removeStudentAssignment(assignmentId: string): Promise<void> {
  const pool = getWritePool();
  if (!pool) return;
  const client = await pool.connect();
  try {
    await client.query(`DELETE FROM tv_assignments WHERE id = $1 AND status = 'assigned'`, [
      assignmentId,
    ]);
  } finally {
    client.release();
  }
}

export type AvailabilityChange =
  | { action: "save"; id?: string; times: SlotTimes }
  | { action: "delete"; id: string };

export async function volunteerDashboard(volunteerId: string, change?: AvailabilityChange) {
  if (change) {
    const mut =
      change.action === "delete"
        ? await deleteVolunteerSlotDb(volunteerId, change.id)
        : change.id
          ? await updateVolunteerSlotDb(volunteerId, change.id, change.times)
          : await addVolunteerSlotDb(volunteerId, change.times);
    if (!mut.ok) return { error: mut.error, status: mut.status };
  }
  const res = await getVolunteerDashboardDb(volunteerId);
  if (!res.ok) return { error: res.error, status: res.status };
  const vol = res.data.volunteer;
  return {
    role: "tv_volunteer" as const,
    name: String(vol.name),
    today: res.data.today,
    calls: res.data.calls.map((c) => ({
      outcome: c.outcome as Submission["outcome"] | undefined,
      id: String(c.id),
      date: String(c.date ?? res.data.today),
      startTime: String(c.start_time ?? "09:00"),
      endTime: String(c.end_time ?? "10:00"),
      status: (c.status === "completed" ? "completed" : "pending") as "pending" | "completed" | "assigned",
      full_name: String(c.full_name ?? "Unnamed applicant"),
      gender: String(c.gender ?? ""),
      mobile: String(c.mobile ?? ""),
      district: String(c.district ?? ""),
      stream: String(c.stream ?? ""),
      marks: c.marks == null ? null : Number(c.marks),
    })),
    slots: res.data.slots.map((s) => ({
      id: String(s.id),
      date: String(s.date),
      startTime: String(s.start_time),
      endTime: String(s.end_time),
      color: (vol.color as SlotColor) || "blue",
      booked: Number(s.booked ?? 0),
    })),
  };
}

export type VolunteerDashboard = Extract<Awaited<ReturnType<typeof volunteerDashboard>>, { role: "tv_volunteer" }>;

export async function volunteerInterview(volunteerId: string, id: string, input?: Submission) {
  const existing = await getInterviewDetailDb(id);
  if (!existing.ok || existing.data.assignment?.volunteerId !== volunteerId) {
    return { error: "This application is not available in your assignments.", status: 404 };
  }
  if (input) {
    if (existing.data.locked) {
      return { error: "This verification is already completed.", status: 409 };
    }
    const saved = await saveInterviewDb(
      id,
      {
        version: input.version,
        outcome: input.outcome,
        reason: input.reason,
        interview: input.interview as unknown as Record<string, unknown>,
        sections: [],
        flags: input.interview.flags.map((f) => ({
          stepKey: f.step,
          fieldKey: f.field ?? null,
          reason: f.reason,
        })),
      },
      volunteerId
    );
    if (!saved.ok) return { error: saved.error, status: saved.status };
    return { saved: true };
  }

  const pool = getWritePool();
  if (!pool) return { error: "Database configuration missing", status: 503 };
  const client = await pool.connect();
  try {
    const appRes = await client.query(
      `SELECT a.id::text AS id, a.full_name, a.preferred_stream,
              a.date_of_birth::text AS date_of_birth, a.gender, a.aadhaar_last4,
              a.mobile, a.email, a.community, a.nationality, a.blood_group,
              a.father_name, a.father_occupation, a.mother_name, a.mother_occupation,
              a.guardian_details, a.annual_family_income::float8 AS annual_family_income,
              a.sibling_count, a.sibling_details, a.street, a.village_town,
              coalesce(nullif(trim(a.district), ''), 'Unspecified') AS district,
              a.state, a.pincode, a.permanent_address,
              q.queue, q.ocr_state, q.on_hold, a.confirmed_total, a.total_source,
              a.eligibility, a.stage, a.version::text AS version, a.approved_at, a.approved_by,
              ac.reported_total, ac.maximum_marks,
              coalesce(ac.percentage, 100.0 * ac.reported_total / nullif(ac.maximum_marks, 0))::float8 AS percent,
              NULL::timestamptz AS imported_at,
              ARRAY(SELECT DISTINCT replace(field_path || ' · ' || result, '_', ' ')
                    FROM checks WHERE application_id = a.id AND resolved_at IS NULL AND severity <> 'none'
                    ORDER BY 1) AS issues,
              ARRAY(SELECT json_build_object(
                      'grade', ax.grade, 'school', ax.school, 'board', ax.board,
                      'passing_year', ax.passing_year, 'register_number', ax.register_number,
                      'subject_group', ax.subject_group, 'reported_total', ax.reported_total,
                      'maximum_marks', ax.maximum_marks, 'percentage', ax.percentage::float8
                    ) FROM academics ax WHERE ax.application_id = a.id ORDER BY ax.grade) AS academics,
              ARRAY(SELECT json_build_object(
                      'grade', sm.grade, 'subject_slot', sm.subject_slot, 'reported_mark', sm.reported_mark
                    ) FROM subject_marks sm WHERE sm.application_id = a.id ORDER BY sm.grade, sm.subject_slot) AS subjects,
              ARRAY(SELECT json_build_object(
                      'id', c.id::text, 'field_path', c.field_path, 'result', c.result,
                      'form_value', c.form_value, 'extracted_value', c.extracted_value,
                      'confidence', c.confidence::float8, 'severity', c.severity,
                      'resolved_at', c.resolved_at
                    ) FROM checks c WHERE c.application_id = a.id ORDER BY c.id) AS checks,
              ARRAY(SELECT json_build_object(
                      'id', d.id::text, 'kind', d.kind, 'availability', d.availability,
                      'drive_file_id', NULL::text, 'state', j.state,
                      'confidence', (SELECT min(confidence)::float8 FROM ocr_pages WHERE job_id = j.id),
                      'ocr_pages', COALESCE((
                        SELECT json_agg(json_build_object(
                          'page', p.page, 'layout', p.layout,
                          'confidence', p.confidence::float8, 'extracted_fields', p.extracted_fields
                        ) ORDER BY p.page) FROM ocr_pages p WHERE p.job_id = j.id
                      ), '[]'::json)
                    ) FROM documents d LEFT JOIN LATERAL (
                      SELECT id, state FROM jobs WHERE document_id = d.id ORDER BY id DESC LIMIT 1
                    ) j ON true WHERE d.application_id = a.id ORDER BY d.kind, d.slot) AS documents,
              (SELECT name FROM volunteers WHERE id = $2 LIMIT 1) AS volunteer_name,
              (SELECT reason FROM tele_verifications WHERE application_id = a.id LIMIT 1) AS tv_reason
       FROM verification_queue q
       JOIN applications a ON a.id = q.id
       LEFT JOIN academics ac ON ac.application_id = a.id AND ac.grade = 12
       WHERE a.id = $1 AND q.queue = 'all_clear'
       LIMIT 1`,
      [id, volunteerId]
    );
    const row = appRes.rows[0];
    if (!row) {
      return { error: "This application is not available in your assignments.", status: 404 };
    }
    const app = row as unknown as Application;
    const resume = buildDashboardModalData(app, undefined, null);
    const ac10 = app.academics?.find((a) => a.grade === 10);
    const ac12 = app.academics?.find((a) => a.grade === 12);
    const rawInterview = existing.data.verification.interview;
    const hasInterview = rawInterview && typeof rawInterview === "object" && "answers" in rawInterview;

    return {
      detail: {
        id,
        resume,
        limits: {
          tenth: ac10?.maximum_marks ?? 500,
          twelfth: ac12?.maximum_marks ?? app.maximum_marks ?? 600,
        },
        volunteer: String(row.volunteer_name ?? ""),
        locked: existing.data.locked,
        version: Number(existing.data.verification.version ?? 0),
        interview: hasInterview ? (rawInterview as unknown as Interview) : undefined,
        outcome: (existing.data.verification.outcome ?? undefined) as Submission["outcome"] | undefined,
        reason: row.tv_reason ? String(row.tv_reason) : undefined,
        updatedAt: existing.data.verification.updatedAt ? String(existing.data.verification.updatedAt) : undefined,
        parentStatus: "",
      },
    };
  } finally {
    client.release();
  }
}

export type InterviewDetail = NonNullable<Awaited<ReturnType<typeof volunteerInterview>>["detail"]>;
