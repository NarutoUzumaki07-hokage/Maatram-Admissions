import { z } from "zod";
import { checkDashboardReadAuth } from "@/lib/server/adminDb";
import { addFormFieldDb } from "@/lib/server/availabilityDb";

const fieldSchema = z.object({
  fieldKey: z.string().regex(/^[a-z][a-z0-9_]{1,48}$/),
  label: z.string().trim().min(1).max(120),
  fieldType: z.enum(["text", "textarea", "number", "select", "multiselect", "boolean", "date", "email", "phone"]),
  placeholder: z.string().max(120).nullable().optional(),
  options: z.array(z.string().trim().min(1)).optional(),
  isRequired: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

export async function POST(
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

  const parsed = fieldSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload." }, { status: 400 });
  }
  const result = await addFormFieldDb(formId, parsed.data);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ field: result.field }, { status: 201 });
}
