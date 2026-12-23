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
