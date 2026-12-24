import { getPublicAvailabilityForm } from "@/lib/server/availabilityDb";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const result = await getPublicAvailabilityForm(decodeURIComponent(token));
  if (!result.ok) {
    return Response.json({ error: "Availability form not found." }, { status: result.status });
  }
  const f = result.form;
  return Response.json(
    {
      form: {
        title: f.title,
        description: f.description,
        dateFrom: f.date_from,
        dateTo: f.date_to,
        isOpen: f.is_open,
        timezone: f.timezone,
      },
      fields: result.fields,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
