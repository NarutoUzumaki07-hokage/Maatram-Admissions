import { getPublicPvFormByToken } from "@/lib/server/pvFormStore";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  try {
    const found = await getPublicPvFormByToken(decodeURIComponent(token));
    if (!found) {
      return Response.json({ error: "This volunteer form link is invalid or expired." }, { status: 404 });
    }
    const { form, districts } = found;
    return Response.json(
      {
        form: {
          slugToken: form.slugToken,
          title: form.title,
          description: form.description,
          dateFrom: form.dateFrom,
          dateTo: form.dateTo,
          isOpen: form.isOpen,
          sections: form.sections,
        },
        districts,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Could not load volunteer form." },
      { status: 500 },
    );
  }
}
