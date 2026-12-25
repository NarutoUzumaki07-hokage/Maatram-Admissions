"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpen, Check, ChevronRight, ExternalLink, Flag, GraduationCap,
  House, MessageSquareText, PencilLine, Phone, UsersRound, Wallet, X,
} from "lucide-react";
import InterviewComments from "@/components/InterviewComments";
import { classifyGender } from "@/components/ApplicantCard";
import { BloomProgressStrip, PASTEL_PALETTE, SurfacePanel } from "@/components/ui";
import { StudentAvatar } from "./StudentAvatar";
import type { getTvVerificationDetail } from "@/lib/server/verificationStore";
import {
  HOUSING_LABELS, SCHOOLING_LABELS, verificationComments,
  type ChecklistKey, type TeleVerificationRecord,
} from "@/lib/tv/checklist";
import {
  flagText, interviewComments, interviewLines, steps, titles, type Step,
} from "@/lib/tv/interview";

export type VerifiedChecklistDetail = NonNullable<Awaited<ReturnType<typeof getTvVerificationDetail>>>;
type Detail = VerifiedChecklistDetail;

const sections = {
  family: ["sky", UsersRound],
  schooling: ["apricot", BookOpen],
  course: ["lavender", GraduationCap],
  income: ["sage", Wallet],
  housing: ["rose", House],
} as const;

const stepToLegacyKeys: Record<Step, ChecklistKey[]> = {
  family: ["family"],
  schooling: ["marks_totals", "schooling"],
  course: ["course"],
  income: ["income"],
  housing: ["housing"],
};

const statuses: Record<string, string> = {
  approve: "Approved",
  reject: "Rejected",
  hold: "On hold",
  flag: "In review",
  selected: "Selected",
  rejected: "Rejected",
  pending: "Pending",
};

function dateTimeIst(value: string) {
  return new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function legacyLines(detail: Detail, step: Step): string[] {
  const { applicant: a, verification: v } = detail;
  switch (step) {
    case "family":
      return [
        `Father — ${a.fatherName || "Not recorded"} (${a.fatherOccupation || "Occupation unknown"})`,
        `Mother — ${a.motherName || "Not recorded"} (${a.motherOccupation || "Occupation unknown"})`,
        a.siblingCount != null ? `Siblings — ${a.siblingCount}${a.siblingDetails ? ` · ${a.siblingDetails}` : ""}` : "",
      ].filter(Boolean);
    case "schooling":
      return [
        `10th total — ${a.tenthTotal || "Not recorded"}`,
        `12th total — ${a.twelfthTotal || "Not recorded"}`,
        `School — ${a.schoolName || "Not recorded"} (${SCHOOLING_LABELS[v.schoolingType].label})`,
        v.schoolingAnswer ? `${v.schoolingType === "govt_75" ? "Why Maatram?" : "Fee support"} — ${v.schoolingAnswer}` : "",
      ].filter(Boolean);
    case "course":
      return [
        `Course choice — ${v.courseChoice || a.preferredStream || "Not recorded"}`,
        v.courseReason ? `Reason — ${v.courseReason}` : "",
      ].filter(Boolean);
    case "income":
      return [
        `Annual family income — ${a.annualFamilyIncome != null ? `₹${a.annualFamilyIncome.toLocaleString("en-IN")}` : "Not recorded"}`,
        v.monthlyRevenueText ? `Monthly earnings — ${v.monthlyRevenueText}` : "",
      ].filter(Boolean);
    case "housing":
      return [
        `Home — ${HOUSING_LABELS[v.housingType]}`,
        `Other property — ${v.hasProperties ? "Yes" : "No"}`,
        v.propertyNote ? `Details — ${v.propertyNote}` : "",
      ].filter(Boolean);
  }
}

export default function VerifiedChecklistModal({
  applicationId,
  headers,
  commentsAtTop = true,
  readOnly = false,
  fallbackDetail,
  onClose,
}: {
  applicationId: string;
  headers: Record<string, string>;
  commentsAtTop?: boolean;
  readOnly?: boolean;
  fallbackDetail?: Detail;
  onClose: () => void;
}) {
  const modalRef = useRef<HTMLDialogElement>(null);
  const commentsBoxRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const fallbackRef = useRef(fallbackDetail);
  useEffect(() => {
    fallbackRef.current = fallbackDetail;
  }, [fallbackDetail]);
  const [detail, setDetail] = useState<Detail>();
  const [step, setStep] = useState<Step>("family");
  const [editing, setEditing] = useState(false);
  const [comments, setComments] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const url = `/api/tv/verifications/${encodeURIComponent(applicationId)}`;
  const headersKey = JSON.stringify(headers);

  useEffect(() => {
    const node = modalRef.current!;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (!node.open) node.showModal();
    const controller = new AbortController();

    async function load() {
      try {
        const res = await fetch(url, {
          headers: JSON.parse(headersKey) as Record<string, string>,
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await res.json();
        if (!res.ok) {
          if (fallbackRef.current) {
            const fb = fallbackRef.current;
            setComments(verificationComments(fb.verification, fb.volunteerComments));
            setDetail(fb);
            return;
          }
          throw new Error(data.error || "Could not load verification.");
        }
        const result: Detail = data;
        const v = result.verification;
        setComments(verificationComments(v, result.volunteerComments));
        const flaggedStep = v.interview?.flags[0]?.step;
        if (flaggedStep) setStep(flaggedStep);
        setDetail(result);
      } catch (e) {
        if (!controller.signal.aborted) {
          if (fallbackRef.current) {
            const fb = fallbackRef.current;
            setComments(verificationComments(fb.verification, fb.volunteerComments));
            setDetail(fb);
            return;
          }
          setError(e instanceof Error ? e.message : "Could not load verification.");
        }
      }
    }
    void load();
    return () => {
      controller.abort();
      node.close();
      document.body.style.overflow = prev;
    };
  }, [headersKey, url]);

  useEffect(() => {
    if (editing) commentsBoxRef.current?.focus();
  }, [editing]);

  const v = detail?.verification;
  const a = detail?.applicant;
  const baseline = v ? verificationComments(v, detail?.volunteerComments) : "";
  const dirty = !!v && comments !== baseline;

  function canLeave() {
    return !saving && (!dirty || window.confirm("Discard unsaved comment edits?"));
  }

  async function saveComments() {
    if (!detail || !v || !dirty || saving) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(url, {
        method: "PATCH",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ comments, version: v.version }),
      });
      const data: { verification?: TeleVerificationRecord; error?: string } = await res.json();
      if (!res.ok || !data.verification) {
        throw new Error(data.error || "Could not save comments.");
      }
      setDetail({ ...detail, verification: { ...v, ...data.verification } });
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save comments. Retry.");
    } finally {
      setSaving(false);
    }
  }

  function selectStep(next: Step) {
    setStep(next);
    panelRef.current?.focus({ preventScroll: true });
    panelRef.current?.scrollIntoView({ block: "nearest" });
  }

  const [tone, SectionIcon] = sections[step];
  const palette = PASTEL_PALETTE[tone];
  const statusLabel = v?.outcome ? statuses[v.outcome] ?? v.outcome : v ? statuses[v.decision] ?? v.decision : "";
  const isStepDone = (s: Step) =>
    v?.interview
      ? v.interview.done.includes(s)
      : !!v && stepToLegacyKeys[s].every((k) => v.items.some((i) => i.key === k && i.state === "verified"));
  const isStepFlagged = (s: Step) =>
    v?.interview
      ? v.interview.flags.some((f) => f.step === s)
      : !!v && stepToLegacyKeys[s].some((k) => v.items.some((i) => i.key === k && i.state !== "verified"));

  const summaries: Record<Step, string> = v?.interview
    ? {
        family: v.interview.answers.parents || "Parent details",
        schooling: v.interview.answers.schoolType || (v.interview.answers.government === "Yes" ? "Government school" : a?.board || "School history"),
        course: v.interview.answers.course || a?.preferredStream || "Course and motivation",
        income: v.interview.answers.source || (a?.annualFamilyIncome != null ? `₹${a.annualFamilyIncome.toLocaleString("en-IN")} per year` : "Family earnings"),
        housing: v.interview.answers.home || "Housing and assets",
      }
    : {
        family: a?.siblingCount != null ? `${a.siblingCount} sibling${a.siblingCount === 1 ? "" : "s"}` : a?.fatherName || "Parent details",
        schooling: a?.board || (v ? SCHOOLING_LABELS[v.schoolingType].label : "School history"),
        course: v?.courseChoice || a?.preferredStream || "Course and motivation",
        income: a?.annualFamilyIncome != null ? `₹${a.annualFamilyIncome.toLocaleString("en-IN")} per year` : "Family earnings",
        housing: v ? HOUSING_LABELS[v.housingType] : "Housing and assets",
      };

  const completedStepsCount = steps.filter(isStepDone).length;
  const lines = comments.split("\n").filter((l) => l.trim());
  const stepLines = v?.interview ? interviewLines(v.interview, step) : detail ? legacyLines(detail, step) : [];
  const stepNote = v?.interview?.notes[step];
  const stepFlags = v?.interview ? v.interview.flags.filter((f) => f.step === step) : [];

  return (
    <dialog
      ref={modalRef}
      aria-label="Verified student checklist"
      onCancel={(e) => {
        e.preventDefault();
        if (canLeave()) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && canLeave()) onClose();
      }}
      className="m-auto h-[90dvh] max-h-[90dvh] w-[92vw] max-w-[1180px] overflow-y-auto overflow-x-hidden overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-[24px] border border-black/10 bg-[#FDFCF9] text-sm text-[#24211D] backdrop:bg-[#24211D]/30 backdrop:backdrop-blur-sm [&_button:enabled]:cursor-pointer [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-offset-2 [&_button:focus-visible]:outline-[#2C4768]"
    >
      <article className="[overflow-wrap:anywhere]">
        {/* Mac terminal–style header matching TV Volunteer InterviewDialog */}
        <header className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-[#E4DED4] bg-[#FAF8F3] px-3 py-2 sm:gap-4 sm:px-6">
          <span aria-hidden className="hidden gap-1.5 sm:flex">
            <i className="size-3 rounded-full bg-[#E48572]" />
            <i className="size-3 rounded-full bg-[#EDBC51]" />
            <i className="size-3 rounded-full bg-[#7FB293]" />
          </span>
          {a && <StudentAvatar gender={classifyGender(a.gender)} className="h-12 w-10 shrink-0" />}
          <div className="mr-auto min-w-0 flex-1">
            <h2 className="truncate font-serif text-xl font-semibold leading-tight sm:text-2xl">
              {a?.fullName ?? "Loading verification…"}
            </h2>
            {a && v && (
              <p className="mt-0.5 truncate text-xs text-[#5C564E]">
                #{applicationId} · {a.district} · {statusLabel} · Verified by {v.volunteerName}
                {detail.volunteerPhone ? ` (${detail.volunteerPhone})` : ""} · {dateTimeIst(v.updatedAt)}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {a?.mobile && (
              <a
                href={`tel:${a.mobile}`}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-3.5 py-2 font-mono text-xs font-semibold hover:bg-[#F7F4EE]"
              >
                <Phone size={14} />
                {a.mobile}
              </a>
            )}
            <Link
              href={`/applications/${encodeURIComponent(applicationId)}?from=tv-admin`}
              onClick={(e) => {
                if (!canLeave()) e.preventDefault();
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-3.5 py-2 text-xs font-semibold hover:bg-[#F7F4EE]"
            >
              Application <ExternalLink size={13} />
            </Link>
            <button
              type="button"
              aria-label="Close verification popup"
              disabled={saving}
              onClick={() => {
                if (canLeave()) onClose();
              }}
              className="grid size-10 shrink-0 place-items-center rounded-full border border-black/10 bg-white hover:bg-[#F7F4EE]"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {!detail || !v ? (
          <p role="status" className="p-8 text-sm text-[#5C564E]">
            {error || "Opening verified checklist…"}
          </p>
        ) : (
          <div className="space-y-4 p-3 sm:p-5">
            {(() => {
              const commentsSection = (
                <SurfacePanel
                  title="Comments"
                  subtitle={
                    dirty
                      ? "Unsaved changes"
                      : v.commentsEditedAt
                        ? `Edited ${dateTimeIst(v.commentsEditedAt)}`
                        : commentsAtTop
                          ? "Highest priority · Verified application notes"
                          : "Call comments & notes"
                  }
                  headerRight={
                    readOnly || !commentsAtTop || !v.version ? undefined : editing ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            setEditing(false);
                            setError("");
                          }}
                          className="rounded-full border border-black/10 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#F7F4EE]"
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          disabled={!dirty || saving || comments.length > 10000}
                          onClick={() => void saveComments()}
                          className="rounded-full bg-[#FFC20E] px-4 py-1.5 text-xs font-semibold hover:bg-[#EAB000] disabled:opacity-50"
                        >
                          {saving ? "Saving…" : "Save comments"}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditing(true)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#FDF7E3]"
                      >
                        <PencilLine size={13} />
                        Edit comments
                      </button>
                    )
                  }
                >
                  {editing ? (
                    <textarea
                      ref={commentsBoxRef}
                      aria-label="Verification comments"
                      value={comments}
                      readOnly={saving}
                      maxLength={10000}
                      onChange={(e) => setComments(e.target.value)}
                      placeholder="Add or edit comments for this verification"
                      className="block min-h-32 w-full resize-y rounded-xl border border-black/15 bg-white px-4 py-3 text-sm leading-6 [field-sizing:content] focus:outline-2 focus:outline-[#795B13]"
                    />
                  ) : v.interview && comments === interviewComments(v.interview, v.outcome, v.reason) ? (
                    <div className="space-y-2">
                      {v.reason && (
                        <p className="rounded-xl border border-black/10 bg-white p-3 text-sm whitespace-pre-line">
                          <strong>Decision note:</strong> {v.reason}
                        </p>
                      )}
                      <InterviewComments
                        draft={v.interview}
                        limits={detail.limits}
                        visitResolved={v.items.find((item) => item.key === "housing")?.pvResolved}
                        select={(targetStep) => selectStep(targetStep)}
                      />
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-(--sky-border) bg-(--sky-bg) px-4 py-3 text-sm">
                      {lines.length === 0 ? (
                        <p className="text-[#5C564E]">No comments recorded yet.</p>
                      ) : (
                        <ul className="list-disc space-y-1 pl-4 marker:text-(--sky-ink)">
                          {lines.map((line, i) => (
                            <li key={i} className="whitespace-pre-wrap leading-relaxed text-[#24211D]">
                              {line}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                  {comments.length > 10000 && (
                    <p role="alert" className="mt-2 text-xs text-[#792D1B]">
                      Shorten comments to 10,000 characters before saving.
                    </p>
                  )}
                  {error && (
                    <p role="alert" className="mt-2 text-xs text-[#792D1B]">
                      {error}
                    </p>
                  )}
                </SurfacePanel>
              );

              return (
                <>
                  {commentsAtTop && commentsSection}

                  {/* 5-step TV Volunteer checklist design (read-only) */}
                  <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(360px,1.05fr)]">
                    <SurfacePanel
                      title="Verification checklist"
                      subtitle={`${completedStepsCount} of 5 verified · Read-only`}
                      headerRight={
                        <BloomProgressStrip
                          items={steps.map((s) => ({
                            id: s,
                            color: PASTEL_PALETTE[sections[s][0]].dot,
                            filled: isStepDone(s),
                          }))}
                        />
                      }
                    >
                      <div className="grid grid-cols-1 gap-3.5 min-[30rem]:grid-cols-2">
                        {steps.map((s, i) => {
                          const [sTone, Icon] = sections[s];
                          const p = PASTEL_PALETTE[sTone];
                          const done = isStepDone(s);
                          const flagged = isStepFlagged(s);
                          return (
                            <button
                              key={s}
                              type="button"
                              aria-pressed={step === s}
                              onClick={() => selectStep(s)}
                              style={{
                                background: done ? `linear-gradient(155deg,${p.bg},${p.fill})` : p.bg,
                                color: p.ink,
                                borderColor: p.softRing,
                              }}
                              className={`flex min-h-32 flex-col justify-between gap-3 rounded-[20px] border p-4 text-left hover:ring-2 hover:ring-black/15 aria-pressed:ring-2 aria-pressed:ring-[#24211D]/50 aria-pressed:ring-offset-2 motion-safe:transition-shadow ${
                                s === "housing" ? "min-[30rem]:col-span-2" : ""
                              }`}
                            >
                              <span className="flex items-start justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5">
                                  <span
                                    className={`grid size-8 shrink-0 place-items-center rounded-full font-mono text-xs font-semibold ${
                                      flagged
                                        ? "bg-[#F8D5BD] text-[#792D1B]"
                                        : done
                                          ? "bg-[#244B34] text-white"
                                          : "bg-white/85"
                                    }`}
                                  >
                                    {flagged ? <Flag size={15} /> : done ? <Check size={16} /> : `0${i + 1}`}
                                  </span>
                                  <span className="rounded-full bg-white/80 px-2 py-1 text-[11px] font-semibold">
                                    {flagged ? "Flagged" : done ? "Complete" : "Not checked"}
                                  </span>
                                </span>
                                <Icon className="size-8 shrink-0 opacity-80 sm:size-9" strokeWidth={1.45} />
                              </span>
                              <span className="flex w-full items-end justify-between gap-2">
                                <span className="min-w-0">
                                  <strong className="block font-serif text-[17px] font-semibold leading-snug text-[#24211D]">
                                    {titles[s]}
                                  </strong>
                                  <span className="mt-1 line-clamp-2 text-xs font-medium">{summaries[s]}</span>
                                </span>
                                <ChevronRight size={16} className="shrink-0" />
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </SurfacePanel>

                    <div
                      ref={panelRef}
                      tabIndex={-1}
                      className="min-w-0 space-y-3 rounded-[24px] border border-black/10 bg-[#FAF8F3] p-4 sm:p-5"
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <span
                          className="grid size-11 place-items-center rounded-[15px]"
                          style={{ background: palette.fill, color: palette.ink }}
                        >
                          <SectionIcon size={22} />
                        </span>
                        <div className="mr-auto">
                          <h3 className="font-serif text-xl font-semibold sm:text-2xl">{titles[step]}</h3>
                          <p className="text-xs text-[#5C564E]">
                            Step {steps.indexOf(step) + 1} of 5 · Read-only snapshot
                          </p>
                        </div>
                      </div>

                      {stepLines.length === 0 ? (
                        <p className="rounded-xl border border-black/10 bg-white p-3 text-xs text-[#5C564E]">
                          No entries recorded for this section.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {stepLines.map((line, i) => {
                            const split = line.indexOf(" — ");
                            return (
                              <div key={i} className="rounded-xl border border-black/10 bg-white p-3 text-sm">
                                {split > 0 && split < 45 ? (
                                  <>
                                    <strong className="block text-xs font-semibold text-[#5C564E]">
                                      {line.slice(0, split)}
                                    </strong>
                                    <span className="mt-0.5 block whitespace-pre-line text-[#24211D]">
                                      {line.slice(split + 3)}
                                    </span>
                                  </>
                                ) : (
                                  <span className="whitespace-pre-line text-[#24211D]">{line}</span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {stepFlags.length > 0 && (
                        <div className="space-y-1.5">
                          {stepFlags.map((f, i) => (
                            <p
                              key={i}
                              className="rounded-xl border border-[#E4B6A4] bg-[#FDF1EB] p-3 text-xs text-[#6E2E1C]"
                            >
                              <strong>Flagged:</strong> {flagText(f)}
                            </p>
                          ))}
                        </div>
                      )}

                      {stepNote && (
                        <div
                          className="rounded-[16px] border border-black/5 p-3 text-xs"
                          style={{ background: palette.bg, color: palette.ink }}
                        >
                          <div className="flex items-center gap-1.5 font-semibold">
                            <MessageSquareText size={14} />
                            Section note
                          </div>
                          <p className="mt-1 whitespace-pre-line text-sm text-[#24211D]">{stepNote}</p>
                        </div>
                      )}

                      {detail.pvHandoffItems
                        .filter((f) => stepToLegacyKeys[step].includes(f.key as ChecklistKey) || (step === "housing" && f.key === "eb_card"))
                        .map((f) => (
                          <p key={f.id} className="rounded-xl bg-[#F9EDC7] p-3 text-xs text-[#61440D]">
                            {f.pvResolved ? "Resolved" : "Physical verification"} · {f.label}
                            {f.note ? ` — ${f.note}` : ""}
                          </p>
                        ))}
                    </div>
                  </div>

                  {!commentsAtTop && commentsSection}
                </>
              );
            })()}
          </div>
        )}
      </article>
    </dialog>
  );
}
