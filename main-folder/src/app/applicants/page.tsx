"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { EXPECTED_DOCS } from "@/components/ApplicantInspectorModal";
import ApplicantResumeModal from "@/components/ApplicantResumeModal";
import { toMappedApplicant, type ApplicantDbRow } from "@/lib/applicants/mapper";
import { getApplicantSectionStatus } from "@/lib/importer/validator";
import type { PreprocessorItem } from "@/lib/preprocessor/preprocessorService";
import type { ParsedDocumentResult } from "@/lib/parser/parserValidator";
import type { ApplicantScoreReport, ScorerSummary } from "@/lib/scorer/scorerService";
import { buildDistrictSummaries } from "@/lib/applicants/districtSummary";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  Eye,
  LayoutGrid,
  List,
  MapPin,
  X,
} from "lucide-react";

type ViewMode = "normal" | "district";
type ApplicantFilter = "all" | "verified" | "flagged" | "manual_review";

function sectionBadge(status: "complete" | "partial" | "missing"): string {
  if (status === "complete") return "bg-[#16A34A] text-white";
  if (status === "partial") return "bg-[#FFC20E] text-black";
  return "bg-[#DC2626] text-white";
}

export default function ApplicantsPage() {
  const [applicants, setApplicants] = useState<ApplicantDbRow[]>([]);
  const [selected, setSelected] = useState<ApplicantDbRow | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("normal");
  const [selectedDistrict, setSelectedDistrict] = useState<string | null>(null);
  const [filter, setFilter] = useState<ApplicantFilter>("all");
  const [search, setSearch] = useState("");
  const [stream, setStream] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [prepItems, setPrepItems] = useState<PreprocessorItem[]>([]);
  const [parsedDocs, setParsedDocs] = useState<ParsedDocumentResult[]>([]);
  const [scoreReports, setScoreReports] = useState<ApplicantScoreReport[]>([]);
  const [scorerSummary, setScorerSummary] = useState<ScorerSummary | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/preprocessor").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/parser").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/scorer").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([prep, parser, scorer]) => {
        if (prep?.items) setPrepItems(prep.items);
        if (parser?.documents) setParsedDocs(parser.documents);
        if (scorer) {
          setScorerSummary(scorer.summary ?? null);
          setScoreReports(scorer.reports ?? []);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (stream) params.set("stream", stream);

    fetch(`/api/applicants?${params.toString()}`, { signal: controller.signal })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) setError(d.error);
        setApplicants(d.applicants ?? []);
      })
      .catch((e) => {
        if (e?.name !== "AbortError") {
          setError(e instanceof Error ? e.message : "Failed to load applicants");
        }
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [search, stream]);

  const enriched = useMemo(
    () =>
      applicants.map((raw) => {
        const mapped = toMappedApplicant(raw);
        const sections = getApplicantSectionStatus(mapped);
        const missingDocs = EXPECTED_DOCS.filter(
          (exp) => !mapped.documents.some((d) => d.category === exp.key)
        );
        const scoreReport = scoreReports.find((r) => r.applicant_id === raw.id) ?? null;
        const districtName = (raw.applicant_addresses?.district ?? "").trim() || "Unspecified District";
        return { raw, mapped, sections, missingDocs, scoreReport, districtName };
      }),
    [applicants, scoreReports]
  );

  const districtCards = useMemo(
    () =>
      buildDistrictSummaries(
        applicants.map((a) => ({
          id: a.id,
          gender: a.gender,
          district: a.applicant_addresses?.district,
        })),
        scoreReports
      ),
    [applicants, scoreReports]
  );

  // Scoped to selected district when inside District-Wise nested view
  const scopedEnriched = useMemo(() => {
    if (viewMode === "district" && selectedDistrict) {
      return enriched.filter((e) => e.districtName === selectedDistrict);
    }
    return enriched;
  }, [enriched, viewMode, selectedDistrict]);

  const filtered = useMemo(() => {
    if (filter === "all") return scopedEnriched;
    if (filter === "verified") return scopedEnriched.filter((e) => e.scoreReport?.verdict === "Verified");
    if (filter === "flagged") return scopedEnriched.filter((e) => e.scoreReport?.verdict === "Flagged");
    return scopedEnriched.filter((e) => e.scoreReport?.in_manual_review || e.missingDocs.length > 0);
  }, [scopedEnriched, filter]);

  const selectedEntry = selected ? filtered.find((e) => e.raw.id === selected.id) ?? null : null;
  const selectedIndex = selected ? filtered.findIndex((e) => e.raw.id === selected.id) : -1;

  const verifiedCount = scopedEnriched.filter((e) => e.scoreReport?.verdict === "Verified").length;
  const flaggedCount = scopedEnriched.filter((e) => e.scoreReport?.verdict === "Flagged").length;
  const manualReviewCount = scopedEnriched.filter(
    (e) => e.scoreReport?.in_manual_review || e.missingDocs.length > 0
  ).length;
  const scopedAvgScore =
    scopedEnriched.length > 0
      ? Math.round(
          scopedEnriched.reduce((s, e) => s + (e.scoreReport?.trust_score ?? 0), 0) /
            Math.max(1, scopedEnriched.filter((e) => e.scoreReport).length)
        )
      : scorerSummary?.average_trust_score ?? 0;

  const showDistrictGrid = viewMode === "district" && !selectedDistrict;

  return (
    <AppShell
      title="Applicants & Student Resumes"
      subtitle="Switch between Normal View and nested District-Wise View · Click any row to open the Student Resume"
    >
      {/* Top View Mode Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
        <div className="inline-flex border border-black/10 rounded-xl bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => {
              setViewMode("normal");
              setSelectedDistrict(null);
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 font-bold cursor-pointer ${
              viewMode === "normal" ? "bg-[#FFC20E] text-black" : "bg-white text-black/75 hover:bg-[#FAF8F4]"
            }`}
          >
            <List className="w-4 h-4" />
            Normal View
          </button>
          <button
            type="button"
            onClick={() => {
              setViewMode("district");
              setSelectedDistrict(null);
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 font-bold border-l border-black/10 cursor-pointer ${
              viewMode === "district" ? "bg-[#FFC20E] text-black" : "bg-white text-black/75 hover:bg-[#FAF8F4]"
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
            District-Wise View ({districtCards.length})
          </button>
        </div>

        {viewMode === "district" && selectedDistrict && (
          <button
            type="button"
            onClick={() => setSelectedDistrict(null)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-black text-[#FFC20E] border border-black/10 rounded-xl font-bold cursor-pointer hover:bg-[#FFC20E] hover:text-black"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Districts / {selectedDistrict}
          </button>
        )}
      </div>

      {error && (
        <div className="bg-[#F7ECE9] border-2 border-[#DC2626] p-3 text-xs font-mono text-[#7A2E1D]">
          {error}
        </div>
      )}

      {showDistrictGrid ? (
        /* Level 1: District Summary Cards */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 font-mono">
          {loading ? (
            <div className="p-6 text-xs text-black/60">Loading districts...</div>
          ) : districtCards.length === 0 ? (
            <div className="col-span-full bg-white border border-black/10 p-8 text-center text-xs text-black/60">
              No districts found. Import applicants first.
            </div>
          ) : (
            districtCards.map((dc) => (
              <button
                key={dc.district}
                type="button"
                onClick={() => {
                  setSelectedDistrict(dc.district);
                  setFilter("all");
                }}
                className="text-left bg-white border border-black/10 rounded-xl hover:-translate-y-0.5 transition-all duration-150 overflow-hidden cursor-pointer"
              >
                <div className="bg-[#FFC20E] border-b border-black/10 px-4 py-2.5 flex items-center justify-between">
                  <span className="font-bold text-sm flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 shrink-0" />
                    {dc.district}
                  </span>
                  <span className="px-2 py-0.5 bg-black text-[#FFC20E] text-xs font-bold">
                    {dc.total} Total
                  </span>
                </div>

                <div className="p-3.5 space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-[#FAF8F4] border border-black/10 p-2">
                      <div className="text-[10px] uppercase text-black/60">Male</div>
                      <div className="font-bold text-base tabular-nums">{dc.male}</div>
                    </div>
                    <div className="bg-[#FAF8F4] border border-black/10 p-2">
                      <div className="text-[10px] uppercase text-black/60">Female</div>
                      <div className="font-bold text-base tabular-nums">{dc.female}</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-[10px] font-bold">
                    <div className="bg-[#FAF4DF] border border-black/10 p-1.5 text-center">
                      QUEUED: {dc.queued}
                    </div>
                    <div className="bg-[#ECF3EE] text-[#244B34] border border-black/10 p-1.5 text-center">
                      VERIFIED: {dc.verified}
                    </div>
                    <div className="bg-[#F7ECE9] text-[#7A2E1D] border border-black/10 p-1.5 text-center">
                      REVIEW: {dc.needs_review}
                    </div>
                  </div>

                  <div className="text-[10px] font-bold text-black/65 pt-0.5">
                    Processed: {dc.processed}/{dc.total} · Click to view applicants →
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      ) : (
        /* Normal View OR Nested District Drill-Down */
        <>
          {/* Clickable Rectangular KPI Filter Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono">
            <div className="bg-[#FFC20E] border border-black/10 p-3 rounded-xl">
              <div className="text-[10px] uppercase font-bold text-black/75">
                {selectedDistrict ? `${selectedDistrict} Score` : "Batch Trust Score"}
              </div>
              <div className="text-2xl font-bold mt-1 tabular-nums">
                {loading
                  ? "—"
                  : scopedEnriched.some((e) => e.scoreReport)
                  ? `${scopedAvgScore}/100`
                  : "Pending"}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`text-left bg-white border border-black/10 p-3 rounded-xl cursor-pointer transition-all duration-150 ${
                filter === "all"
                  ? " ring-2 ring-[#FFC20E] -translate-y-0.5"
                  : " opacity-85 hover:opacity-100"
              }`}
            >
              <div className="text-[10px] uppercase font-bold text-black/70">Total Applicants</div>
              <div className="text-2xl font-bold mt-1 tabular-nums">{loading ? "—" : scopedEnriched.length}</div>
            </button>

            <button
              type="button"
              onClick={() => setFilter("verified")}
              className={`text-left bg-[#ECF3EE] border border-black/10 p-3 rounded-xl cursor-pointer transition-all duration-150 ${
                filter === "verified"
                  ? " ring-2 ring-[#FFC20E] -translate-y-0.5"
                  : " opacity-85 hover:opacity-100"
              }`}
            >
              <div className="text-[10px] uppercase font-bold text-[#244B34]">Verified</div>
              <div className="text-2xl font-bold mt-1 tabular-nums text-[#244B34]">
                {loading ? "—" : verifiedCount}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setFilter("flagged")}
              className={`text-left bg-[#F7ECE9] border border-black/10 p-3 rounded-xl cursor-pointer transition-all duration-150 ${
                filter === "flagged"
                  ? " ring-2 ring-[#FFC20E] -translate-y-0.5"
                  : " opacity-85 hover:opacity-100"
              }`}
            >
              <div className="text-[10px] uppercase font-bold text-[#7A2E1D]">Flagged</div>
              <div className="text-2xl font-bold mt-1 tabular-nums text-[#7A2E1D]">
                {loading ? "—" : flaggedCount}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setFilter("manual_review")}
              className={`text-left bg-[#FAF4DF] border border-black/10 p-3 rounded-xl cursor-pointer transition-all duration-150 ${
                filter === "manual_review"
                  ? " ring-2 ring-[#FFC20E] -translate-y-0.5"
                  : " opacity-85 hover:opacity-100"
              }`}
            >
              <div className="text-[10px] uppercase font-bold text-[#4A3500]">Manual Review</div>
              <div className="text-2xl font-bold mt-1 tabular-nums text-[#4A3500]">
                {loading ? "—" : manualReviewCount}
              </div>
            </button>
          </div>

          {/* Search & Stream Filter */}
          <div className="bg-white border border-black/10 p-3 rounded-xl flex flex-wrap gap-2">
            <input
              type="text"
              placeholder="Search name, email, mobile, or submission ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex-1 min-w-[200px] border border-black/10 px-3 py-1.5 text-xs font-mono outline-none"
            />
            <select
              value={stream}
              onChange={(e) => setStream(e.target.value)}
              className="border border-black/10 px-3 py-1.5 text-xs font-mono bg-white"
            >
              <option value="">All Streams</option>
              <option value="Engineering">Engineering</option>
              <option value="Arts">Arts</option>
            </select>
          </div>

          {/* Scannable Applicants Table */}
          <div className="bg-white border border-black/10 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-black/10 flex flex-wrap items-center justify-between gap-2 font-mono text-xs bg-white">
              <div className="font-bold uppercase">
                {selectedDistrict ? `${selectedDistrict} Applicants` : "Applicants"} ({filtered.length})
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-[#16A34A] border border-black/10 inline-block" /> Filled
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-[#FFC20E] border border-black/10 inline-block" /> Partial
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-[#DC2626] border border-black/10 inline-block" /> Missing
                </span>
              </div>
            </div>

            {loading ? (
              <div className="p-6 text-xs font-mono text-black/60">Loading applicants...</div>
            ) : filtered.length === 0 ? (
              <div className="p-8 text-center text-xs font-mono text-black/60">
                No applicants match this filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#FAF8F4] border-b border-black/10 text-[10px] uppercase">
                      <th className="p-3">Applicant</th>
                      <th className="p-3">Stream &amp; District</th>
                      <th className="p-3">Score &amp; Review Badge</th>
                      <th className="p-3">Form Sections (S1–S7)</th>
                      <th className="p-3 text-right">Resume</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y-[1.5px] divide-black/15">
                    {filtered.map(({ raw, sections, missingDocs, scoreReport, districtName }) => (
                      <tr
                        key={raw.id}
                        onClick={() => setSelected(raw)}
                        className="cursor-pointer hover:bg-[#FFFBF0] transition-colors duration-150"
                      >
                        <td className="p-3">
                          <div className="font-bold">{raw.full_name}</div>
                          <div className="text-[10px] text-black/60">
                            {raw.gender || "—"} · {raw.mobile}
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="font-bold">{raw.interested_stream}</div>
                          <div className="text-[10px] text-black/60">{districtName}</div>
                        </td>
                        <td className="p-3">
                          {scoreReport ? (
                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={`px-1.5 py-0.5 border border-black/10 rounded-xl text-[10px] font-bold ${
                                  scoreReport.verdict === "Verified"
                                    ? "bg-[#16A34A] text-white"
                                    : scoreReport.verdict === "Flagged"
                                    ? "bg-[#DC2626] text-white"
                                    : "bg-[#FFC20E] text-black"
                                }`}
                              >
                                {scoreReport.trust_score}/100 · {scoreReport.verdict}
                              </span>
                              {scoreReport.in_manual_review && (
                                <Link
                                  href="/review"
                                  onClick={(e) => e.stopPropagation()}
                                  className="px-1.5 py-0.5 bg-black text-[#FFC20E] border border-black/10 rounded-xl text-[10px] font-bold hover:underline"
                                >
                                  IN MANUAL REVIEW
                                </Link>
                              )}
                            </div>
                          ) : (
                            <span className="text-black/45 text-[10px]">Queued</span>
                          )}
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap gap-1">
                            {sections.map((s) => (
                              <span
                                key={s.section}
                                title={`${s.title}: ${s.filledCount}/${s.totalCount}`}
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 border border-black/10 rounded-xl text-[10px] font-bold ${sectionBadge(
                                  s.status
                                )}`}
                              >
                                {s.status === "complete" ? (
                                  <Check className="w-2.5 h-2.5" />
                                ) : s.status === "partial" ? (
                                  <AlertCircle className="w-2.5 h-2.5" />
                                ) : (
                                  <X className="w-2.5 h-2.5" />
                                )}
                                {s.shortLabel}
                              </span>
                            ))}
                          </div>
                          {missingDocs.length > 0 && (
                            <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#DC2626] text-white border border-black/10 rounded-xl text-[10px] font-bold">
                              <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                              Missing: {missingDocs.map((m) => m.label).join(", ")}
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelected(raw);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#FFC20E] border border-black/10 rounded-xl text-[10px] font-bold hover:bg-black hover:text-[#FFC20E] cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            Resume
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {selectedEntry && (
        <ApplicantResumeModal
          applicantId={selectedEntry.raw.id}
          mapped={selectedEntry.mapped}
          scoreReport={selectedEntry.scoreReport}
          prepItems={prepItems}
          parsedDocs={parsedDocs}
          canPrev={selectedIndex > 0}
          canNext={selectedIndex >= 0 && selectedIndex < filtered.length - 1}
          isAlreadyApproved={
            selectedEntry.raw.review_decision === "accept_entered" ||
            selectedEntry.raw.status === "approved"
          }
          onPrev={() => selectedIndex > 0 && setSelected(filtered[selectedIndex - 1].raw)}
          onNext={() =>
            selectedIndex >= 0 &&
            selectedIndex < filtered.length - 1 &&
            setSelected(filtered[selectedIndex + 1].raw)
          }
          onClose={() => setSelected(null)}
        />
      )}
    </AppShell>
  );
}
