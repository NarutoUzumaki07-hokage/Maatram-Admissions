import { z } from "zod";
import {
  checkAdminAuth,
  conflictOrNotFound,
  getAdminActor,
  getWritePool,
  parseVersionHeader,
  type DbPool,
} from "../../../../../../../../lib/server/adminDb.ts";

const resolutionSchema = z.object({
  choice: z.enum(["accept_form", "accept_document", "verified_manually"]),
  reason: z.string().trim().min(1, "Resolution reason is required."),
});

export async function handleCheckResolution(
  request: Request,
  applicationId: string,
  checkId: string,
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
  const parsed = resolutionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload" }, { status: 400 });
  }

  const actor = getAdminActor(request);
  const resolutionText = `${parsed.data.choice}: ${parsed.data.reason}`;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const locked = await client.query(
      `SELECT id FROM applications WHERE id = $1 AND version = $2 AND archived_at IS NULL FOR UPDATE`,
      [applicationId, versionOrErr]
    );
    if (!locked.rows.length) {
      const errRes = await conflictOrNotFound(client, applicationId);
      await client.query("ROLLBACK");
      return errRes;
    }

    const resolved = await client.query(
      `UPDATE checks
       SET resolved_by = $4, resolved_at = now(), resolution = $1
       WHERE id = $2 AND application_id = $3 AND resolved_at IS NULL
       RETURNING id::text AS check_id, resolved_by, resolved_at`,
      [resolutionText, checkId, applicationId, actor]
    );
    if (!resolved.rows.length) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Check not found or already resolved" }, { status: 404 });
    }

    const stateRes = await client.query(
      `UPDATE applications
       SET ocr_state = CASE
             WHEN EXISTS (SELECT 1 FROM jobs WHERE application_id = $1 AND state IN ('queued','running')) THEN 'processing'
             WHEN EXISTS (SELECT 1 FROM checks WHERE application_id = $1 AND severity <> 'none' AND resolved_at IS NULL)
               OR EXISTS (SELECT 1 FROM documents WHERE application_id = $1 AND availability <> 'available')
               OR confirmed_total IS NULL THEN 'flagged'
             ELSE 'successful'
           END,
           version = version + 1
       WHERE id = $1
       RETURNING ocr_state, version::text AS version`,
      [applicationId]
    );
    const appRow = stateRes.rows[0];
    const openCountRes = await client.query(
      `SELECT count(*)::int AS remaining FROM checks WHERE application_id = $1 AND severity <> 'none' AND resolved_at IS NULL`,
      [applicationId]
    );
    await client.query(
      `INSERT INTO events (application_id, actor, action, reason, details)
       VALUES ($1, $4, 'check_resolved', $2, $3::jsonb)`,
      [applicationId, parsed.data.reason, JSON.stringify({ check_id: checkId, choice: parsed.data.choice }), actor]
    );
    await client.query(`INSERT INTO sheet_exports (application_id, version) VALUES ($1, $2)`, [
      applicationId,
      Number(appRow.version),
    ]);
    const qRes = await client.query(`SELECT queue FROM verification_queue WHERE id = $1`, [applicationId]);
    await client.query("COMMIT");

    return Response.json({
      check_id: resolved.rows[0].check_id,
      resolved_by: resolved.rows[0].resolved_by,
      resolved_at: resolved.rows[0].resolved_at,
      resolution: resolutionText,
      remaining_open_checks: (openCountRes.rows[0]?.remaining as number | undefined) ?? 0,
      ocr_state: appRow.ocr_state,
      queue: (qRes.rows[0]?.queue as string | undefined) ?? "manual_verification",
      version: appRow.version,
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    const message = err instanceof Error ? err.message : "Failed resolving check";
    return Response.json({ error: message }, { status: 500 });
  } finally {
    client.release();
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string; checkId: string }> }
) {
  const { id, checkId } = await context.params;
  return handleCheckResolution(request, id, checkId);
}
