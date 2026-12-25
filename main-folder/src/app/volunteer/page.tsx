"use client";

import InterviewDialog from "./InterviewDialog";
import { useParams, usePathname, useRouter } from "next/navigation";
import { volunteerNav } from "./nav";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, CalendarDays, Check, CheckCircle2, Clock3, ClockPlus,
  ChevronLeft, ChevronRight, Pencil, Phone, Plus, RefreshCw, Trash2, UserCheck, X,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import ApplicantCard, { classifyGender } from "@/components/ApplicantCard";
import DashboardLogin from "@/components/DashboardLogin";
import { MeadowBanner, PASTEL_PALETTE, SurfacePanel, type MeadowItem } from "@/components/ui";
import { clearAdminSession } from "@/lib/auth/session";
import type { AvailabilityChange, VolunteerDashboard } from "@/lib/server/scheduleStore";
import { addDaysIso, computeWindowBounds, formatHourLabel, getWeekDates, formatTimeShort, SLOT_TONES, toMinutes } from "@/lib/tv/schedule";
import { VerificationTimeline, type VerifiedTimelineItem } from "../tv-admin/VerificationTimeline";
import { StudentAvatar } from "../tv-admin/StudentAvatar";

type Slot = VolunteerDashboard["slots"][number];
type Call = VolunteerDashboard["calls"][number];
type Editor = { action: "add" } | { action: "edit" | "extend" | "delete"; slot: Slot };
const tabs = ["all", "assigned", "pending", "completed"] as const;
const primary = "inline-flex items-center justify-center gap-1.5 rounded-full bg-[#FFC20E] px-4 py-2.5 text-xs font-semibold hover:bg-[#EAB000] disabled:opacity-50 motion-safe:transition-colors";
const secondary = "inline-flex items-center justify-center gap-1 rounded-full border border-black/10 bg-white/80 px-3 py-2 text-xs font-medium hover:bg-white hover:border-black/25 motion-safe:transition-colors";
const input = "mt-1.5 block min-w-0 w-full rounded-xl border border-black/15 bg-white p-3 text-sm";

function dayLabel(date: string) {
  return new Date(date).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

function hours({ startTime, endTime }: Pick<Slot, "startTime" | "endTime">) {
  return `${formatTimeShort(startTime)} – ${formatTimeShort(endTime)}`;
}

function toIstParts(iso: string): { date: string; time: string } | null {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return {
    date: new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(dt),
    time: new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(dt),
  };
}

function AvailabilityCalendar({ today, slots, calls, anchor, navigate, busy, add, extend, openCall, onClose }: {
  today: string; slots: Slot[]; calls: Call[]; anchor: string; navigate: (date: string) => void;
  busy: boolean; add: (date: string) => void; extend: (slot: Slot) => void;
  openCall: (callId: string) => void; onClose?: () => void;
}) {
  const [daily, setDaily] = useState(false);
  const dates = daily ? [anchor] : getWeekDates(anchor);
  const visibleSlots = slots.filter(slot => dates.includes(slot.date) && slot.date >= today);
  const completedEvents = calls
    .filter(c => c.status === "completed" && c.completedAt)
    .flatMap(c => {
      const parts = toIstParts(c.completedAt!);
      if (!parts || parts.date >= today || !dates.includes(parts.date)) return [];
      return [{ call: c, date: parts.date, time: parts.time, startMin: toMinutes(parts.time) }];
    });
  const pseudoCompleted = completedEvents.map(ev => ({
    date: ev.date,
    startTime: ev.time,
    endTime: `${String(Math.min(23, Math.floor((ev.startMin + 60) / 60))).padStart(2, "0")}:00`,
  }));
  const { startHour, endHour } = computeWindowBounds([...visibleSlots, ...pseudoCompleted]);
  const ticks = Array.from({ length: Math.max(1, endHour - startHour) }, (_, i) => startHour + i);
  const heading = dates.length
    ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
        .formatRange(new Date(`${dates[0]}T00:00:00Z`), new Date(`${dates[dates.length - 1]}T00:00:00Z`))
    : "";
  const control = secondary + " cursor-pointer disabled:cursor-default disabled:opacity-40 aria-pressed:bg-[#24211D] aria-pressed:text-[#FFC20E]";
  const previous = addDaysIso(anchor, -dates.length);
  const hourHeight = 64;
  return (
    <div className="overflow-hidden rounded-[24px] border border-black/10 bg-[#FAF8F3]">
      <header className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span aria-hidden className="flex shrink-0 gap-1.5">
            <span className="size-2.5 rounded-full bg-[#FF5F57]"/>
            <span className="size-2.5 rounded-full bg-[#FEBC2E]"/>
            <span className="size-2.5 rounded-full bg-[#28C840]"/>
          </span>
          <h2 className="font-serif text-lg font-semibold leading-6 sm:text-xl" aria-live="polite">{heading}</h2>
          <span className="rounded-full bg-[#F6E6AC] px-2 py-0.5 text-[11px] font-medium text-[#4A3500]">
            {visibleSlots.length} {visibleSlots.length === 1 ? "slot" : "slots"}
          </span>
          {daily && (
            <button type="button" onClick={() => setDaily(false)} className={control}>
              <ArrowLeft size={13}/> Back to Week
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex gap-1">
            <button type="button" className={control} aria-label="Previous period"
              onClick={() => navigate(previous)}><ChevronLeft size={15}/></button>
            <button type="button" className={control} onClick={() => navigate(today)}>This Week</button>
            <button type="button" className={control} aria-label="Next period"
              onClick={() => navigate(addDaysIso(anchor, dates.length))}><ChevronRight size={15}/></button>
          </div>
          <div className="flex gap-1" role="group" aria-label="Calendar view">
            <button type="button" className={control} aria-pressed={!daily} onClick={() => setDaily(false)}>Week</button>
            <button type="button" className={control} aria-pressed={daily} onClick={() => setDaily(true)}>Day</button>
          </div>
          <button type="button" className={primary + " cursor-pointer px-2.5! py-2!"} title="Add" aria-label="Add availability" disabled={busy} onClick={() => add(anchor)}>
            <Plus size={16}/>
          </button>
          {onClose && (
            <button type="button" className={control} aria-label="Close calendar" onClick={onClose}>
              <X size={15}/>
            </button>
          )}
        </div>
      </header>
      <div className="max-h-[72dvh] overflow-auto overscroll-contain border-t border-black/10">
        <div className="grid" style={{ minWidth: daily ? undefined : 640, gridTemplateColumns: `54px repeat(${dates.length},minmax(0,1fr))` }}>
          <div className="sticky left-0 z-[2] border-r border-black/[0.08] bg-[#FAF8F3] text-right font-mono text-[10px] text-[#5C564E]">
            <div className="sticky top-0 z-[3] grid h-14 place-items-center border-b border-black/[0.08] bg-[#FAF8F3]">IST</div>
            {ticks.map(hour => <div key={hour} style={{ height: hourHeight }} className="pr-2 pt-0.5">{formatHourLabel(hour)}</div>)}
          </div>
          {dates.map(date => {
            const past = date < today;
            const isToday = date === today;
            const daySlots = past ? [] : visibleSlots.filter(s => s.date === date);
            const dayCompleted = past ? completedEvents.filter(ev => ev.date === date) : [];
            const completedByHour = new Map<number, typeof dayCompleted>();
            for (const ev of dayCompleted) {
              const h = Math.floor(ev.startMin / 60);
              const list = completedByHour.get(h) ?? [];
              list.push(ev);
              completedByHour.set(h, list);
            }
            return (
              <section key={date} className="min-w-0 border-r border-black/[0.08] last:border-r-0">
                <div className={`sticky top-0 z-[1] flex h-14 items-center justify-between gap-1 border-b border-black/[0.08] px-2 ${isToday ? "bg-[#FDF7E3]/70" : "bg-[#FAF8F3]"}`}>
                  <button type="button" className={`rounded-full px-1.5 py-1 text-[11px] font-semibold cursor-pointer hover:underline ${isToday ? "bg-[#244B34] text-white ring-2 ring-[#FFC20E] shadow-[0_0_12px_rgba(255,194,14,0.55)]" : "text-[#24211D]"}`}
                    onClick={() => { navigate(date); setDaily(true); }}>{dayLabel(date)}</button>
                  {past ? (
                    <span className="rounded-full bg-[#EEF7F1] px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#1F4430] tabular-nums">
                      {dayCompleted.length}
                    </span>
                  ) : (
                    <button type="button" title="Add" aria-label={`Add availability for ${dayLabel(date)}`} disabled={busy} onClick={() => add(date)}
                      className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full border border-black/10 bg-white hover:bg-[#FAF4DF] motion-safe:transition-colors"><Plus size={14}/></button>
                  )}
                </div>
                <div className={`relative ${isToday ? "bg-[#FFFDF5]" : past ? "bg-[#F7F5EF]/60" : "bg-white"}`}>
                  {ticks.map(hour => <div key={hour} style={{ height: hourHeight }} className="border-t border-black/[0.06] first:border-t-0"/>)}
                  {past && Array.from(completedByHour.entries()).map(([hour, group]) => (
                    <div key={hour} style={{ top: Math.max(0, (hour - startHour) * hourHeight + 2) }} className="absolute inset-x-1 z-10 space-y-1">
                      {group.map(({ call, time }) => {
                        const girl = classifyGender(call.gender) === "girl";
                        return (
                          <button key={call.id} type="button" onClick={() => openCall(call.id)}
                            title={`${call.full_name} · ${call.mobile} · Verified ${formatTimeShort(time)} IST`}
                            className={`flex w-full cursor-pointer flex-col rounded-xl border px-1.5 py-1 text-left hover:brightness-95 ${girl ? "border-[#E7C5D3] bg-[#FCF1F5] text-[#5E1F3A]" : "border-[#C8D8EB] bg-[#F2F7FD] text-[#1E3A5F]"}`}>
                            <span className="truncate text-[10px] font-semibold leading-tight text-[#24211D]">{call.full_name}</span>
                            <span className="inline-flex items-center gap-0.5 truncate font-mono text-[9px] tabular-nums opacity-85"><Phone size={8} className="shrink-0" aria-hidden/>{call.mobile || "—"}</span>
                            <span className="font-mono text-[9px] opacity-75">{formatTimeShort(time)}</span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                  {!past && daySlots.map(s => {
                    const tone = SLOT_TONES[s.color] ?? SLOT_TONES.blue;
                    const minutes = toMinutes(s.endTime) - toMinutes(s.startTime);
                    const maxed = s.endTime === "23:59";
                    return (
                      <button type="button" key={s.id} disabled={busy || maxed} onClick={() => extend(s)}
                        aria-label={`${maxed ? "Ends at day limit" : "Extend"} ${dayLabel(date)}, ${hours(s)}, ${s.booked} booked`}
                        style={{ backgroundColor: tone.bg, color: tone.ink, borderColor: tone.border,
                          top: (toMinutes(s.startTime) - startHour * 60) * hourHeight / 60 + 1, height: Math.max(36, minutes * hourHeight / 60 - 2) }}
                        className="absolute inset-x-0.5 flex flex-col items-center justify-center gap-0.5 rounded-xl border px-1 text-center text-xs enabled:cursor-pointer enabled:hover:brightness-95 motion-safe:transition">
                        <strong className="text-[10px] leading-3">{hours(s)}</strong>
                        {!maxed && minutes >= 50 && <span className="flex items-center gap-0.5 text-[10px]"><ClockPlus size={11}/>Extend</span>}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Status({ status }: Pick<Call, "status">) {
  const Icon = status === "completed" ? Check : status === "pending" ? Clock3 : UserCheck;
  return <>
    <span className={`grid size-8 place-items-center rounded-full ${status === "completed" ? "bg-[#244B34] text-white" : status === "assigned" ? "bg-[#FFC20E] text-[#24211D]" : "bg-white/85 text-[#5C564E]"}`}>
      <Icon size={15} aria-hidden />
    </span>
    <span className="rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-semibold capitalize text-[#24211D]">{status}</span>
  </>;
}

export default function VolunteerPage() {
  return (
    <Suspense fallback={<p role="status" className="p-6 text-sm text-[#6B655D]">Opening volunteer dashboard…</p>}>
      <VolunteerDashboardInner />
    </Suspense>
  );
}

function VolunteerDashboardInner() {
  const pathname = usePathname();
  const availability = pathname === "/volunteer/availability";
  const students = pathname.startsWith("/volunteer/students");
  const { id } = useParams<{ id?: string }>();
  const [interview, setInterview] = useState(id);
  const [upcoming, setUpcoming] = useState(false);
  const router = useRouter();
  const [data, setData] = useState<VolunteerDashboard>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [date, setDate] = useState(students ? "today" : "");
  const [tab, setTab] = useState<typeof tabs[number]>("all");
  const [editor, setEditor] = useState<Editor>();
  const [showAllCalls, setShowAllCalls] = useState(false);
  const [showUpcomingSlots, setShowUpcomingSlots] = useState(false);
  const [showAllSide, setShowAllSide] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const queue = useRef<HTMLDivElement>(null);

  const request = useCallback(async (method: "GET" | "POST" | "PATCH" | "DELETE", body?: AvailabilityChange | { email: string; password: string }) => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/volunteer", {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store",
      });
      if (response.status === 401 || (method === "DELETE" && response.ok)) {
        setData(undefined);
        setTab("all");
        setDate(students ? "today" : "");
        setInterview(undefined);
        setEditor(undefined);
        if (method === "POST") setError("Invalid volunteer email or password.");
        return;
      }
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || "Could not update your schedule.");
        return;
      }
      if (method === "POST") clearAdminSession();
      setData(result);
      if (method === "PATCH") {
        setEditor(undefined);
        if (availability && body && "action" in body && body.action === "save") setDate(body.times.date);
        else setDate(previous => {
          if (!previous || previous === "upcoming" || previous === result.today) return previous;
          return result.slots.some((s: Slot) => s.date === previous) ? previous : "";
        });
      }
    } catch {
      setError("Could not reach the volunteer dashboard. Please try again.");
    } finally {
      setBusy(false);
    }
  }, [students, availability]);

  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => { if (mounted) void request("GET"); });
    return () => { mounted = false; };
  }, [request]);

  useEffect(() => {
    if (!editor) return;
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, [editor]);

  const timelineItems = useMemo<VerifiedTimelineItem[]>(
    () =>
      (data?.calls ?? [])
        .filter((c) => c.status === "completed" && c.completedAt)
        .map((c) => ({
          application_id: c.id,
          full_name: c.full_name,
          mobile: c.mobile,
          gender: c.gender,
          volunteer_name: data?.name ?? null,
          completed_at: c.completedAt!,
        })),
    [data]
  );

  if (!data && busy) return <p role="status" className="p-6 text-sm text-[#6B655D]">Opening volunteer dashboard…</p>;
  if (!data) return <DashboardLogin loading={busy} error={error} volunteer
    onSubmit={(email, password) => void request("POST", { email: email.toLowerCase(), password })}/>;

  const { calls, today, slots } = data;
  const day = date === "today" ? today : date;
  const byDay = calls.filter(call => !day || (day === "upcoming" ? call.date > today : call.date === day));
  const visible = byDay.filter(call => tab === "all" || call.status === tab)
    .sort((a, b) => Number(a.status === "completed") - Number(b.status === "completed"));
  const completed = calls.filter(call => call.status === "completed").reverse();
  const meadow: MeadowItem[] = calls.map(call => {
    const gender = classifyGender(call.gender);
    return {
      id: call.id, completed: call.status === "completed",
      tone: gender === "girl" ? "rose" : gender === "boy" ? "sky" : "honey",
      flower: gender === "girl" ? "peach_tulip" : gender === "boy" ? "tulip" : "marigold",
    };
  });
  const slot = editor && "slot" in editor ? editor.slot : undefined;
  const extension = Math.min(1439, toMinutes(slot?.endTime ?? "00:00") + 30);
  const extendedTime = `${String(Math.floor(extension / 60)).padStart(2, "0")}:${String(extension % 60).padStart(2, "0")}`;
  const customDate = day && day !== "upcoming" && day !== today;
  const sideCalls = upcoming ? calls.filter(c => c.date > today && c.status !== "completed") : completed;
  const MAX_CALL_ROWS = 5;
  const MAX_CALL_CARDS = MAX_CALL_ROWS * 3;
  const extraCalls = Math.max(0, visible.length - MAX_CALL_CARDS);
  const shownCalls = showAllCalls ? visible : visible.slice(0, MAX_CALL_CARDS);
  const MAX_SIDE_ITEMS = 3;
  const extraSide = Math.max(0, sideCalls.length - MAX_SIDE_ITEMS);
  const shownSide = showAllSide ? sideCalls : sideCalls.slice(0, MAX_SIDE_ITEMS);
  const todaySlots = slots.filter(s => s.date === today);
  const upcomingSlots = slots.filter(s => s.date > today);
  const hiddenUpcomingCount = showUpcomingSlots ? 0 : upcomingSlots.length;
  function closeDialog() {
    setEditor(undefined);
    setError("");
  }

  return (
    <AppShell title={availability ? "My availability" : students ? "Assigned students" : "My tele-verification"} roleLabel="TV Volunteer" navItems={volunteerNav}
      subtitle={`${data.name} · ${dayLabel(today)} · IST`}
      onLogout={() => void request("DELETE")}
      actions={<button className={secondary} disabled={busy} onClick={() => void request("GET")}>
        <RefreshCw size={14} className={busy ? "motion-safe:animate-spin" : ""}/> Refresh
      </button>}>
      {error && !editor && <p role="alert" className="rounded-xl bg-[#FDF1EB] p-3 text-sm text-[#6E2E1C]">{error}</p>}
      {availability ? (
        <AvailabilityCalendar today={today} slots={slots} calls={calls} anchor={date || today} navigate={setDate} busy={busy}
          add={day => { setDate(day); setEditor({ action: "add" }); }}
          extend={slot => setEditor({ action: "extend", slot })}
          openCall={callId => setInterview(callId)}/>
      ) : <>
      {students ? (
        <div role="group" aria-label="Assignment status" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tabs.map((status, i) => {
            const tone = PASTEL_PALETTE[(["lavender", "sky", "honey", "sage"] as const)[i]];
            const Icon = [CalendarDays, UserCheck, Clock3, CheckCircle2][i];
            return <button key={status} aria-pressed={tab === status} onClick={() => setTab(status)}
              style={{ background: tone.bg, borderColor: tone.softRing, color: tone.ink }}
              className="flex cursor-pointer items-center gap-2 rounded-[20px] border p-3 text-left hover:ring-2 hover:ring-black/10 aria-pressed:ring-2 aria-pressed:ring-[#24211D]/50 motion-safe:transition-shadow sm:gap-3 sm:p-4">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/80"><Icon size={18}/></span>
              <span className="flex flex-1 flex-wrap items-center justify-between gap-x-2">
                <span className="text-xs font-semibold capitalize sm:text-sm">{status === "all" ? "All calls" : status}</span>
                <strong className="font-serif text-2xl tabular-nums">{byDay.filter(c => status === "all" || c.status === status).length}</strong>
              </span>
            </button>;
          })}
        </div>
      ) : <MeadowBanner items={meadow}/>}
      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1fr)_316px]">
        <div ref={queue} tabIndex={-1} className="flex min-w-0 scroll-mt-4 flex-col rounded-[24px]">
          <SurfacePanel title={students ? (day === today ? "Today’s calls" : day === "upcoming" ? "Upcoming calls" : "All calls") : "Assigned applicants"}
            className="flex h-full flex-col"
            subtitle={`${visible.length} shown · ${byDay.filter(c => c.status === "completed").length} completed`}
            headerRight={students ? (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Assignment date">
                {[["today", "Today"], ["upcoming", "Upcoming"], ["", "All dates"]].map(([value, label]) => (
                  <button key={label} aria-pressed={date === value} onClick={() => { setDate(value); setTab("all"); }}
                    className={secondary + " cursor-pointer aria-pressed:bg-[#24211D] aria-pressed:text-white"}>{label}</button>
                ))}
              </div>
            ) : <div className="flex flex-wrap gap-1 rounded-[20px] border border-black/10 bg-white p-1" role="group" aria-label="Assignment status">
                {tabs.map(t => (
                  <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}
                    className="rounded-full px-2.5 py-2 text-xs font-medium capitalize text-[#5C564E] hover:bg-[#F7F4EE] aria-pressed:bg-[#24211D] aria-pressed:text-white motion-safe:transition-colors">
                    {t[0].toUpperCase() + t.slice(1)} <span className="ml-1 font-mono">{byDay.filter(c => t === "all" || c.status === t).length}</span>
                  </button>
                ))}
              </div>
            }>
            {!students && <div role="group" aria-label="Assignment date" className="mb-4 flex flex-wrap items-center gap-1.5">
              {[["", "All dates"], [today, "Today"], ["upcoming", "Upcoming"]].map(([value, label]) => (
                <button key={label} aria-pressed={date === value} onClick={() => setDate(value)}
                  className={secondary + " aria-pressed:border-[#E5CD84] aria-pressed:bg-[#FDF7E3]"}>
                  {label}
                </button>
              ))}
              {customDate && <button className={secondary + " bg-[#FDF7E3]!"} onClick={() => setDate("")}>{dayLabel(date)} <X size={13}/></button>}
            </div>}
            {visible.length ? (
              <div className="relative flex-1">
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {shownCalls.map(call => (
                    <ApplicantCard key={call.id} app={call} completed={call.status === "completed"}
                      status={<Status status={call.status}/>} onOpen={() => setInterview(call.id)}
                      detail={call.outcome ? ({ approve: "Approved", reject: "Rejected", flag: "In review", hold: "On hold" })[call.outcome] : students && day === today ? formatTimeShort(call.startTime) : call.date === today ? "Today" : dayLabel(call.date)}/>
                  ))}
                </div>
                {extraCalls > 0 && !showAllCalls && (
                  <div className="pointer-events-none relative -mt-12 flex items-end justify-center bg-gradient-to-t from-[#FAF8F3] via-[#FAF8F3]/85 to-transparent pt-14 pb-1">
                    <button type="button" onClick={() => setShowAllCalls(true)}
                      className={secondary + " pointer-events-auto cursor-pointer border-[rgba(38,33,27,0.16)] bg-white px-4 shadow-sm"}>
                      +{extraCalls} more · Show all
                    </button>
                  </div>
                )}
                {extraCalls > 0 && showAllCalls && (
                  <div className="mt-4 flex justify-center">
                    <button type="button" onClick={() => setShowAllCalls(false)} className={secondary + " cursor-pointer"}>
                      Show fewer
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid min-h-44 place-content-center justify-items-center gap-3 text-center">
                <CalendarDays size={24} className="text-[#6B655D]"/>
                <p className="font-serif text-lg font-semibold">{calls.length ? "No applicants match these filters" : "No assignments yet"}</p>
                {calls.length > 0 && <button className={secondary} onClick={() => { setDate(""); setTab("all"); }}>Show all my assignments</button>}
              </div>
            )}
          </SurfacePanel>
        </div>
        {students ? (
          <SurfacePanel title={upcoming ? "Upcoming" : "Completed"} subtitle={`${sideCalls.length} ${upcoming ? "scheduled calls" : "finished calls"}`} className="flex h-full flex-col">
            <div className="mb-4 flex flex-wrap gap-1" role="group" aria-label="Call history and schedule">
              {["Completed", "Upcoming"].map((label, i) => (
                <button key={label} aria-pressed={upcoming === !!i} onClick={() => { setUpcoming(!!i); setShowAllSide(false); }}
                  className={secondary + " cursor-pointer aria-pressed:bg-[#24211D] aria-pressed:text-white"}>{label}</button>
              ))}
            </div>
            <div className="relative flex-1 space-y-3">
              {!sideCalls.length && <p className="text-sm text-[#5C564E]">{upcoming ? "No upcoming calls" : "No completed calls yet"}</p>}
              {shownSide.map(call => {
                const gender = classifyGender(call.gender);
                const tone = PASTEL_PALETTE[gender === "girl" ? "rose" : gender === "boy" ? "sky" : "linen"];
                return <button key={call.id} onClick={() => setInterview(call.id)}
                  style={{ background: tone.bg, borderColor: tone.softRing, color: tone.ink }}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-[18px] border p-3 text-left hover:ring-2 hover:ring-black/10 motion-safe:transition-shadow">
                  <StudentAvatar gender={gender} className="h-12 w-10 shrink-0"/>
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate font-serif text-base">{call.full_name}</strong>
                    <span className="text-xs">{dayLabel(call.date)} · {upcoming ? formatTimeShort(call.startTime) : call.outcome === "reject" ? "Rejected" : call.outcome === "approve" ? "Approved" : "Completed"}</span>
                  </span>
                  {upcoming ? <Clock3 size={17}/> : <CheckCircle2 size={17}/>}
                </button>;
              })}
              {extraSide > 0 && !showAllSide && (
                <div className="pointer-events-none relative -mt-10 flex items-end justify-center bg-gradient-to-t from-[#FAF8F3] via-[#FAF8F3]/85 to-transparent pt-12 pb-1">
                  <button type="button" onClick={() => setShowAllSide(true)}
                    className={secondary + " pointer-events-auto cursor-pointer border-[rgba(38,33,27,0.16)] bg-white px-4"}>
                    +{extraSide} more
                  </button>
                </div>
              )}
              {extraSide > 0 && showAllSide && (
                <button type="button" onClick={() => setShowAllSide(false)} className={secondary + " w-full cursor-pointer"}>
                  Show fewer
                </button>
              )}
            </div>
          </SurfacePanel>
        ) : (
        <section className="flex h-full flex-col rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] p-5 sm:p-6">
          <header className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="font-serif text-[26px] font-semibold leading-none tracking-tight text-[#24211D]">
                Availability
              </h2>
              <button
                type="button"
                aria-label="Open availability calendar"
                title="Open calendar"
                onClick={() => setCalendarOpen(true)}
                className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full border border-black/10 bg-white text-[#24211D] hover:bg-[#FDF7E3] motion-safe:transition-colors"
              >
                <CalendarDays size={15} />
              </button>
            </div>
            <button
              type="button"
              aria-label="Add availability"
              title="Add"
              disabled={busy}
              onClick={() => setEditor({ action: "add" })}
              className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full bg-[#FFC20E] text-[#24211D] hover:bg-[#EAB000] disabled:opacity-50 motion-safe:transition-colors"
            >
              <Plus size={18} strokeWidth={2.4} />
            </button>
          </header>
          <section className="space-y-2.5">
            <h3 className="font-serif text-lg font-semibold">Today</h3>
            {!todaySlots.length && <p className="text-xs text-[#6B655D]">No slots scheduled</p>}
            {todaySlots.map(s => {
              const tone = SLOT_TONES[s.color];
              return (
                <div key={s.id} style={{ background: tone.bg, color: tone.ink, borderColor: tone.border }}
                  className={`rounded-[18px] border p-3.5 ${date === s.date ? "ring-2 ring-black/20" : ""}`}>
                  <button aria-pressed={date === s.date} className="group block w-full rounded-xl text-left"
                    onClick={() => { setDate(s.date); setTab("all"); queue.current?.focus({ preventScroll: true }); queue.current?.scrollIntoView({ block: "start" }); }}>
                    <span className="flex items-center justify-between gap-2 text-xs font-medium">
                      {dayLabel(s.date)}
                      <span className="rounded-full bg-white/80 px-2 py-1 text-[11px]">{s.booked} assigned</span>
                    </span>
                    <span className="mt-1 block font-mono text-[15px] font-semibold group-hover:underline">{hours(s)}</span>
                  </button>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <button className={secondary} disabled={busy} onClick={() => setEditor({ action: "edit", slot: s })}><Pencil size={12}/> Edit</button>
                    <button className={secondary} disabled={busy || s.endTime === "23:59"} onClick={() => setEditor({ action: "extend", slot: s })}><ClockPlus size={13}/> Extend</button>
                    <button className={secondary + " ml-auto"} disabled={busy} aria-label={`Delete slot ${s.date} ${s.startTime}`} onClick={() => setEditor({ action: "delete", slot: s })}><Trash2 size={13}/></button>
                  </div>
                </div>
              );
            })}
          </section>

          {upcomingSlots.length > 0 && (
            <section className="mt-5 flex-1 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-serif text-lg font-semibold">Upcoming</h3>
                {showUpcomingSlots && (
                  <button type="button" onClick={() => setShowUpcomingSlots(false)} className="text-xs font-medium text-[#5C564E] underline underline-offset-2 cursor-pointer">
                    Collapse
                  </button>
                )}
              </div>
              {showUpcomingSlots ? upcomingSlots.map(s => {
                const tone = SLOT_TONES[s.color];
                return (
                  <div key={s.id} style={{ background: tone.bg, color: tone.ink, borderColor: tone.border }}
                    className={`rounded-[18px] border p-3.5 ${date === s.date ? "ring-2 ring-black/20" : ""}`}>
                    <button aria-pressed={date === s.date} className="group block w-full rounded-xl text-left"
                      onClick={() => { setDate(s.date); setTab("all"); queue.current?.focus({ preventScroll: true }); queue.current?.scrollIntoView({ block: "start" }); }}>
                      <span className="flex items-center justify-between gap-2 text-xs font-medium">
                        {dayLabel(s.date)}
                        <span className="rounded-full bg-white/80 px-2 py-1 text-[11px]">{s.booked} assigned</span>
                      </span>
                      <span className="mt-1 block font-mono text-[15px] font-semibold group-hover:underline">{hours(s)}</span>
                    </button>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <button className={secondary} disabled={busy} onClick={() => setEditor({ action: "edit", slot: s })}><Pencil size={12}/> Edit</button>
                      <button className={secondary} disabled={busy || s.endTime === "23:59"} onClick={() => setEditor({ action: "extend", slot: s })}><ClockPlus size={13}/> Extend</button>
                      <button className={secondary + " ml-auto"} disabled={busy} aria-label={`Delete slot ${s.date} ${s.startTime}`} onClick={() => setEditor({ action: "delete", slot: s })}><Trash2 size={13}/></button>
                    </div>
                  </div>
                );
              }) : (
                <div className="relative overflow-hidden rounded-[18px] border border-[rgba(38,33,27,0.08)]">
                  <div aria-hidden className="pointer-events-none select-none blur-[2.5px] opacity-65 p-3.5" style={{ background: SLOT_TONES[upcomingSlots[0].color].bg, color: SLOT_TONES[upcomingSlots[0].color].ink }}>
                    <span className="flex items-center justify-between text-xs font-medium">
                      {dayLabel(upcomingSlots[0].date)}
                      <span className="rounded-full bg-white/80 px-2 py-1 text-[11px]">{upcomingSlots[0].booked} assigned</span>
                    </span>
                    <span className="mt-1 block font-mono text-[15px] font-semibold">{hours(upcomingSlots[0])}</span>
                  </div>
                  <div className="absolute inset-0 grid place-items-center bg-[#FAF8F3]/45 backdrop-blur-[1px]">
                    <button type="button" onClick={() => setShowUpcomingSlots(true)}
                      className={secondary + " cursor-pointer border-[rgba(38,33,27,0.18)] bg-white px-4 font-semibold text-[#24211D]"}>
                      See upcoming (+{hiddenUpcomingCount})
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
        </section>
        )}
      </div>
      {!students && <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1fr)_316px]">
        <VerificationTimeline
          today={today}
          items={timelineItems}
          onSelect={(appId) => setInterview(appId)}
        />
        <SurfacePanel title="Completed" subtitle={`${completed.length} completed assignments`}>
          <div className="space-y-2.5">
            {completed.map(call => (
              <button key={call.id} onClick={() => setInterview(call.id)} className="flex w-full items-center gap-3 rounded-[18px] border border-black/10 bg-white p-3 text-left hover:border-[#609571]">
                <CheckCircle2 size={18} className="shrink-0 text-[#244B34]"/>
                <span><strong className="block font-serif text-base">{call.full_name}</strong>
                  <span className="text-xs text-[#6B655D]">{dayLabel(call.date)} · Tele-verification</span>
                </span>
              </button>
            ))}
          </div>
        </SurfacePanel>
      </div>}
      </>}
      <dialog ref={dialog} aria-labelledby="volunteer-dialog-title"
        onCancel={e => { e.preventDefault(); if (!busy) closeDialog(); }}
        className="m-auto w-[92vw] max-w-md rounded-[24px] border border-black/10 bg-[#FAF8F3] p-6 text-[#24211D] backdrop:bg-black/25 backdrop:backdrop-blur-sm">
        <div className="mb-5 flex items-center justify-between gap-2">
          <h2 id="volunteer-dialog-title" className="font-serif text-2xl font-semibold">
            {editor?.action === "delete" ? "Delete availability?" : editor?.action === "extend" ? "Extend availability" : slot ? "Edit availability" : "Add availability"}
          </h2>
          <button className={secondary} aria-label="Close" disabled={busy} onClick={closeDialog}><X size={16}/></button>
        </div>
        {editor && (
          <form className="space-y-4 text-sm" onSubmit={e => {
            e.preventDefault();
            if (editor.action === "delete") return void request("PATCH", { action: "delete", id: editor.slot.id });
            const values = new FormData(e.currentTarget);
            const times = { date: String(values.get("date")), startTime: String(values.get("startTime")), endTime: String(values.get("endTime")) };
            if (editor.action === "extend" && times.endTime <= editor.slot.endTime) {
              setError("Choose a later end time."); return;
            }
            void request("PATCH", { action: "save", id: slot?.id, times });
          }}>
            {editor.action === "delete" ? (
              <p>{slot?.booked ? "Ask your admin to reassign the booked calls before deleting this slot." : `${dayLabel(editor.slot.date)} · ${hours(editor.slot)} IST`}</p>
            ) : (
              <>
                <label className="block">Date<input className={input} type="date" name="date" required min={today}
                  readOnly={!!slot?.booked || editor.action === "extend"} defaultValue={slot?.date ?? (customDate ? date : today)}/></label>
                <div className="grid grid-cols-2 gap-3">
                  <label>Start (IST)<input className={input} type="time" name="startTime" required readOnly={editor.action === "extend"} defaultValue={slot?.startTime ?? "10:00"}/></label>
                  <label>End (IST)<input className={input} type="time" name="endTime" required defaultValue={editor.action === "extend" ? extendedTime : slot?.endTime ?? "11:00"}/></label>
                </div>
                <p className="text-xs text-[#6B655D]">Allow at least 30 minutes per slot.</p>
              </>
            )}
            {error && <p role="alert" className="text-[#792D1B]">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className={secondary} disabled={busy} onClick={closeDialog}>Cancel</button>
              {!(editor.action === "delete" && slot?.booked) && <button disabled={busy} className={primary}>{editor.action === "delete" ? "Delete slot" : "Save slot"}</button>}
            </div>
          </form>
        )}
      </dialog>
      {calendarOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#24211D]/30 p-3 sm:p-5 backdrop-blur-sm"
          onClick={() => setCalendarOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Availability and verification calendar"
            onClick={(e) => e.stopPropagation()}
            className="w-[96vw] max-w-[1260px]"
          >
            <AvailabilityCalendar
              today={today}
              slots={slots}
              calls={calls}
              anchor={date || today}
              navigate={setDate}
              busy={busy}
              add={(day) => {
                setDate(day);
                setEditor({ action: "add" });
              }}
              extend={(s) => setEditor({ action: "extend", slot: s })}
              openCall={(callId) => {
                setCalendarOpen(false);
                setInterview(callId);
              }}
              onClose={() => setCalendarOpen(false)}
            />
          </div>
        </div>
      )}
      {interview && <InterviewDialog key={interview} id={interview} onClose={saved => {
        setInterview(undefined);
        if (id) router.replace("/volunteer/students");
        else if (saved) void request("GET");
      }}/>}
    </AppShell>
  );
}
