"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowUpRight, ChevronDown, MapPin, Search, X } from "lucide-react";
import { SurfacePanel } from "@/components/ui";
import {
  sortAndFilterDistricts,
  type DistrictRollup,
  type DistrictSort,
} from "@/lib/pv/summary";
import { getDistrictTheme } from "@/lib/pv/districtThemes";

export function DistrictBadge({ name }: { name: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-[8px] border border-[#72A481] bg-[#DCEEE2] px-2 py-0.5 align-middle font-sans text-[11px] font-semibold leading-tight text-[#1F4430]">
      <MapPin size={10} aria-hidden="true" className="shrink-0" />
      <span>{name}</span>
    </span>
  );
}

const INITIAL_DISTRICT_CARDS = 8; // 2 cols × 4 rows (matches Applicants height)

function DistrictCard({
  row,
  active,
  onSelect,
  onDoubleClick,
  onKeyDown,
}: {
  row: DistrictRollup;
  active: boolean;
  onSelect: () => void;
  onDoubleClick?: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
}) {
  const isNoVol = row.urgency === "no_volunteers";
  const theme = getDistrictTheme(row.district);
  const RowIcon = theme.icon;

  return (
    <button
      type="button"
      data-district-row={row.district}
      aria-pressed={active}
      title={active ? "Click again or double-click to show all districts" : `Filter by ${row.district} · ${theme.label}`}
      onClick={onSelect}
      onDoubleClick={onDoubleClick}
      onKeyDown={onKeyDown}
      style={{
        backgroundColor: active ? theme.bg : isNoVol ? "#FDF1EB" : "#FFFFFF",
        borderColor: active ? theme.border : isNoVol ? "#E4B6A4" : "rgba(38,33,27,0.09)",
        color: active ? theme.ink : "#24211D",
      }}
      className="relative flex min-h-[100px] w-full flex-col justify-between gap-2 overflow-hidden rounded-[16px] border p-3 text-left cursor-pointer motion-safe:transition-colors hover:border-[rgba(38,33,27,0.26)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1F4430]"
    >
      {active && (
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: theme.ink }} />
      )}
      <div className="flex items-start justify-between gap-1.5">
        <span
          className="grid size-7 shrink-0 place-items-center rounded-full border bg-white/85"
          style={{ borderColor: theme.border, color: theme.ink }}
        >
          <RowIcon size={13} aria-hidden="true" />
        </span>
        {isNoVol && !active ? (
          <AlertTriangle size={12} className="shrink-0 text-[#6E2E1C]" aria-hidden="true" />
        ) : (
          <span
            className="rounded-full px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tabular-nums"
            style={{
              backgroundColor: active ? "rgba(255,255,255,0.85)" : theme.bg,
              color: theme.ink,
            }}
          >
            {row.volunteerCount}v
          </span>
        )}
      </div>

      <div className="min-w-0 space-y-0.5">
        <div className="truncate font-serif text-[13.5px] font-semibold leading-tight">
          {row.district}
        </div>
        <div className="flex items-center justify-between gap-1 font-mono text-[10px] opacity-80 tabular-nums">
          <span>{row.total} stu</span>
          <span>{row.completionPct}%</span>
        </div>
      </div>

      <div className="h-[3px] w-full overflow-hidden rounded-full bg-black/[0.06]">
        <div
          className="h-full rounded-full motion-safe:transition-[width]"
          style={{
            width: `${row.completionPct}%`,
            backgroundColor: active ? theme.ink : isNoVol ? "#CF7D63" : theme.border,
          }}
        />
      </div>
    </button>
  );
}

export default function DistrictFilterRail({
  rows,
  selectedDistrict,
  onSelectDistrict,
}: {
  rows: DistrictRollup[];
  selectedDistrict: string;
  onSelectDistrict: (district: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<DistrictSort>("urgent");
  const [activeOnly, setActiveOnly] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const visible = useMemo(
    () => sortAndFilterDistricts(rows, { query, sort, activeOnly }),
    [rows, query, sort, activeOnly],
  );
  const extraDistricts = Math.max(0, visible.length - INITIAL_DISTRICT_CARDS);
  const shown = showAll ? visible : visible.slice(0, INITIAL_DISTRICT_CARDS);

  const pinned = rows.find(
    (r) => r.district.toLowerCase() === selectedDistrict.trim().toLowerCase(),
  );
  const needsVolCount = useMemo(
    () => rows.filter((r) => r.urgency === "no_volunteers").length,
    [rows],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === "Escape" && drawerOpen) setDrawerOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  function handleSelect(district: string) {
    const isSame = district && district.toLowerCase() === selectedDistrict.trim().toLowerCase();
    onSelectDistrict(isSame ? "" : district);
    setDrawerOpen(false);
  }

  function moveFocus(index: number, delta: number) {
    const next = visible[index + delta];
    if (!next) return;
    const el = document.querySelector<HTMLButtonElement>(
      `[data-district-row="${CSS.escape(next.district)}"]`,
    );
    el?.focus();
  }

  const railBody = (
    <div className="flex flex-col gap-2.5">
      <div className="relative flex items-center">
        <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-3 text-[#6B655D]" />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && query) {
              e.stopPropagation();
              setQuery("");
            }
          }}
          placeholder="Search district… ( / )"
          aria-label="Search districts"
          className="h-9 w-full rounded-full border border-[rgba(38,33,27,0.12)] bg-white pl-8 pr-8 text-xs text-[#24211D] placeholder:text-[#6B655D]"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear district search"
            className="absolute right-2 grid size-5 place-items-center rounded-full text-[#6B655D] hover:bg-[#F7F4EE] cursor-pointer"
          >
            <X size={12} />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1">
        {(
          [
            { id: "urgent", label: "Urgent" },
            { id: "most", label: "Most" },
            { id: "az", label: "A–Z" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={sort === item.id}
            onClick={() => setSort(item.id)}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer motion-safe:transition-colors ${
              sort === item.id
                ? "border-[#24211D] bg-[#24211D] text-[#FFC20E]"
                : "border-[rgba(38,33,27,0.1)] bg-white text-[#5C564E] hover:bg-[#F7F4EE]"
            }`}
          >
            {item.label}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={activeOnly}
          onClick={() => setActiveOnly((v) => !v)}
          className={`ml-auto rounded-full border px-2.5 py-1 font-mono text-[11px] font-medium cursor-pointer motion-safe:transition-colors ${
            activeOnly
              ? "border-[#E5CD84] bg-[#FDF7E3] text-[#4F3700]"
              : "border-[rgba(38,33,27,0.1)] bg-white text-[#5C564E] hover:bg-[#F7F4EE]"
          }`}
          title="Show only districts with students"
        >
          &gt;0
        </button>
      </div>

      <div className="relative">
        {visible.length === 0 ? (
          <div className="rounded-[14px] border border-[rgba(38,33,27,0.08)] bg-white px-3 py-5 text-center text-xs text-[#6B655D]">
            <p className="font-medium text-[#24211D]">No district matches &ldquo;{query}&rdquo;</p>
            <p className="mt-1">Try searching &ldquo;Chennai&rdquo; or clear the filter.</p>
          </div>
        ) : (
          <>
            <div className={`grid grid-cols-2 gap-2 ${showAll ? "max-h-[420px] overflow-y-auto overscroll-contain pr-1" : ""}`}>
              {shown.map((row, index) => (
                <DistrictCard
                  key={row.district}
                  row={row}
                  active={row.district.toLowerCase() === selectedDistrict.trim().toLowerCase()}
                  onSelect={() => handleSelect(row.district)}
                  onDoubleClick={() => {
                    onSelectDistrict("");
                    setDrawerOpen(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      moveFocus(index, 2);
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      moveFocus(index, -2);
                    }
                  }}
                />
              ))}
            </div>
            {extraDistricts > 0 && (
              <div className="mt-2.5 flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowAll((v) => !v)}
                  className="rounded-full border border-[rgba(38,33,27,0.14)] bg-white px-3.5 py-1 text-[11px] font-semibold text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer"
                >
                  {showAll ? "Show less" : `+${extraDistricts} more`}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-[rgba(38,33,27,0.08)] pt-2.5 text-[11px]">
        {selectedDistrict ? (
          <button
            type="button"
            onClick={() => onSelectDistrict("")}
            className="font-medium text-[#2C4768] hover:underline cursor-pointer"
          >
            Reset to all districts
          </button>
        ) : (
          <span className={needsVolCount > 0 ? "font-medium text-[#6E2E1C]" : "text-[#6B655D]"}>
            {needsVolCount > 0
              ? `${needsVolCount} need${needsVolCount === 1 ? "s" : ""} volunteers`
              : `${rows.length} districts covered`}
          </span>
        )}
        <Link
          href="/pv-admin/districts"
          className="inline-flex items-center gap-1 font-semibold text-[#24211D] hover:underline"
        >
          View all <ArrowUpRight size={12} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile / tablet compact trigger bar (keeps 36 districts from burying student cards) */}
      <div className="xl:hidden">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="flex w-full items-center justify-between gap-3 rounded-[18px] border border-[rgba(38,33,27,0.1)] bg-[#FAF8F3] px-4 py-3 text-left cursor-pointer"
        >
          <span className="flex min-w-0 items-center gap-2">
            <MapPin size={15} className="shrink-0 text-[#4F3700]" aria-hidden="true" />
            <span className="truncate font-serif text-sm font-semibold text-[#24211D]">
              {pinned ? pinned.district : "All districts"}
            </span>
            <span className="font-mono text-xs text-[#5C564E] tabular-nums">
              {pinned ? `${pinned.total} · ${pinned.volunteerCount}v` : `${rows.length} districts`}
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[rgba(38,33,27,0.12)] bg-white px-3 py-1 text-[11px] font-semibold text-[#24211D]">
            Change <ChevronDown size={13} aria-hidden="true" />
          </span>
        </button>

        {drawerOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Filter by district"
            className="fixed inset-0 z-50 flex items-end bg-[#24211D]/30 backdrop-blur-[2px] sm:items-center sm:justify-center sm:p-4"
            onClick={() => setDrawerOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-t-[24px] border border-[rgba(38,33,27,0.1)] bg-[#FAF8F3] p-5 sm:rounded-[24px]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-serif text-xl font-semibold text-[#24211D]">Districts</h2>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close district filter"
                  className="grid size-8 place-items-center rounded-full border border-[rgba(38,33,27,0.1)] bg-white cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
              {railBody}
            </div>
          </div>
        )}
      </div>

      {/* Desktop sticky bounded rail */}
      <div className="hidden xl:block">
        <SurfacePanel
          title="Districts"
          subtitle={`${visible.length} of ${rows.length} shown`}
          className="space-y-3"
        >
          {railBody}
        </SurfacePanel>
      </div>
    </>
  );
}
