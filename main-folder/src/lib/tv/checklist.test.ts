import { incompleteFields, fieldsFor, interviewLines, steps, submissionError, submissionSchema, toVerification, type Submission } from "./interview.ts";
import assert from "node:assert/strict";
import test from "node:test";
import {
  CHECKLIST_FIELDS,
  EB_CARD_HANDOFF_TEXT,
  buildFlagBreakdown,
  buildPvHandoffItems,
  validateChecklistSubmission,
  verificationComments,
  type ChecklistItem,
  type ResultRowSummary,
} from "./checklist.ts";

function makeItems(overrides: Partial<Record<string, Partial<ChecklistItem>>> = {}): ChecklistItem[] {
  return CHECKLIST_FIELDS.map((f) => ({
    key: f.key,
    state: "verified",
    quickReasons: [],
    note: "",
    sendToPv: false,
    ...overrides[f.key],
  }));
}

test("rental housing merges housing EB-card flag into one single PV handoff item", () => {
  const flags = buildPvHandoffItems({ housingType: "rental", items: makeItems() });
  assert.equal(flags.length, 1);
  assert.equal(flags[0].key, "eb_card");
  assert.equal(flags[0].note, EB_CARD_HANDOFF_TEXT);

  const merged = buildPvHandoffItems({
    housingType: "rental",
    items: makeItems({
      housing: {
        state: "doubtful",
        quickReasons: ["Ask for EB card on visit", "Address differs from form"],
        note: "Keep EB card and rental receipt ready.",
        sendToPv: true,
      },
    }),
  });
  assert.equal(merged.length, 1);
  assert.equal(merged[0].key, "eb_card");
  assert.equal(merged[0].note, "Keep EB card and rental receipt ready.");
  assert.deepEqual(merged[0].reasons, ["Rental house", "Address differs from form"]);
});

test("doubtful or mismatch requires either a quick chip or an 8-char note", () => {
  const missing = validateChecklistSubmission({
    decision: "selected",
    items: makeItems({ income: { state: "doubtful", quickReasons: [], note: "hmm", sendToPv: true } }),
  });
  assert.ok(missing && missing.includes("Income Source"));

  const withChip = validateChecklistSubmission({
    decision: "selected",
    items: makeItems({
      income: { state: "doubtful", quickReasons: ["Income seems higher than cert"], note: "", sendToPv: true },
    }),
  });
  assert.equal(withChip, null);

  const withNote = validateChecklistSubmission({
    decision: "rejected",
    items: makeItems({
      marks_totals: { state: "mismatch", quickReasons: [], note: "12th total differs by 40 marks", sendToPv: true },
    }),
  });
  assert.equal(withNote, null);
});

test("buildFlagBreakdown aggregates PV flags across selected rows", () => {
  const rows: ResultRowSummary[] = [
    {
      applicationId: "1001",
      fullName: "Kavya",
      gender: "Female",
      mobile: "9876543210",
      district: "Chennai",
      decision: "selected",
      volunteerName: "Balaji S.",
      schoolingType: "govt_75",
      housingType: "rental",
      answeredCount: 6,
      verifiedCount: 5,
      pvFlags: buildPvHandoffItems({
        housingType: "rental",
        items: makeItems({ schooling: { state: "doubtful", quickReasons: ["7.5% quota reason vague"], sendToPv: true } }),
      }),
      updatedAt: "2026-12-22T07:00:00.000Z",
    },
    {
      applicationId: "1002",
      fullName: "Arjun",
      gender: "Male",
      mobile: "9876543211",
      district: "Madurai",
      decision: "selected",
      volunteerName: "Priya R.",
      schoolingType: "matric",
      housingType: "rental",
      answeredCount: 6,
      verifiedCount: 6,
      pvFlags: buildPvHandoffItems({ housingType: "rental", items: makeItems() }),
      updatedAt: "2026-12-22T07:00:00.000Z",
    },
  ];
  const breakdown = buildFlagBreakdown(rows);
  assert.equal(breakdown[0].key, "eb_card");
  assert.equal(breakdown[0].count, 2);
  assert.equal(breakdown[1].key, "schooling");
  assert.equal(breakdown[1].count, 1);
});

test("results combine call notes with visit reminders until an admin saves an edit", () => {
  const record = {
    applicationId: "1", volunteerName: "Maya", decision: "selected", version: 1,
    schoolingType: "govt_75", housingType: "rental", hasProperties: false,
    propertyNote: "", monthlyRevenueText: "", courseChoice: "Arts", courseReason: "Design",
    schoolingAnswer: "Needs support", extraPvNote: "", decidedBy: "tv_admin", updatedAt: "",
    items: makeItems({ income: { state: "doubtful", quickReasons: ["Check payslip"] } }),
  } as const;
  const comments = verificationComments(record, ["Call completed"]);
  assert.ok(comments.startsWith("Call completed"));
  assert.ok(comments.includes(EB_CARD_HANDOFF_TEXT));
  assert.match(comments, /7.5%/);
  assert.match(comments, /Arts — Design/);
  assert.match(comments, /Check payslip/);
  assert.doesNotMatch(comments, /All six/);
  assert.equal(verificationComments({ ...record, comments: "Edited" }), "Edited");
});

test("volunteer approvals require five confirmed steps and preserve separate fee periods and flags", () => {
  const submission: Submission = {
    version: 0, reason: "", outcome: "approve",
    interview: {
      answers: { parents: "Single parent (Mother)", mother: "Devi", tenth: "490", twelfth: "540",
        government: "No", grades: "6–12", schoolType: "ICSE", school: "Model School",
        course: "Arts", motivation: "Teaching", annual: "108000", source: "Mother", monthly: "9000",
        home: "Rental", loan: "No", property: "No" },
      notes: {}, confirmed: ["mother", "tenth", "twelfth", "annual"], done: [...steps],
      fees: [{ grades: "6–10", support: "Scholarship" }, { grades: "11–12", support: "Relative" }],
      flags: [{ step: "schooling", field: "tenth", reason: "Confirm marksheet" }],
    },
  };
  const draft = submission.interview;
  assert.equal(submissionError(submissionSchema.parse(submission)), null);
  assert.match(submissionError(submission, { tenth: 500, twelfth: 500 })!, /12th total/);
  assert.ok(!fieldsFor("family", draft.answers).includes("father"));
  const result = toVerification("1", "Test", submission);
  assert.equal(result.decision, "selected");
  assert.equal(result.items.length, 6);
  assert.equal(result.items.find(i => i.key === "marks_totals")?.state, "doubtful");
  assert.equal(result.items.find(i => i.key === "schooling")?.state, "verified");
  assert.equal(interviewLines(draft, "schooling").filter(s => s.startsWith("Fee support")).length, 2);
  assert.ok(interviewLines(draft, "income").includes("Annual family income — ₹1,08,000"));
  assert.deepEqual(incompleteFields("family", draft), []);
  assert.deepEqual(incompleteFields("schooling", draft, { tenth: 500, twelfth: 500 }), ["twelfth"]);
  assert.deepEqual(incompleteFields("family", { ...draft, confirmed: [] }), ["mother"]);
  assert.deepEqual(incompleteFields("schooling", { ...draft, confirmed: [], fees: [] }), ["tenth", "twelfth", "fees"]);
  draft.confirmed.pop();
  assert.match(submissionError(submission)!, /Annual family income/);
  draft.confirmed.push("annual");
  draft.answers.government = "Yes";
  draft.answers.eligible = "No";
  assert.match(submissionError(submission)!, /Why not eligible/);
  draft.answers.eligible = "Yes";
  assert.match(submissionError(submission)!, /Why choose Maatram/);
  draft.done = [];
  assert.ok(submissionError(submission));
  assert.equal(submissionError({ ...submission, outcome: "hold" }), null);
  assert.ok(submissionError({ ...submission, outcome: "flag", reason: " " }));
  assert.equal(toVerification("1", "Test", { ...submission, outcome: "reject" }).decision, "rejected");
});
