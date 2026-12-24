import { getWritePool, type DbPool } from "./adminDb.ts";

export interface SlotTimesInput {
  date: string;
  startTime: string;
  endTime: string;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function todayIst(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export async function getVolunteerDashboardDb(
  volunteerId: string,
  pool: DbPool | null = getWritePool(),
  today = todayIst()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const client = await pool.connect();
  try {
    const [volRes, slotsRes, callsRes] = await Promise.all([
      client.query(
        `SELECT id::text, name, email, phone, color, must_change_password
         FROM volunteers WHERE id = $1 AND active = true LIMIT 1`,
        [volunteerId]
      ),
      client.query(
        `SELECT s.id::text, s.slot_date::text AS date,
                to_char(s.start_time, 'HH24:MI') AS start_time,
                to_char(s.end_time, 'HH24:MI') AS end_time,
                s.form_id::text,
                count(ta.id)::int AS booked
         FROM volunteer_slots s
         LEFT JOIN tv_assignments ta ON ta.slot_id = s.id
         WHERE s.volunteer_id = $1 AND s.is_active = true AND s.slot_date >= $2
         GROUP BY s.id
         ORDER BY s.slot_date ASC, s.start_time ASC`,
        [volunteerId, today]
      ),
      client.query(
        `SELECT ta.application_id::text AS id, ta.status, ta.assigned_at, ta.completed_at,
                ta.slot_id::text,
                s.slot_date::text AS date,
                to_char(s.start_time, 'HH24:MI') AS start_time,
                to_char(s.end_time, 'HH24:MI') AS end_time,
                a.full_name, a.gender, a.mobile, a.district, a.preferred_stream AS stream,
                a.confirmed_total AS marks,
                tv.outcome, tv.decision
         FROM tv_assignments ta
         JOIN applications a ON a.id = ta.application_id AND a.archived_at IS NULL
         LEFT JOIN volunteer_slots s ON s.id = ta.slot_id
         LEFT JOIN tele_verifications tv ON tv.application_id = ta.application_id
         WHERE ta.volunteer_id = $1
         ORDER BY coalesce(s.slot_date, ta.assigned_at::date) ASC,
                  coalesce(s.start_time, '00:00'::time) ASC,
                  ta.application_id ASC`,
        [volunteerId]
      ),
    ]);
    const vol = volRes.rows[0];
    if (!vol) return { ok: false as const, status: 404, error: "Volunteer account unavailable." };
    return {
      ok: true as const,
      data: {
        role: "tv_volunteer" as const,
        volunteer: vol,
        today,
        slots: slotsRes.rows,
        calls: callsRes.rows,
      },
    };
  } finally {
    client.release();
  }
}

export async function addVolunteerSlotDb(
  volunteerId: string,
  times: SlotTimesInput,
  pool: DbPool | null = getWritePool(),
  today = todayIst()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  if (times.date < today) {
    return { ok: false as const, status: 400, error: "Choose today or a future date." };
  }
  if (toMinutes(times.endTime) - toMinutes(times.startTime) < 30) {
    return { ok: false as const, status: 400, error: "Allow at least 30 minutes." };
  }
  const client = await pool.connect();
  try {
    const res = await client.query(
      `INSERT INTO volunteer_slots (form_id, submission_id, volunteer_id, slot_date, start_time, end_time)
       VALUES (NULL, NULL, $1, $2, $3, $4)
       RETURNING id::text, slot_date::text AS date,
                 to_char(start_time, 'HH24:MI') AS start_time,
                 to_char(end_time, 'HH24:MI') AS end_time`,
      [volunteerId, times.date, times.startTime, times.endTime]
    );
    return { ok: true as const, slot: res.rows[0] };
  } catch (err) {
    if ((err as { code?: string }).code === "23P01") {
      return { ok: false as const, status: 409, error: "SLOT_OVERLAP" };
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function updateVolunteerSlotDb(
  volunteerId: string,
  slotId: string,
  times: SlotTimesInput,
  pool: DbPool | null = getWritePool(),
  today = todayIst()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  if (times.date < today) {
    return { ok: false as const, status: 400, error: "Choose today or a future date." };
  }
  const newDuration = toMinutes(times.endTime) - toMinutes(times.startTime);
  if (newDuration < 30) {
    return { ok: false as const, status: 400, error: "Allow at least 30 minutes." };
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const slotRes = await client.query(
      `SELECT s.id::text, s.slot_date::text AS date, s.form_id,
              count(ta.id)::int AS booked,
              coalesce(f.avg_call_minutes, 10)::int AS avg_call_minutes
       FROM volunteer_slots s
       LEFT JOIN tv_assignments ta ON ta.slot_id = s.id
       LEFT JOIN availability_forms f ON f.id = s.form_id
       WHERE s.id = $1 AND s.volunteer_id = $2 AND s.is_active = true
       GROUP BY s.id, f.avg_call_minutes`,
      [slotId, volunteerId]
    );
    const cur = slotRes.rows[0];
    if (!cur) {
      await client.query("ROLLBACK");
      return { ok: false as const, status: 404, error: "Slot not found." };
    }
    if (String(cur.date) < today) {
      await client.query("ROLLBACK");
      return { ok: false as const, status: 409, error: "Past slots cannot be edited." };
    }
    const booked = Number(cur.booked ?? 0);
    if (booked > 0 && String(cur.date) !== times.date) {
      await client.query("ROLLBACK");
      return { ok: false as const, status: 409, error: "Booked calls must stay on their assigned day." };
    }
    const avg = Math.max(5, Number(cur.avg_call_minutes ?? 10));
    const capacity = Math.max(1, Math.floor(newDuration / avg));
    if (booked > capacity) {
      await client.query("ROLLBACK");
      return { ok: false as const, status: 409, error: "CAPACITY_EXCEEDED" };
    }

    const updated = await client.query(
      `UPDATE volunteer_slots
       SET slot_date = $1, start_time = $2, end_time = $3, updated_at = now()
       WHERE id = $4 AND volunteer_id = $5 AND is_active = true
       RETURNING id::text, slot_date::text AS date,
                 to_char(start_time, 'HH24:MI') AS start_time,
                 to_char(end_time, 'HH24:MI') AS end_time`,
      [times.date, times.startTime, times.endTime, slotId, volunteerId]
    );
    await client.query("COMMIT");
    return { ok: true as const, slot: updated.rows[0] };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    if ((err as { code?: string }).code === "23P01") {
      return { ok: false as const, status: 409, error: "SLOT_OVERLAP" };
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteVolunteerSlotDb(
  volunteerId: string,
  slotId: string,
  pool: DbPool | null = getWritePool(),
  today = todayIst()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const slotRes = await client.query(
      `SELECT s.id::text, s.slot_date::text AS date, count(ta.id)::int AS booked
       FROM volunteer_slots s
       LEFT JOIN tv_assignments ta ON ta.slot_id = s.id
       WHERE s.id = $1 AND s.volunteer_id = $2 AND s.is_active = true
       GROUP BY s.id`,
      [slotId, volunteerId]
    );
    const cur = slotRes.rows[0];
    if (!cur) {
      await client.query("ROLLBACK");
      return { ok: false as const, status: 404, error: "Slot not found." };
    }
    if (String(cur.date) < today) {
      await client.query("ROLLBACK");
      return { ok: false as const, status: 409, error: "Past slots cannot be deleted." };
    }
    if (Number(cur.booked ?? 0) > 0) {
      await client.query("ROLLBACK");
      return { ok: false as const, status: 409, error: "SLOT_HAS_ASSIGNMENTS" };
    }
    await client.query(
      `UPDATE volunteer_slots SET is_active = false, updated_at = now()
       WHERE id = $1 AND volunteer_id = $2`,
      [slotId, volunteerId]
    );
    await client.query("COMMIT");
    return { ok: true as const, deleted: slotId };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
