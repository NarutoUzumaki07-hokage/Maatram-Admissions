"use server";

import { readFileSync } from "node:fs";
import { Client } from "pg";
import { verifyAnyDashboardReadCode } from "@/lib/server/adminDb";
import type { Evidence } from "./review";

// Fetch only the selected application's evidence, using the dashboard's read-only access.
export async function getEvidence(id: string, accessCode: string): Promise<Evidence | null> {
  const connectionString = process.env.DATABASE_URL;
  if (
    !connectionString ||
    typeof id !== "string" ||
    !/^[1-9]\d{0,18}$/.test(id) ||
    typeof accessCode !== "string" ||
    !verifyAnyDashboardReadCode(accessCode)
  ) {
    return null;
  }

  const db = new Client({
    connectionString, ssl: { ca: readFileSync("supabase/prod-ca-2021.crt", "utf8") },
    options: "-c default_transaction_read_only=on", statement_timeout: 8000, connectionTimeoutMillis: 8000,
  });
  try {
    await db.connect();
    const result = await db.query<Evidence>(`
      SELECT a.version::text, a.date_of_birth::text AS dob, ac.school, ac.passing_year AS year,
        ARRAY(SELECT json_build_object('path', c.field_path, 'result', c.result,
          'form', c.form_value, 'value', c.extracted_value, 'confidence', c.confidence,
          'box', CASE WHEN j.id=(SELECT max(id) FROM jobs WHERE document_id=j.document_id)
            THEN c.bbox END, 'document', j.document_id::text, 'page', c.page,
          'open', c.resolved_at IS NULL AND c.severity <> 'none')
          FROM checks c LEFT JOIN jobs j ON j.id=c.job_id
          WHERE c.application_id=a.id ORDER BY j.document_id, c.page, c.id) AS checks,
        ARRAY(SELECT json_build_object('document', d.id::text, 'kind', d.kind, 'page', p.page,
          'boxes', ARRAY(SELECT el->'bbox' FROM jsonb_array_elements(p.redacted_detections) el),
          'fields', p.extracted_fields)
          FROM documents d JOIN ocr_pages p ON p.job_id=(
            SELECT max(id) FROM jobs WHERE document_id=d.id)
          WHERE d.application_id=a.id ORDER BY d.id, p.page) AS pages
      FROM applications a LEFT JOIN academics ac ON ac.application_id=a.id AND ac.grade=12
      WHERE a.id=$1 AND a.archived_at IS NULL`, [id]);
    return result.rows[0] ?? null;
  } catch {
    return null;
  } finally {
    await db.end();
  }
}
