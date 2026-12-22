import fs from "fs";
import path from "path";

export type TrackingStatus = "Pending" | "In Progress" | "Completed" | "Failed" | "Needs Review";

export type AvailabilityStatus =
  | "Available"
  | "Missing PDF"
  | "Missing Image"
  | "Missing Reference"
  | "Unsupported or Unreadable";

export interface TrackedDocumentItem {
  id: string;
  applicant_id: string | null;
  applicant_name: string;
  original_filename: string;
  file_format: string;
  file_size_bytes: number | null;
  availability_status: AvailabilityStatus;
  processing_status: TrackingStatus;
  attempts: number;
  last_updated_at: string | null;
  errors: string[];
  failure_reason: string | null;
  missing_flag: boolean;
  source_path: string | null;
}

export interface TrackingCheckpoint {
  status: TrackingStatus;
  complete: boolean;
  needs_manual_review: boolean;
  total_items: number;
  completed_count: number;
  pending_count: number;
  in_progress_count: number;
  failed_count: number;
  needs_review_count: number;
  missing_flagged_count: number;
  last_run_at: string | null;
}

export interface TrackingState {
  source_dir: string;
  checkpoint: TrackingCheckpoint;
  items: TrackedDocumentItem[];
}

export interface ApplicantInput {
  id: string;
  full_name: string;
  applicant_documents?: Array<{
    id: string;
    category: string;
    original_filename: string | null;
    drive_reference: string | null;
  }>;
}

const SUPPORTED_EXTENSIONS = new Set([".pdf", ".png", ".jpg", ".jpeg", ".webp"]);
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

const IGNORED_ROOT_FILES = new Set([
  ".env",
  ".env.example",
  ".env.local",
  ".gitignore",
  ".fetched-docs-checkpoint.json",
  "agents.md",
  "readme.md",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "tsconfig.tsbuildinfo",
  "eslint.config.mjs",
  "next.config.ts",
  "next-env.d.ts",
]);

export function getRootDocumentSourceDir(): string {
  const configured = process.env.LOCAL_DOCUMENTS_SOURCE_DIR;
  return configured ? path.resolve(/*turbopackIgnore: true*/ configured) : process.cwd();
}

export function getCheckpointFilePath(): string {
  return path.join(/*turbopackIgnore: true*/ process.cwd(), ".fetched-docs-checkpoint.json");
}

function checkMagicBytesReadable(filePath: string, ext: string): { readable: boolean; reason?: string } {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
    if (bytesRead === 0) {
      return { readable: false, reason: "File is empty (0 bytes)" };
    }
    if (ext === ".pdf" && !buf.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
      return { readable: false, reason: "Invalid or corrupted PDF header" };
    }
    if (ext === ".png" && !buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) {
      return { readable: false, reason: "Invalid or corrupted PNG header" };
    }
    if ((ext === ".jpg" || ext === ".jpeg") && !(buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) {
      return { readable: false, reason: "Invalid or corrupted JPEG header" };
    }
    if (
      ext === ".webp" &&
      !(buf.subarray(0, 4).equals(Buffer.from("RIFF")) && buf.subarray(8, 12).equals(Buffer.from("WEBP")))
    ) {
      return { readable: false, reason: "Invalid or corrupted WEBP header" };
    }
    return { readable: true };
  } catch (err) {
    return { readable: false, reason: err instanceof Error ? err.message : "File is unreadable" };
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
}

export function inspectLocalDocumentFile(filePath: string): {
  original_filename: string;
  file_format: string;
  file_size_bytes: number | null;
  availability_status: AvailabilityStatus;
  error: string | null;
} {
  const filename = path.basename(filePath);
  const ext = path.extname(filename).toLowerCase();
  const format = ext ? ext.slice(1).toUpperCase() : "UNKNOWN";

  if (!fs.existsSync(filePath)) {
    const missingStatus: AvailabilityStatus =
      ext === ".pdf" ? "Missing PDF" : IMAGE_EXTENSIONS.has(ext) ? "Missing Image" : "Missing Reference";
    return {
      original_filename: filename,
      file_format: format,
      file_size_bytes: null,
      availability_status: missingStatus,
      error: `Expected file '${filename}' not found in source directory`,
    };
  }

  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    return {
      original_filename: filename,
      file_format: format,
      file_size_bytes: null,
      availability_status: "Unsupported or Unreadable",
      error: `'${filename}' is not a regular file`,
    };
  }

  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    return {
      original_filename: filename,
      file_format: format,
      file_size_bytes: stat.size,
      availability_status: "Unsupported or Unreadable",
      error: `Unsupported file format '${format}' (allowed: PDF, PNG, JPG, JPEG, WEBP)`,
    };
  }

  const readability = checkMagicBytesReadable(filePath, ext);
  if (!readability.readable) {
    return {
      original_filename: filename,
      file_format: format,
      file_size_bytes: stat.size,
      availability_status: "Unsupported or Unreadable",
      error: readability.reason ?? "File is unreadable",
    };
  }

  return {
    original_filename: filename,
    file_format: format,
    file_size_bytes: stat.size,
    availability_status: "Available",
    error: null,
  };
}

export function scanRootDocumentSource(sourceDir: string): string[] {
  if (!fs.existsSync(sourceDir)) return [];
  const entries = fs.readdirSync(sourceDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => !name.startsWith(".") && !IGNORED_ROOT_FILES.has(name.toLowerCase()))
    .sort((a, b) => a.localeCompare(b))
    .map((name) => path.join(sourceDir, name));
}

export function computeCheckpoint(items: TrackedDocumentItem[], lastRunAt: string | null): TrackingCheckpoint {
  let completed = 0;
  let pending = 0;
  let inProgress = 0;
  let failed = 0;
  let needsReview = 0;
  let missingFlagged = 0;

  for (const item of items) {
    if (item.processing_status === "Completed") completed++;
    else if (item.processing_status === "Pending") pending++;
    else if (item.processing_status === "In Progress") inProgress++;
    else if (item.processing_status === "Failed") failed++;
    else if (item.processing_status === "Needs Review") needsReview++;

    if (item.missing_flag) missingFlagged++;
  }

  const complete = items.length > 0 && pending === 0 && inProgress === 0;
  const needsManualReview = missingFlagged > 0 || failed > 0 || needsReview > 0;

  let status: TrackingStatus = "Pending";
  if (inProgress > 0) status = "In Progress";
  else if (!complete) status = "Pending";
  else if (needsManualReview) status = "Needs Review";
  else status = "Completed";

  return {
    status,
    complete,
    needs_manual_review: needsManualReview,
    total_items: items.length,
    completed_count: completed,
    pending_count: pending,
    in_progress_count: inProgress,
    failed_count: failed,
    needs_review_count: needsReview,
    missing_flagged_count: missingFlagged,
    last_run_at: lastRunAt,
  };
}

/**
 * Builds tracked items from root-folder files + Supabase applicant records
 * WITHOUT classifying any file by its filename.
 */
export function buildInitialTrackingItems(params: {
  rootFilePaths: string[];
  applicants: ApplicantInput[];
  previousItems?: TrackedDocumentItem[];
  expectedDocsPerApplicant?: number;
}): TrackedDocumentItem[] {
  const { rootFilePaths, applicants, previousItems = [], expectedDocsPerApplicant = 5 } = params;
  const prevById = new Map(previousItems.map((i) => [i.id, i]));
  const primaryApplicant = applicants[0] ?? null;

  const items: TrackedDocumentItem[] = [];

  // 1. Track every document file present in the temporary root source
  for (const filePath of rootFilePaths) {
    const filename = path.basename(filePath);
    const id = `file:${filename}`;
    const prev = prevById.get(id);
    const ext = path.extname(filename).toLowerCase();

    if (prev) {
      items.push(prev);
      continue;
    }

    items.push({
      id,
      applicant_id: primaryApplicant?.id ?? null,
      applicant_name: primaryApplicant?.full_name ?? "Unassigned Applicant",
      original_filename: filename,
      file_format: ext ? ext.slice(1).toUpperCase() : "UNKNOWN",
      file_size_bytes: fs.existsSync(filePath) ? fs.statSync(filePath).size : null,
      availability_status: "Available",
      processing_status: "Pending",
      attempts: 0,
      last_updated_at: null,
      errors: [],
      failure_reason: null,
      missing_flag: false,
      source_path: filePath,
    });
  }

  // 2. Detect missing document references per applicant (without filename classification)
  for (const applicant of applicants) {
    const refs = applicant.applicant_documents ?? [];
    for (const ref of refs) {
      const hasRef = Boolean(ref.drive_reference?.trim() || ref.original_filename?.trim());
      if (!hasRef) {
        const id = `missing-ref:${applicant.id}:${ref.id}`;
        const prev = prevById.get(id);
        items.push(
          prev ?? {
            id,
            applicant_id: applicant.id,
            applicant_name: applicant.full_name,
            original_filename: "(Missing Document Reference)",
            file_format: "NONE",
            file_size_bytes: null,
            availability_status: "Missing Reference",
            processing_status: "Pending",
            attempts: 0,
            last_updated_at: null,
            errors: ["Applicant record has an empty document reference"],
            failure_reason: "Missing document reference",
            missing_flag: true,
            source_path: null,
          }
        );
      }
    }

    const totalExpectedGap = Math.max(0, expectedDocsPerApplicant - refs.length);
    for (let idx = 1; idx <= totalExpectedGap; idx++) {
      const id = `missing-slot:${applicant.id}:${idx}`;
      const prev = prevById.get(id);
      items.push(
        prev ?? {
          id,
          applicant_id: applicant.id,
          applicant_name: applicant.full_name,
          original_filename: `(Unlinked Expected Document #${refs.length + idx})`,
          file_format: "NONE",
          file_size_bytes: null,
          availability_status: "Missing Reference",
          processing_status: "Pending",
          attempts: 0,
          last_updated_at: null,
          errors: [`Only ${refs.length} of ${expectedDocsPerApplicant} expected document references were provided`],
          failure_reason: "Missing document reference",
          missing_flag: true,
          source_path: null,
        }
      );
    }
  }

  return items;
}

export function processTrackingItems(items: TrackedDocumentItem[]): TrackedDocumentItem[] {
  const now = new Date().toISOString();

  return items.map((item) => {
    // Resume support: keep already completed items untouched
    if (item.processing_status === "Completed") {
      return item;
    }

    const attempts = item.attempts + 1;

    if (item.source_path) {
      const inspected = inspectLocalDocumentFile(item.source_path);
      if (inspected.availability_status === "Available") {
        return {
          ...item,
          original_filename: inspected.original_filename,
          file_format: inspected.file_format,
          file_size_bytes: inspected.file_size_bytes,
          availability_status: "Available",
          processing_status: "Completed",
          attempts,
          last_updated_at: now,
          failure_reason: null,
          missing_flag: false,
        };
      }

      const errMsg = inspected.error ?? "File unavailable or unreadable";
      return {
        ...item,
        original_filename: inspected.original_filename,
        file_format: inspected.file_format,
        file_size_bytes: inspected.file_size_bytes,
        availability_status: inspected.availability_status,
        processing_status: "Failed",
        attempts,
        last_updated_at: now,
        errors: [...item.errors, errMsg],
        failure_reason: errMsg,
        missing_flag: true,
      };
    }

    // Missing reference / missing file stays flagged as Needs Review even when checkpoint completes
    const errMsg = item.failure_reason ?? "Missing document reference";
    return {
      ...item,
      processing_status: "Needs Review",
      attempts,
      last_updated_at: now,
      errors: item.errors.length > 0 ? item.errors : [errMsg],
      failure_reason: errMsg,
      missing_flag: true,
    };
  });
}

export function loadCheckpointState(): { last_run_at: string | null; items: TrackedDocumentItem[] } | null {
  const cpPath = getCheckpointFilePath();
  if (!fs.existsSync(cpPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(cpPath, "utf8"));
  } catch {
    return null;
  }
}

export function saveCheckpointState(state: { last_run_at: string | null; items: TrackedDocumentItem[] }): void {
  fs.writeFileSync(getCheckpointFilePath(), JSON.stringify(state, null, 2), "utf8");
}

export function clearCheckpointState(): void {
  const cpPath = getCheckpointFilePath();
  if (fs.existsSync(cpPath)) fs.unlinkSync(cpPath);
}
