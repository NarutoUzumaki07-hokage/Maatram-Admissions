import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { checkDashboardReadAuth } from "@/lib/server/adminDb";
import {
  getDistrictBoundary,
  resolveBoundaryDistrictName,
} from "@/lib/pv/districtBoundaries";
import { deterministicPointInBounds } from "@/lib/pv/geo";

const querySchema = z.object({
  district: z.string().trim().min(1).max(80).default("Chennai"),
});

const MOCK_SERVER_URL = () =>
  (process.env.MOCK_JSON_SERVER_URL?.trim() || "http://127.0.0.1:4001").replace(/\/+$/, "");

type RawApp = { id: string; district?: string; queue?: string; stage?: string; lat?: number; lng?: number; [k: string]: unknown };
type RawVol = { id: string; district?: string; lat?: number; lng?: number; [k: string]: unknown };

function withCoords<T extends { id: string; district?: string; lat?: number; lng?: number }>(
  item: T,
  prefix: string,
  fallbackDistrict: string,
) {
  if (typeof item.lat === "number" && typeof item.lng === "number") return item;
  const meta = getDistrictBoundary(item.district || fallbackDistrict) ?? getDistrictBoundary("Chennai")!;
  const pt = deterministicPointInBounds(`${prefix}:${item.id}`, meta.urbanCenter, meta.urbanBounds);
  return { ...item, lat: pt.lat, lng: pt.lng };
}

function readDiskMap(canonicalDistrict: string) {
  const raw = readFileSync(path.join(process.cwd(), "mock", "db.json"), "utf8");
  const db = JSON.parse(raw) as {
    pvDistricts?: string[];
    pvVolunteers?: RawVol[];
    pvAssignments?: unknown[];
    pvAvailabilitySlots?: unknown[];
    teleVerifications?: unknown[];
    applications?: RawApp[];
  };
  const match = (d?: string) => resolveBoundaryDistrictName(d).toLowerCase() === canonicalDistrict.toLowerCase();
  return {
    districts: db.pvDistricts ?? [],
    volunteers: (db.pvVolunteers ?? []).filter((v) => match(v.district)),
    assignments: db.pvAssignments ?? [],
    availabilitySlots: db.pvAvailabilitySlots ?? [],
    teleVerifications: db.teleVerifications ?? [],
    applications: (db.applications ?? []).filter(
      (a) => (a.queue === "all_clear" || a.stage === "tele_verification_ready") && match(a.district),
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
    return Response.json({ error: "Mock PV map endpoint is disabled in production." }, { status: 503 });
  }

  const url = new URL(request.url);
  const parsed = querySchema.safeParse({ district: url.searchParams.get("district") ?? undefined });
  if (!parsed.success) {
    return Response.json({ error: "Invalid district parameter." }, { status: 400 });
  }

  const canonical = resolveBoundaryDistrictName(parsed.data.district);
  const boundary = getDistrictBoundary(canonical);

  let payload: ReturnType<typeof readDiskMap> | null = null;
  let source: "json_server" | "disk_fallback" = "disk_fallback";

  try {
    const res = await fetch(`${MOCK_SERVER_URL()}/pv-map?district=${encodeURIComponent(canonical)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    });
    if (res.ok) {
      payload = (await res.json()) as ReturnType<typeof readDiskMap>;
      source = "json_server";
    }
  } catch {
    // shortcut: fall back to mock/db.json when mock:server is stopped or running an older build
  }

  if (!payload) {
    try {
      payload = readDiskMap(canonical);
    } catch {
      return Response.json({ error: "Could not load PV map data." }, { status: 502 });
    }
  }

  const applications = (payload.applications ?? []).map((a) => withCoords(a, "app", canonical));
  const volunteers = (payload.volunteers ?? []).map((v) => withCoords(v, "vol", canonical));

  return Response.json(
    {
      role: auth.role,
      source,
      district: canonical,
      boundary,
      districts: payload.districts ?? [],
      applications,
      volunteers,
      assignments: payload.assignments ?? [],
      availabilitySlots: payload.availabilitySlots ?? [],
      teleVerifications: payload.teleVerifications ?? [],
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
