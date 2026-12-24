import { z } from "zod";
import { checkDashboardReadAuth, getAdminActor } from "@/lib/server/adminDb";
import { createTvAssignment } from "@/lib/server/tvDb";

const assignSchema = z.object({
  applicationId: z.string().regex(/^\d+$/),
  volunteerId: z.string().regex(/^\d+$/),
  slotId: z.string().regex(/^\d+$/).nullable().optional(),
});

export async function POST(request: Request) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Tele-Verification Admin access required." }, { status: 403 });
  }
  const parsed = assignSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload." }, { status: 400 });
  }
  const result = await createTvAssignment({
    ...parsed.data,
    actor: getAdminActor(request),
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ assignment: result.assignment }, { status: 201 });
}
