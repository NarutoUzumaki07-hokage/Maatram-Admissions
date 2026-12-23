import { checkDashboardReadAuth } from "@/lib/server/adminDb";
import { getVolunteerDossier } from "@/lib/server/volunteerStore";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Tele-Verification Admin access required." }, { status: 403 });
  }
  const { id } = await context.params;
  const dossier = await getVolunteerDossier(decodeURIComponent(id));
  if (!dossier) {
    return Response.json({ error: "Volunteer not found." }, { status: 404 });
  }
  return Response.json(dossier, { headers: { "Cache-Control": "no-store" } });
}
