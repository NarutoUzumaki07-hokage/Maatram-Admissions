import { getVolunteerSession } from "@/lib/server/volunteerAuth";
import { getVolunteerDashboardDb } from "@/lib/server/volunteerPortalDb";

export async function GET(request: Request) {
  const session = await getVolunteerSession(request);
  if (!session) return Response.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (session.mustChangePassword) {
    return Response.json({ error: "PASSWORD_CHANGE_REQUIRED" }, { status: 403 });
  }
  const result = await getVolunteerDashboardDb(session.volunteerId);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json(result.data, { headers: { "Cache-Control": "private, no-store" } });
}
