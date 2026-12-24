import { z } from "zod";
import { checkDashboardReadAuth, getAdminActor } from "@/lib/server/adminDb";
import { addTvCommentDb } from "@/lib/server/tvInterviewDb";
import { getVolunteerSession } from "@/lib/server/volunteerAuth";

const commentSchema = z.object({
  applicationId: z.string().regex(/^\d+$/).nullable().optional(),
  volunteerId: z.string().regex(/^\d+$/),
  flagId: z.string().regex(/^\d+$/).nullable().optional(),
  tag: z.enum(["verified", "follow_up", "unreachable", "issue", "note"]).default("note"),
  body: z.string().trim().min(1).max(1000),
});

export async function POST(request: Request) {
  let actor: string;
  let volunteerScope: string | null = null;

  if (request.headers.get("authorization")) {
    const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
    if (auth instanceof Response) return auth;
    if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
      return Response.json({ error: "Access denied." }, { status: 403 });
    }
    actor = getAdminActor(request);
  } else {
    const vol = await getVolunteerSession(request);
    if (!vol) return Response.json({ error: "UNAUTHORIZED" }, { status: 401 });
    if (vol.mustChangePassword) {
      return Response.json({ error: "PASSWORD_CHANGE_REQUIRED" }, { status: 403 });
    }
    actor = vol.email;
    volunteerScope = vol.volunteerId;
  }

  const parsed = commentSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload." }, { status: 400 });
  }
  if (volunteerScope && parsed.data.volunteerId !== volunteerScope) {
    return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const result = await addTvCommentDb({
    applicationId: parsed.data.applicationId ?? null,
    volunteerId: parsed.data.volunteerId,
    flagId: parsed.data.flagId ?? null,
    tag: parsed.data.tag,
    body: parsed.data.body,
    createdBy: actor,
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ comment: result.comment }, { status: 201 });
}
