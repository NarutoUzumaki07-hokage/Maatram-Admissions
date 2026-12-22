"use client";

import { useMemo, useState } from "react";
import type { MappedApplicant } from "@/lib/importer/types";
import { getApplicantSectionStatus } from "@/lib/importer/validator";
import type { PreprocessorItem } from "@/lib/preprocessor/preprocessorService";
import { EXPECTED_DOCS } from "@/components/ApplicantInspectorModal";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  XCircle,
} from "lucide-react";

const CATEGORY_MATCH_TOKENS: Record<string, string[]> = {
  "10th_marksheet": ["10th", "sslc", "marks10"],
  "12th_marksheet": ["12th", "hsc", "marks12"],
  aadhaar_card: ["aadhar", "aadhaar"],
  community_certificate: ["community"],
  income_certificate: ["income"],
};

function matchPrep(
  prepItems: PreprocessorItem[],
  doc: { category: string; original_filename: string | null }
): PreprocessorItem | null {
  if (prepItems.length === 0) return null;
  const orig = (doc.original_filename ?? "").toLowerCase();
  if (orig) {
    const exact = prepItems.find((p) => p.original_filename.toLowerCase() === orig);
    if (exact) return exact;
  }
  const tokens = CATEGORY_MATCH_TOKENS[doc.category] ?? [];
  return (
    prepItems.find((p) => {
      const name = p.original_filename.toLowerCase();
      return tokens.some((t) => name.includes(t));
    }) ?? null
  );
}

function sectionHeaderTone(status: "complete" | "partial" | "missing"): string {
  if (status === "complete") return "bg-[#ECF3EE] text-[#244B34] border-[#B2CCB9]";
  if (status === "partial") return "bg-[#FAF4DF] text-[#4A3500] border-[#E5CD84]";
  return "bg-[#F7ECE9] text-[#7A2E1D] border-[#DCB5A9]";
}

function sectionLabel(status: "complete" | "partial" | "missing", filled: number, total: number): string {
  if (status === "complete") return `Complete · ${filled}/${total}`;
  if (status === "partial") return `Partial · ${filled}/${total}`;
  return `Missing · 0/${total}`;
}

function formatCheckLabel(raw: string): { label: string; kind: "mismatch" | "missing" | "other" } {
  const lower = raw.toLowerCase();
  const kind: "mismatch" | "missing" | "other" = lower.includes("mismatch")
    ? "mismatch"
    : lower.includes("missing")
      ? "missing"
      : "other";

  const [rawField, rawIssue] = raw.split("·").map((s) => s.trim());
  const prettyField = (rawField || raw)
    .replace(/^marks10\./i, "10th ")
    .replace(/^marks12\./i, "12th ")
    .replace(/^aadhaar\./i, "Aadhaar ")
    .replace(/^community certificate\./i, "Community ")
    .replace(/^income certificate\./i, "Income ")
    .replace(/^10$/i, "10th Total")
    .replace(/^12$/i, "12th Total")
    .replace(/\b\w/g, (c) => c.toUpperCase());

  return {
    label: rawIssue ? `${prettyField} — ${rawIssue}` : prettyField,
    kind,
  };
}

function FieldRow({ label, value, mono }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1 text-[13px]">
      <span className="text-[#6B655D] shrink-0">{label}</span>
      <span className={`text-right font-medium text-[#24211D] ${mono ? "font-mono tabular-nums" : ""}`}>
        {value}
      </span>
    </div>
  );
}

export default function ApplicantAllDetailsView({
  mapped,
  prepItems,
  reasons = [],
  onSelectDoc,
}: {
  mapped: MappedApplicant;
  prepItems: PreprocessorItem[];
  reasons?: string[];
  onSelectDoc?: (category: string) => void;
}) {
  const [showAllChecks, setShowAllChecks] = useState(false);
  const sections = getApplicantSectionStatus(mapped);
  const missingDocs = EXPECTED_DOCS.filter(
    (exp) => !mapped.documents.some((d) => d.category === exp.key)
  );

  const groupedChecks = useMemo(() => {
    const formatted = reasons.map(formatCheckLabel);
    return {
      mismatches: formatted.filter((f) => f.kind === "mismatch"),
      missing: formatted.filter((f) => f.kind === "missing"),
      other: formatted.filter((f) => f.kind === "other"),
    };
  }, [reasons]);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-[#FAF8F4] p-4 md:p-6 space-y-4 text-xs text-[#24211D]">
      {reasons.length > 0 && (
        <div className="bg-white border border-[rgba(38,33,27,0.09)] rounded-2xl px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-serif text-sm font-semibold text-[#24211D]">
                Verification checks ({reasons.length})
              </span>
              {groupedChecks.mismatches.length > 0 && (
                <span className="px-2.5 py-0.5 bg-[#F7ECE9] text-[#7A2E1D] border border-[#DCB5A9] rounded-full text-[11px] font-medium">
                  {groupedChecks.mismatches.length} mismatch{groupedChecks.mismatches.length > 1 ? "es" : ""}
                </span>
              )}
              {groupedChecks.missing.length > 0 && (
                <span className="px-2.5 py-0.5 bg-[#FAF4DF] text-[#4A3500] border border-[#E5CD84] rounded-full text-[11px] font-medium">
                  {groupedChecks.missing.length} missing in OCR
                </span>
              )}
              {groupedChecks.other.length > 0 && (
                <span className="px-2.5 py-0.5 bg-[#EEF2F7] text-[#2C4768] border border-[#B9CAE1] rounded-full text-[11px] font-medium">
                  {groupedChecks.other.length} other
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowAllChecks((v) => !v)}
              className="inline-flex items-center gap-1 px-3 py-1 bg-[#F5F2EB] border border-[rgba(38,33,27,0.09)] rounded-full text-[11px] font-medium text-[#24211D] hover:bg-[#FAF4DF] cursor-pointer motion-safe:transition-colors"
            >
              {showAllChecks ? "Hide details" : "View details"}
              {showAllChecks ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          {showAllChecks && (
            <div className="mt-3 pt-3 border-t border-[rgba(38,33,27,0.09)] flex flex-wrap gap-1.5">
              {groupedChecks.mismatches.map((item, i) => (
                <span key={`m-${i}`} className="px-2.5 py-1 bg-[#F7ECE9] text-[#7A2E1D] rounded-full text-[11px] font-medium">
                  {item.label}
                </span>
              ))}
              {groupedChecks.other.map((item, i) => (
                <span key={`o-${i}`} className="px-2.5 py-1 bg-[#EEF2F7] text-[#2C4768] rounded-full text-[11px] font-medium">
                  {item.label}
                </span>
              ))}
              {groupedChecks.missing.map((item, i) => (
                <span key={`x-${i}`} className="px-2.5 py-1 bg-[#FAF4DF] text-[#4A3500] rounded-full text-[11px] font-medium">
                  {item.label}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Section 1 */}
        <section className="bg-white border border-[rgba(38,33,27,0.09)] rounded-[20px] overflow-hidden">
          <div className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 ${sectionHeaderTone(sections[0].status)}`}>
            <h3 className="font-serif text-[15px] font-semibold">1. Personal Information</h3>
            <span className="text-[11px] font-medium">{sectionLabel(sections[0].status, sections[0].filledCount, sections[0].totalCount)}</span>
          </div>
          <div className="p-4 divide-y divide-[rgba(38,33,27,0.06)]">
            <FieldRow label="Name" value={mapped.personal.full_name || "—"} />
            <FieldRow label="DOB · Gender" value={`${mapped.personal.dob || "—"} · ${mapped.personal.gender || "—"}`} />
            <FieldRow label="Mobile" value={mapped.personal.mobile || "—"} mono />
            <FieldRow label="Email" value={<span className="truncate max-w-[190px] inline-block">{mapped.personal.email || "—"}</span>} />
            <FieldRow label="Aadhaar" value={mapped.personal.aadhaar_masked || "—"} mono />
            <FieldRow label="Community" value={mapped.personal.community || "—"} />
          </div>
        </section>

        {/* Section 2 */}
        <section className="bg-white border border-[rgba(38,33,27,0.09)] rounded-[20px] overflow-hidden">
          <div className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 ${sectionHeaderTone(sections[1].status)}`}>
            <h3 className="font-serif text-[15px] font-semibold">2. Parent &amp; Income</h3>
            <span className="text-[11px] font-medium">{sectionLabel(sections[1].status, sections[1].filledCount, sections[1].totalCount)}</span>
          </div>
          <div className="p-4 divide-y divide-[rgba(38,33,27,0.06)]">
            <FieldRow label="Father" value={mapped.parents.father_name || "—"} />
            <FieldRow label="Mother" value={mapped.parents.mother_name || "—"} />
            <FieldRow
              label="Annual Income"
              mono
              value={
                mapped.parents.annual_family_income !== null
                  ? `Rs. ${mapped.parents.annual_family_income.toLocaleString()}`
                  : "—"
              }
            />
            <FieldRow label="Siblings" value={mapped.parents.num_siblings ?? (mapped.parents.sibling_info || "—")} />
          </div>
        </section>

        {/* Section 3 */}
        <section className="bg-white border border-[rgba(38,33,27,0.09)] rounded-[20px] overflow-hidden">
          <div className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 ${sectionHeaderTone(sections[2].status)}`}>
            <h3 className="font-serif text-[15px] font-semibold">3. Address</h3>
            <span className="text-[11px] font-medium">{sectionLabel(sections[2].status, sections[2].filledCount, sections[2].totalCount)}</span>
          </div>
          <div className="p-4 divide-y divide-[rgba(38,33,27,0.06)]">
            <FieldRow label="District" value={mapped.address.district || "—"} />
            <FieldRow label="Pincode" value={mapped.address.pincode || "—"} mono />
            <FieldRow label="State" value={mapped.address.state || "—"} />
            <div className="pt-2 space-y-0.5 text-[13px]">
              <span className="text-[#6B655D] block text-xs">Permanent address</span>
              <p className="font-medium text-[#24211D] leading-snug">
                {mapped.address.permanent_address || mapped.address.communication_address || mapped.address.door_street || "—"}
              </p>
            </div>
          </div>
        </section>

        {/* Section 4 */}
        <section className="bg-white border border-[rgba(38,33,27,0.09)] rounded-[20px] overflow-hidden">
          <div className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 ${sectionHeaderTone(sections[3].status)}`}>
            <h3 className="font-serif text-[15px] font-semibold">4. 10th Academics</h3>
            <span className="text-[11px] font-medium">{sectionLabel(sections[3].status, sections[3].filledCount, sections[3].totalCount)}</span>
          </div>
          <div className="p-4 divide-y divide-[rgba(38,33,27,0.06)]">
            <FieldRow label="Board" value={mapped.academic_10th.board || "—"} />
            <FieldRow label="Register No" value={mapped.academic_10th.register_number || "—"} mono />
            <FieldRow label="Marks" value={`${mapped.academic_10th.total_marks ?? "—"} / ${mapped.academic_10th.max_marks ?? "—"}`} mono />
            <FieldRow label="Percentage" value={mapped.academic_10th.percentage !== null ? `${mapped.academic_10th.percentage}%` : "—"} mono />
          </div>
        </section>

        {/* Section 5 */}
        <section className="bg-white border border-[rgba(38,33,27,0.09)] rounded-[20px] overflow-hidden">
          <div className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 ${sectionHeaderTone(sections[4].status)}`}>
            <h3 className="font-serif text-[15px] font-semibold">5. 12th Academics</h3>
            <span className="text-[11px] font-medium">{sectionLabel(sections[4].status, sections[4].filledCount, sections[4].totalCount)}</span>
          </div>
          <div className="p-4 space-y-2.5">
            <div className="divide-y divide-[rgba(38,33,27,0.06)]">
              <FieldRow label="Board · Reg" value={`${mapped.academic_12th.board || "—"} · ${mapped.academic_12th.register_number || "—"}`} />
              <FieldRow
                label="Total"
                mono
                value={`${mapped.academic_12th.total_marks ?? "—"} / ${mapped.academic_12th.max_marks ?? "—"} (${mapped.academic_12th.percentage !== null ? `${mapped.academic_12th.percentage}%` : "—"})`}
              />
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs pt-2 border-t border-[rgba(38,33,27,0.08)]">
              {mapped.academic_12th.subjects.length > 0 ? (
                mapped.academic_12th.subjects.map((s) => (
                  <div key={s.name} className="flex justify-between gap-2">
                    <span className="truncate text-[#5C564E]">{s.name}</span>
                    <b className="font-mono tabular-nums text-[#24211D]">{s.marks}</b>
                  </div>
                ))
              ) : (
                <span className="text-[#6B655D]">No subjects mapped</span>
              )}
            </div>
          </div>
        </section>

        {/* Section 6 */}
        <section className="bg-white border border-[rgba(38,33,27,0.09)] rounded-[20px] overflow-hidden">
          <div className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 ${sectionHeaderTone(sections[5].status)}`}>
            <h3 className="font-serif text-[15px] font-semibold">6. Interested Stream</h3>
            <span className="text-[11px] font-medium">{sectionLabel(sections[5].status, sections[5].filledCount, sections[5].totalCount)}</span>
          </div>
          <div className="p-5 flex items-center justify-start">
            <span className="rounded-full border border-[#E5CD84] bg-[#FAF4DF] px-4 py-1.5 font-serif text-lg font-semibold text-[#4A3500]">
              {mapped.interested_stream || "Not Selected"}
            </span>
          </div>
        </section>
      </div>

      {/* Section 7: Document Uploads */}
      <section className="bg-white border border-[rgba(38,33,27,0.09)] rounded-[20px] overflow-hidden">
        <div className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${sectionHeaderTone(sections[6].status)}`}>
          <h3 className="font-serif text-[15px] font-semibold">7. Document Uploads</h3>
          <span className="text-[11px] font-medium tabular-nums">{mapped.documents.length}/5 attached</span>
        </div>

        <div className="p-4 space-y-3">
          {missingDocs.length > 0 && (
            <div className="bg-[#F7ECE9] border border-[#DCB5A9] px-3.5 py-2.5 text-[#7A2E1D] flex items-center gap-2 text-xs font-medium rounded-xl">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Missing document{missingDocs.length > 1 ? "s" : ""}:{" "}
                {missingDocs.map((m) => m.label).join(", ")}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {EXPECTED_DOCS.map((exp) => {
              const doc = mapped.documents.find((d) => d.category === exp.key);
              const matchedPrep = doc ? matchPrep(prepItems, doc) : null;
              const isHttpLink = Boolean(doc?.drive_reference && /^https?:\/\//i.test(doc.drive_reference));

              if (!doc) {
                return (
                  <div
                    key={exp.key}
                    className="p-3.5 border border-[#DCB5A9] bg-[#F7ECE9] rounded-2xl flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="font-semibold text-xs text-[#24211D]">{exp.label}</span>
                      <XCircle className="w-4 h-4 text-[#7A2E1D] shrink-0" />
                    </div>
                    <div className="space-y-1">
                      <span className="inline-block px-2 py-0.5 bg-[#7A2E1D] text-white rounded-full text-[10px] font-medium">
                        Missing
                      </span>
                      <div className="text-[11px] text-[#7A2E1D]">Not uploaded in form</div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={exp.key}
                  role={onSelectDoc ? "button" : undefined}
                  tabIndex={onSelectDoc ? 0 : undefined}
                  onClick={() => onSelectDoc?.(exp.key)}
                  onKeyDown={(e) => {
                    if (onSelectDoc && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      onSelectDoc(exp.key);
                    }
                  }}
                  className="p-3.5 border border-[#B2CCB9] bg-[#ECF3EE] hover:bg-[#E1EDE4] rounded-2xl motion-safe:transition-colors cursor-pointer flex flex-col justify-between gap-2.5"
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="font-semibold text-xs text-[#24211D]">{exp.label}</span>
                    <CheckCircle2 className="w-4 h-4 text-[#244B34] shrink-0" />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="px-2 py-0.5 bg-[#244B34] text-white rounded-full text-[10px] font-medium">
                        Attached
                      </span>
                      {matchedPrep && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                            matchedPrep.readability_verdict === "READABLE"
                              ? "bg-[#FAF4DF] text-[#4A3500] border border-[#E5CD84]"
                              : "bg-[#F7ECE9] text-[#7A2E1D] border border-[#DCB5A9]"
                          }`}
                        >
                          {matchedPrep.readability_verdict}
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] truncate text-[#5C564E]" title={doc.drive_reference ?? ""}>
                      {doc.original_filename ?? doc.drive_reference ?? exp.label}
                    </div>

                    {isHttpLink && (
                      <a
                        href={doc.drive_reference!}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2C4768] underline underline-offset-2 hover:text-[#24211D]"
                      >
                        Open source file <ExternalLink className="w-3 h-3" />
                      </a>
                    )}

                    {onSelectDoc && (
                      <div className="text-[10px] font-medium text-[#244B34]/80 pt-0.5">
                        Open in OCR Results →
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
