import { NextResponse } from "next/server";
import { z } from "zod";
import { loadCheckpointState } from "@/lib/fetcher/documentTracker";
import {
  applyWorkerResults,
  buildOcrQueue,
  clearPreprocessorCheckpoint,
  computePreprocessorCheckpoint,
  getPreprocessorOutputDir,
  loadPreprocessorCheckpoint,
  runPythonPreprocessor,
  savePreprocessorCheckpoint,
  syncPreprocessorItems,
  type PreprocessorState,
} from "@/lib/preprocessor/preprocessorService";

const actionSchema = z.object({
  action: z.enum(["process", "resume", "retry", "reset"]).default("resume"),
});

function buildState(): PreprocessorState {
  const fetched = loadCheckpointState();
  const saved = loadPreprocessorCheckpoint();
  const items = syncPreprocessorItems(fetched?.items ?? [], saved?.items ?? []);
  const lastRunAt = saved?.last_run_at ?? null;
  return {
    output_dir: getPreprocessorOutputDir(),
    checkpoint: computePreprocessorCheckpoint(items, lastRunAt),
    items,
    ocr_queue: buildOcrQueue(items),
  };
}

export async function GET() {
  try {
    return NextResponse.json(buildState());
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load preprocessor state.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid preprocessor action." }, { status: 400 });
    }

    if (parsed.data.action === "reset") {
      clearPreprocessorCheckpoint();
      return NextResponse.json(buildState());
    }

    const fetched = loadCheckpointState();
    const saved = loadPreprocessorCheckpoint();
    const items = syncPreprocessorItems(fetched?.items ?? [], saved?.items ?? []);

    const targetItems = items.filter((i) => {
      if (parsed.data.action === "process") return true;
      if (parsed.data.action === "retry") {
        return i.processing_status === "Failed" || i.processing_status === "Needs Review" || i.processing_status === "Pending";
      }
      // resume: unfinished or failed
      return i.processing_status === "Pending" || i.processing_status === "In Progress" || i.processing_status === "Failed";
    });

    const outputDir = getPreprocessorOutputDir();
    const results = await runPythonPreprocessor(targetItems);
    const now = new Date().toISOString();
    const updated = applyWorkerResults(items, results, outputDir, now);
    savePreprocessorCheckpoint({ last_run_at: now, items: updated });

    return NextResponse.json({
      output_dir: outputDir,
      checkpoint: computePreprocessorCheckpoint(updated, now),
      items: updated,
      ocr_queue: buildOcrQueue(updated),
    } satisfies PreprocessorState);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Preprocessing failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
