import { z } from "zod";
import { getVolunteerSession } from "@/lib/server/volunteerAuth";
import { addVolunteerSlotDb } from "@/lib/server/volunteerPortalDb";

const slotSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
});

export async function POST(request: Request) {
  const session = await getVolunteerSession(request);
  if (!session) return Response.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (session.mustChangePassword) {
    return Response.json({ error: "PASSWORD_CHANGE_REQUIRED" }, { status: 403 });
  }
  const parsed = slotSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid slot payload." }, { status: 400 });
  }
  const result = await addVolunteerSlotDb(session.volunteerId, parsed.data);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ slot: result.slot }, { status: 201 });
}
