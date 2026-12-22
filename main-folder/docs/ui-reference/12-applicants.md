# Applicants, filters and student rows

[Reference index](README.md) · [Shared layout](01-shell.md) · [Card catalogue](18-cards.md)

## Entry and navigation

`/applicants` opens “Applicants & Student Resumes” in Normal View. Use the [shell](01-shell.md). Keep the two segmented List / LayoutGrid controls above both states. Normal View and District-Wise View (count) share a white, black-edged 3px-shadow frame. Active half is yellow. Switching modes clears the selected district. The district overview replaces the metrics, search and table with [district cards](13-districts.md). Choosing a district brings the same workspace back with a black/yellow arrow breadcrumb, district-specific heading and scores. These are local states of one route.

## Main screen order

1. After the switcher and optional error, place five rectangular tiles with 12px gaps, two columns below 640px and five above. First tile is yellow Batch Trust Score or “{district} Score”, display only. Following tiles are the buttons Total Applicants (white), Verified (mint), Flagged (blush), Manual Review (cream). Active gets a 2px yellow ring, 4px hard shadow, 2px lift. Inactive has a 3px shadow and 85% opacity. Loading uses dashes.
2. White 3px-shadow search strip, 12px padding, 8px wrapping gap. The input grows with a 200px minimum. It searches name, email, mobile or submission ID. The native select offers All Streams, Engineering and Arts.
3. White 4px-shadow table container. Top row uses 16×10px padding. Left is uppercase Applicants (filtered count), optionally prefixed by district. Right is a three-square Filled / Partial / Missing legend. Display loading copy or centered empty copy in the table slot. When populated use a horizontal scrolling table with the [standard header and badges](18-cards.md).

| Column | Cell structure |
|---|---|
| Applicant | Bold full name, then smaller gender · mobile |
| Stream & District | Stream above normalized district |
| Score & Review Badge | Score/100 and verdict, or Queued. Green Verified, red Flagged, yellow other. Optional black IN MANUAL REVIEW link opens [review](17-review.md) and stops the row click. |
| Form Sections (S1–S7) | Seven labeled chips with fraction tooltips. Below them show a red warning for any missing document categories. |
| Resume | Yellow eye button. It and the rest of the row open the [résumé](14-resume.md). |

The reference uses rows for students. The district is the clickable outer card. The large identity and comparison cards appear after opening the résumé.

## Derivation and checks

- Search or stream changes call `GET /api/applicants` with nonempty `search` and `stream`. Abort obsolete requests. Preprocessor, parser and scorer load once in parallel. Convert each database row into a mapped applicant and attach its report by applicant ID. Missing means an expected document category has no entry.
- Scope by district first. Round the mean of available trust reports, excluding unscored rows from the denominator. Show Pending when none are scored. Count Verified and Flagged by exact verdict. Manual Review includes explicit review flags **or any missing document**. These counts overlap. Clicking a metric filters rows but keeps counts for the whole scope.
- Prev/Next uses indices within the filtered list. A click on a manual-review link must not open the résumé. At phone width retain the reference table overflow and horizontal nav. The phone capture shows the nested district state.

## Visual reference

### Applicants, filters and student rows

![Applicants, filters and student rows](screens/applicants.png)

### Nested district results

![Nested district results](screens/district-detail.png)

### Nested district at 390px

![Nested district at 390px](screens/applicants-mobile.png)

## Source details

[app/applicants/page.tsx · lines 1–329](../../src/app/applicants/page.tsx#L1-L329)

<details>
<summary>Show original markup and behavior</summary>

```tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { EXPECTED_DOCS } from "@/components/ApplicantInspectorModal";
import ApplicantResumeModal from "@/components/ApplicantResumeModal";
import type { DocumentCategory, MappedApplicant, SubjectMark } from "@/lib/importer/types";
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

interface ApplicantDbRow {
  id: string;
  source_submission_id: string;
  source_timestamp: string | null;
  full_name: string;
  dob: string | null;
  gender: string | null;
  mobile: string;
  email: string;
  community: string | null;
  aadhaar_masked: string | null;
  interested_stream: "Engineering" | "Arts";
  created_at: string;
  applicant_parents?: {
    father_name?: string | null;
    father_occupation?: string | null;
    father_mobile?: string | null;
    mother_name?: string | null;
    mother_occupation?: string | null;
    mother_mobile?: string | null;
    guardian_details?: string | null;
    annual_family_income?: number | null;
    sibling_info?: string | null;
    num_siblings?: number | null;
  } | null;
  applicant_addresses?: {
    door_street?: string | null;
    village_town?: string | null;
    district?: string | null;
    state?: string | null;
    pincode?: string | null;
    communication_address?: string | null;
    permanent_address?: string | null;
  } | null;
  applicant_academics?: Array<{
    level: "10th" | "12th";
    school_name?: string | null;
    board?: string | null;
    year_of_passing?: number | null;
    register_number?: string | null;
    group_combination?: string | null;
    total_marks: number | null;
    max_marks: number | null;
    percentage?: number | null;
    subjects: SubjectMark[];
  }>;
  applicant_documents?: Array<{
    category: DocumentCategory;
    original_filename: string | null;
    drive_reference: string | null;
  }>;
}

type ViewMode = "normal" | "district";
type ApplicantFilter = "all" | "verified" | "flagged" | "manual_review";

function sectionBadge(status: "complete" | "partial" | "missing"): string {
  if (status === "complete") return "bg-[#16A34A] text-white";
  if (status === "partial") return "bg-[#FFE600] text-black";
  return "bg-[#DC2626] text-white";
}

function toMappedApplicant(a: ApplicantDbRow): MappedApplicant {
  const ac10 = a.applicant_academics?.find((x) => x.level === "10th");
  const ac12 = a.applicant_academics?.find((x) => x.level === "12th");
  return {
    source_submission_id: a.source_submission_id,
    source_timestamp: a.source_timestamp,
    raw_row: {},
    personal: {
      full_name: a.full_name,
      dob: a.dob,
      gender: a.gender,
      blood_group: null,
      aadhaar_masked: a.aadhaar_masked,
      aadhaar_hash: null,
      mobile: a.mobile,
      email: a.email,
      nationality: null,
      community: a.community,
    },
    parents: {
      father_name: a.applicant_parents?.father_name ?? null,
      father_occupation: a.applicant_parents?.father_occupation ?? null,
      father_mobile: a.applicant_parents?.father_mobile ?? null,
      mother_name: a.applicant_parents?.mother_name ?? null,
      mother_occupation: a.applicant_parents?.mother_occupation ?? null,
      mother_mobile: a.applicant_parents?.mother_mobile ?? null,
      guardian_details: a.applicant_parents?.guardian_details ?? null,
      annual_family_income: a.applicant_parents?.annual_family_income ?? null,
      sibling_info: a.applicant_parents?.sibling_info ?? null,
      num_siblings: a.applicant_parents?.num_siblings ?? null,
    },
    address: {
      door_street: a.applicant_addresses?.door_street ?? null,
      village_town: a.applicant_addresses?.village_town ?? null,
      district: a.applicant_addresses?.district ?? null,
      state: a.applicant_addresses?.state ?? null,
      pincode: a.applicant_addresses?.pincode ?? null,
      communication_address: a.applicant_addresses?.communication_address ?? null,
      permanent_address: a.applicant_addresses?.permanent_address ?? null,
    },
    academic_10th: {
      school_name: ac10?.school_name ?? null,
      board: ac10?.board ?? null,
      year_of_passing: ac10?.year_of_passing ?? null,
      register_number: ac10?.register_number ?? null,
      subjects: ac10?.subjects ?? [],
      total_marks: ac10?.total_marks ?? null,
      max_marks: ac10?.max_marks ?? null,
      percentage: ac10?.percentage ?? null,
    },
    academic_12th: {
      school_name: ac12?.school_name ?? null,
      board: ac12?.board ?? null,
      year_of_passing: ac12?.year_of_passing ?? null,
      register_number: ac12?.register_number ?? null,
      group_combination: ac12?.group_combination ?? null,
      subjects: ac12?.subjects ?? [],
      total_marks: ac12?.total_marks ?? null,
      max_marks: ac12?.max_marks ?? null,
      percentage: ac12?.percentage ?? null,
    },
    interested_stream: a.interested_stream,
    documents: (a.applicant_documents ?? []).map((d) => ({
      category: d.category,
      original_filename: d.original_filename,
      drive_reference: d.drive_reference,
      source_submission_id: a.source_submission_id,
      upload_metadata: {},
    })),
  };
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
        <div className="inline-flex border-2 border-black rounded-[2px] shadow-[3px_3px_0_#000] bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => {
              setViewMode("normal");
              setSelectedDistrict(null);
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 font-bold cursor-pointer ${
              viewMode === "normal" ? "bg-[#FFE600] text-black" : "bg-white text-black/75 hover:bg-[#FAF9F6]"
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
            className={`inline-flex items-center gap-1.5 px-4 py-2 font-bold border-l-2 border-black cursor-pointer ${
              viewMode === "district" ? "bg-[#FFE600] text-black" : "bg-white text-black/75 hover:bg-[#FAF9F6]"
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-black text-[#FFE600] border-2 border-black rounded-[2px] shadow-[2px_2px_0_#000] font-bold cursor-pointer hover:bg-[#FFE600] hover:text-black"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Districts / {selectedDistrict}
          </button>
        )}
      </div>

      {error && (
        <div className="bg-[#FFE9E5] border-2 border-[#DC2626] p-3 text-xs font-mono text-[#991B1B]">
          {error}
        </div>
      )}

```

</details>

[app/applicants/page.tsx · lines 392–642](../../src/app/applicants/page.tsx#L392-L642)

<details>
<summary>Show original markup and behavior</summary>

```tsx
      ) : (
        /* Normal View OR Nested District Drill-Down */
        <>
          {/* Clickable Rectangular KPI Filter Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono">
            <div className="bg-[#FFE600] border-2 border-black p-3 rounded-[2px] shadow-[4px_4px_0_#000]">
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
              className={`text-left bg-white border-2 border-black p-3 rounded-[2px] cursor-pointer transition-all duration-150 ${
                filter === "all"
                  ? "shadow-[4px_4px_0_#000] ring-2 ring-[#FFE600] -translate-y-0.5"
                  : "shadow-[3px_3px_0_#000] opacity-85 hover:opacity-100"
              }`}
            >
              <div className="text-[10px] uppercase font-bold text-black/70">Total Applicants</div>
              <div className="text-2xl font-bold mt-1 tabular-nums">{loading ? "—" : scopedEnriched.length}</div>
            </button>

            <button
              type="button"
              onClick={() => setFilter("verified")}
              className={`text-left bg-[#DDF5E6] border-2 border-black p-3 rounded-[2px] cursor-pointer transition-all duration-150 ${
                filter === "verified"
                  ? "shadow-[4px_4px_0_#000] ring-2 ring-[#FFE600] -translate-y-0.5"
                  : "shadow-[3px_3px_0_#000] opacity-85 hover:opacity-100"
              }`}
            >
              <div className="text-[10px] uppercase font-bold text-[#14532D]">Verified</div>
              <div className="text-2xl font-bold mt-1 tabular-nums text-[#14532D]">
                {loading ? "—" : verifiedCount}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setFilter("flagged")}
              className={`text-left bg-[#FEE2E2] border-2 border-black p-3 rounded-[2px] cursor-pointer transition-all duration-150 ${
                filter === "flagged"
                  ? "shadow-[4px_4px_0_#000] ring-2 ring-[#FFE600] -translate-y-0.5"
                  : "shadow-[3px_3px_0_#000] opacity-85 hover:opacity-100"
              }`}
            >
              <div className="text-[10px] uppercase font-bold text-[#991B1B]">Flagged</div>
              <div className="text-2xl font-bold mt-1 tabular-nums text-[#991B1B]">
                {loading ? "—" : flaggedCount}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setFilter("manual_review")}
              className={`text-left bg-[#FFFBEB] border-2 border-black p-3 rounded-[2px] cursor-pointer transition-all duration-150 ${
                filter === "manual_review"
                  ? "shadow-[4px_4px_0_#000] ring-2 ring-[#FFE600] -translate-y-0.5"
                  : "shadow-[3px_3px_0_#000] opacity-85 hover:opacity-100"
              }`}
            >
              <div className="text-[10px] uppercase font-bold text-[#92400E]">Manual Review</div>
              <div className="text-2xl font-bold mt-1 tabular-nums text-[#92400E]">
                {loading ? "—" : manualReviewCount}
              </div>
            </button>
          </div>

          {/* Search & Stream Filter */}
          <div className="bg-white border-2 border-black p-3 rounded-[2px] shadow-[3px_3px_0_#000] flex flex-wrap gap-2">
            <input
              type="text"
              placeholder="Search name, email, mobile, or submission ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex-1 min-w-[200px] border-[1.5px] border-black px-3 py-1.5 text-xs font-mono outline-none"
            />
            <select
              value={stream}
              onChange={(e) => setStream(e.target.value)}
              className="border-[1.5px] border-black px-3 py-1.5 text-xs font-mono bg-white"
            >
              <option value="">All Streams</option>
              <option value="Engineering">Engineering</option>
              <option value="Arts">Arts</option>
            </select>
          </div>

          {/* Scannable Applicants Table */}
          <div className="bg-white border-2 border-black rounded-[2px] shadow-[4px_4px_0_#000] overflow-hidden">
            <div className="px-4 py-2.5 border-b-2 border-black flex flex-wrap items-center justify-between gap-2 font-mono text-xs bg-white">
              <div className="font-bold uppercase">
                {selectedDistrict ? `${selectedDistrict} Applicants` : "Applicants"} ({filtered.length})
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-[#16A34A] border border-black inline-block" /> Filled
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-[#FFE600] border border-black inline-block" /> Partial
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-[#DC2626] border border-black inline-block" /> Missing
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
                    <tr className="bg-[#FAF9F6] border-b-[1.5px] border-black text-[10px] uppercase">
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
                        className="cursor-pointer hover:bg-[#FFFDF2] transition-colors duration-150"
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
                                className={`px-1.5 py-0.5 border border-black rounded-[2px] text-[10px] font-bold ${
                                  scoreReport.verdict === "Verified"
                                    ? "bg-[#16A34A] text-white"
                                    : scoreReport.verdict === "Flagged"
                                    ? "bg-[#DC2626] text-white"
                                    : "bg-[#FFE600] text-black"
                                }`}
                              >
                                {scoreReport.trust_score}/100 · {scoreReport.verdict}
                              </span>
                              {scoreReport.in_manual_review && (
                                <Link
                                  href="/review"
                                  onClick={(e) => e.stopPropagation()}
                                  className="px-1.5 py-0.5 bg-black text-[#FFE600] border border-black rounded-[2px] text-[10px] font-bold hover:underline"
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
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 border-[1.5px] border-black rounded-[2px] text-[10px] font-bold ${sectionBadge(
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
                            <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#DC2626] text-white border border-black rounded-[2px] text-[10px] font-bold">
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
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#FFE600] border border-black rounded-[2px] text-[10px] font-bold hover:bg-black hover:text-[#FFE600] cursor-pointer"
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
```

</details>
