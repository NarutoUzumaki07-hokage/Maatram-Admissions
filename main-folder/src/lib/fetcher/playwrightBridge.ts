import { spawn } from "child_process";
import fs from "fs";
import path from "path";

export interface WorkerDocumentInput {
  document_id: string;
  applicant_id: string;
  category: string;
  file_id: string;
  drive_reference: string;
  original_filename: string | null;
}

export interface WorkerDocumentOutput {
  ok: boolean;
  local_path?: string;
  filename?: string;
  mime_type?: string;
  size_bytes?: number;
  status_code?: number;
  error_code?: string;
  error_message?: string;
  attempts?: number;
  duration_ms?: number;
}

export interface WorkerResponse {
  ok: boolean;
  authenticated?: boolean;
  profile_dir?: string;
  error?: string;
  results?: Record<string, WorkerDocumentOutput>;
}

let workerActive = false;

export function isWorkerBusy(): boolean {
  return workerActive;
}

export function getChromeProfileDir(): string {
  const configured = process.env.FETCHER_CHROME_PROFILE_DIR || ".chrome-profile";
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), configured);
}

export function getDownloadsDir(): string {
  const configured = process.env.FETCHER_DOWNLOADS_DIR || "downloads";
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), configured);
}

export function isChromeProfileInitialized(): boolean {
  const dir = getChromeProfileDir();
  return fs.existsSync(path.join(dir, "Default"));
}

export async function runPlaywrightWorker(params: {
  mode: "auth" | "fetch";
  documents?: WorkerDocumentInput[];
  maxRetries?: number;
  authTimeoutSec?: number;
}): Promise<WorkerResponse> {
  if (workerActive) {
    throw new Error("A Chrome Fetcher worker is already running. Wait for it to finish.");
  }

  workerActive = true;
  const pythonBin = process.env.FETCHER_PYTHON_BIN || "python";
  const scriptPath = path.join(/*turbopackIgnore: true*/ process.cwd(), "workers", "drive_fetcher.py");
  const headless = process.env.FETCHER_HEADLESS === "true";

  const payload = {
    mode: params.mode,
    profile_dir: getChromeProfileDir(),
    download_dir: getDownloadsDir(),
    headless,
    max_retries: params.maxRetries ?? 3,
    auth_timeout_sec: params.authTimeoutSec ?? 180,
    documents: params.documents ?? [],
  };

  try {
    return await new Promise<WorkerResponse>((resolve, reject) => {
      const child = spawn(/*turbopackIgnore: true*/ pythonBin, [scriptPath], {
        cwd: process.cwd(),
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: false,
      });

      let stdout = "";
      let stderr = "";

      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString("utf8");
      });
      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString("utf8");
      });
      child.on("error", (err) => {
        reject(new Error(`Failed to start Python Playwright worker: ${err.message}`));
      });
      child.on("close", (code) => {
        const trimmed = stdout.trim();
        const lastLine = trimmed.split(/\r?\n/).pop() ?? "";
        try {
          const parsed = JSON.parse(lastLine) as WorkerResponse;
          if (!parsed.ok) {
            reject(new Error(parsed.error || stderr.trim() || `Worker failed (exit ${code})`));
            return;
          }
          resolve(parsed);
        } catch {
          reject(
            new Error(
              `Invalid worker output (exit ${code}): ${stderr.trim() || trimmed || "no output"}`
            )
          );
        }
      });

      child.stdin.write(JSON.stringify(payload));
      child.stdin.end();
    });
  } finally {
    workerActive = false;
  }
}

export function cleanupTempFiles(paths: string[]): void {
  for (const p of paths) {
    try {
      if (p && fs.existsSync(p)) fs.unlinkSync(p);
    } catch {
      // Best-effort temp cleanup
    }
  }
}
