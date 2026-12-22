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
      ? "bg-[#ECF3EE] text-[#244B34] border border-[#B2CCB9]"
      : verdict === "Flagged"
      ? "bg-[#F7ECE9] text-[#7A2E1D] border border-[#DCB5A9]"
      : "bg-[#FAF4DF] text-[#4A3500] border border-[#E5CD84]";

  return (
    <div className="h-full overflow-y-auto bg-[#FAF8F4] p-4 flex flex-col gap-4 font-sans text-[13px] text-[#24211D]">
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
        className="sticky top-0 z-20 bg-white border border-black/10 rounded-2xl p-3.5 md:p-4 animate-section-1"
      >
        <div className="flex items-start justify-between gap-3">
          {/* Photo / Initials Fallback */}
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className="w-14 h-14 min-w-14 min-h-14 rounded-2xl border border-black/10 bg-[#FAF8F4] flex items-center justify-center relative shrink-0"
              title="Applicant Photo Status"
            >
              <div
                className="w-11 h-11 rounded-full bg-[#FFC20E] flex items-center justify-center font-mono font-bold text-sm text-[#24211D]"
                aria-label={`Initials ${initials}`}
              >
                {initials}
              </div>
              <span
                className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-[#D97706] border-2 border-white"
                title="Photo unverified or missing"
                aria-label="Photo unverified or missing warning"
              />
            </div>

            {/* Name, Tags & Contacts */}
            <div className="min-w-0 space-y-1.5">
              <h1 className="font-serif text-[21px] md:text-[23px] font-semibold text-[#24211D] leading-tight truncate">
                {mapped.personal.full_name || "Applicant"}
              </h1>

              {/* Tags for course, district, gender */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2.5 py-0.5 bg-[#FAF4DF] text-[#4A3500] border border-[#E5CD84] rounded-full text-[10px] font-semibold">
                  {mapped.interested_stream || "General"}
                </span>
                <span className="px-2.5 py-0.5 bg-[#F3EFE9] text-[#4A3F31] border border-black/10 rounded-full text-[10px] font-semibold">
                  {mapped.address.district || "Unspecified"}
                </span>
                <span
                  className={`px-2.5 py-0.5 border rounded-full text-[10px] font-semibold ${
                    isFemale
                      ? "bg-[#F7ECE9] text-[#7A2E1D] border-[#DCB5A9]"
                      : isMale
                      ? "bg-[#EEF2F7] text-[#2C4768] border-[#B9CAE1]"
                      : "bg-[#F3EFE9] text-[#4A3F31] border-black/10"
                  }`}
                >
                  {mapped.personal.gender || "Gender N/A"}
                </span>
              </div>

              {/* Under name: Phone & Email with copy buttons */}
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs font-mono text-[#24211D]">
                <div className="inline-flex items-center gap-1 bg-[#FAF8F4] px-2.5 py-0.5 border border-black/10 rounded-lg">
                  <Phone className="w-3 h-3 text-[#6B655D] shrink-0" aria-hidden="true" />
                  <span>{mapped.personal.mobile || "—"}</span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(mapped.personal.mobile, "phone")}
                    aria-label="Copy phone number"
                    title={copiedPhone ? "Copied!" : "Copy phone number"}
                    className="p-0.5 hover:bg-black/5 rounded cursor-pointer"
                  >
                    {copiedPhone ? (
                      <Check className="w-3 h-3 text-[#244B34]" />
                    ) : (
                      <Copy className="w-3 h-3 text-[#6B655D]" />
                    )}
                  </button>
                </div>

                <div className="inline-flex items-center gap-1 bg-[#FAF8F4] px-2.5 py-0.5 border border-black/10 rounded-lg">
                  <Mail className="w-3 h-3 text-[#6B655D] shrink-0" aria-hidden="true" />
                  <span className="truncate max-w-[160px] md:max-w-[200px]">
                    {mapped.personal.email || "—"}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(mapped.personal.email, "email")}
                    aria-label="Copy email address"
                    title={copiedEmail ? "Copied!" : "Copy email address"}
                    className="p-0.5 hover:bg-black/5 rounded cursor-pointer"
                  >
                    {copiedEmail ? (
                      <Check className="w-3 h-3 text-[#244B34]" />
                    ) : (
                      <Copy className="w-3 h-3 text-[#6B655D]" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right side: Trust Score & Verdict Pill */}
          <div className="flex flex-col items-end shrink-0 pl-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6B655D]">
              Trust Score
            </span>
            <div className="text-[32px] md:text-[34px] font-mono font-bold leading-none text-[#24211D] my-1 tabular-nums">
              {scoreReport?.trust_score ?? "—"}
            </div>
            <div
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1 ${verdictStyle}`}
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

      {/* 2) VERIFICATION STRIP (Row of 5 equal pastel tiles) */}
      <section aria-label="Verification Document Strip" className="animate-section-2">
        <div className="overflow-x-auto pb-1 -mx-1 px-1">
          <div className="grid grid-cols-5 gap-2 min-w-[460px]">
            {stripTiles.map((tile) => {
              const active = selectedCategory === tile.key;
              const isVerified = tile.status === "verified";
              const isMismatch = tile.status === "mismatch";
              const isMissing = tile.status === "missing";

              const colorCls = isVerified
                ? "bg-[#ECF3EE] text-[#244B34] border-[#B2CCB9]"
                : isMismatch
                ? "bg-[#F7ECE9] text-[#7A2E1D] border-[#DCB5A9]"
                : isMissing
                ? "bg-[#F4EFE7] text-[#5C564E] border-[#D7CBB8]"
                : "bg-[#FAF4DF] text-[#4A3500] border-[#E5CD84]";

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
                  className={`p-2.5 rounded-2xl border flex flex-col items-center justify-center gap-1 cursor-pointer transition-all duration-150 hover:-translate-y-0.5 ${colorCls} ${
                    active ? "ring-2 ring-[#FFC20E] ring-offset-2 ring-offset-[#FAF8F4]" : ""
                  }`}
                >
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-[#24211D]">
                    {tile.label}
                  </span>
                  <div className="my-0.5">
                    {isVerified ? (
                      <Check className="w-4 h-4 shrink-0 stroke-[2.5]" aria-hidden="true" />
                    ) : isMismatch ? (
                      <X className="w-4 h-4 shrink-0 stroke-[2.5]" aria-hidden="true" />
                    ) : isMissing ? (
                      <Minus className="w-4 h-4 shrink-0 stroke-[2.5]" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0 stroke-[2.5]" aria-hidden="true" />
                    )}
                  </div>
                  <span className="text-[11px] font-semibold leading-none">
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
        className="bg-white border border-black/10 rounded-2xl p-3.5 animate-section-3"
      >
        <div className="flex items-center justify-between pb-2 mb-2 border-b border-black/10">
          <span className="text-[11px] uppercase tracking-wider font-semibold text-[#5C564E]">
            Needs Attention
          </span>
          {issues.length > 0 ? (
            <span className="px-2.5 py-0.5 bg-[#FAF4DF] text-[#4A3500] border border-[#E5CD84] rounded-full text-[10px] font-semibold">
              {issues.length} {issues.length === 1 ? "flag" : "flags"}
            </span>
          ) : (
            <span className="px-2.5 py-0.5 bg-[#ECF3EE] text-[#244B34] border border-[#B2CCB9] rounded-full text-[10px] font-semibold">
              All Clear
            </span>
          )}
        </div>

        {issues.length === 0 ? (
          <div className="flex items-center gap-2 px-3 py-2 bg-[#ECF3EE] border border-[#B2CCB9] rounded-xl text-[#244B34] font-semibold text-[13px]">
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
                  ? "bg-[#D97706]"
                  : "bg-[#6B655D]";

              return (
                <div
                  key={issue.id}
                  className="flex items-start gap-2 text-[12px] md:text-[13px] leading-tight py-0.5"
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 mt-1.5 ${dotColor}`}
                    title={`Severity: ${issue.severity}`}
                    aria-label={`Severity: ${issue.severity}`}
                  />
                  <div className="min-w-0">
                    <span className="font-semibold text-[#24211D] mr-1.5">{issue.field}:</span>
                    <span className="text-[#5C564E]">{issue.reason}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4) ENTERED VS READ TABLE */}
      <section
        aria-label="Entered versus Read Verification Table"
        className="border border-black/10 rounded-2xl overflow-hidden bg-white animate-section-4 flex flex-col"
      >
        <div className="bg-[#F5F2EB] border-b border-black/10 px-3.5 py-2 flex items-center justify-between">
          <span className="text-[11px] uppercase tracking-wider font-semibold text-[#24211D]">
            Entered vs Read Verification
          </span>
          <span className="text-[11px] font-mono text-[#6B655D]">
            {tableRows.length} Items
          </span>
        </div>

        <div className="overflow-x-auto max-h-[260px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="sticky top-0 bg-[#FAF8F4] border-b border-black/10 z-10 text-[10px] uppercase tracking-wider text-[#5C564E]">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Field
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Entered
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Read from Document
                </th>
                <th scope="col" className="px-3 py-2 font-semibold text-right">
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
                      isMismatch ? "bg-[#F7ECE9]/65" : "bg-white"
                    }`}
                  >
                    <td className="px-3 py-2 font-medium text-[#24211D] whitespace-nowrap">
                      {row.field}
                    </td>
                    <td className="px-3 py-2 font-mono text-[#5C564E] whitespace-nowrap">
                      {row.entered}
                    </td>
                    <td className="px-3 py-2 font-mono text-[#24211D] font-semibold whitespace-nowrap">
                      {row.read}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      {isMatch ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#ECF3EE] text-[#244B34] border border-[#B2CCB9] rounded-full text-[10px] font-semibold">
                          <Check className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                          Match
                        </span>
                      ) : isMismatch ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#F7ECE9] text-[#7A2E1D] border border-[#DCB5A9] rounded-full text-[10px] font-semibold">
                          <X className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                          Mismatch
                        </span>
                      ) : row.status === "ocr_conflict" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#FAF4DF] text-[#4A3500] border border-[#E5CD84] rounded-full text-[10px] font-semibold">
                          <AlertTriangle className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                          Conflict
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 bg-[#F3EFE9] text-[#5C564E] border border-black/10 rounded-full text-[10px]">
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

      {/* 5) PERSONAL AND FAMILY DETAILS */}
      <section
        aria-label="Personal and Family Details"
        className="bg-white border border-black/10 rounded-2xl p-4 animate-section-5"
      >
        <div className="text-[11px] uppercase tracking-wider font-semibold text-[#5C564E] pb-2 mb-3 border-b border-black/10">
          Personal &amp; Family Record
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-2.5 text-[13px]">
          <div className="space-y-2">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#6B655D] block">
                Father
              </span>
              <div className="font-semibold text-[#24211D]">
                {mapped.parents.father_name || "—"}
              </div>
              <div className="text-[12px] text-[#5C564E]">
                {mapped.parents.father_occupation || "Occupation: —"}
              </div>
            </div>

            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#6B655D] block">
                District
              </span>
              <div className="font-semibold text-[#24211D]">
                {mapped.address.district || "—"}
              </div>
            </div>

            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#6B655D] block">
                Annual Family Income
              </span>
              <div className="font-semibold font-mono text-[#24211D]">
                {mapped.parents.annual_family_income !== null
                  ? `Rs. ${mapped.parents.annual_family_income.toLocaleString()}`
                  : "—"}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#6B655D] block">
                Mother
              </span>
              <div className="font-semibold text-[#24211D]">
                {mapped.parents.mother_name || "—"}
              </div>
              <div className="text-[12px] text-[#5C564E]">
                {mapped.parents.mother_occupation || "Occupation: —"}
              </div>
            </div>

            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#6B655D] block">
                PIN Code
              </span>
              <div className="font-semibold font-mono text-[#24211D]">
                {mapped.address.pincode || "—"}
              </div>
            </div>

            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#6B655D] block">
                Aadhaar (Masked) &amp; Community
              </span>
              <div className="font-mono text-xs font-semibold text-[#24211D]">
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
