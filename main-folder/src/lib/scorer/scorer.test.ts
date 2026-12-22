import test from "node:test";
import assert from "node:assert/strict";
import { computeScorerSummary, scoreApplicant } from "./scorerService.ts";
import { buildManualReviewQueue } from "../review/reviewService.ts";
import { buildDistrictSummaries } from "../applicants/districtSummary.ts";
import type { ParsedDocumentResult } from "../parser/parserValidator.ts";

function makeParsed(mismatchCount: number): ParsedDocumentResult {
  return {
    doc_id: "doc-1",
    source_file_reference: "12th.pdf",
    page_number: 1,
    layout_type: "12th_marksheet",
    subjects: [
      {
        subject: "Mathematics",
        ocr_digits: 88,
        ocr_words_value: 88,
        ocr_marks: 88,
        ocr_confidence: 98,
        form_marks: mismatchCount > 0 ? 85 : 88,
        verdict: mismatchCount > 0 ? "mismatch" : "match",
        note: null,
        bbox: [10, 10, 50, 30],
      },
    ],
    fields: [],
    ocr_printed_total: 88,
    ocr_printed_total_words: 88,
    computed_subject_sum: 88,
    total_matches_sum: true,
    matched_count: mismatchCount > 0 ? 0 : 1,
    mismatch_count: mismatchCount,
    missing_count: 0,
    conflict_count: 0,
    status: mismatchCount > 0 ? "Needs Review" : "Completed",
  };
}

test("scoreApplicant verifies clean applicants, flags mark mismatches as HIGH, and routes missing/unreadable to MEDIUM", () => {
  const verified = scoreApplicant({
    applicantId: "app-verified",
    applicantName: "Clean Student",
    trackedItems: [],
    prepItems: [],
    ocrItems: [],
    parsedDocs: [makeParsed(0)],
  });
  assert.equal(verified.verdict, "Verified");
  assert.equal(verified.trust_score, 100);
  assert.equal(verified.in_manual_review, false);

  const flagged = scoreApplicant({
    applicantId: "app-flagged",
    applicantName: "Mismatch Student",
    trackedItems: [],
    prepItems: [],
    ocrItems: [],
    parsedDocs: [makeParsed(1)],
  });
  assert.equal(flagged.verdict, "Flagged");
  assert.equal(flagged.severity, "HIGH");
  assert.equal(flagged.in_manual_review, true);
  assert.equal(flagged.caller_note, "Mathematics: entered 85, marksheet says 88");

  const missing = scoreApplicant({
    applicantId: "app-missing",
    applicantName: "Missing Doc Student",
    trackedItems: [
      {
        id: "m1",
        applicant_id: "app-missing",
        applicant_name: "Missing Doc Student",
        original_filename: "(Missing)",
        file_format: "NONE",
        file_size_bytes: null,
        availability_status: "Missing Reference",
        processing_status: "Needs Review",
        attempts: 1,
        last_updated_at: null,
        errors: ["Missing"],
        failure_reason: "Missing",
        missing_flag: true,
        source_path: null,
      },
    ],
    prepItems: [],
    ocrItems: [],
    parsedDocs: [],
  });
  assert.equal(missing.verdict, "Needs Review");
  assert.equal(missing.severity, "MEDIUM");

  const summary = computeScorerSummary([verified, flagged, missing], "2026-11-26T00:00:00Z");
  assert.equal(summary.verified_count, 1);
  assert.equal(summary.flagged_count, 1);
  assert.equal(summary.needs_review_count, 1);

  const queue = buildManualReviewQueue([verified, missing, flagged], {});
  assert.equal(queue.length, 2); // Verified skipped
  assert.equal(queue[0].applicant_id, "app-flagged"); // HIGH comes before MEDIUM
  assert.equal(queue[1].applicant_id, "app-missing");

  const districts = buildDistrictSummaries(
    [
      { id: "app-verified", gender: "Female", district: "Chennai" },
      { id: "app-flagged", gender: "Male", district: "Chennai" },
      { id: "app-queued", gender: "Female", district: "Madurai" },
    ],
    [verified, flagged]
  );
  assert.equal(districts.length, 2);
  assert.equal(districts[0].district, "Chennai");
  assert.equal(districts[0].total, 2);
  assert.equal(districts[0].male, 1);
  assert.equal(districts[0].female, 1);
  assert.equal(districts[0].verified, 1);
  assert.equal(districts[0].needs_review, 1);
  assert.equal(districts[1].district, "Madurai");
  assert.equal(districts[1].queued, 1);
});
