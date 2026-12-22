import test from "node:test";
import assert from "node:assert/strict";
import { parseAndValidateDocument, parseNumberWords } from "./parserValidator.ts";
import type { MappedApplicant } from "../importer/types.ts";

function makeApplicant(): MappedApplicant {
  return {
    source_submission_id: "sub-1",
    source_timestamp: null,
    raw_row: {},
    personal: {
      full_name: "Balaji S",
      dob: "2008-05-14",
      gender: "Male",
      blood_group: null,
      aadhaar_masked: "XXXX-XXXX-9012",
      aadhaar_hash: null,
      mobile: "9876543210",
      email: "balaji@example.test",
      nationality: null,
      community: "BC",
    },
    parents: {
      father_name: null,
      father_occupation: null,
      father_mobile: null,
      mother_name: null,
      mother_occupation: null,
      mother_mobile: null,
      guardian_details: null,
      annual_family_income: 72000,
      sibling_info: null,
      num_siblings: null,
    },
    address: {
      door_street: null,
      village_town: null,
      district: "Chennai",
      state: "TN",
      pincode: "600001",
      communication_address: null,
      permanent_address: null,
    },
    academic_10th: {
      school_name: null,
      board: "TN",
      year_of_passing: 2022,
      register_number: "22148201",
      subjects: [
        { name: "Tamil", marks: 89 },
        { name: "English", marks: 94 },
        { name: "Mathematics", marks: 70 }, // Intentional mismatch with 73 on marksheet
        { name: "Science", marks: 92 },
        { name: "Social Science", marks: 93 },
      ],
      total_marks: 441,
      max_marks: 500,
      percentage: 88.2,
    },
    academic_12th: {
      school_name: null,
      board: null,
      year_of_passing: null,
      register_number: null,
      group_combination: null,
      subjects: [],
      total_marks: null,
      max_marks: null,
      percentage: null,
    },
    interested_stream: "Engineering",
    documents: [],
  };
}

test("parseNumberWords decodes Tamil Nadu marksheet word strings accurately", () => {
  assert.equal(parseNumberWords("ZERO EIGHT NINE"), 89);
  assert.equal(parseNumberWords("ZERO NINETWO"), 92);
  assert.equal(parseNumberWords("FOUR FOUR ONE"), 441);
  assert.equal(parseNumberWords("TAMIL"), null);
});

test("parseAndValidateDocument rebuilds marks table, flags digit/word conflict, checks sum, and detects form mismatch", () => {
  const res = parseAndValidateDocument({
    docId: "doc-10th",
    sourceFileReference: "Balaji S-10th Marksheet.pdf",
    pageNumber: 1,
    fullText: "SECONDARY SCHOOL LEAVING CERTIFICATE X STANDARD",
    applicant: makeApplicant(),
    detections: [
      { text: "SUBJECT", confidence: 99, bbox: [300, 1017, 440, 1050], low_confidence: false },
      { text: "MARKSOBTAINEDFOR100", confidence: 97, bbox: [1036, 1026, 1402, 1062], low_confidence: false },
      { text: "TAMIL", confidence: 98, bbox: [97, 1099, 167, 1132], low_confidence: false },
      { text: "680", confidence: 95, bbox: [978, 1086, 1028, 1117], low_confidence: false },
      { text: "ZERO EIGHT NINE", confidence: 99, bbox: [1092, 1086, 1305, 1122], low_confidence: false },
      { text: "ENGLISH", confidence: 99, bbox: [99, 1174, 197, 1202], low_confidence: false },
      { text: "094", confidence: 99, bbox: [979, 1161, 1028, 1192], low_confidence: false },
      { text: "ZERO NINE FOUR", confidence: 98, bbox: [1092, 1162, 1300, 1195], low_confidence: false },
      { text: "MATHEMATICS", confidence: 98, bbox: [100, 1244, 255, 1272], low_confidence: false },
      { text: "073", confidence: 99, bbox: [979, 1239, 1029, 1269], low_confidence: false },
      { text: "ZERO SEVEN THREE", confidence: 95, bbox: [1092, 1239, 1337, 1272], low_confidence: false },
      { text: "SCIENCE", confidence: 99, bbox: [98, 1312, 197, 1343], low_confidence: false },
      { text: "092", confidence: 99, bbox: [980, 1319, 1029, 1350], low_confidence: false },
      { text: "ZERO NINETWO", confidence: 97, bbox: [1092, 1319, 1290, 1353], low_confidence: false },
      { text: "SOCIAL SCIENCE", confidence: 99, bbox: [98, 1378, 278, 1409], low_confidence: false },
      { text: "093", confidence: 99, bbox: [980, 1388, 1029, 1420], low_confidence: false },
      { text: "ZERO NINE THREE", confidence: 92, bbox: [1094, 1389, 1314, 1421], low_confidence: false },
      { text: "TOTAL MARKS :", confidence: 72, bbox: [100, 1502, 659, 1551], low_confidence: true },
      { text: "441", confidence: 99, bbox: [965, 1517, 1019, 1552], low_confidence: false },
      { text: "FOUR FOUR ONE", confidence: 93, bbox: [1100, 1519, 1324, 1555], low_confidence: false },
    ],
  });

  assert.equal(res.layout_type, "10th_marksheet");
  assert.equal(res.subjects.length, 5);
  assert.equal(res.computed_subject_sum, 441);
  assert.equal(res.ocr_printed_total, 441);
  assert.equal(res.total_matches_sum, true);
  assert.equal(res.subjects[0].verdict, "ocr_conflict"); // 680 vs ZERO EIGHT NINE (89)
  assert.equal(res.subjects[2].verdict, "mismatch"); // Form 70 vs OCR 73
  assert.equal(res.matched_count, 4); // English, Science, Social Science, Total
  assert.equal(res.status, "Needs Review");
});

test("parseAndValidateDocument normalizes 12th subjects (Maths/CS) and parses MARKS header", () => {
  const app = makeApplicant();
  app.academic_12th.subjects = [
    { name: "Physics", marks: 90 },
    { name: "Chemistry", marks: 87 },
    { name: "CS", marks: 92 },
    { name: "Maths", marks: 94 },
  ];
  app.academic_12th.total_marks = 363;

  const res = parseAndValidateDocument({
    docId: "doc-12th",
    sourceFileReference: "random_doc_99.pdf",
    pageNumber: 1,
    fullText: "HIGHER SECONDARY COURSE SECOND YEAR MARK CERTIFICATE",
    applicant: app,
    detections: [
      { text: "MARKS", confidence: 99, bbox: [1019, 830, 1098, 854], low_confidence: false },
      { text: "PHYSICS", confidence: 99, bbox: [108, 1108, 227, 1144], low_confidence: false },
      { text: "090", confidence: 99, bbox: [1020, 1108, 1080, 1140], low_confidence: false },
      { text: "CHEMISTRY", confidence: 99, bbox: [110, 1208, 264, 1242], low_confidence: false },
      { text: "087", confidence: 99, bbox: [1020, 1208, 1080, 1240], low_confidence: false },
      { text: "COMPUTER SCIENCE", confidence: 97, bbox: [111, 1308, 376, 1341], low_confidence: false },
      { text: "092", confidence: 99, bbox: [1020, 1308, 1080, 1340], low_confidence: false },
      { text: "MATHEMATICS", confidence: 99, bbox: [108, 1400, 293, 1427], low_confidence: false },
      { text: "094", confidence: 99, bbox: [1020, 1400, 1080, 1427], low_confidence: false },
      { text: "TOTAL MARKS :", confidence: 80, bbox: [107, 1465, 633, 1499], low_confidence: false },
      { text: "363", confidence: 99, bbox: [1015, 1465, 1080, 1499], low_confidence: false },
    ],
  });

  assert.equal(res.layout_type, "12th_marksheet");
  assert.equal(res.matched_count, 5); // 4 subjects + total
  assert.equal(res.mismatch_count, 0);
  assert.equal(res.total_matches_sum, true);
});

test("parseAndValidateDocument hides generic Subject 1..4 placeholders and aligns to real 12th marksheet subjects", () => {
  const app = makeApplicant();
  app.academic_12th.subjects = [
    { name: "Subject 1", marks: 90 },
    { name: "Subject 2", marks: 87 },
    { name: "Subject 3", marks: 92 },
    { name: "Subject 4", marks: 94 },
  ];
  app.academic_12th.total_marks = 363;

  const res = parseAndValidateDocument({
    docId: "doc-12th-gen",
    sourceFileReference: "doc.pdf",
    pageNumber: 1,
    fullText: "HIGHER SECONDARY COURSE SECOND YEAR MARK CERTIFICATE",
    applicant: app,
    detections: [
      { text: "MARKS", confidence: 99, bbox: [1019, 830, 1098, 854], low_confidence: false },
      { text: "PHYSICS", confidence: 99, bbox: [108, 1108, 227, 1144], low_confidence: false },
      { text: "090", confidence: 99, bbox: [1020, 1108, 1080, 1140], low_confidence: false },
      { text: "CHEMISTRY", confidence: 99, bbox: [110, 1208, 264, 1242], low_confidence: false },
      { text: "087", confidence: 99, bbox: [1020, 1208, 1080, 1240], low_confidence: false },
      { text: "COMPUTER SCIENCE", confidence: 97, bbox: [111, 1308, 376, 1341], low_confidence: false },
      { text: "092", confidence: 99, bbox: [1020, 1308, 1080, 1340], low_confidence: false },
      { text: "MATHEMATICS", confidence: 99, bbox: [108, 1400, 293, 1427], low_confidence: false },
      { text: "094", confidence: 99, bbox: [1020, 1400, 1080, 1427], low_confidence: false },
      { text: "TOTAL MARKS :", confidence: 80, bbox: [107, 1465, 633, 1499], low_confidence: false },
      { text: "363", confidence: 99, bbox: [1015, 1465, 1080, 1499], low_confidence: false },
    ],
  });

  assert.equal(res.subjects.some((s) => /Subject\s*\d/i.test(s.subject)), false);
  assert.equal(res.matched_count, 5);
  assert.equal(res.missing_count, 0);
});

test("parseAndValidateDocument handles 10th total-only forms without false subject errors", () => {
  const app = makeApplicant();
  app.academic_10th.subjects = []; // Google form only collects 10th total, year, reg no
  app.academic_10th.total_marks = 449;
  app.academic_10th.year_of_passing = 2024;

  const res = parseAndValidateDocument({
    docId: "doc-10th-total-only",
    sourceFileReference: "doc.pdf",
    pageNumber: 1,
    fullText: "SECONDARY SCHOOL LEAVING CERTIFICATE MAY2022",
    applicant: app,
    detections: [
      { text: "TAMIL", confidence: 98, bbox: [97, 1099, 167, 1132], low_confidence: false },
      { text: "089", confidence: 99, bbox: [978, 1086, 1028, 1117], low_confidence: false },
      { text: "TOTAL MARKS :", confidence: 80, bbox: [100, 1502, 659, 1551], low_confidence: false },
      { text: "441", confidence: 99, bbox: [965, 1517, 1019, 1552], low_confidence: false },
    ],
  });

  // 10th subject isn't flagged as missing_in_form; Total (449 vs 441) and Year (2024 vs 2022) are compared!
  assert.equal(res.missing_count, 0);
  assert.equal(res.fields.some((f) => f.field === "10th Total Marks" && f.verdict === "mismatch"), true);
  assert.equal(res.fields.some((f) => f.field === "10th Year of Passing" && f.verdict === "mismatch"), true);
});
