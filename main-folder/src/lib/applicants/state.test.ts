import test from "node:test";
import assert from "node:assert/strict";
import { applicantState } from "./state.ts";

const row = { status: "imported", review_decision: null };
const report = { verdict: "Verified" as const, reasons: [] };
const page = { processing_status: "Completed", average_confidence: 98, low_confidence_count: 0 } as const;

test("OCR approval requires completed pages, a clear score and no missing uploads", () => {
  assert.ok(applicantState(row, report, [page], []).approved);
  assert.ok(!applicantState(row, report, [], []).approved);
  assert.ok(!applicantState(row, undefined, [page], []).approved);
  assert.ok(!applicantState(row, report, [page], ["Marksheet"]).approved);
  assert.ok(!applicantState(row, report, [{ ...page, average_confidence: 60 }], []).clear);
  assert.ok(!applicantState(row, report, [{ ...page, review_decision: "flagged" }], []).clear);
});

test("only explicit rejection moves a flagged applicant to globally rejected", () => {
  const flagged = { verdict: "Flagged" as const, reasons: ["Marks mismatch"] };
  assert.ok(!applicantState(row, flagged, [page], []).rejected);
  const rejected = applicantState({ ...row, review_decision: "reject" }, report, [page], []);
  assert.ok(rejected.rejected && !rejected.approved);
  const accepted = applicantState({ ...row, review_decision: "accept_uploaded" }, flagged, [page], []);
  assert.ok(accepted.approved && !accepted.clear);
});
