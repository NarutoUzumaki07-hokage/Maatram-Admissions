"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  CalendarDays,
  Check,
  Clock3,
  Copy,
  GraduationCap,
  MapPin,
  Phone,
  Trophy,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { classifyGender } from "@/components/ApplicantCard";
import { SurfacePanel } from "@/components/ui";
import { StudentAvatar } from "@/app/tv-admin/StudentAvatar";
import type { Application } from "@/app/dashboard/data";
import { formatTimeShort, SLOT_TONES, type SlotColor } from "@/lib/tv/schedule";
import { getDistrictTheme } from "@/lib/pv/districtThemes";
import { rankVolunteers, type PvVolunteer } from "@/lib/pv/summary";
import type { PvMeta } from "@/lib/pv/mockData";
import PvAvailabilityCalendar, { type PvAvailabilitySlot } from "../PvAvailabilityCalendar";

// shortcut: pinned to seeded mock week; switch to new Date() in IST when connected to live DB
const TODAY_ISO = "2026-12-22";
const TOMORROW_ISO = "2026-12-23";

const FALLBACK_COLLEGES = [
  "Anna University, CEG",
  "PSG College of Technology",
  "Thiagarajar College of Engineering",
  "NIT Tiruchirappalli",
  "Government College of Technology",
  "Madras Christian College",
  "Loyola College, Chennai",
  "Kongu Engineering College",
];

function getVolunteerCollege(vol: PvVolunteer): string {
  const maybe = (vol as PvVolunteer & { college?: string }).college;
  if (maybe?.trim()) return maybe.trim();
  let h = 0;
  for (let i = 0; i < vol.id.length; i += 1) h = (h * 31 + vol.id.charCodeAt(i)) >>> 0;
  return FALLBACK_COLLEGES[h % FALLBACK_COLLEGES.length];
}

export default function VolunteerProfileDialog({
  vol,
  allVolunteers,
  applications,
  metaById,
  slots,
  onOpenStudent,
  onClose,
}: {
  vol: PvVolunteer;
  allVolunteers: PvVolunteer[];
  applications: Application[];
  metaById: Record<string, PvMeta>;
  slots: PvAvailabilitySlot[];
  onOpenStudent: (appId: string) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [studentTab, setStudentTab] = useState<"assigned" | "completed">("assigned");
  const [availDay, setAvailDay] = useState<"today" | "tomorrow">("today");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const node = dialogRef.current!;
    node.showModal();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      node.close();
      document.body.style.overflow = prev;
    };
  }, []);

  const theme = getDistrictTheme(vol.district);
  const rank = useMemo(() => {
    const list = rankVolunteers(allVolunteers, null);
    const idx = list.findIndex((v) => v.id === vol.id);
    return idx >= 0 ? idx + 1 : null;
  }, [allVolunteers, vol.id]);

  const volStudents = useMemo(
    () => applications.filter((a) => metaById[a.id]?.volunteerId === vol.id),
    [applications, metaById, vol.id],
  );

  const assignedStudents = useMemo(
    () => volStudents.filter((a) => metaById[a.id]?.status === "assigned"),
    [volStudents, metaById],
  );
  const completedStudents = useMemo(
    () =>
      volStudents.filter(
        (a) => metaById[a.id]?.status === "completed" || metaById[a.id]?.status === "selected",
      ),
    [volStudents, metaById],
  );

  const targetDate = availDay === "today" ? TODAY_ISO : TOMORROW_ISO;
  const availSlots = useMemo(
    () =>
      slots
        .filter((s) => s.date === targetDate)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [slots, targetDate],
  );

  const shownStudents = studentTab === "assigned" ? assignedStudents : completedStudents;
  const college = getVolunteerCollege(vol);

  async function copyPhone() {
    try {
      await navigator.clipboard.writeText(vol.phone);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label={`${vol.name} Profile`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-auto max-h-[90dvh] w-[min(95vw,1220px)] overflow-hidden rounded-[24px] border border-black/10 bg-[#FDFCF9] text-[#24211D] backdrop:bg-[#24211D]/30 backdrop:backdrop-blur-sm"
    >
      <div className="flex max-h-[90dvh] flex-col">
        {/* Mac Terminal Header (matching TV Admin Volunteer Profile popup) */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4DED4] bg-[#FAF8F3] px-4 py-2.5 sm:px-6 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span aria-hidden="true" className="flex shrink-0 gap-1.5">
              <span className="size-3 rounded-full bg-[#FF5F57]" />
              <span className="size-3 rounded-full bg-[#FEBC2E]" />
              <span className="size-3 rounded-full bg-[#28C840]" />
            </span>
            <h2 className="truncate font-serif text-lg sm:text-xl font-semibold leading-none text-[#24211D]">
              {vol.name} Profile
            </h2>
            {rank != null && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#E5CD84] bg-[#FDF7E3] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#4F3700] tabular-nums">
                <Trophy size={10} aria-hidden="true" />
                {rank}
              </span>
            )}
            <button
              type="button"
              onClick={() => void copyPhone()}
              className="hidden sm:inline-flex items-center gap-1 rounded-full border border-black/10 bg-white px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer tabular-nums"
            >
              <Phone size={10} className="text-[#5C564E]" />
              {vol.phone}
              {copied ? <Check size={10} className="text-[#1F4430]" /> : <Copy size={9} className="opacity-60" />}
            </button>
            <span
              className="hidden md:inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
              style={{ backgroundColor: theme.bg, borderColor: theme.border, color: theme.ink }}
            >
              <MapPin size={10} aria-hidden="true" />
              {vol.district}
            </span>
            <span className="hidden lg:inline-flex items-center gap-1 rounded-full border border-black/10 bg-white/80 px-2.5 py-0.5 text-[11px] text-[#5C564E]">
              <GraduationCap size={11} aria-hidden="true" />
              {college}
            </span>
          </div>

          <button
            type="button"
            aria-label="Close volunteer profile"
            onClick={onClose}
            className="grid size-8 shrink-0 place-items-center rounded-full border border-black/10 bg-white text-[#24211D] hover:bg-[#F7F4EE] cursor-pointer"
          >
            <X size={16} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
          {/* Top 2-Column Body: Students (Assigned / Completed) + Availability (Today / Tomorrow) */}
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-stretch">
            <SurfacePanel
              title="Students"
              subtitle={`${assignedStudents.length} assigned · ${completedStudents.length} completed`}
              className="flex flex-col"
              headerRight={
                <div
                  role="tablist"
                  aria-label="Filter volunteer students"
                  className="inline-flex items-center gap-1 rounded-full border border-black/10 bg-white p-0.5 text-xs"
                >
                  {(
                    [
                      { id: "assigned", label: "Assigned", count: assignedStudents.length },
                      { id: "completed", label: "Completed", count: completedStudents.length },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={studentTab === t.id}
                      onClick={() => setStudentTab(t.id)}
                      className={`rounded-full px-3 py-1 font-medium cursor-pointer motion-safe:transition-colors ${
                        studentTab === t.id
                          ? "bg-[#24211D] text-[#FFC20E]"
                          : "text-[#5C564E] hover:text-[#24211D]"
                      }`}
                    >
                      {t.label} <span className="font-mono text-[10px] tabular-nums">{t.count}</span>
                    </button>
                  ))}
                </div>
              }
            >
              {shownStudents.length === 0 ? (
                <div className="grid min-h-[160px] place-content-center justify-items-center gap-1.5 rounded-[18px] border border-dashed border-black/15 bg-white/70 p-4 text-center text-xs text-[#6B655D]">
                  <Users size={18} className="opacity-65" />
                  <p>No {studentTab} students for {vol.name}.</p>
                </div>
              ) : (
                <div className="grid max-h-[270px] grid-cols-1 sm:grid-cols-2 gap-2.5 overflow-y-auto pr-0.5">
                  {shownStudents.map((app) => {
                    const meta = metaById[app.id];
                    const gender = classifyGender(app.gender);
                    const isSelected = meta?.status === "selected";
                    const isDone = meta?.status === "completed" || isSelected;
                    return (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => onOpenStudent(app.id)}
                        className={`flex items-start justify-between gap-2.5 rounded-[18px] border p-3 text-left cursor-pointer motion-safe:transition-colors ${
                          isSelected
                            ? "border-[#609571] bg-[#E3F2E7] hover:border-[#244B34]"
                            : isDone
                              ? "border-[#B2CCB9] bg-[#EEF7F1] hover:border-[#7CA688]"
                              : gender === "girl"
                                ? "border-[#D4A12A] border-dashed bg-[#FCF1F5] hover:border-[#24211D]/40"
                                : "border-[#D4A12A] border-dashed bg-[#F2F7FD] hover:border-[#24211D]/40"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <StudentAvatar gender={gender} className="h-11 w-9 shrink-0" />
                          <div className="min-w-0 space-y-0.5">
                            <div className="truncate font-serif text-[15px] font-semibold leading-tight text-[#24211D]">
                              {app.full_name || `Applicant #${app.id}`}
                            </div>
                            <div className="truncate font-mono text-[10px] font-semibold text-[#24211D] tabular-nums">
                              {app.mobile || "No phone"}
                            </div>
                            <div className="truncate text-[10px] opacity-80">{app.district}</div>
                          </div>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            isSelected
                              ? "bg-[#244B34] text-white"
                              : isDone
                                ? "bg-white/85 text-[#1F4430]"
                                : "bg-[#FFC20E]/85 text-[#24211D]"
                          }`}
                        >
                          {isSelected ? <Award size={10} /> : isDone ? <UserCheck size={10} /> : <Clock3 size={10} />}
                          {isSelected ? "Selected" : isDone ? "Completed" : "Assigned"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </SurfacePanel>

            <SurfacePanel
              title={
                <span className="text-xl sm:text-[22px]">
                  <span className="rounded-md bg-[#FDF7E3] px-1.5 py-0.5 text-[#4F3700]">
                    {availDay === "today" ? "Today’s" : "Tomorrow’s"}
                  </span>{" "}
                  Availability
                </span>
              }
              subtitle={`${availSlots.length} slot${availSlots.length === 1 ? "" : "s"}`}
              className="flex flex-col"
              headerRight={
                <div
                  role="group"
                  aria-label="Choose availability day"
                  className="inline-flex rounded-full border border-black/10 bg-white p-0.5 text-[11px]"
                >
                  {(["today", "tomorrow"] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={availDay === d}
                      onClick={() => setAvailDay(d)}
                      className={`rounded-full px-2.5 py-1 font-medium capitalize cursor-pointer motion-safe:transition-colors ${
                        availDay === d
                          ? "bg-[#24211D] text-[#FFC20E]"
                          : "text-[#5C564E] hover:text-[#24211D]"
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              }
            >
              {availSlots.length === 0 ? (
                <div className="grid flex-1 min-h-[160px] place-content-center justify-items-center gap-1.5 rounded-[18px] border border-dashed border-black/15 bg-white/70 p-4 text-center text-xs text-[#6B655D]">
                  <CalendarDays size={18} className="opacity-70" />
                  <p>No availability {availDay}.</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {availSlots.map((slot) => {
                    const tone = SLOT_TONES[slot.color as SlotColor] ?? SLOT_TONES.blue;
                    return (
                      <div
                        key={slot.id}
                        style={{
                          backgroundColor: tone.bg,
                          borderColor: tone.border,
                          color: tone.ink,
                        }}
                        className="flex min-w-0 flex-col justify-between gap-2 rounded-[18px] border p-3"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-serif text-sm font-semibold leading-tight text-[#24211D]">
                            {vol.name}
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[10px] tabular-nums opacity-85">
                            {vol.phone}
                          </div>
                        </div>
                        <div className="rounded-lg bg-white/80 px-2 py-1 font-mono text-[10px] font-semibold text-[#24211D] tabular-nums">
                          {formatTimeShort(slot.startTime)} – {formatTimeShort(slot.endTime)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </SurfacePanel>
          </div>

          {/* Bottom Full-Width Rectangle: Volunteer Availability Calendar */}
          <PvAvailabilityCalendar slots={slots} selectedDistrict={vol.district} />
        </div>
      </div>
    </dialog>
  );
}
