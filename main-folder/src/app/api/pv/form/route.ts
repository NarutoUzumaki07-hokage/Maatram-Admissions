import { checkDashboardReadAuth, getAdminActor } from "@/lib/server/adminDb";
import { getPvVolunteerForm, updatePvVolunteerForm } from "@/lib/server/pvFormStore";
import { updatePvFormSchema } from "@/lib/pv/volunteerForm";

export async function GET(request: Request) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "pv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Physical Verification Admin access required." }, { status: 403 });
  }
  try {
    const result = await getPvVolunteerForm();
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Could not load PV volunteer form." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "pv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Physical Verification Admin access required." }, { status: 403 });
  }
  const parsed = updatePvFormSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid form configuration." },
      { status: 400 },
    );
  }
  try {
    const form = await updatePvVolunteerForm(parsed.data, getAdminActor(request));
    return Response.json({ form });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Could not save PV volunteer form." },
      { status: 500 },
    );
  }
}
