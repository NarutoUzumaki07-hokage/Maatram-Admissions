import { loadReviewDecisions } from "@/lib/review/reviewService";
import { fetchMockResource } from "@/lib/server/mockFeed";
import { NextResponse } from "next/server";
import { getSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();
  const stream = (searchParams.get("stream") ?? "").trim();

  const mockApplicants = await fetchMockResource<Array<Record<string, unknown>>>("applicants");
  if (mockApplicants) {
    const filtered = mockApplicants.filter((a) => {
      if ((stream === "Engineering" || stream === "Arts") && a.interested_stream !== stream) return false;
      if (!search) return true;
      return (
        String(a.full_name ?? "").toLowerCase().includes(search) ||
        String(a.email ?? "").toLowerCase().includes(search) ||
        String(a.mobile ?? "").includes(search) ||
        String(a.source_submission_id ?? "").toLowerCase().includes(search)
      );
    });
    return NextResponse.json({ configured: true, applicants: filtered });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ configured: false, applicants: [] });
  }

  try {
    const offset = Number(searchParams.get("offset") ?? 0);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > Number.MAX_SAFE_INTEGER - 99) {
      return NextResponse.json({ error: "Invalid offset." }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();
    let query = supabase
      .from("applicants")
      .select(
        `
        id,
        import_batch_id,
        source_submission_id,
        source_timestamp,
        full_name,
        dob,
        gender,
        aadhaar_masked,
        mobile,
        email,
        community,
        interested_stream,
        status,
        created_at,
        applicant_parents (*),
        applicant_addresses (*),
        applicant_academics (*),
        applicant_documents (*)
      `
      )
      .order("created_at", { ascending: false })
      .order("id")
      .range(offset, offset + 99);

    if (stream === "Engineering" || stream === "Arts") {
      query = query.eq("interested_stream", stream);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const filtered = (data ?? []).filter((a) => {
      if (!search) return true;
      return (
        a.full_name?.toLowerCase().includes(search) ||
        a.email?.toLowerCase().includes(search) ||
        a.mobile?.includes(search) ||
        a.source_submission_id?.toLowerCase().includes(search)
      );
    });

    const decisions = loadReviewDecisions();
    const applicants = filtered.map(a => ({
      ...a,
      review_decision: decisions[a.id]?.decision ?? null,
      review_reason: decisions[a.id]?.reason ?? null,
    }));
    return NextResponse.json({ configured: true, applicants });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch applicants.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
