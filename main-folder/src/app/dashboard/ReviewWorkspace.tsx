import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronDown, Undo2 } from "lucide-react";
import type { Application } from "./data";
import { fieldName, reasons, label, type Evidence, type Check as Field } from "./review";
import { draftStore, type Draft } from "./drafts";
import { getEvidence } from "./evidence";
import type { PreprocessorItem } from "@/lib/preprocessor/preprocessorService";
import DocumentPanel from "./DocumentPanel";


type Props = {
  row: Application;
  applications: Application[];
  accessCode: string;
  prepItems: PreprocessorItem[];
  back: () => void;
  next: (saved: boolean) => void;
  position: number;
  total: number;
  duplicate: boolean;
};

function Comparison({ row, applications, accessCode, prepItems, evidence, draft, edit }: Props & {
  evidence: Evidence; draft: Draft; edit: (draft: Draft) => void;
}) {
  const existing = applications.find(r => r.id === draft.candidate && r.id !== row.id);
  const [other, setOther] = useState<Evidence | null>();
  useEffect(() => {
    if (!existing) return;
    let active = true;
    getEvidence(existing.id, accessCode).then(value => { if (active) setOther(value); })
      .catch(() => { if (active) setOther(null); });
    return () => { active = false; };
  }, [existing, accessCode]);
  function extracted(name: string, kind?: string) {
    const values = evidence.pages.filter(p => !kind || p.kind === kind)
      .map(p => p.fields[name]).filter(value => value != null);
    return new Set(values).size === 1 ? values[0] : undefined;
  }
  const pairs = [
    ["Student name", existing?.full_name, row.full_name, extracted("name")],
    ["Application ID", existing?.id, row.id],
    ["Date of birth", other?.dob, evidence.dob, extracted("dob", "aadhaar")],
    ["Institution", other?.school, evidence.school],
    ["Academic year", other?.year, evidence.year],
    ["Class 12 marks", existing?.reported_total, row.reported_total, extracted("total", "marks12")],
    ["District", existing?.district, row.district],
    ["Stream", existing?.preferred_stream, row.preferred_stream],
  ] as const;

  return <div className="ocr-compare">
    <label>Compare with an existing application
      <select value={draft.candidate || ""} onChange={e => edit({ values: draft.values, checked: draft.checked, candidate: e.target.value })}>
        <option value="">Select a student to compare</option>
        {applications.filter(r => r.id !== row.id).map(r => <option key={r.id} value={r.id}>{r.full_name} · #{r.id}</option>)}
      </select>
    </label>
    {!existing ? <p>No linked candidate was supplied. Select a record only if you know which one to check.</p> :
      other === undefined ? <p role="status">Loading comparison…</p> :
      !other ? <p role="alert">The other record is unavailable. Select another record or skip for now.</p> : <>
        <div className="ocr-pair"><b>Existing record</b><b>Incoming record</b></div>
        {pairs.map(([name, left, submitted, ocr]) => {
          const right = ocr ?? submitted;
          const differs = String(left ?? "").trim() !== String(right ?? "").trim();
          return <div key={name} className={differs ? "ocr-difference" : "ocr-muted"}>
            <small>{name} · {ocr == null ? "Application" : "Incoming OCR"}</small>
            <div className="ocr-pair">{[left,right].map((v,i) => (
              differs && name !== "Application ID" && draft.decision === "duplicate" ?
                <label key={i}><input type="radio" name={name} required value={i} checked={draft.conflicts?.[name] === String(i)}
                  onChange={() => edit({ ...draft, conflicts: { ...draft.conflicts, [name]: String(i) } })}/> {v ?? "Unavailable"}</label>
                : <span key={i}>{v ?? "Unavailable"}</span>
            ))}</div>
          </div>;
        })}
        <details><summary>Compare documents</summary><div className="ocr-pair">
          <DocumentPanel evidence={other} prep={prepItems.filter(p => p.applicant_id === existing.id)}/>
          <DocumentPanel evidence={evidence} prep={prepItems.filter(p => p.applicant_id === row.id)}/>
        </div></details>
        <div className="ocr-tools">
          <button type="button" aria-pressed={draft.decision === "separate"} onClick={() => edit({ values: draft.values, checked: draft.checked, candidate: existing.id, decision: "separate" })}>Keep separate</button>
          <button type="button" aria-pressed={draft.decision === "duplicate"} onClick={() => edit({ ...draft, decision: "duplicate" })}>Confirm duplicate</button>
        </div>
        {draft.decision === "duplicate" && <>
          <label>Record to retain
            <select required value={draft.retain || ""} onChange={e => edit({ ...draft, retain: e.target.value })}>
              <option value="">Choose a record</option>
              {[existing,row].map(r => <option key={r.id} value={r.id}>#{r.id} · {r.full_name}</option>)}
            </select>
          </label>
          <p>Choose the preferred values above. Neither record will be changed or deleted.</p>
        </>}
      </>}
  </div>;
}

function groupChecks(checks: Field[]) {
  return [...Map.groupBy(checks.filter(c => c.open), c => (c.document || "") + ":" + c.path)]
    .map(([key, fields]) => ({
      key, field: fields.find(c => c.value != null) ?? fields.find(c => c.box) ?? fields[0],
      reason: [...new Set(fields.map(c => reasons[c.result] ?? label(c.result)))].join(" "),
    }));
}

export default function ReviewWorkspace(props: Props) {
  const { row, accessCode, prepItems, position, total, duplicate, next, back } = props;
  const [evidence, setEvidence] = useState<Evidence | null>();
  const [retry, setRetry] = useState(0);
  const [draft, setDraft] = useState<Draft>({ values: {} });
  const [saved, setSaved] = useState(draft);
  const [active, setActive] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [leave, setLeave] = useState<"back" | "skip" | null>(null);
  const [documentOpen, setDocumentOpen] = useState(false);
  const fields = useRef<HTMLElement>(null);
  const [compare, setCompare] = useState(duplicate);
  const heading = useRef<HTMLHeadingElement>(null);
  const store = useRef<Awaited<ReturnType<typeof draftStore>> | null>(null);
  const dirty = saved !== draft;

  useEffect(() => {
    let alive = true;
    heading.current?.focus({ preventScroll: true });
    async function open() {
      const evidence = await getEvidence(row.id, accessCode);
      if (!alive || !evidence) return;
      const local = await draftStore(accessCode, row.id, evidence);
      let initial: Draft = { values: {} };
      try {
        initial = await local.read();
      } catch {
        if (alive) setError("The previous draft could not be opened. Check the latest evidence before saving a new draft.");
      }
      if (!alive) return;
      store.current = local;
      setDraft(initial);
      setSaved(initial);
      setEvidence(evidence);
      return true;
    }
    open().then(ok => { if (!ok && alive) setEvidence(null); }).catch(() => { if (alive) setEvidence(null); });
    return () => { alive = false; };
  }, [row.id, accessCode, retry]);

  useEffect(() => {
    if (!dirty) return;
    function warn(e: BeforeUnloadEvent) { e.preventDefault(); }
    function guard(e: MouseEvent) {
      if (!(e.target instanceof Element) || !e.target.closest("a,button[aria-label='Go back']")) return;
      if (!window.confirm("Leave this review and discard unsaved changes?")) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", guard, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", guard, true);
    };
  }, [dirty]);

  const groups = groupChecks(evidence?.checks ?? []);
  const focused = groups[active];
  function focusField(index: number) {
    setActive(index);
    requestAnimationFrame(() => {
      const group = fields.current?.querySelector<HTMLElement>('[data-active="true"]');
      if (!group || !fields.current) return;
      fields.current.scrollTop += group.getBoundingClientRect().top - fields.current.getBoundingClientRect().top;
      group.querySelector("button")?.focus({ preventScroll: true });
    });
  }
  function exit(action: "back" | "skip") {
    if (dirty && leave !== action) return setLeave(action);
    if (action === "back") back();
    else next(false);
  }
  async function save() {
    if (!store.current || saving) return;
    if (Object.values(draft.values).some(value => !value.trim())) {
      setError("An edited field is blank. Enter a value or undo your edits before saving.");
      return;
    }
    if (duplicate && (!draft.decision || !props.applications.some(a => a.id === draft.candidate && a.id !== row.id))) {
      setCompare(true);
      setError("Select an existing record and choose how to handle the duplicate.");
      return;
    }
    if (draft.decision === "duplicate" && (!draft.retain || !compare)) {
      setCompare(true);
      setError("Review the conflicting values and select a record to retain.");
      return;
    }
    setSaving(true);
    try {
      await store.current.save(draft);
      next(true);
    } catch {
      setError("Draft could not be saved. Your edits are still here. Check tab storage and try again.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="ocr-records" aria-label="Review mode" onKeyDown={event => {
    if (event.key === "Escape" && !saving) { if (leave) setLeave(null); else exit("back"); }
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.querySelector<HTMLButtonElement>("[data-save]")?.click();
    }
  }}>
    <div className="ocr-line">
      <button className="ocr-review" disabled={saving} onClick={() => exit("back")}><ArrowLeft size={15}/> Back to records</button>
      <h2 className="ocr-heading" ref={heading} tabIndex={-1}>{row.full_name || "Unnamed student"} · #{row.id}</h2>
      <div aria-live="polite">{position + 1} of {total}<progress aria-label="Review progress" value={position + 1} max={total}/></div>
    </div>
    {evidence === undefined ? <p role="status">Loading verification fields…</p> :
      evidence === null ? <div role="alert">Could not load this record’s evidence. <button className="underline" onClick={() => { setEvidence(undefined); setRetry(n => n+1); }}>Retry</button></div> :
      <>
        {duplicate && <div className="ocr-segments">
          <button aria-pressed={compare} onClick={() => setCompare(true)}>Duplicate comparison</button>
          <button aria-pressed={!compare} onClick={() => setCompare(false)}>Field verification</button>
        </div>}
        {compare ? <Comparison key={draft.candidate} {...props} evidence={evidence} draft={draft} edit={setDraft}/> :
          <div className="ocr-workspace" data-document={documentOpen}>
            <div className="ocr-segments ocr-switch">
              <button aria-pressed={!documentOpen} onClick={() => setDocumentOpen(false)}>Verification</button>
              <button aria-pressed={documentOpen} onClick={() => setDocumentOpen(true)}>Document</button>
            </div>
            <DocumentPanel key={focused?.key} evidence={evidence} check={focused?.field} prep={prepItems.filter(p => p.applicant_id === row.id)}/>
            <section ref={fields} className="ocr-fields" aria-label="Field verification">
              <h3>Check flagged fields ({groups.length})</h3>
              {!groups.length && <p>No field-level evidence is available. {row.issues.join(" · ")}</p>}
              {groups.map(({ field, key, reason }, index) => (
                <div className="ocr-field" data-active={active === index} key={key}>
                  <button aria-current={active === index ? "step" : undefined} onClick={() => focusField(index)}>
                    {fieldName(field.path)}
                    {draft.checked?.includes(key) ? <Check size={16} aria-label="Checked"/> : <ChevronDown size={16}/>}
                  </button>
                  {active === index && <>
                    <p>{reason}</p>
                    {field.form != null && <p>Submitted value · <b>{field.form}</b></p>}
                    <label>{field.value == null ? "Verified value or review note" : "Extracted value"}
                      <input autoComplete="off" value={draft.values[key] ?? field.value ?? ""} maxLength={300} placeholder="Enter a value from the original"
                        onChange={e => setDraft({ ...draft, values: { ...draft.values, [key]: e.target.value },
                          checked: draft.checked?.filter(id => id !== key) })}/>
                    </label>
                    <div className="ocr-tools">
                      {field.confidence != null && <small>{field.confidence.toFixed(1)}% confidence</small>}
                      <button disabled={!(draft.values[key] ?? field.value)?.trim()} onClick={() => {
                        setDraft({ ...draft, values: { ...draft.values, [key]: (draft.values[key] ?? field.value ?? "").trim() },
                          checked: [...new Set([...(draft.checked ?? []), key])] });
                        focusField(Math.min(index + 1, groups.length - 1));
                      }}><Check size={15}/>Confirm field</button>
                    </div>
                  </>}
                </div>
              ))}
              <details><summary>View all extracted fields</summary>
                {!evidence.pages.length && <p>No extracted data available.</p>}
                {evidence.pages.map(p => <div key={p.document + ":" + p.page}>
                  <h4>{fieldName(p.kind)} · p. {p.page}</h4>
                  {Object.entries(p.fields).map(([key,value]) => <p key={key}>{fieldName(key)} · {value}</p>)}
                </div>)}
              </details>
            </section>
          </div>}
      </>}
    <footer className="ocr-footer">
      {error && <p role="alert">{error}</p>}
      {leave ? <div className="ocr-line">
        <b>Discard unsaved changes?</b>
        <button onClick={() => setLeave(null)}>Keep editing</button>
        <button onClick={() => exit(leave)}>Discard changes</button>
      </div> : <>
        <p>Tab-only drafts · Records stay pending until database review is enabled.</p>
        <div className="ocr-line">
          <button disabled={saving} onClick={() => exit("skip")}>Skip for now</button>
          {dirty && <button disabled={saving} onClick={() => setDraft(saved)}><Undo2 size={15}/>Undo edits</button>}
          <button className="action" disabled={saving || !evidence || (!dirty && !draft.decision && !Object.keys(draft.values).length)} data-save title="Ctrl or Command + Enter"
            onClick={e => {
              const invalid = e.currentTarget.closest("section")?.querySelector<HTMLInputElement>(":is(select,input):invalid");
              if (invalid) { invalid.reportValidity(); return; }
              void save();
            }}>{saving ? "Saving…" : "Save draft & next"}<ArrowRight size={16}/></button>
        </div>
      </>}
    </footer>
  </section>;
}
