import { readFileSync } from "node:fs";
import path from "node:path";
import { checkDashboardReadAuth } from "@/lib/server/adminDb";

const MOCK_SERVER_URL = () =>
  (process.env.MOCK_JSON_SERVER_URL?.trim() || "http://127.0.0.1:4001").replace(/\/+$/, "");

function readDiskFallback() {
  const raw = readFileSync(path.join(process.cwd(), "mock", "db.json"), "utf8");
  const db = JSON.parse(raw) as {
    pvDistricts?: string[];
    pvVolunteers?: unknown[];
    pvAssignments?: unknown[];
    pvAvailabilitySlots?: unknown[];
    teleVerifications?: unknown[];
    applications?: Array<{ queue?: string; stage?: string }>;
  };
  return {
    districts: db.pvDistricts ?? [],
    volunteers: db.pvVolunteers ?? [],
    assignments: db.pvAssignments ?? [],
    availabilitySlots: db.pvAvailabilitySlots ?? [],
    teleVerifications: db.teleVerifications ?? [],
    applications: (db.applications ?? []).filter(
      (a) => a.queue === "all_clear" || a.stage === "tele_verification_ready",
    ),
    source: "disk_fallback" as const,
  };
}

export async function GET(request: Request) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "pv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Physical Verification Admin access required." }, { status: 403 });
  }
  if (process.env.NODE_ENV === "production") {
    return Response.json({ error: "Mock PV JSON server is disabled in production." }, { status: 503 });
  }

  try {
    const res = await fetch(`${MOCK_SERVER_URL()}/pv-dashboard`, {
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    });
    if (res.ok) {
      const payload = (await res.json()) as Record<string, unknown>;
      // shortcut: merge disk slots if an older mock:server process hasn't restarted yet
      if (!Array.isArray(payload.availabilitySlots)) {
        try {
          payload.availabilitySlots = readDiskFallback().availabilitySlots;
        } catch {
          payload.availabilitySlots = [];
        }
      }
      return Response.json({ role: auth.role, source: "json_server", ...payload }, { headers: { "Cache-Control": "no-store" } });
    }
  } catch {
    // shortcut: fall back to mock/db.json on disk when `npm run mock:server` is not running
  }

  try {
    return Response.json({ role: auth.role, ...readDiskFallback() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not load PV mock data." }, { status: 502 });
  }
}
