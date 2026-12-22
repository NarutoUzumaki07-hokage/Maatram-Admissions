import { NextResponse } from "next/server";
import { z } from "zod";
import { clearScorerCheckpoint, computeScorerSummary, type ScorerState } from "@/lib/scorer/scorerService";
import { ensureScorerState, runPipelineScorer } from "@/lib/scorer/scorerRunner";

const actionSchema = z.object({
  action: z.enum(["run", "reset"]).default("run"),
});

export async function GET() {
  try {
    return NextResponse.json(await ensureScorerState());
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed loading scorer state.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid scorer action." }, { status: 400 });
    }
    if (parsed.data.action === "reset") {
      clearScorerCheckpoint();
      return NextResponse.json({ summary: computeScorerSummary([], null), reports: [] } satisfies ScorerState);
    }
    return NextResponse.json(await runPipelineScorer());
  } catch (err) {
    const message = err instanceof Error ? err.message : "Scorer failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
