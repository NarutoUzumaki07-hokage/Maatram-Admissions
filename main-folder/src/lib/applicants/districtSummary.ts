import type { ApplicantScoreReport } from "../scorer/scorerService.ts";

export interface DistrictSummaryCard {
  district: string;
  total: number;
  male: number;
  female: number;
  queued: number;
  processed: number;
  verified: number;
  needs_review: number;
}

export interface DistrictApplicantInput {
  id: string;
  gender: string | null;
  district: string | null | undefined;
}

/**
 * Aggregates applicant demographics and pipeline status counts per district.
 */
export function buildDistrictSummaries(
  applicants: DistrictApplicantInput[],
  scoreReports: ApplicantScoreReport[]
): DistrictSummaryCard[] {
  const reportById = new Map(scoreReports.map((r) => [r.applicant_id, r]));
  const map = new Map<string, DistrictSummaryCard>();

  for (const app of applicants) {
    const key = (app.district ?? "").trim() || "Unspecified District";
    let card = map.get(key);
    if (!card) {
      card = {
        district: key,
        total: 0,
        male: 0,
        female: 0,
        queued: 0,
        processed: 0,
        verified: 0,
        needs_review: 0,
      };
      map.set(key, card);
    }

    card.total++;
    const g = (app.gender ?? "").trim().toLowerCase();
    if (g === "male" || g === "m") card.male++;
    else if (g === "female" || g === "f") card.female++;

    const report = reportById.get(app.id);
    if (!report) {
      card.queued++;
    } else {
      card.processed++;
      if (report.verdict === "Verified") card.verified++;
      else card.needs_review++;
    }
  }

  return Array.from(map.values()).sort((a, b) => b.total - a.total || a.district.localeCompare(b.district));
}
