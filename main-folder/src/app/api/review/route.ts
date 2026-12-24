import { NextResponse } from "next/server";
import { z } from "zod";
import { checkAdminAuth } from "@/lib/server/adminDb";
import { fetchMockResource } from "@/lib/server/mockFeed";
import { ensureScorerState } from "@/lib/scorer/scorerRunner";
import {
  buildManualReviewQueue,
  loadReviewDecisions,
  saveReviewDecision,
} from "@/lib/review/reviewService";

const decisionSchema = z.object({
  applicant_id: z.string().min(1),
  decision: z.enum(["accept_entered", "accept_uploaded", "reject"]),
  reason: z.string().trim().min(1, "Please provide a short review reason."),
  reviewer_id: z.string().trim().min(1).default("Admin Reviewer"),
});

export async function GET(req: Request) {
  const authError = checkAdminAuth(req);
  if (authError) return authError;
  try {
    const mockQueue = await fetchMockResource<Array<{ review_status?: string }>>("review");
    if (mockQueue) {
      return NextResponse.json({
        pending_count: mockQueue.filter((q) => q.review_status === "pending").length,
        resolved_count: mockQueue.filter((q) => q.review_status === "resolved").length,
        queue: mockQueue,
      });
    }
    const scorer = await ensureScorerState();
    const decisions = loadReviewDecisions();
    const queue = buildManualReviewQueue(scorer.reports, decisions);
    return NextResponse.json({
      pending_count: queue.filter((q) => q.review_status === "pending").length,
      resolved_count: queue.filter((q) => q.review_status === "resolved").length,
      queue,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed loading manual review queue.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authError = checkAdminAuth(req);
  if (authError) return authError;
  try {
    const body = await req.json();
    const parsed = decisionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid review decision payload." },
        { status: 400 }
      );
    }

    const decisions = saveReviewDecision({
      applicant_id: parsed.data.applicant_id,
      decision: parsed.data.decision,
      reason: parsed.data.reason,
      reviewer_id: parsed.data.reviewer_id,
      timestamp: new Date().toISOString(),
    });

    const scorer = await ensureScorerState();
    const queue = buildManualReviewQueue(scorer.reports, decisions);
    return NextResponse.json({
      pending_count: queue.filter((q) => q.review_status === "pending").length,
      resolved_count: queue.filter((q) => q.review_status === "resolved").length,
      queue,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed saving review decision.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
