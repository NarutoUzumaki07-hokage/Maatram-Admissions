"use client";

import { useEffect, useRef, useState } from "react";
import {
  Award, Banknote, BookOpen, BriefcaseBusiness, Building2, Check, ChevronRight,
  CircleCheck, Compass, CreditCard, ExternalLink, FileText, Flag, GraduationCap,
  House, IndianRupee, Landmark, MessageSquareText, Phone, Plus, ScanLine,
  ShieldCheck, Sparkles, User, Users, UsersRound, Wallet, X,
} from "lucide-react";
import ApplicantResumeModal from "@/components/ApplicantResumeModal";
import { classifyGender } from "@/components/ApplicantCard";
import { BloomProgressStrip, PASTEL_PALETTE, SurfacePanel } from "@/components/ui";
import { StudentAvatar } from "@/app/tv-admin/StudentAvatar";
import type { InterviewDetail } from "@/lib/server/scheduleStore";
import {
  fieldsFor, flagText, incomplete, incomeSourceOptions, interviewLines, labels, needsTick, options,
  steps, submissionError, titles, type Field, type Interview, type Step, type Submission,
} from "@/lib/tv/interview";

const sections = {
  family: ["sky", UsersRound], schooling: ["apricot", BookOpen], course: ["lavender", GraduationCap],
  income: ["sage", Wallet], housing: ["rose", House],
} as const;
const fieldIcons: Record<Field, typeof User> = {
  parents: UsersRound, father: User, mother: User, tenth: Award, twelfth: FileText,
  government: Building2, eligible: ShieldCheck, why: Sparkles, ineligible: ShieldCheck,
  schoolType: Building2, grades: BookOpen, school: Landmark, fees: Banknote,
  course: GraduationCap, motivation: Compass, annual: IndianRupee, source: Wallet,
  earners: Users, monthly: IndianRupee, fatherMonthly: IndianRupee, motherMonthly: IndianRupee,
  home: House, property: Landmark,
  propertyDetails: Landmark, loan: CreditCard, loanDetails: CreditCard,
};
const action = "cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-full border border-black/10 px-4 py-2.5 text-xs font-semibold motion-safe:transition-colors disabled:opacity-50";
const quiet = action + " bg-white hover:bg-[#F7F4EE]";
const primary = action + " bg-[#FFC20E] hover:bg-[#EAB000]";
const alert = action + " border-[#E4B6A4] bg-[#FDF1EB] text-[#792D1B] hover:bg-[#F3CFC1]";
const input = "mt-1.5 block w-full min-w-0 rounded-xl border border-black/15 bg-white p-3 text-sm font-normal focus:border-[#4A82B5] focus:outline-2 focus:outline-[#4A82B5]/30 disabled:bg-white/60 disabled:text-[#24211D]";
const decisions = { approve: "Approve", reject: "Reject", hold: "Hold", flag: "Flag for review" };
const statuses = { approve: "Approved", reject: "Rejected", hold: "On hold", flag: "In review" };
type Outcome = Submission["outcome"];

type Close = (saved?: boolean) => void;

export default function InterviewDialog({ id, onClose }: { id: string; onClose: Close }) {
  const [data, setData] = useState<InterviewDetail>();
  const [error, setError] = useState("");
  const url = "/api/volunteer?applicationId=" + encodeURIComponent(id);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetch(url, { cache: "no-store", signal: controller.signal });
        const result = await res.json();
        if (!res.ok) throw new Error(result.error || "Could not open this student.");
        setData(result.detail);
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not load verification.");
      }
    }
    void load();
    return () => controller.abort();
  }, [url]);
  if (!data) return (
    <dialog open aria-label="Opening verification" className="fixed inset-0 z-50 m-auto rounded-[24px] border border-black/10 bg-[#FAF8F3] p-6">
      <p role="status">{error || "Opening student…"}</p>
      <button onClick={() => onClose()} className={quiet + " mt-4"}>Close</button>
    </dialog>
  );
  return <Interview data={data} url={url} onClose={onClose}/>;
}

function Interview({ data, url, onClose }: { data: InterviewDetail; url: string; onClose: Close }) {
  const { resume, locked } = data;
  const { personal, parents, academic_10th: tenth, academic_12th: twelfth } = resume.mapped;
  const incomeText = resume.parsedDocs.find(doc => doc.layout_type === "income_certificate")
    ?.fields.find(field => /^(annual family income|annual income|income)$/i.test(field.field))
    ?.ocr_value?.replace(/[₹,\s]/g, "");
  const fromCertificate = !!incomeText && /^\d{1,9}$/.test(incomeText);
  const original = {
    father: parents.father_name ?? "", mother: parents.mother_name ?? "",
    tenth: String(tenth.total_marks ?? ""), twelfth: String(twelfth.total_marks ?? ""),
    annual: fromCertificate ? incomeText : String(parents.annual_family_income ?? ""),
  };
  const [draft, setDraft] = useState<Interview>(() => {
    const saved = data.interview;
    if (saved) {
      if (locked || saved.answers.annual != null) return saved;
      return { ...saved, answers: { ...saved.answers, annual: original.annual }, done: saved.done.filter(s => s !== "income") };
    }
    return {
      answers: { ...original, parents: data.parentStatus, school: twelfth.school_name ?? "", course: resume.mapped.interested_stream ?? "" },
      confirmed: [], fees: [{ grades: "", support: "" }], done: [], notes: {}, flags: [],
    };
  });
  const [key, setKey] = useState<Step>(() => steps.find(s => !draft.done.includes(s)) ?? "family");
  const [popup, setPopup] = useState<Outcome | "section">();
  const [reason, setReason] = useState("");
  const [scope, setScope] = useState<Field | "">("");
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const a = draft.answers;
  const fields = fieldsFor(key, a);
  const modal = useRef<HTMLDialogElement>(null);
  const palette = PASTEL_PALETTE[sections[key][0]];
  const SectionIcon = sections[key][1];
  const answered = draft.done.includes(key);
  const summaries = {
    family: a.parents, schooling: a.schoolType || (a.government === "Yes" ? "Government school" : tenth.board),
    course: a.course, income: a.source || (parents.annual_family_income != null ? `₹${parents.annual_family_income.toLocaleString("en-IN")} per year` : ""),
    housing: a.home,
  };

  useEffect(() => {
    const node = modal.current!;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    node.showModal();
    return () => {
      node.close();
      document.body.style.overflow = previous;
    };
  }, []);

  function close() {
    if (!busy && !showForm && (!dirty || window.confirm("Discard unsaved answers? Use Hold to save progress."))) onClose();
  }

  useEffect(() => {
    if (!popup) return;
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, [popup]);

  useEffect(() => {
    if (!dirty) return;
    function warn(e: BeforeUnloadEvent) { e.preventDefault(); }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function update(patch: Partial<Interview>) {
    setDraft({ ...draft, done: draft.done.filter(s => s !== key), ...patch });
    setDirty(true);
    setError("");
  }

  function answer(field: Field, value: string) {
    const answers = { ...a, [field]: value };
    const after = fieldsFor(key, answers);
    const hidden = fields.filter(f => !after.includes(f));
    if (draft.flags.some(f => f.field && hidden.includes(f.field)) &&
        !window.confirm("Remove flags for questions that no longer apply?")) return;
    for (const f of hidden) delete answers[f];
    update({
      answers,
      confirmed: draft.confirmed.filter(f => f !== field && !hidden.includes(f)),
      flags: draft.flags.filter(f => !f.field || !hidden.includes(f.field)),
      fees: hidden.includes("fees") ? [{ grades: "", support: "" }] : draft.fees,
    });
  }

  function select(next: Step) {
    setError("");
    setKey(next);
    panel.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: "start" });
  }

  function complete() {
    const missing = incomplete(key, draft, data.limits);
    if (missing) { setError(`Check “${labels[missing]}” before completing this section.`); return; }
    if (!answered) update({ done: [...draft.done, key] });
    const next = steps.find(s => s !== key && !draft.done.includes(s));
    if (next) select(next);
    else document.getElementById("call-comments")?.scrollIntoView();
  }

  function open(which: NonNullable<typeof popup>, field: Field | "" = "") {
    setError("");
    setReason("");
    setScope(field);
    setPopup(which);
  }

  async function submit() {
    if (!popup || busy) return;
    if (popup === "section") {
      if (!reason.trim()) { setError("Add a reason for this flag."); return; }
      update({ flags: [...draft.flags, { step: key, field: scope || undefined, reason: reason.trim() }], done: draft.done });
      setPopup(undefined);
      requestAnimationFrame(() => document.getElementById("call-comments")?.scrollIntoView());
      return;
    }
    const body = { version: data.version, outcome: popup, reason, interview: draft };
    const invalid = submissionError(body, data.limits);
    if (invalid) { setError(invalid); return; }
    setBusy(true);
    try {
      const response = await fetch(url, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok || !result.saved) throw new Error(result.error || "Unable to save verification.");
      setDirty(false);
      onClose(true);
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : "Save failed. Please retry.");
    }
  }

  function flagButton(f: Field) {
    const flagged = draft.flags.some(flag => flag.field === f);
    if (locked && !flagged) return null;
    return <button type="button" aria-label={`Flag ${labels[f]}`} title={`Flag ${labels[f]}`}
      onClick={() => open("section", f)}
      className={`grid size-9 shrink-0 place-items-center rounded-full border motion-safe:transition-colors hover:bg-[#FBE3DB] ${flagged ? "border-[#B45C43] bg-[#FBE3DB] text-[#792D1B]" : "border-black/10 bg-white/80 text-[#794434]"}`}>
      <Flag size={15} fill={flagged ? "currentColor" : "none"}/>
    </button>;
  }

  function question(f: Field) {
    const FieldIcon = fieldIcons[f];
    const heading = <div className="flex items-center justify-between gap-2">
      <span id={`label-${f}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#24211D]">
        <span className="grid size-6 shrink-0 place-items-center rounded-lg border border-black/5 bg-white/85" style={{ color: palette.ink }}>
          <FieldIcon size={13} aria-hidden />
        </span>
        {labels[f]}
      </span>
      {flagButton(f)}
    </div>;
    if (f === "fees") return (
      <fieldset key={f} className="min-w-0 space-y-3" aria-labelledby="label-fees">
        {heading}
        <p className="text-xs text-[#5C564E]">How were fees paid? Add a period each time the support changed.</p>
        {draft.fees.map((row, i) => (
          <div key={i} className="rounded-[16px] border border-black/10 bg-[#FDF7E3] p-3">
            <div className="flex items-center justify-between">
              <strong className="text-xs">Support period {i + 1}</strong>
              {!locked && draft.fees.length > 1 && <button className={quiet} onClick={() => update({ fees: draft.fees.filter((_, j) => j !== i) })}>Remove</button>}
            </div>
            <input className={input} aria-label={`Classes for period ${i+1}`} placeholder="Classes, e.g. 8–10" maxLength={60} value={row.grades}
              onChange={e => update({ fees: draft.fees.map((r,j) => j === i ? { ...r, grades: e.target.value } : r) })}/>
            <textarea className={input} aria-label={`Fee support for period ${i+1}`} placeholder="Scholarship, sponsor’s name or loan details" maxLength={600} value={row.support}
              onChange={e => update({ fees: draft.fees.map((r,j) => j === i ? { ...r, support: e.target.value } : r) })}/>
          </div>
        ))}
        {!locked && draft.fees.length < 7 && <button className={quiet} onClick={() => update({ fees: [...draft.fees, { grades: "", support: "" }] })}><Plus size={14}/> Add another period</button>}
      </fieldset>
    );
    if (f === "parents" || f === "source") {
      const choices = f === "source" ? incomeSourceOptions(a.parents) : (options.parents ?? []);
      return (
        <div key={f} className="min-w-0">
          {heading}
          <select
            aria-labelledby={`label-${f}`}
            className={input}
            value={a[f] ?? ""}
            onChange={e => answer(f, e.target.value)}
          >
            <option value="">Select {labels[f].toLowerCase()}…</option>
            {choices.map(value => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
        </div>
      );
    }
    if (options[f]) return (
      <fieldset key={f} aria-labelledby={`label-${f}`} className="min-w-0 space-y-1.5">
        {heading}
        <div className="flex flex-wrap gap-1.5">
          {options[f].map(value => (
            <button key={value} aria-pressed={a[f] === value} onClick={() => answer(f, value)}
              style={a[f] === value ? { background: palette.ink, color: "white" } : { color: palette.ink }}
              className={quiet + " disabled:opacity-100"}>{a[f] === value && <Check size={13}/>}{value}</button>
          ))}
        </div>
      </fieldset>
    );
    if (needsTick(f)) {
      const given = original[f];
      const grade = f === "tenth" ? "10th" : f === "twelfth" ? "12th" : null;
      const parsed = grade && resume.parsedDocs.find(d => d.layout_type === grade + "_marksheet");
      const ocr = parsed ? parsed.fields.find(field => field.field === grade + " Total Marks")?.ocr_value ?? parsed.ocr_printed_total : null;
      const job = f === "father" ? parents.father_occupation : f === "mother" ? parents.mother_occupation : null;
      const checked = draft.confirmed.includes(f);
      const value = a[f] ?? given;
      const correcting = !given || value !== given;
      const max = f === "annual" ? 999999999 : f === "tenth" || f === "twelfth" ? data.limits[f] : undefined;
      const invalid = max != null && !!value && (!/^\d+$/.test(value) || Number(value) > max);
      const state = checked
        ? "border-[#5F9B72] bg-[#EEF7F1] shadow-[0_0_0_3px_rgba(95,155,114,0.22)]"
        : correcting && given
          ? "border-[#CF7D63] bg-[#FDF1EB] shadow-[0_0_0_3px_rgba(207,125,99,0.20)]"
          : "border-[rgba(38,33,27,0.1)] bg-white";
      const format = (v: string) => f === "annual" && v ? "₹" + Number(v).toLocaleString("en-IN") : v;
      return (
        <div key={f} className={`rounded-[18px] border p-4 motion-safe:transition-[background-color,border-color,box-shadow] motion-safe:duration-200 ${state}`}>
          <div className="flex items-start justify-between gap-2.5">
            {/* One-click green tick checkbox right beside the field value */}
            {!locked && (
              <button
                type="button"
                role="checkbox"
                aria-checked={checked}
                aria-label={checked ? `Uncheck ${labels[f]}` : `Confirm ${labels[f]}`}
                disabled={invalid || !value.trim()}
                onClick={() => checked
                  ? answer(f, value)
                  : update({ answers: { ...a, [f]: value.trim() }, confirmed: [...draft.confirmed, f] })}
                className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border-2 motion-safe:transition-colors ${
                  checked
                    ? "border-[#244B34] bg-[#244B34] text-white"
                    : correcting && given
                      ? "border-[#CF7D63] bg-white text-[#792D1B] hover:bg-[#FDF1EB]"
                      : "border-[#9CC0A7] bg-white text-[#244B34] hover:bg-[#EEF7F1]"
                } disabled:opacity-45`}
              >
                <Check size={14} strokeWidth={2.8} aria-hidden />
              </button>
            )}

            <div className="grid min-w-0 flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className={`rounded-[12px] border border-black/5 bg-white/75 px-3 py-2 ${!grade && !job && f !== "annual" ? "sm:col-span-2" : ""}`}>
                <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5C564E]">
                  <FieldIcon size={12} aria-hidden />
                  {labels[f]}{grade ? " · Form" : ""}
                </p>
                <p className="mt-1 font-serif text-[17px] font-semibold leading-tight text-[#24211D]">
                  {format(given) || "Not recorded"}
                </p>
              </div>
              {job && (
                <div className="rounded-[12px] border border-black/5 bg-white/75 px-3 py-2">
                  <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5C564E]">
                    <BriefcaseBusiness size={12} aria-hidden />
                    Occupation
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#24211D]">{job}</p>
                </div>
              )}
              {grade && (
                <div className={`rounded-[12px] border px-3 py-2 ${ocr != null && String(ocr) !== given ? "border-[#E4B6A4] bg-[#FDF1EB]" : "border-black/5 bg-white/75"}`}>
                  <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5C564E]">
                    <ScanLine size={12} aria-hidden />
                    OCR Total
                  </p>
                  <strong className="mt-1 block font-mono text-[15px] font-semibold text-[#24211D] tabular-nums">
                    {ocr ?? "Unavailable"}
                  </strong>
                </div>
              )}
              {f === "annual" && given && (
                <div className="flex flex-col justify-center rounded-[12px] border border-black/5 bg-[#F7F4EE] px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#5C564E]">
                    <ScanLine size={13} aria-hidden />
                    {fromCertificate ? "Derived from OCR" : "From application"}
                  </span>
                  <span className="mt-0.5 text-[11px] text-[#6B655D]">Do you agree with this?</span>
                </div>
              )}
            </div>
            {flagButton(f)}
          </div>
          {correcting && !checked && !locked && <label className="mt-3 block text-xs font-semibold text-[#6E2E1C]">
            {given ? "Corrected" : "Enter"} {labels[f].toLowerCase()}
            <input id={f} className={input} aria-invalid={invalid} maxLength={f === "annual" ? 9 : grade ? 4 : 100}
              inputMode={max != null ? "numeric" : "text"} value={value} onChange={e => answer(f, e.target.value)}/>
          </label>}
          {invalid && <p role="alert" className="mt-2 text-xs text-[#792D1B]">Enter a whole number from 0 to {max}.</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-black/5 pt-2.5">
            {checked && <span className="mr-auto inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold text-[#1F4430]">
              <CircleCheck size={16} className="shrink-0"/>{correcting ? `Confirmed · ${format(value)}` : "Verified & matched"}
            </span>}
            {!locked && <>
              {checked ? <button className={quiet} onClick={() => answer(f, value)}>Change</button> : <>
                {given && !correcting && <span className="mr-auto text-xs font-medium text-[#5C564E]">{f === "annual" ? "Agree with this amount?" : "Is this correct?"}</span>}
                <button aria-label={`Confirm ${labels[f]}`} disabled={invalid || !value.trim()}
                  onClick={() => update({ answers: { ...a, [f]: value.trim() }, confirmed: [...draft.confirmed, f] })}
                  className={action + " border-[#B9D4C0] bg-[#EEF7F1] text-[#1F4430] hover:bg-[#CEE4D4]"}>
                  <Check size={15}/>{correcting ? "Confirm" : "Yes"}
                </button>
                {given && (correcting
                  ? <button className={quiet} onClick={() => answer(f, given)}>Use original</button>
                  : <button className={alert} aria-label={`Correct ${labels[f]}`} onClick={() => {
                    answer(f, "");
                    requestAnimationFrame(() => document.getElementById(f)?.focus());
                  }}><X size={14}/>No</button>)}
              </>}
            </>}
            {locked && !checked && <span className="text-xs text-[#5C564E]">Not confirmed</span>}
          </div>
        </div>
      );
    }
    const long = ["why", "ineligible", "motivation", "propertyDetails", "loanDetails"].includes(f);
    return (
      <div key={f} className="min-w-0">
        {heading}
        {long ? <textarea aria-labelledby={`label-${f}`} className={input} rows={3} maxLength={600} value={a[f] ?? ""} onChange={e => answer(f, e.target.value)}/>
          : <input aria-labelledby={`label-${f}`} className={input} maxLength={150} inputMode={f === "monthly" || f === "fatherMonthly" || f === "motherMonthly" ? "numeric" : "text"}
              value={a[f] ?? ""} onChange={e => answer(f, e.target.value)}/>}
      </div>
    );
  }

  return (
    <dialog ref={modal} aria-label="Tele-verification interview"
      onCancel={e => { e.preventDefault(); e.stopPropagation(); close(); }}
      onKeyDown={e => { if (showForm && e.key === "Escape") e.preventDefault(); }}
      className="m-auto h-[90dvh] max-h-[90dvh] w-[90vw] max-w-none overflow-y-auto overflow-x-hidden overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-[24px] border border-black/10 bg-[#FDFCF9] text-sm text-[#24211D] backdrop:bg-[#24211D]/30 backdrop:backdrop-blur-sm [&_button:enabled]:cursor-pointer [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-offset-2 [&_button:focus-visible]:outline-[#2C4768]">
      <article inert={showForm} className="[overflow-wrap:anywhere]">
        <header className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-[#E4DED4] bg-[#FAF8F3] px-3 py-2 sm:gap-4 sm:px-6">
          <span aria-hidden className="hidden gap-1.5 sm:flex"><i className="size-3 rounded-full bg-[#E48572]"/><i className="size-3 rounded-full bg-[#EDBC51]"/><i className="size-3 rounded-full bg-[#7FB293]"/></span>
          <StudentAvatar gender={classifyGender(personal.gender)} className="h-12 w-10 shrink-0"/>
          <div className="mr-auto min-w-0 flex-1">
            <h2 className="truncate font-serif text-xl font-semibold leading-tight sm:text-2xl">{personal.full_name}</h2>
            <p className="mt-0.5 truncate text-xs text-[#5C564E]">#{data.id} · {resume.mapped.address.district}{data.outcome && ` · ${statuses[data.outcome]}`}</p>
          </div>
          <div className="order-last flex w-full items-center justify-between gap-2 sm:order-none sm:w-auto">
            {personal.mobile && <a href={`tel:${personal.mobile}`} className={quiet + " font-mono"}><Phone size={15}/>{personal.mobile}</a>}
            <button className={quiet} onClick={() => setShowForm(true)}>Application <ExternalLink size={14}/></button>
          </div>
          <button aria-label="Close interview" disabled={busy} className="grid size-10 shrink-0 place-items-center rounded-full border border-black/10 bg-white hover:bg-[#F7F4EE]" onClick={close}><X size={18}/></button>
        </header>
        <div className="space-y-4 p-3 sm:p-5">
          {data.reason && <p className="rounded-xl bg-[#FDF7E3] p-3">{data.reason}</p>}
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(380px,1.08fr)]">
            <div className="lg:sticky lg:top-[72px]">
              <SurfacePanel title="Verification checklist" subtitle={`${draft.done.length} of 5 complete`}
              headerRight={<BloomProgressStrip items={steps.map(step => ({ id: step, color: PASTEL_PALETTE[sections[step][0]].dot, filled: draft.done.includes(step) }))}/>}>
              <div className="grid grid-cols-1 gap-3.5 min-[30rem]:grid-cols-2">
                {steps.map((step, i) => {
                  const [tone, Icon] = sections[step];
                  const palette = PASTEL_PALETTE[tone];
                  const done = draft.done.includes(step);
                  const flagged = draft.flags.some(f => f.step === step);
                  return (
                    <button key={step} aria-pressed={key === step} onClick={() => select(step)}
                      style={{ background: done ? `linear-gradient(155deg,${palette.bg},${palette.fill})` : palette.bg, color: palette.ink, borderColor: palette.softRing }}
                      className={`flex min-h-36 flex-col justify-between gap-3 rounded-[20px] border p-4 text-left hover:ring-2 hover:ring-black/15 aria-pressed:ring-2 aria-pressed:ring-[#24211D]/50 aria-pressed:ring-offset-2 motion-safe:transition-shadow ${step === "housing" ? "min-[30rem]:col-span-2" : ""}`}>
                      <span className="flex items-start justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5">
                          <span className={`grid size-8 shrink-0 place-items-center rounded-full font-mono text-xs font-semibold ${flagged ? "bg-[#F8D5BD] text-[#792D1B]" : done ? "bg-[#244B34] text-white" : "bg-white/85"}`}>
                            {flagged ? <Flag size={15}/> : done ? <Check size={16}/> : `0${i+1}`}
                          </span>
                          <span className="rounded-full bg-white/80 px-2 py-1 text-[11px] font-semibold">{flagged ? "Flagged" : done ? "Complete" : locked ? "Not checked" : "Pending"}</span>
                        </span>
                        <Icon className="size-8 shrink-0 opacity-80 sm:size-10" strokeWidth={1.45}/>
                      </span>
                      <span className="flex w-full items-end justify-between gap-2">
                        <span className="min-w-0">
                          <strong className="block font-serif text-[17px] font-semibold leading-snug text-[#24211D]">{titles[step]}</strong>
                          <span className="mt-1 line-clamp-2 text-xs font-medium">{summaries[step] || ["Parent details", "School history", "Course and motivation", "Family earnings", "Housing and assets"][i]}</span>
                        </span>
                        <ChevronRight size={16} className="shrink-0"/>
                      </span>
                    </button>
                  );
                })}
              </div>
            </SurfacePanel>
            </div>
            <div ref={panel} tabIndex={-1} className="min-w-0 scroll-mt-32 overflow-x-hidden rounded-[24px] border border-black/10 bg-[#FAF8F3] p-3 sm:scroll-mt-20 sm:p-5">
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <span className="grid size-11 place-items-center rounded-[15px]" style={{ background: palette.fill, color: palette.ink }}><SectionIcon size={22}/></span>
                <div className="mr-auto">
                  <h3 className="font-serif text-xl font-semibold sm:text-2xl">{titles[key]}</h3>
                  <p className="text-xs text-[#5C564E]">Step {steps.indexOf(key)+1} of 5{answered && " · Complete"}</p>
                </div>
                {!locked && <button className={alert} onClick={() => open("section")}><Flag size={14}/> Flag section</button>}
              </div>
              <fieldset disabled={locked || busy} className="grid min-w-0 gap-3">
                {fields.map(question)}
                {(!locked || draft.notes[key]) && <label className="block rounded-[16px] border border-black/5 p-3 text-xs font-semibold" style={{ background: palette.bg, color: palette.ink }}>
                  <MessageSquareText size={15} className="mr-1.5 inline"/>Section note
                  <textarea className={input} placeholder="Add context from the call" rows={2} maxLength={600} value={draft.notes[key] ?? ""}
                    onChange={e => update({ notes: { ...draft.notes, [key]: e.target.value }, done: draft.done })}/>
                </label>}
              </fieldset>
                {error && !popup && <p role="alert" className="mt-3 text-[#792D1B]">{error}</p>}
                {!locked && <button className={primary + " mt-4 w-full"} onClick={complete}>
                  <Check size={15}/> {answered ? "Continue" : "Complete section"} <ChevronRight size={14}/>
                </button>}
            </div>
          </div>
          <div id="call-comments" className="scroll-mt-32 sm:scroll-mt-20">
            <SurfacePanel title="Comments" subtitle="Call notes and follow-ups in checklist order">
              <ol className="grid gap-3 sm:grid-cols-2">
                {steps.map((step, i) => {
                  const lines = interviewLines(draft, step);
                  const flags = draft.flags.filter(f => f.step === step);
                  if (!lines.length && !flags.length) return null;
                  return <li key={step} className="space-y-2 rounded-[18px] border border-black/10 bg-white p-4">
                    <h4 className="font-serif text-lg font-semibold">{i+1}. {titles[step]}</h4>
                    {flags.map((flag, n) => <div key={n} className="flex items-start justify-between gap-2">
                      <span><Flag size={13} className="mr-1 inline text-[#792D1B]"/>
                        <mark className="bg-[linear-gradient(transparent_20%,#F8D5BD_20%,#F8D5BD_93%,transparent_93%)] px-1 text-[#6E2E1C]">{flagText(flag)}</mark>
                      </span>
                      {!locked && <button aria-label={`Remove flag ${flagText(flag)}`} onClick={() => update({ flags: draft.flags.filter(f => f !== flag), done: draft.done })}><X size={15}/></button>}
                    </div>)}
                    {lines.map((line, j) => <p key={j} className="whitespace-pre-line text-xs leading-relaxed text-[#5C564E]">{line}</p>)}
                  </li>;
                })}
              </ol>
              {!locked && <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-black/10 pt-4">
                <span className="mr-auto self-center text-xs text-[#5C564E]">{dirty ? "Unsaved · Hold to resume later" : "Complete all five steps to approve"}</span>
                <button className={quiet} onClick={() => open("hold")}>Hold</button>
                <button className={alert} onClick={() => open("flag")}><Flag size={14}/> Flag for review</button>
                <button className={quiet} onClick={() => open("reject")}>Reject</button>
                <button className={primary} disabled={draft.done.length !== steps.length} onClick={() => open("approve")}><Check size={15}/>Approve</button>
              </div>}
            </SurfacePanel>
          </div>
        </div>
      </article>
      <dialog ref={dialog} aria-labelledby="decision-title" onCancel={e => { e.preventDefault(); e.stopPropagation(); if (!busy) { setPopup(undefined); setError(""); } }}
        className="m-auto w-[92vw] max-w-md rounded-[24px] border border-black/10 bg-[#FAF8F3] p-6 text-[#24211D] backdrop:bg-black/25 backdrop:backdrop-blur-sm">
        {popup && <form className="space-y-4 text-sm" onSubmit={e => { e.preventDefault(); void submit(); }}>
          <h2 id="decision-title" className="font-serif text-2xl font-semibold">{popup === "section" ? `Flag · ${titles[key]}` : decisions[popup]}</h2>
          {popup === "section" ? <label className="block">What needs checking?
            <select className={input} value={scope} onChange={e => setScope(e.target.value as Field | "")}>
              <option value="">Whole section</option>
              {fields.map(f => <option key={f} value={f}>{labels[f]}</option>)}
            </select>
          </label> : <p>{popup === "hold" ? "Save your progress and resume this call later." : popup === "flag" ? "Send this application to the admin review queue." : `This will complete verification for ${personal.full_name}.`}</p>}
          <label className="block">{popup === "flag" || popup === "section" ? "Reason" : "Decision note (optional)"}
            <textarea required={popup === "flag" || popup === "section"} maxLength={600} rows={3} className={input} value={reason} onChange={e => setReason(e.target.value)}/>
          </label>
          {error && <p role="alert" className="text-[#792D1B]">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className={quiet} disabled={busy} onClick={() => { setPopup(undefined); setError(""); }}>Cancel</button>
            <button className={primary} disabled={busy}>{busy ? "Saving…" : popup === "section" ? "Add flag" : `Confirm ${decisions[popup].toLowerCase()}`}</button>
          </div>
        </form>}
      </dialog>
      {showForm && <ApplicantResumeModal applicantId={data.id} {...resume}
        canPrev={false} canNext={false} onPrev={() => {}} onNext={() => {}} onClose={() => setShowForm(false)}
        footerSlot={<span className="text-xs">Read-only application</span>}/>}
    </dialog>
  );
}
