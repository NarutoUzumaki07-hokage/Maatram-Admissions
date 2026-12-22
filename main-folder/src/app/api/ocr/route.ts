import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { loadPreprocessorCheckpoint } from "@/lib/preprocessor/preprocessorService";
import { classifyDocumentLayout } from "@/lib/ocr/conditionEngine";
import {
  applyOcrResults,
  clearOcrCheckpoint,
  computeOcrCheckpoint,
  getOcrOutputDir,
  loadOcrCheckpoint,
  runPythonOcr,
  saveOcrCheckpoint,
  syncOcrItems,
  type OcrPageItem,
  type OcrState,
} from "@/lib/ocr/ocrService";

const actionSchema = z.object({
  action: z.enum(["process", "resume", "retry", "reset", "decide"]).default("resume"),
  key: z.string().optional(),
  decision: z.enum(["approved", "flagged"]).optional(),
});

function enrichWithLayoutLabels(items: OcrPageItem[]): OcrPageItem[] {
  const ocrDir = getOcrOutputDir();
  const prep = loadPreprocessorCheckpoint();
  return items.map((item) => {
    if (item.layout_label || !item.relative_raw_json_path) return item;
    const rawPath = path.join(/*turbopackIgnore: true*/ ocrDir, item.relative_raw_json_path);
    if (!fs.existsSync(rawPath)) return item;
    try {
      const raw = JSON.parse(fs.readFileSync(rawPath, "utf8"));
      const prepPage = prep?.items.find((p) => p.doc_id === item.doc_id)?.pages.find((pg) => pg.page_number === item.page_number);
      const layout = classifyDocumentLayout(raw.full_text ?? "", prepPage?.layout_features);
      return { ...item, layout_label: layout.label };
    } catch {
      return item;
    }
  });
}

function buildState(): OcrState {
  const prep = loadPreprocessorCheckpoint();
  const saved = loadOcrCheckpoint();
  const items = enrichWithLayoutLabels(syncOcrItems(prep?.items ?? [], saved?.items ?? []));
  return {
    output_dir: getOcrOutputDir(),
    checkpoint: computeOcrCheckpoint(items, saved?.last_run_at ?? null),
    items,
  };
}

export async function GET() {
  try {
    return NextResponse.json(buildState());
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load OCR state.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid OCR action." }, { status: 400 });
    }

    if (parsed.data.action === "reset") {
      clearOcrCheckpoint();
      return NextResponse.json(buildState());
    }

    if (parsed.data.action === "decide") {
      const { key, decision } = parsed.data;
      if (!key || !decision) {
        return NextResponse.json({ error: "Missing key or decision." }, { status: 400 });
      }
      const saved = loadOcrCheckpoint();
      const prep = loadPreprocessorCheckpoint();
      const items = syncOcrItems(prep?.items ?? [], saved?.items ?? []);
      const now = new Date().toISOString();
      const updated = items.map((i) =>
        i.key === key
          ? {
              ...i,
              review_decision: decision,
              reviewed_at: now,
              processing_status: (decision === "approved" ? "Completed" : "Needs Review") as typeof i.processing_status,
            }
          : i
      );
      saveOcrCheckpoint({ last_run_at: saved?.last_run_at ?? now, items: updated });
      return NextResponse.json({
        output_dir: getOcrOutputDir(),
        checkpoint: computeOcrCheckpoint(updated, saved?.last_run_at ?? now),
        items: updated,
      } satisfies OcrState);
    }

    const prep = loadPreprocessorCheckpoint();
    const saved = loadOcrCheckpoint();
    const items = syncOcrItems(prep?.items ?? [], saved?.items ?? []);

    const targetPages = items.filter((i) => {
      if (parsed.data.action === "process") return true;
      if (parsed.data.action === "retry") {
        return i.processing_status === "Failed" || i.processing_status === "Needs Review" || i.processing_status === "Pending";
      }
      return i.processing_status === "Pending" || i.processing_status === "In Progress" || i.processing_status === "Failed";
    });

    const ocrDir = getOcrOutputDir();
    const results = await runPythonOcr(targetPages);
    const now = new Date().toISOString();
    const updated = enrichWithLayoutLabels(applyOcrResults(items, results, ocrDir, now));
    saveOcrCheckpoint({ last_run_at: now, items: updated });

    return NextResponse.json({
      output_dir: ocrDir,
      checkpoint: computeOcrCheckpoint(updated, now),
      items: updated,
    } satisfies OcrState);
  } catch (err) {
    const message = err instanceof Error ? err.message : "OCR processing failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
