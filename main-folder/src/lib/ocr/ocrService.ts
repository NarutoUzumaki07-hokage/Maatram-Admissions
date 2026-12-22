import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import type { TrackingStatus } from "../fetcher/documentTracker.ts";
import {
  getPreprocessorOutputDir,
  type PreprocessorItem,
} from "../preprocessor/preprocessorService.ts";

export interface OcrPageItem {
  key: string;
  doc_id: string;
  applicant_id: string | null;
  source_file_reference: string;
  page_number: number;
  cleaned_image_path: string;
  processing_status: TrackingStatus;
  engine: string;
  average_confidence: number | null;
  detection_count: number;
  low_confidence_count: number;
  relative_raw_json_path: string | null;
  attempts: number;
  last_updated_at: string | null;
  duration_ms: number | null;
  errors: string[];
  layout_label?: string;
  review_decision?: "approved" | "flagged";
  reviewed_at?: string;
}

export interface OcrCheckpoint {
  complete: boolean;
  needs_manual_review: boolean;
  total_pages: number;
  completed_count: number;
  pending_count: number;
  failed_count: number;
  needs_review_count: number;
  low_confidence_pages: number;
  last_run_at: string | null;
}

export interface OcrState {
  output_dir: string;
  checkpoint: OcrCheckpoint;
  items: OcrPageItem[];
}

export function getOcrOutputDir(): string {
  const configured = process.env.OCR_OUTPUT_DIR || "ocr_results";
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), configured);
}

export function getOcrCheckpointPath(): string {
  return path.join(/*turbopackIgnore: true*/ process.cwd(), ".ocr-checkpoint.json");
}

export function loadOcrCheckpoint(): { last_run_at: string | null; items: OcrPageItem[] } | null {
  const cpPath = getOcrCheckpointPath();
  if (!fs.existsSync(cpPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(cpPath, "utf8"));
  } catch {
    return null;
  }
}

export function saveOcrCheckpoint(state: { last_run_at: string | null; items: OcrPageItem[] }): void {
  fs.writeFileSync(getOcrCheckpointPath(), JSON.stringify(state, null, 2), "utf8");
}

export function clearOcrCheckpoint(): void {
  const cpPath = getOcrCheckpointPath();
  if (fs.existsSync(cpPath)) fs.unlinkSync(cpPath);
}

export function syncOcrItems(
  prepItems: PreprocessorItem[],
  previousItems: OcrPageItem[] = []
): OcrPageItem[] {
  const prevByKey = new Map(previousItems.map((i) => [i.key, i]));
  const items: OcrPageItem[] = [];

  for (const doc of prepItems) {
    if (doc.processing_status !== "Completed") continue;
    for (const page of doc.pages) {
      if (page.readability_status !== "READABLE") continue;
      const key = `${doc.doc_id}::p${page.page_number}`;
      const existing = prevByKey.get(key);
      if (existing) {
        items.push(existing);
      } else {
        items.push({
          key,
          doc_id: doc.doc_id,
          applicant_id: doc.applicant_id,
          source_file_reference: doc.original_filename,
          page_number: page.page_number,
          cleaned_image_path: page.relative_image_path,
          processing_status: "Pending",
          engine: "rapidocr-paddleocr",
          average_confidence: null,
          detection_count: 0,
          low_confidence_count: 0,
          relative_raw_json_path: null,
          attempts: 0,
          last_updated_at: null,
          duration_ms: null,
          errors: [],
        });
      }
    }
  }
  return items;
}

export function computeOcrCheckpoint(items: OcrPageItem[], lastRunAt: string | null): OcrCheckpoint {
  let completed = 0;
  let pending = 0;
  let failed = 0;
  let needsReview = 0;
  let lowConfPages = 0;

  for (const item of items) {
    if (item.processing_status === "Completed") completed++;
    else if (item.processing_status === "Pending" || item.processing_status === "In Progress") pending++;
    else if (item.processing_status === "Failed") failed++;
    else if (item.processing_status === "Needs Review") needsReview++;

    if (item.low_confidence_count > 0) lowConfPages++;
  }

  return {
    complete: items.length > 0 && pending === 0,
    needs_manual_review: failed > 0 || needsReview > 0 || lowConfPages > 0,
    total_pages: items.length,
    completed_count: completed,
    pending_count: pending,
    failed_count: failed,
    needs_review_count: needsReview,
    low_confidence_pages: lowConfPages,
    last_run_at: lastRunAt,
  };
}

interface WorkerOcrResult {
  ok: boolean;
  error?: string;
  raw_json_path?: string;
  average_confidence?: number;
  detection_count?: number;
  low_confidence_count?: number;
  duration_ms?: number;
}

export function applyOcrResults(
  items: OcrPageItem[],
  results: Record<string, WorkerOcrResult>,
  ocrOutputDir: string,
  now: string
): OcrPageItem[] {
  return items.map((item) => {
    const res = results[item.key];
    if (!res) return item;

    const attempts = item.attempts + 1;
    if (!res.ok) {
      const errMsg = res.error || "OCR failed";
      return {
        ...item,
        processing_status: "Failed",
        attempts,
        last_updated_at: now,
        duration_ms: res.duration_ms ?? 0,
        errors: [...item.errors, errMsg],
      };
    }

    const lowCount = res.low_confidence_count ?? 0;
    const relJson = res.raw_json_path
      ? path.relative(ocrOutputDir, res.raw_json_path).replace(/\\/g, "/")
      : null;

    return {
      ...item,
      processing_status: lowCount > 0 ? "Needs Review" : "Completed",
      average_confidence: res.average_confidence ?? 0,
      detection_count: res.detection_count ?? 0,
      low_confidence_count: lowCount,
      relative_raw_json_path: relJson,
      attempts,
      last_updated_at: now,
      duration_ms: res.duration_ms ?? 0,
    };
  });
}

let ocrBusy = false;

export async function runPythonOcr(pagesToRun: OcrPageItem[]): Promise<Record<string, WorkerOcrResult>> {
  if (ocrBusy) throw new Error("OCR worker is already running.");
  if (pagesToRun.length === 0) return {};

  ocrBusy = true;
  const pythonBin = process.env.FETCHER_PYTHON_BIN || "python";
  const scriptPath = path.join(/*turbopackIgnore: true*/ process.cwd(), "workers", "ocr_reader.py");
  const prepDir = getPreprocessorOutputDir();
  const ocrDir = getOcrOutputDir();

  const payload = {
    output_dir: ocrDir,
    low_conf_threshold: Number(process.env.OCR_LOW_CONF_THRESHOLD || 80),
    pages: pagesToRun.map((p) => ({
      doc_id: p.doc_id,
      applicant_id: p.applicant_id,
      source_file_reference: p.source_file_reference,
      page_number: p.page_number,
      image_path: path.join(prepDir, p.cleaned_image_path),
    })),
  };

  try {
    return await new Promise<Record<string, WorkerOcrResult>>((resolve, reject) => {
      const child = spawn(/*turbopackIgnore: true*/ pythonBin, [scriptPath], {
        cwd: process.cwd(),
        stdio: ["pipe", "pipe", "pipe"],
      });

      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (c: Buffer) => (stdout += c.toString("utf8")));
      child.stderr.on("data", (c: Buffer) => (stderr += c.toString("utf8")));
      child.on("error", (err) => reject(new Error(`Failed to launch OCR worker: ${err.message}`)));
      child.on("close", (code) => {
        const lastLine = stdout.trim().split(/\r?\n/).pop() ?? "";
        try {
          const parsed = JSON.parse(lastLine) as { ok: boolean; error?: string; results?: Record<string, WorkerOcrResult> };
          if (!parsed.ok) {
            reject(new Error(parsed.error || stderr.trim() || `OCR worker failed (exit ${code})`));
            return;
          }
          resolve(parsed.results ?? {});
        } catch {
          reject(new Error(`Invalid OCR worker output (exit ${code}): ${stderr.trim() || lastLine}`));
        }
      });

      child.stdin.write(JSON.stringify(payload));
      child.stdin.end();
    });
  } finally {
    ocrBusy = false;
  }
}
