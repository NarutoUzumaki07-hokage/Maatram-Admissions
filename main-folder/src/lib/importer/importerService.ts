import { getSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import type { ImportReport, PreviewSummary, ValidatedRecord } from "./types";

function logServer(level: "info" | "warn" | "error", msg: string, meta?: Record<string, unknown>) {
  // Never log full Aadhaar, mobile, email, or raw_row PII in server logs
  const safeMeta = meta ? ` ${JSON.stringify(meta)}` : "";
  console[level](`[importer] ${msg}${safeMeta}`);
}

export async function fetchExistingSubmissionIds(candidateIds: string[]): Promise<Set<string>> {
  if (!isSupabaseConfigured() || candidateIds.length === 0) {
    return new Set();
  }
  const supabase = getSupabaseServerClient();
  const existing = new Set<string>();
  const chunkSize = 200;

  for (let i = 0; i < candidateIds.length; i += chunkSize) {
    const chunk = candidateIds.slice(i, i + chunkSize);
    const { data, error } = await supabase
      .from("applicants")
      .select("source_submission_id")
      .in("source_submission_id", chunk);

    if (error) {
      logServer("error", "Failed checking existing submission IDs", { code: error.code });
      throw new Error(`Database duplicate check failed: ${error.message}`);
    }
    for (const row of data ?? []) {
      if (row.source_submission_id) existing.add(row.source_submission_id);
    }
  }
  return existing;
}

export async function commitImportBatch(params: {
  preview: PreviewSummary;
  includeNeedsReview?: boolean;
}): Promise<ImportReport> {
  const { preview, includeNeedsReview = false } = params;
  const startedAt = Date.now();
  const supabase = getSupabaseServerClient();

  const { data: batchRow, error: batchErr } = await supabase
    .from("import_batches")
    .insert({
      source_type: "csv",
      filename: preview.filename,
      file_size_bytes: preview.file_size_bytes,
      total_rows: preview.total_records,
      valid_count: preview.valid_count,
      invalid_count: preview.invalid_count,
      duplicate_count: preview.duplicate_count,
      needs_review_count: preview.needs_review_count,
      status: "importing",
    })
    .select("id")
    .single();

  if (batchErr || !batchRow) {
    logServer("error", "Failed to create import_batches row", { message: batchErr?.message });
    throw new Error(`Could not initialize import batch: ${batchErr?.message ?? "Unknown error"}`);
  }

  const batchId: string = batchRow.id;
  let importedCount = 0;
  let skippedDuplicates = 0;
  let invalidCount = 0;
  let failedCount = 0;
  const errors: ImportReport["errors"] = [];
  const auditRows: Array<Record<string, unknown>> = [];

  try {
    for (const rec of preview.records) {
      const outcome = await processSingleRecord(supabase, batchId, rec, includeNeedsReview);
      auditRows.push(outcome.auditRow);

      if (outcome.status === "imported") importedCount++;
      else if (outcome.status === "skipped_duplicate") skippedDuplicates++;
      else if (outcome.status === "invalid") invalidCount++;
      else {
        failedCount++;
        errors.push({
          row_number: rec.row_number,
          source_submission_id: rec.mapped.source_submission_id,
          reason: outcome.reason ?? "Unknown import error",
        });
      }
    }

    if (auditRows.length > 0) {
      const { error: recErr } = await supabase.from("import_records").insert(auditRows);
      if (recErr) {
        logServer("warn", "Failed inserting import_records audit rows", { batchId, message: recErr.message });
      }
    }

    const durationMs = Date.now() - startedAt;
    const finalStatus: "completed" | "failed" =
      importedCount === 0 && failedCount > 0 ? "failed" : "completed";

    await supabase
      .from("import_batches")
      .update({
        imported_count: importedCount,
        skipped_count: skippedDuplicates,
        failed_count: failedCount,
        status: finalStatus,
        duration_ms: durationMs,
        error_summary: errors.length > 0 ? `${errors.length} row(s) failed during import` : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", batchId);

    logServer("info", "Import batch finished", {
      batchId,
      importedCount,
      skippedDuplicates,
      invalidCount,
      failedCount,
      durationMs,
    });

    return {
      batch_id: batchId,
      filename: preview.filename,
      status: finalStatus,
      total_processed: preview.total_records,
      successfully_imported: importedCount,
      skipped_duplicates: skippedDuplicates,
      invalid_records: invalidCount,
      failed_records: failedCount,
      duration_ms: durationMs,
      imported_at: new Date().toISOString(),
      errors,
    };
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const message = err instanceof Error ? err.message : "Unexpected import failure";
    await supabase
      .from("import_batches")
      .update({
        imported_count: importedCount,
        skipped_count: skippedDuplicates,
        failed_count: failedCount,
        status: "failed",
        duration_ms: durationMs,
        error_summary: message,
        updated_at: new Date().toISOString(),
      })
      .eq("id", batchId);

    logServer("error", "Import batch aborted", { batchId, message });
    throw err;
  }
}

async function processSingleRecord(
  supabase: ReturnType<typeof getSupabaseServerClient>,
  batchId: string,
  rec: ValidatedRecord,
  includeNeedsReview: boolean
): Promise<{
  status: "imported" | "skipped_duplicate" | "invalid" | "failed";
  reason?: string;
  auditRow: Record<string, unknown>;
}> {
  const m = rec.mapped;

  if (rec.classification === "Duplicate") {
    return {
      status: "skipped_duplicate",
      auditRow: {
        import_batch_id: batchId,
        row_number: rec.row_number,
        source_submission_id: m.source_submission_id,
        classification: rec.classification,
        import_outcome: "skipped_duplicate",
        validation_errors: rec.reasons,
        raw_row: m.raw_row,
      },
    };
  }

  if (rec.classification === "Invalid" || (rec.classification === "Needs Review" && !includeNeedsReview)) {
    return {
      status: "invalid",
      auditRow: {
        import_batch_id: batchId,
        row_number: rec.row_number,
        source_submission_id: m.source_submission_id,
        classification: rec.classification,
        import_outcome: "invalid",
        validation_errors: rec.reasons,
        raw_row: m.raw_row,
      },
    };
  }

  const { data: applicantId, error } = await supabase.rpc("import_applicant_atomic", {
    p_batch_id: batchId,
    p_applicant: {
      source_submission_id: m.source_submission_id,
      source_timestamp: m.source_timestamp,
      raw_row: m.raw_row,
      full_name: m.personal.full_name,
      dob: m.personal.dob,
      gender: m.personal.gender,
      blood_group: m.personal.blood_group,
      aadhaar_masked: m.personal.aadhaar_masked,
      aadhaar_hash: m.personal.aadhaar_hash,
      mobile: m.personal.mobile,
      email: m.personal.email,
      nationality: m.personal.nationality,
      community: m.personal.community,
      interested_stream: m.interested_stream,
    },
    p_parents: m.parents,
    p_address: m.address,
    p_academic_10th: m.academic_10th,
    p_academic_12th: m.academic_12th,
    p_documents: m.documents,
  });

  if (error) {
    if (error.code === "23505") {
      return {
        status: "skipped_duplicate",
        auditRow: {
          import_batch_id: batchId,
          row_number: rec.row_number,
          source_submission_id: m.source_submission_id,
          classification: "Duplicate",
          import_outcome: "skipped_duplicate",
          validation_errors: ["Unique constraint prevented duplicate submission"],
          raw_row: m.raw_row,
        },
      };
    }
    return {
      status: "failed",
      reason: error.message,
      auditRow: {
        import_batch_id: batchId,
        row_number: rec.row_number,
        source_submission_id: m.source_submission_id,
        classification: rec.classification,
        import_outcome: "failed",
        validation_errors: [error.message],
        raw_row: m.raw_row,
      },
    };
  }

  return {
    status: "imported",
    auditRow: {
      import_batch_id: batchId,
      row_number: rec.row_number,
      source_submission_id: m.source_submission_id,
      applicant_id: applicantId,
      classification: rec.classification,
      import_outcome: "imported",
      validation_errors: rec.reasons,
      raw_row: m.raw_row,
    },
  };
}
