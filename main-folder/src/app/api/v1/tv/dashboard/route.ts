import { checkDashboardReadAuth } from "@/lib/server/adminDb";
import { getTvDashboardData, type TvStageFilter } from "@/lib/server/tvDb";

export async function GET(request: Request) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Tele-Verification Admin access required." }, { status: 403 });
  }
  const url = new URL(request.url);
  const rawStage = url.searchParams.get("stage");
  const stage: TvStageFilter =
    rawStage === "unassigned" || rawStage === "assigned" || rawStage === "completed" ? rawStage : "all";
  const result = await getTvDashboardData({
    stage,
    volunteerId: url.searchParams.get("volunteerId"),
    query: url.searchParams.get("q") ?? "",
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json(result.data, { headers: { "Cache-Control": "private, no-store" } });
}
