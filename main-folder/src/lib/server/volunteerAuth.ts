import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { getWritePool, type DbPool } from "./adminDb.ts";

export const DEFAULT_VOLUNTEER_PASSWORD = "Welcome";
export const VOLUNTEER_COOKIE_NAME = "maatram_volunteer_session";
const SESSION_TTL_HOURS = 12;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash) return false;
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = scryptSync(password, salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export interface VolunteerSession {
  volunteerId: string;
  email: string;
  name: string;
  mustChangePassword: boolean;
}

export async function loginVolunteer(
  email: string,
  password: string,
  pool: DbPool | null = getWritePool()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  const normEmail = email.trim().toLowerCase();
  const client = await pool.connect();
  try {
    const res = await client.query(
      `SELECT id::text AS id, name, email, password_hash, must_change_password, active
       FROM volunteers
       WHERE lower(btrim(email)) = $1
       LIMIT 1`,
      [normEmail]
    );
    const vol = res.rows[0];
    if (!vol || !vol.active || !verifyPassword(password, vol.password_hash as string | null)) {
      return { ok: false as const, status: 401, error: "Invalid email or password." };
    }
    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000).toISOString();

    await client.query("BEGIN");
    await client.query(
      `INSERT INTO volunteer_sessions (token_hash, volunteer_id, expires_at) VALUES ($1, $2, $3)`,
      [tokenHash, vol.id, expiresAt]
    );
    await client.query(`UPDATE volunteers SET last_login_at = now() WHERE id = $1`, [vol.id]);
    await client.query("COMMIT");

    return {
      ok: true as const,
      token: rawToken,
      expiresAt,
      volunteer: {
        volunteerId: String(vol.id),
        email: String(vol.email),
        name: String(vol.name),
        mustChangePassword: Boolean(vol.must_change_password),
      },
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function getVolunteerSession(
  request: Request,
  pool: DbPool | null = getWritePool()
): Promise<VolunteerSession | null> {
  if (!pool) return null;
  const rawToken = readCookie(request, VOLUNTEER_COOKIE_NAME);
  if (!rawToken) return null;
  const client = await pool.connect();
  try {
    const res = await client.query(
      `SELECT v.id::text AS id, v.email, v.name, v.must_change_password
       FROM volunteer_sessions s
       JOIN volunteers v ON v.id = s.volunteer_id
       WHERE s.token_hash = $1 AND s.expires_at > now() AND v.active = true
       LIMIT 1`,
      [hashSessionToken(rawToken)]
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      volunteerId: String(row.id),
      email: String(row.email ?? ""),
      name: String(row.name),
      mustChangePassword: Boolean(row.must_change_password),
    };
  } finally {
    client.release();
  }
}

export async function changeVolunteerPassword(
  volunteerId: string,
  newPassword: string,
  pool: DbPool | null = getWritePool()
) {
  if (!pool) return { ok: false as const, status: 503, error: "Database configuration missing" };
  if (newPassword.length < 8 || newPassword === DEFAULT_VOLUNTEER_PASSWORD) {
    return {
      ok: false as const,
      status: 400,
      error: "Choose a new password with at least 8 characters.",
    };
  }
  const client = await pool.connect();
  try {
    const res = await client.query(
      `UPDATE volunteers
       SET password_hash = $1, must_change_password = false
       WHERE id = $2 AND active = true
       RETURNING id::text AS id`,
      [hashPassword(newPassword), volunteerId]
    );
    if (!res.rows.length) {
      return { ok: false as const, status: 404, error: "Volunteer not found." };
    }
    return { ok: true as const };
  } finally {
    client.release();
  }
}

export async function logoutVolunteer(
  request: Request,
  pool: DbPool | null = getWritePool()
): Promise<void> {
  if (!pool) return;
  const rawToken = readCookie(request, VOLUNTEER_COOKIE_NAME);
  if (!rawToken) return;
  const client = await pool.connect();
  try {
    await client.query(`DELETE FROM volunteer_sessions WHERE token_hash = $1`, [
      hashSessionToken(rawToken),
    ]);
  } finally {
    client.release();
  }
}
