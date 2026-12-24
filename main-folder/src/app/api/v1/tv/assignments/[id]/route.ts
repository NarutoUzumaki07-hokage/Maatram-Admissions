import { checkDashboardReadAuth, getAdminActor } from "@/lib/server/adminDb";
import { removeTvAssignment } from "@/lib/server/tvDb";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Tele-Verification Admin access required." }, { status: 403 });
  }
  const { id } = await context.params;
  if (!/^\d+$/.test(id)) {
    return Response.json({ error: "Invalid application id." }, { status: 400 });
  }
  const result = await removeTvAssignment({
    applicationId: id,
    actor: getAdminActor(request),
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ unassigned: result.unassigned });
}
