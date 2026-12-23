export type PastelTone =
  | "sky"
  | "peach"
  | "lavender"
  | "sage"
  | "caramel"
  | "mist"
  | "apricot"
  | "lilac"
  | "meadow"
  | "rose"
  | "honey"
  | "linen"
  | "mint"
  | "sun";

export type FlowerKind =
  | "tulip"
  | "daisy"
  | "bud"
  | "spire"
  | "seed"
  | "sprout"
  | "peach_tulip"
  | "lilac"
  | "pom"
  | "cone"
  | "marigold"
  | "sunflower";

export interface ToneSwatch {
  bg: string;
  fill: string;
  ink: string;
  accent: string;
  softRing: string;
  dot: string;
}

export const PASTEL_PALETTE: Record<PastelTone, ToneSwatch> = {
  sky: {
    bg: "#EEF5FC",
    fill: "#D2E4F6",
    ink: "#1E3E5E",
    accent: "#4A82B5",
    softRing: "#9ABCE0",
    dot: "#5B92C4",
  },
  peach: {
    bg: "#FDF1EB",
    fill: "#F7D8CB",
    ink: "#6E2E1C",
    accent: "#C9755A",
    softRing: "#E4A893",
    dot: "#CF7D63",
  },
  lavender: {
    bg: "#F3F0FA",
    fill: "#DCD4EE",
    ink: "#3A2F63",
    accent: "#7D6CAE",
    softRing: "#B7AAD8",
    dot: "#8474B4",
  },
  sage: {
    bg: "#EEF7F1",
    fill: "#CEE4D4",
    ink: "#1F4430",
    accent: "#5A8F6B",
    softRing: "#9CC0A7",
    dot: "#609571",
  },
  caramel: {
    bg: "#F8F0E6",
    fill: "#E9D4BC",
    ink: "#4E341D",
    accent: "#A37449",
    softRing: "#C9A682",
    dot: "#A97B51",
  },
  mist: {
    bg: "#F2F5F8",
    fill: "#DCE4EB",
    ink: "#2F414F",
    accent: "#6C8396",
    softRing: "#B1C0CC",
    dot: "#738A9D",
  },
  apricot: {
    bg: "#FEF4EA",
    fill: "#F8DDC6",
    ink: "#643716",
    accent: "#CB8753",
    softRing: "#E4B38C",
    dot: "#D18D59",
  },
  lilac: {
    bg: "#F8EFF4",
    fill: "#EAD3E0",
    ink: "#562B47",
    accent: "#A96D91",
    softRing: "#CFA5BE",
    dot: "#AE7396",
  },
  meadow: {
    bg: "#F2F8EC",
    fill: "#D8E8C8",
    ink: "#2C471E",
    accent: "#6B964E",
    softRing: "#A9C691",
    dot: "#719B54",
  },
  rose: {
    bg: "#FCF0F4",
    fill: "#EED0DA",
    ink: "#632639",
    accent: "#B8667E",
    softRing: "#D69EAE",
    dot: "#BE6C84",
  },
  honey: {
    bg: "#FDF7E3",
    fill: "#F6E4AA",
    ink: "#4F3700",
    accent: "#C69422",
    softRing: "#DFC16E",
    dot: "#CC9B28",
  },
  linen: {
    bg: "#F7F4EE",
    fill: "#E9E1D2",
    ink: "#463D31",
    accent: "#8F7F68",
    softRing: "#C7BBA6",
    dot: "#94846D",
  },
  mint: {
    bg: "#EFF7F5",
    fill: "#D2E7E2",
    ink: "#1F443E",
    accent: "#5A948A",
    softRing: "#9FC4BD",
    dot: "#629A90",
  },
  sun: {
    bg: "#FEF7DA",
    fill: "#F9E59A",
    ink: "#453200",
    accent: "#E3A800",
    softRing: "#E6C652",
    dot: "#FFC20E",
  },
};
