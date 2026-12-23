import { z } from "zod";
import { checkDashboardReadAuth } from "@/lib/server/adminDb";
import { assignStudentToSlot } from "@/lib/server/scheduleStore";

const assignSchema = z.object({
  applicationId: z.string().trim().min(1),
  slotId: z.string().trim().min(1),
});

export async function POST(request: Request) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;

  const body = await request.json().catch(() => null);
  const parsed = assignSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid assignment payload." }, { status: 400 });
  }
  const result = await assignStudentToSlot(parsed.data.applicationId, parsed.data.slotId);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ assignment: result.assignment }, { status: 201 });
}
