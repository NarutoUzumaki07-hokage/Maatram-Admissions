import test from "node:test";
import assert from "node:assert/strict";
import { parseGoogleFormsCsv } from "./csvParser.ts";
import { getApplicantSectionStatus, validateAndPreviewCsv } from "./validator.ts";

test("parseGoogleFormsCsv handles BOM, arbitrary column order, extra columns, and empty rows", () => {
  const csv = `\uFEFFExtra Column,Interested Stream,Email Address,Mobile Number,Full Name,Timestamp
ignored,Engineering,priya@example.test,9876543210,Priya K,2026-11-25 10:00:00
,,,,,
`;
  const parsed = parseGoogleFormsCsv(csv);
  assert.equal(parsed.parseErrors.length, 0);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0]["Full Name"], "Priya K");
});

test("validateAndPreviewCsv classifies Valid, Invalid, Needs Review, and Duplicate records accurately", () => {
  const csv = [
    "Timestamp,Full Name,Date of Birth,Mobile Number,Email Address,Aadhaar Number,Pincode,12th Register Number,Subject 1 Name,Subject 1 Marks,Subject 2 Name,Subject 2 Marks,Subject 3 Name,Subject 3 Marks,Subject 4 Name,Subject 4 Marks,Subject 5 Name,Subject 5 Marks,Subject 6 Name,Subject 6 Marks,12th Total Marks,12th Maximum Marks,12th Percentage,Interested Stream,10th Marksheet",
    // Row 1: Valid
    "2026-11-25 10:00:00,Kavya R,2008-05-14,9876543210,kavya@example.test,123456789012,600001,12TN2026001,Tamil,88,English,85,Maths,94,Physics,90,Chemistry,87,CS,92,536,600,89.3,Engineering,https://drive.google.com/open?id=abc",
    // Row 2: Invalid (bad mobile, bad email, bad pincode, percentage > 100)
    "2026-11-25 10:05:00,Arjun S,14/05/2008,123,bad-email,,6000,12TN2026002,Tamil,80,English,78,Maths,85,Physics,79,Chemistry,81,Bio,83,486,600,115,Arts,https://drive.google.com/open?id=def",
    // Row 3: Needs Review (no document URLs attached)
    "2026-11-25 10:10:00,Meena V,2008-03-20,9876543211,meena@example.test,,600002,12TN2026003,Tamil,80,English,80,Maths,80,Physics,80,Chemistry,80,Bio,80,480,600,80,Arts,",
    // Row 4: Intra-CSV Duplicate of Row 1
    "2026-11-25 10:00:00,Kavya R,2008-05-14,9876543210,kavya@example.test,123456789012,600001,12TN2026001,Tamil,88,English,85,Maths,94,Physics,90,Chemistry,87,CS,92,536,600,89.3,Engineering,https://drive.google.com/open?id=abc",
  ].join("\n");

  const parsed = parseGoogleFormsCsv(csv);
  const preview = validateAndPreviewCsv({
    filename: "test.csv",
    fileSizeBytes: csv.length,
    headers: parsed.headers,
    rows: parsed.rows,
  });

  assert.equal(preview.total_records, 4);
  assert.equal(preview.valid_count, 1);
  assert.equal(preview.invalid_count, 1);
  assert.equal(preview.needs_review_count, 1);
  assert.equal(preview.duplicate_count, 1);

  const validRec = preview.records[0];
  assert.equal(validRec.mapped.personal.aadhaar_masked, "XXXX-XXXX-9012");
  assert.equal(validRec.mapped.academic_12th.subjects.length, 6);
  assert.equal(validRec.mapped.documents.length, 1);

  // Re-running with Row 1's source_submission_id in existingSubmissionIds marks Row 1 as Duplicate
  const reupload = validateAndPreviewCsv({
    filename: "test.csv",
    fileSizeBytes: csv.length,
    headers: parsed.headers,
    rows: parsed.rows,
    existingSubmissionIds: new Set([validRec.mapped.source_submission_id]),
  });
  assert.equal(reupload.records[0].classification, "Duplicate");

  // 7-section completeness helper
  const sections = getApplicantSectionStatus(validRec.mapped);
  assert.equal(sections.length, 7);
  assert.equal(sections[4].section, 5);
  assert.equal(sections[4].status, "partial"); // 12th reg + total + subjects filled, board missing
  assert.equal(sections[5].status, "complete"); // Interested stream
  assert.equal(sections[6].status, "partial"); // 1 of 5 documents
});
