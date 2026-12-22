import {
  checkAdminAuth,
  getWritePool,
  probeVisionWorker,
  type DbPool,
} from "../../../../lib/server/adminDb.ts";

export async function handleOperations(
  request: Request,
  pool: DbPool | null = getWritePool(),
  visionProbe: () => ReturnType<typeof probeVisionWorker> = () => probeVisionWorker()
): Promise<Response> {
  const authError = checkAdminAuth(request);
  if (authError) return authError;
  if (!pool) return Response.json({ error: "Database configuration missing" }, { status: 503 });

  const client = await pool.connect();
  try {
    const [healthRes, visionWorker] = await Promise.all([
      client.query(`
        SELECT now() AS checked_at, count(*)::int AS workers,
          count(*) FILTER (WHERE error_code IS NULL AND heartbeat > now() - interval '2 minutes')::int AS healthy,
          max(heartbeat) AS last_heartbeat,
          (SELECT count(*)::int FROM jobs WHERE state = 'running') AS running,
          (SELECT count(*)::int FROM jobs WHERE state = 'queued') AS queued,
          (SELECT count(*)::int FROM jobs WHERE state = 'failed') AS failed,
          (SELECT count(*)::int FROM sheet_exports WHERE exported_at IS NULL) AS pending_exports,
          (SELECT count(*)::int FROM work_files WHERE cleanup_ready AND deleted_at IS NULL AND (released_at IS NULL OR released_at < now() - interval '15 minutes')) AS overdue_cleanups
        FROM worker_health
      `),
      visionProbe(),
    ]);
    return Response.json(
      { ...(healthRes.rows[0] ?? {}), vision_worker: visionWorker },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed loading operations health";
    return Response.json({ error: message }, { status: 500 });
  } finally {
    client.release();
  }
}

export async function GET(request: Request) {
  return handleOperations(request);
}
