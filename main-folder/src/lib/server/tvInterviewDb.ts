import { getWritePool, type DbPool } from "./adminDb.ts";

export interface TvFlagInput {
  stepKey: "family" | "schooling" | "course" | "income" | "housing";
  fieldKey?: string | null;
  reason: string;
  severity?: "doubtful" | "mismatch" | "info";
  sendToPv?: boolean;
}

export interface TvSectionInput {
  key: "family" | "marks_totals" | "schooling" | "course" | "income" | "housing";
  state: "verified" | "doubtful" | "mismatch";
  note: string;
  sendToPv: boolean;
}

export interface SaveInterviewInput {
  version: number;
  outcome: "approve" | "reject" | "hold" | "flag";
  reason?: string | null;
  interview: Record<string, unknown>;
  sections: TvSectionInput[];
  flags: TvFlagInput[];
}

export async function getInterviewDetailDb(
  applicationId: string,
  pool: DbPool | null = getWritePool()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const client = await pool.connect();
  try {
    const appRes = await client.query(
      `SELECT a.id::text, a.full_name, a.father_name, a.mother_name,
              a.annual_family_income::float8 AS annual_family_income,
              ta.volunteer_id::text, ta.status AS assignment_status, ta.assigned_at,
              tv.decision, tv.outcome, tv.interview, tv.version::text, tv.updated_at
       FROM applications a
       LEFT JOIN tv_assignments ta ON ta.application_id = a.id
       LEFT JOIN tele_verifications tv ON tv.application_id = a.id
       WHERE a.id = $1 AND a.archived_at IS NULL
       LIMIT 1`,
      [applicationId]
    );
    const app = appRes.rows[0];
    if (!app) return { ok: false as const, status: 404, error: "NOT_FOUND" };

    const [ocrRes, sectionsRes, flagsRes, commentsRes] = await Promise.all([
      client.query(
        `SELECT field_path, result, form_value, extracted_value, resolved_at
         FROM checks WHERE application_id = $1 ORDER BY id ASC`,
        [applicationId]
      ),
      client.query(
        `SELECT item_key, state, note, send_to_pv, pv_resolved, pv_note
         FROM tv_checklist_items WHERE application_id = $1 ORDER BY item_key ASC`,
        [applicationId]
      ),
      client.query(
        `SELECT id::text, step_key, field_key, reason, severity, send_to_pv,
                is_active, resolved_by, resolved_at, resolution_note, created_by, created_at
         FROM tv_flags
         WHERE application_id = $1 AND is_active = true
         ORDER BY created_at ASC`,
        [applicationId]
      ),
      client.query(
        `SELECT id::text, volunteer_id::text, flag_id::text, tag, body, created_by, created_at
         FROM tv_comments
         WHERE application_id = $1
         ORDER BY created_at DESC`,
        [applicationId]
      ),
    ]);

    return {
      ok: true as const,
      data: {
        applicationId: String(app.id),
        locked: app.assignment_status === "completed",
        assignment: app.volunteer_id
          ? {
              volunteerId: String(app.volunteer_id),
              status: app.assignment_status,
              assignedAt: app.assigned_at,
            }
          : null,
        formSnapshot: {
          fullName: app.full_name,
          fatherName: app.father_name,
          motherName: app.mother_name,
          annualFamilyIncome: app.annual_family_income,
        },
        ocrChecks: ocrRes.rows,
        verification: {
          decision: app.decision ?? "pending",
          outcome: app.outcome ?? null,
          interview: app.interview ?? {},
          version: String(app.version ?? "0"),
          updatedAt: app.updated_at ?? null,
        },
        checklistItems: sectionsRes.rows,
        flags: flagsRes.rows,
        comments: commentsRes.rows,
      },
    };
  } finally {
    client.release();
  }
}

export async function saveInterviewDb(
  applicationId: string,
  input: SaveInterviewInput,
  actor: string,
  pool: DbPool | null = getWritePool()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const decision =
    input.outcome === "approve" ? "selected" : input.outcome === "reject" ? "rejected" : "pending";
  const isCompleted = decision !== "pending";

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const upserted = await client.query(
      `INSERT INTO tele_verifications (
         application_id, decision, outcome, reason, interview, decided_by, completed_at, updated_at, version
       ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, CASE WHEN $7 THEN now() ELSE NULL END, now(), 1)
       ON CONFLICT (application_id) DO UPDATE SET
         decision = EXCLUDED.decision,
         outcome = EXCLUDED.outcome,
         reason = EXCLUDED.reason,
         interview = EXCLUDED.interview,
         decided_by = EXCLUDED.decided_by,
         completed_at = CASE WHEN $7 THEN coalesce(tele_verifications.completed_at, now()) ELSE tele_verifications.completed_at END,
         updated_at = now(),
         version = tele_verifications.version + 1
       WHERE tele_verifications.version = $8
       RETURNING application_id::text, decision, outcome, version::text`,
      [
        applicationId,
        decision,
        input.outcome,
        input.reason ?? null,
        JSON.stringify(input.interview ?? {}),
        actor,
        isCompleted,
        input.version,
      ]
    );
    if (!upserted.rows.length) {
      await client.query("ROLLBACK");
      return { ok: false as const, status: 409, error: "VERSION_CONFLICT" };
    }

    // Write section states & notes ONLY (quick_reasons deprecated in favor of tv_flags).
    for (const sec of input.sections) {
      await client.query(
        `INSERT INTO tv_checklist_items (application_id, item_key, state, note, send_to_pv, updated_at)
         VALUES ($1, $2, $3, $4, $5, now())
         ON CONFLICT (application_id, item_key) DO UPDATE SET
           state = EXCLUDED.state,
           note = EXCLUDED.note,
           send_to_pv = EXCLUDED.send_to_pv,
           updated_at = now()`,
        [applicationId, sec.key, sec.state, sec.note, sec.sendToPv]
      );
    }

    const activeKeys = input.flags.map(
      (f) => `${f.stepKey}:${f.fieldKey ?? ""}:${f.reason.trim()}`
    );
    await client.query(
      `UPDATE tv_flags SET is_active = false
       WHERE application_id = $1 AND is_active = true AND resolved_at IS NULL
         AND NOT (step_key || ':' || coalesce(field_key,'') || ':' || reason = ANY($2::text[]))`,
      [applicationId, activeKeys]
    );

    const existingFlagsRes = await client.query(
      `SELECT step_key || ':' || coalesce(field_key,'') || ':' || reason AS key
       FROM tv_flags WHERE application_id = $1 AND is_active = true`,
      [applicationId]
    );
    const existingSet = new Set(existingFlagsRes.rows.map((r) => String(r.key)));

    for (const f of input.flags) {
      const k = `${f.stepKey}:${f.fieldKey ?? ""}:${f.reason.trim()}`;
      if (existingSet.has(k)) continue;
      await client.query(
        `INSERT INTO tv_flags (application_id, step_key, field_key, reason, severity, send_to_pv, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          applicationId,
          f.stepKey,
          f.fieldKey ?? null,
          f.reason.trim(),
          f.severity ?? "doubtful",
          f.sendToPv ?? true,
          actor,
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
       VALUES ($1, $2, 'tv_interview_saved', $3, $4::jsonb)`,
      [
        applicationId,
        actor,
        input.reason ?? null,
        JSON.stringify({ outcome: input.outcome, flag_count: input.flags.length }),
      ]
    );
    await client.query("COMMIT");

    return {
      ok: true as const,
      data: {
        applicationId,
        decision,
        outcome: input.outcome,
        tvStage: isCompleted ? "completed" : "assigned",
        needsAdminReview: input.outcome === "flag" || input.outcome === "hold" || input.flags.length > 0,
        openFlagCount: input.flags.length,
        version: String(upserted.rows[0].version),
      },
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function resolveTvFlagDb(
  applicationId: string,
  flagId: string,
  resolutionNote: string,
  actor: string,
  pool: DbPool | null = getWritePool()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(
      `UPDATE tv_flags
       SET resolved_by = $1, resolved_at = now(), resolution_note = $2
       WHERE id = $3 AND application_id = $4 AND is_active = true AND resolved_at IS NULL
       RETURNING id::text AS flag_id, resolved_by, resolved_at, resolution_note`,
      [actor, resolutionNote.trim(), flagId, applicationId]
    );
    if (!res.rows.length) {
      await client.query("ROLLBACK");
      return { ok: false as const, status: 404, error: "Flag not found or already resolved." };
    }
    const remRes = await client.query(
      `SELECT count(*)::int AS remaining FROM tv_flags
       WHERE application_id = $1 AND is_active = true AND resolved_at IS NULL`,
      [applicationId]
    );
    await client.query("COMMIT");
    return {
      ok: true as const,
      flagId: String(res.rows[0].flag_id),
      resolvedBy: res.rows[0].resolved_by,
      resolvedAt: res.rows[0].resolved_at,
      remainingOpenFlags: Number(remRes.rows[0]?.remaining ?? 0),
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function addTvCommentDb(
  input: {
    applicationId: string | null;
    volunteerId: string;
    flagId?: string | null;
    tag: "verified" | "follow_up" | "unreachable" | "issue" | "note";
    body: string;
    createdBy: string;
  },
  pool: DbPool | null = getWritePool()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const client = await pool.connect();
  try {
    const res = await client.query(
      `INSERT INTO tv_comments (application_id, volunteer_id, flag_id, tag, body, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id::text, application_id::text, volunteer_id::text, flag_id::text, tag, body, created_by, created_at`,
      [
        input.applicationId,
        input.volunteerId,
        input.flagId ?? null,
        input.tag,
        input.body.trim(),
        input.createdBy,
      ]
    );
    return { ok: true as const, comment: res.rows[0] };
  } finally {
    client.release();
  }
}
