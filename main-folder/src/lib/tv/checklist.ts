export type CheckState = "verified" | "doubtful" | "mismatch";
export type ChecklistKey =
  | "family"
  | "marks_totals"
  | "schooling"
  | "course"
  | "income"
  | "housing";

export type SchoolingType = "govt_75" | "matric" | "cbse" | "other";
export type HousingType = "owned" | "rental" | "other";
export type TvDecision = "selected" | "rejected" | "pending";

export interface ChecklistItem {
  key: ChecklistKey;
  state: CheckState;
  quickReasons: string[];
  note: string;
  sendToPv: boolean;
  pvResolved?: boolean;
  pvNote?: string;
}

export interface TeleVerificationRecord {
  interview?: import("./interview.ts").Interview;
  outcome?: import("./interview.ts").Submission["outcome"];
  reason?: string;
  applicationId: string;
  volunteerName: string;
  decision: TvDecision;
  schoolingType: SchoolingType;
  housingType: HousingType;
  hasProperties: boolean;
  propertyNote: string;
  monthlyRevenueText: string;
  courseChoice: string;
  courseReason: string;
  schoolingAnswer: string;
  items: ChecklistItem[];
  extraPvNote: string;
  comments?: string;
  commentsEditedAt?: string;
  decidedBy: string;
  completedAt?: string | null;
  updatedAt: string;
  version: number;
}

export interface PvHandoffItem {
  id: string;
  key: ChecklistKey | "eb_card";
  label: string;
  severity: "auto" | "doubtful" | "mismatch";
  reasons: string[];
  note: string;
  pvResolved: boolean;
}

export interface ChecklistFieldDef {
  key: ChecklistKey;
  label: string;
  prompt: string;
  quickChips: readonly string[];
}

export const CHECKLIST_FIELDS: readonly ChecklistFieldDef[] = [
  {
    key: "family",
    label: "Family Details",
    prompt: "Cross-check parents, occupations, and sibling count with the student.",
    quickChips: [
      "Confirm sibling count",
      "Occupation differs from form",
      "Guardian info incomplete",
      "Parent unavailable on call",
    ],
  },
  {
    key: "marks_totals",
    label: "10th & 12th Totals",
    prompt: "Verify only overall 10th and 12th totals against entered form & OCR values.",
    quickChips: [
      "10th total mismatch",
      "12th total mismatch",
      "Marksheet copy unclear",
    ],
  },
  {
    key: "schooling",
    label: "Schooling & Edge Case",
    prompt: "Check school board/type and ask the matching fee or 7.5% quota question.",
    quickChips: [
      "Fee sponsor unclear",
      "7.5% quota reason vague",
      "Confirm 6th–12th school",
      "Check fee receipt on visit",
    ],
  },
  {
    key: "course",
    label: "Course of Interest",
    prompt: "Confirm preferred stream (Engineering, Arts, etc.) and reason for choosing it.",
    quickChips: [
      "Course interest unclear",
      "Family preference mismatch",
      "Confirm counselling plan",
    ],
  },
  {
    key: "income",
    label: "Income Source",
    prompt: "Cross-verify annual income certificate with actual source & monthly earnings.",
    quickChips: [
      "Income seems higher than cert",
      "Multiple earners unreported",
      "Verify income certificate",
      "Monthly cash flow unclear",
    ],
  },
  {
    key: "housing",
    label: "Properties & Housing",
    prompt: "Check land/property ownership and whether the home is owned or rented.",
    quickChips: [
      "Unreported land / property",
      "Verify house ownership",
      "Ask for EB card on visit",
      "Address differs from form",
    ],
  },
];

export const SCHOOLING_LABELS: Record<SchoolingType, { label: string; prompt: string }> = {
  govt_75: {
    label: "Govt School (7.5% quota)",
    prompt: "Studied 6th–12th in govt school — ask why applying to Maatram alongside 7.5% reservation.",
  },
  matric: {
    label: "Matriculation School",
    prompt: "Ask how the family managed to pay private Matriculation school fees.",
  },
  cbse: {
    label: "CBSE School",
    prompt: "Ask how the family managed to pay CBSE school fees (sponsor / scholarship / loan).",
  },
  other: {
    label: "Aided / Other",
    prompt: "Confirm fee structure and whether any concession or scholarship applied.",
  },
};

export const HOUSING_LABELS: Record<HousingType, string> = {
  owned: "Owned house",
  rental: "Rental house",
  other: "Relative / Other",
};

export const EB_CARD_HANDOFF_TEXT =
  "Student lives in a rented house — verify EB card on physical verification visit.";

export function getChecklistField(key: ChecklistKey): ChecklistFieldDef {
  return CHECKLIST_FIELDS.find((f) => f.key === key) ?? CHECKLIST_FIELDS[0];
}

export function buildPvHandoffItems(
  record: Pick<TeleVerificationRecord, "housingType" | "items">
): PvHandoffItem[] {
  const out: PvHandoffItem[] = [];
  const housingItem = record.items.find((i) => i.key === "housing");
  let mergedHousingIntoAuto = false;

  if (record.housingType === "rental") {
    const extraReasons = (housingItem?.quickReasons ?? []).filter(
      (r) => r.toLowerCase() !== "ask for eb card on visit"
    );
    const hasCustomHousingFlag = Boolean(
      housingItem && (housingItem.state !== "verified" || housingItem.sendToPv || extraReasons.length > 0 || housingItem.note.trim())
    );
    // Merge rental EB-card rule with housing item so PV never sees two duplicate cards
    if (housingItem && hasCustomHousingFlag) {
      mergedHousingIntoAuto = true;
    }
    out.push({
      id: "auto-eb-card",
      key: "eb_card",
      label: "EB Card Required",
      severity: housingItem?.state === "mismatch" ? "mismatch" : housingItem?.state === "doubtful" ? "doubtful" : "auto",
      reasons: ["Rental house", ...extraReasons],
      note: housingItem?.note.trim() || EB_CARD_HANDOFF_TEXT,
      pvResolved: Boolean(housingItem?.pvResolved),
    });
  }

  for (const item of record.items) {
    if (item.key === "housing" && mergedHousingIntoAuto) continue;
    if (!item.sendToPv && item.state === "verified") continue;
    const def = getChecklistField(item.key);
    out.push({
      id: `item-${item.key}`,
      key: item.key,
      label: def.label,
      severity: item.state === "mismatch" ? "mismatch" : "doubtful",
      reasons: item.quickReasons,
      note: item.note.trim(),
      pvResolved: Boolean(item.pvResolved),
    });
  }

  return out;
}

export function countChecklistVerified(items: readonly ChecklistItem[]): number {
  return items.filter((i) => i.state === "verified").length;
}

export function validateChecklistSubmission(
  record: Pick<TeleVerificationRecord, "decision" | "items">
): string | null {
  const present = new Set(record.items.map((i) => i.key));
  for (const def of CHECKLIST_FIELDS) {
    if (!present.has(def.key)) {
      return `Please complete "${def.label}" before saving.`;
    }
  }
  for (const item of record.items) {
    if (item.state === "doubtful" || item.state === "mismatch") {
      const hasReason = item.quickReasons.length > 0;
      const hasNote = item.note.trim().length >= 8;
      if (!hasReason && !hasNote) {
        const def = getChecklistField(item.key);
        return `Pick a quick flag chip or add a short note for "${def.label}".`;
      }
    }
  }
  return null;
}

export interface ResultRowSummary {
  applicationId: string;
  fullName: string;
  gender: string | null;
  mobile: string | null;
  district: string;
  decision: TvDecision;
  volunteerName: string;
  schoolingType: SchoolingType;
  housingType: HousingType;
  answeredCount: number;
  verifiedCount: number;
  pvFlags: PvHandoffItem[];
  completedAt?: string | null;
  updatedAt: string;
}

export function buildFlagBreakdown(rows: readonly ResultRowSummary[]): Array<{
  key: string;
  label: string;
  count: number;
}> {
  const counts = new Map<string, { label: string; count: number }>();
  for (const row of rows) {
    for (const flag of row.pvFlags) {
      const cur = counts.get(flag.key) ?? { label: flag.label, count: 0 };
      cur.count += 1;
      counts.set(flag.key, cur);
    }
  }
  return Array.from(counts.entries())
    .map(([key, v]) => ({ key, ...v }))
    .sort((a, b) => b.count - a.count);
}

export function verificationComments(record: TeleVerificationRecord, volunteerComments: string[] = []): string {
  if (record.comments != null) return record.comments;
  const lines = new Set(volunteerComments);
  if (countChecklistVerified(record.items) === CHECKLIST_FIELDS.length) {
    lines.add("All six sections verified.");
  }
  for (const item of record.items) {
    const reasons = [...item.quickReasons, item.note.trim()].filter(Boolean);
    if (item.state !== "verified" || item.sendToPv || reasons.length) {
      const status = item.state === "verified" ? "" : item.state;
      const followUp = item.sendToPv ? "Check on visit" : "";
      lines.add(`${getChecklistField(item.key).label} — ${[status, ...reasons, followUp].filter(Boolean).join(" · ")}`);
    }
  }
  if (record.schoolingType === "govt_75") {
    lines.add("Government school, classes 6–12. Check 7.5% eligibility and reason for choosing Maatram.");
  }
  if (record.schoolingAnswer) lines.add(`Schooling — ${record.schoolingAnswer}`);
  if (record.courseReason) lines.add(`${record.courseChoice || "Course"} — ${record.courseReason}`);
  if (record.monthlyRevenueText) lines.add(`Monthly income — ${record.monthlyRevenueText}`);
  if (record.housingType === "rental") lines.add(EB_CARD_HANDOFF_TEXT);
  if (record.housingType === "owned" || record.hasProperties) {
    lines.add("Check ownership documents during the physical visit.");
  }
  if (record.propertyNote) lines.add(record.propertyNote);
  if (record.extraPvNote) lines.add(record.extraPvNote);
  return [...lines].join("\n");
}
