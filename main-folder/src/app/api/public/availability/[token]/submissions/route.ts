import { z } from "zod";
import { submitPublicAvailability } from "@/lib/server/scheduleStore";
import { toMinutes } from "@/lib/tv/schedule";

const slotSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a valid date."),
    startTime: z.string().regex(/^\d{2}:\d{2}$/, "Pick a valid start time."),
    endTime: z.string().regex(/^\d{2}:\d{2}$/, "Pick a valid end time."),
  })
  .refine((s) => toMinutes(s.endTime) - toMinutes(s.startTime) >= 30, {
    message: "Each slot must be at least 30 minutes long.",
  });

const submissionSchema = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(80),
  phone: z.string().trim().min(10, "Enter a valid phone number.").max(15),
  email: z.string().trim().email("Enter a valid email.").optional().or(z.literal("")),
  slots: z.array(slotSchema).min(1, "Add at least one time slot.").max(10),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = submissionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid submission." },
      { status: 400 }
    );
  }
  const result = await submitPublicAvailability({
    token: decodeURIComponent(token),
    name: parsed.data.name,
    phone: parsed.data.phone,
    email: parsed.data.email || undefined,
    slots: parsed.data.slots,
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ created: result.created }, { status: 201 });
}
