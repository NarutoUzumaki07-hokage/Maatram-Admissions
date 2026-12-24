import { z } from "zod";
import { checkDashboardReadAuth } from "@/lib/server/adminDb";
import { updateFormFieldDb } from "@/lib/server/availabilityDb";

const patchFieldSchema = z.object({
  label: z.string().trim().min(1).max(120).optional(),
  placeholder: z.string().max(120).nullable().optional(),
  options: z.array(z.string().trim().min(1)).optional(),
  isRequired: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ formId: string; fieldId: string }> }
) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Tele-Verification Admin access required." }, { status: 403 });
  }
  const { formId, fieldId } = await context.params;
  if (!/^\d+$/.test(formId) || !/^\d+$/.test(fieldId)) {
    return Response.json({ error: "Invalid formId or fieldId." }, { status: 400 });
  }
  const parsed = patchFieldSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload." }, { status: 400 });
  }
  const result = await updateFormFieldDb(formId, fieldId, parsed.data);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ field: result.field });
}
