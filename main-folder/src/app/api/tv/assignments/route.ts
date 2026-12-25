import { z } from "zod";
import { checkDashboardReadAuth, getAdminActor } from "@/lib/server/adminDb";
import { assignStudentToSlot } from "@/lib/server/scheduleStore";

const assignSchema = z.object({
  applicationId: z.string().trim().min(1),
  slotId: z.string().trim().min(1),
});

export async function POST(request: Request) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Tele-Verification Admin access required." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = assignSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid assignment payload." }, { status: 400 });
  }
  const result = await assignStudentToSlot(
    parsed.data.applicationId,
    parsed.data.slotId,
    getAdminActor(request)
  );
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ assignment: result.assignment }, { status: 201 });
}
