import { checkDashboardReadAuth } from "@/lib/server/adminDb";

const MOCK_SERVER_URL = () =>
  (process.env.MOCK_JSON_SERVER_URL?.trim() || "http://127.0.0.1:4001").replace(/\/+$/, "");

export async function POST(request: Request) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "pv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Physical Verification Admin access required." }, { status: 403 });
  }
  if (process.env.NODE_ENV === "production") {
    return Response.json({ error: "Mock PV JSON server is disabled in production." }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  if (!body || !body.applicationId) {
    return Response.json({ error: "applicationId is required." }, { status: 400 });
  }

  try {
    const res = await fetch(`${MOCK_SERVER_URL()}/pv-assignments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(2000),
    });
    const payload = await res.json();
    return Response.json(payload, { status: res.status });
  } catch {
    return Response.json(
      { error: "Start the mock JSON server (npm run mock:server) to save PV changes." },
      { status: 503 },
    );
  }
}
