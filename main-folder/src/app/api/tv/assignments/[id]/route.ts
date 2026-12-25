import { checkDashboardReadAuth } from "@/lib/server/adminDb";
import { removeStudentAssignment } from "@/lib/server/scheduleStore";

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
  await removeStudentAssignment(decodeURIComponent(id));
  return Response.json({ deleted: id });
}
