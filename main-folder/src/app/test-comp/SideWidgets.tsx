"use client";

import { Check, Minus, Plus } from "lucide-react";
import { SurfacePanel, VesselGauge } from "@/components/ui";
import { BATCH_MOODS, TONE_PALETTE, type QueueTile } from "./mockData";

function MoodFace({ index }: { index: number }) {
  const stroke = "#24211D";
  return (
    <svg viewBox="0 0 36 36" className="h-7 w-7" aria-hidden="true">
      {index === 0 && (
        <>
          <line x1="11" y1="13" x2="15" y2="14.5" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          <line x1="25" y1="13" x2="21" y2="14.5" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="13.5" cy="17" r="1.6" fill={stroke} />
          <circle cx="22.5" cy="17" r="1.6" fill={stroke} />
          <path d="M13 25 Q18 21.5 23 25" fill="none" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" />
        </>
      )}
      {index === 1 && (
        <>
          <circle cx="13.5" cy="16" r="1.7" fill={stroke} />
          <circle cx="22.5" cy="16" r="1.7" fill={stroke} />
          <line x1="13" y1="23.5" x2="23" y2="23.5" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" />
        </>
      )}
      {index === 2 && (
        <>
          <circle cx="13.5" cy="15.5" r="1.7" fill={stroke} />
          <circle cx="22.5" cy="15.5" r="1.7" fill={stroke} />
          <path d="M13 22.5 Q18 26.2 23 22.5" fill="none" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" />
        </>
      )}
      {index >= 3 && (
        <>
          <circle cx="10.2" cy="20.2" r="2.2" fill="#E89A8A" fillOpacity="0.45" />
          <circle cx="25.8" cy="20.2" r="2.2" fill="#E89A8A" fillOpacity="0.45" />
          <path d="M11.5 16 Q13.5 13.6 15.5 16" fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M20.5 16 Q22.5 13.6 24.5 16" fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M12.2 21.8 Q18 27.6 23.8 21.8" fill="none" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

export default function SideWidgets({
  tile,
  moodId,
  onMoodChange,
  onStep,
}: {
  tile: QueueTile;
  moodId: string;
  onMoodChange: (id: string) => void;
  onStep: (delta: number) => void;
}) {
  const palette = TONE_PALETTE[tile.tone];
  const isDone = tile.target > 0 && tile.current >= tile.target;
  const ratio =
    tile.target > 0 ? Math.min(1, Math.max(0, tile.current / tile.target)) : 0;
  const pct = Math.round(ratio * 100);
  const activeMood =
    BATCH_MOODS.find((mood) => mood.id === moodId) ?? BATCH_MOODS[0];

  return (
    <aside className="flex flex-col gap-4" aria-label="Queue spotlight and pulse">
      <SurfacePanel className="flex flex-col justify-between gap-4">
        <div className="space-y-1">
          <h3 className="font-serif text-2xl font-semibold text-[#24211D] leading-tight">
            {tile.title}
          </h3>
          <p className="text-sm font-medium text-[#5C564E] tabular-nums">
            {tile.current} of {tile.target}, {isDone ? "all cleared" : "in progress"}
          </p>
          <p className="text-xs text-[#6B655D]">{tile.districtNote}</p>
        </div>

        <div className="flex items-center justify-center py-1">
          <VesselGauge
            current={tile.current}
            target={tile.target}
            tone={tile.tone}
            showCitrus
            ariaLabel={`${tile.title}: ${tile.current} of ${tile.target} (${pct}%)`}
          />
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Decrease progress"
            disabled={tile.current <= 0}
            onClick={() => onStep(-1)}
            className="h-10 w-10 shrink-0 rounded-full border border-[rgba(38,33,27,0.14)] bg-[#FFFFFF] text-[#24211D] grid place-items-center cursor-pointer hover:enabled:bg-[#ECE7DD] disabled:cursor-default disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors"
          >
            <Minus size={16} strokeWidth={2.2} aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={isDone}
            onClick={() => onStep(1)}
            style={
              isDone
                ? {
                    backgroundColor: palette.fill,
                    color: palette.ink,
                    borderColor: "rgba(38,33,27,0.12)",
                  }
                : {
                    backgroundColor: palette.ink,
                    color: "#FAF8F4",
                    borderColor: "transparent",
                  }
            }
            className="flex-1 h-10 rounded-full border px-4 text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:enabled:opacity-90 disabled:cursor-default focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-opacity"
          >
            {isDone ? (
              <>
                <Check size={15} strokeWidth={2.4} aria-hidden="true" />
                <span>All cleared</span>
              </>
            ) : (
              <>
                <Plus size={15} strokeWidth={2.2} aria-hidden="true" />
                <span>Review batch</span>
              </>
            )}
          </button>
        </div>
      </SurfacePanel>

      <SurfacePanel className="space-y-3.5">
        <h3 className="font-serif text-xl font-semibold text-[#24211D]">
          Queue pulse
        </h3>

        <div className="grid grid-cols-4 gap-2" role="group" aria-label="Select queue pulse">
          {BATCH_MOODS.map((mood, index) => {
            const active = mood.id === activeMood.id;
            return (
              <button
                key={mood.id}
                type="button"
                aria-pressed={active}
                onClick={() => onMoodChange(mood.id)}
                className="flex flex-col items-center gap-1.5 rounded-2xl py-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768]"
              >
                <span
                  style={{ backgroundColor: mood.color }}
                  className={`h-11 w-11 rounded-full grid place-items-center border border-[rgba(36,33,29,0.12)] motion-safe:transition-shadow ${
                    active
                      ? "ring-2 ring-[#24211D]/55 ring-offset-2 ring-offset-[#F6F3EC]"
                      : "hover:ring-2 hover:ring-[#24211D]/20 hover:ring-offset-1 hover:ring-offset-[#F6F3EC]"
                  }`}
                >
                  <MoodFace index={index} />
                </span>
                <span
                  className={`text-[11px] leading-tight ${
                    active ? "font-semibold text-[#24211D]" : "font-medium text-[#5C564E]"
                  }`}
                >
                  {mood.label}
                </span>
              </button>
            );
          })}
        </div>

        <p className="text-xs leading-relaxed text-[#5C564E] border-t border-[rgba(38,33,27,0.08)] pt-3">
          {activeMood.summary}
        </p>
      </SurfacePanel>
    </aside>
  );
}
