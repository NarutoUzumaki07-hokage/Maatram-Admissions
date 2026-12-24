import { checkDashboardReadAuth } from "@/lib/server/adminDb";
import { getFormScheduleDb } from "@/lib/server/availabilityDb";

export async function GET(
  request: Request,
  context: { params: Promise<{ formId: string }> }
) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Tele-Verification Admin access required." }, { status: 403 });
  }
  const { formId } = await context.params;
  if (!/^\d+$/.test(formId)) return Response.json({ error: "Invalid formId." }, { status: 400 });

  const result = await getFormScheduleDb(formId);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json(result.data, { headers: { "Cache-Control": "private, no-store" } });
}
