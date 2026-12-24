"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Clock3,
  Copy,
  Flag,
  Map as MapIcon,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import DashboardLogin from "@/components/DashboardLogin";
import ApplicantCard, { classifyGender } from "@/components/ApplicantCard";
import { PASTEL_PALETTE, type PastelTone } from "@/components/ui";
import { clearAdminSession, readAdminSession, saveAdminSession } from "@/lib/auth/session";
import type { DashboardRole } from "@/lib/auth/roles";
import type { Application } from "@/app/dashboard/data";
import { formatTimeShort } from "@/lib/tv/schedule";
import {
  buildDistrictRollups,
  rankVolunteers,
  sortAndFilterDistricts,
  type PvStatus,
  type PvVolunteer,
} from "@/lib/pv/summary";
import { seedPvMeta, type PvMeta } from "@/lib/pv/mockData";
import { PV_NAV } from "../nav";
import type { PvAvailabilitySlot } from "../PvAvailabilityCalendar";
import PvResultDialog from "../PvResultDialog";
import DistrictPicker from "./DistrictPicker";

type StudentTab = "all" | PvStatus;

const VOL_TONES: PastelTone[] = ["lavender", "sage", "sky", "honey", "apricot", "rose"];

interface PvAssignmentRow {
  applicationId: string;
  status: PvStatus;
  volunteerId: string;
  volunteerName: string;
}

interface TvVerificationRaw {
  applicationId: string;
  volunteerName?: string;
  comments?: string;
  items?: Array<{ key: string; state: "verified" | "doubtful" | "mismatch"; note?: string }>;
}

interface PvDashboardPayload {
  role?: DashboardRole;
  source?: "json_server" | "disk_fallback";
  districts: string[];
  volunteers: PvVolunteer[];
  assignments: PvAssignmentRow[];
  availabilitySlots?: PvAvailabilitySlot[];
  teleVerifications?: TvVerificationRaw[];
  applications: Application[];
}

function shortDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

function VolunteerSquareCard({
  vol,
  rank,
  tone,
  selected,
  assignedHere,
  nextSlotLabel,
  actionLabel,
  onClick,
}: {
  vol: PvVolunteer;
  rank: number;
  tone: PastelTone;
  selected?: boolean;
  assignedHere?: number;
  nextSlotLabel?: string;
  actionLabel?: string;
  onClick: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const swatch = PASTEL_PALETTE[tone];
  const initials = vol.name
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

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
    <div
      style={{
        backgroundColor: swatch.bg,
        borderColor: selected ? swatch.ink : swatch.softRing,
        color: swatch.ink,
      }}
      className={`group relative flex min-h-[178px] flex-col justify-between overflow-hidden rounded-[20px] border p-4 hover:shadow-md motion-safe:transition-shadow ${
        selected ? "ring-2 ring-[#24211D]/30" : ""
      }`}
    >
      <button
        type="button"
        onClick={onClick}
        aria-pressed={actionLabel ? undefined : selected}
        aria-label={actionLabel ? `${actionLabel} ${vol.name}` : `Filter students by ${vol.name}`}
        className="absolute inset-0 z-0 cursor-pointer rounded-[20px] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#2C4768]"
      />

      {/* Top row: rank + PV count badge left, square-rounded avatar right */}
      <div className="pointer-events-none relative z-10 flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="grid size-7 place-items-center rounded-full bg-white/85 font-mono text-[11px] font-semibold text-[#24211D] tabular-nums">
            #{rank}
          </span>
          <span className="rounded-full bg-white/85 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#1F4430] tabular-nums">
            {vol.pvCount} PV
          </span>
        </div>
        <span
          className="grid size-12 shrink-0 place-items-center rounded-[14px] border font-serif text-base font-semibold"
          style={{ backgroundColor: swatch.fill, borderColor: swatch.softRing, color: swatch.ink }}
        >
          {initials}
        </span>
      </div>

      {/* Bottom full-width content matching ApplicantCard */}
      <div className="pointer-events-none relative z-10 w-full min-w-0 space-y-1.5 pt-2.5">
        <div className="line-clamp-2 font-serif text-[17px] font-semibold leading-snug text-[#24211D]">
          {vol.name}
        </div>
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <Phone size={12} aria-hidden="true" className="shrink-0 opacity-80" />
          <span className="font-mono text-[13px] font-semibold tabular-nums text-[#24211D]">
            {vol.phone}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void copyPhone();
            }}
            aria-label={`Copy phone for ${vol.name}`}
            className="pointer-events-auto grid size-6 shrink-0 place-items-center rounded-full bg-white/70 hover:bg-white cursor-pointer"
          >
            {copied ? <Check size={11} className="text-[#244B34]" /> : <Copy size={11} />}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-medium">
          <span className="inline-flex max-w-[130px] items-center gap-0.5 truncate opacity-85">
            <MapPin size={11} aria-hidden="true" className="shrink-0" />
            <span className="truncate">{vol.district}</span>
          </span>
          <span className="rounded-full bg-white/85 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#24211D] tabular-nums">
            {actionLabel ?? `${assignedHere ?? vol.assignedCount} assigned`}
          </span>
        </div>
        {nextSlotLabel && (
          <div className="flex items-center gap-1 truncate pt-0.5 font-mono text-[10px] opacity-80">
            <CalendarDays size={10} aria-hidden="true" className="shrink-0" />
            <span className="truncate">{nextSlotLabel}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function AssignVolunteerModal({
  app,
  currentVolunteerId,
  volunteers,
  slotsByVol,
  onAssign,
  onClose,
}: {
  app: Application;
  currentVolunteerId: string;
  volunteers: PvVolunteer[];
  slotsByVol: Map<string, PvAvailabilitySlot[]>;
  onAssign: (volunteerId: string) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"district" | "all">("district");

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

  const districtRanked = useMemo(
    () => rankVolunteers(volunteers, scope === "district" ? app.district : null),
    [volunteers, scope, app.district],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    if (!q) return districtRanked;
    return districtRanked.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.district.toLowerCase().includes(q) ||
        (digits.length > 0 && v.phone.replace(/\D/g, "").includes(digits)),
    );
  }, [districtRanked, query]);

  return (
    <dialog
      ref={dialogRef}
      aria-label={`Assign volunteer for ${app.full_name || "applicant"}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-auto max-h-[85dvh] w-[min(94vw,900px)] overflow-hidden rounded-[24px] border border-black/10 bg-[#FDFCF9] text-[#24211D] backdrop:bg-[#24211D]/30 backdrop:backdrop-blur-sm"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex flex-wrap items-center gap-3 border-b border-[#E4DED4] bg-[#FAF8F3] px-5 py-3">
          <span aria-hidden="true" className="flex shrink-0 gap-1.5">
            <i className="size-3 rounded-full bg-[#E48572]" />
            <i className="size-3 rounded-full bg-[#EDBC51]" />
            <i className="size-3 rounded-full bg-[#7FB293]" />
          </span>
          <div className="mr-auto min-w-0">
            <h2 className="truncate font-serif text-lg font-semibold leading-tight text-[#24211D]">
              Assign Volunteer · {app.full_name || "Applicant"}
            </h2>
            <p className="text-xs text-[#6B655D]">
              {app.district} · Pick a volunteer card below
            </p>
          </div>
          {currentVolunteerId && (
            <button
              type="button"
              onClick={() => onAssign("")}
              className="rounded-full border border-[#E4B6A4] bg-[#FDF1EB] px-3 py-1 text-xs font-semibold text-[#6E2E1C] hover:bg-[#F3CFC1] cursor-pointer"
            >
              Unassign
            </button>
          )}
          <button
            type="button"
            aria-label="Close volunteer picker"
            onClick={onClose}
            className="grid size-8 shrink-0 place-items-center rounded-full border border-black/10 bg-white hover:bg-[#F7F4EE] cursor-pointer"
          >
            <X size={15} />
          </button>
        </header>

        <div className="flex flex-wrap items-center gap-2 border-b border-[rgba(38,33,27,0.08)] bg-[#FAF8F3]/60 px-5 py-2.5">
          <label className="relative flex items-center">
            <Search size={13} aria-hidden="true" className="pointer-events-none absolute left-3 text-[#6B655D]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search volunteer or phone…"
              className="h-8 w-56 rounded-full border border-[rgba(38,33,27,0.12)] bg-white pl-8 pr-3 text-xs text-[#24211D] placeholder:text-[#6B655D]"
            />
          </label>
          <div className="inline-flex rounded-full border border-[rgba(38,33,27,0.09)] bg-white p-0.5 text-[11px]">
            <button
              type="button"
              aria-pressed={scope === "district"}
              onClick={() => setScope("district")}
              className={`rounded-full px-3 py-1 font-medium cursor-pointer ${
                scope === "district" ? "bg-[#24211D] text-[#FFC20E]" : "text-[#5C564E] hover:text-[#24211D]"
              }`}
            >
              {app.district}
            </button>
            <button
              type="button"
              aria-pressed={scope === "all"}
              onClick={() => setScope("all")}
              className={`rounded-full px-3 py-1 font-medium cursor-pointer ${
                scope === "all" ? "bg-[#24211D] text-[#FFC20E]" : "text-[#5C564E] hover:text-[#24211D]"
              }`}
            >
              All districts
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {filtered.length === 0 ? (
            <div className="rounded-[20px] border border-[#E4B6A4] bg-[#FDF1EB] p-6 text-center text-xs text-[#6E2E1C]">
              No volunteers found in <strong>{scope === "district" ? app.district : "this search"}</strong>.
              {scope === "district" && (
                <button
                  type="button"
                  onClick={() => setScope("all")}
                  className="mx-auto mt-2 block rounded-full border border-[rgba(38,33,27,0.14)] bg-white px-3.5 py-1.5 font-semibold text-[#24211D] cursor-pointer"
                >
                  Show all districts
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((vol, idx) => {
                const nextSlot = (slotsByVol.get(vol.id) ?? [])[0];
                return (
                  <VolunteerSquareCard
                    key={vol.id}
                    vol={vol}
                    rank={idx + 1}
                    tone={VOL_TONES[idx % VOL_TONES.length]}
                    selected={vol.id === currentVolunteerId}
                    actionLabel={vol.id === currentVolunteerId ? "Assigned" : "Select"}
                    nextSlotLabel={
                      nextSlot
                        ? `${shortDate(nextSlot.date)} · ${formatTimeShort(nextSlot.startTime)}–${formatTimeShort(nextSlot.endTime)}`
                        : undefined
                    }
                    onClick={() => onAssign(vol.id)}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}

export default function PvDistrictsPage() {
  return (
    <Suspense fallback={<p role="status" className="p-6 text-sm text-[#6B655D]">Loading districts…</p>}>
      <PvDistrictsWorkspace />
    </Suspense>
  );
}

function PvDistrictsWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlDistrict = searchParams.get("district");

  const [data, setData] = useState<PvDashboardPayload>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [studentTab, setStudentTab] = useState<StudentTab>("all");
  const [studentQuery, setStudentQuery] = useState("");
  const [volQuery, setVolQuery] = useState("");
  const [filterVolId, setFilterVolId] = useState<string>("");
  const [activeAppId, setActiveAppId] = useState<string | null>(null);
  const [assigningAppId, setAssigningAppId] = useState<string | null>(null);
  const [sessionCreds, setSessionCreds] = useState<{ code: string; email: string }>({ code: "", email: "" });
  const codeRef = useRef("");
  const emailRef = useRef("");

  async function load(secret: string, email = emailRef.current) {
    setLoading(true);
    setError("");
    try {
      const headers: Record<string, string> = { Authorization: "Bearer " + secret };
      if (email) headers["X-Admin-Email"] = email;
      const response = await fetch("/api/pv/dashboard", { headers, cache: "no-store" });
      if ([400, 401, 403, 503].includes(response.status)) {
        clearAdminSession();
        setData(undefined);
        codeRef.current = "";
        setError("Invalid email or password.");
        return;
      }
      if (!response.ok) throw new Error();
      const result: PvDashboardPayload = await response.json();
      codeRef.current = secret;
      emailRef.current = email;
      setSessionCreds({ code: secret, email });
      saveAdminSession({ email, secret, role: result.role ?? "pv_admin" });
      setData(result);
    } catch {
      setError("Could not load district data.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const saved = readAdminSession();
    queueMicrotask(() => {
      if (saved && (saved.role === "pv_admin" || saved.role === "super_admin")) {
        void load(saved.secret, saved.email);
      }
    });
  }, []);

  const pvApps = useMemo(() => data?.applications ?? [], [data]);
  const volunteers = useMemo(() => data?.volunteers ?? [], [data]);
  const districts = useMemo(() => data?.districts ?? [], [data]);
  const slots = useMemo(() => data?.availabilitySlots ?? [], [data]);

  const metaById = useMemo(() => {
    const assignMap = new Map((data?.assignments ?? []).map((a) => [String(a.applicationId), a]));
    const tvMap = new Map((data?.teleVerifications ?? []).map((t) => [String(t.applicationId), t]));
    const map: Record<string, PvMeta> = {};

    for (const app of pvApps) {
      const base = seedPvMeta(app, volunteers);
      const asgn = assignMap.get(String(app.id));
      const tv = tvMap.get(String(app.id));
      const checklist = base.checklist.map((item) => {
        const live = tv?.items?.find((i) => i.key === item.key);
        return live ? { ...item, state: live.state, note: live.note ?? item.note } : item;
      });
      map[app.id] = {
        ...base,
        status: asgn?.status ?? base.status,
        volunteerId: asgn?.volunteerId ?? base.volunteerId,
        volunteerName: asgn?.volunteerName ?? base.volunteerName,
        tvVolunteer: tv?.volunteerName || base.tvVolunteer,
        tvNotes: tv?.comments?.trim() || base.tvNotes,
        checklist,
      };
    }
    return map;
  }, [data, pvApps, volunteers]);

  const rollups = useMemo(
    () =>
      buildDistrictRollups(
        districts,
        pvApps.map((app) => ({
          id: app.id,
          district: app.district,
          pvStatus: metaById[app.id]?.status ?? "pending",
          volunteerId: metaById[app.id]?.volunteerId,
          flagCount: metaById[app.id]?.tvFlags.length ?? 0,
        })),
        volunteers,
      ),
    [districts, pvApps, metaById, volunteers],
  );

  const selectedDistrict = useMemo(() => {
    if (urlDistrict !== null) return urlDistrict;
    const top = sortAndFilterDistricts(rollups, { sort: "urgent", activeOnly: true })[0];
    return top?.district ?? "Chennai";
  }, [urlDistrict, rollups]);

  function setDistrict(next: string) {
    setStudentTab("all");
    setFilterVolId("");
    setStudentQuery("");
    setVolQuery("");
    const params = new URLSearchParams();
    params.set("district", next);
    router.replace(`/pv-admin/districts?${params.toString()}`, { scroll: false });
  }

  const districtApps = useMemo(() => {
    const target = selectedDistrict.trim().toLowerCase();
    if (!target) return pvApps;
    return pvApps.filter((app) => (app.district || "").trim().toLowerCase() === target);
  }, [pvApps, selectedDistrict]);

  const counts = useMemo(() => {
    let pending = 0;
    let assigned = 0;
    let completed = 0;
    for (const app of districtApps) {
      const s = metaById[app.id]?.status ?? "pending";
      if (s === "completed") completed += 1;
      else if (s === "assigned") assigned += 1;
      else pending += 1;
    }
    return { all: districtApps.length, pending, assigned, completed };
  }, [districtApps, metaById]);

  const visibleStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");
    return districtApps.filter((app) => {
      const meta = metaById[app.id];
      if (studentTab !== "all" && meta.status !== studentTab) return false;
      if (filterVolId && meta.volunteerId !== filterVolId) return false;
      if (!q) return true;
      return (
        (app.full_name ?? "").toLowerCase().includes(q) ||
        (app.district ?? "").toLowerCase().includes(q) ||
        meta.volunteerName.toLowerCase().includes(q) ||
        (qDigits.length > 0 && (app.mobile ?? "").replace(/\D/g, "").includes(qDigits))
      );
    });
  }, [districtApps, metaById, studentTab, filterVolId, studentQuery]);

  const districtVolunteers = useMemo(
    () => rankVolunteers(volunteers, selectedDistrict || null),
    [volunteers, selectedDistrict],
  );

  const visibleVolunteers = useMemo(() => {
    const q = volQuery.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");
    if (!q) return districtVolunteers;
    return districtVolunteers.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.district.toLowerCase().includes(q) ||
        (qDigits.length > 0 && v.phone.replace(/\D/g, "").includes(qDigits)),
    );
  }, [districtVolunteers, volQuery]);

  const slotsByVol = useMemo(() => {
    const map = new Map<string, PvAvailabilitySlot[]>();
    for (const s of slots) {
      const list = map.get(s.volunteerId) ?? [];
      list.push(s);
      map.set(s.volunteerId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
    }
    return map;
  }, [slots]);

  const assignedCountByVol = useMemo(() => {
    const map = new Map<string, number>();
    for (const app of districtApps) {
      const id = metaById[app.id]?.volunteerId;
      if (id) map.set(id, (map.get(id) ?? 0) + 1);
    }
    return map;
  }, [districtApps, metaById]);

  const activeApp = activeAppId ? pvApps.find((a) => a.id === activeAppId) ?? null : null;
  const assigningApp = assigningAppId ? pvApps.find((a) => a.id === assigningAppId) ?? null : null;
  const filteredVol = filterVolId ? volunteers.find((v) => v.id === filterVolId) : null;

  async function saveAssignment(appId: string, nextStatus: PvStatus, volunteerId: string) {
    if (!codeRef.current) return;
    const vol = volunteers.find((v) => v.id === volunteerId);
    const headers: Record<string, string> = {
      Authorization: "Bearer " + codeRef.current,
      "Content-Type": "application/json",
    };
    if (emailRef.current) headers["X-Admin-Email"] = emailRef.current;

    const res = await fetch("/api/pv/assignments", {
      method: "POST",
      headers,
      body: JSON.stringify({
        applicationId: appId,
        status: nextStatus,
        volunteerId: nextStatus === "pending" ? "" : volunteerId,
        volunteerName: nextStatus === "pending" ? "" : (vol?.name ?? ""),
      }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Could not update assignment.");
      return;
    }
    setError("");
    await load(codeRef.current, emailRef.current);
  }

  function handleLogout() {
    clearAdminSession();
    codeRef.current = "";
    emailRef.current = "";
    setSessionCreds({ code: "", email: "" });
    setData(undefined);
    router.push("/dashboard");
  }

  if (!data) {
    return (
      <DashboardLogin
        loading={loading}
        error={error}
        onSubmit={(email, password) => void load(password, email)}
      />
    );
  }

  return (
    <AppShell
      title="Districts"
      roleLabel="PV Admin"
      navItems={PV_NAV}
      onLogout={handleLogout}
      hideHeader
    >
      {/* Compact single-row command bar */}
      <header className="flex flex-wrap items-center gap-2 rounded-[20px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] px-3.5 py-2.5">
        <button
          type="button"
          onClick={() => router.push("/pv-admin")}
          aria-label="Back to PV dashboard"
          className="grid size-8 shrink-0 place-items-center rounded-full border border-[rgba(38,33,27,0.1)] bg-white text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D] cursor-pointer"
        >
          <ArrowLeft size={15} />
        </button>

        <DistrictPicker
          rows={rollups}
          selectedDistrict={selectedDistrict}
          summaryCounts={{ ...counts, volunteers: districtVolunteers.length }}
          onSelect={setDistrict}
        />

        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] font-semibold tabular-nums lg:ml-1">
          <span className="rounded-full border border-[rgba(38,33,27,0.1)] bg-white px-2.5 py-1 text-[#24211D]">
            {counts.all} <span className="font-sans font-normal text-[#6B655D]">total</span>
          </span>
          <span className="rounded-full border border-[#E5CD84] bg-[#FDF7E3] px-2.5 py-1 text-[#4F3700]">
            {counts.pending} <span className="font-sans font-normal">pending</span>
          </span>
          <span className="rounded-full border border-[#C8D8EB] bg-[#F2F7FD] px-2.5 py-1 text-[#1E3A5F]">
            {counts.assigned} <span className="font-sans font-normal">assigned</span>
          </span>
          <span className="rounded-full border border-[#B2CCB9] bg-[#EEF7F1] px-2.5 py-1 text-[#1F4430]">
            {counts.completed} <span className="font-sans font-normal">done</span>
          </span>
          <span className="rounded-full border border-[#BCB5DA] bg-[#F3F0FA] px-2.5 py-1 text-[#3A2F63]">
            {districtVolunteers.length} <span className="font-sans font-normal">vol</span>
          </span>
        </div>

        <Link
          href={`/pv-admin/map?district=${encodeURIComponent(selectedDistrict || "Chennai")}`}
          className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-[#72A481] bg-[#DCEEE2] px-3.5 py-1.5 text-xs font-semibold text-[#1F4430] hover:bg-[#CDE5D4] cursor-pointer"
        >
          <MapIcon size={13} aria-hidden="true" />
          <span>Map View</span>
        </Link>

        <button
          type="button"
          disabled={loading}
          aria-label="Refresh district data"
          onClick={() => void load(codeRef.current)}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#FFC20E] px-3.5 py-1.5 text-xs font-semibold text-[#24211D] hover:bg-[#EAB000] cursor-pointer disabled:opacity-55"
        >
          <RefreshCw size={13} className={loading ? "motion-safe:animate-spin" : ""} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </header>

      {error && (
        <div role="alert" className="rounded-[16px] border border-[#E4B6A4] bg-[#FDF1EB] px-4 py-2 text-xs font-medium text-[#6E2E1C]">
          {error}
        </div>
      )}

      {/* 50 / 50 Split with matching square-rounded pastel cards */}
      <div className="grid grid-cols-1 gap-4 lg:h-[calc(100dvh-112px)] lg:grid-cols-2">
        {/* LEFT 50%: Students card grid */}
        <section className="flex min-h-[420px] flex-col overflow-hidden rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] lg:min-h-0">
          <div className="shrink-0 space-y-2.5 border-b border-[rgba(38,33,27,0.08)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <h1 className="font-serif text-[22px] font-semibold leading-none text-[#24211D]">
                  Students
                </h1>
                <span className="font-mono text-xs text-[#6B655D] tabular-nums">
                  {visibleStudents.length} of {counts.all}
                </span>
              </div>
              <label className="relative flex items-center">
                <Search size={13} aria-hidden="true" className="pointer-events-none absolute left-3 text-[#6B655D]" />
                <input
                  type="search"
                  value={studentQuery}
                  onChange={(e) => setStudentQuery(e.target.value)}
                  placeholder="Search student…"
                  aria-label="Search students in district"
                  className="h-8 w-40 sm:w-44 rounded-full border border-[rgba(38,33,27,0.1)] bg-white pl-8 pr-3 text-xs text-[#24211D] placeholder:text-[#6B655D]"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div
                role="tablist"
                aria-label="Filter students by status"
                className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[rgba(38,33,27,0.09)] bg-white p-0.5"
              >
                {(
                  [
                    { id: "all", label: "All", count: counts.all },
                    { id: "pending", label: "Pending", count: counts.pending },
                    { id: "assigned", label: "Assigned", count: counts.assigned },
                    { id: "completed", label: "Completed", count: counts.completed },
                  ] as const
                ).map((item) => {
                  const active = studentTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setStudentTab(item.id)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium cursor-pointer motion-safe:transition-colors ${
                        active
                          ? "bg-[#24211D] text-[#FFC20E]"
                          : "text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D]"
                      }`}
                    >
                      {item.label}{" "}
                      <span className="font-mono tabular-nums opacity-85">{item.count}</span>
                    </button>
                  );
                })}
              </div>

              {filteredVol && (
                <button
                  type="button"
                  onClick={() => setFilterVolId("")}
                  className="inline-flex items-center gap-1 rounded-full border border-[#BCB5DA] bg-[#F3F0FA] px-2.5 py-1 text-[11px] font-semibold text-[#3A2F63] cursor-pointer"
                >
                  {filteredVol.name}
                  <X size={11} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain p-4">
            {visibleStudents.length === 0 ? (
              <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-2 text-center text-xs text-[#6B655D]">
                <Users size={22} aria-hidden="true" className="opacity-60" />
                <p className="font-serif text-base font-semibold text-[#24211D]">No students match</p>
                <p>Switch status tab, clear search, or pick another district.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {visibleStudents.map((app) => {
                  const gender = classifyGender(app.gender);
                  const meta = metaById[app.id];
                  const isGirl = gender === "girl";
                  const badgeBg =
                    meta.status === "completed"
                      ? isGirl
                        ? "bg-[#7C2D4F] text-white"
                        : "bg-[#1E3A5F] text-white"
                      : meta.status === "assigned"
                        ? "bg-[#FFC20E] text-[#24211D]"
                        : "bg-white/85 text-[#5C564E] border border-[rgba(38,33,27,0.14)]";
                  const nextStatus: PvStatus =
                    meta.status === "pending" ? "assigned" : meta.status === "assigned" ? "completed" : "pending";

                  return (
                    <div key={app.id} className="relative">
                      <ApplicantCard
                        app={app}
                        completed={meta.status === "completed"}
                        isSelected={activeAppId === app.id}
                        detail={meta.volunteerName || undefined}
                        onOpen={() => setActiveAppId(app.id)}
                        status={
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (nextStatus === "assigned" && !meta.volunteerId) {
                                  setAssigningAppId(app.id);
                                  return;
                                }
                                void saveAssignment(
                                  app.id,
                                  nextStatus,
                                  nextStatus === "pending" ? "" : meta.volunteerId,
                                );
                              }}
                              title={`PV status: ${meta.status} — click to cycle`}
                              aria-label={`Toggle status for ${app.full_name || "applicant"}`}
                              className={`pointer-events-auto grid size-8 shrink-0 place-items-center rounded-full cursor-pointer motion-safe:transition-colors ${badgeBg}`}
                            >
                              {meta.status === "completed" ? (
                                <Check size={15} strokeWidth={2.5} />
                              ) : meta.status === "assigned" ? (
                                <UserCheck size={14} />
                              ) : (
                                <Clock3 size={14} />
                              )}
                            </button>
                            <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-[10px] font-semibold capitalize text-[#24211D]">
                              {meta.status}
                            </span>
                            {meta.tvFlags.length > 0 && (
                              <span className="inline-flex items-center gap-0.5 rounded-full border border-[#E5CD84] bg-[#FDF7E3] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#4F3700] tabular-nums">
                                <Flag size={9} aria-hidden="true" />
                                {meta.tvFlags.length}
                              </span>
                            )}
                          </>
                        }
                      />
                      {/* Assign / Reassign trigger anchored cleanly bottom-right */}
                      <button
                        type="button"
                        onClick={() => setAssigningAppId(app.id)}
                        className="absolute bottom-3.5 right-3.5 z-20 inline-flex items-center gap-1 rounded-full border border-[rgba(38,33,27,0.14)] bg-white/90 px-2.5 py-0.5 text-[10px] font-semibold text-[#24211D] hover:bg-[#FFC20E] hover:border-[#24211D]/20 cursor-pointer motion-safe:transition-colors"
                      >
                        <Plus size={10} aria-hidden="true" />
                        {meta.volunteerId ? "Change" : "Assign"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT 50%: Volunteers square pastel card grid */}
        <section className="flex min-h-[420px] flex-col overflow-hidden rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] lg:min-h-0">
          <div className="shrink-0 space-y-2 border-b border-[rgba(38,33,27,0.08)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <h2 className="font-serif text-[22px] font-semibold leading-none text-[#24211D]">
                  Volunteers
                </h2>
                <span className="font-mono text-xs text-[#6B655D] tabular-nums">
                  {visibleVolunteers.length} field vol
                </span>
              </div>
              <label className="relative flex items-center">
                <Search size={13} aria-hidden="true" className="pointer-events-none absolute left-3 text-[#6B655D]" />
                <input
                  type="search"
                  value={volQuery}
                  onChange={(e) => setVolQuery(e.target.value)}
                  placeholder="Search volunteer…"
                  aria-label="Search volunteers in district"
                  className="h-8 w-40 sm:w-44 rounded-full border border-[rgba(38,33,27,0.1)] bg-white pl-8 pr-3 text-xs text-[#24211D] placeholder:text-[#6B655D]"
                />
              </label>
            </div>
            <p className="text-[11px] text-[#6B655D]">
              Click a volunteer card to filter their students on the left. Click again to clear.
            </p>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain p-4">
            {visibleVolunteers.length === 0 ? (
              <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-2 rounded-[20px] border border-[#E4B6A4] bg-[#FDF1EB] p-6 text-center text-xs text-[#6E2E1C]">
                <Users size={22} aria-hidden="true" className="opacity-75" />
                <p className="font-serif text-base font-semibold">
                  No volunteers in {selectedDistrict || "this filter"}
                </p>
                <p>Click &ldquo;+ Assign&rdquo; on any student card to pick from another district.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {visibleVolunteers.map((vol, idx) => {
                  const volSlots = slotsByVol.get(vol.id) ?? [];
                  const nextSlot = volSlots[0];
                  return (
                    <VolunteerSquareCard
                      key={vol.id}
                      vol={vol}
                      rank={idx + 1}
                      tone={VOL_TONES[idx % VOL_TONES.length]}
                      selected={filterVolId === vol.id}
                      assignedHere={assignedCountByVol.get(vol.id) ?? 0}
                      nextSlotLabel={
                        nextSlot
                          ? `${shortDate(nextSlot.date)} · ${formatTimeShort(nextSlot.startTime)}–${formatTimeShort(nextSlot.endTime)}`
                          : undefined
                      }
                      onClick={() => setFilterVolId((prev) => (prev === vol.id ? "" : vol.id))}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {assigningApp && (
        <AssignVolunteerModal
          app={assigningApp}
          currentVolunteerId={metaById[assigningApp.id]?.volunteerId ?? ""}
          volunteers={volunteers}
          slotsByVol={slotsByVol}
          onAssign={(volId) => {
            const cur = metaById[assigningApp.id];
            setAssigningAppId(null);
            void saveAssignment(
              assigningApp.id,
              volId ? (cur?.status === "completed" ? "completed" : "assigned") : "pending",
              volId,
            );
          }}
          onClose={() => setAssigningAppId(null)}
        />
      )}

      {activeApp && metaById[activeApp.id] && (
        <PvResultDialog
          app={activeApp}
          meta={metaById[activeApp.id]}
          accessCode={sessionCreds.code || undefined}
          adminEmail={sessionCreds.email || undefined}
          onClose={() => setActiveAppId(null)}
        />
      )}
    </AppShell>
  );
}
