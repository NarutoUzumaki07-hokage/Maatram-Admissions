"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronRight,
  Flag,
  MapPin,
  Phone,
  X,
} from "lucide-react";
import ApplicantResumeModal from "@/components/ApplicantResumeModal";
import { classifyGender } from "@/components/ApplicantCard";
import { BloomProgressStrip, PASTEL_PALETTE, SurfacePanel } from "@/components/ui";
import { StudentAvatar } from "@/app/tv-admin/StudentAvatar";
import { buildDashboardModalData } from "@/app/dashboard/toResumeModalData";
import type { Application } from "@/app/dashboard/data";
import type { PvMeta } from "@/lib/pv/mockData";

type PopupLevel = "tv" | "ocr" | "form";

const SECTION_STYLE = {
  family: { flower: "tulip", tone: "sky" },
  marks_totals: { flower: "spire", tone: "sage" },
  schooling: { flower: "marigold", tone: "apricot" },
  course: { flower: "lilac", tone: "lavender" },
  income: { flower: "sunflower", tone: "honey" },
  housing: { flower: "peach_tulip", tone: "rose" },
} as const;

export default function PvResultDialog({
  app,
  meta,
  accessCode,
  adminEmail,
  backLabel,
  onBack,
  onClose,
}: {
  app: Application;
  meta: PvMeta;
  accessCode?: string;
  adminEmail?: string;
  backLabel?: string;
  onBack?: () => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [level, setLevel] = useState<PopupLevel>("tv");
  const [activeKey, setActiveKey] = useState(meta.checklist[0]?.key ?? "family");

  const modalData = useMemo(() => buildDashboardModalData(app, undefined, null), [app]);
  const gender = classifyGender(app.gender);
  const avatarTone = PASTEL_PALETTE[gender === "girl" ? "rose" : gender === "boy" ? "sky" : "linen"];
  const activeItem = meta.checklist.find((i) => i.key === activeKey) ?? meta.checklist[0];
  const verifiedCount = meta.checklist.filter((i) => i.state === "verified").length;

  useEffect(() => {
    const node = dialogRef.current!;
    if (!node.open) node.showModal();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      node.close();
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  function stepBackOrClose() {
    if (level === "form") setLevel("ocr");
    else if (level === "ocr") setLevel("tv");
    else onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label="Physical verification applicant details"
      onCancel={(e) => {
        e.preventDefault();
        stepBackOrClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-auto max-h-[92dvh] w-[96vw] max-w-[1220px] overflow-y-auto overscroll-contain rounded-[24px] border border-black/10 bg-[#FDFCF9] text-sm text-[#24211D] backdrop:bg-[#24211D]/30 backdrop:backdrop-blur-sm [&_button:enabled]:cursor-pointer [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-offset-2 [&_button:focus-visible]:outline-[#2C4768]"
    >
      {/* macOS 3-dot header with 3-level clickable breadcrumb */}
      <header className="sticky top-0 z-20 flex flex-wrap items-center gap-2.5 border-b border-[#E4DED4] bg-[#FAF8F3] px-4 py-2.5 sm:px-6">
        <span aria-hidden="true" className="flex shrink-0 gap-1.5">
          <i className="size-3 rounded-full bg-[#E48572]" />
          <i className="size-3 rounded-full bg-[#EDBC51]" />
          <i className="size-3 rounded-full bg-[#7FB293]" />
        </span>

        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="rounded-full border border-[rgba(38,33,27,0.12)] bg-white px-3 py-1 text-xs font-semibold text-[#24211D] hover:bg-[#F7F4EE]"
          >
            ← {backLabel || "Back"}
          </button>
        )}

        <nav aria-label="Popup breadcrumb" className="mr-auto flex min-w-0 flex-wrap items-center gap-1 text-xs">
          <button
            type="button"
            onClick={() => setLevel("tv")}
            className={`truncate rounded-md px-1.5 py-0.5 motion-safe:transition-colors ${
              level === "tv"
                ? "font-semibold text-[#24211D]"
                : "text-[#5C564E] hover:bg-white/80 hover:text-[#24211D] hover:underline"
            }`}
          >
            Tele-verification checklist
          </button>

          {(level === "ocr" || level === "form") && (
            <>
              <ChevronRight size={13} className="shrink-0 text-[#6B655D]" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setLevel("ocr")}
                className={`truncate rounded-md px-1.5 py-0.5 motion-safe:transition-colors ${
                  level === "ocr"
                    ? "font-semibold text-[#24211D]"
                    : "text-[#5C564E] hover:bg-white/80 hover:text-[#24211D] hover:underline"
                }`}
              >
                OCR validation
              </button>
            </>
          )}

          {level === "form" && (
            <>
              <ChevronRight size={13} className="shrink-0 text-[#6B655D]" aria-hidden="true" />
              <span className="truncate px-1.5 py-0.5 font-semibold text-[#24211D]">
                Application form
              </span>
            </>
          )}
        </nav>

        {level === "tv" && (
          <button
            type="button"
            onClick={() => setLevel("ocr")}
            className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(38,33,27,0.12)] bg-white px-3 py-1.5 text-xs font-semibold text-[#24211D] hover:bg-[#FDF7E3]"
          >
            OCR validation <ArrowRight size={13} aria-hidden="true" />
          </button>
        )}

        {level === "ocr" && (
          <button
            type="button"
            onClick={() => setLevel("form")}
            className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(38,33,27,0.12)] bg-white px-3 py-1.5 text-xs font-semibold text-[#24211D] hover:bg-[#FDF7E3]"
          >
            Application form <ArrowRight size={13} aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          aria-label="Close popup"
          onClick={onClose}
          className="grid size-8 shrink-0 place-items-center rounded-full border border-black/10 bg-white hover:bg-[#F7F4EE]"
        >
          <X size={15} />
        </button>
      </header>

      {level === "tv" ? (
        <div className="space-y-4 p-4 sm:p-6">
          {/* Student identity + TV verifier strip */}
          <div className="grid gap-4 rounded-[24px] border border-black/10 bg-[#FAF8F3] p-4 sm:px-6 md:grid-cols-[1.2fr_1fr] md:items-center">
            <div className="flex items-center gap-4">
              <div
                className="grid size-16 shrink-0 place-items-center rounded-[20px] border"
                style={{ backgroundColor: avatarTone.bg, borderColor: avatarTone.softRing }}
              >
                <StudentAvatar gender={gender} className="h-14 w-12" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate font-serif text-2xl font-semibold leading-tight text-[#24211D]">
                  {app.full_name || "Unnamed applicant"}
                </h2>
                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#5C564E]">
                  <span className="inline-flex items-center gap-1.5 font-mono font-semibold tabular-nums">
                    <Phone size={12} aria-hidden="true" />
                    {app.mobile || "Phone unavailable"}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin size={12} aria-hidden="true" />
                    {app.district}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3 border-t border-black/10 pt-3 md:border-l md:border-t-0 md:pl-6 md:pt-0">
              <span className="grid size-10 shrink-0 place-items-center rounded-full border border-[#BCB5DA] bg-[#F3F0FA] font-serif text-base font-semibold text-[#3A2F63]">
                {meta.tvVolunteer.split(" ").map((p) => p[0]).join("").slice(0, 2)}
              </span>
              <div>
                <p className="text-[11px] text-[#6B655D]">Tele-verified by</p>
                <strong className="font-serif text-lg font-semibold text-[#24211D]">
                  {meta.tvVolunteer}
                </strong>
                <div className="text-[11px] text-[#5C564E]">
                  PV Volunteer: {meta.volunteerName || "Unassigned"}
                </div>
              </div>
            </div>
          </div>

          {/* Priority #1: Tele-verification Comments ON TOP */}
          <section
            aria-label="Tele-verification comments"
            className="rounded-[24px] border border-black/10 bg-[#FAF8F3] p-5 sm:p-6"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif text-[24px] font-semibold leading-none tracking-tight text-[#24211D]">
                Tele-verification comments
              </h3>
              <span className="rounded-full border border-[#B2CCB9] bg-[#EEF7F1] px-2.5 py-1 text-[11px] font-semibold text-[#1F4430]">
                Priority context for PV
              </span>
            </div>

            <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_17rem]">
              <div className="rounded-2xl border border-[#C2D4E8] bg-[#F1F6FC] p-4 text-sm leading-relaxed text-[#24211D]">
                {meta.tvNotes}
              </div>

              <div
                className={`rounded-[18px] border p-4 ${
                  meta.tvFlags.length > 0
                    ? "border-[#E5CD84] bg-[#FDF7E3] text-[#4F3700]"
                    : "border-[#B2CCB9] bg-[#EEF7F1] text-[#1F4430]"
                }`}
              >
                <h4 className="flex items-center gap-2 font-serif text-lg font-semibold">
                  {meta.tvFlags.length > 0 ? <Flag size={15} /> : <Check size={15} />}
                  Physical verification flags
                </h4>
                {meta.tvFlags.length > 0 ? (
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {meta.tvFlags.map((flag) => (
                      <li key={flag.label} className="rounded-xl bg-white/80 px-2.5 py-1.5">
                        <strong className="block">{flag.label}</strong>
                        <span className="text-[#5C564E]">{flag.note}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-xs">No outstanding field flags.</p>
                )}
              </div>
            </div>
          </section>

          {/* Priority #2: Already-verified checklist BELOW (read-only) */}
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <SurfacePanel
              title="Verified checklist"
              subtitle={`${verifiedCount} of ${meta.checklist.length} verified on call · read-only`}
              headerRight={
                <BloomProgressStrip
                  items={meta.checklist.map((item) => ({
                    id: item.key,
                    color: PASTEL_PALETTE[SECTION_STYLE[item.key].tone].dot,
                    filled: item.state === "verified",
                  }))}
                />
              }
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {meta.checklist.map((item) => {
                  const palette = PASTEL_PALETTE[SECTION_STYLE[item.key].tone];
                  const verified = item.state === "verified";
                  const selected = item.key === activeKey;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setActiveKey(item.key)}
                      style={{
                        background: verified
                          ? `linear-gradient(155deg, ${palette.bg}, ${palette.fill})`
                          : palette.bg,
                        color: palette.ink,
                        borderColor: palette.softRing,
                      }}
                      className={`flex min-h-[128px] flex-col justify-between gap-2 rounded-[18px] border p-3.5 text-left motion-safe:transition-shadow hover:ring-2 hover:ring-black/15 ${
                        selected ? "ring-2 ring-[#24211D]/50 ring-offset-2" : ""
                      }`}
                    >
                      <span
                        className={`inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                          verified ? "bg-white/80" : "bg-[#FDF1EB] text-[#6E2E1C]"
                        }`}
                      >
                        {verified ? <Check size={12} /> : <AlertCircle size={12} />}
                        {item.state}
                      </span>
                      <span>
                        <strong className="block font-serif text-[16px] font-semibold leading-snug text-[#24211D]">
                          {item.title}
                        </strong>
                        <span className="mt-0.5 block truncate text-xs font-medium">
                          {item.summary}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </SurfacePanel>

            {activeItem && (
              <aside className="rounded-[24px] border border-black/10 bg-[#FAF8F3] p-5 space-y-2.5">
                <h3 className="font-serif text-xl font-semibold text-[#24211D]">
                  {activeItem.title}
                </h3>
                <span
                  className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                    activeItem.state === "verified"
                      ? "bg-[#DFEFE4] text-[#244B34]"
                      : "bg-[#FBE3DB] text-[#792D1B]"
                  }`}
                >
                  {activeItem.state}
                </span>
                <p className="rounded-xl border border-black/10 bg-white p-3 text-sm font-medium text-[#24211D]">
                  {activeItem.summary}
                </p>
                {activeItem.note && (
                  <p className="border-l-2 border-[#CC9B28] pl-3 text-xs leading-relaxed text-[#5C564E]">
                    {activeItem.note}
                  </p>
                )}
              </aside>
            )}
          </div>
        </div>
      ) : (
        <ApplicantResumeModal
          embedded
          controlledTab={level === "form" ? "all_details" : "ocr_results"}
          onTabChange={(next) => setLevel(next === "all_details" ? "form" : "ocr")}
          applicantId={app.id}
          mapped={modalData.mapped}
          scoreReport={modalData.scoreReport}
          prepItems={modalData.prepItems}
          parsedDocs={modalData.parsedDocs}
          docIdByCategory={modalData.docIdByCategory}
          accessCode={accessCode}
          adminEmail={adminEmail}
          canPrev={false}
          canNext={false}
          onPrev={() => {}}
          onNext={() => {}}
          onClose={() => setLevel("tv")}
          footerSlot={
            <span className="text-xs text-[#6B655D]">
              Read-only {level === "form" ? "application form" : "OCR validation"}
            </span>
          }
        />
      )}
    </dialog>
  );
}
