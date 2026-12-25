"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Award, Check, Download, Flag, RefreshCw, Search, X } from "lucide-react";
import AppShell from "@/components/AppShell";
import DashboardLogin from "@/components/DashboardLogin";
import ApplicantCard, { classifyGender } from "@/components/ApplicantCard";
import { SurfacePanel } from "@/components/ui";
import { clearAdminSession, readAdminSession, saveAdminSession } from "@/lib/auth/session";
import type { DashboardRole } from "@/lib/auth/roles";
import type { Application } from "@/app/dashboard/data";
import { buildDistrictRollups, type PvStatus, type PvVolunteer } from "@/lib/pv/summary";
import { seedPvMeta, type PvMeta } from "@/lib/pv/mockData";
import { PV_NAV } from "../nav";
import DistrictPicker from "../districts/DistrictPicker";
import PvChecklistDialog from "./PvChecklistDialog";

interface PvAssignmentRow {
  applicationId: string;
  status: PvStatus | "rejected";
  volunteerId: string;
  volunteerName: string;
}

interface TvVerificationRaw {
  applicationId: string;
  decision?: string;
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
  teleVerifications?: TvVerificationRaw[];
  applications: Application[];
}

function csvCell(val: unknown): string {
  const s = String(val ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function matchesSearch(app: Application, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, "");
  return (
    (app.full_name ?? "").toLowerCase().includes(q) ||
    (app.district ?? "").toLowerCase().includes(q) ||
    (digits.length > 0 && (app.mobile ?? "").replace(/\D/g, "").includes(digits))
  );
}

export default function SelectedStudentsPage() {
  const router = useRouter();
  const [data, setData] = useState<PvDashboardPayload>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [districtFilter, setDistrictFilter] = useState("");
  const [selectedQuery, setSelectedQuery] = useState("");
  const [selectedFlagged, setSelectedFlagged] = useState(false);
  const [rejectedQuery, setRejectedQuery] = useState("");
  const [rejectedFlagged, setRejectedFlagged] = useState(false);
  const [popupAppId, setPopupAppId] = useState<string | null>(null);
  const [sessionCreds, setSessionCreds] = useState<{ code: string; email: string }>({ code: "", email: "" });
  const codeRef = useRef("");
  const emailRef = useRef("");

  async function load(secret: string, email = emailRef.current) {
    setLoading(true);
    setError("");
    try {
      const headers: Record<string, string> = { Authorization: "Bearer " + secret };
      if (email) headers["X-Admin-Email"] = email;
      const res = await fetch("/api/pv/dashboard", { headers, cache: "no-store" });
      if ([400, 401, 403, 503].includes(res.status)) {
        clearAdminSession();
        setData(undefined);
        codeRef.current = "";
        setError("Invalid email or password.");
        return;
      }
      if (!res.ok) throw new Error();
      const payload: PvDashboardPayload = await res.json();
      codeRef.current = secret;
      emailRef.current = email;
      setSessionCreds({ code: secret, email });
      saveAdminSession({ email, secret, role: payload.role ?? "pv_admin" });
      setData(payload);
    } catch {
      setError("Could not load selected and rejected students.");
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
      const resolvedStatus: PvStatus =
        asgn?.status && asgn.status !== "rejected" ? asgn.status : base.status;
      map[app.id] = {
        ...base,
        status: resolvedStatus,
        volunteerId: asgn?.volunteerId ?? base.volunteerId,
        volunteerName: asgn?.volunteerName ?? base.volunteerName,
        tvVolunteer: tv?.volunteerName || base.tvVolunteer,
        tvNotes: tv?.comments?.trim() || base.tvNotes,
        checklist,
      };
    }
    return map;
  }, [data]);

  const rejectedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const a of data?.assignments ?? []) {
      if (a.status === "rejected") ids.add(String(a.applicationId));
    }
    for (const tv of data?.teleVerifications ?? []) {
      if (tv.decision === "rejected") ids.add(String(tv.applicationId));
    }
    return ids;
  }, [data]);

  const rollups = useMemo(
    () =>
      buildDistrictRollups(
        data?.districts ?? [],
        (data?.applications ?? []).map((app) => ({
          id: app.id,
          district: app.district,
          pvStatus: metaById[app.id]?.status ?? "pending",
          volunteerId: metaById[app.id]?.volunteerId,
          flagCount: metaById[app.id]?.tvFlags.length ?? 0,
        })),
        data?.volunteers ?? [],
      ),
    [data, metaById],
  );

  const selectedList = useMemo(
    () =>
      (data?.applications ?? []).filter((app) => {
        if (metaById[app.id]?.status !== "selected") return false;
        if (districtFilter && (app.district || "").toLowerCase() !== districtFilter.toLowerCase()) return false;
        if (selectedFlagged && (metaById[app.id]?.tvFlags.length ?? 0) === 0) return false;
        return matchesSearch(app, selectedQuery);
      }),
    [data, metaById, districtFilter, selectedFlagged, selectedQuery],
  );

  const rejectedList = useMemo(
    () =>
      (data?.applications ?? []).filter((app) => {
        if (!rejectedIds.has(String(app.id))) return false;
        if (districtFilter && (app.district || "").toLowerCase() !== districtFilter.toLowerCase()) return false;
        if (rejectedFlagged && (metaById[app.id]?.tvFlags.length ?? 0) === 0) return false;
        return matchesSearch(app, rejectedQuery);
      }),
    [data, rejectedIds, metaById, districtFilter, rejectedFlagged, rejectedQuery],
  );

  const totalSelectedInDistrict = useMemo(
    () =>
      (data?.applications ?? []).filter(
        (app) =>
          metaById[app.id]?.status === "selected" &&
          (!districtFilter || (app.district || "").toLowerCase() === districtFilter.toLowerCase()),
      ).length,
    [data, metaById, districtFilter],
  );

  const totalRejectedInDistrict = useMemo(
    () =>
      (data?.applications ?? []).filter(
        (app) =>
          rejectedIds.has(String(app.id)) &&
          (!districtFilter || (app.district || "").toLowerCase() === districtFilter.toLowerCase()),
      ).length,
    [data, rejectedIds, districtFilter],
  );

  async function unselectStudent(appId: string, name: string | null) {
    if (!codeRef.current) return;
    if (!window.confirm(`Move ${name || "this student"} back to PV Done?`)) return;
    const cur = metaById[appId];
    if (!cur) return;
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
        status: "completed",
        volunteerId: cur.volunteerId,
        volunteerName: cur.volunteerName,
      }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Could not unselect student.");
      return;
    }
    setError("");
    await load(codeRef.current, emailRef.current);
  }

  function exportCsv() {
    const header = ["Decision", "ID", "Name", "Gender", "Mobile", "District", "Stream", "12th Total", "PV Volunteer", "TV Verifier", "Comments"];
    const toRows = (list: Application[], label: string) =>
      list.map((app) => {
        const meta = metaById[app.id];
        return [
          label,
          app.id,
          app.full_name ?? "",
          app.gender ?? "",
          app.mobile ?? "",
          app.district,
          app.preferred_stream ?? "",
          app.reported_total ?? "",
          meta?.volunteerName ?? "",
          meta?.tvVolunteer ?? "",
          meta?.tvNotes ?? "",
        ].map(csvCell).join(",");
      });
    const rows = [...toRows(selectedList, "Selected"), ...toRows(rejectedList, "Rejected")];
    const blob = new Blob([[header.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `maatram-pv-decisions${districtFilter ? `-${districtFilter.toLowerCase()}` : ""}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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

  const popupApp = popupAppId ? (data.applications ?? []).find((a) => a.id === popupAppId) ?? null : null;

  return (
    <AppShell
      title="Selected & Rejected"
      roleLabel="PV Admin"
      navItems={PV_NAV}
      onLogout={handleLogout}
      hideHeader
    >
      {/* Roomier Map-View-style command header replacing the default page header */}
      <header className="flex flex-wrap items-center gap-3 rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] px-5 py-3.5">
        <button
          type="button"
          onClick={() => router.push("/pv-admin")}
          aria-label="Back to PV dashboard"
          className="grid size-9 shrink-0 place-items-center rounded-full border border-[rgba(38,33,27,0.12)] bg-white text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D] cursor-pointer"
        >
          <ArrowLeft size={16} />
        </button>

        <DistrictPicker
          rows={rollups}
          selectedDistrict={districtFilter}
          onSelect={setDistrictFilter}
        />

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-semibold tabular-nums">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B2CCB9] bg-[#EEF7F1] px-3.5 py-1.5 text-[#1F4430]">
            <Award size={13} aria-hidden="true" />
            {totalSelectedInDistrict} Selected
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E4B6A4] bg-[#FDF1EB] px-3.5 py-1.5 text-[#6E2E1C]">
            <X size={13} aria-hidden="true" />
            {totalRejectedInDistrict} Rejected
          </span>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            disabled={loading}
            aria-label="Refresh decisions"
            onClick={() => void load(codeRef.current)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(38,33,27,0.12)] bg-white px-4 py-2 text-xs font-semibold text-[#24211D] hover:bg-[#F7F4EE] cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? "motion-safe:animate-spin" : ""} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={selectedList.length === 0 && rejectedList.length === 0}
            className="action disabled:opacity-50"
          >
            <Download size={15} />
            <span>Export CSV</span>
          </button>
        </div>
      </header>

      {error && (
        <div role="alert" className="rounded-[16px] border border-[#E4B6A4] bg-[#FDF1EB] px-4 py-2.5 text-xs font-medium text-[#6E2E1C]">
          {error}
        </div>
      )}

      {/* 50 / 50 Split: Selected Students | Rejected Students */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <SurfacePanel
          title="Selected Students"
          subtitle={`${selectedList.length} shown · click to open PV checklist`}
          headerRight={
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative flex items-center">
                <Search size={13} aria-hidden="true" className="pointer-events-none absolute left-3 text-[#6B655D]" />
                <input
                  type="search"
                  value={selectedQuery}
                  onChange={(e) => setSelectedQuery(e.target.value)}
                  placeholder="Search selected…"
                  className="h-8 w-44 rounded-full border border-[rgba(38,33,27,0.1)] bg-white pl-8 pr-3 text-xs text-[#24211D] placeholder:text-[#6B655D]"
                />
              </label>
              <button
                type="button"
                aria-pressed={selectedFlagged}
                onClick={() => setSelectedFlagged((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  selectedFlagged
                    ? "border-[#24211D] bg-[#24211D] text-[#FFC20E]"
                    : "border-[rgba(38,33,27,0.12)] bg-white text-[#5C564E] hover:bg-[#FDF7E3]"
                }`}
              >
                <Flag size={11} aria-hidden="true" />
                Flagged
              </button>
            </div>
          }
        >
          {selectedList.length === 0 ? (
            <div className="blank min-h-[220px]">
              <Award size={22} />
              <h2>No selected students here</h2>
              <p>Promote students from PV Done in Students &amp; Volunteers or Map View.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {selectedList.map((app) => {
                const gender = classifyGender(app.gender);
                const meta = metaById[app.id];
                const isGirl = gender === "girl";
                return (
                  <ApplicantCard
                    key={app.id}
                    app={app}
                    state="completed"
                    completed
                    detail={meta.volunteerName || undefined}
                    onOpen={() => setPopupAppId(app.id)}
                    badge={
                      meta.tvFlags.length > 0 ? (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[#E5CD84] bg-[#FDF7E3] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#4F3700] tabular-nums">
                          <Flag size={9} aria-hidden="true" />
                          {meta.tvFlags.length}
                        </span>
                      ) : undefined
                    }
                    status={
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void unselectStudent(app.id, app.full_name);
                          }}
                          title="Selected — click to move back to PV Done"
                          aria-label={`Unselect ${app.full_name || "applicant"}`}
                          className={`pointer-events-auto grid size-8 shrink-0 place-items-center rounded-full cursor-pointer motion-safe:transition-colors ${
                            isGirl
                              ? "bg-[#7C2D4F] text-white hover:bg-[#5E1F3A]"
                              : "bg-[#1E3A5F] text-white hover:bg-[#162C49]"
                          }`}
                        >
                          <Check size={15} strokeWidth={2.5} />
                        </button>
                        <span className="whitespace-nowrap rounded-full border border-[#B2CCB9] bg-[#EEF7F1] px-2.5 py-0.5 text-[10px] font-semibold text-[#1F4430]">
                          Selected
                        </span>
                      </>
                    }
                  />
                );
              })}
            </div>
          )}
        </SurfacePanel>

        <SurfacePanel
          title="Rejected Students"
          subtitle={`${rejectedList.length} shown · click to open PV checklist & comments`}
          headerRight={
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative flex items-center">
                <Search size={13} aria-hidden="true" className="pointer-events-none absolute left-3 text-[#6B655D]" />
                <input
                  type="search"
                  value={rejectedQuery}
                  onChange={(e) => setRejectedQuery(e.target.value)}
                  placeholder="Search rejected…"
                  className="h-8 w-44 rounded-full border border-[rgba(38,33,27,0.1)] bg-white pl-8 pr-3 text-xs text-[#24211D] placeholder:text-[#6B655D]"
                />
              </label>
              <button
                type="button"
                aria-pressed={rejectedFlagged}
                onClick={() => setRejectedFlagged((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  rejectedFlagged
                    ? "border-[#24211D] bg-[#24211D] text-[#FFC20E]"
                    : "border-[rgba(38,33,27,0.12)] bg-white text-[#5C564E] hover:bg-[#FDF7E3]"
                }`}
              >
                <Flag size={11} aria-hidden="true" />
                Flagged
              </button>
            </div>
          }
        >
          {rejectedList.length === 0 ? (
            <div className="blank min-h-[220px]">
              <X size={22} />
              <h2>No rejected students here</h2>
              <p>Rejected applicants in this district will appear here with comments.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {rejectedList.map((app) => {
                const meta = metaById[app.id];
                return (
                  <ApplicantCard
                    key={app.id}
                    app={app}
                    detail={meta.tvVolunteer || undefined}
                    onOpen={() => setPopupAppId(app.id)}
                    badge={
                      meta.tvFlags.length > 0 ? (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[#E5CD84] bg-[#FDF7E3] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#4F3700] tabular-nums">
                          <Flag size={9} aria-hidden="true" />
                          {meta.tvFlags.length}
                        </span>
                      ) : undefined
                    }
                    status={
                      <>
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#6E2E1C] text-white">
                          <X size={15} strokeWidth={2.5} />
                        </span>
                        <span className="whitespace-nowrap rounded-full border border-[#E4B6A4] bg-[#FDF1EB] px-2.5 py-0.5 text-[10px] font-semibold text-[#6E2E1C]">
                          Rejected
                        </span>
                      </>
                    }
                  />
                );
              })}
            </div>
          )}
        </SurfacePanel>
      </div>

      {popupApp && metaById[popupApp.id] && (
        <PvChecklistDialog
          key={popupApp.id}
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
