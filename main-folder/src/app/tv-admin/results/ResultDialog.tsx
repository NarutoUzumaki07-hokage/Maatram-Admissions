import InterviewComments from "@/components/InterviewComments";
import { interviewComments, interviewLines, flagText } from "@/lib/tv/interview";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowUpRight, Check, ExternalLink, Flag, MapPin, MessageSquarePlus, PencilLine, Phone, X } from "lucide-react";
import { BloomProgressStrip, FlowerStem, PASTEL_PALETTE, SurfacePanel } from "@/components/ui";
import { classifyGender } from "@/components/ApplicantCard";
import { StudentAvatar } from "../StudentAvatar";
import type { getTvVerificationDetail } from "@/lib/server/verificationStore";
import {
  CHECKLIST_FIELDS, HOUSING_LABELS, SCHOOLING_LABELS, verificationComments,
  type ChecklistKey, type TeleVerificationRecord,
} from "@/lib/tv/checklist";

type Detail = NonNullable<Awaited<ReturnType<typeof getTvVerificationDetail>>>;

const sections = {
  family: { title: "Family details", flower: "tulip", tone: "sky" },
  marks_totals: { title: "10th & 12th marks", flower: "spire", tone: "sage" },
  schooling: { title: "Schooling", flower: "marigold", tone: "apricot" },
  course: { title: "Course of interest", flower: "lilac", tone: "lavender" },
  income: { title: "Source of income", flower: "sunflower", tone: "honey" },
  housing: { title: "Properties & loans", flower: "peach_tulip", tone: "rose" },
} as const;

function annualIncome(value: number | null) {
  return value == null ? "Not recorded" : `₹${value.toLocaleString("en-IN")}`;
}

function SectionDetails({ detail, section }: { detail: Detail; section: ChecklistKey }) {
  const { applicant: a, verification: v } = detail;
  const palette = PASTEL_PALETTE[sections[section].tone];
  const income = annualIncome(a.annualFamilyIncome);
  const fields: Record<ChecklistKey, [string, string | number | null, boolean?][]> = {
    family: [["Siblings", a.siblingCount], ["Annual income", income]],
    marks_totals: v.interview ? [
      ["Form · 10th", a.tenthTotal], ["Form · 12th", a.twelfthTotal],
      ["Confirmed · 10th", v.interview.confirmed.includes("tenth") ? v.interview.answers.tenth ?? null : null],
      ["Confirmed · 12th", v.interview.confirmed.includes("twelfth") ? v.interview.answers.twelfth ?? null : null],
    ] : [["10th total", a.tenthTotal], ["12th total", a.twelfthTotal]],
    schooling: [["School", a.schoolName, true], ["Board", a.board], ["School type", SCHOOLING_LABELS[v.schoolingType].label]],
    course: [["Applied for", a.preferredStream], ["Choice", v.courseChoice]],
    income: [["Monthly earnings", v.monthlyRevenueText], ["Annual income", income],
      ["Father’s work", a.fatherOccupation], ["Mother’s work", a.motherOccupation]],
    housing: [["Home", HOUSING_LABELS[v.housingType]], ["Other property", v.hasProperties ? "Yes" : "No"]],
  };
  const context: Partial<Record<ChecklistKey, [string, string | null]>> = {
    family: ["Sibling details", a.siblingDetails],
    schooling: [v.schoolingType === "govt_75" ? "Why Maatram?" : "How fees were paid", v.schoolingAnswer],
    course: ["Reason for choosing this course", v.courseReason],
    housing: ["Property and loan details", v.propertyNote],
  };
  const answer = context[section];
  return (
    <div className="space-y-3">
      {section === "family" && (
        <div className="grid grid-cols-2 gap-2">
          {[
            ["Father", a.fatherName, a.fatherOccupation, a.fatherPhone],
            ["Mother", a.motherName, a.motherOccupation, a.motherPhone],
          ].map(([label, name, job, phone]) => (
            <div key={label} className="rounded-[18px] border border-black/10 bg-white p-3">
              <p className="text-xs text-[#6B655D]">{label}</p>
              <p className="mt-1 font-serif text-base font-semibold">{name || "Not recorded"}</p>
              <p className="text-xs text-[#5C564E]">{job || "Occupation unknown"}</p>
              <p className="mt-2 font-mono text-[11px]">{phone || "No phone"}</p>
            </div>
          ))}
        </div>
      )}
      <dl className="grid grid-cols-2 gap-2">
        {fields[section].map(([label, value, wide]) => (
          <div key={label} style={{ background: palette.bg, color: palette.ink, borderColor: palette.softRing }}
            className={`rounded-[16px] border p-3 ${wide ? "col-span-2" : ""}`}>
            <dt className="text-xs">{label}</dt>
            <dd className={`mt-1 font-semibold ${section === "marks_totals" ? "font-mono text-lg" : "text-sm"}`}>
              {value === 0 ? 0 : value || "Not recorded"}
            </dd>
          </div>
        ))}
      </dl>
      {answer && (
        <div className="rounded-[16px] border border-black/10 bg-white p-3">
          <h4 className="text-xs font-medium text-[#6B655D]">{answer[0]}</h4>
          <p className="mt-1 whitespace-pre-line leading-relaxed">{answer[1] || "Not recorded"}</p>
        </div>
      )}
      {section === "marks_totals" && a.marksChecks?.map((c, i) => (
        <div key={i} className="rounded-[16px] border border-[#E4B6A4] bg-[#FDF1EB] p-3 text-xs text-[#6E2E1C]">
          <strong>{c.field_path.replace(/^marks(10|12)\./, "$1th ").replaceAll("_", " ")}</strong> · {c.result.replaceAll("_", " ")}
          <div className="mt-2 grid grid-cols-2 gap-2 font-mono">
            <span>Form {c.form_value ?? "—"}</span><span>OCR {c.extracted_value ?? "—"}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function ResultHeader({ detail }: { detail: Detail }) {
  const { applicant: a, verification: v } = detail;
  const gender = classifyGender(a.gender);
  const color = PASTEL_PALETTE[gender === "girl" ? "rose" : gender === "boy" ? "sky" : "linen"];
  return (
    <div className="grid gap-4 rounded-[24px] border border-black/10 bg-[#FAF8F3] p-4 sm:px-6 md:grid-cols-[1.2fr_1fr] md:items-center">
      <div className="flex items-center gap-4">
        <div className="grid size-16 shrink-0 place-items-center rounded-[20px] border sm:size-20"
          style={{ background: color.bg, borderColor: color.softRing }}>
          <StudentAvatar gender={gender} className="h-14 w-12 sm:h-[70px] sm:w-16" />
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-serif text-2xl font-semibold leading-tight tracking-tight sm:text-[30px]">{a.fullName}</h3>
            <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold capitalize ${v.decision === "selected"
              ? "border-[#B2CCB9] bg-[#EEF7F1] text-[#1F4430]" : "border-[#E4B6A4] bg-[#FDF1EB] text-[#6E2E1C]"}`}>{v.outcome === "flag" ? "Review" : v.decision}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#5C564E]">
            <span className="inline-flex items-center gap-1.5 font-mono text-[13px] font-semibold tabular-nums"><Phone size={13}/>{a.mobile || "Phone unavailable"}</span>
            <span className="inline-flex items-center gap-1"><MapPin size={13}/>{a.district}</span>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3 border-t border-black/10 pt-4 md:border-l md:border-t-0 md:pl-6 md:pt-0">
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full border border-[#BCB5DA] bg-[#F3F0FA] font-serif text-lg font-semibold text-[#3A2F63]">
          {v.volunteerName.split(/\s+/).slice(0, 2).map(part => part[0]).join("")}
        </span>
        <div>
          <p className="text-xs text-[#6B655D]">Verified by</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <strong className="font-serif text-xl font-semibold">{v.volunteerName}</strong>
            <span className="rounded-full border border-black/10 bg-white px-2 py-1 font-mono text-xs tabular-nums">{detail.volunteerPhone || "Phone unavailable"}</span>
          </div>
          <time dateTime={v.updatedAt} className="mt-1 block font-mono text-[11px] text-[#5C564E]">{dateTime(v.updatedAt)}</time>
        </div>
      </div>
    </div>
  );
}

function renderComment(line: string, index: number) {
  const split = line.indexOf(" — ");
  const label = line.slice(0, split);
  const section = CHECKLIST_FIELDS.find(field => field.label === label);
  return (
    <p key={index} className="whitespace-pre-wrap leading-relaxed text-[#5C564E]">
      {split > 0 && split < 45 ? (
        <><strong className="text-[#24211D]">{section ? sections[section.key].title : label}</strong> · {line.slice(split + 3)}</>
      ) : <span className="font-medium text-[#24211D]">{line}</span>}
    </p>
  );
}

function dateTime(value: string) {
  return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

export default function ResultDialog({ applicationId, headers, onClose }: {
  applicationId: string;
  headers: Record<string, string>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const commentsBox = useRef<HTMLTextAreaElement>(null);
  const [detail, setDetail] = useState<Detail>();
  const [key, setKey] = useState<ChecklistKey>("family");
  const [editing, setEditing] = useState(false);
  const [comments, setComments] = useState("");
  const [noting, setNoting] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const url = `/api/tv/verifications/${encodeURIComponent(applicationId)}`;

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetch(url, { headers, cache: "no-store", signal: controller.signal });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not load this result.");
        const result: Detail = data;
        const v = result.verification;
        if (!v.version || (v.decision === "pending" && v.outcome !== "flag")) throw new Error("No completed verification is available.");
        setComments(verificationComments(v, result.volunteerComments));
        setKey(v.items.find(i => i.state === "mismatch")?.key
          ?? v.items.find(i => i.state === "doubtful")?.key
          ?? (v.housingType === "rental" ? "housing" : "family"));
        setDetail(result);
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not load this result.");
      }
    }
    void load();
    return () => {
      controller.abort();
      node.close();
      document.body.style.overflow = overflow;
    };
  }, [headers, url]);

  const v = detail?.verification;
  const dirty = !!v && comments !== verificationComments(v, detail?.volunteerComments);
  const item = v?.items.find(i => i.key === key);
  const field = CHECKLIST_FIELDS.find(f => f.key === key)!;
  const extraReasons = key === "housing" ? ["Verify rental agreement", "Bank loan reported — check loan documents"]
    : key === "schooling" ? ["Confirm fee sponsor’s name", "Check education loan documents"]
    : key === "income" ? ["Confirm number of earners on visit"] : [];

  const openFlags = detail?.pvHandoffItems.filter(f => !f.pvResolved) ?? [];
  const lines = comments.split("\n").filter(line => line.trim());
  const a = detail?.applicant;
  const previews = {
    family: a?.siblingCount == null ? a?.fatherName : `${a.siblingCount} sibling${a.siblingCount === 1 ? "" : "s"}`,
    marks_totals: `${a?.tenthTotal} · ${a?.twelfthTotal}`,
    schooling: a?.board || (v && SCHOOLING_LABELS[v.schoolingType].label),
    course: v?.courseChoice || a?.preferredStream,
    income: annualIncome(a?.annualFamilyIncome ?? null),
    housing: v?.interview ? v.interview.answers.home : v && HOUSING_LABELS[v.housingType],
  };

  function selectSection(id: ChecklistKey, jump = false) {
    if (key !== id && reason.trim() && !window.confirm("Discard the unfinished note?")) return;
    if (key !== id) {
      setKey(id);
      setNoting(false);
      setReason("");
    }
    if (jump || window.innerWidth < 1024) {
      const panel = document.getElementById("result-detail");
      panel?.focus({ preventScroll: true });
      panel?.scrollIntoView({ block: "start" });
    }
  }

  useEffect(() => {
    if (editing) commentsBox.current?.focus();
  }, [editing]);

  function canLeave() {
    return !saving && ((!dirty && !reason.trim()) || window.confirm("Discard unsaved comments and notes?"));
  }

  async function save() {
    if (!detail || !dirty || saving) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(url, {
        method: "PATCH",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ comments, version: detail.verification.version }),
      });
      const data: { verification?: TeleVerificationRecord; error?: string } = await res.json();
      if (!res.ok || !data.verification) throw new Error(data.error || "Could not save comments.");
      setDetail({ ...detail, verification: data.verification });
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save comments. Retry.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} aria-label="Tele-verification result"
      onCancel={e => { e.preventDefault(); if (canLeave()) onClose(); }}
      onClick={e => { if (e.target === e.currentTarget && canLeave()) onClose(); }}
      className="m-auto max-h-[92dvh] w-[96vw] max-w-[1200px] overflow-y-auto overscroll-contain rounded-[24px] border border-black/10 bg-[#FDFCF9] text-sm text-[#24211D] backdrop:bg-[#24211D]/30 backdrop:backdrop-blur-sm [&_button:enabled]:cursor-pointer [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-offset-2">
      <div className="[overflow-wrap:anywhere]">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-[#E4DED4] bg-[#FAF8F3] px-4 py-2 sm:px-6">
          <span aria-hidden className="flex gap-1.5"><i className="size-3 rounded-full bg-[#E48572]"/><i className="size-3 rounded-full bg-[#EDBC51]"/><i className="size-3 rounded-full bg-[#7FB293]"/></span>
          <h2 className="mr-auto text-xs font-semibold">Tele-verification</h2>
          {v && <Link href={`/applications/${encodeURIComponent(applicationId)}?from=tv-admin`}
            onClick={e => { if (!canLeave()) e.preventDefault(); }}
            className="inline-flex items-center gap-1 text-xs font-medium hover:underline">Application <ExternalLink size={13}/></Link>}
          <button aria-label="Close result" disabled={saving} onClick={() => { if (canLeave()) onClose(); }} className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-white"><X size={17}/></button>
        </header>
        {!detail || !v ? (
          <p role="status" className="p-8">{error || "Loading verification…"}</p>
        ) : (
          <div className="space-y-4 p-3 sm:p-6">
            <ResultHeader detail={detail} />
            {v.outcome === "flag" && <p className="rounded-[18px] border border-[#E4B6A4] bg-[#FDF1EB] p-4 text-[#6E2E1C]">
              <strong>Review requested</strong> · {v.reason}
            </p>}

            <section aria-label="Comments" className="rounded-[24px] border border-black/10 bg-[#FAF8F3] p-5 sm:p-6">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h3 className="font-serif text-[26px] font-semibold leading-none tracking-tight">Comments</h3>
                <span role="status" className="mr-auto text-xs text-[#6B655D]">
                  {dirty ? "Unsaved changes" : v.commentsEditedAt ? `Edited ${dateTime(v.commentsEditedAt)}` : ""}
                </span>
                {editing ? (
                  <>
                    <button disabled={saving} onClick={() => { setEditing(false); setError(""); }}
                      className="rounded-full border border-black/10 bg-white px-3 py-2 text-xs font-semibold hover:bg-[#F7F4EE]">Preview</button>
                    <button disabled={!dirty || saving || comments.length > 10000} onClick={save}
                      className="rounded-full bg-[#FFC20E] px-4 py-2 text-xs font-semibold hover:bg-[#EAB000] disabled:opacity-50">{saving ? "Saving…" : "Save comments"}</button>
                  </>
                ) : (
                  <button onClick={() => setEditing(true)} className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-white px-3 py-2 text-xs font-semibold hover:bg-[#FDF7E3]">
                    <PencilLine size={14}/> Edit comments
                  </button>
                )}
              </div>
              {editing ? (
                <textarea aria-label="Comments" ref={commentsBox} value={comments} readOnly={saving} maxLength={10000}
                  onChange={e => setComments(e.target.value)} placeholder="Add a comment about this verification"
                  className="block min-h-36 w-full resize-y rounded-xl border border-black/15 bg-white px-4 py-3 leading-6 [field-sizing:content] focus:outline-2 focus:outline-[#795B13]"/>
              ) : (
                <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_15rem] items-start">
                  {v.interview && comments === interviewComments(v.interview, v.outcome, v.reason) ? (
                    <div className="min-w-0 space-y-2">
                      {v.reason && v.outcome !== "flag" && (
                        <p className="rounded-xl bg-white p-3 text-sm whitespace-pre-line [overflow-wrap:anywhere]"><strong>Decision note</strong> {v.reason}</p>
                      )}
                      <InterviewComments draft={v.interview} limits={detail.limits}
                        visitResolved={v.items.find(item => item.key === "housing")?.pvResolved}
                        select={(step, flag) => selectSection(flag?.field === "tenth" || flag?.field === "twelfth" ? "marks_totals" : step, true)}/>
                    </div>
                  ) : (
                    <div className="min-w-0 rounded-2xl border border-(--sky-border) bg-(--sky-bg) px-4 py-3 text-sm [overflow-wrap:anywhere]">
                      {lines.length === 0 ? <p>No comments recorded.</p> : (
                        <ul className="list-disc space-y-1 pl-4 marker:text-(--sky-ink)">
                          {lines.map((line, i) => <li key={i}>{renderComment(line, i)}</li>)}
                        </ul>
                      )}
                    </div>
                  )}
                  <div className={`rounded-[18px] border p-4 ${openFlags.length
                    ? "border-[#E5CD84] bg-[#FDF7E3] text-[#4F3700]" : "border-[#B2CCB9] bg-[#EEF7F1] text-[#1F4430]"}`}>
                    <h4 className="flex items-center gap-2 font-serif text-lg font-semibold">
                      {openFlags.length ? <Flag size={16}/> : <Check size={16}/>} Physical verification
                    </h4>
                    {openFlags.length ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {openFlags.map(flag => (
                          <button key={flag.id} onClick={() => selectSection(flag.key === "eb_card" ? "housing" : flag.key, true)}
                            className="inline-flex items-center gap-1 rounded-full border border-black/10 bg-white/80 px-2.5 py-1.5 text-left text-xs font-medium hover:bg-white">
                            {flag.label}<ArrowUpRight size={12}/>
                          </button>
                        ))}
                      </div>
                    ) : <p className="mt-1 text-xs">No outstanding flags</p>}
                  </div>
                </div>
              )}
              {comments.length > 10000 && <p role="alert">Shorten comments to 10,000 characters before saving.</p>}
              {error && <p role="alert" className="mt-2 text-[#852E20]">{error}</p>}
            </section>

            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_352px]">
              <SurfacePanel title="Verification checklist" subtitle={`${v.items.filter(i => i.state === "verified").length} of 6 verified`}
                headerRight={<BloomProgressStrip items={CHECKLIST_FIELDS.map(({ key: id }) => ({
                  id, color: PASTEL_PALETTE[sections[id].tone].dot,
                  filled: v.items.some(i => i.key === id && i.state === "verified"),
                }))} />}>
                <div className="grid grid-cols-1 gap-3.5 min-[29rem]:grid-cols-2 md:grid-cols-3 lg:grid-cols-2 min-[70rem]:grid-cols-3">
                  {CHECKLIST_FIELDS.map(({ key: id }) => {
                    const { flower, title, tone } = sections[id];
                    const palette = PASTEL_PALETTE[tone];
                    const answer = v.items.find(i => i.key === id);
                    const verified = answer?.state === "verified";
                    const flagged = openFlags.some(f => f.key === id || (id === "housing" && f.key === "eb_card"));
                    return (
                      <button key={id} aria-pressed={id === key} aria-controls="result-detail" disabled={saving}
                        onClick={() => selectSection(id)}
                        style={{
                          background: verified ? `linear-gradient(155deg, ${palette.bg}, ${palette.fill})` : palette.bg,
                          color: palette.ink, borderColor: palette.softRing,
                        }}
                        className={`flex min-h-[178px] flex-col justify-between gap-3 rounded-[20px] border p-4 text-left motion-safe:transition-shadow hover:ring-2 hover:ring-black/15 ${key === id ? "ring-2 ring-[#24211D]/50 ring-offset-2" : ""}`}>
                        <span className="flex items-start justify-between gap-1">
                          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold capitalize ${verified ? "bg-white/80" : "bg-[#FDF1EB] text-[#6E2E1C]"}`}>
                            {verified ? <Check size={13}/> : <AlertCircle size={13}/>}{answer?.state ?? "Not recorded"}
                          </span>
                          <FlowerStem kind={flower} completed={verified} className="-mr-1 -mt-1 h-14 w-11 shrink-0"/>
                        </span>
                        <span>
                          <strong className="block font-serif text-[17px] font-semibold leading-snug text-[#24211D]">{title}</strong>
                          <span className="mt-1.5 flex items-center gap-1.5 text-xs font-medium">
                            {flagged && <Flag size={12} className="shrink-0" aria-label="Physical verification flag"/>}
                            <span className="line-clamp-2">{previews[id] || "Not recorded"}</span>
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </SurfacePanel>
              <aside id="result-detail" tabIndex={-1} className="min-w-0 scroll-mt-16 space-y-4 rounded-[24px] border border-black/10 bg-[#FAF8F3] p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-serif text-xl font-semibold">{sections[key].title}</h3>
                  <button aria-expanded={noting} onClick={() => setNoting(!noting)} className="inline-flex items-center gap-1 rounded-full border border-[#D8CCB5] bg-white px-3 py-2 text-xs font-semibold hover:bg-[#FFF2C4]"><MessageSquarePlus size={14}/> Note</button>
                </div>
                {noting && (
                  <form className="my-3 space-y-2" onSubmit={e => {
                    e.preventDefault();
                    if (!reason.trim() || saving) return;
                    setComments([comments.trimEnd(), `${sections[key].title} — ${reason.trim()}`].filter(Boolean).join("\n"));
                    setReason(""); setNoting(false);
                    setEditing(true);
                    commentsBox.current?.focus();
                  }}>
                    <label htmlFor="note-reason" className="text-xs font-semibold">Reason for note</label>
                    <div className="flex flex-wrap gap-1.5">
                      {[...field.quickChips, ...extraReasons].map(text => (
                        <button key={text} type="button" aria-pressed={reason === text} onClick={() => setReason(text)}
                          className="rounded-xl border border-[#DED5C4] bg-white px-2 py-1 text-left text-xs hover:bg-[#FFF2C4] aria-pressed:bg-[#FFE299]">{text}</button>
                      ))}
                    </div>
                    <textarea id="note-reason" required value={reason} maxLength={300} onChange={e => setReason(e.target.value)} placeholder="Choose a reason or write your own" className="w-full rounded-xl border border-[#DED5C4] bg-white p-2"/>
                    <button disabled={saving || !reason.trim()} className="rounded-full bg-[#FFC20E] px-4 py-2 text-xs font-semibold hover:bg-[#EBB10A] disabled:opacity-50">Add to comments</button>
                  </form>
                )}
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span className={`rounded-full px-3 py-1 capitalize ${item?.state === "verified"
                    ? "bg-[#DFEFE4] text-[#244B34]" : "bg-[#FBE3DB] text-[#792D1B]"}`}>{item?.state ?? "Not recorded"}</span>
                  {(!v.interview || key === "marks_totals") && item?.quickReasons.map(text => <span key={text} className="rounded-full border border-black/10 bg-white px-2 py-1">{text}</span>)}
                </div>
                {v.interview && key !== "marks_totals" ? (
                  <div className="space-y-2">
                    {interviewLines(v.interview, key).map((line, i) => (
                      <div key={i} className="rounded-xl border border-black/10 bg-white p-3">{renderComment(line, i)}</div>
                    ))}
                    {v.interview.flags.filter(f => f.step === key).map((f, i) => (
                      <p key={i}><mark className="bg-[#F8D5BD]">{flagText(f)}</mark></p>
                    ))}
                  </div>
                ) : <SectionDetails detail={detail} section={key}/>}
                {!v.interview && item?.note && <p className="border-l-2 border-[#CC9B28] pl-3 text-sm leading-relaxed">{item.note}</p>}
                {detail.pvHandoffItems.filter(f => f.key === key || (key === "housing" && f.key === "eb_card")).map(f => (
                  <p key={f.id} className="mt-3 rounded-xl bg-[#F9EDC7] p-3 text-xs text-[#61440D]">
                    {f.pvResolved ? "Resolved" : "Physical verification"} · {f.label}
                    {f.note && f.note !== item?.note && ` — ${f.note}`}
                  </p>
                ))}
              </aside>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
