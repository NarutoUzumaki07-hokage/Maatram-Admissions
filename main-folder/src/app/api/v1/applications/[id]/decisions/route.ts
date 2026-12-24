import { z } from "zod";
import {
  checkAdminAuth,
  conflictOrNotFound,
  getAdminActor,
  getWritePool,
  parseVersionHeader,
  type DbPool,
} from "../../../../../../lib/server/adminDb.ts";

const decisionSchema = z.object({
  decision: z.enum(["approve", "reject", "hold", "unhold"]),
  reason: z.string().trim().optional(),
});

export async function handleDecision(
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
  const parsed = decisionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload" }, { status: 400 });
  }
  const { decision, reason } = parsed.data;
  if (decision === "reject" && !reason) {
    return Response.json({ error: "Rejection reason is required." }, { status: 400 });
  }

  const actor = getAdminActor(request);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const locked = await client.query(
      `SELECT id::text AS id, version::text AS version, review_state, on_hold, ocr_state,
              confirmed_total, eligibility
       FROM applications
       WHERE id = $1 AND version = $2 AND archived_at IS NULL
       FOR UPDATE`,
      [applicationId, versionOrErr]
    );
    if (!locked.rows.length) {
      const errRes = await conflictOrNotFound(client, applicationId);
      await client.query("ROLLBACK");
      return errRes;
    }

    const app = locked.rows[0];
    let updated: Record<string, unknown>;
    let action = "";

    if (decision === "hold" || decision === "unhold") {
      const res = await client.query(
        `UPDATE applications SET on_hold = $1, version = version + 1
         WHERE id = $2
         RETURNING id::text AS id, review_state, on_hold, stage, approved_by, approved_at, version::text AS version`,
        [decision === "hold", applicationId]
      );
      updated = res.rows[0];
      action = decision === "hold" ? "held" : "unheld";
    } else if (decision === "approve") {
      const blockers = await client.query(
        `SELECT
           EXISTS(SELECT 1 FROM jobs WHERE application_id = $1 AND state IN ('queued','running')) AS active_jobs,
           EXISTS(SELECT 1 FROM checks WHERE application_id = $1 AND severity <> 'none' AND resolved_at IS NULL) AS open_checks,
           EXISTS(SELECT 1 FROM documents WHERE application_id = $1 AND availability <> 'available') AS missing_docs`,
        [applicationId]
      );
      const b = blockers.rows[0] ?? {};
      const total = typeof app.confirmed_total === "number" ? app.confirmed_total : Number(app.confirmed_total ?? NaN);
      if (
        app.review_state !== "pending" ||
        app.on_hold ||
        app.ocr_state === "processing" ||
        !Number.isFinite(total) ||
        total < 490 ||
        b.active_jobs ||
        b.open_checks ||
        b.missing_docs
      ) {
        await client.query("ROLLBACK");
        return Response.json(
          { error: "APPROVAL_BLOCKED", details: { eligibility: app.eligibility, on_hold: app.on_hold, ...b } },
          { status: 409 }
        );
      }
      const res = await client.query(
        `UPDATE applications
         SET review_state = 'cleared', approved_by = $2, approved_at = now(), version = version + 1
         WHERE id = $1
         RETURNING id::text AS id, review_state, on_hold, stage, approved_by, approved_at, version::text AS version`,
        [applicationId, actor]
      );
      updated = res.rows[0];
      action = "approved";
      await client.query(`INSERT INTO sheet_exports (application_id, version) VALUES ($1, $2)`, [
        applicationId,
        Number(updated.version),
      ]);
    } else {
      const res = await client.query(
        `UPDATE applications
         SET review_state = 'rejected', approved_by = NULL, approved_at = NULL, version = version + 1
         WHERE id = $1
         RETURNING id::text AS id, review_state, on_hold, stage, approved_by, approved_at, version::text AS version`,
        [applicationId]
      );
      updated = res.rows[0];
      action = "admin_rejected";
      await client.query(`INSERT INTO sheet_exports (application_id, version) VALUES ($1, $2)`, [
        applicationId,
        Number(updated.version),
      ]);
    }

    await client.query(
      `INSERT INTO events (application_id, actor, action, reason, details)
       VALUES ($1, $5, $2, $3, $4::jsonb)`,
      [applicationId, action, reason ?? null, JSON.stringify({ decision }), actor]
    );
    const qRes = await client.query(`SELECT queue FROM verification_queue WHERE id = $1`, [applicationId]);
    await client.query("COMMIT");

    return Response.json({
      ...updated,
      queue: (qRes.rows[0]?.queue as string | undefined) ?? (decision === "approve" ? "all_clear" : decision === "reject" ? "admin_rejected" : "manual_verification"),
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    const message = err instanceof Error ? err.message : "Failed saving decision";
    return Response.json({ error: message }, { status: 500 });
  } finally {
    client.release();
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return handleDecision(request, id);
}
