import { NextResponse } from "next/server";
import { z } from "zod";
import { commitImportBatch } from "@/lib/importer/importerService";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import type { PreviewSummary } from "@/lib/importer/types";

const commitBodySchema = z.object({
  preview: z.object({
    filename: z.string().min(1),
    file_size_bytes: z.number().nonnegative(),
    headers_detected: z.array(z.string()),
    mapped_fields: z.record(z.string(), z.string()),
    unmapped_headers: z.array(z.string()),
    missing_expected_fields: z.array(z.string()),
    total_records: z.number().nonnegative(),
    valid_count: z.number().nonnegative(),
    invalid_count: z.number().nonnegative(),
    duplicate_count: z.number().nonnegative(),
    needs_review_count: z.number().nonnegative(),
    records: z.array(z.any()),
  }),
  includeNeedsReview: z.boolean().optional(),
});

export async function POST(req: Request) {
  try {
    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        {
          error:
            "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.",
        },
        { status: 503 }
      );
    }

    const json = await req.json();
    const parsed = commitBodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid import payload.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const report = await commitImportBatch({
      preview: parsed.data.preview as PreviewSummary,
      includeNeedsReview: parsed.data.includeNeedsReview ?? false,
    });

    return NextResponse.json({ report });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Database import failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
