export type PvSectionKey = "tv_flags" | "documents" | "special_cases" | "home_assets";
export type PvCheckState = "verified" | "mismatch" | "missing_doc";

export interface PvDocEntry {
  key: "doc_10th" | "doc_12th" | "doc_aadhaar" | "doc_community" | "doc_income";
  label: string;
  ocrValue: string;
  tvValue?: string;
  state: PvCheckState | null;
  reason: string;
}

export interface PvFlagCheck {
  id: string;
  label: string;
  note: string;
  state: "verified" | "contradicts" | null;
  reason: string;
}

export interface PvPhotoItem {
  id: string;
  category: "eb_card" | "furniture" | "loan_doc" | "property_doc";
  url: string;
  name: string;
}

export interface PvChecklistDraft {
  tvCommentsVerified: boolean;
  tvCommentsNote: string;
  flagChecks: PvFlagCheck[];
  docs: PvDocEntry[];
  schoolLoanPresent: boolean;
  schoolLoanDocSeen: "yes" | "missing" | null;
  schoolLoanReason: string;
  govtSchool75: boolean;
  govtSchoolReasonFromTv: string;
  govtSchoolVerified: "yes" | "review" | null;
  govtSchoolNote: string;
  otherLoanNote: string;
  incomeVerified: "matches" | "mismatch" | null;
  incomeReason: string;
  newFurniture: "no" | "yes";
  housingType: "own" | "rental";
  otherLand: "no" | "yes";
  landDocStatus: "seen" | "missing" | "pledged" | null;
  photos: PvPhotoItem[];
  sectionNotes: Partial<Record<PvSectionKey, string>>;
}

export function getPvGateIssues(draft: PvChecklistDraft): string[] {
  const issues: string[] = [];

  if (!draft.tvCommentsVerified) {
    issues.push("Confirm TV comments");
  }
  const unresolvedFlags = draft.flagChecks.filter((f) => f.state === null).length;
  if (unresolvedFlags > 0) {
    issues.push(`Verify ${unresolvedFlags} TV flag${unresolvedFlags === 1 ? "" : "s"}`);
  }
  if (draft.flagChecks.some((f) => f.state === "contradicts" && f.reason.trim().length < 5)) {
    issues.push("Add reason for contradicted TV flag");
  }

  const uncheckedDocs = draft.docs.filter((d) => d.state === null).length;
  if (uncheckedDocs > 0) {
    issues.push(`Check ${uncheckedDocs} original doc${uncheckedDocs === 1 ? "" : "s"}`);
  }
  if (draft.docs.some((d) => d.state !== null && d.state !== "verified" && d.reason.trim().length < 3)) {
    issues.push("Add reason for mismatched document");
  }

  if (draft.schoolLoanPresent && draft.schoolLoanDocSeen === "missing" && draft.schoolLoanReason.trim().length < 3) {
    issues.push("Explain missing school loan document");
  }
  if (draft.govtSchool75 && draft.govtSchoolVerified === "review" && draft.govtSchoolNote.trim().length < 3) {
    issues.push("Add note for 7.5% reason review");
  }

  if (draft.housingType === "rental" && !draft.photos.some((p) => p.category === "eb_card")) {
    issues.push("Attach EB card photo for rental home");
  }
  if (draft.newFurniture === "yes" && !draft.photos.some((p) => p.category === "furniture")) {
    issues.push("Attach photo of new furniture");
  }
  if (draft.incomeVerified === "mismatch" && draft.incomeReason.trim().length < 3) {
    issues.push("Add reason for income mismatch");
  }

  return issues;
}
