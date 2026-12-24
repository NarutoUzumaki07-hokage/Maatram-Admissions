import { z } from "zod";
import { checkDashboardReadAuth, getAdminActor } from "@/lib/server/adminDb";
import { createAvailabilityForm } from "@/lib/server/availabilityDb";

const fieldSchema = z.object({
  fieldKey: z.string().regex(/^[a-z][a-z0-9_]{1,48}$/),
  label: z.string().trim().min(1).max(120),
  fieldType: z.enum(["text", "textarea", "number", "select", "multiselect", "boolean", "date", "email", "phone"]),
  placeholder: z.string().max(120).nullable().optional(),
  options: z.array(z.string().trim().min(1)).optional(),
  isRequired: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

const createSchema = z.object({
  title: z.string().trim().min(1).max(140),
  description: z.string().max(600).optional(),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timezone: z.string().min(1).max(60).optional(),
  avgCallMinutes: z.number().int().min(5).max(60).optional(),
  fields: z.array(fieldSchema).max(30).optional(),
});

export async function POST(request: Request) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Tele-Verification Admin access required." }, { status: 403 });
  }
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload." }, { status: 400 });
  }
  const result = await createAvailabilityForm({ ...parsed.data, createdBy: getAdminActor(request) });
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ form: result.form, fields: result.fields }, { status: 201 });
}
