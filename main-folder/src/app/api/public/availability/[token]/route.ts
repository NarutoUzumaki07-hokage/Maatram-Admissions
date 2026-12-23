import { readScheduleData } from "@/lib/server/scheduleStore";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const { form } = await readScheduleData();
  if (!form || form.slugToken !== decodeURIComponent(token)) {
    return Response.json({ error: "Availability form not found." }, { status: 404 });
  }
  // Never expose student or volunteer details from the public form endpoint
  return Response.json({
    form: {
      title: form.title,
      description: form.description,
      dateFrom: form.dateFrom,
      dateTo: form.dateTo,
      isOpen: form.isOpen,
      avgCallMinutes: form.avgCallMinutes,
    },
  });
}
