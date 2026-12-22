import { NextResponse } from "next/server";
import { getSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";

import { z } from "zod";

export async function GET(req: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      configured: false,
      batches: [],
      stats: { totalApplicants: 0, totalImportedRecords: 0, latestBatch: null },
    });
  }

  try {
    const supabase = getSupabaseServerClient();
    const params = new URL(req.url).searchParams;
    if (params.has("batch")) {
      const batch = z.uuid().safeParse(params.get("batch"));
      const page = z.coerce.number().int().min(0).max(1000000).safeParse(params.get("page") ?? 0);
      if (!batch.success || !page.success) {
        return NextResponse.json({ error: "Invalid batch or page." }, { status: 400 });
      }
      const start = page.data * 25;
      const { data, error, count } = await supabase
        .from("import_records")
        .select("row_number, source_submission_id, classification, import_outcome, validation_errors", { count: "exact" })
        .eq("import_batch_id", batch.data)
        .order("row_number")
        .range(start, start + 24);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ records: data, count });
    }
    const [{ data: batches, error: batchErr }, { count: applicantCount }] = await Promise.all([
      supabase
        .from("import_batches")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50),
      supabase.from("applicants").select("id", { count: "exact", head: true }),
    ]);

    if (batchErr) {
      return NextResponse.json({ error: batchErr.message }, { status: 500 });
    }

    const totalImportedRecords = (batches ?? []).reduce((sum, b) => sum + (b.imported_count ?? 0), 0);

    return NextResponse.json({
      configured: true,
      batches: batches ?? [],
      stats: {
        totalApplicants: applicantCount ?? 0,
        totalImportedRecords,
        latestBatch: batches?.[0] ?? null,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load import history.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
