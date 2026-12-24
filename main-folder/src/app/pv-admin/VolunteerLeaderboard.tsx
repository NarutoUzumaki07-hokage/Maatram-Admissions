"use client";

import { useMemo, useState } from "react";
import { MapPin, Phone, Trophy } from "lucide-react";
import { SurfacePanel } from "@/components/ui";
import { rankVolunteers, type PvVolunteer } from "@/lib/pv/summary";
import { DistrictBadge } from "./DistrictFilterRail";

const RANK_TONES = [
  { bg: "#FDF7E3", ink: "#4F3700", border: "#E5CD84" },
  { bg: "#F2F5F8", ink: "#2F414F", border: "#C8D8EB" },
  { bg: "#FDF1EB", ink: "#6E2E1C", border: "#E4B6A4" },
];

export default function VolunteerLeaderboard({
  volunteers,
  selectedDistrict,
}: {
  volunteers: PvVolunteer[];
  selectedDistrict: string;
}) {
  const [scope, setScope] = useState<"district" | "all">("district");
  const effectiveDistrict = selectedDistrict && scope === "district" ? selectedDistrict : null;
  const ranked = useMemo(
    () => rankVolunteers(volunteers, effectiveDistrict),
    [volunteers, effectiveDistrict],
  );
  const maxPv = Math.max(1, ...ranked.map((v) => v.pvCount));

  return (
    <SurfacePanel
      title="Volunteers Leaderboard"
      subtitle={
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {effectiveDistrict && <DistrictBadge name={effectiveDistrict} />}
          <span>{ranked.length} ranked by PV count</span>
        </span>
      }
      headerRight={
        selectedDistrict ? (
          <div className="inline-flex rounded-full border border-[rgba(38,33,27,0.09)] bg-white p-0.5 text-[11px]">
            <button
              type="button"
              aria-pressed={scope === "district"}
              onClick={() => setScope("district")}
              className={`rounded-full px-2.5 py-1 font-medium cursor-pointer motion-safe:transition-colors ${
                scope === "district" ? "bg-[#24211D] text-[#FFC20E]" : "text-[#5C564E] hover:text-[#24211D]"
              }`}
            >
              {selectedDistrict}
            </button>
            <button
              type="button"
              aria-pressed={scope === "all"}
              onClick={() => setScope("all")}
              className={`rounded-full px-2.5 py-1 font-medium cursor-pointer motion-safe:transition-colors ${
                scope === "all" ? "bg-[#24211D] text-[#FFC20E]" : "text-[#5C564E] hover:text-[#24211D]"
              }`}
            >
              All
            </button>
          </div>
        ) : undefined
      }
    >
      {ranked.length === 0 ? (
        <div className="rounded-[18px] border border-[#E4B6A4] bg-[#FDF1EB] p-5 text-center text-xs text-[#6E2E1C]">
          <Trophy size={18} className="mx-auto mb-1.5 opacity-80" aria-hidden="true" />
          No volunteers assigned to <strong>{effectiveDistrict}</strong> yet.
          <button
            type="button"
            onClick={() => setScope("all")}
            className="mt-2 block mx-auto rounded-full bg-white px-3 py-1 font-semibold text-[#24211D] border border-[rgba(38,33,27,0.12)] cursor-pointer"
          >
            View all volunteers
          </button>
        </div>
      ) : (
        <div className="max-h-[420px] space-y-2.5 overflow-y-auto overscroll-contain pr-0.5">
          {ranked.map((vol, idx) => {
            const rankTone = RANK_TONES[idx];
            const pct = Math.round((vol.pvCount / maxPv) * 100);
            return (
              <div
                key={vol.id}
                className="rounded-[16px] border border-[rgba(38,33,27,0.08)] bg-white p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      style={
                        rankTone
                          ? {
                              backgroundColor: rankTone.bg,
                              color: rankTone.ink,
                              borderColor: rankTone.border,
                            }
                          : undefined
                      }
                      className={`grid size-8 shrink-0 place-items-center rounded-full border font-mono text-xs font-semibold tabular-nums ${
                        rankTone ? "" : "border-[rgba(38,33,27,0.08)] bg-[#F7F4EE] text-[#5C564E]"
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-serif text-[15px] font-semibold leading-tight text-[#24211D]">
                        {vol.name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[#5C564E]">
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Phone size={10} aria-hidden="true" />
                          {vol.phone}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#F7F4EE] px-2 py-0.5 text-[10px] font-medium text-[#24211D]">
                          <MapPin size={9} aria-hidden="true" />
                          {vol.district}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="inline-flex items-center gap-1 rounded-full border border-[#B2CCB9] bg-[#EEF7F1] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#1F4430] tabular-nums">
                      {vol.pvCount} PV
                    </div>
                    <div className="mt-1 font-mono text-[10px] text-[#6B655D] tabular-nums">
                      {vol.assignedCount} active
                    </div>
                  </div>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F7F4EE]">
                  <div
                    className="h-full rounded-full bg-[#5A8F6B] motion-safe:transition-[width]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </SurfacePanel>
  );
}
