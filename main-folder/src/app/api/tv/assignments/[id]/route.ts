import { checkDashboardReadAuth } from "@/lib/server/adminDb";
import { removeStudentAssignment } from "@/lib/server/scheduleStore";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;

  const { id } = await context.params;
  await removeStudentAssignment(decodeURIComponent(id));
  return Response.json({ deleted: id });
}
