import { checkDashboardReadAuth } from "@/lib/server/adminDb";
import { listTvResults } from "@/lib/server/verificationStore";
import type { TvDecision } from "@/lib/tv/checklist";

export async function GET(request: Request) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Tele-Verification Admin access required." }, { status: 403 });
  }
  const url = new URL(request.url);
  const rawDecision = url.searchParams.get("decision");
  const decision: TvDecision | "all" =
    rawDecision === "selected" || rawDecision === "rejected" || rawDecision === "pending" ? rawDecision : "all";
  const data = await listTvResults({
    decision,
    flag: url.searchParams.get("flag") ?? "",
    query: url.searchParams.get("q") ?? "",
  });
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
