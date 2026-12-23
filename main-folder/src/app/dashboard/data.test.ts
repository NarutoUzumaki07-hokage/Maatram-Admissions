import { documentResult } from "../../components/documentResult.ts";
import test from "node:test";
import { summary } from "./review.ts";
import assert from "node:assert/strict";
import { matchesView, queueLabel } from "./data.ts";
import { buildDashboardModalData } from "./toResumeModalData.ts";

test("approval and global rejection follow the verification queue", () => {
  for (const queue of ["all_clear", "globally_rejected", "admin_rejected", "manual_verification",
    "processing", "ocr_success_pending_approval"] as const) {
    assert.equal(matchesView({ queue }, "approved"), queue === "all_clear");
    assert.equal(matchesView({ queue }, "rejected"), queue === "globally_rejected");
    assert.equal(matchesView({ queue }, "ocr"), true);
  }
  assert.match(queueLabel({ queue: "processing", on_hold: true }), /On hold/);
});

test("OCR verification is separate from admission approval and processing", () => {
  const clean = { issues: [], ocr_state: "successful" as const };
  assert.ok(summary({ ...clean, queue: "ocr_success_pending_approval" }).verified);
  assert.ok(summary({ ...clean, queue: "manual_verification" }).pending);
  const processing = summary({ ...clean, queue: "processing" });
  assert.ok(!processing.pending && !processing.verified);
  assert.ok(!summary({ ...clean, queue: "globally_rejected" }).verified);
});

test("multiple checks on one field count once and duplicate comparison takes priority", () => {
  const result = summary({ queue: "manual_verification", ocr_state: "flagged",
    issues: ["marks12.name · mismatch", "marks12.name · low confidence", "student · possible duplicate"] });
  assert.equal(result.fields, 2);
  assert.equal(result.primary, "Possible duplicate");
  assert.deepEqual(result.types, ["Mismatch", "Low confidence", "Possible duplicate"]);
  assert.ok(result.pending && !result.verified);
});

test("buildDashboardModalData maps Postgres application, academics, documents, checks, and OCR pages", () => {
  const { mapped, parsedDocs, prepItems, docIdByCategory, scoreReport } = buildDashboardModalData(
    {
      id: "1",
      full_name: "Balaji S",
      date_of_birth: "2007-11-04",
      gender: "Male",
      aadhaar_last4: "6017",
      mobile: "9876543210",
      email: "balaji@example.com",
      community: "BC",
      father_name: "Sundar",
      mother_name: "Meena",
      annual_family_income: 120000,
      district: "Chennai",
      pincode: "600001",
      preferred_stream: "Engineering",
      queue: "manual_verification",
      ocr_state: "flagged",
      on_hold: false,
      confirmed_total: null,
      approved_at: null,
      approved_by: null,
      reported_total: 540,
      maximum_marks: 600,
      percent: 90,
      imported_at: "2026-12-18T04:00:00Z",
      issues: ["aadhaar.dob · mismatch"],
      academics: [
        { grade: 10, school: "Govt High", board: "State", passing_year: 2023, register_number: "1001", subject_group: null, reported_total: 460, maximum_marks: 500, percentage: 92 },
        { grade: 12, school: "Govt HSS", board: "State", passing_year: 2025, register_number: "2001", subject_group: "CS", reported_total: 540, maximum_marks: 600, percentage: 90 },
      ],
      subjects: [{ grade: 12, subject_slot: "English", reported_mark: 91 }],
      checks: [
        { field_path: "aadhaar.last4", result: "match", form_value: "6017", extracted_value: "6017", confidence: 98, severity: "none", resolved_at: null },
        { field_path: "marks12.total", result: "mismatch", form_value: "540", extracted_value: "535", confidence: 90, severity: "high", resolved_at: null },
        { field_path: "marks12.English", result: "match", form_value: "91", extracted_value: "91", confidence: 95, severity: "none", resolved_at: null },
      ],
      documents: [
        { id: "10", kind: "aadhaar", availability: "available", drive_file_id: "abc123", state: "done", confidence: 98, ocr_pages: [{ page: 1, layout: "aadhaar", confidence: 98, extracted_fields: { last4: "6017" } }] },
        { id: "11", kind: "marks12", availability: "available", drive_file_id: "def456", state: "done", confidence: 90, ocr_pages: [{ page: 1, layout: "marks12", confidence: 90, extracted_fields: { total: 535, English: 91 } }] },
      ],
    },
    undefined,
    null
  );

  assert.equal(mapped.personal.aadhaar_masked, "XXXX-XXXX-6017");
  assert.equal(mapped.parents.father_name, "Sundar");
  assert.equal(mapped.academic_10th.total_marks, 460);
  assert.equal(mapped.academic_12th.subjects[0]?.name, "English");
  assert.equal(docIdByCategory.aadhaar_card, "10");
  assert.equal(docIdByCategory["12th_marksheet"], "11");
  assert.equal(prepItems.length, 2);
  const marks12 = parsedDocs.find((d) => d.layout_type === "12th_marksheet");
  assert.equal(marks12?.fields.find((f) => f.field === "12th Total Marks")?.verdict, "mismatch");
  assert.equal(marks12?.subjects.find((s) => s.subject === "English")?.verdict, "match");
  assert.equal(scoreReport.trust_score, 94);
  assert.ok(marks12);
  const category = "12th_marksheet";
  assert.equal(documentResult(category, undefined, null), "Missing");
  assert.equal(documentResult(category, {}, null), "Pending OCR");
  assert.equal(documentResult(category, { detectedCategory: "aadhaar_card" }, marks12), "Wrong document");
  assert.equal(documentResult(category, {}, marks12), "1 issue");
  assert.equal(documentResult(category, {}, { ...marks12, missing_count: 1 }), "2 issues");
  assert.equal(documentResult(category, {}, { ...marks12, mismatch_count: 0, matched_count: 0 }, "Completed"), "No comparisons");
});
