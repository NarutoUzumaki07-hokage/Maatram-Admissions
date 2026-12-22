import fs from "fs";
import { getSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import {
  DriveFetchError,
  fetchSingleDocument,
  type DocumentRepoAdapter,
  type DriveClientAdapter,
  type StorageAdapter,
} from "./driveFetcher.ts";
import { extractDriveFileId } from "./driveUrlParser.ts";
import {
  isChromeProfileInitialized,
  isWorkerBusy,
  runPlaywrightWorker,
  type WorkerDocumentInput,
  type WorkerDocumentOutput,
} from "./playwrightBridge.ts";
import type {
  ApplicantFetchSummary,
  DocumentRow,
  FetchAttemptResult,
  FetcherDashboardStats,
} from "./types.ts";

function getBucketName(): string {
  return process.env.SUPABASE_DOCUMENTS_BUCKET || "applicant-documents";
}

async function ensureBucketExists(supabase: ReturnType<typeof getSupabaseServerClient>, bucket: string) {
  const { data: buckets } = await supabase.storage.listBuckets();
  if (!buckets?.some((b) => b.name === bucket)) {
    await supabase.storage.createBucket(bucket, { public: false });
  }
}

export async function getFetcherDashboardData(): Promise<{
  configured: boolean;
  profileInitialized: boolean;
  workerBusy: boolean;
  stats: FetcherDashboardStats;
  applicants: ApplicantFetchSummary[];
}> {
  const profileInitialized = isChromeProfileInitialized();
  const workerBusy = isWorkerBusy();

  if (!isSupabaseConfigured()) {
    return {
      configured: false,
      profileInitialized,
      workerBusy,
      stats: {
        total_applicants: 0,
        documents_detected: 0,
        successfully_downloaded: 0,
        failed_downloads: 0,
        pending_downloads: 0,
      },
      applicants: [],
    };
  }

  const supabase = getSupabaseServerClient();
  const { data: applicantsData, error } = await supabase
    .from("applicants")
    .select(
      `
      id,
      full_name,
      interested_stream,
      source_submission_id,
      created_at,
      applicant_documents (*)
    `
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    throw new Error(`Failed loading fetcher status: ${error.message}`);
  }

  const applicants: ApplicantFetchSummary[] = (applicantsData ?? []).map((a) => ({
    applicant_id: a.id,
    full_name: a.full_name,
    interested_stream: a.interested_stream,
    source_submission_id: a.source_submission_id,
    documents: (a.applicant_documents ?? []) as DocumentRow[],
  }));

  let documentsDetected = 0;
  let downloaded = 0;
  let failed = 0;
  let pending = 0;

  for (const a of applicants) {
    for (const d of a.documents) {
      documentsDetected++;
      if (d.fetch_status === "downloaded") downloaded++;
      else if (d.fetch_status === "pending_fetch" || d.fetch_status === "downloading") pending++;
      else failed++;
    }
  }

  return {
    configured: true,
    profileInitialized,
    workerBusy,
    stats: {
      total_applicants: applicants.length,
      documents_detected: documentsDetected,
      successfully_downloaded: downloaded,
      failed_downloads: failed,
      pending_downloads: pending,
    },
    applicants,
  };
}

export async function getFetchHistory(limit = 100) {
  if (!isSupabaseConfigured()) {
    return { configured: false, logs: [] };
  }
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("fetch_logs")
    .select(
      `
      id,
      document_id,
      applicant_id,
      attempt_number,
      status,
      error_code,
      error_message,
      duration_ms,
      created_at,
      applicants ( full_name ),
      applicant_documents ( category, original_filename, storage_path, file_size_bytes )
    `
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    if (error.code === "PGRST205" || error.message.includes("fetch_logs")) {
      throw new Error(
        "Fetcher schema not applied yet: run supabase/migrations/002_fetcher_schema.sql in your Supabase SQL Editor."
      );
    }
    throw new Error(`Failed loading fetch history: ${error.message}`);
  }
  return { configured: true, logs: data ?? [] };
}

export async function launchChromeSignIn(): Promise<{ authenticated: boolean }> {
  const res = await runPlaywrightWorker({ mode: "auth", authTimeoutSec: 180 });
  return { authenticated: Boolean(res.authenticated) };
}

function createWorkerDriveAdapter(
  docByFileId: Map<string, WorkerDocumentOutput>
): DriveClientAdapter {
  function requireResult(fileId: string): WorkerDocumentOutput {
    const res = docByFileId.get(fileId);
    if (!res) {
      throw new DriveFetchError("Missing worker result for Drive file", 500);
    }
    if (!res.ok) {
      throw new DriveFetchError(res.error_message || "Chrome download failed", res.status_code ?? 500);
    }
    return res;
  }

  return {
    async getMetadata(fileId) {
      const res = requireResult(fileId);
      return {
        name: res.filename || fileId,
        mimeType: res.mime_type || "application/octet-stream",
        sizeBytes: res.size_bytes ?? 0,
      };
    },
    async downloadBytes(fileId) {
      const res = requireResult(fileId);
      if (!res.local_path || !fs.existsSync(res.local_path)) {
        throw new DriveFetchError("Downloaded temp file missing on disk", 500);
      }
      return fs.readFileSync(res.local_path);
    },
  };
}

export async function runFetchBatch(params: {
  applicantId?: string;
  documentId?: string;
  includeFailed?: boolean;
  limit?: number;
}): Promise<FetchAttemptResult[]> {
  const { applicantId, documentId, includeFailed = true, limit = 25 } = params;
  const supabase = getSupabaseServerClient();
  const bucket = getBucketName();
  await ensureBucketExists(supabase, bucket);

  let query = supabase.from("applicant_documents").select("*");
  if (documentId) {
    query = query.eq("id", documentId);
  } else {
    if (applicantId) query = query.eq("applicant_id", applicantId);
    const targetStatuses = includeFailed
      ? ["pending_fetch", "failed", "missing", "permission_denied", "invalid_reference"]
      : ["pending_fetch"];
    query = query.in("fetch_status", targetStatuses);
  }

  const { data: docs, error } = await query.limit(limit);
  if (error) throw new Error(`Failed querying documents: ${error.message}`);
  if (!docs || docs.length === 0) return [];

  const typedDocs = docs as DocumentRow[];
  const workerInputs: WorkerDocumentInput[] = [];
  const docIdToFileId = new Map<string, string>();

  for (const doc of typedDocs) {
    if (doc.fetch_status === "downloaded" && doc.storage_path) continue;
    const fileId = extractDriveFileId(doc.drive_reference);
    if (!fileId) continue;
    docIdToFileId.set(doc.id, fileId);
    workerInputs.push({
      document_id: doc.id,
      applicant_id: doc.applicant_id,
      category: doc.category,
      file_id: fileId,
      drive_reference: doc.drive_reference ?? "",
      original_filename: doc.original_filename,
    });
  }

  const workerResults =
    workerInputs.length > 0
      ? (await runPlaywrightWorker({ mode: "fetch", documents: workerInputs })).results ?? {}
      : {};

  const storageAdapter: StorageAdapter = {
    async exists(b, path) {
      const folder = path.split("/").slice(0, -1).join("/");
      const filename = path.split("/").pop() ?? "";
      const { data } = await supabase.storage.from(b).list(folder, { search: filename });
      return Boolean(data?.some((item) => item.name === filename));
    },
    async upload(b, path, data, contentType) {
      const { error: upErr } = await supabase.storage
        .from(b)
        .upload(path, data, { contentType, upsert: false });
      if (upErr) throw new Error(`Supabase Storage upload failed: ${upErr.message}`);
    },
  };

  const repoAdapter: DocumentRepoAdapter = {
    async updateDocument(id, patch) {
      const { error: updErr } = await supabase
        .from("applicant_documents")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (updErr) {
        throw new Error(`Failed updating applicant_documents (${updErr.message}). Ensure 002_fetcher_schema.sql is applied.`);
      }
    },
    async logAttempt(entry) {
      const { error: logErr } = await supabase.from("fetch_logs").insert(entry);
      if (logErr) {
        throw new Error(`Failed writing fetch_logs (${logErr.message}). Ensure 002_fetcher_schema.sql is applied.`);
      }
    },
  };

  const results: FetchAttemptResult[] = [];
  for (const doc of typedDocs) {
    const fileId = docIdToFileId.get(doc.id);
    const docMap = new Map<string, WorkerDocumentOutput>();
    if (fileId && workerResults[doc.id]) {
      docMap.set(fileId, workerResults[doc.id]);
    }

    const result = await fetchSingleDocument({
      doc,
      bucket,
      drive: createWorkerDriveAdapter(docMap),
      storage: storageAdapter,
      repo: repoAdapter,
      maxRetries: 1,
      retryDelayMs: 0,
    });
    results.push(result);
  }
  return results;
}
