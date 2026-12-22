import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import type { TrackedDocumentItem, TrackingStatus } from "@/lib/fetcher/documentTracker";

export type ReadabilityVerdict = "READABLE" | "UNREADABLE" | "PENDING";

export interface LayoutFeatures {
  aspect_ratio: number;
  table_line_density: number;
  qr_detected: boolean;
  layout_hint: "tabular_marksheet" | "id_card" | "certificate_portrait";
}

export interface PreprocessedPage {
  page_number: number;
  relative_image_path: string;
  original_width: number;
  original_height: number;
  output_width: number;
  output_height: number;
  blur_variance: number;
  readability_status: "READABLE" | "UNREADABLE";
  readability_reasons: string[];
  layout_features?: LayoutFeatures;
}

export interface PreprocessorItem {
  doc_id: string;
  applicant_id: string | null;
  applicant_name: string;
  original_filename: string;
  source_path: string;
  processing_status: TrackingStatus;
  readability_verdict: ReadabilityVerdict;
  page_count: number;
  attempts: number;
  last_updated_at: string | null;
  duration_ms: number | null;
  errors: string[];
  pages: PreprocessedPage[];
}

export interface OcrQueueEntry {
  applicant_id: string | null;
  source_file_reference: string;
  cleaned_image_path: string;
  page_number: number;
  readability_status: "READABLE";
}

export interface PreprocessorCheckpoint {
  complete: boolean;
  needs_manual_review: boolean;
  total_items: number;
  completed_count: number;
  pending_count: number;
  in_progress_count: number;
  failed_count: number;
  needs_review_count: number;
  readable_pages_count: number;
  unreadable_pages_count: number;
  last_run_at: string | null;
}

export interface PreprocessorState {
  output_dir: string;
  checkpoint: PreprocessorCheckpoint;
  items: PreprocessorItem[];
  ocr_queue: OcrQueueEntry[];
}

export function getPreprocessorOutputDir(): string {
  const configured = process.env.PREPROCESSOR_OUTPUT_DIR || "preprocessed";
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), configured);
}

export function getPreprocessorCheckpointPath(): string {
  return path.join(/*turbopackIgnore: true*/ process.cwd(), ".preprocessor-checkpoint.json");
}

export function loadPreprocessorCheckpoint(): { last_run_at: string | null; items: PreprocessorItem[] } | null {
  const cpPath = getPreprocessorCheckpointPath();
  if (!fs.existsSync(cpPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(cpPath, "utf8"));
  } catch {
    return null;
  }
}

export function savePreprocessorCheckpoint(state: { last_run_at: string | null; items: PreprocessorItem[] }): void {
  fs.writeFileSync(getPreprocessorCheckpointPath(), JSON.stringify(state, null, 2), "utf8");
}

export function clearPreprocessorCheckpoint(): void {
  const cpPath = getPreprocessorCheckpointPath();
  if (fs.existsSync(cpPath)) fs.unlinkSync(cpPath);
}

export function syncPreprocessorItems(
  fetchedItems: TrackedDocumentItem[],
  previousItems: PreprocessorItem[] = []
): PreprocessorItem[] {
  const prevById = new Map(previousItems.map((i) => [i.doc_id, i]));
  const eligible = fetchedItems.filter(
    (f) => f.processing_status === "Completed" && f.availability_status === "Available" && Boolean(f.source_path)
  );

  return eligible.map((f) => {
    const existing = prevById.get(f.id);
    if (existing) return existing;
    return {
      doc_id: f.id,
      applicant_id: f.applicant_id,
      applicant_name: f.applicant_name,
      original_filename: f.original_filename,
      source_path: f.source_path!,
      processing_status: "Pending",
      readability_verdict: "PENDING",
      page_count: 0,
      attempts: 0,
      last_updated_at: null,
      duration_ms: null,
      errors: [],
      pages: [],
    };
  });
}

export function buildOcrQueue(items: PreprocessorItem[]): OcrQueueEntry[] {
  const queue: OcrQueueEntry[] = [];
  for (const item of items) {
    if (item.processing_status !== "Completed") continue;
    for (const page of item.pages) {
      if (page.readability_status !== "READABLE") continue;
      queue.push({
        applicant_id: item.applicant_id,
        source_file_reference: item.original_filename,
        cleaned_image_path: page.relative_image_path,
        page_number: page.page_number,
        readability_status: "READABLE",
      });
    }
  }
  return queue;
}

export function computePreprocessorCheckpoint(
  items: PreprocessorItem[],
  lastRunAt: string | null
): PreprocessorCheckpoint {
  let completed = 0;
  let pending = 0;
  let inProgress = 0;
  let failed = 0;
  let needsReview = 0;
  let readablePages = 0;
  let unreadablePages = 0;

  for (const item of items) {
    if (item.processing_status === "Completed") completed++;
    else if (item.processing_status === "Pending") pending++;
    else if (item.processing_status === "In Progress") inProgress++;
    else if (item.processing_status === "Failed") failed++;
    else if (item.processing_status === "Needs Review") needsReview++;

    for (const p of item.pages) {
      if (p.readability_status === "READABLE") readablePages++;
      else unreadablePages++;
    }
  }

  return {
    complete: items.length > 0 && pending === 0 && inProgress === 0,
    needs_manual_review: failed > 0 || needsReview > 0 || unreadablePages > 0,
    total_items: items.length,
    completed_count: completed,
    pending_count: pending,
    in_progress_count: inProgress,
    failed_count: failed,
    needs_review_count: needsReview,
    readable_pages_count: readablePages,
    unreadable_pages_count: unreadablePages,
    last_run_at: lastRunAt,
  };
}

interface WorkerPageOutput {
  page_number: number;
  cleaned_image_path: string;
  original_width: number;
  original_height: number;
  output_width: number;
  output_height: number;
  blur_variance: number;
  readability_status: "READABLE" | "UNREADABLE";
  readability_reasons: string[];
  layout_features?: LayoutFeatures;
}

interface WorkerDocResult {
  ok: boolean;
  error?: string;
  pages: WorkerPageOutput[];
  page_count: number;
  readability_verdict: "READABLE" | "UNREADABLE";
  duration_ms: number;
}

export function applyWorkerResults(
  items: PreprocessorItem[],
  results: Record<string, WorkerDocResult>,
  outputDir: string,
  now: string
): PreprocessorItem[] {
  return items.map((item) => {
    const res = results[item.doc_id];
    if (!res) return item;

    const attempts = item.attempts + 1;
    if (!res.ok) {
      const errMsg = res.error || "Preprocessing failed";
      return {
        ...item,
        processing_status: "Failed",
        readability_verdict: "UNREADABLE",
        attempts,
        last_updated_at: now,
        duration_ms: res.duration_ms ?? 0,
        errors: [...item.errors, errMsg],
      };
    }

    const pages: PreprocessedPage[] = (res.pages ?? []).map((p) => ({
      page_number: p.page_number,
      relative_image_path: path.relative(outputDir, p.cleaned_image_path).replace(/\\/g, "/"),
      original_width: p.original_width,
      original_height: p.original_height,
      output_width: p.output_width,
      output_height: p.output_height,
      blur_variance: p.blur_variance,
      readability_status: p.readability_status,
      readability_reasons: p.readability_reasons ?? [],
      layout_features: p.layout_features,
    }));

    const hasUnreadable = res.readability_verdict === "UNREADABLE" || pages.some((p) => p.readability_status === "UNREADABLE");
    const unreadableReasons = pages.flatMap((p) => p.readability_reasons);

    return {
      ...item,
      processing_status: hasUnreadable ? "Needs Review" : "Completed",
      readability_verdict: hasUnreadable ? "UNREADABLE" : "READABLE",
      page_count: res.page_count,
      attempts,
      last_updated_at: now,
      duration_ms: res.duration_ms,
      errors: hasUnreadable ? [...item.errors, ...unreadableReasons] : item.errors,
      pages,
    };
  });
}

let preprocessorBusy = false;

export async function runPythonPreprocessor(itemsToRun: PreprocessorItem[]): Promise<Record<string, WorkerDocResult>> {
  if (preprocessorBusy) {
    throw new Error("Preprocessor worker is already running.");
  }
  if (itemsToRun.length === 0) return {};

  preprocessorBusy = true;
  const pythonBin = process.env.FETCHER_PYTHON_BIN || "python";
  const scriptPath = path.join(/*turbopackIgnore: true*/ process.cwd(), "workers", "preprocessor.py");
  const outputDir = getPreprocessorOutputDir();

  const payload = {
    output_dir: outputDir,
    target_width: Number(process.env.PREPROCESSOR_TARGET_WIDTH || 1600),
    min_blur_var: Number(process.env.PREPROCESSOR_MIN_BLUR_VAR || 45),
    min_width: Number(process.env.PREPROCESSOR_MIN_WIDTH || 400),
    min_height: Number(process.env.PREPROCESSOR_MIN_HEIGHT || 300),
    pdf_dpi: Number(process.env.PREPROCESSOR_PDF_DPI || 200),
    documents: itemsToRun.map((i) => ({
      doc_id: i.doc_id,
      applicant_id: i.applicant_id,
      source_path: i.source_path,
    })),
  };

  try {
    return await new Promise<Record<string, WorkerDocResult>>((resolve, reject) => {
      const child = spawn(/*turbopackIgnore: true*/ pythonBin, [scriptPath], {
        cwd: process.cwd(),
        stdio: ["pipe", "pipe", "pipe"],
      });

      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (c: Buffer) => (stdout += c.toString("utf8")));
      child.stderr.on("data", (c: Buffer) => (stderr += c.toString("utf8")));
      child.on("error", (err) => reject(new Error(`Failed to launch preprocessor: ${err.message}`)));
      child.on("close", (code) => {
        const lastLine = stdout.trim().split(/\r?\n/).pop() ?? "";
        try {
          const parsed = JSON.parse(lastLine) as { ok: boolean; error?: string; results?: Record<string, WorkerDocResult> };
          if (!parsed.ok) {
            reject(new Error(parsed.error || stderr.trim() || `Preprocessor failed (exit ${code})`));
            return;
          }
          resolve(parsed.results ?? {});
        } catch {
          reject(new Error(`Invalid preprocessor output (exit ${code}): ${stderr.trim() || lastLine}`));
        }
      });

      child.stdin.write(JSON.stringify(payload));
      child.stdin.end();
    });
  } finally {
    preprocessorBusy = false;
  }
}
