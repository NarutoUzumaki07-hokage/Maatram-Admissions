import { readFileSync } from "node:fs";
import { timingSafeEqual } from "node:crypto";
import { Pool } from "pg";
import { isDashboardRole, type DashboardRole } from "../auth/roles.ts";

export interface DbClient {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }>;
  release: () => void;
}

export interface DbPool {
  connect: () => Promise<DbClient>;
}

let writePool: Pool | undefined;

const ROLE_ENV_KEY: Record<DashboardRole, string> = {
  super_admin: "DASHBOARD_ACCESS_CODE",
  pv_admin: "PV_ADMIN_ACCESS_CODE",
  tv_admin: "TV_ADMIN_ACCESS_CODE",
};

const ROLE_EMAIL_ENV_KEY: Record<DashboardRole, string> = {
  super_admin: "DASHBOARD_ADMIN_EMAIL",
  pv_admin: "PV_ADMIN_EMAIL",
  tv_admin: "TV_ADMIN_EMAIL",
};

function safeEqualSecret(supplied: string, expected: string): boolean {
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function verifyRoleAccessCode(role: DashboardRole, code: string): boolean {
  const expected = process.env[ROLE_ENV_KEY[role]];
  return Boolean(expected && code && safeEqualSecret(code, expected));
}

export function verifyAnyDashboardReadCode(code: string): DashboardRole | null {
  if (!code) return null;
  for (const role of ["super_admin", "pv_admin", "tv_admin"] as const) {
    if (verifyRoleAccessCode(role, code)) return role;
  }
  return null;
}

export function checkDashboardReadAuth(
  request: Request,
  options: { requireExplicitRoleMatch?: boolean } = {}
): { role: DashboardRole } | Response {
  const rawEmail = request.headers.get("x-admin-email")?.trim().toLowerCase();
  if (rawEmail !== undefined) {
    if (!rawEmail || !rawEmail.includes("@")) {
      return Response.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    const auth = request.headers.get("authorization") ?? "";
    const password = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!process.env.DASHBOARD_ACCESS_CODE && !process.env.PV_ADMIN_ACCESS_CODE && !process.env.TV_ADMIN_ACCESS_CODE) {
      return Response.json({ error: "Dashboard configuration missing" }, { status: 503 });
    }
    for (const role of ["super_admin", "pv_admin", "tv_admin"] as const) {
      const configuredEmail = process.env[ROLE_EMAIL_ENV_KEY[role]]?.trim().toLowerCase();
      const configuredPassword = process.env[ROLE_ENV_KEY[role]];
      if (configuredEmail && configuredPassword && rawEmail === configuredEmail && safeEqualSecret(password, configuredPassword)) {
        return { role };
      }
    }
    // shortcut: when DASHBOARD_ADMIN_EMAIL is not configured, fall back to DASHBOARD_ACCESS_CODE for Super Admin; set DASHBOARD_ADMIN_EMAIL to enforce strict email match
    if (!process.env.DASHBOARD_ADMIN_EMAIL && process.env.DASHBOARD_ACCESS_CODE && safeEqualSecret(password, process.env.DASHBOARD_ACCESS_CODE)) {
      return { role: "super_admin" };
    }
    return Response.json({ error: "Invalid email or password." }, { status: 401 });
  }

  const rawHeader = request.headers.get("x-admin-role");
  if (!rawHeader && options.requireExplicitRoleMatch === false) {
    const auth = request.headers.get("authorization") ?? "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!process.env.DASHBOARD_ACCESS_CODE && !process.env.PV_ADMIN_ACCESS_CODE && !process.env.TV_ADMIN_ACCESS_CODE) {
      return Response.json({ error: "Dashboard configuration missing" }, { status: 503 });
    }
    const matched = verifyAnyDashboardReadCode(token);
    if (!matched) {
      return Response.json({ error: "Invalid access code" }, { status: 401 });
    }
    return { role: matched };
  }

  const rawRole = (rawHeader ?? "super_admin").trim();
  if (!isDashboardRole(rawRole)) {
    return Response.json({ error: "Invalid admin role" }, { status: 400 });
  }
  const expected = process.env[ROLE_ENV_KEY[rawRole]];
  if (!expected) {
    if (rawRole === "super_admin") {
      return Response.json({ error: "Dashboard configuration missing" }, { status: 503 });
    }
    const label = rawRole === "pv_admin" ? "PV Admin" : "TV Admin";
    return Response.json(
      { error: `${label} access is not provisioned yet. Configure ${ROLE_ENV_KEY[rawRole]} or sign in as Super Admin.` },
      { status: 403 }
    );
  }
  const auth = request.headers.get("authorization") ?? "";
  if (!safeEqualSecret(auth, "Bearer " + expected)) {
    return Response.json({ error: "Incorrect access code for selected role." }, { status: 401 });
  }
  return { role: rawRole };
}

export function getAdminActor(request: Request): string {
  const email = request.headers.get("x-admin-email")?.trim().toLowerCase();
  return email && email.includes("@") ? email : "super_admin";
}

export function checkAdminAuth(request: Request): Response | null {
  const code = process.env.DASHBOARD_ACCESS_CODE;
  if (!code) {
    return Response.json({ error: "Dashboard configuration missing" }, { status: 503 });
  }
  if (!safeEqualSecret(request.headers.get("authorization") ?? "", "Bearer " + code)) {
    return Response.json({ error: "Invalid access code" }, { status: 401 });
  }
  return null;
}

export function parseVersionHeader(request: Request): number | Response {
  const versionHeader = request.headers.get("x-application-version")?.trim();
  if (!versionHeader || !/^\d+$/.test(versionHeader)) {
    return Response.json({ error: "X-Application-Version header is required" }, { status: 428 });
  }
  return Number(versionHeader);
}

export async function conflictOrNotFound(client: DbClient, applicationId: string): Promise<Response> {
  const exists = await client.query(
    `SELECT 1 FROM applications WHERE id = $1 AND archived_at IS NULL LIMIT 1`,
    [applicationId]
  );
  return exists.rows.length
    ? Response.json({ error: "VERSION_CONFLICT" }, { status: 409 })
    : Response.json({ error: "Application not found" }, { status: 404 });
}

export function getWritePool(): Pool | null {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) return null;
  if (!writePool) {
    writePool = new Pool({
      connectionString,
      ssl: { ca: readFileSync("supabase/prod-ca-2021.crt", "utf8") },
      connectionTimeoutMillis: 25000,
      statement_timeout: 25000,
      keepAlive: true,
      max: 3,
    });
    writePool.on("error", () => {
      writePool = undefined;
    });
  }
  return writePool;
}

export interface VisionWorkerHealth {
  configured: boolean;
  status: "ok" | "unreachable" | "unconfigured";
  model: string | null;
}

export async function probeVisionWorker(
  workerUrl = process.env.CLOUDFLARE_OCR_WORKER_URL,
  fetcher: typeof fetch = fetch
): Promise<VisionWorkerHealth> {
  const base = workerUrl?.trim().replace(/\/+$/, "");
  if (!base) {
    return { configured: false, status: "unconfigured", model: null };
  }
  try {
    const res = await fetcher(`${base}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return { configured: true, status: "unreachable", model: null };
    const body = (await res.json()) as { status?: string; model?: string };
    return {
      configured: true,
      status: body.status === "ok" ? "ok" : "unreachable",
      model: body.model ?? null,
    };
  } catch {
    return { configured: true, status: "unreachable", model: null };
  }
}
