"use client";

import type { ReactNode } from "react";
import { Check, Flame, MoreHorizontal, Play } from "lucide-react";
import { FlowerStem } from "./Botanicals";
import { PASTEL_PALETTE, type FlowerKind, type PastelTone } from "./theme";

const RING_RADIUS = 16;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export interface PastelTileProps {
  tone: PastelTone;
  flower?: FlowerKind;
  icon: ReactNode;
  title: string;
  subtitle: string;
  current: number;
  target: number;
  badgeText?: string;
  showMenu?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  onToggle?: () => void;
  toggleLabel?: string;
  menuLabel?: string;
  className?: string;
}

export function PastelTile({
  tone,
  flower = "sprout",
  icon,
  title,
  subtitle,
  current,
  target,
  badgeText,
  showMenu = false,
  selected = false,
  onSelect,
  onToggle,
  toggleLabel,
  menuLabel,
  className = "",
}: PastelTileProps) {
  const p = PASTEL_PALETTE[tone];
  const ratio = target > 0 ? Math.min(1, Math.max(0, current / target)) : 0;
  const isDone = ratio >= 1;
  const isPartial = ratio > 0 && ratio < 1;
  const dashOffset = RING_CIRCUMFERENCE * (1 - ratio);
  const resolvedToggleLabel =
    toggleLabel ?? (isDone ? `Mark ${title} pending` : `Complete ${title}`);
  const resolvedMenuLabel = menuLabel ?? `View ${title} details`;

  return (
    <div
      className={`relative flex min-h-[156px] flex-col overflow-hidden rounded-[20px] border sm:min-h-[164px] motion-safe:transition-[border-color,box-shadow] duration-200 ${
        selected
          ? "border-[rgba(38,33,27,0.22)] ring-2 ring-[#24211D]/25"
          : "border-[rgba(38,33,27,0.08)] hover:border-[rgba(38,33,27,0.2)]"
      } ${isPartial ? "bg-[#F4F2EE]" : isDone ? "" : "bg-[#F1EFEA]"} ${className}`.trim()}
      style={
        isDone
          ? { background: `linear-gradient(155deg, ${p.bg} 0%, ${p.fill} 100%)` }
          : undefined
      }
    >
      {/* Liquid-wave bottom fill band for partial progress */}
      {isPartial && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-0 flex flex-col motion-safe:transition-[height] duration-300 ease-out"
          style={{ height: `${Math.max(12, Math.round(ratio * 100))}%` }}
        >
          <svg
            viewBox="0 0 200 16"
            preserveAspectRatio="none"
            className="block h-3.5 w-full shrink-0"
          >
            <path
              d="M0,9 C32,2 62,15 100,8 C138,1 168,14 200,7 L200,16 L0,16 Z"
              fill={p.fill}
            />
          </svg>
          <div
            className="-mt-px w-full flex-1"
            style={{ backgroundColor: p.fill }}
          />
        </div>
      )}

      {/* Soft warm glow behind completed blooms */}
      {isDone && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-2 -right-2 z-0 h-24 w-24 rounded-full"
          style={{
            background:
              "radial-gradient(circle at 52% 45%, rgba(255,252,238,0.82) 0%, rgba(255,246,214,0.3) 48%, rgba(255,246,214,0) 74%)",
          }}
        />
      )}

      {/* Sibling hit target keeps inner action buttons valid HTML (no nested buttons) */}
      {onSelect && (
        <button
          type="button"
          aria-label={`Inspect ${title}, ${subtitle}`}
          aria-pressed={selected}
          onClick={onSelect}
          className="absolute inset-0 z-[2] cursor-pointer rounded-[20px] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#2C4768]"
        />
      )}

      <div className="pointer-events-none relative z-10 flex flex-1 flex-col justify-between p-3.5 sm:p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {isDone ? (
              onToggle ? (
                <button
                  type="button"
                  aria-label={resolvedToggleLabel}
                  onClick={onToggle}
                  className="pointer-events-auto flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-opacity duration-200"
                  style={{ backgroundColor: p.ink }}
                >
                  <Check size={15} strokeWidth={2.6} aria-hidden="true" />
                </button>
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white"
                  style={{ backgroundColor: p.ink }}
                >
                  <Check size={15} strokeWidth={2.6} />
                </span>
              )
            ) : isPartial ? (
              <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/80">
                <svg
                  viewBox="0 0 38 38"
                  aria-hidden="true"
                  className="absolute inset-0 h-full w-full -rotate-90"
                >
                  <circle
                    cx="19"
                    cy="19"
                    r={RING_RADIUS}
                    fill="none"
                    stroke={p.softRing}
                    strokeWidth="2.5"
                  />
                  <circle
                    cx="19"
                    cy="19"
                    r={RING_RADIUS}
                    fill="none"
                    stroke={p.accent}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={dashOffset}
                    className="motion-safe:transition-[stroke-dashoffset] duration-300 ease-out"
                  />
                </svg>
                <span
                  aria-hidden="true"
                  className="relative z-10 flex items-center justify-center"
                  style={{ color: p.ink }}
                >
                  {icon}
                </span>
              </div>
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[rgba(38,33,27,0.12)] bg-white/60 text-[#5C564E]">
                <span aria-hidden="true" className="flex items-center justify-center">
                  {icon}
                </span>
              </div>
            )}

            {isDone && badgeText && (
              <span
                className="inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums"
                style={{ color: p.ink }}
              >
                <Flame
                  size={12}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="opacity-85"
                />
                {badgeText}
              </span>
            )}
          </div>

          {isDone ? (
            showMenu && onSelect ? (
              <button
                type="button"
                aria-label={resolvedMenuLabel}
                onClick={onSelect}
                className="pointer-events-auto flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/50 hover:bg-white/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors duration-200"
                style={{ color: p.ink }}
              >
                <MoreHorizontal size={15} strokeWidth={2} aria-hidden="true" />
              </button>
            ) : null
          ) : onToggle ? (
            <button
              type="button"
              aria-label={resolvedToggleLabel}
              onClick={onToggle}
              className="pointer-events-auto flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[rgba(38,33,27,0.1)] bg-white/75 text-[#24211D] hover:border-[rgba(38,33,27,0.22)] hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors duration-200"
            >
              <Play
                size={12}
                fill="currentColor"
                strokeWidth={1.6}
                aria-hidden="true"
                className="translate-x-[0.5px]"
              />
            </button>
          ) : null}
        </div>

        <div className="relative z-10 max-w-[74%] pr-1 pt-6">
          <h3
            className="text-[14px] font-semibold leading-snug tracking-[-0.01em] sm:text-[15px]"
            style={{ color: isDone || isPartial ? p.ink : "#24211D" }}
          >
            {title}
          </h3>
          <p
            className="mt-0.5 text-[11px] font-medium tabular-nums"
            style={{ color: isDone || isPartial ? p.ink : "#5C564E" }}
          >
            {subtitle}
          </p>
        </div>
      </div>

      <div
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-1 right-1.5 z-[5] ${
          isDone ? "" : isPartial ? "opacity-90" : "opacity-80"
        }`}
      >
        <FlowerStem
          kind={flower}
          completed={isDone}
          className={
            isDone
              ? "h-[86px] w-[62px] sm:h-[94px] sm:w-[68px]"
              : isPartial
                ? "h-[76px] w-[54px] sm:h-[82px] sm:w-[58px]"
                : "h-[72px] w-[52px] sm:h-[78px] sm:w-[56px]"
          }
        />
      </div>
    </div>
  );
}
