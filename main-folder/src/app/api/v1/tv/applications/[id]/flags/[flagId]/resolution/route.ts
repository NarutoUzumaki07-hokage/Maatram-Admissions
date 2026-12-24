import { z } from "zod";
import { checkDashboardReadAuth, getAdminActor } from "@/lib/server/adminDb";
import { resolveTvFlagDb } from "@/lib/server/tvInterviewDb";

const bodySchema = z.object({
  resolutionNote: z.string().trim().min(1).max(600),
});

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string; flagId: string }> }
) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Tele-Verification Admin access required." }, { status: 403 });
  }
  const { id, flagId } = await context.params;
  if (!/^\d+$/.test(id) || !/^\d+$/.test(flagId)) {
    return Response.json({ error: "Invalid application id or flag id." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload." }, { status: 400 });
  }
  const result = await resolveTvFlagDb(id, flagId, parsed.data.resolutionNote, getAdminActor(request));
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({
    flagId: result.flagId,
    resolvedBy: result.resolvedBy,
    resolvedAt: result.resolvedAt,
    remainingOpenFlags: result.remainingOpenFlags,
  });
}
