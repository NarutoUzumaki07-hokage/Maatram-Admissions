import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { checkDashboardReadAuth, probeVisionWorker } from "@/lib/server/adminDb";
import { fetchMockResource } from "@/lib/server/mockFeed";

let pool: Pool | undefined;

export async function GET(request: Request) {
  const auth = checkDashboardReadAuth(request);
  if (auth instanceof Response) return auth;

  const mock = await fetchMockResource<{ applications: unknown[]; health: Record<string, unknown> }>("dashboard");
  if (mock) {
    return Response.json(
      { role: auth.role, applications: mock.applications, health: mock.health },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    return Response.json({ error: "Dashboard configuration missing" }, { status: 503 });
  }

  try {
    if (!pool) {
      pool = new Pool({
        connectionString,
        ssl: { ca: readFileSync("supabase/prod-ca-2021.crt", "utf8") },
        options: "-c default_transaction_read_only=on",
        connectionTimeoutMillis: 25000,
        statement_timeout: 25000,
        keepAlive: true,
        max: 3,
      });
      pool.on("error", () => {
        console.error("Dashboard database connection lost");
        pool = undefined;
      });
    }

    // Keep the queue view authoritative. OCR success alone is not approval.
    const { rows } = await pool.query(`
      SELECT a.id::text AS id, a.source_key, a.submitted_at, a.received_at, a.full_name, a.preferred_stream,
        a.date_of_birth::text AS date_of_birth, a.gender, a.aadhaar_last4,
        a.mobile, a.email, a.community, a.nationality, a.blood_group,
        a.father_name, a.father_occupation, a.father_mobile, a.mother_name, a.mother_occupation, a.mother_mobile,
        a.guardian_details, a.annual_family_income::float8 AS annual_family_income,
        a.sibling_count, a.sibling_details,
        a.street, a.village_town,
        coalesce(nullif(trim(a.district), ''), 'Unspecified') AS district,
        a.state, a.pincode, a.same_address, a.permanent_address,
        q.queue, q.ocr_state, a.review_state, q.on_hold, a.confirmed_total, a.total_source, a.eligibility, a.stage,
        a.version::text AS version, a.approved_at, a.approved_by,
        (SELECT details->>'engine' FROM events WHERE application_id = a.id AND action IN ('assessed','ocr_failed') ORDER BY occurred_at DESC LIMIT 1) AS ocr_engine,
        ac.reported_total, ac.maximum_marks,
        coalesce(ac.percentage, 100.0 * ac.reported_total / nullif(ac.maximum_marks, 0))::float8 AS percent,
        (SELECT min(occurred_at) FROM events WHERE application_id = a.id AND action = 'imported') AS imported_at,
        ARRAY(SELECT DISTINCT replace(field_path || ' · ' || result, '_', ' ')
              FROM checks WHERE application_id = a.id AND resolved_at IS NULL AND severity <> 'none'
              ORDER BY 1) AS issues,
        ARRAY(SELECT json_build_object(
                'grade', ax.grade, 'school', ax.school, 'board', ax.board,
                'passing_year', ax.passing_year, 'register_number', ax.register_number,
                'subject_group', ax.subject_group, 'reported_total', ax.reported_total,
                'maximum_marks', ax.maximum_marks, 'percentage', ax.percentage::float8
              )
              FROM academics ax WHERE ax.application_id = a.id ORDER BY ax.grade) AS academics,
        ARRAY(SELECT json_build_object(
                'grade', sm.grade, 'subject_slot', sm.subject_slot, 'reported_mark', sm.reported_mark
              )
              FROM subject_marks sm WHERE sm.application_id = a.id ORDER BY sm.grade, sm.subject_slot) AS subjects,
        ARRAY(SELECT json_build_object(
                'id', c.id::text, 'job_id', c.job_id::text, 'page', c.page,
                'field_path', c.field_path, 'result', c.result,
                'form_value', c.form_value, 'extracted_value', c.extracted_value,
                'confidence', c.confidence::float8, 'bbox', c.bbox, 'severity', c.severity,
                'resolved_by', c.resolved_by, 'resolved_at', c.resolved_at,
                'resolution', c.resolution, 'checked_at', c.checked_at
              )
              FROM checks c WHERE c.application_id = a.id ORDER BY c.id) AS checks,
        ARRAY(SELECT json_build_object(
                'id', d.id::text, 'kind', d.kind, 'slot', d.slot, 'availability', d.availability,
                'drive_file_id', d.drive_file_id, 'drive_revision', d.drive_revision, 'state', j.state,
                'confidence', (SELECT min(confidence)::float8 FROM ocr_pages WHERE job_id = j.id),
                'ocr_pages', COALESCE((
                  SELECT json_agg(json_build_object(
                    'page', p.page,
                    'layout', p.layout,
                    'confidence', p.confidence::float8,
                    'extracted_fields', p.extracted_fields
                  ) ORDER BY p.page)
                  FROM ocr_pages p WHERE p.job_id = j.id
                ), '[]'::json)
              )
              FROM documents d LEFT JOIN LATERAL (
                SELECT id, state FROM jobs WHERE document_id = d.id ORDER BY id DESC LIMIT 1
              ) j ON true
              WHERE d.application_id = a.id ORDER BY d.kind, d.slot) AS documents
      FROM verification_queue q JOIN applications a ON a.id = q.id
      LEFT JOIN academics ac ON ac.application_id = a.id AND ac.grade = 12
      ORDER BY a.received_at DESC, a.id DESC
    `);
    const [health, vision_worker] = await Promise.all([
      pool.query(`
        SELECT now() AS checked_at, count(*)::int AS workers,
          count(*) FILTER (WHERE error_code IS NULL AND heartbeat > now() - interval '2 minutes')::int AS healthy,
          max(heartbeat) AS last_heartbeat,
          (SELECT count(*)::int FROM jobs WHERE state = 'running') AS running,
          (SELECT count(*)::int FROM jobs WHERE state = 'queued') AS queued,
          (SELECT count(*)::int FROM jobs WHERE state = 'failed') AS failed
        FROM worker_health
      `),
      probeVisionWorker(),
    ]);
    return Response.json({ role: auth.role, applications: rows, health: { ...health.rows[0], vision_worker } }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    console.error("Dashboard read failed", err.code ?? err.message);
    if (!err.code || ["ENOTFOUND", "ECONNABORTED", "ECONNRESET", "ETIMEDOUT"].includes(err.code)) {
      const brokenPool = pool;
      pool = undefined;
      void brokenPool?.end().catch(() => {});
    }
    return Response.json({ error: "Dashboard data unavailable" }, { status: 503 });
  }
}
