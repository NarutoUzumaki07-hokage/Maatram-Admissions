import test from "node:test";
import assert from "node:assert/strict";
import { getPvGateIssues, type PvChecklistDraft } from "./checklist.ts";

function baseDraft(): PvChecklistDraft {
  return {
    tvCommentsVerified: true,
    tvCommentsNote: "",
    flagChecks: [{ id: "f1", label: "EB card", note: "Rental", state: "verified", reason: "" }],
    docs: [
      { key: "doc_10th", label: "10th Marksheet", ocrValue: "470/500", tvValue: "470", state: "verified", reason: "" },
      { key: "doc_12th", label: "12th Marksheet", ocrValue: "540/600", tvValue: "540", state: "verified", reason: "" },
      { key: "doc_aadhaar", label: "Aadhaar Card", ocrValue: "XXXX-4821", state: "verified", reason: "" },
      { key: "doc_community", label: "Community Cert", ocrValue: "MBC", state: "verified", reason: "" },
      { key: "doc_income", label: "Income Cert", ocrValue: "₹82,000", tvValue: "₹82,000", state: "verified", reason: "" },
    ],
    schoolLoanPresent: false,
    schoolLoanDocSeen: null,
    schoolLoanReason: "",
    govtSchool75: false,
    govtSchoolReasonFromTv: "",
    govtSchoolVerified: null,
    govtSchoolNote: "",
    otherLoanNote: "",
    incomeVerified: "matches",
    incomeReason: "",
    newFurniture: "no",
    housingType: "own",
    otherLand: "no",
    landDocStatus: null,
    photos: [],
    sectionNotes: {},
  };
}

test("getPvGateIssues returns empty when all mandatory checks pass", () => {
  assert.deepEqual(getPvGateIssues(baseDraft()), []);
});

test("getPvGateIssues blocks rental EB card, contradicted flag without reason, and unchecked docs", () => {
  const draft = baseDraft();
  draft.housingType = "rental";
  draft.flagChecks[0] = { ...draft.flagChecks[0], state: "contradicts", reason: "" };
  draft.docs[3] = { ...draft.docs[3], state: "mismatch", reason: "" };
  draft.newFurniture = "yes";

  const issues = getPvGateIssues(draft);
  assert.ok(issues.some((i) => i.includes("EB card")));
  assert.ok(issues.some((i) => i.includes("contradicted TV flag")));
  assert.ok(issues.some((i) => i.includes("mismatched document")));
  assert.ok(issues.some((i) => i.includes("new furniture")));
});
