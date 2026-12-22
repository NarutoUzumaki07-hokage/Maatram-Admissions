"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Clock3,
  Copy,
  MapPin,
  Phone,
  PhoneCall,
  RefreshCw,
  UserCheck,
  Users,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import DashboardLogin from "@/components/DashboardLogin";
import { MeadowBanner, SurfacePanel, VesselGauge, type MeadowItem } from "@/components/ui";
import { clearAdminSession, readAdminSession, saveAdminSession } from "@/lib/auth/session";
import type { Application, DashboardData } from "@/app/dashboard/data";
import { StudentAvatar } from "./StudentAvatar";
import { VerificationActivity } from "./VerificationActivity";

type TvStatus = "pending" | "assigned" | "completed";
type FilterTab = "all" | "pending" | "assigned" | "completed";

interface TvAssignment {
  status: TvStatus;
  volunteer: string;
}

const VOLUNTEERS = ["Priya R.", "Arjun K.", "Divya S.", "Karthik M.", "Sneha P."] as const;
const ASSIGNMENTS_KEY = "maatram_tv_assignments";

const TV_NAV = [
  { href: "/tv-admin", label: "Tele-Verify", icon: PhoneCall },
];

function classifyGender(gender?: string | null): "boy" | "girl" | "neutral" {
  const g = (gender ?? "").trim().toLowerCase();
  if (g === "female" || g === "f" || g === "girl") return "girl";
  if (g === "male" || g === "m" || g === "boy") return "boy";
  return "neutral";
}

function loadSavedAssignments(): Record<string, TvAssignment> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(ASSIGNMENTS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, TvAssignment>) : {};
  } catch {
    return {};
  }
}

export default function TvAdminPage() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<FilterTab>("all");
  const [selectedId, setSelectedId] = useState<string>("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [assignments, setAssignments] = useState<Record<string, TvAssignment>>({});
  const codeRef = useRef("");
  const emailRef = useRef("");

  async function load(secret: string, email = emailRef.current) {
    setLoading(true);
    setError("");
    try {
      const headers: Record<string, string> = { Authorization: "Bearer " + secret };
      if (email) headers["X-Admin-Email"] = email;
      const response = await fetch("/api/dashboard", { headers, cache: "no-store" });
      if (response.status === 400 || response.status === 401 || response.status === 403 || response.status === 503) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        clearAdminSession();
        setData(undefined);
        codeRef.current = "";
        setError(body?.error ?? "Invalid email or password.");
        return;
      }
      if (!response.ok) throw new Error();
      const result: DashboardData = await response.json();
      const resolvedRole = result.role ?? "super_admin";
      if (resolvedRole !== "tv_admin" && resolvedRole !== "super_admin") {
        setError("This workspace is for Tele-Verification Admin accounts.");
        return;
      }
      codeRef.current = secret;
      emailRef.current = email;
      saveAdminSession({ email, secret, role: resolvedRole });
      setData(result);
    } catch {
      setError("Could not load OCR-verified applications. Check the connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  // Hydrate saved volunteer assignments and restore tab session once on mount
  useEffect(() => {
    const savedAssignments = loadSavedAssignments();
    const saved = readAdminSession();
    queueMicrotask(() => {
      setAssignments(savedAssignments);
      if (saved && (saved.role === "tv_admin" || saved.role === "super_admin")) {
        void load(saved.secret, saved.email);
      }
    });
  }, []);

  function updateAssignment(appId: string, next: TvAssignment) {
    setAssignments((prev) => {
      const updated = { ...prev, [appId]: next };
      try {
        window.localStorage.setItem(ASSIGNMENTS_KEY, JSON.stringify(updated));
      } catch {
        // ignore quota errors
      }
      return updated;
    });
  }

  // Only show OCR-verified applications to Tele-Verification Admin
  const verifiedApps = useMemo(() => {
    if (!data) return [] as Application[];
    return data.applications.filter(
      (app) => app.queue === "all_clear" || app.stage === "tele_verification_ready"
    );
  }, [data]);

  function getStatus(appId: string): TvAssignment {
    return assignments[appId] ?? { status: "pending", volunteer: "" };
  }

  const counts = useMemo(() => {
    let pending = 0;
    let assigned = 0;
    let completed = 0;
    for (const app of verifiedApps) {
      const s = assignments[app.id]?.status ?? "pending";
      if (s === "completed") completed += 1;
      else if (s === "assigned") assigned += 1;
      else pending += 1;
    }
    return { all: verifiedApps.length, pending, assigned, completed };
  }, [verifiedApps, assignments]);

  const filtered = useMemo(() => {
    if (tab === "all") return verifiedApps;
    return verifiedApps.filter((app) => (assignments[app.id]?.status ?? "pending") === tab);
  }, [verifiedApps, assignments, tab]);

  const activeSelected =
    verifiedApps.find((a) => a.id === selectedId) ?? filtered[0] ?? verifiedApps[0] ?? null;

  const meadowItems: MeadowItem[] = useMemo(() => {
    const source = verifiedApps.slice(0, 14);
    if (source.length === 0) {
      return [
        { id: "m-1", tone: "sky", flower: "tulip", completed: false },
        { id: "m-2", tone: "rose", flower: "peach_tulip", completed: false },
        { id: "m-3", tone: "sun", flower: "sunflower", completed: true },
      ];
    }
    return source.map((app) => {
      const g = classifyGender(app.gender);
      const st = assignments[app.id]?.status ?? "pending";
      return {
        id: app.id,
        tone: g === "girl" ? "rose" : g === "boy" ? "sky" : "honey",
        flower: g === "girl" ? "peach_tulip" : g === "boy" ? "tulip" : "marigold",
        completed: st === "completed",
      };
    });
  }, [verifiedApps, assignments]);

  const volunteerCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const v of VOLUNTEERS) map[v] = 0;
    for (const app of verifiedApps) {
      const a = assignments[app.id];
      if (a?.volunteer && a.volunteer in map) map[a.volunteer] += 1;
    }
    return map;
  }, [verifiedApps, assignments]);

  function cycleStatus(appId: string) {
    const current = getStatus(appId);
    if (current.status === "pending") {
      updateAssignment(appId, {
        status: "assigned",
        volunteer: current.volunteer || VOLUNTEERS[0],
      });
    } else if (current.status === "assigned") {
      updateAssignment(appId, {
        status: "completed",
        volunteer: current.volunteer || VOLUNTEERS[0],
      });
    } else {
      updateAssignment(appId, { status: "pending", volunteer: "" });
    }
    setSelectedId(appId);
  }

  function copyContact(appId: string, mobile?: string | null) {
    if (!mobile) return;
    void navigator.clipboard.writeText(mobile);
    setCopiedId(appId);
    setTimeout(() => setCopiedId((prev) => (prev === appId ? null : prev)), 1500);
  }

  function handleLogout() {
    clearAdminSession();
    codeRef.current = "";
    emailRef.current = "";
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

  const gaugeTone =
    activeSelected && classifyGender(activeSelected.gender) === "girl"
      ? "rose"
      : activeSelected && classifyGender(activeSelected.gender) === "boy"
        ? "sky"
        : "sun";

  const progressValue = counts.assigned + counts.completed;
  const progressTarget = Math.max(1, counts.all);

  return (
    <AppShell
      title="Tele-Verification"
      subtitle="OCR-verified applicants ready to assign to tele-verification volunteers"
      roleLabel="TV Admin"
      navItems={TV_NAV}
      onLogout={handleLogout}
      actions={
        <button
          type="button"
          className="action"
          disabled={loading}
          aria-label="Refresh verified applications"
          onClick={() => void load(codeRef.current)}
        >
          <RefreshCw size={16} className={loading ? "motion-safe:animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      }
    >
      {/* Full-width small-height flower meadow banner (held from /test-comp) */}
      <MeadowBanner items={meadowItems} />

      <div className="space-y-4">
          {/* Row 1: Admissions Grid + Queue Progress Water Cup */}
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_316px] gap-4 items-start">
            {/* Main Admissions Card */}
            <SurfacePanel
              title="Admissions"
              subtitle={`${counts.completed} of ${counts.all} completed · ${counts.assigned} assigned`}
              headerRight={
                <div
                  role="tablist"
                  aria-label="Filter applicants by tele-verification status"
                  className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[rgba(38,33,27,0.09)] bg-white p-1"
                >
                  {(
                    [
                      { id: "all", label: "All", count: counts.all },
                      { id: "pending", label: "Pending", count: counts.pending },
                      { id: "assigned", label: "Assigned", count: counts.assigned },
                      { id: "completed", label: "Completed", count: counts.completed },
                    ] as const
                  ).map((item) => {
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setTab(item.id)}
                        className={`rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer motion-safe:transition-colors ${
                          active
                            ? "bg-[#24211D] text-[#FFC20E]"
                            : "text-[#5C564E] hover:bg-[#F3EFE9] hover:text-[#24211D]"
                        }`}
                      >
                        {item.label}{" "}
                        <span className="font-mono tabular-nums opacity-85">{item.count}</span>
                      </button>
                    );
                  })}
                </div>
              }
            >
              {filtered.length === 0 ? (
                <div className="blank min-h-[260px]">
                  <Users size={22} />
                  <h2>No applicants in this view</h2>
                  <p>
                    {counts.all === 0
                      ? "OCR-verified applications will appear here once approved in the OCR dashboard."
                      : "Switch tabs above to see other applicants."}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {filtered.map((app) => {
                    const gender = classifyGender(app.gender);
                    const assign = getStatus(app.id);
                    const isBoy = gender === "boy";
                    const isGirl = gender === "girl";
                    const isSelected = activeSelected?.id === app.id;

                    // Blue for boys, Pink for girls, warm sand fallback
                    const cardStyle = isGirl
                      ? assign.status === "completed"
                        ? { background: "linear-gradient(155deg, #FBEFF3 0%, #F1C9D8 100%)", borderColor: "#E4B2C5", color: "#5E1F3A" }
                        : { background: "#F9ECF1", borderColor: "#E7C5D3", color: "#5E1F3A" }
                      : isBoy
                        ? assign.status === "completed"
                          ? { background: "linear-gradient(155deg, #EEF3FA 0%, #CEDFF2 100%)", borderColor: "#B3C9E3", color: "#1E3A5F" }
                          : { background: "#EEF3FA", borderColor: "#C8D8EB", color: "#1E3A5F" }
                        : { background: "#F3EFE9", borderColor: "#D8CEBE", color: "#4A3F31" };

                    const badgeBg =
                      assign.status === "completed"
                        ? isGirl
                          ? "bg-[#7C2D4F] text-white"
                          : "bg-[#1E3A5F] text-white"
                        : assign.status === "assigned"
                          ? "bg-[#FFC20E] text-[#24211D]"
                          : "bg-white/85 text-[#5C564E] border border-[rgba(38,33,27,0.14)]";

                    return (
                      <div
                        key={app.id}
                        style={{
                          background: cardStyle.background,
                          borderColor: cardStyle.borderColor,
                          color: cardStyle.color,
                        }}
                        className={`group relative overflow-hidden rounded-[20px] border p-4 min-h-[178px] flex flex-col justify-between motion-safe:transition-all ${
                          isSelected ? "ring-2 ring-[#24211D]/25" : ""
                        }`}
                      >
                        {/* Full-card sibling click target to open dedicated application page */}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(app.id);
                            router.push(`/applications/${encodeURIComponent(app.id)}?from=tv-admin`);
                          }}
                          aria-label={`Open full details for ${app.full_name || "applicant"}`}
                          className="absolute inset-0 z-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#2C4768] rounded-[20px]"
                        />

                        {/* Top row: status toggle + pill on left, avatar tucked top-right */}
                        <div className="relative z-10 flex items-start justify-between gap-2 pointer-events-none">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                cycleStatus(app.id);
                              }}
                              title={`Status: ${assign.status} — click to cycle`}
                              aria-label={`Toggle status for ${app.full_name || "applicant"} (currently ${assign.status})`}
                              className={`pointer-events-auto grid size-8 shrink-0 place-items-center rounded-full cursor-pointer motion-safe:transition-colors ${badgeBg}`}
                            >
                              {assign.status === "completed" ? (
                                <Check size={15} strokeWidth={2.5} />
                              ) : assign.status === "assigned" ? (
                                <UserCheck size={14} />
                              ) : (
                                <Clock3 size={14} />
                              )}
                            </button>

                            <span className="rounded-full bg-white/75 px-2.5 py-0.5 text-[10px] font-semibold capitalize text-[#24211D]">
                              {assign.status}
                            </span>
                          </div>

                          <StudentAvatar gender={gender} className="h-14 w-12 shrink-0 -mt-1 -mr-1" />
                        </div>

                        {/* Bottom full-width content: Name, all 10 phone digits, and district/volunteer */}
                        <div className="relative z-10 w-full min-w-0 space-y-1.5 pt-2.5 pointer-events-none">
                          <div className="font-serif text-[17px] font-semibold leading-snug line-clamp-2 text-[#24211D]">
                            {app.full_name || "Unnamed applicant"}
                          </div>
                          <div className="flex items-center gap-1.5 whitespace-nowrap">
                            <Phone size={12} aria-hidden="true" className="shrink-0 opacity-80" />
                            <span className="font-mono text-[13px] font-semibold tabular-nums whitespace-nowrap text-[#24211D]">
                              {app.mobile || "No contact"}
                            </span>
                            {app.mobile && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  copyContact(app.id, app.mobile);
                                }}
                                aria-label={`Copy contact number for ${app.full_name || "applicant"}`}
                                className="pointer-events-auto grid size-6 shrink-0 place-items-center rounded-full bg-white/70 hover:bg-white cursor-pointer"
                              >
                                {copiedId === app.id ? (
                                  <Check size={11} className="text-[#244B34]" />
                                ) : (
                                  <Copy size={11} />
                                )}
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-medium opacity-85">
                            <span className="inline-flex items-center gap-0.5 min-w-0 truncate max-w-[160px]">
                              <MapPin size={11} aria-hidden="true" className="shrink-0" />
                              <span className="truncate">{app.district}</span>
                            </span>
                            {assign.volunteer && (
                              <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-[#24211D]">
                                {assign.volunteer}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </SurfacePanel>

            {/* Right Column: Queue Progress Water Cup */}
            <SurfacePanel
              title="Queue Progress"
              subtitle={
                activeSelected
                  ? `${progressValue} of ${progressTarget} assigned or completed`
                  : "No verified applicants yet"
              }
            >
              <div className="flex flex-col items-center gap-4 pt-1">
                <VesselGauge
                  current={progressValue}
                  target={progressTarget}
                  tone={gaugeTone}
                  showCitrus
                  ariaLabel={`Tele-verification progress: ${progressValue} of ${progressTarget}`}
                />

                {activeSelected && (
                  <div className="w-full space-y-2.5 border-t border-[rgba(38,33,27,0.08)] pt-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-serif text-sm font-semibold text-[#24211D] truncate">
                          {activeSelected.full_name || "Unnamed applicant"}
                        </div>
                        <div className="font-mono text-xs text-[#5C564E] tabular-nums">
                          {activeSelected.mobile || "No contact"}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          router.push(`/applications/${encodeURIComponent(activeSelected.id)}?from=tv-admin`)
                        }
                        className="shrink-0 rounded-full border border-[rgba(38,33,27,0.12)] bg-white px-3 py-1 text-[11px] font-medium text-[#24211D] hover:bg-[#FAF4DF] cursor-pointer"
                      >
                        Open
                      </button>
                    </div>

                    <label className="block text-[11px] font-medium text-[#6B655D]">
                      Assign volunteer
                      <select
                        value={getStatus(activeSelected.id).volunteer}
                        onChange={(e) => {
                          const vol = e.target.value;
                          const prev = getStatus(activeSelected.id);
                          updateAssignment(activeSelected.id, {
                            status: vol ? (prev.status === "completed" ? "completed" : "assigned") : "pending",
                            volunteer: vol,
                          });
                        }}
                        className="mt-1 w-full rounded-[10px] border border-[rgba(38,33,27,0.12)] bg-white px-3 py-2 text-xs font-medium text-[#24211D]"
                      >
                        <option value="">Unassigned</option>
                        {VOLUNTEERS.map((v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </label>

                    <button
                      type="button"
                      onClick={() => cycleStatus(activeSelected.id)}
                      className="w-full rounded-full bg-[#FFC20E] px-4 py-2 text-xs font-semibold text-[#24211D] hover:bg-[#EAB000] cursor-pointer motion-safe:transition-colors"
                    >
                      {getStatus(activeSelected.id).status === "pending"
                        ? "+ Assign to volunteer"
                        : getStatus(activeSelected.id).status === "assigned"
                          ? "Mark completed"
                          : "Reset to pending"}
                    </button>
                  </div>
                )}
              </div>
            </SurfacePanel>
          </div>

          {/* Row 2: Equal-height Verification Activity (Heatmap) + Styled Volunteers Card */}
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_316px] gap-4 items-stretch">
            <VerificationActivity liveCompleted={counts.completed} liveAssigned={counts.assigned} />

            <SurfacePanel
              title="Volunteers"
              subtitle={`${counts.assigned + counts.completed} active assignments`}
              className="h-full flex flex-col justify-between gap-3"
            >
              <div className="space-y-2.5">
                {VOLUNTEERS.map((vol, idx) => {
                  const count = volunteerCounts[vol] ?? 0;
                  const pct = Math.min(100, Math.round((count / Math.max(1, counts.all)) * 100));
                  const chipTones = [
                    { bg: "#ECF3EE", ink: "#244B34", bar: "#58986A" },
                    { bg: "#EEF2F7", ink: "#2C4768", bar: "#5B86B8" },
                    { bg: "#F0EEF8", ink: "#433A6E", bar: "#8B7EC8" },
                    { bg: "#FAF4DF", ink: "#4A3500", bar: "#E5B422" },
                    { bg: "#F9ECF1", ink: "#5E1F3A", bar: "#C96C94" },
                  ];
                  const tone = chipTones[idx % chipTones.length];
                  const initials = vol
                    .split(" ")
                    .map((p) => p[0])
                    .join("")
                    .slice(0, 2);

                  return (
                    <div
                      key={vol}
                      className="rounded-2xl border border-[rgba(38,33,27,0.08)] bg-white p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="grid size-8 shrink-0 place-items-center rounded-full font-mono text-[11px] font-semibold"
                            style={{ backgroundColor: tone.bg, color: tone.ink }}
                          >
                            {initials}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#24211D] truncate">{vol}</div>
                            <div className="text-[10px] text-[#6B655D]">Tele-verifier</div>
                          </div>
                        </div>
                        <span
                          className="rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums"
                          style={{ backgroundColor: tone.bg, color: tone.ink }}
                        >
                          {count}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F3EFE9]">
                        <div
                          className="h-full rounded-full motion-safe:transition-all"
                          style={{ width: `${pct}%`, backgroundColor: tone.bar }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </SurfacePanel>
          </div>
        </div>
    </AppShell>
  );
}
