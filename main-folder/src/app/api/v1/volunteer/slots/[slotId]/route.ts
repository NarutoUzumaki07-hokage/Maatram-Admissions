import { z } from "zod";
import { getVolunteerSession } from "@/lib/server/volunteerAuth";
import { deleteVolunteerSlotDb, updateVolunteerSlotDb } from "@/lib/server/volunteerPortalDb";

const slotSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ slotId: string }> }
) {
  const session = await getVolunteerSession(request);
  if (!session) return Response.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (session.mustChangePassword) {
    return Response.json({ error: "PASSWORD_CHANGE_REQUIRED" }, { status: 403 });
  }
  const { slotId } = await context.params;
  if (!/^\d+$/.test(slotId)) return Response.json({ error: "Invalid slotId." }, { status: 400 });
  const parsed = slotSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid slot payload." }, { status: 400 });
  }
  const result = await updateVolunteerSlotDb(session.volunteerId, slotId, parsed.data);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ slot: result.slot });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ slotId: string }> }
) {
  const session = await getVolunteerSession(request);
  if (!session) return Response.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (session.mustChangePassword) {
    return Response.json({ error: "PASSWORD_CHANGE_REQUIRED" }, { status: 403 });
  }
  const { slotId } = await context.params;
  if (!/^\d+$/.test(slotId)) return Response.json({ error: "Invalid slotId." }, { status: 400 });
  const result = await deleteVolunteerSlotDb(session.volunteerId, slotId);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ deleted: result.deleted });
}
