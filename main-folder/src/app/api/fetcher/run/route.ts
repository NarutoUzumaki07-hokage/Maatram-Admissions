import { NextResponse } from "next/server";
import { z } from "zod";
import { runFetchBatch } from "@/lib/fetcher/fetcherService";
import { isSupabaseConfigured } from "@/lib/supabase/server";

const runSchema = z.object({
  applicantId: z.string().uuid().optional(),
  documentId: z.string().uuid().optional(),
  includeFailed: z.boolean().optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

export async function POST(req: Request) {
  try {
    if (!isSupabaseConfigured()) {
      return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
    }

    const body = await req.json().catch(() => ({}));
    const parsed = runSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid fetch request parameters." }, { status: 400 });
    }

    const results = await runFetchBatch(parsed.data);
    return NextResponse.json({ results });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Document fetch batch failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
