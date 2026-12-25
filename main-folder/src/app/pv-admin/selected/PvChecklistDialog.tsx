"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronRight,
  Copy,
  FileCheck2,
  Flag,
  Home,
  ImagePlus,
  PencilLine,
  Phone,
  Scale,
  X,
} from "lucide-react";
import { classifyGender } from "@/components/ApplicantCard";
import { BloomProgressStrip, PASTEL_PALETTE, SurfacePanel } from "@/components/ui";
import { StudentAvatar } from "@/app/tv-admin/StudentAvatar";
import type { Application } from "@/app/dashboard/data";
import type { PvMeta } from "@/lib/pv/mockData";
import {
  getPvGateIssues,
  type PvChecklistDraft,
  type PvPhotoItem,
  type PvSectionKey,
} from "@/lib/pv/checklist";
import PvResultDialog from "../PvResultDialog";

type DocKey = "doc_10th" | "doc_12th" | "doc_aadhaar" | "doc_community" | "doc_income";

const SECTIONS: readonly {
  key: PvSectionKey;
  num: string;
  title: string;
  tone: "sky" | "lavender" | "sage" | "peach";
  icon: typeof Flag;
}[] = [
  { key: "documents", num: "01", title: "Original Documents", tone: "sky", icon: FileCheck2 },
  { key: "special_cases", num: "02", title: "Loans & Special Cases", tone: "lavender", icon: Scale },
  { key: "home_assets", num: "03", title: "Home & Assets", tone: "sage", icon: Home },
  { key: "tv_flags", num: "04", title: "TV Flags & Comments", tone: "peach", icon: Flag },
];

function buildInitialDraft(app: Application, meta: PvMeta): PvChecklistDraft {
  const ac10 = app.academics?.find((a) => a.grade === 10);
  const tenthVal = ac10?.reported_total != null ? `${ac10.reported_total}/${ac10.maximum_marks ?? 500}` : "468/500";
  const twelfthVal = app.reported_total != null ? `${app.reported_total}/${app.maximum_marks ?? 600}` : "540/600";
  const incomeVal =
    app.annual_family_income != null
      ? `₹${app.annual_family_income.toLocaleString("en-IN")}`
      : "Not recorded";
  const hasHousingFlag = meta.tvFlags.some((f) => f.section === "housing");

  return {
    tvCommentsVerified: true,
    tvCommentsNote: "",
    flagChecks: meta.tvFlags.map((f, i) => ({
      id: `flag-${i}`,
      label: f.label,
      note: f.note,
      state: "verified",
      reason: "",
    })),
    docs: [
      { key: "doc_10th", label: "10th Marksheet", ocrValue: tenthVal, tvValue: tenthVal, state: "verified", reason: "" },
      { key: "doc_12th", label: "12th Marksheet", ocrValue: twelfthVal, tvValue: twelfthVal, state: "verified", reason: "" },
      {
        key: "doc_aadhaar",
        label: "Aadhaar Card",
        ocrValue: app.aadhaar_last4 ? `XXXX-${app.aadhaar_last4}` : "On file",
        state: "verified",
        reason: "",
      },
      {
        key: "doc_community",
        label: "Community Cert",
        ocrValue: app.community || "MBC",
        state: "verified",
        reason: "",
      },
      {
        key: "doc_income",
        label: "Income Cert",
        ocrValue: incomeVal,
        tvValue: incomeVal,
        state: "verified",
        reason: "",
      },
    ],
    schoolLoanPresent: meta.tvFlags.some((f) => f.section === "schooling"),
    schoolLoanDocSeen: "yes",
    schoolLoanReason: "",
    govtSchool75: (app.academics?.find((a) => a.grade === 12)?.school ?? "").toLowerCase().includes("govt"),
    govtSchoolReasonFromTv: "Seeking college tuition & hostel mentorship support.",
    govtSchoolVerified: "yes",
    govtSchoolNote: "",
    otherLoanNote: "",
    incomeVerified: "matches",
    incomeReason: "",
    newFurniture: "no",
    housingType: hasHousingFlag ? "rental" : "own",
    otherLand: "no",
    landDocStatus: "seen",
    photos: [],
    sectionNotes: {},
  };
}

function buildAutoSummaryLines(
  draft: PvChecklistDraft,
  originalSeen: Record<DocKey, boolean>,
  originalReasons: Partial<Record<DocKey, string>>,
): string[] {
  const lines: string[] = [];
  for (const doc of draft.docs) {
    if (!originalSeen[doc.key]) {
      lines.push(`${doc.label} — Original not seen${originalReasons[doc.key] ? `: ${originalReasons[doc.key]}` : ""}`);
    } else if (doc.state === "mismatch") {
      lines.push(`${doc.label} — Mismatch${doc.reason ? `: ${doc.reason}` : ""}`);
    }
  }
  for (const flag of draft.flagChecks) {
    if (flag.state === "contradicts") {
      lines.push(`TV Flag (${flag.label}) — Contradicts TV${flag.reason ? `: ${flag.reason}` : ""}`);
    }
  }
  if (draft.schoolLoanPresent && draft.schoolLoanDocSeen === "missing") {
    lines.push(`School loan doc missing${draft.schoolLoanReason ? `: ${draft.schoolLoanReason}` : ""}`);
  }
  if (draft.govtSchool75 && draft.govtSchoolVerified === "review") {
    lines.push(`7.5% reason needs review${draft.govtSchoolNote ? `: ${draft.govtSchoolNote}` : ""}`);
  }
  if (draft.incomeVerified === "mismatch") {
    lines.push(`Income mismatch${draft.incomeReason ? `: ${draft.incomeReason}` : ""}`);
  }
  if (draft.newFurniture === "yes") lines.push("New furniture / high-value assets noted");
  if (draft.housingType === "rental") lines.push("Rental housing — EB card check");
  if (draft.otherLand === "yes") lines.push(`Other land/property (${draft.landDocStatus ?? "check doc"})`);
  return lines;
}

export default function PvChecklistDialog({
  app,
  meta,
  accessCode,
  adminEmail,
  onClose,
}: {
  app: Application;
  meta: PvMeta;
  accessCode?: string;
  adminEmail?: string;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [showRealTvPopup, setShowRealTvPopup] = useState(false);
  const [section, setSection] = useState<PvSectionKey>("documents");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<PvChecklistDraft>(() => buildInitialDraft(app, meta));
  const [originalSeen, setOriginalSeen] = useState<Record<DocKey, boolean>>({
    doc_10th: true,
    doc_12th: true,
    doc_aadhaar: true,
    doc_community: true,
    doc_income: true,
  });
  const [originalReasons, setOriginalReasons] = useState<Partial<Record<DocKey, string>>>({});
  const [manualComment, setManualComment] = useState(() => meta.tvNotes || "");
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");

  const gender = classifyGender(app.gender);
  const autoLines = useMemo(
    () => buildAutoSummaryLines(draft, originalSeen, originalReasons),
    [draft, originalSeen, originalReasons],
  );
  const gateIssues = useMemo(() => {
    const base = getPvGateIssues(draft);
    const missingOriginal = draft.docs.some((d) => !originalSeen[d.key] && !(originalReasons[d.key] ?? "").trim());
    if (missingOriginal) base.push("Add reason for original document not seen");
    return base;
  }, [draft, originalSeen, originalReasons]);

  const housingFlag = meta.tvFlags.find((f) => f.section === "housing");
  const incomeFlag = meta.tvFlags.find((f) => f.section === "income");
  const schoolingFlag = meta.tvFlags.find((f) => f.section === "schooling");

  useEffect(() => {
    if (showRealTvPopup) return;
    const node = dialogRef.current;
    if (!node) return;
    if (!node.open) node.showModal();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      node.close();
      document.body.style.overflow = prev;
    };
  }, [showRealTvPopup]);

  // Open the ACTUAL PvResultDialog (with Comments on top, 6 verified cards, OCR, Form) + Back button
  if (showRealTvPopup) {
    return (
      <PvResultDialog
        app={app}
        meta={meta}
        accessCode={accessCode}
        adminEmail={adminEmail}
        backLabel="Back to PV Checklist"
        onBack={() => setShowRealTvPopup(false)}
        onClose={onClose}
      />
    );
  }

  function copyPhone() {
    if (!app.mobile) return;
    navigator.clipboard?.writeText(app.mobile).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  function addPhoto(category: PvPhotoItem["category"], files: FileList | null) {
    if (!files?.length) return;
    const added: PvPhotoItem[] = Array.from(files).map((file, idx) => ({
      id: `${category}-${Date.now()}-${idx}`,
      category,
      url: URL.createObjectURL(file),
      name: file.name,
    }));
    setDraft((prev) => ({ ...prev, photos: [...prev.photos, ...added] }));
  }

  function removePhoto(id: string) {
    setDraft((prev) => ({ ...prev, photos: prev.photos.filter((p) => p.id !== id) }));
  }

  const enteredValues: Record<DocKey, string> = {
    doc_10th: app.academics?.find((a) => a.grade === 10)?.reported_total != null
      ? `${app.academics.find((a) => a.grade === 10)!.reported_total}/${app.academics.find((a) => a.grade === 10)!.maximum_marks ?? 500}`
      : "—",
    doc_12th: app.reported_total != null ? `${app.reported_total}/${app.maximum_marks ?? 600}` : "—",
    doc_aadhaar: app.aadhaar_last4 ? `XXXX-${app.aadhaar_last4}` : "—",
    doc_community: app.community || "—",
    doc_income: app.annual_family_income != null ? `₹${app.annual_family_income.toLocaleString("en-IN")}` : "—",
  };

  const sectionDone: Record<PvSectionKey, boolean> = {
    documents: draft.docs.every((d) => originalSeen[d.key] && d.state === "verified"),
    special_cases:
      (!draft.schoolLoanPresent || draft.schoolLoanDocSeen === "yes") &&
      (!draft.govtSchool75 || draft.govtSchoolVerified === "yes"),
    home_assets:
      draft.incomeVerified === "matches" &&
      (draft.housingType !== "rental" || draft.photos.some((p) => p.category === "eb_card")),
    tv_flags: draft.tvCommentsVerified && draft.flagChecks.every((f) => f.state !== null),
  };

  const sectionSubtitle: Record<PvSectionKey, string> = {
    documents: `${draft.docs.filter((d) => originalSeen[d.key] && d.state === "verified").length} of ${draft.docs.length} verified`,
    special_cases:
      draft.schoolLoanPresent || draft.govtSchool75
        ? "Action items from TV"
        : "No special triggers",
    home_assets:
      housingFlag ? "Flagged in TV · Rental EB" : draft.housingType === "rental" ? "Rental · EB card" : "Own home · check assets",
    tv_flags:
      draft.flagChecks.length === 0
        ? "Confirm TV comments"
        : `${draft.flagChecks.filter((f) => f.state !== null).length} of ${draft.flagChecks.length} cross-checked`,
  };

  const readOnly = !editing;

  function renderPhotoStrip(category: PvPhotoItem["category"], label: string) {
    const items = draft.photos.filter((p) => p.category === category);
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {items.map((photo) => (
          <div
            key={photo.id}
            className="relative h-14 w-14 overflow-hidden rounded-[12px] border border-[rgba(38,33,27,0.12)] bg-white"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt={photo.name} className="h-full w-full object-cover" />
            {!readOnly && (
              <button
                type="button"
                aria-label={`Remove ${photo.name}`}
                onClick={() => removePhoto(photo.id)}
                className="absolute right-0.5 top-0.5 grid size-4 place-items-center rounded-full bg-[#24211D]/80 text-white cursor-pointer"
              >
                <X size={10} />
              </button>
            )}
          </div>
        ))}
        {!readOnly && (
          <label className="inline-flex h-14 cursor-pointer items-center gap-1.5 rounded-[12px] border border-dashed border-[rgba(38,33,27,0.2)] bg-white/80 px-3 text-[11px] font-medium text-[#5C564E] hover:bg-white">
            <ImagePlus size={14} aria-hidden="true" />
            <span>{label}</span>
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => addPhoto(category, e.target.files)}
            />
          </label>
        )}
      </div>
    );
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label="Physical verification checklist"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-auto h-[90dvh] max-h-[90dvh] w-[90vw] max-w-none overflow-hidden rounded-[24px] border border-black/10 bg-[#FDFCF9] text-sm text-[#24211D] backdrop:bg-[#24211D]/30 backdrop:backdrop-blur-sm [&_button:enabled]:cursor-pointer [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-offset-2 [&_button:focus-visible]:outline-[#2C4768]"
    >
      <div className="flex h-full flex-col">
        {/* Exact macOS header matching InterviewDialog */}
        <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[#E4DED4] bg-[#FAF8F3] px-4 py-2.5 sm:px-6">
          <span aria-hidden="true" className="hidden gap-1.5 sm:flex">
            <i className="size-3 rounded-full bg-[#E48572]" />
            <i className="size-3 rounded-full bg-[#EDBC51]" />
            <i className="size-3 rounded-full bg-[#7FB293]" />
          </span>
          <StudentAvatar gender={gender} className="h-11 w-9 shrink-0" />
          <div className="mr-auto min-w-0 flex-1">
            <h2 className="truncate font-serif text-xl font-semibold leading-tight text-[#24211D] sm:text-2xl">
              {app.full_name || "Unnamed applicant"}
            </h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#5C564E]">
              <span className="font-mono tabular-nums">#{app.id}</span>
              <span>· {app.district}</span>
              <span>· PV Volunteer: {meta.volunteerName || "Unassigned"}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {app.mobile && (
              <button
                type="button"
                onClick={copyPhone}
                className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-white px-3 py-1.5 font-mono text-xs font-semibold tabular-nums hover:bg-[#F7F4EE]"
              >
                <Phone size={13} aria-hidden="true" />
                {app.mobile}
                {copied ? <Check size={11} className="text-[#1F4430]" /> : <Copy size={11} className="opacity-55" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowRealTvPopup(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#24211D] hover:bg-[#FDF7E3]"
            >
              Open TV Checklist <ChevronRight size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing((v) => !v);
                setSavedNotice("");
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-white px-3 py-1.5 text-xs font-semibold text-[#24211D] hover:bg-[#FAF4DF]"
            >
              <PencilLine size={13} aria-hidden="true" />
              {editing ? "Done" : "Edit"}
            </button>
            <button
              type="button"
              aria-label="Close popup"
              onClick={onClose}
              className="grid size-9 shrink-0 place-items-center rounded-full border border-black/10 bg-white hover:bg-[#F7F4EE]"
            >
              <X size={16} />
            </button>
          </div>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* Admin-Priority Comments Box directly below student name (auto-populated from checklist ticks) */}
          <section
            aria-label="Physical verification comments"
            className="rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] p-4 sm:p-5"
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif text-lg font-semibold text-[#24211D]">
                PV Comments
              </h3>
              <span className="text-[11px] text-[#6B655D]">
                {autoLines.length > 0
                  ? `${autoLines.length} item${autoLines.length === 1 ? "" : "s"} flagged from checklist`
                  : "Auto-updated from ticked items"}
              </span>
            </div>
            {autoLines.length > 0 && (
              <ul className="mb-2.5 space-y-1 rounded-[14px] border border-[#E5CD84] bg-[#FDF7E3] px-3.5 py-2.5 text-xs text-[#4F3700] list-disc pl-7">
                {autoLines.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            )}
            <textarea
              rows={2}
              disabled={readOnly}
              value={manualComment}
              onChange={(e) => setManualComment(e.target.value)}
              placeholder={
                readOnly
                  ? "No additional PV comment recorded yet. Click Edit to add."
                  : "Add summary comment from the physical verification visit…"
              }
              className="block w-full resize-y rounded-[12px] border border-[rgba(38,33,27,0.12)] bg-white px-3.5 py-2.5 text-xs text-[#24211D] disabled:bg-white/70"
            />
          </section>

          {/* Exact InterviewDialog 2-Column Split: Left ~1fr | Right ~1.08fr */}
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(380px,1.08fr)]">
            {/* LEFT: 2×2 Pastel Section Cards (exact InterviewDialog rhythm) */}
            <div className="lg:sticky lg:top-2">
              <SurfacePanel
                title="Verification checklist"
                subtitle={`${SECTIONS.filter((s) => sectionDone[s.key]).length} of ${SECTIONS.length} complete`}
                headerRight={
                  <BloomProgressStrip
                    items={SECTIONS.map((s) => ({
                      id: s.key,
                      color: PASTEL_PALETTE[s.tone].dot,
                      filled: sectionDone[s.key],
                    }))}
                  />
                }
              >
                <div className="grid grid-cols-1 gap-3.5 min-[30rem]:grid-cols-2">
                  {SECTIONS.map((s) => {
                    const palette = PASTEL_PALETTE[s.tone];
                    const done = sectionDone[s.key];
                    const active = section === s.key;
                    const Icon = s.icon;
                    return (
                      <button
                        key={s.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSection(s.key)}
                        style={{
                          background: done ? `linear-gradient(155deg,${palette.bg},${palette.fill})` : palette.bg,
                          color: palette.ink,
                          borderColor: palette.softRing,
                        }}
                        className="flex min-h-36 flex-col justify-between gap-3 rounded-[20px] border p-4 text-left hover:ring-2 hover:ring-black/15 aria-pressed:ring-2 aria-pressed:ring-[#24211D]/50 aria-pressed:ring-offset-2 motion-safe:transition-shadow"
                      >
                        <span className="flex items-start justify-between gap-2">
                          <span
                            className={`grid size-8 shrink-0 place-items-center rounded-full font-mono text-xs font-semibold ${
                              done ? "bg-[#244B34] text-white" : "bg-white/85"
                            }`}
                          >
                            {done ? <Check size={15} /> : s.num}
                          </span>
                          <Icon className="size-8 shrink-0 opacity-75" strokeWidth={1.45} />
                        </span>
                        <span className="flex w-full items-end justify-between gap-2">
                          <span className="min-w-0">
                            <strong className="block font-serif text-[17px] font-semibold leading-snug text-[#24211D]">
                              {s.title}
                            </strong>
                            <span className="mt-1 block truncate text-xs font-medium">
                              {sectionSubtitle[s.key]}
                            </span>
                          </span>
                          <ChevronRight size={16} className="shrink-0" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </SurfacePanel>
            </div>

            {/* RIGHT: Active section panel */}
            <div className="min-w-0 space-y-4 rounded-[24px] border border-black/10 bg-[#FAF8F3] p-4 sm:p-5">
              {section === "documents" && (
                <div className="space-y-3">
                  <div>
                    <h3 className="font-serif text-xl font-semibold text-[#24211D]">
                      01 · Original Documents
                    </h3>
                    <p className="mt-0.5 text-xs text-[#6B655D]">
                      Compare Entered, OCR, and TV Verified values — and confirm the original was seen physically.
                    </p>
                  </div>

                  {/* Vertical stacking of doc cards, each with a compact 3-column mini-grid */}
                  <div className="space-y-3">
                    {draft.docs.map((doc) => {
                      const seen = originalSeen[doc.key];
                      const bad = doc.state === "mismatch" || !seen;
                      return (
                        <div
                          key={doc.key}
                          className={`rounded-[18px] border p-3.5 space-y-2.5 ${
                            bad ? "border-[#E4B6A4] bg-[#FDF1EB]" : "border-[rgba(38,33,27,0.09)] bg-white"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <strong className="font-serif text-[16px] font-semibold text-[#24211D]">
                              {doc.label}
                            </strong>
                            {/* Original seen tick / cross */}
                            <div className="flex items-center gap-2 text-[11px] font-medium">
                              <span className="text-[#6B655D]">Original seen:</span>
                              <button
                                type="button"
                                disabled={readOnly}
                                aria-label={`${doc.label} original seen`}
                                onClick={() => setOriginalSeen({ ...originalSeen, [doc.key]: true })}
                                className={`grid size-7 place-items-center rounded-full border ${
                                  seen
                                    ? "border-[#72A481] bg-[#EEF7F1] text-[#1F4430]"
                                    : "border-black/10 bg-white text-[#6B655D]"
                                }`}
                              >
                                <Check size={13} strokeWidth={2.5} />
                              </button>
                              <button
                                type="button"
                                disabled={readOnly}
                                aria-label={`${doc.label} original not seen`}
                                onClick={() => setOriginalSeen({ ...originalSeen, [doc.key]: false })}
                                className={`grid size-7 place-items-center rounded-full border ${
                                  !seen
                                    ? "border-[#E4B6A4] bg-[#F3CFC1] text-[#6E2E1C]"
                                    : "border-black/10 bg-white text-[#6B655D]"
                                }`}
                              >
                                <X size={13} strokeWidth={2.5} />
                              </button>
                            </div>
                          </div>

                          {/* Compact 3-column mini-grid: Entered | OCR | TV Verified */}
                          <div className="inline-grid w-full max-w-[420px] grid-cols-3 divide-x divide-[rgba(38,33,27,0.1)] rounded-[12px] border border-[rgba(38,33,27,0.1)] bg-[#FAF8F3] text-xs">
                            <div className="px-2.5 py-2">
                              <span className="block text-[10px] text-[#6B655D]">Entered</span>
                              <strong className="font-mono font-semibold text-[#24211D] tabular-nums">
                                {enteredValues[doc.key]}
                              </strong>
                            </div>
                            <div className="px-2.5 py-2">
                              <span className="block text-[10px] text-[#6B655D]">OCR</span>
                              <strong className="font-mono font-semibold text-[#24211D] tabular-nums">
                                {doc.ocrValue}
                              </strong>
                            </div>
                            <div className="px-2.5 py-2">
                              <span className="block text-[10px] text-[#6B655D]">TV Verified</span>
                              <strong className="font-mono font-semibold text-[#24211D] tabular-nums">
                                {doc.tvValue ?? "—"}
                              </strong>
                            </div>
                          </div>

                          {!seen && (
                            <input
                              type="text"
                              disabled={readOnly}
                              value={originalReasons[doc.key] ?? ""}
                              onChange={(e) =>
                                setOriginalReasons({ ...originalReasons, [doc.key]: e.target.value })
                              }
                              placeholder="Reason why original document was not seen"
                              className="w-full rounded-[10px] border border-[#E4B6A4] bg-white px-3 py-1.5 text-xs"
                            />
                          )}

                          <div className="flex flex-wrap items-center gap-4 border-t border-[rgba(38,33,27,0.07)] pt-2 text-xs font-medium">
                            <button
                              type="button"
                              disabled={readOnly}
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  docs: draft.docs.map((d) =>
                                    d.key === doc.key ? { ...d, state: "verified", reason: "" } : d,
                                  ),
                                })
                              }
                              className={`border-b-2 pb-0.5 ${
                                doc.state === "verified"
                                  ? "border-[#1F4430] text-[#1F4430] font-semibold"
                                  : "border-transparent text-[#6B655D]"
                              }`}
                            >
                              Values match
                            </button>
                            <button
                              type="button"
                              disabled={readOnly}
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  docs: draft.docs.map((d) =>
                                    d.key === doc.key ? { ...d, state: "mismatch" } : d,
                                  ),
                                })
                              }
                              className={`border-b-2 pb-0.5 ${
                                doc.state === "mismatch"
                                  ? "border-[#6E2E1C] text-[#6E2E1C] font-semibold"
                                  : "border-transparent text-[#6B655D]"
                              }`}
                            >
                              Mismatch
                            </button>
                          </div>

                          {doc.state === "mismatch" && (
                            <input
                              type="text"
                              disabled={readOnly}
                              value={doc.reason}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  docs: draft.docs.map((d) =>
                                    d.key === doc.key ? { ...d, reason: e.target.value } : d,
                                  ),
                                })
                              }
                              placeholder="Explain the mismatch"
                              className="w-full rounded-[10px] border border-[#E4B6A4] bg-white px-3 py-1.5 text-xs"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {section === "special_cases" && (
                <div className="space-y-3">
                  <h3 className="font-serif text-xl font-semibold text-[#24211D]">
                    02 · Loans &amp; Special Cases
                  </h3>
                  <div className={`space-y-2 rounded-[18px] border p-4 ${schoolingFlag ? "border-[#E5CD84] bg-[#FDF7E3]" : "border-[rgba(38,33,27,0.09)] bg-white"}`}>
                    {schoolingFlag && (
                      <p className="text-[11px] font-semibold text-[#4F3700]">
                        Flagged in TV — cross-validate: {schoolingFlag.label}
                      </p>
                    )}
                    <h4 className="font-serif text-[16px] font-semibold text-[#24211D]">
                      6th–12th School Loan
                    </h4>
                    {draft.schoolLoanPresent ? (
                      <>
                        <div className="flex gap-4 text-xs font-medium">
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() => setDraft({ ...draft, schoolLoanDocSeen: "yes", schoolLoanReason: "" })}
                            className={`border-b-2 pb-0.5 ${draft.schoolLoanDocSeen === "yes" ? "border-[#1F4430] text-[#1F4430] font-semibold" : "border-transparent text-[#6B655D]"}`}
                          >
                            Doc seen
                          </button>
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() => setDraft({ ...draft, schoolLoanDocSeen: "missing" })}
                            className={`border-b-2 pb-0.5 ${draft.schoolLoanDocSeen === "missing" ? "border-[#6E2E1C] text-[#6E2E1C] font-semibold" : "border-transparent text-[#6B655D]"}`}
                          >
                            Doc missing
                          </button>
                        </div>
                        {draft.schoolLoanDocSeen === "missing" && (
                          <input
                            type="text"
                            disabled={readOnly}
                            value={draft.schoolLoanReason}
                            onChange={(e) => setDraft({ ...draft, schoolLoanReason: e.target.value })}
                            placeholder="Why is the loan document missing?"
                            className="w-full rounded-[10px] border border-[#E4B6A4] bg-white px-3 py-1.5 text-xs"
                          />
                        )}
                        {renderPhotoStrip("loan_doc", "Add loan doc")}
                      </>
                    ) : (
                      <p className="text-xs text-[#6B655D]">No schooling loan reported in TV.</p>
                    )}
                  </div>

                  <div className="space-y-2 rounded-[18px] border border-[rgba(38,33,27,0.09)] bg-white p-4">
                    <h4 className="font-serif text-[16px] font-semibold text-[#24211D]">
                      Govt School (6th–12th) · 7.5%
                    </h4>
                    <p className="text-xs text-[#5C564E]">
                      {draft.govtSchool75 ? draft.govtSchoolReasonFromTv : "Not flagged as 7.5% government school case."}
                    </p>
                  </div>

                  <textarea
                    rows={2}
                    disabled={readOnly}
                    value={draft.otherLoanNote}
                    onChange={(e) => setDraft({ ...draft, otherLoanNote: e.target.value })}
                    placeholder="Notes on any other home, vehicle, or gold loan"
                    className="w-full rounded-[12px] border border-[rgba(38,33,27,0.12)] bg-white p-3 text-xs"
                  />
                </div>
              )}

              {section === "home_assets" && (
                <div className="space-y-3">
                  <h3 className="font-serif text-xl font-semibold text-[#24211D]">
                    03 · Home &amp; Assets
                  </h3>

                  {/* Housing box surfaces TV flag directly inline! */}
                  <div className={`space-y-2 rounded-[18px] border p-4 ${housingFlag ? "border-[#E5CD84] bg-[#FDF7E3]" : "border-[rgba(38,33,27,0.09)] bg-white"}`}>
                    {housingFlag && (
                      <p className="text-[11px] font-semibold text-[#4F3700]">
                        Flagged in TV — cross-validate: {housingFlag.label} ({housingFlag.note})
                      </p>
                    )}
                    <h4 className="font-serif text-[16px] font-semibold text-[#24211D]">
                      Housing &amp; EB Card
                    </h4>
                    <div className="flex gap-4 text-xs font-medium">
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => setDraft({ ...draft, housingType: "own" })}
                        className={`border-b-2 pb-0.5 ${draft.housingType === "own" ? "border-[#1F4430] text-[#1F4430] font-semibold" : "border-transparent text-[#6B655D]"}`}
                      >
                        Own home
                      </button>
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => setDraft({ ...draft, housingType: "rental" })}
                        className={`border-b-2 pb-0.5 ${draft.housingType === "rental" ? "border-[#6E2E1C] text-[#6E2E1C] font-semibold" : "border-transparent text-[#6B655D]"}`}
                      >
                        Rental · EB card required
                      </button>
                    </div>
                    {draft.housingType === "rental" && renderPhotoStrip("eb_card", "Add EB card")}
                  </div>

                  {/* Income box surfaces TV income flag directly inline! */}
                  <div className={`space-y-2 rounded-[18px] border p-4 ${incomeFlag ? "border-[#E5CD84] bg-[#FDF7E3]" : "border-[rgba(38,33,27,0.09)] bg-white"}`}>
                    {incomeFlag && (
                      <p className="text-[11px] font-semibold text-[#4F3700]">
                        Flagged in TV — cross-validate: {incomeFlag.label}
                      </p>
                    )}
                    <h4 className="font-serif text-[16px] font-semibold text-[#24211D]">
                      Source of Income
                    </h4>
                    <div className="flex gap-4 text-xs font-medium">
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => setDraft({ ...draft, incomeVerified: "matches", incomeReason: "" })}
                        className={`border-b-2 pb-0.5 ${draft.incomeVerified === "matches" ? "border-[#1F4430] text-[#1F4430] font-semibold" : "border-transparent text-[#6B655D]"}`}
                      >
                        Matches reality
                      </button>
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => setDraft({ ...draft, incomeVerified: "mismatch" })}
                        className={`border-b-2 pb-0.5 ${draft.incomeVerified === "mismatch" ? "border-[#6E2E1C] text-[#6E2E1C] font-semibold" : "border-transparent text-[#6B655D]"}`}
                      >
                        Mismatch
                      </button>
                    </div>
                    {draft.incomeVerified === "mismatch" && (
                      <input
                        type="text"
                        disabled={readOnly}
                        value={draft.incomeReason}
                        onChange={(e) => setDraft({ ...draft, incomeReason: e.target.value })}
                        placeholder="Observed occupation or income"
                        className="w-full rounded-[10px] border border-[#E4B6A4] bg-white px-3 py-1.5 text-xs"
                      />
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-2 rounded-[18px] border border-[rgba(38,33,27,0.09)] bg-white p-4">
                      <h4 className="font-serif text-[15px] font-semibold text-[#24211D]">
                        New Furniture
                      </h4>
                      <div className="flex gap-4 text-xs font-medium">
                        <button type="button" disabled={readOnly} onClick={() => setDraft({ ...draft, newFurniture: "no" })} className={`border-b-2 pb-0.5 ${draft.newFurniture === "no" ? "border-[#1F4430] text-[#1F4430] font-semibold" : "border-transparent text-[#6B655D]"}`}>No</button>
                        <button type="button" disabled={readOnly} onClick={() => setDraft({ ...draft, newFurniture: "yes" })} className={`border-b-2 pb-0.5 ${draft.newFurniture === "yes" ? "border-[#6E2E1C] text-[#6E2E1C] font-semibold" : "border-transparent text-[#6B655D]"}`}>Yes · Photo</button>
                      </div>
                      {draft.newFurniture === "yes" && renderPhotoStrip("furniture", "Add photo")}
                    </div>

                    <div className="space-y-2 rounded-[18px] border border-[rgba(38,33,27,0.09)] bg-white p-4">
                      <h4 className="font-serif text-[15px] font-semibold text-[#24211D]">
                        Other Land / Property
                      </h4>
                      <div className="flex gap-4 text-xs font-medium">
                        <button type="button" disabled={readOnly} onClick={() => setDraft({ ...draft, otherLand: "no" })} className={`border-b-2 pb-0.5 ${draft.otherLand === "no" ? "border-[#1F4430] text-[#1F4430] font-semibold" : "border-transparent text-[#6B655D]"}`}>None</button>
                        <button type="button" disabled={readOnly} onClick={() => setDraft({ ...draft, otherLand: "yes" })} className={`border-b-2 pb-0.5 ${draft.otherLand === "yes" ? "border-[#4F3700] text-[#4F3700] font-semibold" : "border-transparent text-[#6B655D]"}`}>Yes</button>
                      </div>
                      {draft.otherLand === "yes" && renderPhotoStrip("property_doc", "Optional doc")}
                    </div>
                  </div>
                </div>
              )}

              {section === "tv_flags" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-serif text-xl font-semibold text-[#24211D]">
                        04 · TV Flags &amp; Comments (Final Cross-Check)
                      </h3>
                      <p className="mt-0.5 text-xs text-[#6B655D]">
                        Confirm everything raised in Tele-Verification before submitting.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowRealTvPopup(true)}
                      className="rounded-full border border-black/12 bg-white px-3 py-1.5 text-xs font-semibold text-[#24211D] hover:bg-[#FDF7E3]"
                    >
                      Open full TV popup
                    </button>
                  </div>

                  <blockquote className="rounded-[16px] border-l-2 border-[#CC9B28] bg-white px-4 py-3 text-sm leading-relaxed text-[#24211D]">
                    <span className="mb-1 block text-[11px] font-medium text-[#6B655D]">
                      Tele-verified by {meta.tvVolunteer}
                    </span>
                    {meta.tvNotes}
                  </blockquote>

                  <label className="flex items-start gap-2.5 text-xs text-[#24211D]">
                    <input
                      type="checkbox"
                      disabled={readOnly}
                      checked={draft.tvCommentsVerified}
                      onChange={(e) => setDraft({ ...draft, tvCommentsVerified: e.target.checked })}
                      className="mt-0.5 size-4 accent-[#1F4430]"
                    />
                    <span>I cross-verified the tele-verification comments during the visit.</span>
                  </label>

                  <div className="divide-y divide-[rgba(38,33,27,0.08)] border-t border-[rgba(38,33,27,0.08)] pt-1">
                    {draft.flagChecks.length === 0 ? (
                      <p className="py-3 text-xs text-[#6B655D]">No flags were raised in TV.</p>
                    ) : (
                      draft.flagChecks.map((flag) => (
                        <div key={flag.id} className="space-y-2 py-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <strong className="text-sm font-semibold text-[#24211D]">{flag.label}</strong>
                              <p className="text-xs text-[#5C564E]">{flag.note}</p>
                            </div>
                            <div className="flex gap-3 text-xs font-medium">
                              <button
                                type="button"
                                disabled={readOnly}
                                onClick={() =>
                                  setDraft({
                                    ...draft,
                                    flagChecks: draft.flagChecks.map((f) =>
                                      f.id === flag.id ? { ...f, state: "verified" } : f,
                                    ),
                                  })
                                }
                                className={`border-b-2 pb-0.5 ${flag.state === "verified" ? "border-[#1F4430] text-[#1F4430] font-semibold" : "border-transparent text-[#6B655D]"}`}
                              >
                                Verified
                              </button>
                              <button
                                type="button"
                                disabled={readOnly}
                                onClick={() =>
                                  setDraft({
                                    ...draft,
                                    flagChecks: draft.flagChecks.map((f) =>
                                      f.id === flag.id ? { ...f, state: "contradicts" } : f,
                                    ),
                                  })
                                }
                                className={`border-b-2 pb-0.5 ${flag.state === "contradicts" ? "border-[#6E2E1C] text-[#6E2E1C] font-semibold" : "border-transparent text-[#6B655D]"}`}
                              >
                                Contradicts
                              </button>
                            </div>
                          </div>
                          {flag.state === "contradicts" && (
                            <input
                              type="text"
                              disabled={readOnly}
                              value={flag.reason}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  flagChecks: draft.flagChecks.map((f) =>
                                    f.id === flag.id ? { ...f, reason: e.target.value } : f,
                                  ),
                                })
                              }
                              placeholder="Reason it contradicts TV"
                              className="w-full rounded-[10px] border border-[#E4B6A4] bg-white px-3 py-1.5 text-xs"
                            />
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#E4DED4] bg-[#FAF8F3] px-5 py-3">
          <div className="flex items-center gap-2 text-xs">
            {savedNotice ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#1F4430]">
                <Check size={14} aria-hidden="true" />
                {savedNotice}
              </span>
            ) : gateIssues.length > 0 ? (
              <span className="inline-flex items-center gap-1.5 text-[#6E2E1C]">
                <AlertCircle size={14} aria-hidden="true" />
                {gateIssues[0]}
                {gateIssues.length > 1 ? ` (+${gateIssues.length - 1} more)` : ""}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[#1F4430]">
                <Check size={14} aria-hidden="true" />
                All mandatory checks verified
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {editing ? (
              <button
                type="button"
                disabled={gateIssues.length > 0}
                onClick={() => {
                  setEditing(false);
                  setSavedNotice("Checklist verified locally (mock mode)");
                }}
                className="rounded-full bg-[#FFC20E] px-5 py-2 text-xs font-semibold text-[#24211D] hover:bg-[#EAB000] disabled:opacity-45"
              >
                Save checklist
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-[rgba(38,33,27,0.14)] bg-white px-4 py-2 text-xs font-semibold text-[#24211D] hover:bg-[#F7F4EE]"
              >
                Close
              </button>
            )}
          </div>
        </footer>
      </div>
    </dialog>
  );
}
