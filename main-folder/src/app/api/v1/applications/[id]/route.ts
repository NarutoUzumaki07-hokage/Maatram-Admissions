import { z } from "zod";
import {
  checkAdminAuth,
  conflictOrNotFound,
  getAdminActor,
  getWritePool,
  parseVersionHeader,
  type DbPool,
} from "../../../../../lib/server/adminDb.ts";

const EDITABLE_COLUMNS = {
  full_name: "full_name",
  date_of_birth: "date_of_birth",
  aadhaar_last4: "aadhaar_last4",
  mobile: "mobile",
  email: "email",
  community: "community",
  district: "district",
  preferred_stream: "preferred_stream",
  annual_family_income: "annual_family_income",
} as const;

const patchSchema = z.object({
  fields: z.object({
    full_name: z.string().trim().min(1).optional(),
    date_of_birth: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    aadhaar_last4: z.string().trim().regex(/^\d{4}$/).optional(),
    mobile: z.string().trim().min(8).max(15).optional(),
    email: z.string().trim().email().optional(),
    community: z.string().trim().min(1).optional(),
    district: z.string().trim().min(1).optional(),
    preferred_stream: z.string().trim().min(1).optional(),
    annual_family_income: z.number().nonnegative().optional(),
  }),
  reason: z.string().trim().min(1, "Edit reason is required."),
  resolve_field_path: z.string().trim().optional(),
});

export async function handlePatchApplication(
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
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload" }, { status: 400 });
  }

  const entries = Object.entries(parsed.data.fields).filter(([, v]) => v !== undefined);
  if (!entries.length) {
    return Response.json({ error: "At least one editable field is required." }, { status: 400 });
  }

  const actor = getAdminActor(request);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const sets = entries.map(([key], idx) => `${EDITABLE_COLUMNS[key as keyof typeof EDITABLE_COLUMNS]} = $${idx + 1}`);
    const values = entries.map(([, v]) => v);
    const idParam = values.length + 1;
    const verParam = values.length + 2;

    const updated = await client.query(
      `UPDATE applications
       SET ${sets.join(", ")}, version = version + 1
       WHERE id = $${idParam} AND version = $${verParam} AND archived_at IS NULL
       RETURNING id::text AS id, full_name, date_of_birth::text AS date_of_birth, aadhaar_last4,
                 community, district, preferred_stream, annual_family_income::float8 AS annual_family_income,
                 version::text AS version`,
      [...values, applicationId, versionOrErr]
    );
    if (!updated.rows.length) {
      const errRes = await conflictOrNotFound(client, applicationId);
      await client.query("ROLLBACK");
      return errRes;
    }

    if (parsed.data.resolve_field_path) {
      await client.query(
        `UPDATE checks
         SET resolved_by = $1, resolved_at = now(), resolution = $2
         WHERE application_id = $3 AND resolved_at IS NULL AND field_path = $4`,
        [actor, parsed.data.reason, applicationId, parsed.data.resolve_field_path]
      );
    }

    await client.query(
      `INSERT INTO events (application_id, actor, action, reason, details)
       VALUES ($1, $2, 'admin_edited', $3, $4::jsonb)`,
      [applicationId, actor, parsed.data.reason, JSON.stringify({ updated_fields: entries.map(([k]) => k) })]
    );
    await client.query("COMMIT");
    return Response.json(updated.rows[0]);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    const message = err instanceof Error ? err.message : "Failed updating application";
    return Response.json({ error: message }, { status: 500 });
  } finally {
    client.release();
  }
}

const archiveSchema = z.object({
  reason: z.string().trim().min(1, "Archive reason is required."),
});

export async function handleArchiveApplication(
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
  const parsed = archiveSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload" }, { status: 400 });
  }

  const actor = getAdminActor(request);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query(
      `UPDATE applications
       SET archived_at = now(), version = version + 1
       WHERE id = $1 AND version = $2 AND archived_at IS NULL
       RETURNING id::text AS id, archived_at, version::text AS version`,
      [applicationId, versionOrErr]
    );
    if (!updated.rows.length) {
      const errRes = await conflictOrNotFound(client, applicationId);
      await client.query("ROLLBACK");
      return errRes;
    }

    await client.query(
      `INSERT INTO events (application_id, actor, action, reason, details)
       VALUES ($1, $2, 'archived', $3, '{}'::jsonb)`,
      [applicationId, actor, parsed.data.reason]
    );
    await client.query("COMMIT");
    return Response.json(updated.rows[0]);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    const message = err instanceof Error ? err.message : "Failed archiving application";
    return Response.json({ error: message }, { status: 500 });
  } finally {
    client.release();
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return handlePatchApplication(request, id);
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return handleArchiveApplication(request, id);
}
