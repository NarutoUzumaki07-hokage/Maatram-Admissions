import {
  checkAdminAuth,
  conflictOrNotFound,
  getAdminActor,
  getWritePool,
  parseVersionHeader,
  type DbPool,
} from "../../../../../../../../lib/server/adminDb.ts";

export async function handleDocumentRetry(
  request: Request,
  applicationId: string,
  documentId: string,
  pool: DbPool | null = getWritePool()
): Promise<Response> {
  const authError = checkAdminAuth(request);
  if (authError) return authError;
  if (!pool) return Response.json({ error: "Database configuration missing" }, { status: 503 });

  const versionOrErr = parseVersionHeader(request);
  if (versionOrErr instanceof Response) return versionOrErr;

  const actor = getAdminActor(request);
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

    const docRes = await client.query(
      `SELECT id::text AS id, availability, drive_file_id
       FROM documents WHERE id = $1 AND application_id = $2`,
      [documentId, applicationId]
    );
    if (!docRes.rows.length) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Document not found" }, { status: 404 });
    }
    if (!docRes.rows[0].drive_file_id) {
      await client.query("ROLLBACK");
      return Response.json({ error: "EVIDENCE_UNAVAILABLE" }, { status: 422 });
    }

    const activeJob = await client.query(
      `SELECT 1 FROM jobs WHERE document_id = $1 AND state IN ('queued','running') LIMIT 1`,
      [documentId]
    );
    if (activeJob.rows.length) {
      await client.query("ROLLBACK");
      return Response.json({ error: "JOB_ALREADY_ACTIVE" }, { status: 409 });
    }

    const step = docRes.rows[0].availability === "available" ? "ocr" : "fetch";
    const jobRes = await client.query(
      `INSERT INTO jobs (application_id, document_id, state, processing_step, ready_at)
       VALUES ($1, $2, 'queued', $3, now())
       RETURNING id::text AS job_id, document_id::text AS document_id, state, processing_step`,
      [applicationId, documentId, step]
    );
    const appUpdate = await client.query(
      `UPDATE applications SET ocr_state = 'processing', version = version + 1
       WHERE id = $1 RETURNING version::text AS version`,
      [applicationId]
    );
    await client.query(
      `INSERT INTO events (application_id, actor, action, reason, details)
       VALUES ($1, $3, 'document_retry_queued', 'Manual retry requested', $2::jsonb)`,
      [applicationId, JSON.stringify({ document_id: documentId, processing_step: step }), actor]
    );
    await client.query("COMMIT");

    return Response.json(
      { ...jobRes.rows[0], version: appUpdate.rows[0]?.version },
      { status: 202 }
    );
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    const message = err instanceof Error ? err.message : "Failed queueing document retry";
    return Response.json({ error: message }, { status: 500 });
  } finally {
    client.release();
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; docId: string }> }
) {
  const { id, docId } = await context.params;
  return handleDocumentRetry(request, id, docId);
}
