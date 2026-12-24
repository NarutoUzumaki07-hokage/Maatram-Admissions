import { randomBytes } from "node:crypto";
import { getWritePool, type DbPool } from "./adminDb.ts";
import { DEFAULT_VOLUNTEER_PASSWORD, hashPassword } from "./volunteerAuth.ts";

export interface FormFieldInput {
  fieldKey: string;
  label: string;
  fieldType: "text" | "textarea" | "number" | "select" | "multiselect" | "boolean" | "date" | "email" | "phone";
  placeholder?: string | null;
  options?: string[];
  isRequired?: boolean;
  sortOrder?: number;
}

export interface CreateFormInput {
  title: string;
  description?: string;
  dateFrom: string;
  dateTo: string;
  timezone?: string;
  avgCallMinutes?: number;
  fields?: FormFieldInput[];
  createdBy: string;
}

export interface SubmitAvailabilityInput {
  name: string;
  phone: string;
  email: string;
  customAnswers?: Record<string, unknown>;
  slots: Array<{ date: string; startTime: string; endTime: string }>;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export async function createAvailabilityForm(
  input: CreateFormInput,
  pool: DbPool | null = getWritePool()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const slugToken = randomBytes(8).toString("hex");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const formRes = await client.query(
      `INSERT INTO availability_forms (
         slug_token, title, description, date_from, date_to, timezone, avg_call_minutes, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id::text, slug_token, title, description, date_from::text, date_to::text,
                 timezone, is_open, avg_call_minutes, version::text`,
      [
        slugToken,
        input.title,
        input.description ?? "",
        input.dateFrom,
        input.dateTo,
        input.timezone ?? "Asia/Kolkata",
        input.avgCallMinutes ?? 10,
        input.createdBy,
      ]
    );
    const form = formRes.rows[0];
    const fields: Record<string, unknown>[] = [];
    for (const f of input.fields ?? []) {
      const fRes = await client.query(
        `INSERT INTO availability_form_fields (
           form_id, field_key, label, field_type, placeholder, options, is_required, sort_order
         ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
         RETURNING id::text, field_key, label, field_type, placeholder, options, is_required, sort_order, is_active`,
        [
          form.id,
          f.fieldKey,
          f.label,
          f.fieldType,
          f.placeholder ?? null,
          JSON.stringify(f.options ?? []),
          Boolean(f.isRequired),
          f.sortOrder ?? 0,
        ]
      );
      if (fRes.rows[0]) fields.push(fRes.rows[0]);
    }
    await client.query("COMMIT");
    return { ok: true as const, form, fields };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    const code = (err as { code?: string }).code;
    if (code === "23514") return { ok: false as const, status: 400, error: "Invalid form date window (max 14 days)." };
    if (code === "23505") return { ok: false as const, status: 409, error: "Duplicate fieldKey in form." };
    throw err;
  } finally {
    client.release();
  }
}

export async function updateAvailabilityFormDb(
  formId: string,
  version: number,
  patch: {
    title?: string;
    description?: string;
    isOpen?: boolean;
    avgCallMinutes?: number;
    rotateToken?: boolean;
  },
  pool: DbPool | null = getWritePool()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const client = await pool.connect();
  try {
    const res = await client.query(
      `UPDATE availability_forms
       SET title = coalesce($1, title),
           description = coalesce($2, description),
           is_open = coalesce($3, is_open),
           avg_call_minutes = coalesce($4, avg_call_minutes),
           slug_token = CASE WHEN $5::boolean THEN $6 ELSE slug_token END,
           updated_at = now(),
           version = version + 1
       WHERE id = $7 AND version = $8
       RETURNING id::text, slug_token, title, description, date_from::text, date_to::text,
                 timezone, is_open, avg_call_minutes, version::text`,
      [
        patch.title ?? null,
        patch.description ?? null,
        patch.isOpen ?? null,
        patch.avgCallMinutes ?? null,
        Boolean(patch.rotateToken),
        patch.rotateToken ? randomBytes(8).toString("hex") : null,
        formId,
        version,
      ]
    );
    if (!res.rows.length) {
      const exists = await client.query(`SELECT 1 FROM availability_forms WHERE id = $1 LIMIT 1`, [formId]);
      return exists.rows.length
        ? { ok: false as const, status: 409, error: "VERSION_CONFLICT" }
        : { ok: false as const, status: 404, error: "FORM_NOT_FOUND" };
    }
    return { ok: true as const, form: res.rows[0] };
  } finally {
    client.release();
  }
}

export async function addFormFieldDb(
  formId: string,
  field: FormFieldInput,
  pool: DbPool | null = getWritePool()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const client = await pool.connect();
  try {
    const res = await client.query(
      `INSERT INTO availability_form_fields (
         form_id, field_key, label, field_type, placeholder, options, is_required, sort_order
       ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
       RETURNING id::text, field_key, label, field_type, placeholder, options, is_required, sort_order, is_active, field_version`,
      [
        formId,
        field.fieldKey,
        field.label,
        field.fieldType,
        field.placeholder ?? null,
        JSON.stringify(field.options ?? []),
        Boolean(field.isRequired),
        field.sortOrder ?? 0,
      ]
    );
    return { ok: true as const, field: res.rows[0] };
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "23503") return { ok: false as const, status: 404, error: "FORM_NOT_FOUND" };
    if (code === "23505") return { ok: false as const, status: 409, error: "FIELD_KEY_EXISTS" };
    throw err;
  } finally {
    client.release();
  }
}

export async function updateFormFieldDb(
  formId: string,
  fieldId: string,
  patch: {
    label?: string;
    placeholder?: string | null;
    options?: string[];
    isRequired?: boolean;
    sortOrder?: number;
    isActive?: boolean;
  },
  pool: DbPool | null = getWritePool()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const client = await pool.connect();
  try {
    const res = await client.query(
      `UPDATE availability_form_fields
       SET label = coalesce($1, label),
           placeholder = coalesce($2, placeholder),
           options = coalesce($3::jsonb, options),
           is_required = coalesce($4, is_required),
           sort_order = coalesce($5, sort_order),
           is_active = coalesce($6, is_active),
           field_version = field_version + 1,
           updated_at = now()
       WHERE id = $7 AND form_id = $8
       RETURNING id::text, field_key, label, field_type, placeholder, options, is_required, sort_order, is_active, field_version`,
      [
        patch.label ?? null,
        patch.placeholder ?? null,
        patch.options ? JSON.stringify(patch.options) : null,
        patch.isRequired ?? null,
        patch.sortOrder ?? null,
        patch.isActive ?? null,
        fieldId,
        formId,
      ]
    );
    if (!res.rows.length) return { ok: false as const, status: 404, error: "FIELD_NOT_FOUND" };
    return { ok: true as const, field: res.rows[0] };
  } finally {
    client.release();
  }
}

export async function getPublicAvailabilityForm(
  token: string,
  pool: DbPool | null = getWritePool()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const client = await pool.connect();
  try {
    const formRes = await client.query(
      `SELECT id::text, title, description, date_from::text, date_to::text, timezone, is_open
       FROM availability_forms WHERE slug_token = $1 LIMIT 1`,
      [token]
    );
    const form = formRes.rows[0];
    if (!form) return { ok: false as const, status: 404, error: "FORM_NOT_FOUND" };
    const fieldsRes = await client.query(
      `SELECT field_key, label, field_type, placeholder, options, is_required, sort_order
       FROM availability_form_fields
       WHERE form_id = $1 AND is_active = true
       ORDER BY sort_order ASC, id ASC`,
      [form.id]
    );
    return { ok: true as const, form, fields: fieldsRes.rows };
  } finally {
    client.release();
  }
}

export async function getFormScheduleDb(
  formId: string,
  pool: DbPool | null = getWritePool()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const client = await pool.connect();
  try {
    const formRes = await client.query(
      `SELECT id::text, slug_token, title, description, date_from::text, date_to::text,
              timezone, is_open, avg_call_minutes, version::text
       FROM availability_forms WHERE id = $1 LIMIT 1`,
      [formId]
    );
    const form = formRes.rows[0];
    if (!form) return { ok: false as const, status: 404, error: "FORM_NOT_FOUND" };
    const [volsRes, slotsRes] = await Promise.all([
      client.query(
        `SELECT volunteer_id::text, volunteer_name, phone, has_submitted, submitted_at,
                active_slot_count, total_hours::float8
         FROM volunteer_weekly_status
         WHERE form_id = $1
         ORDER BY has_submitted ASC, volunteer_name ASC`,
        [formId]
      ),
      client.query(
        `SELECT s.id::text, s.volunteer_id::text, v.name AS volunteer_name,
                s.slot_date::text AS date, to_char(s.start_time, 'HH24:MI') AS start_time,
                to_char(s.end_time, 'HH24:MI') AS end_time,
                count(ta.id)::int AS assigned_count
         FROM volunteer_slots s
         JOIN volunteers v ON v.id = s.volunteer_id
         LEFT JOIN tv_assignments ta ON ta.slot_id = s.id
         WHERE s.form_id = $1 AND s.is_active = true
         GROUP BY s.id, v.name
         ORDER BY s.slot_date ASC, s.start_time ASC, v.name ASC`,
        [formId]
      ),
    ]);
    const avg = Number(form.avg_call_minutes ?? 10);
    const slots = slotsRes.rows.map((s) => {
      const dur = Math.max(30, toMinutes(String(s.end_time)) - toMinutes(String(s.start_time)));
      return { ...s, capacity: Math.max(1, Math.floor(dur / Math.max(5, avg))) };
    });
    const vols = volsRes.rows;
    return {
      ok: true as const,
      data: {
        form,
        summary: {
          activeVolunteers: vols.length,
          submitted: vols.filter((v) => v.has_submitted).length,
          pending: vols.filter((v) => !v.has_submitted).length,
          totalSlots: slots.length,
          totalHours: vols.reduce((sum, v) => sum + Number(v.total_hours ?? 0), 0),
        },
        volunteers: vols,
        slots,
      },
    };
  } finally {
    client.release();
  }
}

export async function submitPublicAvailabilityDb(
  token: string,
  input: SubmitAvailabilityInput,
  pool: DbPool | null = getWritePool()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const formRes = await client.query(
      `SELECT id::text, date_from::text, date_to::text, is_open
       FROM availability_forms WHERE slug_token = $1 FOR SHARE`,
      [token]
    );
    const form = formRes.rows[0];
    if (!form) {
      await client.query("ROLLBACK");
      return { ok: false as const, status: 404, error: "FORM_NOT_FOUND" };
    }
    if (!form.is_open) {
      await client.query("ROLLBACK");
      return { ok: false as const, status: 403, error: "FORM_CLOSED" };
    }

    const fieldsRes = await client.query(
      `SELECT field_key, label, field_type, options, is_required
       FROM availability_form_fields WHERE form_id = $1 AND is_active = true
       ORDER BY sort_order ASC, id ASC`,
      [form.id]
    );
    const answers = input.customAnswers ?? {};
    for (const f of fieldsRes.rows) {
      if (f.is_required) {
        const val = answers[String(f.field_key)];
        if (val === undefined || val === null || String(val).trim() === "") {
          await client.query("ROLLBACK");
          return { ok: false as const, status: 400, error: `Missing required field: ${f.label}` };
        }
      }
    }

    const dateFrom = String(form.date_from);
    const dateTo = String(form.date_to);
    for (const s of input.slots) {
      if (s.date < dateFrom || s.date > dateTo) {
        await client.query("ROLLBACK");
        return { ok: false as const, status: 422, error: "SLOT_OUT_OF_WINDOW" };
      }
      if (toMinutes(s.endTime) - toMinutes(s.startTime) < 30) {
        await client.query("ROLLBACK");
        return { ok: false as const, status: 400, error: "Each slot must be at least 30 minutes." };
      }
    }

    // Auto-create volunteer account with hashed "Welcome" ONLY if password_hash is currently NULL.
    const defaultHash = hashPassword(DEFAULT_VOLUNTEER_PASSWORD);
    const volRes = await client.query(
      `INSERT INTO volunteers (name, phone, email, password_hash, must_change_password, account_created_at)
       VALUES ($1, $2, lower(btrim($3)), $4, true, now())
       ON CONFLICT (phone_normalized) DO UPDATE SET
         name = EXCLUDED.name,
         email = coalesce(nullif(lower(btrim(EXCLUDED.email)), ''), volunteers.email),
         password_hash = coalesce(volunteers.password_hash, EXCLUDED.password_hash),
         account_created_at = coalesce(volunteers.account_created_at, now())
       RETURNING id::text, must_change_password`,
      [input.name.trim(), input.phone.trim(), input.email.trim(), defaultHash]
    );
    const volunteerId = String(volRes.rows[0].id);

    const subRes = await client.query(
      `INSERT INTO availability_submissions (
         form_id, volunteer_id, submitted_name, submitted_phone, submitted_email,
         custom_answers, schema_snapshot
       ) VALUES ($1, $2, $3, $4, lower(btrim($5)), $6::jsonb, $7::jsonb)
       ON CONFLICT (form_id, volunteer_id) DO UPDATE SET
         submitted_name = EXCLUDED.submitted_name,
         submitted_phone = EXCLUDED.submitted_phone,
         submitted_email = EXCLUDED.submitted_email,
         custom_answers = EXCLUDED.custom_answers,
         schema_snapshot = EXCLUDED.schema_snapshot,
         updated_at = now(),
         version = availability_submissions.version + 1
       RETURNING id::text, version::text, (xmax <> 0) AS updated`,
      [
        form.id,
        volunteerId,
        input.name.trim(),
        input.phone.trim(),
        input.email.trim(),
        JSON.stringify(answers),
        JSON.stringify(fieldsRes.rows),
      ]
    );
    const submissionId = String(subRes.rows[0].id);
    const updated = Boolean(subRes.rows[0].updated);

    // Block deactivating any slot that already has assigned students.
    const assignedSlotCheck = await client.query(
      `SELECT 1 FROM volunteer_slots s
       JOIN tv_assignments ta ON ta.slot_id = s.id
       WHERE s.submission_id = $1 AND s.is_active = true
       LIMIT 1`,
      [submissionId]
    );
    if (assignedSlotCheck.rows.length) {
      await client.query("ROLLBACK");
      return {
        ok: false as const,
        status: 409,
        error: "Assigned slots already exist; ask a TV Admin before replacing them.",
      };
    }

    await client.query(
      `UPDATE volunteer_slots SET is_active = false, updated_at = now()
       WHERE submission_id = $1 AND is_active = true`,
      [submissionId]
    );

    const createdSlots: Record<string, unknown>[] = [];
    for (const s of input.slots) {
      const slotRes = await client.query(
        `INSERT INTO volunteer_slots (form_id, submission_id, volunteer_id, slot_date, start_time, end_time)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id::text, slot_date::text AS date,
                   to_char(start_time, 'HH24:MI') AS start_time,
                   to_char(end_time, 'HH24:MI') AS end_time`,
        [form.id, submissionId, volunteerId, s.date, s.startTime, s.endTime]
      );
      if (slotRes.rows[0]) createdSlots.push(slotRes.rows[0]);
    }

    await client.query("COMMIT");
    return { ok: true as const, submissionId, volunteerId, updated, slots: createdSlots };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    const pgErr = err as { code?: string; constraint?: string };
    if (pgErr.code === "23P01") {
      return { ok: false as const, status: 409, error: "SLOT_OVERLAP" };
    }
    if (pgErr.code === "23505" && pgErr.constraint === "idx_volunteers_email_unique") {
      return { ok: false as const, status: 409, error: "EMAIL_PHONE_MISMATCH" };
    }
    throw err;
  } finally {
    client.release();
  }
}
