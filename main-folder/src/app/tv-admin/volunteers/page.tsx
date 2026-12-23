"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Check,
  Clock3,
  Copy,
  ExternalLink,
  Mail,
  MapPin,
  MessageSquareText,
  Phone,
  RefreshCw,
  Search,
  Send,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import DashboardLogin from "@/components/DashboardLogin";
import { SurfacePanel } from "@/components/ui";
import { clearAdminSession, readAdminSession, saveAdminSession } from "@/lib/auth/session";
import { SLOT_TONES, formatTimeShort, getWeekDates, type VolunteerSlot } from "@/lib/tv/schedule";
import {
  COMMENT_TAG_META,
  slotMatchesVolunteer,
  type VolunteerCommentTag,
  type VolunteerDossier,
  type VolunteerSummary,
  type VolunteerTeamStats,
} from "@/lib/tv/volunteers";
import { TV_NAV } from "../nav";
import { StudentAvatar } from "../StudentAvatar";

type DirFilter = "all" | "today" | "week" | "assigned";
type DossierTab = "assigned" | "handled" | "availability";

interface VolunteersPayload {
  volunteers: VolunteerSummary[];
  teamStats: VolunteerTeamStats;
  todayIso: string;
}

interface ScheduleSlotsOnly {
  slots: VolunteerSlot[];
}

function classifyGender(gender?: string | null): "boy" | "girl" | "neutral" {
  const g = (gender ?? "").trim().toLowerCase();
  if (g === "female" || g === "f" || g === "girl") return "girl";
  if (g === "male" || g === "m" || g === "boy") return "boy";
  return "neutral";
}

function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((p) => p[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function formatDayShort(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return {
    weekday: dt.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }),
    day: d,
    month: dt.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
  };
}

function formatTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function buildCalendarHref(v: Pick<VolunteerSummary, "id" | "name" | "phone">) {
  const params = new URLSearchParams({ volunteer: v.id, name: v.name, phone: v.phone });
  return `/tv-admin/schedule?${params.toString()}`;
}

export default function TvVolunteersPage() {
  const router = useRouter();
  const [authed, setAuthed] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [data, setData] = useState<VolunteersPayload | null>(null);
  const [allSlots, setAllSlots] = useState<VolunteerSlot[]>([]);
  const [loading, setLoading] = useState(false);
  const [pageError, setPageError] = useState("");

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<DirFilter>("all");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [dossier, setDossier] = useState<VolunteerDossier | null>(null);
  const [dossierLoading, setDossierLoading] = useState(false);
  const [dossierError, setDossierError] = useState("");
  const [dossierTab, setDossierTab] = useState<DossierTab>("assigned");

  const [commentBody, setCommentBody] = useState("");
  const [commentTag, setCommentTag] = useState<VolunteerCommentTag>("note");
  const [commentAppId, setCommentAppId] = useState<string>("");
  const [postingComment, setPostingComment] = useState(false);
  const [commentError, setCommentError] = useState("");

  const secretRef = useRef("");
  const emailRef = useRef("");

  function authHeaders(secret = secretRef.current, email = emailRef.current): Record<string, string> {
    const h: Record<string, string> = { Authorization: "Bearer " + secret };
    if (email) h["X-Admin-Email"] = email;
    return h;
  }

  async function loadDirectory(secret: string, email = emailRef.current) {
    setLoading(true);
    setPageError("");
    try {
      const headers = authHeaders(secret, email);
      const [volRes, schedRes] = await Promise.all([
        fetch("/api/tv/volunteers", { headers, cache: "no-store" }),
        fetch("/api/tv/schedule", { headers, cache: "no-store" }),
      ]);
      if ([400, 401, 403, 503].includes(volRes.status)) {
        const body = (await volRes.json().catch(() => null)) as { error?: string } | null;
        clearAdminSession();
        setAuthed(false);
        setData(null);
        setAuthError(body?.error ?? "Invalid email or password.");
        return;
      }
      if (!volRes.ok) throw new Error();
      const payload = (await volRes.json()) as VolunteersPayload;
      const schedPayload = schedRes.ok
        ? ((await schedRes.json()) as ScheduleSlotsOnly)
        : { slots: [] };
      secretRef.current = secret;
      emailRef.current = email;
      saveAdminSession({ email, secret, role: "tv_admin" });
      setData(payload);
      setAllSlots(schedPayload.slots ?? []);
      setAuthed(true);
    } catch {
      setPageError("Could not load volunteers. Check the mock server and retry.");
    } finally {
      setLoading(false);
      setAuthLoading(false);
    }
  }

  async function openDossier(volunteerId: string) {
    setActiveId(volunteerId);
    setDossier(null);
    setDossierError("");
    setDossierTab("assigned");
    setCommentBody("");
    setCommentTag("note");
    setCommentAppId("");
    setCommentError("");
    setDossierLoading(true);
    try {
      const res = await fetch(`/api/tv/volunteers/${encodeURIComponent(volunteerId)}`, {
        headers: authHeaders(),
        cache: "no-store",
      });
      const body = (await res.json().catch(() => null)) as (VolunteerDossier & { error?: string }) | null;
      if (!res.ok || !body) {
        setDossierError(body?.error ?? "Could not load volunteer details.");
        return;
      }
      setDossier(body);
    } catch {
      setDossierError("Could not load volunteer details. Check the connection and retry.");
    } finally {
      setDossierLoading(false);
    }
  }

  async function submitComment() {
    if (!activeId || !commentBody.trim()) {
      setCommentError("Write a short note before posting.");
      return;
    }
    setPostingComment(true);
    setCommentError("");
    try {
      const res = await fetch(`/api/tv/volunteers/${encodeURIComponent(activeId)}/comments`, {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId: commentAppId || null,
          tag: commentTag,
          body: commentBody.trim(),
        }),
      });
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setCommentError(body?.error ?? "Could not save comment.");
        return;
      }
      setCommentBody("");
      setCommentAppId("");
      setCommentTag("note");
      // Refresh both dossier and directory counts cleanly
      await Promise.all([
        openDossierKeepTab(activeId),
        loadDirectory(secretRef.current, emailRef.current),
      ]);
    } catch {
      setCommentError("Could not save comment. Please try again.");
    } finally {
      setPostingComment(false);
    }
  }

  async function openDossierKeepTab(volunteerId: string) {
    const res = await fetch(`/api/tv/volunteers/${encodeURIComponent(volunteerId)}`, {
      headers: authHeaders(),
      cache: "no-store",
    });
    if (res.ok) setDossier((await res.json()) as VolunteerDossier);
  }

  function copyValue(key: string, value?: string | null) {
    if (!value) return;
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
  }

  function handleLogout() {
    clearAdminSession();
    secretRef.current = "";
    emailRef.current = "";
    setAuthed(false);
    setData(null);
    router.push("/dashboard");
  }

  useEffect(() => {
    const saved = readAdminSession();
    queueMicrotask(() => {
      if (saved && (saved.role === "tv_admin" || saved.role === "super_admin")) {
        void loadDirectory(saved.secret, saved.email);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setActiveId(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const todayIso = data?.todayIso ?? "2026-12-22";
  const weekDates = useMemo(() => getWeekDates(todayIso), [todayIso]);

  const weekStrip = useMemo(() => {
    const volunteers = data?.volunteers ?? [];
    return weekDates.map((date) => {
      const daySlots = allSlots.filter((s) => s.date === date);
      const uniqueColors = Array.from(
        new Set(
          daySlots.map((s) => {
            const matched = volunteers.find((v) => slotMatchesVolunteer(s, v));
            return matched?.color ?? s.color;
          })
        )
      );
      return { date, count: daySlots.length, colors: uniqueColors };
    });
  }, [weekDates, allSlots, data]);

  const filteredVolunteers = useMemo(() => {
    const list = data?.volunteers ?? [];
    const q = query.trim().toLowerCase();
    const qDigits = query.replace(/\D/g, "");
    return list.filter((v) => {
      if (filter === "today" && !v.isFreeToday) return false;
      if (filter === "week" && !v.isFreeThisWeek) return false;
      if (filter === "assigned" && v.assignedCount === 0) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.email.toLowerCase().includes(q) ||
        (qDigits.length > 0 && v.phone.replace(/\D/g, "").includes(qDigits))
      );
    });
  }, [data, query, filter]);

  const readyForCalls = useMemo(
    () => (data?.volunteers ?? []).filter((v) => v.isFreeThisWeek && v.assignedCount === 0),
    [data]
  );

  if (!authed) {
    return (
      <DashboardLogin
        loading={authLoading}
        error={authError}
        onSubmit={(email, password) => {
          setAuthLoading(true);
          setAuthError("");
          void loadDirectory(password, email);
        }}
      />
    );
  }

  const stats = data?.teamStats ?? {
    total: 0,
    freeToday: 0,
    freeThisWeek: 0,
    totalHours: 0,
    assigned: 0,
    completed: 0,
    totalCapacity: 0,
  };
  const capBase = Math.max(1, stats.totalCapacity);
  const completedPct = Math.min(100, Math.round((stats.completed / capBase) * 100));
  const assignedPct = Math.min(100 - completedPct, Math.round((stats.assigned / capBase) * 100));
  const dossierTone = dossier
    ? (SLOT_TONES[dossier.volunteer.color] ?? SLOT_TONES.blue)
    : SLOT_TONES.blue;

  return (
    <AppShell
      title="Volunteers"
      subtitle="Tele-verification team directory, call workload, and notes"
      roleLabel="TV Admin"
      navItems={TV_NAV}
      onLogout={handleLogout}
      actions={
        <button
          type="button"
          className="action"
          disabled={loading}
          aria-label="Refresh volunteers"
          onClick={() => void loadDirectory(secretRef.current, emailRef.current)}
        >
          <RefreshCw size={16} className={loading ? "motion-safe:animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      }
    >
      {/* Top Slim Availability Ribbon (matches /tv-admin top banner slot with its own identity) */}
      <section className="rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] px-5 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div>
              <div className="font-serif text-[20px] font-semibold leading-none text-[#24211D]">
                Weekly Coverage
              </div>
              <p className="mt-1 text-xs text-[#6B655D] tabular-nums">
                {stats.freeToday} free today · {stats.totalHours}h total availability
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
            {weekStrip.map((day) => {
              const info = formatDayShort(day.date);
              const isToday = day.date === todayIso;
              return (
                <Link
                  key={day.date}
                  href="/tv-admin/schedule"
                  title={`${info.weekday} ${info.day} ${info.month}: ${day.count} volunteer slot${day.count === 1 ? "" : "s"}`}
                  className={`flex min-w-[54px] flex-col items-center gap-1 rounded-[14px] border px-2.5 py-2 motion-safe:transition-colors ${
                    isToday
                      ? "border-[#B2CCB9] bg-[#EEF7F1] text-[#1F4430]"
                      : "border-[rgba(38,33,27,0.07)] bg-[#FDFCF9] text-[#24211D] hover:border-[rgba(38,33,27,0.2)]"
                  }`}
                >
                  <span className="text-[9px] font-semibold uppercase tracking-wider opacity-75">
                    {info.weekday}
                  </span>
                  <span className="font-serif text-[15px] font-semibold leading-none tabular-nums">
                    {info.day}
                  </span>
                  <div className="flex min-h-[6px] items-center gap-0.5">
                    {day.colors.length === 0 ? (
                      <span className="h-[3px] w-2 rounded-full bg-[#DED9CF]" />
                    ) : (
                      day.colors.slice(0, 4).map((c) => (
                        <span
                          key={c}
                          aria-hidden="true"
                          className="size-1.5 rounded-full"
                          style={{ backgroundColor: (SLOT_TONES[c] ?? SLOT_TONES.blue).dot }}
                        />
                      ))
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {pageError && (
        <div
          role="alert"
          className="rounded-[18px] border border-[#E4B6A4] bg-[#FDF1EB] px-4 py-2.5 text-xs font-medium text-[#6E2E1C]"
        >
          {pageError}
        </div>
      )}

      {/* Main Content: Directory Grid + Roster Pulse Side Box */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_316px] gap-4 items-start">
        <SurfacePanel
          title="Roster"
          subtitle={`${stats.total} volunteers · ${stats.assigned + stats.completed} calls tracked`}
          headerRight={
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative flex items-center">
                <Search
                  size={14}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 text-[#6B655D]"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search name or phone…"
                  className="h-9 w-48 sm:w-52 rounded-full border border-[rgba(38,33,27,0.1)] bg-white pl-8 pr-3 text-xs text-[#24211D] placeholder:text-[#6B655D]"
                />
              </label>

              <div
                role="tablist"
                aria-label="Filter volunteers"
                className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[rgba(38,33,27,0.09)] bg-white p-1"
              >
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "today", label: "Today" },
                    { id: "week", label: "This Week" },
                    { id: "assigned", label: "Assigned" },
                  ] as const
                ).map((item) => {
                  const active = filter === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setFilter(item.id)}
                      className={`rounded-full px-3 py-1 text-xs font-medium cursor-pointer motion-safe:transition-colors ${
                        active
                          ? "bg-[#24211D] text-[#FFC20E]"
                          : "text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D]"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          }
        >
          {filteredVolunteers.length === 0 ? (
            <div className="blank min-h-[240px]">
              <Users size={22} />
              <h2>No volunteers match</h2>
              <p>Clear your search or switch filter tabs to see the full roster.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredVolunteers.map((v) => {
                const tone = SLOT_TONES[v.color] ?? SLOT_TONES.blue;
                const doneRatio =
                  v.totalHandled > 0 ? Math.min(100, Math.round((v.completedCount / v.totalHandled) * 100)) : 0;
                const isSelected = activeId === v.id;

                return (
                  <div
                    key={v.id}
                    style={{
                      backgroundColor: tone.bg,
                      borderColor: tone.border,
                      color: tone.ink,
                    }}
                    className={`group relative flex min-h-[164px] flex-col justify-between overflow-hidden rounded-[20px] border p-4 motion-safe:transition-[border-color,box-shadow] duration-200 ${
                      isSelected
                        ? "ring-2 ring-[#24211D]/30"
                        : "hover:border-[rgba(38,33,27,0.24)]"
                    }`}
                  >
                    {/* Bottom liquid-fill band showing completed share */}
                    {doneRatio > 0 && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 z-0 motion-safe:transition-[height] duration-300 ease-out"
                        style={{
                          height: `${Math.max(14, doneRatio)}%`,
                          backgroundColor: tone.fill,
                        }}
                      />
                    )}

                    {/* Sibling click target opens the 80% Volunteer Dossier Modal */}
                    <button
                      type="button"
                      onClick={() => void openDossier(v.id)}
                      aria-label={`Open dossier for ${v.name}`}
                      className="absolute inset-0 z-[1] cursor-pointer rounded-[20px] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#2C4768]"
                    />

                    <div className="pointer-events-none relative z-10 flex items-start justify-between gap-2">
                      <span
                        className="grid size-10 shrink-0 place-items-center rounded-full border bg-white/80 font-mono text-xs font-bold"
                        style={{ borderColor: tone.border, color: tone.ink }}
                      >
                        {initialsOf(v.name)}
                      </span>

                      <span
                        className="rounded-full border bg-white/80 px-2.5 py-0.5 text-[10px] font-semibold"
                        style={{
                          borderColor: v.isFreeToday ? "#B2CCB9" : tone.border,
                          color: v.isFreeToday ? "#1F4430" : tone.ink,
                        }}
                      >
                        {v.isFreeToday ? "Free today" : v.isFreeThisWeek ? "This week" : "Quiet"}
                      </span>
                    </div>

                    <div className="pointer-events-none relative z-10 space-y-1.5 pt-3">
                      <div className="font-serif text-[19px] font-semibold leading-snug text-[#24211D] truncate">
                        {v.name}
                      </div>

                      <div className="flex items-center gap-1.5 whitespace-nowrap">
                        <Phone size={12} aria-hidden="true" className="shrink-0 opacity-75" />
                        <span className="font-mono text-[13px] font-semibold tabular-nums text-[#24211D]">
                          {v.phone || "No phone"}
                        </span>
                        {v.phone && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyValue(`card-${v.id}`, v.phone);
                            }}
                            aria-label={`Copy phone number for ${v.name}`}
                            className="pointer-events-auto grid size-6 shrink-0 place-items-center rounded-full bg-white/75 hover:bg-white cursor-pointer"
                          >
                            {copiedKey === `card-${v.id}` ? (
                              <Check size={11} className="text-[#1F4430]" />
                            ) : (
                              <Copy size={11} />
                            )}
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span
                          className="rounded-full border bg-white/75 px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums"
                          style={{ borderColor: tone.border, color: tone.ink }}
                        >
                          {v.assignedCount} assigned
                        </span>
                        <span
                          className="rounded-full border bg-white/75 px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums"
                          style={{ borderColor: tone.border, color: tone.ink }}
                        >
                          {v.completedCount} done
                        </span>
                        <span className="ml-auto font-mono text-[10px] font-semibold tabular-nums opacity-80">
                          {v.upcomingHours}h free
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SurfacePanel>

        {/* Right Side Box: Roster Pulse (fresh alternative to repeating VesselGauge) */}
        <aside className="space-y-4">
          <SurfacePanel
            title="Roster Pulse"
            subtitle={`${stats.assigned + stats.completed} of ~${stats.totalCapacity} call slots filled`}
            className="space-y-4"
          >
            <div className="space-y-2">
              <div className="h-3 w-full overflow-hidden rounded-full border border-[rgba(38,33,27,0.08)] bg-[#FDFCF9] flex">
                {completedPct > 0 && (
                  <div
                    className="h-full bg-[#609571] motion-safe:transition-all duration-300"
                    style={{ width: `${completedPct}%` }}
                  />
                )}
                {assignedPct > 0 && (
                  <div
                    className="h-full bg-[#5B92C4] motion-safe:transition-all duration-300"
                    style={{ width: `${assignedPct}%` }}
                  />
                )}
              </div>
              <div className="flex items-center justify-between text-[11px] font-medium text-[#5C564E] tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-[#609571]" />
                  {stats.completed} done
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-[#5B92C4]" />
                  {stats.assigned} assigned
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              {[
                { label: "Total", value: stats.total, bg: "#FDFCF9" },
                { label: "Today", value: stats.freeToday, bg: "#EEF7F1" },
                { label: "Hours", value: `${stats.totalHours}h`, bg: "#FDF7E3" },
              ].map((tile) => (
                <div
                  key={tile.label}
                  style={{ backgroundColor: tile.bg }}
                  className="rounded-[14px] border border-[rgba(38,33,27,0.08)] px-2.5 py-2.5 text-center"
                >
                  <div className="font-mono text-[16px] font-semibold text-[#24211D] tabular-nums leading-none">
                    {tile.value}
                  </div>
                  <div className="mt-1 text-[10px] font-medium text-[#6B655D]">{tile.label}</div>
                </div>
              ))}
            </div>

            <div className="border-t border-[rgba(38,33,27,0.08)] pt-3.5 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-serif text-[16px] font-semibold text-[#24211D]">
                  Ready for calls
                </h3>
                <span className="font-mono text-[10px] font-medium text-[#6B655D] tabular-nums">
                  {readyForCalls.length} open
                </span>
              </div>

              {readyForCalls.length === 0 ? (
                <p className="rounded-[14px] border border-dashed border-[rgba(38,33,27,0.14)] px-3 py-2.5 text-xs text-[#6B655D]">
                  Every available volunteer has at least one assigned call.
                </p>
              ) : (
                <div className="space-y-2">
                  {readyForCalls.map((v) => {
                    const tone = SLOT_TONES[v.color] ?? SLOT_TONES.blue;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => void openDossier(v.id)}
                        className="flex w-full items-center justify-between gap-2 rounded-[14px] border border-[rgba(38,33,27,0.08)] bg-[#FDFCF9] px-3 py-2 text-left hover:border-[rgba(38,33,27,0.2)] cursor-pointer motion-safe:transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="size-2 shrink-0 rounded-full"
                            style={{ backgroundColor: tone.dot }}
                          />
                          <span className="font-serif text-sm font-semibold text-[#24211D] truncate">
                            {v.name}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] font-medium text-[#5C564E] tabular-nums">
                          {v.upcomingHours}h
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </SurfacePanel>
        </aside>
      </div>

      {/* ~80% Centered Editorial Volunteer Dossier Modal */}
      {activeId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#24211D]/25 p-3 sm:p-6 backdrop-blur-[2px]"
          onClick={() => setActiveId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={dossier ? `${dossier.volunteer.name} volunteer dossier` : "Volunteer dossier"}
            onClick={(e) => e.stopPropagation()}
            className="flex h-[min(84vh,780px)] w-[min(92vw,1120px)] flex-col overflow-hidden rounded-[24px] border border-[rgba(38,33,27,0.12)] bg-[#FAF8F3]"
          >
            {dossierLoading ? (
              <div className="flex flex-1 items-center justify-center text-sm text-[#6B655D]">
                Loading volunteer profile…
              </div>
            ) : dossierError || !dossier ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
                <p className="text-sm font-medium text-[#6E2E1C]">
                  {dossierError || "Volunteer not found."}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveId(null)}
                  className="rounded-full border border-[rgba(38,33,27,0.12)] bg-white px-4 py-2 text-xs font-medium text-[#24211D] cursor-pointer"
                >
                  Close
                </button>
              </div>
            ) : (
              <>
                {/* Modal Editorial Header */}
                <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] px-6 py-5 shrink-0">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span
                      className="grid size-13 shrink-0 place-items-center rounded-full border font-mono text-sm font-bold"
                      style={{
                        backgroundColor: dossierTone.bg,
                        borderColor: dossierTone.border,
                        color: dossierTone.ink,
                      }}
                    >
                      {initialsOf(dossier.volunteer.name)}
                    </span>
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-serif text-[28px] font-semibold leading-none tracking-tight text-[#24211D]">
                          {dossier.volunteer.name}
                        </h2>
                        <span
                          className="rounded-full border px-2.5 py-0.5 text-[10px] font-semibold"
                          style={
                            dossier.volunteer.isFreeToday
                              ? { backgroundColor: "#EEF7F1", borderColor: "#B2CCB9", color: "#1F4430" }
                              : { backgroundColor: dossierTone.bg, borderColor: dossierTone.border, color: dossierTone.ink }
                          }
                        >
                          {dossier.volunteer.isFreeToday
                            ? "Free today"
                            : dossier.volunteer.isFreeThisWeek
                              ? "Available this week"
                              : "No upcoming slots"}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => copyValue("modal-phone", dossier.volunteer.phone)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(38,33,27,0.09)] bg-white/85 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#24211D] hover:bg-white cursor-pointer tabular-nums"
                        >
                          <Phone size={11} className="text-[#5C564E]" />
                          {dossier.volunteer.phone}
                          {copiedKey === "modal-phone" ? (
                            <Check size={11} className="text-[#1F4430]" />
                          ) : (
                            <Copy size={10} className="opacity-60" />
                          )}
                        </button>
                        {dossier.volunteer.email && (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(38,33,27,0.09)] bg-white/75 px-2.5 py-0.5 text-[11px] text-[#5C564E]">
                            <Mail size={11} />
                            {dossier.volunteer.email}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      href={buildCalendarHref(dossier.volunteer)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#FFC20E] px-4 py-2 text-xs font-semibold text-[#24211D] hover:bg-[#EAB000] motion-safe:transition-colors"
                    >
                      <CalendarDays size={14} />
                      View availability
                    </Link>
                    <button
                      type="button"
                      aria-label="Close volunteer dossier"
                      onClick={() => setActiveId(null)}
                      className="grid size-9 place-items-center rounded-full border border-[rgba(38,33,27,0.12)] bg-white/80 text-[#24211D] hover:bg-white cursor-pointer motion-safe:transition-colors"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </header>

                {/* 4-Tile KPI Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-b border-[rgba(38,33,27,0.08)] bg-[#FDFCF9] px-6 py-4 shrink-0">
                  {[
                    {
                      label: "Assigned",
                      value: dossier.volunteer.assignedCount,
                      sub: "open calls",
                      bg: "#F2F7FD",
                      border: "#C8D8EB",
                      ink: "#1E3A5F",
                    },
                    {
                      label: "Completed",
                      value: dossier.volunteer.completedCount,
                      sub: "verified calls",
                      bg: "#EEF7F1",
                      border: "#B2CCB9",
                      ink: "#1F4430",
                    },
                    {
                      label: "Total handled",
                      value: dossier.volunteer.totalHandled,
                      sub: `${dossier.volunteer.commentCount} comments`,
                      bg: "#F3F0FA",
                      border: "#BCB5DA",
                      ink: "#3A2F63",
                    },
                  ].map((kpi) => (
                    <div
                      key={kpi.label}
                      style={{ backgroundColor: kpi.bg, borderColor: kpi.border, color: kpi.ink }}
                      className="rounded-[18px] border px-4 py-3"
                    >
                      <div className="text-[11px] font-medium opacity-80">{kpi.label}</div>
                      <div className="mt-1 font-mono text-[22px] font-semibold leading-none tabular-nums">
                        {kpi.value}
                      </div>
                      <div className="mt-1 text-[10px] font-medium opacity-75">{kpi.sub}</div>
                    </div>
                  ))}

                  <Link
                    href={buildCalendarHref(dossier.volunteer)}
                    style={{
                      backgroundColor: dossierTone.bg,
                      borderColor: dossierTone.border,
                      color: dossierTone.ink,
                    }}
                    className="group rounded-[18px] border px-4 py-3 hover:border-[rgba(38,33,27,0.28)] motion-safe:transition-colors"
                  >
                    <div className="flex items-center justify-between text-[11px] font-medium opacity-80">
                      <span>Availability</span>
                      <ExternalLink size={11} className="opacity-70" />
                    </div>
                    <div className="mt-1 font-mono text-[22px] font-semibold leading-none tabular-nums">
                      {dossier.volunteer.upcomingHours}h
                    </div>
                    <div className="mt-1 text-[10px] font-medium opacity-80">
                      ~{dossier.volunteer.estimatedCapacity} calls · Open calendar
                    </div>
                  </Link>
                </div>

                {/* 2-Column Reading & Comments Body */}
                <div className="grid flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] overflow-hidden bg-[#FDFCF9]">
                  {/* Left Column: Assigned / Handled / Availability Tabs */}
                  <div className="flex flex-col overflow-hidden lg:border-r border-[rgba(38,33,27,0.08)]">
                    <div className="flex items-center justify-between gap-2 px-6 pt-4 pb-3 shrink-0">
                      <div
                        role="tablist"
                        aria-label="Volunteer workload tabs"
                        className="inline-flex items-center gap-1 rounded-full border border-[rgba(38,33,27,0.09)] bg-[#FAF8F3] p-1"
                      >
                        {(
                          [
                            { id: "assigned", label: "Assigned", count: dossier.assignedApps.length },
                            { id: "handled", label: "Handled so far", count: dossier.handledApps.length },
                            { id: "availability", label: "Slots", count: dossier.slots.length },
                          ] as const
                        ).map((t) => {
                          const active = dossierTab === t.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              role="tab"
                              aria-selected={active}
                              onClick={() => setDossierTab(t.id)}
                              className={`rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer motion-safe:transition-colors ${
                                active
                                  ? "bg-[#24211D] text-[#FFC20E]"
                                  : "text-[#5C564E] hover:bg-white/70 hover:text-[#24211D]"
                              }`}
                            >
                              {t.label}{" "}
                              <span className="font-mono text-[11px] tabular-nums opacity-85">
                                {t.count}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto px-6 pb-6 space-y-2.5">
                      {dossierTab === "assigned" &&
                        (dossier.assignedApps.length === 0 ? (
                          <div className="rounded-[20px] border border-dashed border-[rgba(38,33,27,0.16)] bg-[#FAF8F3]/60 px-4 py-8 text-center text-xs text-[#6B655D]">
                            No open calls currently assigned to {dossier.volunteer.name}.
                          </div>
                        ) : (
                          dossier.assignedApps.map(({ assignment, slot, applicant }) => {
                            const gender = classifyGender(applicant?.gender);
                            const cardTone =
                              gender === "girl"
                                ? { bg: "#FCF1F5", border: "#E7C5D3", ink: "#5E1F3A" }
                                : gender === "boy"
                                  ? { bg: "#F2F7FD", border: "#C8D8EB", ink: "#1E3A5F" }
                                  : { bg: "#F7F4EE", border: "#D8CEBE", ink: "#4A3F31" };
                            return (
                              <Link
                                key={assignment.id}
                                href={`/applications/${encodeURIComponent(assignment.applicationId)}?from=tv-admin`}
                                style={{
                                  backgroundColor: cardTone.bg,
                                  borderColor: cardTone.border,
                                  color: cardTone.ink,
                                }}
                                className="flex items-center justify-between gap-3 rounded-[18px] border p-3.5 hover:border-[rgba(38,33,27,0.24)] motion-safe:transition-colors"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <StudentAvatar gender={gender} className="h-12 w-10 shrink-0" />
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="font-serif text-[16px] font-semibold leading-tight text-[#24211D] truncate">
                                      {applicant?.full_name ?? `Applicant #${assignment.applicationId}`}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-medium">
                                      <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#24211D] tabular-nums">
                                        <Phone size={10} className="opacity-75" />
                                        {applicant?.mobile ?? "No phone"}
                                      </span>
                                      {applicant?.district && (
                                        <span className="inline-flex items-center gap-0.5 opacity-80">
                                          <MapPin size={10} />
                                          {applicant.district}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                                <div className="shrink-0 text-right space-y-1">
                                  <span className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-0.5 text-[10px] font-semibold text-[#24211D]">
                                    <Clock3 size={10} />
                                    {slot
                                      ? `${formatDayShort(slot.date).day} ${formatDayShort(slot.date).month} · ${formatTimeShort(slot.startTime)}`
                                      : "Scheduled"}
                                  </span>
                                </div>
                              </Link>
                            );
                          })
                        ))}

                      {dossierTab === "handled" &&
                        (dossier.handledApps.length === 0 ? (
                          <div className="rounded-[20px] border border-dashed border-[rgba(38,33,27,0.16)] bg-[#FAF8F3]/60 px-4 py-8 text-center text-xs text-[#6B655D]">
                            No completed calls logged yet.
                          </div>
                        ) : (
                          dossier.handledApps.map(({ assignment, slot, applicant }) => {
                            const gender = classifyGender(applicant?.gender);
                            const isDone = assignment.status === "completed";
                            return (
                              <Link
                                key={assignment.id}
                                href={`/applications/${encodeURIComponent(assignment.applicationId)}?from=tv-admin`}
                                className="flex items-center justify-between gap-3 rounded-[18px] border border-[#B2CCB9] bg-[#EEF7F1] p-3.5 hover:border-[#7CA688] motion-safe:transition-colors"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <StudentAvatar gender={gender} className="h-12 w-10 shrink-0" />
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="font-serif text-[16px] font-semibold leading-tight text-[#24211D] truncate">
                                      {applicant?.full_name ?? `Applicant #${assignment.applicationId}`}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-x-2.5 text-[11px] text-[#1F4430]">
                                      <span className="font-mono font-semibold tabular-nums">
                                        {applicant?.mobile ?? "No phone"}
                                      </span>
                                      {slot && (
                                        <span className="font-mono opacity-80">
                                          {formatDayShort(slot.date).day} {formatDayShort(slot.date).month}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/85 px-2.5 py-1 text-[10px] font-semibold text-[#1F4430]">
                                  <UserCheck size={11} />
                                  {isDone ? "Completed" : "Follow-up"}
                                </span>
                              </Link>
                            );
                          })
                        ))}

                      {dossierTab === "availability" && (
                        <div className="space-y-2.5">
                          {dossier.slots.length === 0 ? (
                            <div className="rounded-[20px] border border-dashed border-[rgba(38,33,27,0.16)] bg-[#FAF8F3]/60 px-4 py-8 text-center text-xs text-[#6B655D]">
                              No availability slots submitted yet.
                            </div>
                          ) : (
                            dossier.slots.map((slot) => {
                              const d = formatDayShort(slot.date);
                              const pct = Math.min(100, Math.round((slot.assignedCount / Math.max(1, slot.capacity)) * 100));
                              return (
                                <div
                                  key={slot.id}
                                  style={{
                                    backgroundColor: dossierTone.bg,
                                    borderColor: dossierTone.border,
                                    color: dossierTone.ink,
                                  }}
                                  className="rounded-[18px] border p-3.5 space-y-2"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div>
                                      <div className="font-serif text-[15px] font-semibold text-[#24211D]">
                                        {d.weekday}, {d.day} {d.month}
                                      </div>
                                      <div className="font-mono text-xs opacity-85 tabular-nums">
                                        {formatTimeShort(slot.startTime)} – {formatTimeShort(slot.endTime)}
                                      </div>
                                    </div>
                                    <span className="rounded-full bg-white/80 px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums">
                                      {slot.assignedCount}/{slot.capacity} calls
                                    </span>
                                  </div>
                                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/60">
                                    <div
                                      className="h-full rounded-full"
                                      style={{ width: `${pct}%`, backgroundColor: dossierTone.dot }}
                                    />
                                  </div>
                                </div>
                              );
                            })
                          )}
                          <Link
                            href={buildCalendarHref(dossier.volunteer)}
                            className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[rgba(38,33,27,0.14)] bg-[#FAF8F3] px-4 py-2.5 text-xs font-semibold text-[#24211D] hover:bg-white motion-safe:transition-colors"
                          >
                            <CalendarDays size={14} />
                            Open only {dossier.volunteer.name}&apos;s calendar view
                          </Link>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Column: Volunteer Comments & Notes Feed */}
                  <div className="flex flex-col overflow-hidden bg-[#FAF8F3]/55">
                    <div className="flex items-baseline justify-between gap-2 border-b border-[rgba(38,33,27,0.08)] px-5 py-4 shrink-0">
                      <h3 className="flex items-center gap-2 font-serif text-[20px] font-semibold leading-none text-[#24211D]">
                        <MessageSquareText size={16} className="text-[#5C564E]" />
                        Comments
                      </h3>
                      <span className="font-mono text-[11px] font-medium text-[#6B655D] tabular-nums">
                        {dossier.comments.length} note{dossier.comments.length === 1 ? "" : "s"}
                      </span>
                    </div>

                    <div className="flex-1 overflow-y-auto px-5 py-4 space-y-2.5">
                      {dossier.comments.length === 0 ? (
                        <p className="rounded-[18px] border border-dashed border-[rgba(38,33,27,0.15)] bg-white/50 px-4 py-6 text-center text-xs text-[#6B655D]">
                          No comments recorded yet. Add call notes below.
                        </p>
                      ) : (
                        dossier.comments.map((c) => {
                          const meta = COMMENT_TAG_META[c.tag] ?? COMMENT_TAG_META.note;
                          return (
                            <article
                              key={c.id}
                              className="rounded-[16px] border border-[rgba(38,33,27,0.08)] bg-white p-3.5 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span
                                  className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                                  style={{
                                    backgroundColor: meta.bg,
                                    borderColor: meta.border,
                                    color: meta.ink,
                                  }}
                                >
                                  {meta.label}
                                </span>
                                {c.applicationId ? (
                                  <Link
                                    href={`/applications/${encodeURIComponent(c.applicationId)}?from=tv-admin`}
                                    className="rounded-full bg-[#FDF7E3] border border-[#E5CD84] px-2 py-0.5 text-[10px] font-semibold text-[#4F3700] hover:opacity-85 truncate max-w-[175px]"
                                  >
                                    #{c.applicationId} · {c.applicantName}
                                  </Link>
                                ) : (
                                  <span className="text-[10px] font-medium text-[#6B655D]">
                                    General note
                                  </span>
                                )}
                              </div>
                              <p className="text-xs leading-relaxed text-[#24211D]">{c.body}</p>
                              <div className="flex items-center justify-between text-[10px] text-[#6B655D]">
                                <span>{c.createdBy}</span>
                                <span className="font-mono tabular-nums">{formatTimestamp(c.createdAt)}</span>
                              </div>
                            </article>
                          );
                        })
                      )}
                    </div>

                    {/* Inline Comment Composer */}
                    <div className="border-t border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] p-4 space-y-2 shrink-0">
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          aria-label="Link comment to applicant"
                          value={commentAppId}
                          onChange={(e) => setCommentAppId(e.target.value)}
                          className="rounded-[10px] border border-[rgba(38,33,27,0.12)] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#24211D]"
                        >
                          <option value="">General note</option>
                          {dossier.availableApplicants.map((app) => (
                            <option key={app.id} value={app.id}>
                              #{app.id} · {app.full_name ?? "Applicant"}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Comment tag"
                          value={commentTag}
                          onChange={(e) => setCommentTag(e.target.value as VolunteerCommentTag)}
                          className="rounded-[10px] border border-[rgba(38,33,27,0.12)] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#24211D]"
                        >
                          {Object.entries(COMMENT_TAG_META).map(([key, meta]) => (
                            <option key={key} value={key}>
                              {meta.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <textarea
                        rows={2}
                        value={commentBody}
                        onChange={(e) => setCommentBody(e.target.value)}
                        placeholder="Add volunteer call note or feedback…"
                        className="w-full rounded-[12px] border border-[rgba(38,33,27,0.12)] bg-white px-3 py-2 text-xs text-[#24211D] placeholder:text-[#6B655D]"
                      />
                      {commentError && (
                        <p role="alert" className="text-[11px] font-medium text-[#6E2E1C]">
                          {commentError}
                        </p>
                      )}
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={postingComment}
                          onClick={() => void submitComment()}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#24211D] px-4 py-1.5 text-[11px] font-semibold text-[#FFC20E] hover:opacity-90 cursor-pointer disabled:opacity-50 motion-safe:transition-opacity"
                        >
                          <Send size={12} />
                          {postingComment ? "Posting…" : "Post note"}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
