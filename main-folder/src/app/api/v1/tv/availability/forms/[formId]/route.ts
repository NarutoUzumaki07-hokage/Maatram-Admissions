import { z } from "zod";
import { checkDashboardReadAuth } from "@/lib/server/adminDb";
import { updateAvailabilityFormDb } from "@/lib/server/availabilityDb";

const patchSchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  description: z.string().max(600).optional(),
  isOpen: z.boolean().optional(),
  avgCallMinutes: z.number().int().min(5).max(60).optional(),
  rotateToken: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ formId: string }> }
) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Tele-Verification Admin access required." }, { status: 403 });
  }
  const ver = request.headers.get("x-form-version")?.trim();
  if (!ver || !/^\d+$/.test(ver)) {
    return Response.json({ error: "X-Form-Version header is required." }, { status: 428 });
  }
  const { formId } = await context.params;
  if (!/^\d+$/.test(formId)) return Response.json({ error: "Invalid formId." }, { status: 400 });

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload." }, { status: 400 });
  }
  const result = await updateAvailabilityFormDb(formId, Number(ver), parsed.data);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ form: result.form });
}
