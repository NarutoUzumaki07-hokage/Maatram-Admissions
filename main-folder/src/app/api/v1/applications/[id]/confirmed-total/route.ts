import { z } from "zod";
import { checkAdminAuth, getAdminActor, getWritePool } from "../../../../../../lib/server/adminDb.ts";

const bodySchema = z.object({
  confirmed_total: z.number().int().min(0).max(600),
  reason: z.string().trim().min(1, "Reason is required."),
});

export interface DbClient {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }>;
  release: () => void;
}

export interface DbPool {
  connect: () => Promise<DbClient>;
}

export async function handleConfirmedTotal(
  request: Request,
  applicationId: string,
  pool: DbPool | null = getWritePool()
): Promise<Response> {
  const authError = checkAdminAuth(request);
  if (authError) return authError;
  if (!pool) {
    return Response.json({ error: "Database configuration missing" }, { status: 503 });
  }

  const versionHeader = request.headers.get("x-application-version")?.trim();
  if (!versionHeader || !/^\d+$/.test(versionHeader)) {
    return Response.json({ error: "X-Application-Version header is required" }, { status: 428 });
  }
  const version = Number(versionHeader);

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload" }, { status: 400 });
  }

  const actor = getAdminActor(request);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const docCheck = await client.query(
      `SELECT 1 FROM documents WHERE application_id = $1 AND kind = 'marks12' AND availability <> 'unreadable' LIMIT 1`,
      [applicationId]
    );
    if (!docCheck.rows.length) {
      await client.query("ROLLBACK");
      return Response.json({ error: "EVIDENCE_UNAVAILABLE" }, { status: 422 });
    }

    const updated = await client.query(
      `UPDATE applications
       SET confirmed_total = $1,
           total_source = 'admin_marksheet',
           version = version + 1
       WHERE id = $2 AND version = $3 AND archived_at IS NULL
       RETURNING id::text AS id, confirmed_total, total_source, eligibility, stage, version::text AS version`,
      [parsed.data.confirmed_total, applicationId, version]
    );
    if (!updated.rows.length) {
      const exists = await client.query(
        `SELECT 1 FROM applications WHERE id = $1 AND archived_at IS NULL LIMIT 1`,
        [applicationId]
      );
      await client.query("ROLLBACK");
      return exists.rows.length
        ? Response.json({ error: "VERSION_CONFLICT" }, { status: 409 })
        : Response.json({ error: "Application not found" }, { status: 404 });
    }

    await client.query(
      `UPDATE checks
       SET resolved_by = $1, resolved_at = now(), resolution = $2
       WHERE application_id = $3 AND resolved_at IS NULL AND (field_path = 'marks12.total' OR field_path = '12')`,
      [actor, parsed.data.reason, applicationId]
    );
    await client.query(
      `INSERT INTO events (application_id, actor, action, reason, details)
       VALUES ($1, $2, 'confirmed_total_updated', $3, $4::jsonb)`,
      [
        applicationId,
        actor,
        parsed.data.reason,
        JSON.stringify({ confirmed_total: parsed.data.confirmed_total, total_source: "admin_marksheet" }),
      ]
    );
    const queueRes = await client.query(`SELECT queue FROM verification_queue WHERE id = $1`, [applicationId]);
    await client.query("COMMIT");

    const row = updated.rows[0];
    return Response.json({
      id: row.id,
      confirmed_total: row.confirmed_total,
      total_source: row.total_source,
      eligibility: row.eligibility,
      queue: (queueRes.rows[0]?.queue as string | undefined) ?? (parsed.data.confirmed_total < 490 ? "globally_rejected" : "manual_verification"),
      stage: row.stage,
      version: row.version,
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    const message = err instanceof Error ? err.message : "Failed updating confirmed total";
    return Response.json({ error: message }, { status: 500 });
  } finally {
    client.release();
  }
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return handleConfirmedTotal(request, id);
}
