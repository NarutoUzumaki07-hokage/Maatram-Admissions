import { z } from "zod";
import { CHECKLIST_FIELDS, EB_CARD_HANDOFF_TEXT, type TeleVerificationRecord } from "./checklist.ts";

export const steps = ["family", "schooling", "course", "income", "housing"] as const;
export type Step = typeof steps[number];
export const titles = {
  family: "Family details", schooling: "Marks & schooling", course: "Course of interest",
  income: "Source of income", housing: "Properties & loans",
};
export const labels = {
  parents: "Parents status", father: "Father’s name", mother: "Mother’s name",
  tenth: "10th total", twelfth: "12th total", government: "Government school throughout classes 6–12?",
  eligible: "Eligible for the 7.5% government school quota?", why: "Why choose Maatram?", ineligible: "Why not eligible?",
  schoolType: "School type", grades: "Classes attended", school: "School name", fees: "Fee support",
  course: "Course choice", motivation: "Why this course?", annual: "Annual family income", source: "Who earns for the family?",
  earners: "Number of earners", monthly: "Monthly earnings (₹)", fatherMonthly: "Father’s monthly (₹)", motherMonthly: "Mother’s monthly (₹)",
  home: "Home", property: "Other property?", propertyDetails: "Property details", loan: "Bank loans?", loanDetails: "Loan details",
};
export type Field = keyof typeof labels;
export const options: Partial<Record<Field, string[]>> = {
  parents: ["Both parents alive", "Single parent (Father)", "Single parent (Mother)", "Orphan"],
  government: ["Yes", "No"], eligible: ["Yes", "No"],
  schoolType: ["Matriculation", "CBSE", "ICSE", "Government-aided", "Other"],
  source: ["Both parents", "Father", "Mother", "Guardian", "Other / Relative"],
  home: ["Owned", "Rental", "Other"], property: ["Yes", "No"], loan: ["Yes", "No"],
};

export function incomeSourceOptions(parentsStatus?: string): string[] {
  const p = (parentsStatus ?? "").toLowerCase();
  if (p.includes("mother") && !p.includes("both")) return ["Mother", "Other / Relative"];
  if (p.includes("father") && !p.includes("both")) return ["Father", "Other / Relative"];
  if (p.includes("orphan") || p.includes("guardian")) return ["Guardian", "Other / Relative"];
  return ["Both parents", "Father", "Mother", "Other / Relative"];
}
const step = z.enum(steps);
const field = z.enum(Object.keys(labels) as Field[]);
const text = z.string().trim().max(600);
export const interviewSchema = z.object({
  answers: z.partialRecord(field, text),
  confirmed: z.array(field).max(5),
  fees: z.array(z.object({ grades: text, support: text })).max(7),
  done: z.array(step).max(5),
  notes: z.partialRecord(step, text),
  flags: z.array(z.object({ step, field: field.optional(), reason: text.min(1) })).max(30),
});
export type Interview = z.infer<typeof interviewSchema>;
export const submissionSchema = z.object({
  version: z.number().int().nonnegative(),
  outcome: z.enum(["approve", "reject", "hold", "flag"]),
  reason: text, interview: interviewSchema,
});
export type Submission = z.infer<typeof submissionSchema>;

export function fieldsFor(key: Step, a: Interview["answers"]): Field[] {
  switch (key) {
    case "family": {
      const p = (a.parents ?? "").toLowerCase();
      const showFather = !p || p.includes("both") || p.includes("father");
      const showMother = !p || p.includes("both") || p.includes("mother");
      const out: Field[] = [];
      if (showFather) out.push("father");
      if (showMother) out.push("mother");
      // Put parents status dropdown at the bottom of the Family section
      out.push("parents");
      return out;
    }
    case "schooling": {
      const fields: Field[] = ["tenth", "twelfth", "government"];
      if (a.government === "Yes") {
        fields.push("eligible");
        if (a.eligible) fields.push(a.eligible === "Yes" ? "why" : "ineligible");
      } else if (a.government === "No") fields.push("schoolType", "grades", "school", "fees");
      return fields;
    }
    case "course": return ["course", "motivation"];
    case "income": {
      const out: Field[] = ["annual", "source"];
      if (a.source === "Both parents") out.push("fatherMonthly", "motherMonthly");
      else out.push("monthly");
      return out;
    }
    case "housing": {
      const fields: Field[] = ["home", "property"];
      if (a.property === "Yes") fields.push("propertyDetails");
      fields.push("loan");
      if (a.loan === "Yes") fields.push("loanDetails");
      return fields;
    }
  }
}

export function needsTick(field: Field) {
  return field === "annual" || field === "father" || field === "mother" || field === "tenth" || field === "twelfth";
}

const defaultLimits = { tenth: 500, twelfth: 600 };

export function incompleteFields(key: Step, draft: Interview, limits = defaultLimits) {
  return fieldsFor(key, draft.answers).filter(f => {
    if (f === "fees") return !draft.fees.length || draft.fees.some(row => !row.grades.trim() || !row.support.trim());
    const value = draft.answers[f]?.trim();
    if (!value) return true;
    if (f === "source") {
      if (!incomeSourceOptions(draft.answers.parents).includes(value)) return true;
    } else if (options[f] && !options[f].includes(value)) return true;
    if (["tenth", "twelfth", "annual", "monthly", "fatherMonthly", "motherMonthly"].includes(f) && !/^\d{1,9}$/.test(value)) return true;
    if ((f === "tenth" || f === "twelfth") && Number(value) > limits[f]) return true;
    return needsTick(f) && !draft.confirmed.includes(f);
  });
}

export function incomplete(key: Step, draft: Interview, limits = defaultLimits) {
  return incompleteFields(key, draft, limits)[0];
}

export function submissionError({ outcome, reason, interview: draft }: Submission, limits = defaultLimits) {
  if (outcome === "flag" && !reason.trim()) return "Give a reason for the review.";
  for (const key of steps) {
    if (outcome === "approve" && !draft.done.includes(key)) return `Complete ${titles[key]} before approval.`;
    const field = incomplete(key, draft, limits);
    if (draft.done.includes(key) && field) return `Check ${labels[field]} in ${titles[key]}.`;
  }
  if (draft.flags.some(flag => flag.field && !fieldsFor(flag.step, draft.answers).includes(flag.field))) {
    return "Remove flags for fields that no longer apply.";
  }
  return null;
}

export function interviewLines(draft: Interview, key: Step) {
  const a = draft.answers;
  const lines: string[] = [];
  for (const f of fieldsFor(key, a)) {
    if (f === "fees") {
      for (const row of draft.fees) if (row.support || row.grades) lines.push(`Fee support · ${row.grades} — ${row.support}`);
    } else if (a[f] && (!needsTick(f) || draft.confirmed.includes(f))) {
      const value = f === "annual" ? "₹" + Number(a[f]).toLocaleString("en-IN") : a[f];
      lines.push(`${labels[f]} — ${value}`);
    }
  }
  if (key === "housing") lines.push(...visitChecks(a));
  if (draft.notes[key]?.trim()) lines.push(draft.notes[key]!);
  return lines;
}

export function visitChecks(a: Interview["answers"]) {
  const checks: string[] = [];
  if (a.home === "Rental") checks.push(EB_CARD_HANDOFF_TEXT);
  if (a.home === "Owned" || a.property === "Yes") checks.push("Check ownership documents during the visit.");
  if (a.loan === "Yes") checks.push("Check loan documents during the visit.");
  return checks;
}

export function flagText(flag: Interview["flags"][number]) {
  return `${flag.field ? labels[flag.field] : titles[flag.step]} — ${flag.reason}`;
}

export function interviewComments(interview: Interview, outcome?: Submission["outcome"], reason?: string) {
  return [
    ...(reason ? [`${outcome === "flag" ? "Review required" : "Decision note"} — ${reason}`] : []),
    ...interview.flags.map(flagText),
    ...steps.flatMap(key => interviewLines(interview, key)),
  ].join("\n");
}

export function toVerification(id: string, name: string, input: Submission): TeleVerificationRecord {
  const { outcome, interview, version, reason } = input;
  const a = interview.answers;
  const items: TeleVerificationRecord["items"] = [];
  for (const { key } of CHECKLIST_FIELDS) {
    const group = key === "marks_totals" ? "schooling" : key;
    const flags = interview.flags.filter(flag => {
      if (flag.step !== group) return false;
      if (group !== "schooling") return true;
      const marks = flag.field === "tenth" || flag.field === "twelfth";
      return key === "marks_totals" ? marks : !marks;
    });
    if (!interview.done.includes(group) && !flags.length) continue;
    items.push({ key, state: flags.length ? "doubtful" : "verified",
      quickReasons: flags.map(flagText), note: key === "marks_totals" ? "" : interview.notes[group] ?? "",
      sendToPv: !!flags.length || (key === "housing" && (a.loan === "Yes" || a.home === "Owned" || a.property === "Yes")),
    });
  }
  return {
    applicationId: id, volunteerName: name, interview, outcome, reason,
    decision: outcome === "approve" ? "selected" : outcome === "reject" ? "rejected" : "pending",
    schoolingType: a.government === "Yes" ? "govt_75" : a.schoolType === "CBSE" ? "cbse" : a.schoolType === "Matriculation" ? "matric" : "other",
    schoolingAnswer: a.government === "Yes" ? (a.eligible === "Yes" ? a.why : a.ineligible) ?? "" : interview.fees.map(f => `${f.grades} — ${f.support}`).join("\n"),
    housingType: a.home === "Owned" ? "owned" : a.home === "Rental" ? "rental" : "other",
    hasProperties: a.property === "Yes", propertyNote: [a.propertyDetails, a.loanDetails].filter(Boolean).join("\n"),
    monthlyRevenueText: a.monthly || "", courseChoice: a.course || "", courseReason: a.motivation || "",
    items, extraPvNote: reason, decidedBy: "tv_volunteer", updatedAt: new Date().toISOString(), version: version + 1, comments: interviewComments(interview, outcome, reason),
  };
}
