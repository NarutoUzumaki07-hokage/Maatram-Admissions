import crypto from "crypto";
import { extractDriveFileId } from "./driveUrlParser.ts";
import type { DocumentRow, FetchAttemptResult, FetchStatus } from "./types.ts";

export const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024; // 15 MB
export const DEFAULT_MAX_RETRIES = 3;

export interface DriveFileMetadata {
  name: string;
  mimeType: string;
  sizeBytes: number;
}

export interface DriveClientAdapter {
  getMetadata(fileId: string): Promise<DriveFileMetadata>;
  downloadBytes(fileId: string): Promise<Buffer>;
}

export interface StorageAdapter {
  exists(bucket: string, path: string): Promise<boolean>;
  upload(bucket: string, path: string, data: Buffer, contentType: string): Promise<void>;
}

export interface DocumentRepoAdapter {
  updateDocument(id: string, patch: Partial<DocumentRow>): Promise<void>;
  logAttempt(entry: {
    document_id: string;
    applicant_id: string;
    attempt_number: number;
    status: FetchStatus;
    error_code?: string | null;
    error_message?: string | null;
    duration_ms: number;
  }): Promise<void>;
}

export class DriveFetchError extends Error {
  statusCode?: number;
  constructor(message: string, statusCode?: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "document";
}

function classifyErrorStatus(err: unknown): { status: FetchStatus; retryable: boolean; code: string; message: string } {
  const statusCode =
    typeof err === "object" && err !== null && "statusCode" in err
      ? Number((err as { statusCode?: number }).statusCode)
      : typeof err === "object" && err !== null && "code" in err
      ? Number((err as { code?: number }).code)
      : undefined;

  const message = err instanceof Error ? err.message : "Unknown Drive download error";

  if (statusCode === 404) {
    return { status: "missing", retryable: false, code: "404", message: `File not found on Google Drive (${message})` };
  }
  if (statusCode === 401 || statusCode === 403) {
    return { status: "permission_denied", retryable: false, code: String(statusCode), message: `Permission denied (${message})` };
  }
  if (statusCode === 429 || (statusCode && statusCode >= 500)) {
    return { status: "failed", retryable: true, code: String(statusCode), message };
  }
  return { status: "failed", retryable: true, code: statusCode ? String(statusCode) : "ERR", message };
}

/**
 * Fetches a single applicant document from Google Drive with validation,
 * duplicate protection, retry logic, and non-overwriting storage upload.
 */
export async function fetchSingleDocument(params: {
  doc: DocumentRow;
  bucket: string;
  drive: DriveClientAdapter;
  storage: StorageAdapter;
  repo: DocumentRepoAdapter;
  maxRetries?: number;
  retryDelayMs?: number;
}): Promise<FetchAttemptResult> {
  const { doc, bucket, drive, storage, repo, maxRetries = DEFAULT_MAX_RETRIES, retryDelayMs = 250 } = params;

  // Duplicate download prevention
  if (doc.fetch_status === "downloaded" && doc.storage_path) {
    return {
      document_id: doc.id,
      applicant_id: doc.applicant_id,
      category: doc.category,
      status: "downloaded",
      skipped_duplicate: true,
      storage_path: doc.storage_path,
      file_size_bytes: doc.file_size_bytes,
      mime_type: doc.mime_type,
    };
  }

  const fileId = extractDriveFileId(doc.drive_reference);
  if (!fileId) {
    const errMsg = "Invalid or missing Google Drive file URL/ID";
    await repo.updateDocument(doc.id, {
      fetch_status: "invalid_reference",
      fetch_attempts: doc.fetch_attempts + 1,
      last_error: errMsg,
    });
    await repo.logAttempt({
      document_id: doc.id,
      applicant_id: doc.applicant_id,
      attempt_number: doc.fetch_attempts + 1,
      status: "invalid_reference",
      error_code: "INVALID_REF",
      error_message: errMsg,
      duration_ms: 0,
    });
    return {
      document_id: doc.id,
      applicant_id: doc.applicant_id,
      category: doc.category,
      status: "invalid_reference",
      error: errMsg,
    };
  }

  let attempt = 0;
  while (attempt < maxRetries) {
    attempt++;
    const attemptNumber = doc.fetch_attempts + attempt;
    const startedAt = Date.now();

    try {
      const meta = await drive.getMetadata(fileId);
      if (!ALLOWED_MIME_TYPES.has(meta.mimeType.toLowerCase())) {
        throw new DriveFetchError(`Unsupported MIME type '${meta.mimeType}'`, 415);
      }
      if (meta.sizeBytes <= 0 || meta.sizeBytes > MAX_DOCUMENT_BYTES) {
        throw new DriveFetchError(
          `Invalid file size (${meta.sizeBytes} bytes; max ${MAX_DOCUMENT_BYTES} bytes)`,
          413
        );
      }

      const bytes = await drive.downloadBytes(fileId);
      if (bytes.length === 0 || bytes.length > MAX_DOCUMENT_BYTES) {
        throw new DriveFetchError(`Downloaded file size out of range (${bytes.length} bytes)`, 413);
      }

      const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
      const safeName = sanitizeFilename(doc.original_filename || meta.name);
      const storagePath = `${doc.applicant_id}/${doc.category}/${sha256.slice(0, 12)}_${safeName}`;

      // Never overwrite existing files accidentally
      const alreadyExists = await storage.exists(bucket, storagePath);
      if (!alreadyExists) {
        await storage.upload(bucket, storagePath, bytes, meta.mimeType);
      }

      const fetchedAt = new Date().toISOString();
      await repo.updateDocument(doc.id, {
        fetch_status: "downloaded",
        storage_bucket: bucket,
        storage_path: storagePath,
        file_size_bytes: bytes.length,
        mime_type: meta.mimeType,
        sha256_hash: sha256,
        fetch_attempts: attemptNumber,
        last_error: null,
        fetched_at: fetchedAt,
      });
      await repo.logAttempt({
        document_id: doc.id,
        applicant_id: doc.applicant_id,
        attempt_number: attemptNumber,
        status: "downloaded",
        duration_ms: Date.now() - startedAt,
      });

      return {
        document_id: doc.id,
        applicant_id: doc.applicant_id,
        category: doc.category,
        status: "downloaded",
        storage_path: storagePath,
        file_size_bytes: bytes.length,
        mime_type: meta.mimeType,
      };
    } catch (err) {
      const classified = classifyErrorStatus(err);
      const isNonRetryableValidation =
        err instanceof DriveFetchError && (err.statusCode === 415 || err.statusCode === 413);
      const finalStatus: FetchStatus = isNonRetryableValidation ? "failed" : classified.status;

      await repo.logAttempt({
        document_id: doc.id,
        applicant_id: doc.applicant_id,
        attempt_number: attemptNumber,
        status: finalStatus,
        error_code: classified.code,
        error_message: classified.message,
        duration_ms: Date.now() - startedAt,
      });

      if (!classified.retryable || isNonRetryableValidation || attempt >= maxRetries) {
        await repo.updateDocument(doc.id, {
          fetch_status: finalStatus,
          fetch_attempts: attemptNumber,
          last_error: classified.message,
        });
        return {
          document_id: doc.id,
          applicant_id: doc.applicant_id,
          category: doc.category,
          status: finalStatus,
          error: classified.message,
        };
      }

      if (retryDelayMs > 0) {
        await new Promise((r) => setTimeout(r, retryDelayMs * attempt));
      }
    }
  }

  return {
    document_id: doc.id,
    applicant_id: doc.applicant_id,
    category: doc.category,
    status: "failed",
    error: "Exceeded max retries",
  };
}
