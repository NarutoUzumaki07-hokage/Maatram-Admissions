import { submitPvVolunteerForm } from "@/lib/server/pvFormStore";
import { submitPvFormSchema } from "@/lib/pv/volunteerForm";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const parsed = submitPvFormSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Please check all required fields." },
      { status: 400 },
    );
  }
  try {
    const result = await submitPvVolunteerForm(decodeURIComponent(token), parsed.data);
    if (result.error) {
      return Response.json({ error: result.error }, { status: result.status });
    }
    return Response.json(
      { submission: result.submission, createdSlots: result.createdSlots ?? 0 },
      { status: 201 },
    );
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Could not submit volunteer form." },
      { status: 500 },
    );
  }
}
