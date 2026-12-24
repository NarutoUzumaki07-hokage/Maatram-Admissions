import { z } from "zod";
import {
  checkAdminAuth,
  conflictOrNotFound,
  getAdminActor,
  getWritePool,
  parseVersionHeader,
  type DbPool,
} from "../../../../../../lib/server/adminDb.ts";

const reopenSchema = z.object({
  reason: z.string().trim().min(1, "Reopen reason is required."),
  reset_confirmed_total: z.boolean().optional(),
});

export async function handleReopen(
  request: Request,
  applicationId: string,
  pool: DbPool | null = getWritePool()
): Promise<Response> {
  const authError = checkAdminAuth(request);
  if (authError) return authError;
  if (!pool) return Response.json({ error: "Database configuration missing" }, { status: 503 });

  const versionOrErr = parseVersionHeader(request);
  if (versionOrErr instanceof Response) return versionOrErr;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = reopenSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload" }, { status: 400 });
  }

  const actor = getAdminActor(request);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query(
      `UPDATE applications
       SET review_state = 'pending',
           approved_by = NULL,
           approved_at = NULL,
           confirmed_total = CASE WHEN $1::boolean THEN NULL ELSE confirmed_total END,
           total_source = CASE WHEN $1::boolean THEN NULL ELSE total_source END,
           version = version + 1
       WHERE id = $2 AND version = $3 AND archived_at IS NULL
       RETURNING id::text AS id, review_state, confirmed_total, total_source, eligibility, stage, version::text AS version`,
      [Boolean(parsed.data.reset_confirmed_total), applicationId, versionOrErr]
    );
    if (!updated.rows.length) {
      const errRes = await conflictOrNotFound(client, applicationId);
      await client.query("ROLLBACK");
      return errRes;
    }

    await client.query(
      `INSERT INTO events (application_id, actor, action, reason, details)
       VALUES ($1, $4, 'reopened', $2, $3::jsonb)`,
      [applicationId, parsed.data.reason, JSON.stringify({ reset_confirmed_total: Boolean(parsed.data.reset_confirmed_total) }), actor]
    );
    const qRes = await client.query(`SELECT queue FROM verification_queue WHERE id = $1`, [applicationId]);
    await client.query("COMMIT");

    return Response.json({
      ...updated.rows[0],
      queue: (qRes.rows[0]?.queue as string | undefined) ?? "manual_verification",
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    const message = err instanceof Error ? err.message : "Failed reopening application";
    return Response.json({ error: message }, { status: 500 });
  } finally {
    client.release();
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return handleReopen(request, id);
}
