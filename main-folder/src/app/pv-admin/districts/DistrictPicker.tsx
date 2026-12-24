"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import {
  sortAndFilterDistricts,
  type DistrictRollup,
  type DistrictSort,
} from "@/lib/pv/summary";
import { getDistrictTheme } from "@/lib/pv/districtThemes";

export default function DistrictPicker({
  rows,
  selectedDistrict,
  summaryCounts,
  onSelect,
}: {
  rows: DistrictRollup[];
  selectedDistrict: string;
  summaryCounts?: { all: number; pending: number; assigned: number; completed: number; volunteers: number };
  onSelect: (district: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<DistrictSort>("urgent");
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const orderedAll = useMemo(
    () => sortAndFilterDistricts(rows, { sort: "urgent" }),
    [rows],
  );
  const filtered = useMemo(
    () => sortAndFilterDistricts(rows, { query, sort }),
    [rows, query, sort],
  );

  const current = rows.find(
    (r) => r.district.toLowerCase() === selectedDistrict.trim().toLowerCase(),
  );
  const currentTheme = getDistrictTheme(current?.district ?? selectedDistrict);
  const CurrentIcon = currentTheme.icon;
  const currentIdx = orderedAll.findIndex(
    (r) => r.district.toLowerCase() === selectedDistrict.trim().toLowerCase(),
  );
  const prevRow =
    orderedAll.length > 0
      ? orderedAll[((currentIdx >= 0 ? currentIdx : 0) - 1 + orderedAll.length) % orderedAll.length]
      : null;
  const nextRow =
    orderedAll.length > 0
      ? orderedAll[((currentIdx >= 0 ? currentIdx : 0) + 1) % orderedAll.length]
      : null;

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => inputRef.current?.focus());

    function onPointerDown(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function pick(district: string) {
    onSelect(district);
    setOpen(false);
    setQuery("");
  }

  function step(delta: number) {
    if (orderedAll.length === 0) return;
    const base = currentIdx >= 0 ? currentIdx : 0;
    const next = orderedAll[(base + delta + orderedAll.length) % orderedAll.length];
    onSelect(next.district);
  }

  return (
    <div ref={containerRef} className="relative flex items-center gap-1.5 min-w-0">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Choose district"
        title={current ? `${current.district} · ${currentTheme.label}` : "All Districts"}
        onClick={() => setOpen((v) => !v)}
        style={
          current
            ? {
                backgroundColor: currentTheme.bg,
                borderColor: currentTheme.border,
                color: currentTheme.ink,
              }
            : undefined
        }
        className={`flex min-w-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-left cursor-pointer motion-safe:transition-colors ${
          current
            ? ""
            : "border-[rgba(38,33,27,0.14)] bg-white text-[#24211D] hover:border-[rgba(38,33,27,0.28)]"
        }`}
      >
        <CurrentIcon size={14} aria-hidden="true" className="shrink-0" />
        <span className="truncate font-serif text-[16px] font-semibold leading-tight max-w-[150px] sm:max-w-[200px]">
          {current ? current.district : "All Districts"}
        </span>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className={`shrink-0 opacity-75 motion-safe:transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      <div className="inline-flex shrink-0 items-center rounded-full border border-[rgba(38,33,27,0.1)] bg-white p-0.5">
        <button
          type="button"
          onClick={() => step(-1)}
          aria-label={prevRow ? `Previous district: ${prevRow.district}` : "Previous district"}
          title={prevRow ? `Previous: ${prevRow.district}` : "Previous district"}
          className="grid size-7 place-items-center rounded-full text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D] cursor-pointer"
        >
          <ChevronLeft size={14} />
        </button>
        <button
          type="button"
          onClick={() => step(1)}
          aria-label={nextRow ? `Next district: ${nextRow.district}` : "Next district"}
          title={nextRow ? `Next: ${nextRow.district}` : "Next district"}
          className="grid size-7 place-items-center rounded-full text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D] cursor-pointer"
        >
          <ChevronRight size={14} />
        </button>
      </div>

      {open && (
        <div
          role="dialog"
          aria-label="Select a district"
          className="fixed left-4 right-4 top-16 z-[1300] mx-auto max-w-[780px] rounded-[22px] border border-[rgba(38,33,27,0.14)] bg-[#FAF8F3] p-4 shadow-lg sm:absolute sm:left-0 sm:right-auto sm:top-full sm:mt-2 sm:w-[min(90vw,740px)]"
        >
          {/* Top toolbar: Search + Urgent/Most/A-Z + inline counts immediately beside them */}
          <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-[rgba(38,33,27,0.08)] pb-3">
            <div className="relative flex items-center">
              <Search size={13} aria-hidden="true" className="pointer-events-none absolute left-3 text-[#6B655D]" />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find district…"
                aria-label="Search districts"
                className="h-8 w-44 rounded-full border border-[rgba(38,33,27,0.12)] bg-white pl-8 pr-7 text-xs text-[#24211D] placeholder:text-[#6B655D]"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery("")}
                  className="absolute right-2 grid size-5 place-items-center rounded-full text-[#6B655D] hover:bg-[#F7F4EE] cursor-pointer"
                >
                  <X size={11} />
                </button>
              )}
            </div>

            <div className="inline-flex items-center gap-1 rounded-full border border-[rgba(38,33,27,0.09)] bg-white p-0.5">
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
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                    sort === item.id
                      ? "bg-[#24211D] text-[#FFC20E]"
                      : "text-[#5C564E] hover:text-[#24211D]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {summaryCounts && (
              <div className="flex flex-wrap items-center gap-1 font-mono text-[10px] font-semibold tabular-nums">
                <span className="rounded-full border border-[rgba(38,33,27,0.1)] bg-white px-2 py-0.5 text-[#24211D]">
                  {summaryCounts.all} total
                </span>
                <span className="rounded-full border border-[#E5CD84] bg-[#FDF7E3] px-2 py-0.5 text-[#4F3700]">
                  {summaryCounts.pending} pend
                </span>
                <span className="rounded-full border border-[#C8D8EB] bg-[#F2F7FD] px-2 py-0.5 text-[#1E3A5F]">
                  {summaryCounts.assigned} asgn
                </span>
                <span className="rounded-full border border-[#B2CCB9] bg-[#EEF7F1] px-2 py-0.5 text-[#1F4430]">
                  {summaryCounts.completed} done
                </span>
                <span className="rounded-full border border-[#BCB5DA] bg-[#F3F0FA] px-2 py-0.5 text-[#3A2F63]">
                  {summaryCounts.volunteers} vol
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => pick("")}
              className="ml-auto rounded-full border border-[rgba(38,33,27,0.12)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#2C4768] hover:bg-[#F2F7FD] cursor-pointer"
            >
              All districts
            </button>
          </div>

          {/* Multi-column grid of districts */}
          {filtered.length === 0 ? (
            <p className="rounded-[14px] bg-white px-3 py-6 text-center text-xs text-[#6B655D]">
              No district matches &ldquo;{query}&rdquo;.
            </p>
          ) : (
            <div
              role="listbox"
              aria-label="Districts"
              className="grid max-h-[340px] grid-cols-2 gap-2 overflow-y-auto overscroll-contain pr-1 sm:grid-cols-3 md:grid-cols-4"
            >
              {filtered.map((row) => {
                const active = row.district.toLowerCase() === selectedDistrict.trim().toLowerCase();
                const isNoVol = row.urgency === "no_volunteers";
                const theme = getDistrictTheme(row.district);
                const RowIcon = theme.icon;
                return (
                  <button
                    key={row.district}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => pick(row.district)}
                    style={
                      active
                        ? { backgroundColor: theme.bg, borderColor: theme.border, color: theme.ink }
                        : undefined
                    }
                    className={`relative flex flex-col justify-between gap-1.5 overflow-hidden rounded-[12px] border p-2.5 text-left cursor-pointer motion-safe:transition-colors ${
                      active
                        ? ""
                        : isNoVol
                          ? "border-[#E4B6A4] bg-[#FDF1EB]/75 hover:bg-[#FDF1EB]"
                          : "border-[rgba(38,33,27,0.08)] bg-white hover:border-[rgba(38,33,27,0.24)]"
                    }`}
                  >
                    {active && (
                      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] bg-[#24211D]" />
                    )}
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <RowIcon
                          size={12}
                          aria-hidden="true"
                          className="shrink-0"
                          style={{ color: active ? theme.ink : theme.border }}
                        />
                        <span className="truncate font-serif text-[13px] font-semibold leading-tight text-[#24211D]">
                          {row.district}
                        </span>
                      </span>
                      {isNoVol && !active && (
                        <AlertTriangle size={11} aria-hidden="true" className="shrink-0 text-[#6E2E1C]" />
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-1 font-mono text-[10px] tabular-nums">
                      <span className={active ? "font-semibold" : "font-semibold text-[#24211D]"}>
                        {row.total}s
                      </span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 font-semibold ${
                          active
                            ? "bg-white/85"
                            : isNoVol
                              ? "bg-[#F3CFC1] text-[#6E2E1C]"
                              : "bg-[#F3F0FA] text-[#3A2F63]"
                        }`}
                      >
                        {row.volunteerCount}v
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
