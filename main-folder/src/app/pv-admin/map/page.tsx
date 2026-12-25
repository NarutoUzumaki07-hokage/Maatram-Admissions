"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CalendarDays,
  Check,
  Copy,
  LayoutGrid,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Phone,
  RefreshCw,
  X,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import DashboardLogin from "@/components/DashboardLogin";
import { classifyGender } from "@/components/ApplicantCard";
import { StudentAvatar } from "@/app/tv-admin/StudentAvatar";
import { clearAdminSession, readAdminSession, saveAdminSession } from "@/lib/auth/session";
import type { DashboardRole } from "@/lib/auth/roles";
import type { Application } from "@/app/dashboard/data";
import { formatTimeShort } from "@/lib/tv/schedule";
import { buildDistrictRollups, type PvStatus, type PvVolunteer } from "@/lib/pv/summary";
import { seedPvMeta, type PvMeta } from "@/lib/pv/mockData";
import { getDistanceKm, getNearbyItems } from "@/lib/pv/geo";
import { PV_NAV } from "../nav";
import DistrictPicker from "../districts/DistrictPicker";
import PvAvailabilityCalendar, { type PvAvailabilitySlot } from "../PvAvailabilityCalendar";
import PvResultDialog from "../PvResultDialog";
import type { MapStudent, MapVolunteer } from "./PvDistrictMap";

const PvDistrictMap = dynamic(() => import("./PvDistrictMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] text-xs text-[#6B655D]">
      Loading district map…
    </div>
  ),
});

// shortcut: pinned to seeded mock week; switch to new Date() in IST when connected to live DB
const TODAY_ISO = "2026-12-22";
const TOMORROW_ISO = "2026-12-23";

interface CoordApp extends Application {
  lat: number;
  lng: number;
}

interface CoordVol extends PvVolunteer {
  lat: number;
  lng: number;
}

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

interface PvMapPayload {
  role?: DashboardRole;
  source?: "json_server" | "disk_fallback";
  district: string;
  districts: string[];
  applications: CoordApp[];
  volunteers: CoordVol[];
  assignments: PvAssignmentRow[];
  availabilitySlots?: PvAvailabilitySlot[];
  teleVerifications?: TvVerificationRaw[];
}

interface PvDashboardSummary {
  districts: string[];
  applications: Application[];
  volunteers: PvVolunteer[];
  assignments: PvAssignmentRow[];
}

export default function PvMapPage() {
  return (
    <Suspense fallback={<p role="status" className="p-6 text-sm text-[#6B655D]">Loading map…</p>}>
      <PvMapInner />
    </Suspense>
  );
}

function PvMapInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const district = searchParams.get("district") || "Madurai";

  const [data, setData] = useState<PvMapPayload>();
  const [summary, setSummary] = useState<PvDashboardSummary>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [selectedVolunteerId, setSelectedVolunteerId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<"assigned" | "nearby">("nearby");
  const [showAllDrawerCards, setShowAllDrawerCards] = useState(false);
  const [popupAppId, setPopupAppId] = useState<string | null>(null);
  const [availModalOpen, setAvailModalOpen] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null);
  const [sessionCreds, setSessionCreds] = useState<{ code: string; email: string }>({ code: "", email: "" });
  const codeRef = useRef("");
  const emailRef = useRef("");
  const availDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const node = availDialogRef.current;
    if (!availModalOpen || !node) return;
    node.showModal();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      node.close();
      document.body.style.overflow = prev;
    };
  }, [availModalOpen]);

  async function loadMap(
    secret: string,
    targetDistrict = district,
    email = emailRef.current,
    signal?: AbortSignal,
  ) {
    setLoading(true);
    setError("");
    try {
      const headers: Record<string, string> = { Authorization: "Bearer " + secret };
      if (email) headers["X-Admin-Email"] = email;

      const [mapRes, dashRes] = await Promise.all([
        fetch(`/api/pv/map?district=${encodeURIComponent(targetDistrict)}`, { headers, cache: "no-store", signal }),
        fetch("/api/pv/dashboard", { headers, cache: "no-store", signal }),
      ]);

      if (signal?.aborted) return;

      if ([400, 401, 403, 503].includes(mapRes.status)) {
        clearAdminSession();
        setData(undefined);
        codeRef.current = "";
        setError("Invalid email or password.");
        return;
      }
      if (!mapRes.ok) throw new Error();

      const mapPayload: PvMapPayload = await mapRes.json();
      if (dashRes.ok && !signal?.aborted) {
        setSummary((await dashRes.json()) as PvDashboardSummary);
      }

      if (signal?.aborted) return;
      codeRef.current = secret;
      emailRef.current = email;
      setSessionCreds({ code: secret, email });
      saveAdminSession({ email, secret, role: mapPayload.role ?? "pv_admin" });
      setData(mapPayload);
    } catch {
      if (!signal?.aborted) setError("Could not load map data for this district.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    const saved = readAdminSession();
    queueMicrotask(() => {
      if (!controller.signal.aborted && saved && (saved.role === "pv_admin" || saved.role === "super_admin")) {
        void loadMap(saved.secret, district, saved.email, controller.signal);
      }
    });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [district]);

  function changeDistrict(next: string) {
    const target = next || "Madurai";
    setSelectedStudentId(null);
    setSelectedVolunteerId(null);
    router.replace(`/pv-admin/map?district=${encodeURIComponent(target)}`, { scroll: false });
  }

  const metaById = useMemo(() => {
    const assignMap = new Map((data?.assignments ?? []).map((a) => [String(a.applicationId), a]));
    const tvMap = new Map((data?.teleVerifications ?? []).map((t) => [String(t.applicationId), t]));
    const map: Record<string, PvMeta> = {};

    for (const app of data?.applications ?? []) {
      const base = seedPvMeta(app, data?.volunteers ?? []);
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
  }, [data]);

  const mapStudents = useMemo<MapStudent[]>(
    () =>
      (data?.applications ?? []).map((app) => ({
        id: app.id,
        name: app.full_name || "Unnamed applicant",
        gender: classifyGender(app.gender),
        mobile: app.mobile || "",
        district: app.district,
        status: metaById[app.id]?.status ?? "pending",
        volunteerId: metaById[app.id]?.volunteerId ?? "",
        flagCount: metaById[app.id]?.tvFlags.length ?? 0,
        stream: app.preferred_stream ?? null,
        marks: app.reported_total ?? null,
        maxMarks: app.maximum_marks ?? 600,
        annualIncome: app.annual_family_income ?? null,
        lat: app.lat,
        lng: app.lng,
      })),
    [data, metaById],
  );

  const mapVolunteers = useMemo<MapVolunteer[]>(
    () =>
      (data?.volunteers ?? []).map((v) => ({
        id: v.id,
        name: v.name,
        phone: v.phone,
        district: v.district,
        pvCount: v.pvCount,
        assignedCount: v.assignedCount,
        lat: v.lat,
        lng: v.lng,
      })),
    [data],
  );

  const districtRollups = useMemo(() => {
    const src = summary ?? {
      districts: data?.districts ?? [],
      applications: data?.applications ?? [],
      volunteers: data?.volunteers ?? [],
      assignments: data?.assignments ?? [],
    };
    const assignMap = new Map(src.assignments.map((a) => [String(a.applicationId), a]));
    return buildDistrictRollups(
      src.districts,
      src.applications.map((app) => ({
        id: app.id,
        district: app.district,
        pvStatus: assignMap.get(String(app.id))?.status ?? "pending",
        volunteerId: assignMap.get(String(app.id))?.volunteerId,
      })),
      src.volunteers,
    );
  }, [summary, data]);

  const selectedVolunteer = mapVolunteers.find((v) => v.id === selectedVolunteerId) ?? null;
  const popupApp = popupAppId
    ? (data?.applications ?? []).find((a) => a.id === popupAppId) ?? null
    : null;
  const panelOpen = Boolean(selectedVolunteer);

  const volunteerSlots = useMemo(() => {
    const all = data?.availabilitySlots ?? [];
    if (!selectedVolunteer) return [];
    return all.filter((s) => s.volunteerId === selectedVolunteer.id);
  }, [data, selectedVolunteer]);

  const todaySlot = volunteerSlots.find((s) => s.date === TODAY_ISO);
  const tomorrowSlot = volunteerSlots.find((s) => s.date === TOMORROW_ISO);

  const nearbyForVolunteer = useMemo(() => {
    if (!selectedVolunteer) return { displayList: [], usedFallback: false };
    return getNearbyItems(selectedVolunteer, mapStudents, 5.0, 6);
  }, [selectedVolunteer, mapStudents]);

  const assignedForVolunteer = useMemo(() => {
    if (!selectedVolunteer) return [];
    return mapStudents
      .filter((s) => s.volunteerId === selectedVolunteer.id)
      .map((item) => ({
        item,
        dist: getDistanceKm(selectedVolunteer.lat, selectedVolunteer.lng, item.lat, item.lng),
      }))
      .sort((a, b) => a.dist - b.dist);
  }, [selectedVolunteer, mapStudents]);

  const counts = useMemo(() => {
    let pending = 0;
    let assigned = 0;
    let completed = 0;
    for (const s of mapStudents) {
      if (s.status === "completed" || s.status === "selected") completed += 1;
      else if (s.status === "assigned") assigned += 1;
      else pending += 1;
    }
    return { all: mapStudents.length, pending, assigned, completed, volunteers: mapVolunteers.length };
  }, [mapStudents, mapVolunteers]);

  async function toggleSelectedStatus(appId: string) {
    if (!codeRef.current) return;
    const cur = metaById[appId];
    if (!cur) return;
    const nextStatus: PvStatus = cur.status === "selected" ? "completed" : "selected";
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
        volunteerId: cur.volunteerId,
        volunteerName: cur.volunteerName,
      }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Could not update selection.");
      return;
    }
    setError("");
    await loadMap(codeRef.current, district, emailRef.current);
  }

  async function assignVolunteer(appId: string, volunteerId: string) {
    if (!codeRef.current) return;
    const vol = mapVolunteers.find((v) => v.id === volunteerId);
    const cur = metaById[appId];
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
        status: volunteerId ? (cur?.status === "completed" ? "completed" : "assigned") : "pending",
        volunteerId,
        volunteerName: vol?.name ?? "",
      }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Could not update assignment.");
      return;
    }
    setError("");
    await loadMap(codeRef.current, district, emailRef.current);
  }

  function copyPhone(phone: string) {
    if (!phone) return;
    navigator.clipboard?.writeText(phone).catch(() => {});
    setCopiedPhone(phone);
    setTimeout(() => setCopiedPhone(null), 1500);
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
        onSubmit={(email, password) => void loadMap(password, district, email)}
      />
    );
  }

  const floatingControls = (
    <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-[rgba(38,33,27,0.12)] bg-[#FAF8F3]/95 p-1.5 shadow-sm backdrop-blur-sm">
      {/* Symbolic List / Map switcher indicating current view */}
      <div className="inline-flex shrink-0 items-center rounded-full border border-[rgba(38,33,27,0.1)] bg-white p-0.5">
        <Link
          href={`/pv-admin/districts?district=${encodeURIComponent(data.district)}`}
          aria-label="Switch to Districts list view"
          title="List view"
          className="grid size-7 place-items-center rounded-full text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D]"
        >
          <LayoutGrid size={13} />
        </Link>
        <span
          aria-current="page"
          title="Map view (active)"
          className="grid size-7 place-items-center rounded-full bg-[#24211D] text-[#FFC20E]"
        >
          <MapIcon size={13} />
        </span>
      </div>

      <DistrictPicker
        rows={districtRollups}
        selectedDistrict={data.district}
        summaryCounts={counts}
        onSelect={changeDistrict}
      />

      <button
        type="button"
        disabled={loading}
        aria-label="Refresh district map"
        title="Refresh"
        onClick={() => void loadMap(codeRef.current, data.district)}
        className="grid size-8 shrink-0 place-items-center rounded-full bg-[#FFC20E] text-[#24211D] hover:bg-[#EAB000] cursor-pointer disabled:opacity-55"
      >
        <RefreshCw size={13} className={loading ? "motion-safe:animate-spin" : ""} />
      </button>
    </div>
  );

  const activeList =
    drawerTab === "assigned" ? assignedForVolunteer : nearbyForVolunteer.displayList;
  const visibleDrawerCards = showAllDrawerCards ? activeList : activeList.slice(0, 4);

  return (
    <AppShell
      title="Map View"
      roleLabel="PV Admin"
      navItems={PV_NAV}
      onLogout={handleLogout}
      hideHeader
      fullBleed
    >
      <div className="relative flex h-full w-full flex-col gap-2.5 lg:flex-row">
        {error && (
          <div
            role="alert"
            className="absolute left-1/2 top-16 z-[1300] -translate-x-1/2 rounded-full border border-[#E4B6A4] bg-[#FDF1EB] px-4 py-1.5 text-xs font-medium text-[#6E2E1C] shadow-sm"
          >
            {error}
          </div>
        )}

        {/* Map: 100% width by default, 70% ONLY when a volunteer pin is clicked */}
        <div
          className={`min-w-0 ${
            panelOpen ? "h-[55%] lg:h-full lg:w-[70%] lg:flex-1" : "h-full w-full"
          }`}
        >
          <PvDistrictMap
            district={data.district}
            students={mapStudents}
            volunteers={mapVolunteers}
            selectedStudentId={selectedStudentId}
            selectedVolunteerId={selectedVolunteerId}
            panelOpen={panelOpen}
            topLeftSlot={floatingControls}
            onSelectStudent={(id) => setSelectedStudentId(id)}
            onSelectVolunteer={(id) => {
              setSelectedVolunteerId(id);
              if (id) {
                setDrawerTab("nearby");
                setShowAllDrawerCards(false);
              }
            }}
            onOpenStudentDetails={(id) => setPopupAppId(id)}
            onToggleSelectedStatus={(id) => void toggleSelectedStatus(id)}
            onClearSelection={() => {
              setSelectedStudentId(null);
              setSelectedVolunteerId(null);
            }}
          />
        </div>

        {/* 30% Side Volunteer Drawer — compact grid + collapsed Today/Tomorrow availability */}
        {selectedVolunteer && (
          <aside
            aria-label="Volunteer details"
            className="flex h-[45%] w-full shrink-0 flex-col overflow-hidden rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] lg:h-full lg:w-[30%] lg:min-w-[330px] lg:max-w-[420px]"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[rgba(38,33,27,0.08)] px-4 py-2.5">
              <div className="min-w-0">
                <h2 className="truncate font-serif text-[17px] font-semibold leading-tight text-[#24211D]">
                  {selectedVolunteer.name}
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#5C564E]">
                  <button
                    type="button"
                    onClick={() => copyPhone(selectedVolunteer.phone)}
                    className="inline-flex items-center gap-1 font-mono font-semibold text-[#24211D] tabular-nums cursor-pointer"
                  >
                    <Phone size={10} aria-hidden="true" />
                    {selectedVolunteer.phone}
                    {copiedPhone === selectedVolunteer.phone ? (
                      <Check size={10} className="text-[#1F4430]" />
                    ) : (
                      <Copy size={9} className="opacity-60" />
                    )}
                  </button>
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#EEF7F1] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1F4430] tabular-nums">
                    {selectedVolunteer.pvCount} PV
                  </span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close volunteer panel and return to 100% map"
                onClick={() => setSelectedVolunteerId(null)}
                className="grid size-8 shrink-0 place-items-center rounded-full border border-[rgba(38,33,27,0.12)] bg-white text-[#24211D] hover:bg-[#F7F4EE] cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5">
              {/* Fixed rounded container holding Nearby / Assigned Applicants (capped to 2 rows / 4 cards) */}
              <div className="space-y-2.5 rounded-[18px] border border-[rgba(38,33,27,0.09)] bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-serif text-[14px] font-semibold text-[#24211D]">
                    {drawerTab === "nearby" ? "Nearby Applicants" : "Assigned Applicants"}
                  </h3>
                  <div className="inline-flex rounded-full border border-[rgba(38,33,27,0.09)] bg-[#FAF8F3] p-0.5 text-[10px]">
                    <button
                      type="button"
                      aria-pressed={drawerTab === "nearby"}
                      onClick={() => {
                        setDrawerTab("nearby");
                        setShowAllDrawerCards(false);
                      }}
                      className={`rounded-full px-2.5 py-0.5 font-medium cursor-pointer ${
                        drawerTab === "nearby" ? "bg-[#24211D] text-[#FFC20E]" : "text-[#5C564E]"
                      }`}
                    >
                      Nearby ({nearbyForVolunteer.displayList.length})
                    </button>
                    <button
                      type="button"
                      aria-pressed={drawerTab === "assigned"}
                      onClick={() => {
                        setDrawerTab("assigned");
                        setShowAllDrawerCards(false);
                      }}
                      className={`rounded-full px-2.5 py-0.5 font-medium cursor-pointer ${
                        drawerTab === "assigned" ? "bg-[#24211D] text-[#FFC20E]" : "text-[#5C564E]"
                      }`}
                    >
                      Assigned ({assignedForVolunteer.length})
                    </button>
                  </div>
                </div>

                {activeList.length === 0 ? (
                  <p className="rounded-[12px] bg-[#FAF8F3] p-3 text-center text-xs text-[#6B655D]">
                    No students in this list yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {visibleDrawerCards.map(({ item: st, dist }) => {
                      const isSelected = selectedStudentId === st.id;
                      const isAssignedToThisVol = st.volunteerId === selectedVolunteer.id;
                      const isAssignedOther = Boolean(st.volunteerId && !isAssignedToThisVol);

                      return (
                        <div
                          key={st.id}
                          className={`flex min-w-0 flex-col justify-between gap-2 rounded-[14px] border p-2.5 ${
                            isSelected
                              ? "border-[#1F4430] bg-[#DCEEE2]"
                              : st.gender === "girl"
                                ? "border-[#F3BBD5] bg-[#FFF0F7]"
                                : "border-[#BDD4F7] bg-[#EFF6FF]"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedStudentId(isSelected ? null : st.id)}
                            className="min-w-0 text-left cursor-pointer space-y-1"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <StudentAvatar gender={st.gender} className="h-8 w-7 shrink-0" />
                              <span
                                className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9.5px] font-bold tabular-nums ${
                                  dist <= 5
                                    ? "bg-[#DCFCE7] text-[#14532D]"
                                    : "bg-[#FFEDD5] text-[#9A3412]"
                                }`}
                              >
                                {dist} km
                              </span>
                            </div>
                            <div className="truncate font-serif text-[13px] font-semibold leading-tight text-[#24211D]">
                              {st.name}
                            </div>
                            <div className="truncate font-mono text-[9.5px] text-[#5C564E] tabular-nums">
                              {st.mobile || "No phone"}
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void assignVolunteer(
                                st.id,
                                isAssignedToThisVol ? "" : selectedVolunteer.id,
                              )
                            }
                            className={`w-full rounded-full px-2 py-1 text-[10px] font-semibold cursor-pointer motion-safe:transition-colors ${
                              isAssignedToThisVol
                                ? "border border-[#E4B6A4] bg-white/90 text-[#6E2E1C] hover:bg-[#FDF1EB]"
                                : isAssignedOther
                                  ? "border border-[#E5CD84] bg-[#FDF7E3] text-[#4F3700] hover:bg-[#FFC20E]"
                                  : "border border-[#72A481] bg-white/95 text-[#1F4430] hover:bg-[#FFC20E] hover:text-[#24211D]"
                            }`}
                          >
                            {isAssignedToThisVol
                              ? "Remove"
                              : isAssignedOther
                                ? "Reassign"
                                : "Assign"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {activeList.length > 4 && (
                  <button
                    type="button"
                    onClick={() => setShowAllDrawerCards((v) => !v)}
                    className="w-full rounded-full border border-[rgba(38,33,27,0.1)] bg-[#FAF8F3] py-1 text-[10.5px] font-semibold text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer"
                  >
                    {showAllDrawerCards ? "Show top 4" : `+${activeList.length - 4} more`}
                  </button>
                )}
              </div>

              {/* Collapsed Quick Availability Summary (Today / Tomorrow) + 80% Calendar Trigger */}
              <div className="shrink-0 space-y-2 rounded-[18px] border border-[rgba(38,33,27,0.09)] bg-white p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-serif text-[14px] font-semibold text-[#24211D]">
                    <CalendarDays size={14} aria-hidden="true" className="text-[#4F3700]" />
                    Availability
                  </span>
                  <button
                    type="button"
                    onClick={() => setAvailModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-full border border-[rgba(38,33,27,0.12)] bg-[#FAF8F3] px-2.5 py-1 text-[10px] font-semibold text-[#24211D] hover:bg-[#FFC20E] cursor-pointer"
                  >
                    <Maximize2 size={10} aria-hidden="true" />
                    Full calendar
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
                  <div
                    className={`rounded-[12px] border px-2.5 py-1.5 ${
                      todaySlot
                        ? "border-[#86C39A] bg-[#EEF7F1] text-[#1F4430]"
                        : "border-[rgba(38,33,27,0.08)] bg-[#F7F4EE] text-[#6B655D]"
                    }`}
                  >
                    <span className="block font-semibold">Today</span>
                    <span className="font-mono text-[10px] tabular-nums">
                      {todaySlot
                        ? `${formatTimeShort(todaySlot.startTime)}–${formatTimeShort(todaySlot.endTime)}`
                        : "Not available"}
                    </span>
                  </div>
                  <div
                    className={`rounded-[12px] border px-2.5 py-1.5 ${
                      tomorrowSlot
                        ? "border-[#86C39A] bg-[#EEF7F1] text-[#1F4430]"
                        : "border-[rgba(38,33,27,0.08)] bg-[#F7F4EE] text-[#6B655D]"
                    }`}
                  >
                    <span className="block font-semibold">Tomorrow</span>
                    <span className="font-mono text-[10px] tabular-nums">
                      {tomorrowSlot
                        ? `${formatTimeShort(tomorrowSlot.startTime)}–${formatTimeShort(tomorrowSlot.endTime)}`
                        : "Not available"}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[10px] text-[#6B655D]">
                  <span className="inline-flex items-center gap-1">
                    <MapPin size={10} aria-hidden="true" />
                    {selectedVolunteer.district}
                  </span>
                  <span className="font-mono tabular-nums">
                    {volunteerSlots.length} slot{volunteerSlots.length === 1 ? "" : "s"} this week
                  </span>
                </div>
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* 80% Availability Calendar Popup */}
      {availModalOpen && (
        <dialog
          ref={availDialogRef}
          aria-label="Volunteer availability calendar"
          onCancel={(e) => {
            e.preventDefault();
            setAvailModalOpen(false);
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setAvailModalOpen(false);
          }}
          className="m-auto h-[80dvh] w-[80vw] max-w-none overflow-hidden rounded-[24px] border border-black/10 bg-[#FDFCF9] text-[#24211D] backdrop:bg-[#24211D]/30 backdrop:backdrop-blur-sm"
        >
          <div className="flex h-full flex-col">
            <header className="flex items-center gap-3 border-b border-[#E4DED4] bg-[#FAF8F3] px-5 py-3">
              <span aria-hidden="true" className="flex shrink-0 gap-1.5">
                <i className="size-3 rounded-full bg-[#E48572]" />
                <i className="size-3 rounded-full bg-[#EDBC51]" />
                <i className="size-3 rounded-full bg-[#7FB293]" />
              </span>
              <h2 className="mr-auto font-serif text-lg font-semibold text-[#24211D]">
                Availability · {data.district}
              </h2>
              <button
                type="button"
                aria-label="Close availability calendar"
                onClick={() => setAvailModalOpen(false)}
                className="grid size-8 place-items-center rounded-full border border-black/10 bg-white hover:bg-[#F7F4EE] cursor-pointer"
              >
                <X size={15} />
              </button>
            </header>
            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              <PvAvailabilityCalendar
                slots={data.availabilitySlots ?? []}
                selectedDistrict={data.district}
              />
            </div>
          </div>
        </dialog>
      )}

      {popupApp && metaById[popupApp.id] && (
        <PvResultDialog
          app={popupApp}
          meta={metaById[popupApp.id]}
          accessCode={sessionCreds.code || undefined}
          adminEmail={sessionCreds.email || undefined}
          onClose={() => setPopupAppId(null)}
        />
      )}
    </AppShell>
  );
}
