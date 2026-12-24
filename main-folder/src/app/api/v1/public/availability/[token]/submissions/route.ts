import { z } from "zod";
import { submitPublicAvailabilityDb } from "@/lib/server/availabilityDb";

const slotSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
});

const submitSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(8).max(20),
  email: z.string().trim().email(),
  customAnswers: z.record(z.string(), z.unknown()).optional(),
  slots: z.array(slotSchema).max(50),
});

export async function PUT(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const parsed = submitSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload." }, { status: 400 });
  }
  const result = await submitPublicAvailabilityDb(token, parsed.data);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json(
    {
      submissionId: result.submissionId,
      volunteerId: result.volunteerId,
      updated: result.updated,
      slots: result.slots,
    },
    { status: result.updated ? 200 : 201 }
  );
}
