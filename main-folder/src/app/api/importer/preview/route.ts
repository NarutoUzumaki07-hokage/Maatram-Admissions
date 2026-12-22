import { NextResponse } from "next/server";
import { parseGoogleFormsCsv } from "@/lib/importer/csvParser";
import { validateAndPreviewCsv } from "@/lib/importer/validator";
import { fetchExistingSubmissionIds } from "@/lib/importer/importerService";

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please upload a CSV file." }, { status: 400 });
    }

    const isCsv =
      file.name.toLowerCase().endsWith(".csv") ||
      file.type === "text/csv" ||
      file.type === "application/vnd.ms-excel";

    if (!isCsv) {
      return NextResponse.json(
        { error: "Unsupported file type. Only .csv files are accepted." },
        { status: 400 }
      );
    }

    const maxBytes = Number(process.env.IMPORTER_MAX_FILE_BYTES) || DEFAULT_MAX_BYTES;
    if (file.size === 0) {
      return NextResponse.json({ error: "The uploaded CSV file is empty." }, { status: 400 });
    }
    if (file.size > maxBytes) {
      return NextResponse.json(
        { error: `File exceeds maximum allowed size (${Math.round(maxBytes / 1024 / 1024)} MB).` },
        { status: 413 }
      );
    }

    const csvText = await file.text();
    const parsed = parseGoogleFormsCsv(csvText);

    if (parsed.parseErrors.length > 0 && parsed.rows.length === 0) {
      return NextResponse.json(
        { error: parsed.parseErrors[0] ?? "Failed to parse CSV." },
        { status: 400 }
      );
    }

    // First pass to compute stable source_submission_ids for DB duplicate check
    const initialPreview = validateAndPreviewCsv({
      filename: file.name,
      fileSizeBytes: file.size,
      headers: parsed.headers,
      rows: parsed.rows,
    });

    const candidateIds = initialPreview.records.map((r) => r.mapped.source_submission_id);
    let existingIds = new Set<string>();
    let dbWarning: string | null = null;

    try {
      existingIds = await fetchExistingSubmissionIds(candidateIds);
    } catch (err) {
      dbWarning = err instanceof Error ? err.message : "Supabase duplicate check unavailable";
    }

    const finalPreview =
      existingIds.size > 0
        ? validateAndPreviewCsv({
            filename: file.name,
            fileSizeBytes: file.size,
            headers: parsed.headers,
            rows: parsed.rows,
            existingSubmissionIds: existingIds,
          })
        : initialPreview;

    return NextResponse.json({ preview: finalPreview, dbWarning, parseErrors: parsed.parseErrors });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected server error during CSV preview.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
