"use client";

import { useId } from "react";
import { PASTEL_PALETTE, type PastelTone } from "./theme";

export interface VesselGaugeProps {
  current: number;
  target: number;
  tone?: PastelTone;
  showCitrus?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function VesselGauge({
  current,
  target,
  tone = "sky",
  showCitrus = true,
  className = "",
  ariaLabel,
}: VesselGaugeProps) {
  const uid = useId().replace(/:/g, "");
  const clipId = `vessel-clip-${uid}`;
  const liquidGradId = `liquid-grad-${uid}`;
  const glassGradId = `glass-grad-${uid}`;
  const palette = PASTEL_PALETTE[tone];
  const ratio = target > 0 ? Math.min(1, Math.max(0, current / target)) : 0;
  const pct = Math.round(ratio * 100);
  // Inner cavity spans y=56 (100%) to y=182 (0%); push meniscus below bottom when 0
  const liquidOffset = ratio === 0 ? 140 : (1 - ratio) * 126;

  return (
    <svg
      viewBox="0 0 180 210"
      className={`w-full max-w-[196px] h-auto overflow-visible ${className}`.trim()}
      role="img"
      aria-label={ariaLabel ?? `${current} of ${target} (${pct}%)`}
    >
      <defs>
        <clipPath id={clipId}>
          <path d="M40 50 L50 175 Q52 186 64 186 L116 186 Q128 186 130 175 L140 50 Z" />
        </clipPath>
        <linearGradient id={liquidGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={palette.fill} stopOpacity="0.96" />
          <stop offset="100%" stopColor={palette.accent} stopOpacity="0.88" />
        </linearGradient>
        <linearGradient id={glassGradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.62" />
          <stop offset="32%" stopColor="#FFFFFF" stopOpacity="0.18" />
          <stop offset="82%" stopColor="#FFFFFF" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.34" />
        </linearGradient>
      </defs>

      {/* Soft coaster shadow */}
      <ellipse cx="90" cy="196" rx="48" ry="6.5" fill="rgba(36,33,29,0.06)" />

      {/* Back rim */}
      <ellipse
        cx="90"
        cy="48"
        rx="52"
        ry="8.5"
        fill="rgba(255,255,255,0.45)"
        stroke="rgba(36,33,29,0.14)"
        strokeWidth="1.2"
      />

      {/* Optional Maatram citrus/sun wedge perched on right rim */}
      {showCitrus && (
        <g transform="translate(136 46) rotate(22)">
          <path
            d="M-6 -14 C-18 -24 -12 -36 0 -30 C6 -25 2 -16 -6 -14 Z"
            fill="#8CA672"
            stroke="#5D7447"
            strokeWidth="1"
          />
          <path d="M-24 0 A24 24 0 0 1 24 0 Z" fill="#EAB000" />
          <path d="M-20.5 0 A20.5 20.5 0 0 1 20.5 0 Z" fill="#FAF4DF" />
          <path d="M-18 0 A18 18 0 0 1 18 0 Z" fill="#FFC20E" />
          <line x1="0" y1="0" x2="0" y2="-17.5" stroke="#FAF4DF" strokeWidth="1.4" />
          <line x1="0" y1="0" x2="-11" y2="-14" stroke="#FAF4DF" strokeWidth="1.4" />
          <line x1="0" y1="0" x2="11" y2="-14" stroke="#FAF4DF" strokeWidth="1.4" />
          <line x1="0" y1="0" x2="-16.5" y2="-6.5" stroke="#FAF4DF" strokeWidth="1.4" />
          <line x1="0" y1="0" x2="16.5" y2="-6.5" stroke="#FAF4DF" strokeWidth="1.4" />
        </g>
      )}

      {/* Glass interior backdrop */}
      <path
        d="M38 48 L48 176 Q50 189 63 189 L117 189 Q130 189 132 176 L142 48 Z"
        fill="rgba(255,255,255,0.48)"
      />

      {/* Clipped rising liquid + meniscus + subtle ice shapes */}
      <g clipPath={`url(#${clipId})`}>
        <g
          style={{ transform: `translateY(${liquidOffset}px)` }}
          className="motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out"
        >
          <path
            d="M28 58 Q58 50 90 57 T152 55 L152 212 L28 212 Z"
            fill={palette.accent}
            fillOpacity="0.28"
          />
          <path
            d="M28 56 Q60 63 90 56 T152 56 L152 212 L28 212 Z"
            fill={`url(#${liquidGradId})`}
          />
          <path
            d="M32 56.5 Q60 62.5 90 56.5 T148 56.5"
            fill="none"
            stroke="rgba(255,255,255,0.72)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          {ratio > 0.16 && (
            <>
              <rect
                x="60"
                y="66"
                width="20"
                height="16"
                rx="4"
                transform="rotate(-11 70 74)"
                fill="rgba(255,255,255,0.42)"
                stroke="rgba(255,255,255,0.65)"
                strokeWidth="1"
              />
              <rect
                x="96"
                y="62"
                width="18"
                height="15"
                rx="4"
                transform="rotate(14 105 69.5)"
                fill="rgba(255,255,255,0.34)"
                stroke="rgba(255,255,255,0.58)"
                strokeWidth="1"
              />
            </>
          )}
        </g>
      </g>

      {/* Glass sheen overlay */}
      <path
        d="M38 48 L48 176 Q50 189 63 189 L117 189 Q130 189 132 176 L142 48 Z"
        fill={`url(#${glassGradId})`}
      />

      {/* Crisp glass outer wall */}
      <path
        d="M38 48 L48 176 Q50 189 63 189 L117 189 Q130 189 132 176 L142 48"
        fill="none"
        stroke="rgba(36,33,29,0.20)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Thick glass base highlight */}
      <path
        d="M54 181 Q90 186 126 181"
        fill="none"
        stroke="rgba(255,255,255,0.65)"
        strokeWidth="2.5"
        strokeLinecap="round"
      />

      {/* Measurement tick marks along the left wall */}
      {[0.25, 0.5, 0.75, 1].map((mark) => {
        const y = 182 - mark * 126;
        const xLeft = 48 - (182 - y) * 0.072;
        const len = mark === 0.5 || mark === 1 ? 10 : 6;
        return (
          <line
            key={mark}
            x1={xLeft + 2}
            y1={y}
            x2={xLeft + 2 + len}
            y2={y}
            stroke="rgba(36,33,29,0.28)"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        );
      })}

      {/* Vertical specular highlight streak */}
      <path
        d="M53 64 L60 166"
        fill="none"
        stroke="rgba(255,255,255,0.72)"
        strokeWidth="3.5"
        strokeLinecap="round"
      />

      {/* Front rim arc */}
      <path
        d="M38 48 A52 8.5 0 0 0 142 48"
        fill="none"
        stroke="rgba(36,33,29,0.22)"
        strokeWidth="1.5"
      />
    </svg>
  );
}
