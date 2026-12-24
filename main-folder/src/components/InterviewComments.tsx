import { ArrowUpRight, CircleAlert, Check, Flag, MessageSquareText, ShieldCheck, X } from "lucide-react";
import {
  flagText, incompleteFields, labels, steps, titles, visitChecks, type Interview, type Step,
} from "@/lib/tv/interview";

type CallFlag = Interview["flags"][number];

export default function InterviewComments({ draft, limits, select, removeFlag, visitResolved }: {
  draft: Interview;
  limits: { tenth: number; twelfth: number };
  select: (step: Step, flag?: CallFlag) => void;
  removeFlag?: (flag: CallFlag) => void;
  visitResolved?: boolean;
}) {
  const checks = visitResolved ? [] : visitChecks(draft.answers);
  const verified: Step[] = [];
  const pending = steps.flatMap(step => {
    const fields = incompleteFields(step, draft, limits);
    if (!fields.length && draft.done.includes(step)) {
      if (!draft.flags.some(f => f.step === step)) verified.push(step);
      return [];
    }
    const missing = fields.filter(f => f === "fees" || !draft.answers[f]?.trim());
    const verify = fields.filter(f => !missing.includes(f));
    return [{
      step,
      text: [
        missing.length && "Missing · " + missing.map(f => labels[f]).join(", "),
        verify.length && "Verify · " + verify.map(f => labels[f]).join(", "),
      ].filter(Boolean).join("\n") || "Confirm section completion",
    }];
  });
  const notes = steps.filter(step => draft.notes[step]?.trim());
  const link = "flex min-w-0 cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-left hover:bg-white/80 focus-visible:outline-2 motion-safe:transition-colors";
  const groups: {
    title: string; Icon: typeof Flag; color: string;
    rows: { step: Step; text: string; flag?: CallFlag; heading?: string }[];
  }[] = [
    { title: "Flagged", Icon: Flag, color: "border-(--clay-border) bg-(--clay-bg) text-(--clay-ink)",
      rows: draft.flags.map(flag => ({ step: flag.step, heading: titles[flag.step], text: flag.field ? flagText(flag) : flag.reason, flag })) },
    { title: "Needs attention", Icon: CircleAlert, color: "border-(--honey-border) bg-(--honey-bg) text-(--honey-ink)",
      rows: pending.map(row => ({ ...row, heading: titles[row.step] })) },
    { title: "Check during visit", Icon: ShieldCheck, color: "border-(--lavender-border) bg-(--lavender-bg) text-(--lavender-ink)",
      rows: checks.map(text => ({ step: "housing", text })) },
    { title: "Call notes", Icon: MessageSquareText, color: "border-(--sky-border) bg-(--sky-bg) text-(--sky-ink)",
      rows: notes.map(step => ({ step, heading: titles[step], text: draft.notes[step]!.trim() })) },
  ];

  return (
    <div className="space-y-2.5 text-[13px] leading-5 [overflow-wrap:anywhere]">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] items-start gap-2.5">
        {groups.map(({ title, Icon, color, rows }) => rows.length > 0 && (
          <section key={title} className={`rounded-2xl border p-3 ${color}`}>
            <h4 className="mb-1 flex items-center gap-2 font-semibold">
              <Icon size={16} aria-hidden/>{title}
              <span className="ml-auto rounded-full bg-white/80 px-2 text-xs tabular-nums">{rows.length}</span>
            </h4>
            <ul className="list-disc divide-y divide-black/10 pl-4">
              {rows.map(({ step, heading, text, flag }, i) => (
                  <li key={i}>
                    <div className="flex items-start gap-1 py-0.5">
                      <button type="button" onClick={() => select(step, flag)} className={link + " flex-1 justify-between"}>
                        <span className="min-w-0">
                          {heading && <strong className="block text-xs font-semibold">{heading}</strong>}
                          <span className="block whitespace-pre-line text-[#24211D]">{text}</span>
                        </span>
                        <ArrowUpRight size={14} className="shrink-0" aria-hidden/>
                      </button>
                      {flag && removeFlag && (
                        <button type="button" aria-label={`Remove flag ${flagText(flag)}`} onClick={() => removeFlag(flag)}
                          className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-white focus-visible:outline-2 motion-safe:transition-colors">
                          <X size={14} aria-hidden/>
                        </button>
                      )}
                    </div>
                  </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {verified.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 rounded-xl border border-(--sage-border) bg-(--sage-bg) px-3 py-1 text-xs text-(--sage-ink)">
          <strong className="flex items-center gap-1 py-1"><Check size={14} aria-hidden/>Verified on call</strong>
          {verified.map(step => <button key={step} type="button" className={link} onClick={() => select(step)}>{titles[step]}</button>)}
        </div>
      )}
    </div>
  );
}
