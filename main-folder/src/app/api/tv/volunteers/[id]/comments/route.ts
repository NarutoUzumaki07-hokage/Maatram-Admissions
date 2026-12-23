import { z } from "zod";
import { checkDashboardReadAuth } from "@/lib/server/adminDb";
import { addVolunteerComment } from "@/lib/server/volunteerStore";

const commentSchema = z.object({
  applicationId: z.string().trim().max(64).nullable().optional(),
  tag: z.enum(["verified", "follow_up", "unreachable", "issue", "note"]).default("note"),
  body: z.string().trim().min(1, "Comment cannot be empty.").max(500, "Keep comments under 500 characters."),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Tele-Verification Admin access required." }, { status: 403 });
  }
  const { id } = await context.params;
  const parsed = commentSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid comment payload." },
      { status: 400 }
    );
  }
  const result = await addVolunteerComment({
    volunteerId: decodeURIComponent(id),
    applicationId: parsed.data.applicationId || null,
    tag: parsed.data.tag,
    body: parsed.data.body,
    createdBy: auth.role,
  });
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status });
  }
  return Response.json({ comment: result.comment }, { status: 201 });
}
