import { getPublicAvailabilityForm } from "@/lib/server/availabilityDb";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const result = await getPublicAvailabilityForm(token);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json(
    { form: result.form, fields: result.fields },
    { headers: { "Cache-Control": "no-store" } }
  );
}
