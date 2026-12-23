import { checkDashboardReadAuth } from "@/lib/server/adminDb";
import { listVolunteers } from "@/lib/server/volunteerStore";

export async function GET(request: Request) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Tele-Verification Admin access required." }, { status: 403 });
  }
  const url = new URL(request.url);
  const data = await listVolunteers({
    query: url.searchParams.get("q") ?? "",
    filter: url.searchParams.get("filter") ?? "all",
  });
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
