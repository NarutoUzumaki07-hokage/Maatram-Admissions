import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import {
  buildInitialTrackingItems,
  clearCheckpointState,
  computeCheckpoint,
  getRootDocumentSourceDir,
  loadCheckpointState,
  processTrackingItems,
  saveCheckpointState,
  scanRootDocumentSource,
  type ApplicantInput,
  type TrackingState,
} from "@/lib/fetcher/documentTracker";

const actionSchema = z.object({
  action: z.enum(["process", "resume", "reset"]).default("process"),
});

async function loadApplicants(): Promise<ApplicantInput[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("applicants")
    .select("id, full_name, applicant_documents(id, category, original_filename, drive_reference)")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    throw new Error(`Failed loading applicants: ${error.message}`);
  }
  return (data ?? []) as ApplicantInput[];
}

async function getCurrentTrackingState(): Promise<TrackingState> {
  const sourceDir = getRootDocumentSourceDir();
  const rootFilePaths = scanRootDocumentSource(sourceDir);
  const applicants = await loadApplicants();
  const saved = loadCheckpointState();

  const items = buildInitialTrackingItems({
    rootFilePaths,
    applicants,
    previousItems: saved?.items ?? [],
  });

  const lastRunAt = saved?.last_run_at ?? null;
  return {
    source_dir: sourceDir,
    checkpoint: computeCheckpoint(items, lastRunAt),
    items,
  };
}

export async function GET() {
  try {
    const state = await getCurrentTrackingState();
    return NextResponse.json(state);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load document tracking state.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid tracking action." }, { status: 400 });
    }

    if (parsed.data.action === "reset") {
      clearCheckpointState();
      const fresh = await getCurrentTrackingState();
      return NextResponse.json(fresh);
    }

    const sourceDir = getRootDocumentSourceDir();
    const rootFilePaths = scanRootDocumentSource(sourceDir);
    const applicants = await loadApplicants();
    const saved = loadCheckpointState();

    const initialItems = buildInitialTrackingItems({
      rootFilePaths,
      applicants,
      previousItems: saved?.items ?? [],
    });

    const processedItems = processTrackingItems(initialItems);
    const now = new Date().toISOString();
    saveCheckpointState({ last_run_at: now, items: processedItems });

    return NextResponse.json({
      source_dir: sourceDir,
      checkpoint: computeCheckpoint(processedItems, now),
      items: processedItems,
    } satisfies TrackingState);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Document tracking failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
