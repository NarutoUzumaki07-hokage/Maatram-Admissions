import { checkDashboardReadAuth } from "@/lib/server/adminDb";
import { readScheduleData } from "@/lib/server/scheduleStore";

export async function GET(request: Request) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Tele-Verification Admin access required." }, { status: 403 });
  }
  const data = await readScheduleData();
  return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
}
