import { z } from "zod";
import { checkDashboardReadAuth } from "@/lib/server/adminDb";
import { updateAvailabilityForm } from "@/lib/server/scheduleStore";

const patchSchema = z.object({
  title: z.string().trim().min(3).max(120).optional(),
  description: z.string().trim().max(400).optional(),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  isOpen: z.boolean().optional(),
  rotateToken: z.boolean().optional(),
});

export async function PATCH(request: Request) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Tele-Verification Admin access required." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid form data." }, { status: 400 });
  }
  const form = await updateAvailabilityForm(parsed.data);
  if (!form) return Response.json({ error: "Form not initialized." }, { status: 404 });
  return Response.json({ form });
}
