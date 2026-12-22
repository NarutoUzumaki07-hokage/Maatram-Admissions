import { NextResponse } from "next/server";
import { z } from "zod";
import { loadOcrCheckpoint } from "@/lib/ocr/ocrService";
import {
  clearParserCheckpoint,
  computeParserCheckpoint,
  getParserOutputDir,
  loadParserCheckpoint,
  runParserOverOcrOutputs,
} from "@/lib/parser/parserService";
import { loadMappedApplicantsById } from "@/lib/scorer/scorerRunner";

const actionSchema = z.object({
  action: z.enum(["run", "reset"]).default("run"),
});

export async function GET() {
  try {
    const saved = loadParserCheckpoint();
    if (saved) return NextResponse.json(saved);
    return NextResponse.json({
      output_dir: getParserOutputDir(),
      checkpoint: computeParserCheckpoint([], null),
      documents: [],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load parser state.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid parser action." }, { status: 400 });
    }

    if (parsed.data.action === "reset") {
      clearParserCheckpoint();
      return NextResponse.json({
        output_dir: getParserOutputDir(),
        checkpoint: computeParserCheckpoint([], null),
        documents: [],
      });
    }

    const ocrCp = loadOcrCheckpoint();
    const applicantMap = await loadMappedApplicantsById();
    const state = runParserOverOcrOutputs(ocrCp?.items ?? [], applicantMap);
    return NextResponse.json(state);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Parser & Validator failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
