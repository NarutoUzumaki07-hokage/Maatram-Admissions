"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { MappedApplicant } from "@/lib/importer/types";
import type { PreprocessorItem } from "@/lib/preprocessor/preprocessorService";
import type { ParsedDocumentResult } from "@/lib/parser/parserValidator";
import type { ApplicantScoreReport } from "@/lib/scorer/scorerService";
import ApplicantAllDetailsView from "@/components/ApplicantAllDetailsView";
import { documentResult } from "./documentResult";
import DocumentPreviewDrawer from "./DocumentPreviewDrawer";
import {
  ArrowLeft,
  Award,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileText,
  IdCard,
  Mail,
  Phone,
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

function formatIncome(amount: number | null | undefined): string {
  if (amount == null || Number.isNaN(amount)) return "Not reported";
  return `Rs. ${amount.toLocaleString("en-IN")}`;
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
  adminEmail,
  docIdByCategory,
  applicationMeta,
  layout = "modal",
  embedded = false,
  controlledTab,
  onTabChange,
  backLabel = "Back",
  footerSlot,
  onPrev,
  onNext,
  onRefresh,
  onClose,
}: {
  applicantId: string;
  onDecision?: (decision: "accept_entered" | "reject", reason: string) => void;
  onRefresh?: () => void;
  mapped: MappedApplicant;
  scoreReport: ApplicantScoreReport | null;
  prepItems: PreprocessorItem[];
  parsedDocs: ParsedDocumentResult[];
  canPrev: boolean;
  canNext: boolean;
  isAlreadyApproved?: boolean;
  accessCode?: string;
  adminEmail?: string;
  docIdByCategory?: Partial<Record<string, string>>;
  applicationMeta?: {
    version?: string;
    eligibility?: "unresolved" | "globally_rejected" | "meets_cutoff";
    totalSource?: "matched_marksheet" | "admin_marksheet" | null;
    confirmedTotal?: number | null;
    queue?: string;
    onHold?: boolean;
    ocrEngine?: string | null;
    checks?: Array<{
      id?: string;
      field_path: string;
      result: string;
      form_value: string | null;
      extracted_value: string | null;
      severity: string | null;
      resolved_by?: string | null;
      resolved_at: string | null;
      resolution?: string | null;
    }>;
  };
  layout?: "modal" | "page";
  embedded?: boolean;
  controlledTab?: "ocr_results" | "all_details";
  onTabChange?: (tab: "ocr_results" | "all_details") => void;
  backLabel?: string;
  footerSlot?: React.ReactNode;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const [internalTab, setInternalTab] = useState<"ocr_results" | "all_details">("ocr_results");
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (next: "ocr_results" | "all_details") => {
    setInternalTab(next);
    onTabChange?.(next);
  };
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
    if (embedded) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (drawerOpen) setDrawerOpen(false);
        else onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, drawerOpen, embedded]);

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

  const activeDocMeta = mapped.documents.find((d) => d.category === selectedCategory);
  const activeDocLabel =
    DOC_ORDER.find((d) => d.key === selectedCategory)?.label ?? selectedCategory;
  const activePrep = prepItems.find(item => item.doc_id === docIdByCategory?.[selectedCategory])
    ?? matchByCategory(prepItems, selectedCategory);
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

  function writeHeaders(includeJson = true): Record<string, string> {
    const h: Record<string, string> = {};
    if (includeJson) h["Content-Type"] = "application/json";
    if (accessCode) h.Authorization = `Bearer ${accessCode}`;
    if (adminEmail) h["X-Admin-Email"] = adminEmail;
    if (applicationMeta?.version) h["X-Application-Version"] = applicationMeta.version;
    return h;
  }

  async function quickDecide(decision: "accept_entered" | "reject" | "hold" | "unhold" | "reopen") {
    if (!accessCode || !applicationMeta?.version) {
      setSaveError("Sign in and refresh to get the latest application version before saving.");
      return;
    }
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

      const isReopen = decision === "reopen";
      const url = isReopen
        ? `/api/v1/applications/${encodeURIComponent(applicantId)}/reopen`
        : `/api/v1/applications/${encodeURIComponent(applicantId)}/decisions`;
      const mappedDecision = decision === "accept_entered" ? "approve" : decision;
      const response = await fetch(url, {
        method: "POST",
        headers: writeHeaders(true),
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
      if (decision === "accept_entered" || decision === "reject") {
        onDecision?.(decision, reason);
        if (canNext) onNext();
        else onClose();
      } else {
        onRefresh?.();
      }
    } catch {
      setSaveError("Decision could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function resolveCheck(
    checkId: string,
    choice: "accept_form" | "accept_document" | "verified_manually",
  ) {
    if (!accessCode || !applicationMeta?.version) return;
    setSaving(true);
    setSaveError(null);
    try {
      const response = await fetch(
        `/api/v1/applications/${encodeURIComponent(applicantId)}/checks/${encodeURIComponent(checkId)}/resolution`,
        {
          method: "PUT",
          headers: writeHeaders(true),
          body: JSON.stringify({
            choice,
            reason: `Resolved from inspector (${choice.replace(/_/g, " ")})`,
          }),
        },
      );
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setSaveError(
          payload.error === "VERSION_CONFLICT"
            ? "Updated by another admin — click Refresh."
            : payload.error || "Could not resolve check.",
        );
        return;
      }
      onRefresh?.();
    } catch {
      setSaveError("Could not resolve check.");
    } finally {
      setSaving(false);
    }
  }

  async function archiveApplication() {
    if (!accessCode || !applicationMeta?.version) return;
    const reason = window.prompt("Reason for archiving this application?");
    if (!reason || !reason.trim()) return;
    setSaving(true);
    setSaveError(null);
    try {
      const response = await fetch(
        `/api/v1/applications/${encodeURIComponent(applicantId)}`,
        {
          method: "DELETE",
          headers: writeHeaders(true),
          body: JSON.stringify({ reason: reason.trim() }),
        },
      );
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setSaveError(
          payload.error === "VERSION_CONFLICT"
            ? "Updated by another admin — click Refresh."
            : payload.error || "Could not archive application.",
        );
        return;
      }
      onRefresh?.();
      onClose();
    } catch {
      setSaveError("Could not archive application.");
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
          headers: writeHeaders(true),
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
      onRefresh?.();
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
          headers: writeHeaders(false),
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
      onRefresh?.();
    } catch {
      setSaveError("Could not queue document retry.");
    } finally {
      setSaving(false);
    }
  }

  const isPage = layout === "page";
  const fullName = mapped.personal.full_name || "Applicant";
  const tenthTotal = mapped.academic_10th.total_marks ?? null;
  const tenthMax = mapped.academic_10th.max_marks ?? 500;
  const confirmedOrReported =
    applicationMeta?.confirmedTotal ?? mapped.academic_12th.total_marks ?? null;
  const twelfthMax =
    applicationMeta?.confirmedTotal != null ? 600 : (mapped.academic_12th.max_marks ?? 600);
  const isGloballyRejected =
    applicationMeta?.eligibility === "globally_rejected" ||
    applicationMeta?.queue === "globally_rejected";

  const family = mapped.parents;
  const documents = DOC_ORDER.map((doc) => {
    const metadata = mapped.documents.find(d => d.category === doc.key)?.upload_metadata;
    const parsed = byCat[doc.key];
    const prep = prepItems.find(item => item.doc_id === docIdByCategory?.[doc.key])
      ?? matchByCategory(prepItems, doc.key);
    const result = documentResult(doc.key, metadata, parsed, prep?.processing_status);
    const tone = result === "Matched"
      ? "bg-[#EEF7F1] border-[#B2CCB9] text-[#1F4430]"
      : result === "Pending OCR" || result === "No comparisons"
        ? "bg-[#F2F7FD] border-[#C8D8EB] text-[#1E3A5F]"
        : result.includes("issue")
          ? "bg-[#FDF7E3] border-[#E8D28C] text-[#624500]"
          : "bg-[#FCF1F5] border-[#E7C5D3] text-[#722D48]";
    return { ...doc, parsed, result, tone };
  });

  const shell = (
    <div
      role={isPage || embedded ? "region" : "dialog"}
      aria-modal={isPage || embedded ? undefined : "true"}
      aria-label="Applicant Verification Inspector"
      onClick={(e) => e.stopPropagation()}
      className={
        embedded
          ? "bg-[#FDFCF9] w-full flex flex-col overflow-hidden text-xs text-[#24211D]"
          : isPage
            ? "bg-[#FDFCF9] border border-[rgba(38,33,27,0.08)] rounded-[24px] w-full min-h-[calc(100dvh-140px)] flex flex-col overflow-hidden text-xs text-[#24211D]"
            : "bg-[#FDFCF9] border border-[rgba(38,33,27,0.08)] rounded-[24px] w-full max-w-[96vw] h-[92vh] flex flex-col overflow-hidden overflow-x-hidden text-xs text-[#24211D]"
      }
    >
      {/* Top utility bar */}
      {!embedded && (
      <div className="bg-[#F8F6F0] border-b border-[rgba(38,33,27,0.08)] px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          {isPage && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(38,33,27,0.12)] bg-white px-3 py-1.5 text-xs font-medium text-[#24211D] hover:bg-[#F7F4EE] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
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
                  ? "bg-[#FDF7E3] text-[#4F3700]"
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
                  ? "bg-[#FDF7E3] text-[#4F3700]"
                  : "text-[#5C564E] hover:text-[#24211D]"
              }`}
            >
              All Sections
            </button>
          </div>
        </div>

        <span className="hidden md:inline font-serif text-base font-semibold text-[#24211D] truncate">
          {fullName}{" "}
          <span className="font-mono text-xs font-normal text-[#6B655D] tabular-nums">
            #{applicantId}
          </span>
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={!canPrev}
            onClick={onPrev}
            aria-label="Previous applicant"
            title="Previous applicant"
            className="p-1.5 bg-white text-[#24211D] border border-[rgba(38,33,27,0.09)] rounded-full hover:bg-[#F7F4EE] cursor-pointer disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!canNext}
            onClick={onNext}
            aria-label="Next applicant"
            title="Next applicant"
            className="p-1.5 bg-white text-[#24211D] border border-[rgba(38,33,27,0.09)] rounded-full hover:bg-[#F7F4EE] cursor-pointer disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
          {!isPage && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              title="Close (Esc)"
              className="p-1.5 bg-[#FDF7E3] text-[#4F3700] border border-[#E8D28C] rounded-full hover:bg-[#FFC20E] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      )}

      {/* Main scrollable content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
        {activeTab === "all_details" ? (
          <div className="rounded-[22px] border border-[rgba(38,33,27,0.08)] overflow-hidden">
            <ApplicantAllDetailsView
              mapped={mapped}
              prepItems={prepItems}
              reasons={scoreReport?.reasons ?? []}
              onSelectDoc={(cat) => openDocumentDrawer(cat)}
            />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,1fr)]">
              <section className="min-w-0 space-y-4 rounded-[24px] border border-[#E3DCD0] bg-[#FAF8F3] p-4 sm:p-6">
                <div className="space-y-2">
                  <h2 className="font-serif text-2xl sm:text-[26px] font-semibold leading-tight text-[#24211D] break-words">
                    {fullName}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!mapped.personal.mobile}
                      onClick={() => copyContact("phone", mapped.personal.mobile)}
                      title="Copy phone number"
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#E8D28C] bg-white/85 px-3 py-1 text-xs font-mono font-semibold text-[#24211D] tabular-nums whitespace-nowrap hover:bg-white cursor-pointer disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
                    >
                      <Phone className="w-3.5 h-3.5 text-[#4F3700]" aria-hidden="true" />
                      <span>{mapped.personal.mobile || "No mobile"}</span>
                      {copiedField === "phone" ? (
                        <Check className="w-3 h-3 text-[#1F4430]" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3 h-3 text-[#6B655D]" aria-hidden="true" />
                      )}
                    </button>
                    {mapped.personal.email?.trim() && (
                      <button
                        type="button"
                        disabled={!mapped.personal.email}
                        onClick={() => copyContact("email", mapped.personal.email)}
                        title="Copy email address"
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#E8D28C] bg-white/85 px-3 py-1 text-xs text-[#4F3700] hover:bg-white cursor-pointer disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors max-w-full"
                      >
                        <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{mapped.personal.email}</span>
                        {copiedField === "email" ? (
                          <Check className="w-3 h-3 shrink-0 text-[#1F4430]" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3 h-3 shrink-0 text-[#6B655D]" aria-hidden="true" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid gap-4 border-t border-[#E3DCD0] pt-4 sm:grid-cols-2 text-sm [overflow-wrap:anywhere]">
                  {[
                    ["Father", family.father_name, family.father_occupation],
                    ["Mother", family.mother_name, family.mother_occupation],
                  ].map(([label, name, occupation]) => (
                    <div key={label}>
                      <p className="mb-1 text-xs font-medium text-[#625B52]">{label}</p>
                      <strong>{name || "Not reported"}</strong>
                      {occupation && <span className="text-[#625B52]"> · {occupation}</span>}
                    </div>
                  ))}
                  <div>
                    <p className="mb-1 text-xs font-medium text-[#625B52]">Annual family income</p>
                    <strong>{formatIncome(family.annual_family_income)}</strong>
                  </div>
                  {family.sibling_info?.trim() ? (
                    <details>
                      <summary className="cursor-pointer rounded-md font-semibold focus-visible:outline-2">
                        Siblings · {family.num_siblings ?? "Details"}
                      </summary>
                      <p className="mt-2 whitespace-pre-line rounded-xl border border-[#E3DCD0] bg-white p-3 text-xs">{family.sibling_info}</p>
                    </details>
                  ) : (
                    <div>
                      <p className="mb-1 text-xs font-medium text-[#625B52]">Siblings</p>
                      <strong>{family.num_siblings ?? "Not reported"}</strong>
                    </div>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    { grade: "10th", academic: mapped.academic_10th, total: tenthTotal, max: tenthMax },
                    { grade: "12th", academic: mapped.academic_12th, total: confirmedOrReported, max: twelfthMax },
                  ].map(({ grade, academic, total, max }) => (
                    <div key={grade} className="rounded-[18px] border border-[#DED9CF] bg-white p-3.5">
                      <h3 className="mb-2 text-xs font-semibold text-[#625B52]">{grade}</h3>
                      <div className="grid grid-cols-[auto_1fr] items-center gap-3">
                        <span className="font-serif text-lg font-semibold tabular-nums">
                          {total != null ? `${total}/${max}` : academic.percentage != null ? `${academic.percentage}%` : "—"}
                        </span>
                        <span className="border-l border-[#DED9CF] pl-3 text-sm font-medium [overflow-wrap:anywhere]">
                          {academic.board || "Board unavailable"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <aside className="min-w-0 rounded-[24px] border border-[#E3DCD0] bg-[#FAF8F3] p-4 sm:p-6">
                <h3 className="mb-2 font-serif text-xl font-semibold">Validation results</h3>
                <div className="divide-y divide-[#E3DCD0]">
                  {documents.map(({ key, label, result, tone, parsed }) => (
                    <div key={key} className="space-y-1.5 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">{label}</span>
                        <span className={`rounded-full border px-2 py-1 text-[11px] font-semibold ${tone}`}>{result}</span>
                      </div>
                      {result.includes("issue") && parsed && (
                        <div className="space-y-1 text-[#5C564E] [overflow-wrap:anywhere]">
                          {[...parsed.fields, ...parsed.subjects].filter(row => row.verdict !== "match").map((row, i) => {
                            const [field, form, ocr] = "field" in row
                              ? [row.field, row.form_value, row.ocr_value]
                              : [row.subject, row.form_marks, row.ocr_marks];
                            return (
                              <p key={i}>
                                <strong>{field}</strong> · Form {form ?? "missing"} · OCR {ocr ?? "missing"}
                                {row.verdict === "ocr_conflict" && " (conflicting readings)"}
                                {row.verdict === "out_of_range" && " (out of range)"}
                              </p>
                            );
                          })}
                          {parsed.total_matches_sum === false && <p>Printed total differs from the subject sum.</p>}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {accessCode && applicationMeta?.version && (applicationMeta.checks?.some(c => c.id && c.severity !== "none" && !c.resolved_at) ?? false) && (
                  <div className="mt-4 space-y-2 border-t border-[#E3DCD0] pt-3">
                    <h4 className="text-xs font-semibold text-[#625B52]">Open OCR checks</h4>
                    {(applicationMeta.checks ?? [])
                      .filter(c => c.id && c.severity !== "none" && !c.resolved_at)
                      .map(check => (
                        <div key={check.id} className="space-y-1.5 rounded-xl border border-[#E8D28C] bg-white p-2.5">
                          <div className="text-[11px] font-semibold text-[#24211D] [overflow-wrap:anywhere]">
                            {check.field_path.replace(/_/g, " ")} · {check.result.replace(/_/g, " ")}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void resolveCheck(check.id!, "accept_form")}
                              className="rounded-full border border-[rgba(38,33,27,0.14)] bg-[#FAF8F3] px-2.5 py-0.5 text-[10px] font-semibold text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer disabled:opacity-50"
                            >
                              Accept form
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void resolveCheck(check.id!, "accept_document")}
                              className="rounded-full border border-[rgba(38,33,27,0.14)] bg-[#FAF8F3] px-2.5 py-0.5 text-[10px] font-semibold text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer disabled:opacity-50"
                            >
                              Accept doc
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void resolveCheck(check.id!, "verified_manually")}
                              className="rounded-full border border-[#B2CCB9] bg-[#EEF7F1] px-2.5 py-0.5 text-[10px] font-semibold text-[#1F4430] hover:bg-[#DCEEE2] cursor-pointer disabled:opacity-50"
                            >
                              Verified
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </aside>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
              {documents.map(({ key, label, icon: Icon, result, tone }) => (
                <button
                  key={key}
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => openDocumentDrawer(key)}
                  className={`flex min-h-32 cursor-pointer flex-col justify-between gap-3 rounded-[20px] border p-4 text-left hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-shadow ${tone}`}
                >
                  <span className="flex w-full items-center justify-between">
                    <span className="grid size-9 place-items-center rounded-full bg-white/80"><Icon size={18} aria-hidden /></span>
                    <ChevronRight size={16} aria-hidden />
                  </span>
                  <span>
                    <span className="block font-serif text-base font-semibold leading-tight text-[#24211D] [overflow-wrap:anywhere]">{label}</span>
                    <span className="mt-2 inline-block rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-semibold">{result}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {isAlreadyApproved && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#B2CCB9] bg-[#EEF7F1] px-2.5 py-1 text-[11px] font-semibold text-[#1F4430]">
                    <Check className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
                    Approved
                  </span>
                )}
                {!isAlreadyApproved && isGloballyRejected && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#E4B6A4] bg-[#FDF1EB] px-2.5 py-1 text-[11px] font-semibold text-[#6E2E1C]">
                    <X className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
                    Globally Rejected
                  </span>
                )}
                {!isAlreadyApproved && applicationMeta?.onHold && (
                  <span className="inline-flex items-center rounded-full border border-[#E4C1A3] bg-[#FEF4EA] px-2.5 py-1 text-[11px] font-semibold text-[#643716]">
                    On Hold
                  </span>
                )}
              </div>
              {footerSlot ? (
                <div className="flex flex-wrap items-center gap-2.5">
                  {footerSlot}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {saveError && (
                    <span
                      role="alert"
                      className="px-3 py-1 bg-[#FDF1EB] text-[#6E2E1C] border border-[#E4B6A4] rounded-full font-semibold text-[11px]"
                    >
                      {saveError}
                    </span>
                  )}

                  <div className="flex flex-wrap items-center gap-2 ml-auto">
                    {accessCode && applicationMeta?.version && !isAlreadyApproved && (
                      <div className="inline-flex flex-wrap items-center gap-1.5 bg-white border border-[rgba(38,33,27,0.12)] rounded-[12px] px-2.5 py-1">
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

                    {accessCode && applicationMeta?.version && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void archiveApplication()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white text-[#6E2E1C] border border-[#E4B6A4] rounded-full hover:bg-[#FDF1EB] text-xs font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
                      >
                        Archive
                      </button>
                    )}

                    {(isAlreadyApproved || applicationMeta?.queue === "admin_rejected") &&
                      accessCode &&
                      applicationMeta?.version && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => quickDecide("reopen")}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white text-[#24211D] border border-[rgba(38,33,27,0.14)] rounded-full hover:bg-[#F7F4EE] text-xs font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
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
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white text-[#24211D] border border-[rgba(38,33,27,0.14)] rounded-full hover:bg-[#F7F4EE] text-xs font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
                          >
                            {applicationMeta.onHold ? "Unhold" : "Hold"}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => quickDecide("reject")}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FDF1EB] text-[#6E2E1C] border border-[#E4B6A4] rounded-full hover:bg-[#F3CFC1] text-xs font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
                        >
                          <X className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                          {canNext ? "Reject & Next" : "Reject"}
                        </button>
                        {!isGloballyRejected && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => quickDecide("accept_entered")}
                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#1F4430] text-white rounded-full hover:bg-[#163223] text-xs font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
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
          </div>
        )}
      </div>

      <DocumentPreviewDrawer
        open={drawerOpen}
        applicantId={applicantId}
        applicantName={fullName}
        docLabel={activeDocLabel}
        summaryHeadline={documents.find(doc => doc.key === selectedCategory)?.result ?? "Pending OCR"}
        hasFile={Boolean(activeDocMeta)}
        originalFilename={activeDocMeta?.original_filename ?? null}
        driveReference={activeDocMeta?.drive_reference ?? null}
        prepItem={activePrep}
        parsedDoc={activeParsed}
        docPreview={
          docPreview && docPreview.key === activePreviewKey
            ? { url: docPreview.url, isPdf: docPreview.isPdf }
            : null
        }
        loadingPreview={loadingPreview}
        canRetry={Boolean(accessCode && applicationMeta?.version && activeDocumentId)}
        saving={saving}
        onRetry={retryActiveDocument}
        onClose={() => setDrawerOpen(false)}
      />
    </div>
  );

  if (isPage || embedded) return shell;
  return (
    <div
      className="fixed inset-0 z-50 bg-[#24211D]/40 backdrop-blur-[3px] flex items-center justify-center p-2 md:p-4"
      onClick={onClose}
    >
      {shell}
    </div>
  );
}
