"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { MappedApplicant } from "@/lib/importer/types";
import type { PreprocessorItem } from "@/lib/preprocessor/preprocessorService";
import type { ParsedDocumentResult } from "@/lib/parser/parserValidator";
import type { ApplicantScoreReport } from "@/lib/scorer/scorerService";
import { StudentAvatar } from "@/app/tv-admin/StudentAvatar";
import ApplicantAllDetailsView from "@/components/ApplicantAllDetailsView";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  IdCard,
  Mail,
  RefreshCw,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";

const DOC_ORDER: readonly {
  key: string;
  label: string;
  icon: LucideIcon;
}[] = [
  { key: "10th_marksheet", label: "10th Marksheet", icon: Award },
  { key: "12th_marksheet", label: "12th Marksheet", icon: FileText },
  { key: "aadhaar_card", label: "Aadhaar Card", icon: IdCard },
  { key: "community_certificate", label: "Community Certificate", icon: Users },
  { key: "income_certificate", label: "Income Certificate", icon: Wallet },
];

const CATEGORY_TOKENS: Record<string, string[]> = {
  "10th_marksheet": ["10th", "sslc", "marks10"],
  "12th_marksheet": ["12th", "hsc", "marks12"],
  aadhaar_card: ["aadhar", "aadhaar"],
  community_certificate: ["community"],
  income_certificate: ["income"],
};

function matchByCategory<T extends { layout_type?: string; original_filename?: string }>(
  list: T[],
  category: string,
): T | null {
  const byLayout = list.find((item) => item.layout_type === category);
  if (byLayout) return byLayout;
  const tokens = CATEGORY_TOKENS[category] ?? [];
  return (
    list.find((item) => {
      const name = (item.original_filename ?? "").toLowerCase();
      return tokens.some((t) => name.includes(t));
    }) ?? null
  );
}

function resolveGender(raw: string | null | undefined): "boy" | "girl" | "neutral" {
  const value = (raw ?? "").trim().toLowerCase();
  if (value === "male" || value === "boy" || value === "m") return "boy";
  if (value === "female" || value === "girl" || value === "f") return "girl";
  return "neutral";
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "MA";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function buildSparklinePoints(ratios: number[]): string {
  if (ratios.length === 0) return "0,44 220,44";
  const step = ratios.length > 1 ? 204 / (ratios.length - 1) : 0;
  return ratios
    .map((r, idx) => {
      const x = 8 + idx * step;
      const clamped = Math.min(1, Math.max(0, r));
      const y = 46 - clamped * 34;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

export default function ApplicantResumeModal({
  applicantId,
  onDecision,
  mapped,
  scoreReport,
  prepItems: allPrep,
  parsedDocs,
  canPrev,
  canNext,
  isAlreadyApproved = false,
  accessCode,
  docIdByCategory,
  applicationMeta,
  layout = "modal",
  backLabel = "Back",
  footerSlot,
  onPrev,
  onNext,
  onClose,
}: {
  applicantId: string;
  onDecision?: (decision: "accept_entered" | "reject", reason: string) => void;
  mapped: MappedApplicant;
  scoreReport: ApplicantScoreReport | null;
  prepItems: PreprocessorItem[];
  parsedDocs: ParsedDocumentResult[];
  canPrev: boolean;
  canNext: boolean;
  isAlreadyApproved?: boolean;
  accessCode?: string;
  docIdByCategory?: Partial<Record<string, string>>;
  applicationMeta?: {
    version?: string;
    eligibility?: "unresolved" | "globally_rejected" | "meets_cutoff";
    totalSource?: "matched_marksheet" | "admin_marksheet" | null;
    confirmedTotal?: number | null;
    queue?: string;
    onHold?: boolean;
    ocrEngine?: string | null;
  };
  layout?: "modal" | "page";
  backLabel?: string;
  footerSlot?: React.ReactNode;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<"ocr_results" | "all_details">("ocr_results");
  const [selectedCategory, setSelectedCategory] = useState<string>("12th_marksheet");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmInput, setConfirmInput] = useState(
    applicationMeta?.confirmedTotal != null ? String(applicationMeta.confirmedTotal) : "",
  );
  const [docPreview, setDocPreview] = useState<{ key: string; url: string; isPdf: boolean } | null>(
    null,
  );
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [copiedField, setCopiedField] = useState<"phone" | "email" | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function openDocumentDrawer(cat: string) {
    setSelectedCategory(cat);
    setDrawerOpen(true);
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (drawerOpen) setDrawerOpen(false);
        else onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, drawerOpen]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const prepItems = useMemo(
    () => allPrep.filter((item) => item.applicant_id === applicantId),
    [allPrep, applicantId],
  );
  const byCat = useMemo(() => {
    const docIds = new Set(prepItems.map((item) => item.doc_id));
    const map: Record<string, ParsedDocumentResult | null> = {};
    for (const exp of DOC_ORDER) {
      map[exp.key] =
        parsedDocs.find((d) => docIds.has(d.doc_id) && d.layout_type === exp.key) ?? null;
    }
    return map;
  }, [parsedDocs, prepItems]);

  const hasDoc = (cat: string) => mapped.documents.some((d) => d.category === cat);
  const activeDocMeta = mapped.documents.find((d) => d.category === selectedCategory);
  const activeDocLabel =
    DOC_ORDER.find((d) => d.key === selectedCategory)?.label ?? selectedCategory;
  const activePrep = matchByCategory(prepItems, selectedCategory);
  const activePrepPage = activePrep?.pages[0] ?? null;
  const activeParsed = byCat[selectedCategory] ?? null;
  const activeDocumentId = docIdByCategory?.[selectedCategory];
  const activePreviewKey = `${applicantId}:${selectedCategory}:${activeDocumentId ?? ""}`;

  useEffect(() => {
    if (activePrepPage || !accessCode || !activeDocumentId) return;
    let active = true;
    let objectUrl: string | null = null;
    queueMicrotask(() => {
      if (active) setLoadingPreview(true);
    });

    fetch(
      `/api/dashboard/document?applicationId=${encodeURIComponent(applicantId)}&documentId=${encodeURIComponent(activeDocumentId)}`,
      { headers: { Authorization: `Bearer ${accessCode}` } },
    )
      .then(async (res) => {
        if (!res.ok) return null;
        const contentType = res.headers.get("content-type") ?? "";
        const blob = await res.blob();
        return { blob, isPdf: contentType.includes("pdf") };
      })
      .then((result) => {
        if (!active || !result) return;
        objectUrl = URL.createObjectURL(result.blob);
        setDocPreview({ key: activePreviewKey, url: objectUrl, isPdf: result.isPdf });
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingPreview(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [activePrepPage, accessCode, applicantId, activeDocumentId, activePreviewKey]);

  function copyContact(field: "phone" | "email", value: string) {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedField(field);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedField(null), 1500);
  }

  async function quickDecide(decision: "accept_entered" | "reject" | "hold" | "unhold" | "reopen") {
    setSaving(true);
    try {
      setSaveError(null);
      const reason =
        decision === "accept_entered"
          ? "Verified from Applicant inspector"
          : decision === "reject"
            ? "Rejected from applicant inspector"
            : decision === "reopen"
              ? "Reopened by Super Admin for re-verification"
              : decision === "hold"
                ? "Placed on hold by Super Admin"
                : "Hold released by Super Admin";

      if (accessCode && applicationMeta?.version) {
        const isReopen = decision === "reopen";
        const url = isReopen
          ? `/api/v1/applications/${encodeURIComponent(applicantId)}/reopen`
          : `/api/v1/applications/${encodeURIComponent(applicantId)}/decisions`;
        const mappedDecision = decision === "accept_entered" ? "approve" : decision;
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessCode}`,
            "X-Application-Version": applicationMeta.version,
          },
          body: JSON.stringify(isReopen ? { reason } : { decision: mappedDecision, reason }),
        });
        if (!response.ok) {
          const payload = (await response.json().catch(() => ({}))) as { error?: string };
          if (payload.error === "VERSION_CONFLICT") {
            setSaveError("Updated by another admin — click Refresh.");
            return;
          }
          if (payload.error === "APPROVAL_BLOCKED") {
            setSaveError("Blocked: confirm 12th total >= 490 & resolve open flags first.");
            return;
          }
          setSaveError(payload.error || "Decision could not be saved.");
          return;
        }
        onDecision?.(decision === "reject" ? "reject" : "accept_entered", reason);
        if (decision === "accept_entered" || decision === "reject") {
          if (canNext) onNext();
          else onClose();
        }
        return;
      }

      if (decision !== "accept_entered" && decision !== "reject") return;
      const response = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicant_id: applicantId,
          decision,
          reason,
          reviewer_id: "Admin Reviewer",
        }),
      });
      if (!response.ok) throw new Error();
      onDecision?.(decision, reason);
      if (canNext) onNext();
      else onClose();
    } catch {
      setSaveError("Decision could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function saveConfirmedTotal() {
    if (!accessCode || !applicationMeta?.version) return;
    const total = Number(confirmInput.trim());
    if (!Number.isInteger(total) || total < 0 || total > 600) {
      setSaveError("Enter a valid Class 12 total (0–600).");
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const response = await fetch(
        `/api/v1/applications/${encodeURIComponent(applicantId)}/confirmed-total`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessCode}`,
            "X-Application-Version": applicationMeta.version,
          },
          body: JSON.stringify({
            confirmed_total: total,
            reason: "Verified printed Class 12 total from inspector",
          }),
        },
      );
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setSaveError(
          payload.error === "VERSION_CONFLICT"
            ? "Updated by another admin — click Refresh."
            : payload.error || "Could not save confirmed total.",
        );
        return;
      }
      onDecision?.("accept_entered", "Confirmed Class 12 total");
    } catch {
      setSaveError("Could not save confirmed total.");
    } finally {
      setSaving(false);
    }
  }

  async function retryActiveDocument() {
    if (!accessCode || !applicationMeta?.version || !activeDocumentId) return;
    setSaving(true);
    setSaveError(null);
    try {
      const response = await fetch(
        `/api/v1/applications/${encodeURIComponent(applicantId)}/documents/${encodeURIComponent(activeDocumentId)}/retries`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessCode}`,
            "X-Application-Version": applicationMeta.version,
          },
        },
      );
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setSaveError(
          payload.error === "VERSION_CONFLICT"
            ? "Updated by another admin — click Refresh."
            : payload.error === "JOB_ALREADY_ACTIVE"
              ? "Retry job already queued or running."
              : payload.error || "Could not queue document retry.",
        );
        return;
      }
      onDecision?.("accept_entered", "Document retry queued");
    } catch {
      setSaveError("Could not queue document retry.");
    } finally {
      setSaving(false);
    }
  }

  const isPage = layout === "page";
  const avatarGender = resolveGender(mapped.personal.gender);
  const fullName = mapped.personal.full_name || "Applicant";
  const confirmedOrReported =
    applicationMeta?.confirmedTotal ?? mapped.academic_12th.total_marks ?? null;
  const maxMarks =
    applicationMeta?.confirmedTotal != null ? 600 : (mapped.academic_12th.max_marks ?? 600);
  const pct =
    confirmedOrReported != null && maxMarks > 0
      ? ((confirmedOrReported / maxMarks) * 100).toFixed(1)
      : mapped.academic_12th.percentage != null
        ? mapped.academic_12th.percentage.toFixed(1)
        : null;
  const incomeText =
    mapped.parents.annual_family_income != null
      ? `Rs. ${mapped.parents.annual_family_income.toLocaleString("en-IN")}`
      : "not reported";
  const isGloballyRejected =
    applicationMeta?.eligibility === "globally_rejected" ||
    applicationMeta?.queue === "globally_rejected";

  const { matchedChecks, totalChecks, issueCount, sparkPoints, areaPath } = useMemo(() => {
    let matched = 0;
    let total = 0;
    let issues = 0;
    const ratios: number[] = [];

    for (const doc of DOC_ORDER) {
      const parsed = byCat[doc.key];
      if (!parsed) {
        ratios.push(mapped.documents.some((d) => d.category === doc.key) ? 0.35 : 0.08);
        continue;
      }
      const fieldTotal = parsed.fields.length + parsed.subjects.length;
      const fieldMatched =
        parsed.fields.filter((f) => f.verdict === "match").length +
        parsed.subjects.filter((s) => s.verdict === "match").length;
      matched += fieldMatched;
      total += fieldTotal;
      issues += parsed.mismatch_count + parsed.conflict_count;
      ratios.push(fieldTotal > 0 ? fieldMatched / fieldTotal : 0.75);
    }

    const pts = buildSparklinePoints(ratios);
    return {
      matchedChecks: matched,
      totalChecks: total,
      issueCount: issues,
      sparkPoints: pts,
      areaPath: `M 8,52 L ${pts.replaceAll(" ", " L ")} L 212,52 Z`,
    };
  }, [byCat, mapped.documents]);

  const verdictLabel =
    scoreReport?.verdict ?? (issueCount > 0 ? "Flagged" : totalChecks > 0 ? "Verified" : "Pending");
  const verdictToneClass =
    verdictLabel === "Verified"
      ? "bg-[#ECF3EE] text-[#244B34] border-[#B2CCB9]"
      : verdictLabel === "Flagged"
        ? "bg-[#F7ECE9] text-[#7A2E1D] border-[#DCB5A9]"
        : "bg-white text-[#433A6E] border-[#BCB5DA]";

  const shell = (
    <div
      role={isPage ? "region" : "dialog"}
      aria-modal={isPage ? undefined : "true"}
      aria-label="Applicant Verification Inspector"
      onClick={(e) => e.stopPropagation()}
      className={
        isPage
          ? "bg-[#FAF8F4] border border-[rgba(38,33,27,0.09)] rounded-[24px] w-full min-h-[calc(100dvh-140px)] flex flex-col overflow-hidden text-xs text-[#24211D]"
          : "bg-[#FAF8F4] border border-[rgba(38,33,27,0.09)] rounded-[24px] w-full max-w-[96vw] h-[92vh] flex flex-col overflow-hidden overflow-x-hidden text-xs text-[#24211D]"
      }
    >
      {/* Top utility bar */}
      <div className="bg-[#F5F2EB] border-b border-[rgba(38,33,27,0.09)] px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {isPage && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(38,33,27,0.12)] bg-white px-3 py-1.5 text-xs font-medium text-[#24211D] hover:bg-[#F3EFE9] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              {backLabel}
            </button>
          )}
          <div className="inline-flex border border-[rgba(38,33,27,0.09)] bg-white rounded-full p-0.5 overflow-hidden shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("ocr_results")}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2C4768] motion-safe:transition-colors ${
                activeTab === "ocr_results"
                  ? "bg-[#FAF4DF] text-[#4A3500]"
                  : "text-[#5C564E] hover:text-[#24211D]"
              }`}
            >
              OCR Results
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("all_details")}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2C4768] motion-safe:transition-colors ${
                activeTab === "all_details"
                  ? "bg-[#FAF4DF] text-[#4A3500]"
                  : "text-[#5C564E] hover:text-[#24211D]"
              }`}
            >
              All Sections
            </button>
          </div>
        </div>

        <span className="hidden md:inline font-serif text-base font-semibold text-[#24211D] truncate">
          {fullName}{" "}
          <span className="font-mono text-xs font-normal text-[#6B655D]">#{applicantId}</span>
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={!canPrev}
            onClick={onPrev}
            aria-label="Previous applicant"
            title="Previous applicant"
            className="p-1.5 bg-white text-[#24211D] border border-[rgba(38,33,27,0.09)] rounded-full hover:bg-[#F3EFE9] cursor-pointer disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!canNext}
            onClick={onNext}
            aria-label="Next applicant"
            title="Next applicant"
            className="p-1.5 bg-white text-[#24211D] border border-[rgba(38,33,27,0.09)] rounded-full hover:bg-[#F3EFE9] cursor-pointer disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
          {!isPage && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              title="Close (Esc)"
              className="p-1.5 bg-[#FAF4DF] text-[#4A3500] border border-[#E5CD84] rounded-full hover:bg-[#FFC20E] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Main scrollable content: Hero Bento Row + Bottom Section */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-5">
        {/* Hero Bento Row */}
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)] gap-4">
          {/* Left Wide Hero Card (Maatram Sun yellow) */}
          <section className="bg-[#FAF4DF] border border-[#E5CD84] rounded-[22px] p-5 flex flex-col sm:flex-row gap-5">
            <div className="bg-[#FFE999]/70 rounded-[18px] border border-[#E5CD84] p-3 grid place-items-center shrink-0 sm:w-[136px] min-h-[120px]">
              {avatarGender === "neutral" ? (
                <span className="h-16 w-16 rounded-full bg-white/85 border border-[#E5CD84] grid place-items-center font-serif text-xl font-semibold text-[#4A3500]">
                  {getInitials(fullName)}
                </span>
              ) : (
                <StudentAvatar gender={avatarGender} className="h-24 w-20" />
              )}
            </div>

            <div className="flex-1 min-w-0 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <h2 className="font-serif text-2xl sm:text-[26px] font-semibold leading-tight text-[#24211D] break-words">
                      {fullName}
                    </h2>
                    <span className="font-mono text-xs font-medium text-[#5C564E] tabular-nums">
                      #{applicantId}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4A3500]">
                    <span className="break-all">{mapped.personal.email || "No email"}</span>
                    <span aria-hidden="true" className="text-[#B3943A]">
                      ·
                    </span>
                    <span className="font-mono font-semibold tabular-nums whitespace-nowrap text-[#24211D]">
                      {mapped.personal.mobile || "No mobile"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label="Copy phone number"
                    title="Copy phone number"
                    disabled={!mapped.personal.mobile}
                    onClick={() => copyContact("phone", mapped.personal.mobile)}
                    className="h-8 w-8 rounded-[10px] border border-[#E5CD84] bg-white/85 text-[#4A3500] hover:bg-white grid place-items-center cursor-pointer disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
                  >
                    {copiedField === "phone" ? (
                      <Check className="w-3.5 h-3.5 text-[#244B34]" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="Copy email address"
                    title="Copy email address"
                    disabled={!mapped.personal.email}
                    onClick={() => copyContact("email", mapped.personal.email)}
                    className="h-8 w-8 rounded-[10px] border border-[#E5CD84] bg-white/85 text-[#4A3500] hover:bg-white grid place-items-center cursor-pointer disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
                  >
                    {copiedField === "email" ? (
                      <Check className="w-3.5 h-3.5 text-[#244B34]" aria-hidden="true" />
                    ) : (
                      <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {/* 4 metric tiles */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-[14px] border border-[#E5CD84]/80 bg-white/85 px-3 py-2.5">
                  <div className="text-[11px] font-medium text-[#5C564E]">12th Total</div>
                  <div className="mt-0.5 font-mono text-base font-semibold text-[#24211D] tabular-nums">
                    {confirmedOrReported != null ? `${confirmedOrReported}/600` : "—/600"}
                  </div>
                </div>
                <div className="rounded-[14px] border border-[#E5CD84]/80 bg-white/85 px-3 py-2.5">
                  <div className="text-[11px] font-medium text-[#5C564E]">Percent</div>
                  <div className="mt-0.5 font-mono text-base font-semibold text-[#24211D] tabular-nums">
                    {pct != null ? `${pct}%` : "—"}
                  </div>
                </div>
                <div className="rounded-[14px] border border-[#E5CD84]/80 bg-white/85 px-3 py-2.5">
                  <div className="text-[11px] font-medium text-[#5C564E]">Trust Score</div>
                  <div className="mt-0.5 font-mono text-base font-semibold text-[#24211D] tabular-nums">
                    {scoreReport?.trust_score ?? "—"}/100
                  </div>
                </div>
                <div className="rounded-[14px] border border-[#E5CD84]/80 bg-white/85 px-3 py-2.5">
                  <div className="text-[11px] font-medium text-[#5C564E]">Docs Ready</div>
                  <div className="mt-0.5 font-mono text-base font-semibold text-[#24211D] tabular-nums">
                    {mapped.documents.length}/5
                  </div>
                </div>
              </div>

              <p className="text-[13px] leading-relaxed text-[#4A3500]">
                {mapped.interested_stream ?? "General"} applicant from{" "}
                {mapped.address.district ?? "Tamil Nadu"} · Community{" "}
                {mapped.personal.community ?? "not listed"} · Annual family income {incomeText}.
              </p>

              {/* Contextual Actions */}
              {footerSlot ? (
                <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-[#E5CD84]/70">
                  {footerSlot}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E5CD84]/70">
                  {saveError && (
                    <span
                      role="alert"
                      className="px-3 py-1 bg-[#F7ECE9] text-[#7A2E1D] border border-[#DCB5A9] rounded-full font-semibold text-[11px]"
                    >
                      {saveError}
                    </span>
                  )}

                  {isAlreadyApproved ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#244B34] text-white rounded-full font-semibold text-xs">
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                      Approved Applicant
                    </span>
                  ) : isGloballyRejected ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#7A2E1D] text-white rounded-full font-semibold text-xs">
                      <X className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                      Globally Rejected (&lt; 490)
                    </span>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2 ml-auto">
                    {accessCode && applicationMeta?.version && !isAlreadyApproved && (
                      <div className="inline-flex items-center gap-1.5 bg-white border border-[rgba(38,33,27,0.14)] rounded-[10px] px-2.5 py-1">
                        <label className="sr-only" htmlFor="confirmed-total-input">
                          Confirmed 12th total
                        </label>
                        <input
                          id="confirmed-total-input"
                          type="number"
                          min={0}
                          max={600}
                          value={confirmInput}
                          onChange={(e) => setConfirmInput(e.target.value)}
                          placeholder="12th /600"
                          className="w-20 text-xs font-semibold font-mono text-[#24211D] bg-transparent focus:outline-none tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={saving}
                          onClick={saveConfirmedTotal}
                          className="px-2.5 py-1 bg-[#24211D] text-[#FFC20E] rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768]"
                        >
                          Confirm Total
                        </button>
                      </div>
                    )}

                    {(isAlreadyApproved || applicationMeta?.queue === "admin_rejected") &&
                      accessCode &&
                      applicationMeta?.version && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => quickDecide("reopen")}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white text-[#24211D] border border-[rgba(38,33,27,0.14)] rounded-[12px] hover:bg-[#F3EFE9] text-xs font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
                        >
                          Reopen
                        </button>
                      )}

                    {!isAlreadyApproved && (
                      <>
                        {accessCode && applicationMeta?.version && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => quickDecide(applicationMeta.onHold ? "unhold" : "hold")}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white text-[#24211D] border border-[rgba(38,33,27,0.14)] rounded-[12px] hover:bg-[#F3EFE9] text-xs font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
                          >
                            {applicationMeta.onHold ? "Unhold" : "Hold"}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => quickDecide("reject")}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#F7ECE9] text-[#7A2E1D] border border-[#DCB5A9] rounded-[12px] hover:bg-[#E8C9BF] text-xs font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
                        >
                          <X className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                          {canNext ? "Reject & Next" : "Reject"}
                        </button>
                        {!isGloballyRejected && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => quickDecide("accept_entered")}
                            className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#244B34] text-white rounded-[12px] hover:bg-[#193826] text-xs font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
                          >
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                            {canNext ? "Approve & Next" : "Approve"}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Right Stacked Document Checks List Card */}
          <aside className="bg-[#F5F2EB] border border-[rgba(38,33,27,0.09)] rounded-[22px] p-4 flex flex-col gap-2.5">
            <h3 className="font-serif text-lg font-semibold text-[#24211D] px-1">
              {activeTab === "ocr_results" ? "Document checks" : "Form overview"}
            </h3>
            <div className="flex flex-col gap-2">
              {DOC_ORDER.map((doc) => {
                const Icon = doc.icon;
                const present = hasDoc(doc.key);
                const parsed = byCat[doc.key];
                const hasIssue =
                  present && parsed != null && parsed.mismatch_count + parsed.conflict_count > 0;
                const isVerified = present && parsed != null && !hasIssue;
                const statusLabel = !present
                  ? "Not uploaded"
                  : hasIssue
                    ? "Needs check"
                    : isVerified
                      ? "Verified"
                      : "Pending OCR";
                const badgeClass = !present
                  ? "bg-[#F7ECE9] text-[#7A2E1D] border-[#DCB5A9]"
                  : hasIssue
                    ? "bg-[#FAF4DF] text-[#4A3500] border-[#E5CD84]"
                    : isVerified
                      ? "bg-[#ECF3EE] text-[#244B34] border-[#B2CCB9]"
                      : "bg-[#EEF2F7] text-[#2C4768] border-[#B9CAE1]";
                const statusColor = !present
                  ? "text-[#7A2E1D]"
                  : hasIssue
                    ? "text-[#4A3500]"
                    : isVerified
                      ? "text-[#244B34]"
                      : "text-[#2C4768]";

                return (
                  <button
                    key={doc.key}
                    type="button"
                    onClick={() => openDocumentDrawer(doc.key)}
                    className={`w-full text-left bg-white rounded-[16px] border px-3 py-2.5 flex items-center gap-3 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors ${
                      drawerOpen && selectedCategory === doc.key
                        ? "border-[#2C4768]/45 ring-1 ring-[#2C4768]/20"
                        : "border-[rgba(38,33,27,0.08)] hover:border-[rgba(38,33,27,0.2)]"
                    }`}
                  >
                    <span
                      className={`h-9 w-9 shrink-0 rounded-[12px] border grid place-items-center ${badgeClass}`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13px] font-semibold text-[#24211D] truncate">
                        {doc.label}
                      </span>
                      <span className={`block text-[11px] font-medium ${statusColor}`}>
                        {statusLabel}
                      </span>
                    </span>
                    <ChevronRight
                      className="w-4 h-4 text-[#6B655D] shrink-0"
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </aside>
        </div>

        {/* Bottom Section */}
        {activeTab === "all_details" ? (
          <div className="rounded-[22px] border border-[rgba(38,33,27,0.09)] overflow-hidden">
            <ApplicantAllDetailsView
              mapped={mapped}
              prepItems={prepItems}
              reasons={scoreReport?.reasons ?? []}
              onSelectDoc={(cat) => openDocumentDrawer(cat)}
            />
          </div>
        ) : (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
              <h3 className="font-serif text-xl font-semibold text-[#24211D]">
                Documents &amp; OCR summary
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab("all_details")}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-[rgba(38,33,27,0.12)] text-xs font-medium text-[#24211D] hover:bg-[#F5F2EB] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
              >
                View all sections
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-4">
              {/* Left Accent Summary Card (Dusk Lavender) */}
              <div className="bg-[#F0EEF8] border border-[#BCB5DA] rounded-[22px] p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${verdictToneClass}`}
                  >
                    {verdictLabel}
                  </span>
                  <div className="font-serif text-3xl font-semibold text-[#433A6E] leading-none tabular-nums">
                    {scoreReport?.trust_score != null ? `${scoreReport.trust_score}%` : verdictLabel}
                  </div>
                  <p className="text-xs font-medium text-[#433A6E]">
                    {totalChecks > 0
                      ? `${matchedChecks} of ${totalChecks} checks matched`
                      : "Waiting for parsed OCR fields"}
                  </p>
                </div>

                {/* Minimalist sparkline curve */}
                <div className="rounded-[14px] bg-white/65 border border-[#BCB5DA]/70 p-2.5">
                  <svg
                    viewBox="0 0 220 56"
                    className="w-full h-14 block"
                    aria-hidden="true"
                  >
                    <path d={areaPath} fill="#D1CCE8" opacity="0.55" />
                    <polyline
                      points={sparkPoints}
                      fill="none"
                      stroke="#433A6E"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <div className="mt-1 flex items-center justify-between text-[11px] font-medium text-[#433A6E]">
                    <span>{issueCount} flagged</span>
                    <span className="tabular-nums">{mapped.documents.length}/5 attached</span>
                  </div>
                </div>

                {scoreReport && scoreReport.reasons.length > 0 && (
                  <p className="text-[11px] leading-relaxed text-[#433A6E]">
                    {scoreReport.reasons[0]}
                  </p>
                )}
              </div>

              {/* Right: Pastel Document Cards (inspired by /test-comp; click any card to open single-doc side screen) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5 content-start">
                {DOC_ORDER.map((doc) => {
                  const Icon = doc.icon;
                  const present = hasDoc(doc.key);
                  const parsed = byCat[doc.key];
                  const hasIssue =
                    present && parsed != null && parsed.mismatch_count + parsed.conflict_count > 0;
                  const isVerified = present && parsed != null && !hasIssue;
                  const fieldTotal = parsed ? parsed.fields.length + parsed.subjects.length : 0;
                  const fieldMatched = parsed
                    ? parsed.fields.filter((f) => f.verdict === "match").length +
                      parsed.subjects.filter((s) => s.verdict === "match").length
                    : 0;
                  const statusLabel = !present
                    ? "Not uploaded"
                    : hasIssue
                      ? `${parsed.mismatch_count + parsed.conflict_count} flagged`
                      : isVerified
                        ? "Verified"
                        : "Pending OCR";
                  const cardTone = !present
                    ? "bg-[#F7ECE9] border-[#DCB5A9] text-[#7A2E1D]"
                    : hasIssue
                      ? "bg-[#FAF4DF] border-[#E5CD84] text-[#4A3500]"
                      : isVerified
                        ? "bg-[#ECF3EE] border-[#B2CCB9] text-[#244B34]"
                        : "bg-[#EEF2F7] border-[#B9CAE1] text-[#2C4768]";
                  const iconBg = !present
                    ? "bg-[#7A2E1D] text-white"
                    : hasIssue
                      ? "bg-[#FFC20E] text-[#24211D]"
                      : isVerified
                        ? "bg-[#244B34] text-white"
                        : "bg-[#2C4768] text-white";

                  return (
                    <button
                      key={doc.key}
                      type="button"
                      onClick={() => openDocumentDrawer(doc.key)}
                      className={`group rounded-[20px] border p-4 text-left flex flex-col justify-between gap-4 min-h-[146px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors ${cardTone} hover:border-[rgba(38,33,27,0.28)]`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className={`grid size-9 place-items-center rounded-full ${iconBg}`}>
                          <Icon className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-[10px] font-semibold text-[#24211D]">
                          {statusLabel}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div className="font-serif text-[16px] font-semibold text-[#24211D] leading-snug">
                          {doc.label}
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] font-medium opacity-85">
                          <span className="tabular-nums">
                            {!present
                              ? "Missing upload"
                              : fieldTotal > 0
                                ? `${fieldMatched}/${fieldTotal} fields matched`
                                : "Click to preview"}
                          </span>
                          <span className="inline-flex items-center gap-0.5 text-[#24211D] font-semibold">
                            Inspect
                            <ArrowRight className="w-3 h-3" aria-hidden="true" />
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Single-Document Side Screen Drawer (hidden by default; shows ONLY the clicked doc, zero doc-switch tabs) */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#24211D]/25 backdrop-blur-[2px]"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`${activeDocLabel} preview`}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-[540px] flex-col border-l border-[rgba(38,33,27,0.12)] bg-[#FAF8F4]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[rgba(38,33,27,0.09)] bg-[#F5F2EB] px-5 py-3.5 shrink-0">
              <div className="min-w-0">
                <h3 className="font-serif text-lg font-semibold text-[#24211D] truncate">
                  {activeDocLabel}
                </h3>
                <p className="text-[11px] text-[#6B655D]">
                  {fullName} · #{applicantId}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {accessCode && applicationMeta?.version && activeDocumentId && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={retryActiveDocument}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#FAF4DF] text-[#4A3500] border border-[#E5CD84] rounded-full text-[11px] font-semibold cursor-pointer hover:bg-[#FFC20E] disabled:opacity-50"
                  >
                    <RefreshCw className="w-3 h-3" aria-hidden="true" />
                    Retry OCR
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close document preview"
                  className="grid size-8 place-items-center rounded-full border border-[rgba(38,33,27,0.12)] bg-white text-[#24211D] hover:bg-[#F3EFE9] cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Scan preview */}
              <div className="bg-white border border-[rgba(38,33,27,0.09)] rounded-[20px] p-3 flex items-center justify-center min-h-[280px] max-h-[420px] overflow-hidden">
                {!activeDocMeta ? (
                  <div className="text-center text-[#7A2E1D] font-semibold p-4">
                    <FileText className="w-7 h-7 mx-auto mb-1.5 opacity-60" aria-hidden="true" />
                    Document Not Uploaded
                    <div className="text-[11px] font-normal text-[#5C564E] mt-1">
                      Student did not attach this file in the application form.
                    </div>
                  </div>
                ) : activePrepPage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/preprocessor/image?file=${encodeURIComponent(
                      activePrepPage.relative_image_path,
                    )}`}
                    alt={activeDocLabel}
                    className="max-h-full max-w-full rounded-xl object-contain"
                  />
                ) : docPreview && docPreview.key === activePreviewKey ? (
                  docPreview.isPdf ? (
                    <iframe
                      src={docPreview.url}
                      title={activeDocLabel}
                      className="w-full h-[360px] rounded-xl border-0 bg-white"
                    />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={docPreview.url}
                      alt={activeDocLabel}
                      className="max-h-full max-w-full rounded-xl object-contain"
                    />
                  )
                ) : loadingPreview ? (
                  <div className="text-center text-[#5C564E] p-4">Loading document preview…</div>
                ) : (
                  <div className="text-center text-[#5C564E] p-4 space-y-2">
                    <div>
                      Document uploaded ({activeDocMeta.original_filename ?? activeDocLabel})
                    </div>
                    {activeDocMeta.drive_reference &&
                      /^https?:\/\//i.test(activeDocMeta.drive_reference) && (
                        <a
                          href={activeDocMeta.drive_reference}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[10px] bg-[#FFC20E] text-[#24211D] font-semibold text-[11px] hover:bg-[#EAB000]"
                        >
                          Open Source File{" "}
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                  </div>
                )}
              </div>

              {/* Preprocessor + Extracted Fields for THIS document only */}
              <div className="bg-white border border-[rgba(38,33,27,0.09)] rounded-[20px] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(38,33,27,0.08)] pb-2.5">
                  <span className="font-serif text-sm font-semibold text-[#24211D]">
                    Extracted OCR results
                  </span>
                  {activeDocMeta && activePrep ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                          activePrep.readability_verdict === "READABLE"
                            ? "bg-[#ECF3EE] text-[#244B34] border-[#B2CCB9]"
                            : "bg-[#F7ECE9] text-[#7A2E1D] border-[#DCB5A9]"
                        }`}
                      >
                        {activePrep.readability_verdict}
                      </span>
                      {activePrepPage && (
                        <span className="text-[11px] text-[#5C564E] tabular-nums">
                          Sharpness: <b>{Math.round(activePrepPage.blur_variance)}</b> ·{" "}
                          {activePrep.page_count}p
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-[11px] text-[#6B655D]">
                      {activeDocMeta ? "Preprocessor pending" : "No file uploaded"}
                    </span>
                  )}
                </div>

                {!activeDocMeta ? (
                  <div className="text-[11px] text-[#5C564E]">Nothing to parse.</div>
                ) : !activeParsed ? (
                  <div className="text-[11px] text-[#5C564E]">OCR not run yet.</div>
                ) : (
                  <div className="space-y-1.5">
                    {activeParsed.fields.map((f) => (
                      <div
                        key={f.field}
                        className={`p-2.5 rounded-xl border text-[11px] ${
                          f.verdict === "match"
                            ? "bg-[#FAF8F4] border-[rgba(38,33,27,0.09)]"
                            : f.verdict === "missing_in_form"
                              ? "bg-[#EEF2F7] border-[#B9CAE1]"
                              : "bg-[#F7ECE9] border-[#DCB5A9]"
                        }`}
                      >
                        <div className="font-semibold text-[#44403C]">{f.field}</div>
                        {f.verdict === "match" ? (
                          <div className="flex items-center justify-between mt-0.5 font-semibold text-[#244B34]">
                            <span>{f.ocr_value ?? f.form_value}</span>
                            <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                          </div>
                        ) : (
                          <div className="flex items-center gap-1 mt-0.5 font-semibold text-[#7A2E1D] flex-wrap">
                            <span>{f.form_value ?? "Not entered"}</span>
                            <ArrowRight className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                            <span>OCR: {f.ocr_value ?? "?"}</span>
                          </div>
                        )}
                      </div>
                    ))}

                    {activeParsed.subjects.map((sub) => (
                      <div
                        key={sub.subject}
                        className={`p-2.5 rounded-xl border text-[11px] ${
                          sub.verdict === "match"
                            ? "bg-[#FAF8F4] border-[rgba(38,33,27,0.09)]"
                            : sub.verdict === "missing_in_form"
                              ? "bg-[#EEF2F7] border-[#B9CAE1]"
                              : sub.verdict === "ocr_conflict"
                                ? "bg-[#FAF4DF] border-[#E5CD84]"
                                : "bg-[#F7ECE9] border-[#DCB5A9]"
                        }`}
                      >
                        <div className="flex items-center justify-between font-semibold">
                          <span>{sub.subject}</span>
                          {sub.verdict === "match" && (
                            <span className="text-[#244B34] inline-flex items-center gap-0.5 tabular-nums">
                              {sub.ocr_marks} <Check className="w-3 h-3" aria-hidden="true" />
                            </span>
                          )}
                        </div>
                        {sub.verdict === "missing_in_form" && (
                          <div className="text-[#5C564E] mt-0.5">
                            Not entered in form · OCR: <b>{sub.ocr_marks}</b>
                          </div>
                        )}
                        {sub.verdict === "ocr_conflict" && (
                          <div className="text-[#4A3500] mt-0.5">
                            Digits {sub.ocr_digits ?? "?"} ≠ Words {sub.ocr_words_value ?? "?"}
                          </div>
                        )}
                        {(sub.verdict === "mismatch" || sub.verdict === "out_of_range") && (
                          <div className="text-[#7A2E1D] font-semibold mt-0.5 flex items-center gap-1 tabular-nums">
                            <span>Form {sub.form_marks ?? "—"}</span>
                            <ArrowRight className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                            <span>OCR {sub.ocr_marks ?? "?"}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );

  if (isPage) return shell;
  return (
    <div
      className="fixed inset-0 z-50 bg-[#24211D]/40 backdrop-blur-[3px] flex items-center justify-center p-2 md:p-4"
      onClick={onClose}
    >
      {shell}
    </div>
  );
}
