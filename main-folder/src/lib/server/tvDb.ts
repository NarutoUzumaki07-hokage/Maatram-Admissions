import { getWritePool, type DbPool } from "./adminDb.ts";

export type TvStageFilter = "all" | "unassigned" | "assigned" | "completed";

export interface TvChecklistInput {
  key: "family" | "marks_totals" | "schooling" | "course" | "income" | "housing";
  state: "verified" | "doubtful" | "mismatch";
  quickReasons: string[];
  note: string;
  sendToPv: boolean;
  pvResolved?: boolean;
  pvNote?: string;
}

export interface TvVerificationInput {
  version: number;
  volunteerId?: string | null;
  decision: "pending" | "selected" | "rejected";
  outcome?: "approve" | "reject" | "hold" | "flag" | null;
  reason?: string | null;
  schoolingType?: "govt_75" | "matric" | "cbse" | "other" | null;
  schoolingAnswer?: string | null;
  housingType?: "owned" | "rental" | "other" | null;
  hasProperties?: boolean;
  propertyNote?: string | null;
  monthlyRevenueText?: string | null;
  courseChoice?: string | null;
  courseReason?: string | null;
  extraPvNote?: string | null;
  interview?: Record<string, unknown>;
  comments?: string | null;
  items: TvChecklistInput[];
}

export async function getTvDashboardData(
  params: { stage?: TvStageFilter; volunteerId?: string | null; query?: string },
  pool: DbPool | null = getWritePool()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const stage = params.stage ?? "all";
  const volunteerId = params.volunteerId && /^\d+$/.test(params.volunteerId) ? params.volunteerId : null;
  const query = (params.query ?? "").trim();

  const client = await pool.connect();
  try {
    const [countsRes, itemsRes, volsRes, availRes] = await Promise.all([
      client.query(`
        SELECT
          now() AS as_of,
          (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS today_ist,
          ((now() AT TIME ZONE 'Asia/Kolkata')::date + 1)::text AS tomorrow_ist,
          count(*)::int AS total,
          count(*) FILTER (WHERE tv_stage = 'unassigned')::int AS unassigned,
          count(*) FILTER (WHERE tv_stage = 'assigned')::int AS assigned,
          count(*) FILTER (WHERE tv_stage = 'completed')::int AS completed
        FROM tv_queue_v2
      `),
      client.query(
        `SELECT application_id::text, full_name, gender, mobile, district, preferred_stream,
                confirmed_total, approved_at, tv_stage, assignment_id::text, volunteer_id::text,
                volunteer_name, assigned_at, completed_at, tv_decision, tv_outcome, tv_version::text,
                open_flag_count, comment_count, needs_admin_review
         FROM tv_queue_v2
         WHERE ($1 = 'all' OR tv_stage = $1)
           AND ($2::bigint IS NULL OR volunteer_id = $2)
           AND ($3 = '' OR lower(coalesce(full_name,'')) LIKE '%' || lower($3) || '%'
                OR lower(coalesce(district,'')) LIKE '%' || lower($3) || '%'
                OR application_id::text = $3)
         ORDER BY
           CASE tv_stage WHEN 'unassigned' THEN 1 WHEN 'assigned' THEN 2 ELSE 3 END,
           approved_at ASC, application_id ASC`,
        [stage, volunteerId, query]
      ),
      client.query(`
        SELECT v.id::text, v.name, v.phone, v.color, v.active,
               count(ta.id) FILTER (WHERE ta.status = 'assigned')::int AS assigned_count,
               count(ta.id) FILTER (WHERE ta.status = 'completed')::int AS completed_count
        FROM volunteers v
        LEFT JOIN tv_assignments ta ON ta.volunteer_id = v.id
        WHERE v.active = true
        GROUP BY v.id
        ORDER BY completed_count DESC, assigned_count DESC, v.name ASC
      `),
      client.query(`
        SELECT s.id::text, s.volunteer_id::text, v.name AS volunteer_name,
               v.phone, v.color,
               s.slot_date::text AS date,
               to_char(s.start_time, 'HH24:MI') AS start_time,
               to_char(s.end_time, 'HH24:MI') AS end_time
        FROM volunteer_slots s
        JOIN volunteers v ON v.id = s.volunteer_id
        WHERE s.is_active = true
          AND v.active = true
          AND s.slot_date IN (
            (now() AT TIME ZONE 'Asia/Kolkata')::date,
            (now() AT TIME ZONE 'Asia/Kolkata')::date + 1
          )
        ORDER BY s.slot_date ASC, s.start_time ASC, v.name ASC
      `),
    ]);

    const c = countsRes.rows[0] ?? {};
    const fallbackToday = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
    const fallbackTomorrow = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(
      new Date(Date.now() + 86_400_000)
    );
    return {
      ok: true as const,
      data: {
        as_of: c.as_of ?? new Date().toISOString(),
        today: String(c.today_ist ?? fallbackToday),
        tomorrow: String(c.tomorrow_ist ?? fallbackTomorrow),
        counts: {
          total: Number(c.total ?? 0),
          unassigned: Number(c.unassigned ?? 0),
          assigned: Number(c.assigned ?? 0),
          completed: Number(c.completed ?? 0),
        },
        availability: availRes.rows,
        items: itemsRes.rows,
        volunteers: volsRes.rows,
      },
    };
  } finally {
    client.release();
  }
}

export async function createTvAssignment(
  input: { applicationId: string; volunteerId: string; slotId?: string | null; actor: string },
  pool: DbPool | null = getWritePool()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query(
      `SELECT id FROM tv_assignments WHERE application_id = $1 LIMIT 1`,
      [input.applicationId]
    );
    if (existing.rows.length) {
      await client.query("ROLLBACK");
      return { ok: false as const, status: 409, error: "Application is already assigned." };
    }

    const inserted = await client.query(
      `INSERT INTO tv_assignments (application_id, volunteer_id, slot_id, status, assigned_by)
       SELECT q.id, v.id, $3, 'assigned', $4
       FROM verification_queue q
       JOIN volunteers v ON v.id = $2 AND v.active = true
       WHERE q.id = $1 AND q.queue = 'all_clear'
       RETURNING id::text, application_id::text, volunteer_id::text, slot_id::text, status, assigned_by, assigned_at`,
      [input.applicationId, input.volunteerId, input.slotId ?? null, input.actor]
    );
    if (!inserted.rows.length) {
      await client.query("ROLLBACK");
      return { ok: false as const, status: 404, error: "Approved application or active volunteer not found." };
    }

    await client.query(
      `INSERT INTO events (application_id, actor, action, details)
       VALUES ($1, $2, 'tv_assigned', $3::jsonb)`,
      [input.applicationId, input.actor, JSON.stringify({ volunteer_id: input.volunteerId })]
    );
    await client.query("COMMIT");
    return { ok: true as const, assignment: inserted.rows[0] };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    const code = (err as { code?: string }).code;
    if (code === "23505") {
      return { ok: false as const, status: 409, error: "Application is already assigned." };
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function removeTvAssignment(
  input: { applicationId: string; actor: string },
  pool: DbPool | null = getWritePool()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const removed = await client.query(
      `DELETE FROM tv_assignments
       WHERE application_id = $1 AND status = 'assigned'
       RETURNING id::text, application_id::text`,
      [input.applicationId]
    );
    if (!removed.rows.length) {
      const exists = await client.query(
        `SELECT status FROM tv_assignments WHERE application_id = $1 LIMIT 1`,
        [input.applicationId]
      );
      await client.query("ROLLBACK");
      return exists.rows.length
        ? { ok: false as const, status: 409, error: "Completed assignment cannot be unassigned." }
        : { ok: false as const, status: 404, error: "Assignment not found." };
    }
    await client.query(
      `INSERT INTO events (application_id, actor, action, details)
       VALUES ($1, $2, 'tv_unassigned', '{}'::jsonb)`,
      [input.applicationId, input.actor]
    );
    await client.query("COMMIT");
    return { ok: true as const, unassigned: input.applicationId };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function saveTvVerificationDb(
  applicationId: string,
  input: TvVerificationInput,
  actor: string,
  pool: DbPool | null = getWritePool()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const isCompleted = input.decision === "selected" || input.decision === "rejected";
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const upserted = await client.query(
      `INSERT INTO tele_verifications (
         application_id, volunteer_id, decision, outcome, reason,
         schooling_type, schooling_answer, housing_type, has_properties, property_note,
         monthly_revenue_text, course_choice, course_reason, extra_pv_note,
         interview, comments, decided_by, completed_at, updated_at, version
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, $8, $9, $10,
         $11, $12, $13, $14,
         $15::jsonb, $16, $17, CASE WHEN $18 THEN now() ELSE NULL END, now(), 1
       )
       ON CONFLICT (application_id) DO UPDATE SET
         volunteer_id = EXCLUDED.volunteer_id,
         decision = EXCLUDED.decision,
         outcome = EXCLUDED.outcome,
         reason = EXCLUDED.reason,
         schooling_type = EXCLUDED.schooling_type,
         schooling_answer = EXCLUDED.schooling_answer,
         housing_type = EXCLUDED.housing_type,
         has_properties = EXCLUDED.has_properties,
         property_note = EXCLUDED.property_note,
         monthly_revenue_text = EXCLUDED.monthly_revenue_text,
         course_choice = EXCLUDED.course_choice,
         course_reason = EXCLUDED.course_reason,
         extra_pv_note = EXCLUDED.extra_pv_note,
         interview = EXCLUDED.interview,
         comments = EXCLUDED.comments,
         decided_by = EXCLUDED.decided_by,
         completed_at = CASE WHEN $18 THEN coalesce(tele_verifications.completed_at, now()) ELSE tele_verifications.completed_at END,
         updated_at = now(),
         version = tele_verifications.version + 1
       WHERE tele_verifications.version = $19
       RETURNING application_id::text, decision, outcome, version::text, updated_at, completed_at`,
      [
        applicationId,
        input.volunteerId ?? null,
        input.decision,
        input.outcome ?? null,
        input.reason ?? null,
        input.schoolingType ?? null,
        input.schoolingAnswer ?? null,
        input.housingType ?? null,
        Boolean(input.hasProperties),
        input.propertyNote ?? null,
        input.monthlyRevenueText ?? null,
        input.courseChoice ?? null,
        input.courseReason ?? null,
        input.extraPvNote ?? null,
        JSON.stringify(input.interview ?? {}),
        input.comments ?? null,
        actor,
        isCompleted,
        input.version,
      ]
    );
    if (!upserted.rows.length) {
      await client.query("ROLLBACK");
      return { ok: false as const, status: 409, error: "VERSION_CONFLICT" };
    }

    for (const item of input.items) {
      await client.query(
        `INSERT INTO tv_checklist_items (
           application_id, item_key, state, quick_reasons, note, send_to_pv, pv_resolved, pv_note, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
         ON CONFLICT (application_id, item_key) DO UPDATE SET
           state = EXCLUDED.state,
           quick_reasons = EXCLUDED.quick_reasons,
           note = EXCLUDED.note,
           send_to_pv = EXCLUDED.send_to_pv,
           pv_resolved = EXCLUDED.pv_resolved,
           pv_note = EXCLUDED.pv_note,
           updated_at = now()`,
        [
          applicationId,
          item.key,
          item.state,
          item.quickReasons,
          item.note,
          item.state !== "verified" ? true : item.sendToPv,
          Boolean(item.pvResolved),
          item.pvNote ?? null,
        ]
      );
    }

    if (isCompleted) {
      await client.query(
        `UPDATE tv_assignments
         SET status = 'completed', completed_at = coalesce(completed_at, now())
         WHERE application_id = $1`,
        [applicationId]
      );
    }

    await client.query(
      `INSERT INTO events (application_id, actor, action, reason, details)
       VALUES ($1, $2, 'tv_verification_saved', $3, $4::jsonb)`,
      [applicationId, actor, input.reason ?? null, JSON.stringify({ decision: input.decision })]
    );
    await client.query("COMMIT");
    return {
      ok: true as const,
      verification: upserted.rows[0],
      tv_stage: isCompleted ? "completed" : "assigned",
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
