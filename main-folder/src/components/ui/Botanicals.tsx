"use client";

import { useId } from "react";
import { PASTEL_PALETTE, type FlowerKind, type PastelTone } from "./theme";

const BLOOM_COLORS: Record<
  FlowerKind,
  { petal: string; petalAlt: string; center: string; glow: string; leaf: string; stem: string }
> = {
  tulip: {
    petal: "#6C9FD4",
    petalAlt: "#9CC2E8",
    center: "#EBF4FC",
    glow: "#FFFFFF",
    leaf: "#6E9A74",
    stem: "#557D5B",
  },
  daisy: {
    petal: "#F4F0E8",
    petalAlt: "#E49A7F",
    center: "#D98643",
    glow: "#FFF9F0",
    leaf: "#7B9B6C",
    stem: "#5E7C51",
  },
  bud: {
    petal: "#9280C2",
    petalAlt: "#B8AADE",
    center: "#EAE5F6",
    glow: "#FAF8FF",
    leaf: "#6F947E",
    stem: "#577865",
  },
  spire: {
    petal: "#64A378",
    petalAlt: "#92C4A0",
    center: "#EAF4ED",
    glow: "#F7FCF8",
    leaf: "#588C68",
    stem: "#467052",
  },
  seed: {
    petal: "#B88454",
    petalAlt: "#D4AC82",
    center: "#7C522E",
    glow: "#FFF9F1",
    leaf: "#829468",
    stem: "#697952",
  },
  sprout: {
    petal: "#86AD82",
    petalAlt: "#A9C8A5",
    center: "#FDFCF9",
    glow: "#F7FCF6",
    leaf: "#6B9868",
    stem: "#537A50",
  },
  peach_tulip: {
    petal: "#DE9563",
    petalAlt: "#F2BE98",
    center: "#FFF1E5",
    glow: "#FFF9F3",
    leaf: "#76986A",
    stem: "#5B7A51",
  },
  lilac: {
    petal: "#BA7BA0",
    petalAlt: "#D9A9C5",
    center: "#FBF2F7",
    glow: "#FFF7FB",
    leaf: "#74927A",
    stem: "#5B7460",
  },
  pom: {
    petal: "#7FB05C",
    petalAlt: "#A6CB88",
    center: "#EDF5E4",
    glow: "#F8FCF2",
    leaf: "#5F8E47",
    stem: "#4A7136",
  },
  cone: {
    petal: "#C9758E",
    petalAlt: "#E2A2B5",
    center: "#78403A",
    glow: "#FFF6F8",
    leaf: "#6F8E72",
    stem: "#567059",
  },
  marigold: {
    petal: "#D99B1E",
    petalAlt: "#F2C44F",
    center: "#9E6306",
    glow: "#FFFBF0",
    leaf: "#739356",
    stem: "#587340",
  },
  sunflower: {
    petal: "#FFC20E",
    petalAlt: "#F6DA6E",
    center: "#5C3D18",
    glow: "#FFFCEB",
    leaf: "#6F9452",
    stem: "#52713B",
  },
};

function FlowerHead({ kind, completed }: { kind: FlowerKind; completed: boolean }) {
  const c = BLOOM_COLORS[kind];

  if (!completed) {
    if (kind === "bud") {
      return (
        <g transform="translate(32 42)">
          <path d="M0 -8 C-6 -4, -6 5, 0 8 C6 5, 6 -4, 0 -8 Z" fill="#C9C1D9" />
          <path d="M0 -8 C-2 -3, -2 4, 0 8" stroke="#9D92B6" strokeWidth="1" fill="none" />
          <path d="M-4 6 C-2 3, 0 4, 0 8 C0 4, 2 3, 4 6" fill="#9AA897" />
        </g>
      );
    }
    return (
      <g transform="translate(32 50)">
        <path d="M0 0 C-2 -7, -10 -10, -11 -4 C-11 2, -4 3, 0 0 Z" fill="#A9B5A4" />
        <path d="M0 0 C2 -7, 10 -10, 11 -4 C11 2, 4 3, 0 0 Z" fill="#95A590" />
        <path d="M0 0 C0 -5, -4 -7, -7 -5" stroke="#7B8C76" strokeWidth="0.9" fill="none" strokeLinecap="round" />
        <path d="M0 0 C0 -5, 4 -7, 7 -5" stroke="#7B8C76" strokeWidth="0.9" fill="none" strokeLinecap="round" />
      </g>
    );
  }

  switch (kind) {
    case "tulip":
    case "peach_tulip":
      return (
        <g transform="translate(32 29)">
          <path d="M-11 -2 C-12 -14, -4 -18, 0 -10 C4 -18, 12 -14, 11 -2 C10 8, 5 12, 0 12 C-5 12, -10 8, -11 -2 Z" fill={c.petal} />
          <path d="M-5 11 C-7 0, -4 -12, 0 -17 C4 -12, 7 0, 5 11 Z" fill={c.petalAlt} />
          <path d="M-10 0 C-6 2, -3 8, -1 12 M10 0 C6 2, 3 8, 1 12" stroke={c.center} strokeWidth="0.8" fill="none" opacity="0.65" />
        </g>
      );
    case "daisy":
      return (
        <g transform="translate(32 28)">
          {[0, 45, 90, 135, 180, 225, 270, 315].map((angle, i) => (
            <ellipse
              key={angle}
              cx="0"
              cy="-11"
              rx="4.3"
              ry="7.5"
              transform={`rotate(${angle})`}
              fill={i % 2 === 0 ? c.petal : c.petalAlt}
              opacity={i % 2 === 0 ? 0.98 : 0.72}
            />
          ))}
          <circle r="6.2" fill={c.center} />
          <circle cx="-1.5" cy="-1.5" r="2" fill="#F2BE79" opacity="0.65" />
        </g>
      );
    case "bud":
      return (
        <g transform="translate(32 28)">
          <ellipse cx="-6" cy="0" rx="5.5" ry="10" transform="rotate(-18 -6 0)" fill={c.petalAlt} />
          <ellipse cx="6" cy="0" rx="5.5" ry="10" transform="rotate(18 6 0)" fill={c.petalAlt} />
          <path d="M0 -14 C-8 -6, -7 8, 0 11 C7 8, 8 -6, 0 -14 Z" fill={c.petal} />
          <path d="M-4 9 C-2 5, 0 5, 0 11 C0 5, 2 5, 4 9" fill={c.leaf} />
        </g>
      );
    case "spire":
      return (
        <g transform="translate(32 26)">
          {[
            [0, -14, 3.2],
            [-4, -8, 4],
            [4, -8, 4],
            [-5.5, -1, 4.6],
            [5.5, -1, 4.6],
            [0, -2, 4.4],
            [-5, 6, 4.8],
            [5, 6, 4.8],
            [0, 7, 4.6],
            [0, 14, 4.2],
          ].map(([cx, cy, r], i) => (
            <circle key={i} cx={cx} cy={cy} r={r} fill={i % 2 === 0 ? c.petal : c.petalAlt} />
          ))}
        </g>
      );
    case "seed":
      return (
        <g transform="translate(32 27)">
          <path d="M0 -14 L0 12" stroke={c.center} strokeWidth="1.4" strokeLinecap="round" />
          {[
            [-5, -9, -28],
            [5, -9, 28],
            [-6, -2, -32],
            [6, -2, 32],
            [-5.5, 5, -30],
            [5.5, 5, 30],
          ].map(([cx, cy, rot], i) => (
            <ellipse key={i} cx={cx} cy={cy} rx="3.2" ry="5.6" transform={`rotate(${rot} ${cx} ${cy})`} fill={i % 2 === 0 ? c.petal : c.petalAlt} />
          ))}
          <ellipse cx="0" cy="-13" rx="3" ry="5" fill={c.petalAlt} />
        </g>
      );
    case "lilac":
      return (
        <g transform="translate(32 27)">
          {[
            [0, -11],
            [-6, -6],
            [6, -6],
            [-8, 1],
            [0, 0],
            [8, 1],
            [-5, 7],
            [5, 7],
          ].map(([cx, cy], i) => (
            <g key={i} transform={`translate(${cx} ${cy})`}>
              <circle cx="-2.4" cy="0" r="2.6" fill={i % 2 === 0 ? c.petal : c.petalAlt} />
              <circle cx="2.4" cy="0" r="2.6" fill={i % 2 === 0 ? c.petal : c.petalAlt} />
              <circle cx="0" cy="-2.4" r="2.6" fill={i % 2 === 0 ? c.petalAlt : c.petal} />
              <circle cx="0" cy="2.4" r="2.6" fill={i % 2 === 0 ? c.petalAlt : c.petal} />
              <circle r="1" fill={c.center} />
            </g>
          ))}
        </g>
      );
    case "pom":
      return (
        <g transform="translate(32 28)">
          <circle r="11" fill={c.petal} />
          {[0, 51, 102, 153, 204, 255, 306].map((angle) => (
            <circle key={angle} cx="0" cy="-9.5" r="4.6" transform={`rotate(${angle})`} fill={c.petalAlt} />
          ))}
          <circle r="7.5" fill={c.petal} />
          <circle cx="-2" cy="-2" r="2.5" fill={c.center} opacity="0.5" />
          <circle cx="2.5" cy="1.5" r="2" fill={c.center} opacity="0.4" />
        </g>
      );
    case "cone":
      return (
        <g transform="translate(32 29)">
          {[-58, -32, -10, 10, 32, 58].map((angle, i) => (
            <ellipse
              key={angle}
              cx="0"
              cy="9"
              rx="3.4"
              ry="9"
              transform={`rotate(${angle})`}
              fill={i % 2 === 0 ? c.petal : c.petalAlt}
            />
          ))}
          <path d="M-7.5 1 C-7.5 -9, 7.5 -9, 7.5 1 Z" fill={c.center} />
          <ellipse cx="0" cy="1" rx="7.5" ry="2.8" fill="#9A594F" />
        </g>
      );
    case "marigold":
      return (
        <g transform="translate(32 28)">
          {[0, 36, 72, 108, 144, 180, 216, 252, 288, 324].map((angle) => (
            <circle key={angle} cx="0" cy="-9.5" r="4.8" transform={`rotate(${angle})`} fill={c.petal} />
          ))}
          {[18, 78, 138, 198, 258, 318].map((angle) => (
            <circle key={angle} cx="0" cy="-5.2" r="4.1" transform={`rotate(${angle})`} fill={c.petalAlt} />
          ))}
          <circle r="3.4" fill={c.center} />
        </g>
      );
    case "sunflower":
      return (
        <g transform="translate(32 28)">
          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((angle, i) => (
            <ellipse
              key={angle}
              cx="0"
              cy="-11.5"
              rx="3.3"
              ry="6.6"
              transform={`rotate(${angle})`}
              fill={i % 2 === 0 ? c.petal : c.petalAlt}
            />
          ))}
          <circle r="6.8" fill={c.center} />
          <circle cx="-2" cy="-2" r="1.2" fill="#8B6532" />
          <circle cx="2.2" cy="-1.2" r="1" fill="#8B6532" />
          <circle cx="0" cy="2.1" r="1.1" fill="#8B6532" />
        </g>
      );
    case "sprout":
    default:
      return (
        <g transform="translate(32 34)">
          <path d="M0 4 C-3 -6, -13 -9, -14 -1 C-14 6, -5 7, 0 4 Z" fill={c.leaf} />
          <path d="M0 4 C3 -6, 13 -9, 14 -1 C14 6, 5 7, 0 4 Z" fill={c.petalAlt} />
          <circle cx="0" cy="-5" r="4" fill={c.center} />
          <circle cx="0" cy="-5" r="1.5" fill={c.petal} />
        </g>
      );
  }
}

export function FlowerStem({
  kind,
  completed,
  className = "h-[74px] w-[54px]",
}: {
  kind: FlowerKind;
  completed: boolean;
  className?: string;
}) {
  const glowId = useId();
  const c = BLOOM_COLORS[kind];

  return (
    <svg
      viewBox="0 0 64 88"
      fill="none"
      aria-hidden="true"
      className={`overflow-visible ${className}`}
    >
      {completed && (
        <defs>
          <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={c.glow} stopOpacity="0.92" />
            <stop offset="52%" stopColor={c.glow} stopOpacity="0.38" />
            <stop offset="100%" stopColor={c.glow} stopOpacity="0" />
          </radialGradient>
        </defs>
      )}

      {completed && <circle cx="32" cy="29" r="27" fill={`url(#${glowId})`} />}

      {/* Stem */}
      <path
        d={completed ? "M32 82 C31 66, 33 50, 32 35" : "M32 82 C32 71, 31 60, 32 49"}
        stroke={completed ? c.stem : "#99A396"}
        strokeWidth={completed ? "2.4" : "1.8"}
        strokeLinecap="round"
      />

      {/* Side leaves */}
      {completed ? (
        <>
          <path d="M31.5 64 C23 61, 16 55, 14 48 C21 49, 28 54, 31.5 64 Z" fill={c.leaf} />
          <path d="M32.5 57 C41 55, 48 49, 50 42 C43 43, 36 48, 32.5 57 Z" fill={c.leaf} opacity="0.9" />
          <path d="M31 63 C25 58, 20 54, 16 50" stroke={c.stem} strokeWidth="0.9" strokeLinecap="round" opacity="0.55" />
          <path d="M33 56 C39 51, 44 47, 48 44" stroke={c.stem} strokeWidth="0.9" strokeLinecap="round" opacity="0.55" />
        </>
      ) : (
        <path d="M31.5 69 C26 67, 22 63, 21 59 C26 60, 29 63, 31.5 69 Z" fill="#AAB4A6" opacity="0.85" />
      )}

      <FlowerHead kind={kind} completed={completed} />
    </svg>
  );
}

export function TinyBloomDot({ color, filled }: { color: string; filled: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
      {filled ? (
        <>
          {[0, 72, 144, 216, 288].map((angle) => (
            <circle
              key={angle}
              cx="8"
              cy="4.2"
              r="2.8"
              transform={`rotate(${angle} 8 8)`}
              fill={color}
            />
          ))}
          <circle cx="8" cy="8" r="1.9" fill="#FDFCF9" />
        </>
      ) : (
        <circle cx="8" cy="8" r="4.2" fill="#FDFCF9" stroke="#C7C0B4" strokeWidth="1.4" />
      )}
    </svg>
  );
}

export interface MeadowItem {
  id: string;
  tone: PastelTone;
  flower?: FlowerKind;
  completed: boolean;
}

const MEADOW_SLOTS: readonly { x: number; baseY: number; scale: number; tilt: number }[] = [
  { x: 58, baseY: 120, scale: 0.92, tilt: -5 },
  { x: 112, baseY: 124, scale: 0.85, tilt: 4 },
  { x: 174, baseY: 119, scale: 0.9, tilt: -3 },
  { x: 242, baseY: 124, scale: 0.88, tilt: 5 },
  { x: 318, baseY: 122, scale: 0.95, tilt: -2 },
  { x: 396, baseY: 126, scale: 0.8, tilt: 3 },
  { x: 472, baseY: 123, scale: 0.94, tilt: -4 },
  { x: 546, baseY: 126, scale: 0.86, tilt: 2 },
  { x: 632, baseY: 127, scale: 0.84, tilt: -3 },
  { x: 788, baseY: 126, scale: 0.86, tilt: 4 },
  { x: 866, baseY: 124, scale: 0.94, tilt: -2 },
  { x: 944, baseY: 125, scale: 0.82, tilt: 3 },
  { x: 1032, baseY: 121, scale: 0.86, tilt: -4 },
  { x: 1126, baseY: 122, scale: 0.96, tilt: 3 },
];

export function MeadowBanner({
  items,
  className = "",
}: {
  items: readonly MeadowItem[];
  className?: string;
}) {
  const skyId = useId();
  const sunGlowId = useId();
  const lakeId = useId();
  const completedCount = items.filter((item) => item.completed).length;

  return (
    <div
      className={`relative w-full h-24 sm:h-28 md:h-[120px] rounded-[20px] overflow-hidden border border-[rgba(38,33,27,0.08)] bg-[#E4ECEB] ${className}`.trim()}
    >
      <svg
        viewBox="0 0 1200 130"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full block"
        role="img"
        aria-label={`Maatram admissions meadow showing ${completedCount} of ${items.length} verification queues in bloom`}
      >
        <defs>
          <linearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#DCE8F0" />
            <stop offset="56%" stopColor="#EEF1E8" />
            <stop offset="100%" stopColor="#FBF3D7" />
          </linearGradient>
          <radialGradient id={sunGlowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFE173" stopOpacity="0.88" />
            <stop offset="55%" stopColor="#FFC20E" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#FFC20E" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={lakeId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#C2DAE9" />
            <stop offset="100%" stopColor="#D7E7F1" />
          </linearGradient>
        </defs>

        {/* Sunlit sky */}
        <rect width="1200" height="130" fill={`url(#${skyId})`} />

        {/* Quiet paper clouds */}
        <g fill="#FFFFFF" opacity="0.58">
          <path d="M108 32 C112 21, 130 19, 138 26 C146 18, 166 20, 170 32 Z" />
          <path d="M460 28 C466 19, 483 18, 491 24 C499 16, 518 18, 522 28 Z" />
          <path d="M980 31 C985 21, 1004 20, 1012 26 C1021 18, 1039 20, 1044 31 Z" />
        </g>

        {/* Warm Maatram #FFC20E horizon sun */}
        <circle cx="710" cy="70" r="68" fill={`url(#${sunGlowId})`} />
        <circle cx="710" cy="68" r="24" fill="#FFC20E" />
        <circle cx="710" cy="68" r="24" fill="#FFE898" opacity="0.35" />

        {/* Distant rolling misty ridges */}
        <path
          d="M0 78 C110 56, 230 62, 350 74 C490 86, 610 54, 760 66 C910 78, 1060 50, 1200 68 L1200 130 L0 130 Z"
          fill="#CDD9CD"
        />

        {/* Midground soft green hills */}
        <path
          d="M0 84 C140 62, 285 72, 430 88 C550 100, 680 96, 830 82 C985 68, 1095 72, 1200 84 L1200 130 L0 130 Z"
          fill="#B9CCA9"
        />

        {/* Calm pale-blue lake */}
        <path
          d="M520 96 C590 86, 725 84, 835 88 C915 91, 955 96, 945 104 C920 116, 745 117, 615 114 C548 112, 495 104, 520 96 Z"
          fill={`url(#${lakeId})`}
        />
        <g stroke="#F7FBFE" strokeWidth="1.2" strokeLinecap="round" opacity="0.7">
          <line x1="600" y1="98" x2="650" y2="98" />
          <line x1="752" y1="101" x2="808" y2="101" />
          <line x1="670" y1="107" x2="718" y2="107" />
        </g>

        {/* Tiny paper sailboat */}
        <g transform="translate(722 92)">
          <path d="M-9 2 L9 2 L6 6 L-6 6 Z" fill="#C9A882" />
          <path d="M-1 1 L-1 -12 L8 1 Z" fill="#FFFFFF" />
          <path d="M-2 1 L-2 -9 L-7 1 Z" fill="#EBF2F6" />
          <line x1="-1" y1="-12" x2="-1" y2="2" stroke="#85745F" strokeWidth="0.9" />
          <path d="M-5 8 L5 8" stroke="#FFFFFF" strokeWidth="1" opacity="0.6" strokeLinecap="round" />
        </g>

        {/* Minimalist pine silhouettes */}
        <g fill="#6E8C73">
          <path d="M90 77 L99 49 L108 77 Z" />
          <path d="M108 79 L118 44 L128 79 Z" fill="#5D7D63" />
          <path d="M126 78 L134 55 L142 78 Z" />
          <path d="M1070 76 L1080 46 L1090 76 Z" fill="#5D7D63" />
          <path d="M1088 79 L1099 41 L1110 79 Z" />
          <path d="M1110 78 L1118 56 L1126 78 Z" fill="#648369" />
        </g>

        {/* Tiny Maatram house */}
        <g transform="translate(274 56)">
          <rect x="0" y="13" width="32" height="19" rx="1.5" fill="#FAF6EE" stroke="#CEC4B4" strokeWidth="0.8" />
          <path d="M-4 14 L16 1 L36 14 Z" fill="#C67D5B" />
          <rect x="13" y="21" width="6" height="11" rx="1" fill="#8C6747" />
          <rect x="5" y="18" width="5" height="5" rx="0.8" fill="#FFC20E" opacity="0.9" />
          <rect x="22" y="18" width="5" height="5" rx="0.8" fill="#FFC20E" opacity="0.9" />
          <rect x="23" y="4" width="4" height="7" fill="#A9684B" />
        </g>

        {/* Foreground meadow grass bank */}
        <path
          d="M0 100 C180 94, 340 104, 520 110 C675 115, 845 112, 1020 100 C1105 94, 1160 95, 1200 98 L1200 130 L0 130 Z"
          fill="#9EB989"
        />
        <path
          d="M0 112 C210 107, 410 118, 630 119 C850 120, 1020 110, 1200 110 L1200 130 L0 130 Z"
          fill="#8CA976"
        />

        {/* Meadow stems reflecting each item's tone & completion */}
        {items.map((item, idx) => {
          const slot = MEADOW_SLOTS[idx] ?? {
            x: 70 + ((idx * 83) % 1060),
            baseY: 124,
            scale: 0.84,
            tilt: idx % 2 === 0 ? -3 : 3,
          };
          const palette = PASTEL_PALETTE[item.tone];
          const isDone = item.completed;

          return (
            <g
              key={item.id}
              transform={`translate(${slot.x} ${slot.baseY}) rotate(${slot.tilt}) scale(${slot.scale})`}
              className="motion-safe:transition-opacity motion-safe:duration-300"
            >
              <path
                d={isDone ? "M0 0 C-1 -10, 1 -19, 0 -29" : "M0 0 C0 -7, -1 -12, 0 -17"}
                stroke={isDone ? "#4F7546" : "#6D8A62"}
                strokeWidth="2"
                strokeLinecap="round"
                fill="none"
              />
              <path d="M0 -10 C-6 -12, -9 -16, -9 -19 C-4 -18, -1 -14, 0 -10 Z" fill="#638B57" />
              {isDone && (
                <path d="M0 -14 C6 -16, 9 -20, 9 -23 C4 -22, 1 -18, 0 -14 Z" fill="#6E9661" />
              )}

              {isDone ? (
                <g transform="translate(0 -31)">
                  <circle r="11" fill="#FFFDF6" opacity="0.32" />
                  {[0, 72, 144, 216, 288].map((angle) => (
                    <circle
                      key={angle}
                      cx="0"
                      cy="-5.2"
                      r="4.2"
                      transform={`rotate(${angle})`}
                      fill={palette.dot}
                    />
                  ))}
                  <circle r="3" fill={item.tone === "sun" ? "#5C3D18" : "#FDFCF9"} />
                </g>
              ) : (
                <g transform="translate(0 -17)">
                  <path d="M0 0 C-2 -5, -7 -6, -7 -2 C-7 1, -3 2, 0 0 Z" fill="#DCE5D4" opacity="0.9" />
                  <path d="M0 0 C2 -5, 7 -6, 7 -2 C7 1, 3 2, 0 0 Z" fill="#C9D8BD" opacity="0.9" />
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
