# Résumé left panel · five card groups

[Reference index](README.md) · [Shared layout](01-shell.md) · [Card catalogue](18-cards.md)

## Container

Mount this inside the left half of [Student résumé](14-resume.md). Use full height, vertical overflow, 16px padding and gaps, #F5F5F2 surface, #111111 ink and 13px Geist sans. This panel departs from the rest of the app. White cards use 10px corners, a 2px near-black edge and a 3px hard shadow. With motion allowed, the five groups fade in while rising 12px over 250ms with delays of 0, 50, 100, 150 and 200ms.

### 1. Identity and score

Sticky at top, z=20. Left is a 64px square with a circular 48px #FFC20E initials tile and a small orange warning dot. Use first and last initials, first two characters for one name, AP fallback. The warning is always present. Beside it put name, course, district and gender tags, then phone and truncated email with separate clipboard buttons. Swap each copy indicator for 1.5 seconds. Right-align Trust Score, large figure and verdict.

### 2. Verification strip

A 460px minimum-width five-column grid scrolls horizontally. Order is Aadhaar, Community, Income, 12th, 10th. Each tile stacks uppercase category, status icon and word. Use a green check, red X, grey minus or orange triangle. Add the gold 2px selection ring with a 2px offset. Clicking selects the matching right-side document. It does not submit a decision.

A missing attachment or absent comparison can yield Missing. Identity, community and income use the single comparison verdict. A 12th total, year, registration or subject discrepancy overrides a matching total. For 10th, test total and year. The strip and right selectors can disagree when parsing is incomplete.

### 3. Needs Attention

Show issue count or All Clear. The inner list scrolls at 160px. Order red high, orange medium, grey low. High covers total, subject, income, Aadhaar or community mismatches and out-of-range subject values. Medium covers year, 12th registration and digits-versus-words conflicts. Low covers subjects absent from the form and missing uploads. A colored marker precedes the bold field and reason.

### 4. Entered vs Read Verification

Black caption strip with item count, sticky header and a table body constrained to 260px. Columns are Field, Entered, Read from Document, Status. Order 12th total, passing year, register number, 10th total and passing year, then each parsed 12th subject. Keep mismatch rows pink. Other rows are white. Use Match, Mismatch, Conflict, Not entered or Pending with the appropriate glyph. The screenshot at laptop height illustrates clipping from flex shrink.

### 5. Personal & Family Record

Stack until 768px, then two columns. Left has father and occupation, district and localized annual income prefixed Rs. Right has mother and occupation, PIN code, masked last four digits and community. Use muted uppercase labels, strong values and em dashes for absent entries.

## Visual reference

### Tall viewport showing the comparison rows, 1600 × 1200

![Tall viewport showing the comparison rows, 1600 × 1200](screens/resume-bottom.png)

## Source details

[components/ApplicantResumeLeftPanel.tsx · lines 1–868](../../src/components/ApplicantResumeLeftPanel.tsx#L1-L868)

<details>
<summary>Show original markup and behavior</summary>

```tsx
"use client";

import { useMemo, useState } from "react";
import type { MappedApplicant } from "@/lib/importer/types";
import type { ParsedDocumentResult, ParsedFieldComparison } from "@/lib/parser/parserValidator";
import type { ApplicantScoreReport } from "@/lib/scorer/scorerService";
import {
  Check,
  Copy,
  AlertTriangle,
  X,
  Minus,
  CheckCircle2,
  Phone,
  Mail,
} from "lucide-react";

interface LeftPanelProps {
  mapped: MappedApplicant;
  scoreReport: ApplicantScoreReport | null;
  byCat: Record<string, ParsedDocumentResult | null>;
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  hasDoc: (cat: string) => boolean;
  findField: (cat: string, name: string) => ParsedFieldComparison | null;
}

interface IssueItem {
  id: string;
  severity: "high" | "medium" | "low";
  field: string;
  reason: string;
}

interface TableRowData {
  key: string;
  field: string;
  entered: string;
  read: string;
  status: "match" | "mismatch" | "missing_in_form" | "ocr_conflict" | "pending";
}

export default function ApplicantResumeLeftPanel({
  mapped,
  scoreReport,
  byCat,
  selectedCategory,
  onSelectCategory,
  hasDoc,
  findField,
}: LeftPanelProps) {
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  // Field comparisons
  const total12 = findField("12th_marksheet", "12th Total Marks");
  const year12 = findField("12th_marksheet", "12th Year of Passing");
  const reg12 = findField("12th_marksheet", "12th Register No");

  const total10 = findField("10th_marksheet", "10th Total Marks");
  const year10 = findField("10th_marksheet", "10th Year of Passing");

  const aadhaarField = findField("aadhaar_card", "Aadhaar Last 4 Digits");
  const communityField = findField("community_certificate", "Community Category");
  const incomeField = findField("income_certificate", "Annual Family Income");

  // Initials for avatar fallback
  const initials = useMemo(() => {
    const parts = (mapped.personal.full_name || "").trim().split(/\s+/);
    if (!parts.length || !parts[0]) return "AP";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }, [mapped.personal.full_name]);

  const copyToClipboard = (text: string, type: "phone" | "email") => {
    if (!text || text === "—") return;
    navigator.clipboard.writeText(text);
    if (type === "phone") {
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 1500);
    } else {
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 1500);
    }
  };

  // 1) Status Calculation for Verification Strip
  const stripTiles = useMemo(() => {
    // 1. Aadhaar
    const aadhaarPresent = hasDoc("aadhaar_card");
    let aadhaarStatus: "verified" | "mismatch" | "missing" | "pending" = "missing";
    if (!aadhaarPresent) {
      aadhaarStatus = "missing";
    } else if (aadhaarField?.verdict === "match") {
      aadhaarStatus = "verified";
    } else if (aadhaarField?.verdict === "mismatch") {
      aadhaarStatus = "mismatch";
    } else {
      aadhaarStatus = aadhaarField ? "pending" : "missing";
    }

    // 2. Community
    const communityPresent = hasDoc("community_certificate");
    let communityStatus: "verified" | "mismatch" | "missing" | "pending" = "missing";
    if (!communityPresent) {
      communityStatus = "missing";
    } else if (communityField?.verdict === "match") {
      communityStatus = "verified";
    } else if (communityField?.verdict === "mismatch") {
      communityStatus = "mismatch";
    } else {
      communityStatus = communityField ? "pending" : "missing";
    }

    // 3. Income
    const incomePresent = hasDoc("income_certificate");
    let incomeStatus: "verified" | "mismatch" | "missing" | "pending" = "missing";
    if (!incomePresent) {
      incomeStatus = "missing";
    } else if (incomeField?.verdict === "match") {
      incomeStatus = "verified";
    } else if (incomeField?.verdict === "mismatch") {
      incomeStatus = "mismatch";
    } else {
      incomeStatus = incomeField ? "pending" : "missing";
    }

    // 4. 12th
    const marks12Present = hasDoc("12th_marksheet");
    let marks12Status: "verified" | "mismatch" | "missing" | "pending" = "missing";
    const sub12Mismatch = (byCat["12th_marksheet"]?.subjects ?? []).some(
      (s) => s.verdict === "mismatch" || s.verdict === "out_of_range"
    );
    if (!marks12Present) {
      marks12Status = "missing";
    } else if (
      total12?.verdict === "mismatch" ||
      sub12Mismatch ||
      year12?.verdict === "mismatch" ||
      reg12?.verdict === "mismatch"
    ) {
      marks12Status = "mismatch";
    } else if (total12?.verdict === "match") {
      marks12Status = "verified";
    } else {
      marks12Status = total12 ? "pending" : "missing";
    }

    // 5. 10th
    const marks10Present = hasDoc("10th_marksheet");
    let marks10Status: "verified" | "mismatch" | "missing" | "pending" = "missing";
    if (!marks10Present) {
      marks10Status = "missing";
    } else if (total10?.verdict === "mismatch" || year10?.verdict === "mismatch") {
      marks10Status = "mismatch";
    } else if (total10?.verdict === "match") {
      marks10Status = "verified";
    } else {
      marks10Status = total10 ? "pending" : "missing";
    }

    return [
      { key: "aadhaar_card", label: "AADHAAR", status: aadhaarStatus },
      { key: "community_certificate", label: "COMMUNITY", status: communityStatus },
      { key: "income_certificate", label: "INCOME", status: incomeStatus },
      { key: "12th_marksheet", label: "12TH", status: marks12Status },
      { key: "10th_marksheet", label: "10TH", status: marks10Status },
    ];
  }, [
    hasDoc,
    aadhaarField,
    communityField,
    incomeField,
    total12,
    year12,
    reg12,
    total10,
    year10,
    byCat,
  ]);

  // 2) Issues Summary List (Sorted: High/Red -> Medium/Orange -> Low/Grey)
  const issues = useMemo(() => {
    const list: IssueItem[] = [];

    // High: Mark mismatches
    if (total12?.verdict === "mismatch") {
      list.push({
        id: "12th-total",
        severity: "high",
        field: "12th Total Marks",
        reason: `entered ${mapped.academic_12th.total_marks ?? "—"}, read ${total12.ocr_value ?? "—"}`,
      });
    }
    if (total10?.verdict === "mismatch") {
      list.push({
        id: "10th-total",
        severity: "high",
        field: "10th Total Marks",
        reason: `entered ${mapped.academic_10th.total_marks ?? "—"}, read ${total10.ocr_value ?? "—"}`,
      });
    }
    (byCat["12th_marksheet"]?.subjects ?? []).forEach((sub) => {
      if (sub.verdict === "mismatch" || sub.verdict === "out_of_range") {
        list.push({
          id: `sub-${sub.subject}`,
          severity: "high",
          field: sub.subject,
          reason: `entered ${sub.form_marks ?? "—"}, read ${sub.ocr_marks ?? "—"}`,
        });
      }
    });
    if (incomeField?.verdict === "mismatch") {
      list.push({
        id: "income",
        severity: "high",
        field: "Annual Income",
        reason: `entered Rs. ${mapped.parents.annual_family_income?.toLocaleString() ?? "—"}, read Rs. ${incomeField.ocr_value ?? "—"}`,
      });
    }
    if (aadhaarField?.verdict === "mismatch") {
      list.push({
        id: "aadhaar",
        severity: "high",
        field: "Aadhaar",
        reason: `entered ${mapped.personal.aadhaar_masked?.slice(-4) ?? "—"}, read ${aadhaarField.ocr_value ?? "—"}`,
      });
    }
    if (communityField?.verdict === "mismatch") {
      list.push({
        id: "community",
        severity: "high",
        field: "Community",
        reason: `entered ${mapped.personal.community ?? "—"}, read ${communityField.ocr_value ?? "—"}`,
      });
    }

    // Medium: Year, register, conflict
    if (year12?.verdict === "mismatch") {
      list.push({
        id: "12th-year",
        severity: "medium",
        field: "12th Year",
        reason: `entered ${mapped.academic_12th.year_of_passing ?? "—"}, read ${year12.ocr_value ?? "—"}`,
      });
    }
    if (reg12?.verdict === "mismatch") {
      list.push({
        id: "12th-reg",
        severity: "medium",
        field: "12th Register No",
        reason: `entered ${mapped.academic_12th.register_number ?? "—"}, read ${reg12.ocr_value ?? "—"}`,
      });
    }
    if (year10?.verdict === "mismatch") {
      list.push({
        id: "10th-year",
        severity: "medium",
        field: "10th Year",
        reason: `entered ${mapped.academic_10th.year_of_passing ?? "—"}, read ${year10.ocr_value ?? "—"}`,
      });
    }
    (byCat["12th_marksheet"]?.subjects ?? []).forEach((sub) => {
      if (sub.verdict === "ocr_conflict") {
        list.push({
          id: `conflict-${sub.subject}`,
          severity: "medium",
          field: `${sub.subject} Conflict`,
          reason: `digits (${sub.ocr_digits ?? "?"}) ≠ words (${sub.ocr_words_value ?? "?"})`,
        });
      }
    });

    // Low: Not in form or not uploaded
    (byCat["12th_marksheet"]?.subjects ?? []).forEach((sub) => {
      if (sub.verdict === "missing_in_form") {
        list.push({
          id: `missing-form-${sub.subject}`,
          severity: "low",
          field: sub.subject,
          reason: `read ${sub.ocr_marks ?? "?"}, not in form`,
        });
      }
    });

    const expectedDocs = [
      { key: "12th_marksheet", label: "12th Marksheet" },
      { key: "10th_marksheet", label: "10th Marksheet" },
      { key: "aadhaar_card", label: "Aadhaar Card" },
      { key: "community_certificate", label: "Community Certificate" },
      { key: "income_certificate", label: "Income Certificate" },
    ];
    expectedDocs.forEach((d) => {
      if (!hasDoc(d.key)) {
        list.push({
          id: `missing-doc-${d.key}`,
          severity: "low",
          field: d.label,
          reason: "not uploaded",
        });
      }
    });

    // Sort order: high -> medium -> low
    const weight = { high: 1, medium: 2, low: 3 };
    return list.sort((a, b) => weight[a.severity] - weight[b.severity]);
  }, [
    total12,
    total10,
    year12,
    reg12,
    year10,
    incomeField,
    aadhaarField,
    communityField,
    byCat,
    mapped,
    hasDoc,
  ]);

  // 3) Table Rows (12th total, 12th year, 12th reg, 10th total, 10th year, then each subject)
  const tableRows = useMemo(() => {
    const rows: TableRowData[] = [
      {
        key: "12th_total",
        field: "12th Total Marks",
        entered: mapped.academic_12th.total_marks != null ? String(mapped.academic_12th.total_marks) : "—",
        read: total12?.ocr_value ?? (hasDoc("12th_marksheet") ? "—" : "Not uploaded"),
        status:
          !hasDoc("12th_marksheet")
            ? "missing_in_form"
            : total12?.verdict === "match"
            ? "match"
            : total12?.verdict === "mismatch"
            ? "mismatch"
            : "pending",
      },
      {
        key: "12th_year",
        field: "12th Passing Year",
        entered: mapped.academic_12th.year_of_passing != null ? String(mapped.academic_12th.year_of_passing) : "—",
        read: year12?.ocr_value ?? (hasDoc("12th_marksheet") ? "—" : "Not uploaded"),
        status:
          !hasDoc("12th_marksheet")
            ? "missing_in_form"
            : year12?.verdict === "match"
            ? "match"
            : year12?.verdict === "mismatch"
            ? "mismatch"
            : "pending",
      },
      {
        key: "12th_reg",
        field: "12th Register No",
        entered: mapped.academic_12th.register_number || "—",
        read: reg12?.ocr_value ?? (hasDoc("12th_marksheet") ? "—" : "Not uploaded"),
        status:
          !hasDoc("12th_marksheet")
            ? "missing_in_form"
            : reg12?.verdict === "match"
            ? "match"
            : reg12?.verdict === "mismatch"
            ? "mismatch"
            : "pending",
      },
      {
        key: "10th_total",
        field: "10th Total Marks",
        entered: mapped.academic_10th.total_marks != null ? String(mapped.academic_10th.total_marks) : "—",
        read: total10?.ocr_value ?? (hasDoc("10th_marksheet") ? "—" : "Not uploaded"),
        status:
          !hasDoc("10th_marksheet")
            ? "missing_in_form"
            : total10?.verdict === "match"
            ? "match"
            : total10?.verdict === "mismatch"
            ? "mismatch"
            : "pending",
      },
      {
        key: "10th_year",
        field: "10th Passing Year",
        entered: mapped.academic_10th.year_of_passing != null ? String(mapped.academic_10th.year_of_passing) : "—",
        read: year10?.ocr_value ?? (hasDoc("10th_marksheet") ? "—" : "Not uploaded"),
        status:
          !hasDoc("10th_marksheet")
            ? "missing_in_form"
            : year10?.verdict === "match"
            ? "match"
            : year10?.verdict === "mismatch"
            ? "mismatch"
            : "pending",
      },
    ];

    // Append 12th subjects
    const subjects = byCat["12th_marksheet"]?.subjects ?? [];
    subjects.forEach((sub) => {
      rows.push({
        key: `sub_${sub.subject}`,
        field: sub.subject,
        entered: sub.form_marks != null ? String(sub.form_marks) : "Not entered",
        read: sub.ocr_marks != null ? String(sub.ocr_marks) : "—",
        status:
          sub.verdict === "match"
            ? "match"
            : sub.verdict === "missing_in_form"
            ? "missing_in_form"
            : sub.verdict === "ocr_conflict"
            ? "ocr_conflict"
            : "mismatch",
      });
    });

    return rows;
  }, [
    mapped.academic_12th,
    mapped.academic_10th,
    total12,
    year12,
    reg12,
    total10,
    year10,
    byCat,
    hasDoc,
  ]);

  // Gender colors
  const genderLower = (mapped.personal.gender || "").toLowerCase();
  const isFemale = genderLower.includes("female") || genderLower === "f";
  const isMale = genderLower.includes("male") || genderLower === "m";

  // Score verdict formatting
  const verdict = scoreReport?.verdict ?? "Pending";
  const verdictStyle =
    verdict === "Verified"
      ? "bg-[#DDF5E6] text-[#16834A] border-2 border-[#111111]"
      : verdict === "Flagged"
      ? "bg-[#FCE4E1] text-[#C83434] border-2 border-[#111111]"
      : "bg-[#FFF0D9] text-[#B85A12] border-2 border-[#111111]";

  return (
    <div className="h-full overflow-y-auto bg-[#F5F5F2] p-4 flex flex-col gap-4 font-sans text-[13px] text-[#111111]">
      <style>{`
        @keyframes maatramFadeRise {
          from {
            opacity: 0;
            transform: translateY(12px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @media (prefers-reduced-motion: no-preference) {
          .animate-section-1 { animation: maatramFadeRise 250ms ease-out 0ms both; }
          .animate-section-2 { animation: maatramFadeRise 250ms ease-out 50ms both; }
          .animate-section-3 { animation: maatramFadeRise 250ms ease-out 100ms both; }
          .animate-section-4 { animation: maatramFadeRise 250ms ease-out 150ms both; }
          .animate-section-5 { animation: maatramFadeRise 250ms ease-out 200ms both; }
        }
      `}</style>

      {/* 1) IDENTITY HEADER CARD (Sticky at top) */}
      <section
        aria-label="Applicant Identity and Trust Score"
        className="sticky top-0 z-20 bg-white border-2 border-[#111111] rounded-[10px] p-3.5 md:p-4 shadow-[3px_3px_0_#111] animate-section-1"
      >
        <div className="flex items-start justify-between gap-3">
          {/* Photo / Initials Fallback */}
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className="w-16 h-16 min-w-16 min-h-16 rounded-[8px] border-2 border-[#111111] bg-[#F5F5F2] flex items-center justify-center relative shrink-0 shadow-[2px_2px_0_#111]"
              title="Applicant Photo Status"
            >
              <div
                className="w-12 h-12 rounded-full bg-[#FFC20E] border-2 border-[#111111] flex items-center justify-center font-mono font-bold text-base text-[#111111]"
                aria-label={`Initials ${initials}`}
              >
                {initials}
              </div>
              {/* Quality/Missing Warning Dot */}
              <span
                className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#B85A12] border-2 border-white"
                title="Photo unverified or missing"
                aria-label="Photo unverified or missing warning"
              />
            </div>

            {/* Name, Tags & Contacts */}
            <div className="min-w-0 space-y-1.5">
              <h1 className="text-[22px] md:text-[24px] font-bold text-[#111111] leading-tight truncate">
                {mapped.personal.full_name || "Applicant"}
              </h1>

              {/* Tags for course, district, gender */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2 py-0.5 bg-[#FFC20E]/20 text-[#111111] border border-[#111111] rounded-[6px] text-[10px] font-mono uppercase tracking-[0.1em] font-semibold">
                  {mapped.interested_stream || "General"}
                </span>
                <span className="px-2 py-0.5 bg-[#F5F5F2] text-[#111111] border border-[#111111] rounded-[6px] text-[10px] font-mono uppercase tracking-[0.1em]">
                  {mapped.address.district || "Unspecified"}
                </span>
                <span
                  className={`px-2 py-0.5 border border-[#111111] rounded-[6px] text-[10px] font-mono uppercase tracking-[0.1em] font-semibold ${
                    isFemale
                      ? "bg-[#FCE4E1] text-[#C83434]"
                      : isMale
                      ? "bg-[#E5EDFF] text-[#2457C5]"
                      : "bg-[#F5F5F2] text-[#111111]"
                  }`}
                >
                  {mapped.personal.gender || "Gender N/A"}
                </span>
              </div>

              {/* Under name: Phone & Email with copy buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-0.5 text-xs font-mono text-[#111111]">
                <div className="inline-flex items-center gap-1 bg-[#F5F5F2] px-2 py-0.5 border border-[#111111] rounded-[4px]">
                  <Phone className="w-3 h-3 text-black/60 shrink-0" aria-hidden="true" />
                  <span>{mapped.personal.mobile || "—"}</span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(mapped.personal.mobile, "phone")}
                    aria-label="Copy phone number"
                    title={copiedPhone ? "Copied!" : "Copy phone number"}
                    className="p-0.5 hover:bg-black/10 rounded focus-visible:outline-2 focus-visible:outline-[#111111] cursor-pointer"
                  >
                    {copiedPhone ? (
                      <Check className="w-3 h-3 text-[#16834A]" />
                    ) : (
                      <Copy className="w-3 h-3 text-black/70" />
                    )}
                  </button>
                </div>

                <div className="inline-flex items-center gap-1 bg-[#F5F5F2] px-2 py-0.5 border border-[#111111] rounded-[4px]">
                  <Mail className="w-3 h-3 text-black/60 shrink-0" aria-hidden="true" />
                  <span className="truncate max-w-[160px] md:max-w-[200px]">
                    {mapped.personal.email || "—"}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(mapped.personal.email, "email")}
                    aria-label="Copy email address"
                    title={copiedEmail ? "Copied!" : "Copy email address"}
                    className="p-0.5 hover:bg-black/10 rounded focus-visible:outline-2 focus-visible:outline-[#111111] cursor-pointer"
                  >
                    {copiedEmail ? (
                      <Check className="w-3 h-3 text-[#16834A]" />
                    ) : (
                      <Copy className="w-3 h-3 text-black/70" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right side: Trust Score & Verdict Pill */}
          <div className="flex flex-col items-end shrink-0 pl-2">
            <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-black/60">
              TRUST SCORE
            </span>
            <div className="text-[34px] md:text-[36px] font-mono font-bold leading-none text-[#111111] my-1">
              {scoreReport?.trust_score ?? "—"}
            </div>
            <div
              className={`px-2.5 py-0.5 rounded-[6px] text-[10px] font-mono font-bold uppercase tracking-[0.1em] shadow-[2px_2px_0_#111] flex items-center gap-1 ${verdictStyle}`}
              aria-label={`Verdict: ${verdict}`}
            >
              {verdict === "Verified" ? (
                <Check className="w-3 h-3 shrink-0" />
              ) : verdict === "Flagged" ? (
                <X className="w-3 h-3 shrink-0" />
              ) : (
                <AlertTriangle className="w-3 h-3 shrink-0" />
              )}
              <span>{verdict}</span>
            </div>
          </div>
        </div>
      </section>

      {/* 2) VERIFICATION STRIP (Row of 5 equal tiles, horizontally scrollable on mobile) */}
      <section aria-label="Verification Document Strip" className="animate-section-2">
        <div className="overflow-x-auto pb-1 -mx-1 px-1">
          <div className="grid grid-cols-5 gap-2 min-w-[460px]">
            {stripTiles.map((tile) => {
              const active = selectedCategory === tile.key;
              const isVerified = tile.status === "verified";
              const isMismatch = tile.status === "mismatch";
              const isMissing = tile.status === "missing";

              const colorCls = isVerified
                ? "bg-[#DDF5E6] text-[#16834A] border-2 border-[#111111]"
                : isMismatch
                ? "bg-[#FCE4E1] text-[#C83434] border-2 border-[#111111]"
                : isMissing
                ? "bg-[#F5F5F2] text-[#666666] border-2 border-[#111111]"
                : "bg-[#FFF0D9] text-[#B85A12] border-2 border-[#111111]";

              const statusWord = isVerified
                ? "Verified"
                : isMismatch
                ? "Mismatch"
                : isMissing
                ? "Missing"
                : "Pending";

              return (
                <button
                  key={tile.key}
                  type="button"
                  onClick={() => onSelectCategory(tile.key)}
                  aria-label={`${tile.label} document: ${statusWord}${active ? ", currently viewed" : ""}`}
                  className={`p-2.5 rounded-[10px] flex flex-col items-center justify-center gap-1 cursor-pointer transition-all duration-150 shadow-[3px_3px_0_#111] hover:-translate-x-[1px] hover:-translate-y-[1px] hover:shadow-[4px_4px_0_#111] active:translate-x-0 active:translate-y-0 active:shadow-[2px_2px_0_#111] focus-visible:outline-2 focus-visible:outline-[#111111] ${colorCls} ${
                    active ? "ring-2 ring-[#FFC20E] ring-offset-2 ring-offset-[#F5F5F2]" : ""
                  }`}
                >
                  <span className="text-[10px] font-mono uppercase tracking-[0.1em] font-bold text-[#111111]">
                    {tile.label}
                  </span>
                  <div className="my-0.5">
                    {isVerified ? (
                      <Check className="w-5 h-5 shrink-0 stroke-[2.5]" aria-hidden="true" />
                    ) : isMismatch ? (
                      <X className="w-5 h-5 shrink-0 stroke-[2.5]" aria-hidden="true" />
                    ) : isMissing ? (
                      <Minus className="w-5 h-5 shrink-0 stroke-[2.5]" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 shrink-0 stroke-[2.5]" aria-hidden="true" />
                    )}
                  </div>
                  <span className="text-[11px] font-mono font-bold leading-none">
                    {statusWord}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3) ISSUES SUMMARY (Needs Attention) */}
      <section
        aria-label="Issues Summary"
        className="bg-white border-2 border-[#111111] rounded-[10px] p-3 md:p-3.5 shadow-[3px_3px_0_#111] animate-section-3"
      >
        <div className="flex items-center justify-between pb-2 mb-2 border-b border-black/10">
          <span className="text-[11px] font-mono uppercase tracking-[0.1em] font-bold text-[#111111]">
            Needs Attention
          </span>
          {issues.length > 0 ? (
            <span className="px-2 py-0.5 bg-[#FFF0D9] text-[#B85A12] border border-[#111111] rounded-[4px] text-[10px] font-mono font-bold">
              {issues.length} {issues.length === 1 ? "flag" : "flags"}
            </span>
          ) : (
            <span className="px-2 py-0.5 bg-[#DDF5E6] text-[#16834A] border border-[#111111] rounded-[4px] text-[10px] font-mono font-bold">
              All Clear
            </span>
          )}
        </div>

        {issues.length === 0 ? (
          <div className="flex items-center gap-2 px-3 py-2 bg-[#DDF5E6] border border-[#16834A] rounded-[8px] text-[#16834A] font-bold text-[13px]">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>No issues found</span>
          </div>
        ) : (
          <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-1">
            {issues.map((issue) => {
              const dotColor =
                issue.severity === "high"
                  ? "bg-[#C83434]"
                  : issue.severity === "medium"
                  ? "bg-[#B85A12]"
                  : "bg-[#666666]";

              return (
                <div
                  key={issue.id}
                  className="flex items-start gap-2 text-[12px] md:text-[13px] leading-tight py-0.5"
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 mt-1 ${dotColor}`}
                    title={`Severity: ${issue.severity}`}
                    aria-label={`Severity: ${issue.severity}`}
                  />
                  <div className="min-w-0">
                    <span className="font-bold text-[#111111] mr-1.5">{issue.field}:</span>
                    <span className="text-black/80">{issue.reason}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4) ENTERED VS READ TABLE (Sticky header, no zebras, mismatch highlighted) */}
      <section
        aria-label="Entered versus Read Verification Table"
        className="border-2 border-[#111111] rounded-[10px] overflow-hidden bg-white shadow-[3px_3px_0_#111] animate-section-4 flex flex-col"
      >
        <div className="bg-[#111111] text-white px-3.5 py-1.5 flex items-center justify-between">
          <span className="text-[11px] font-mono uppercase tracking-[0.1em] font-bold">
            Entered vs Read Verification
          </span>
          <span className="text-[10px] font-mono text-white/70">
            {tableRows.length} Items Evaluated
          </span>
        </div>

        <div className="overflow-x-auto max-h-[260px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="sticky top-0 bg-[#F5F5F2] border-b-2 border-[#111111] z-10 font-mono text-[10px] uppercase tracking-[0.1em] text-[#111111]">
              <tr>
                <th scope="col" className="px-3 py-2 font-bold">
                  Field
                </th>
                <th scope="col" className="px-3 py-2 font-bold">
                  Entered
                </th>
                <th scope="col" className="px-3 py-2 font-bold">
                  Read from Document
                </th>
                <th scope="col" className="px-3 py-2 font-bold text-right">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10">
              {tableRows.map((row) => {
                const isMismatch = row.status === "mismatch";
                const isMatch = row.status === "match";

                return (
                  <tr
                    key={row.key}
                    className={`transition-colors ${
                      isMismatch ? "bg-[#FCE4E1]" : "bg-white"
                    }`}
                  >
                    <td className="px-3 py-2 font-semibold text-[#111111] whitespace-nowrap">
                      {row.field}
                    </td>
                    <td className="px-3 py-2 font-mono text-black/85 whitespace-nowrap">
                      {row.entered}
                    </td>
                    <td className="px-3 py-2 font-mono text-[#111111] font-semibold whitespace-nowrap">
                      {row.read}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      {isMatch ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#DDF5E6] text-[#16834A] border border-[#111111] rounded-[4px] text-[10px] font-mono font-bold">
                          <Check className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                          Match
                        </span>
                      ) : isMismatch ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#FCE4E1] text-[#C83434] border border-[#111111] rounded-[4px] text-[10px] font-mono font-bold">
                          <X className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                          Mismatch
                        </span>
                      ) : row.status === "ocr_conflict" ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#FFF0D9] text-[#B85A12] border border-[#111111] rounded-[4px] text-[10px] font-mono font-bold">
                          <AlertTriangle className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                          Conflict
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-1.5 py-0.5 bg-[#F5F5F2] text-[#666666] border border-[#111111] rounded-[4px] text-[10px] font-mono">
                          {row.status === "missing_in_form" ? "Not entered" : "Pending"}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5) PERSONAL AND FAMILY DETAILS (Two-column block below table) */}
      <section
        aria-label="Personal and Family Details"
        className="bg-white border-2 border-[#111111] rounded-[10px] p-3.5 shadow-[3px_3px_0_#111] animate-section-5"
      >
        <div className="text-[11px] font-mono uppercase tracking-[0.1em] font-bold text-[#111111] pb-1.5 mb-2.5 border-b border-black/10">
          Personal &amp; Family Record
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-2.5 text-[13px]">
          {/* Column 1 */}
          <div className="space-y-2">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-black/60 block">
                Father
              </span>
              <div className="font-bold text-[#111111]">
                {mapped.parents.father_name || "—"}
              </div>
              <div className="text-[12px] text-black/70">
                {mapped.parents.father_occupation || "Occupation: —"}
              </div>
            </div>

            <div>
              <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-black/60 block">
                District
              </span>
              <div className="font-bold text-[#111111]">
                {mapped.address.district || "—"}
              </div>
            </div>

            <div>
              <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-black/60 block">
                Annual Family Income
              </span>
              <div className="font-bold font-mono text-[#111111]">
                {mapped.parents.annual_family_income !== null
                  ? `Rs. ${mapped.parents.annual_family_income.toLocaleString()}`
                  : "—"}
              </div>
            </div>
          </div>

          {/* Column 2 */}
          <div className="space-y-2">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-black/60 block">
                Mother
              </span>
              <div className="font-bold text-[#111111]">
                {mapped.parents.mother_name || "—"}
              </div>
              <div className="text-[12px] text-black/70">
                {mapped.parents.mother_occupation || "Occupation: —"}
              </div>
            </div>

            <div>
              <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-black/60 block">
                PIN Code
              </span>
              <div className="font-bold font-mono text-[#111111]">
                {mapped.address.pincode || "—"}
              </div>
            </div>

            <div>
              <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-black/60 block">
                Aadhaar (Masked) &amp; Community
              </span>
              <div className="font-mono text-xs font-bold text-[#111111]">
                {mapped.personal.aadhaar_masked
                  ? `XXXX-XXXX-${mapped.personal.aadhaar_masked.slice(-4)}`
                  : "—"}{" "}
                · {mapped.personal.community || "—"}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
```

</details>
