import fs from "fs";
import path from "path";
import type { ApplicantScoreReport, ReviewSeverity } from "../scorer/scorerService.ts";

export type ReviewDecisionType = "accept_entered" | "accept_uploaded" | "reject";

export interface ReviewDecisionRecord {
  applicant_id: string;
  decision: ReviewDecisionType;
  reason: string;
  reviewer_id: string;
  timestamp: string;
}

export interface ReviewQueueItem extends ApplicantScoreReport {
  review_status: "pending" | "resolved";
  decision_record: ReviewDecisionRecord | null;
}

const SEVERITY_RANK: Record<ReviewSeverity, number> = {
  HIGH: 0,
  MEDIUM: 1,
  LOW: 2,
  NONE: 3,
};

export function getReviewDecisionsPath(): string {
  return path.join(/*turbopackIgnore: true*/ process.cwd(), ".review-decisions.json");
}

export function loadReviewDecisions(): Record<string, ReviewDecisionRecord> {
  const filePath = getReviewDecisionsPath();
  if (!fs.existsSync(filePath)) return {};
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return {};
  }
}

export function saveReviewDecision(record: ReviewDecisionRecord): Record<string, ReviewDecisionRecord> {
  const all = loadReviewDecisions();
  all[record.applicant_id] = record;
  fs.writeFileSync(getReviewDecisionsPath(), JSON.stringify(all, null, 2), "utf8");
  return all;
}

/**
 * Builds the Manual Review Queue from Scorer reports.
 * Verified applicants skip manual review completely; remaining cases sort HIGH -> MEDIUM -> LOW.
 */
export function buildManualReviewQueue(
  reports: ApplicantScoreReport[],
  decisions: Record<string, ReviewDecisionRecord>
): ReviewQueueItem[] {
  return reports
    .filter((r) => r.in_manual_review)
    .map((r) => {
      const dec = decisions[r.applicant_id] ?? null;
      return {
        ...r,
        review_status: (dec ? "resolved" : "pending") as "pending" | "resolved",
        decision_record: dec,
      };
    })
    .sort((a, b) => {
      if (a.review_status !== b.review_status) {
        return a.review_status === "pending" ? -1 : 1;
      }
      return SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    });
}
