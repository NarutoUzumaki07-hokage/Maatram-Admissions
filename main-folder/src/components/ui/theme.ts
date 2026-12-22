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
    bg: "#E7F0F9",
    fill: "#C9DDF2",
    ink: "#1E3E5E",
    accent: "#4A82B5",
    softRing: "#9ABCE0",
    dot: "#5B92C4",
  },
  peach: {
    bg: "#FBECE5",
    fill: "#F3CFC1",
    ink: "#6E2E1C",
    accent: "#C9755A",
    softRing: "#E4A893",
    dot: "#CF7D63",
  },
  lavender: {
    bg: "#EFEBF7",
    fill: "#D5CCE9",
    ink: "#3A2F63",
    accent: "#7D6CAE",
    softRing: "#B7AAD8",
    dot: "#8474B4",
  },
  sage: {
    bg: "#E8F2EB",
    fill: "#C5DCCB",
    ink: "#1F4430",
    accent: "#5A8F6B",
    softRing: "#9CC0A7",
    dot: "#609571",
  },
  caramel: {
    bg: "#F3EAE0",
    fill: "#E2CBB2",
    ink: "#4E341D",
    accent: "#A37449",
    softRing: "#C9A682",
    dot: "#A97B51",
  },
  mist: {
    bg: "#EDF1F4",
    fill: "#D4DDE4",
    ink: "#2F414F",
    accent: "#6C8396",
    softRing: "#B1C0CC",
    dot: "#738A9D",
  },
  apricot: {
    bg: "#FCEFE4",
    fill: "#F4D6BE",
    ink: "#643716",
    accent: "#CB8753",
    softRing: "#E4B38C",
    dot: "#D18D59",
  },
  lilac: {
    bg: "#F4EAF0",
    fill: "#E3CAD9",
    ink: "#562B47",
    accent: "#A96D91",
    softRing: "#CFA5BE",
    dot: "#AE7396",
  },
  meadow: {
    bg: "#EDF4E6",
    fill: "#CFE1BE",
    ink: "#2C471E",
    accent: "#6B964E",
    softRing: "#A9C691",
    dot: "#719B54",
  },
  rose: {
    bg: "#F8EAEE",
    fill: "#E8C7D1",
    ink: "#632639",
    accent: "#B8667E",
    softRing: "#D69EAE",
    dot: "#BE6C84",
  },
  honey: {
    bg: "#FAF2DC",
    fill: "#F1DC9E",
    ink: "#4F3700",
    accent: "#C69422",
    softRing: "#DFC16E",
    dot: "#CC9B28",
  },
  linen: {
    bg: "#F3EFE8",
    fill: "#E2D9C9",
    ink: "#463D31",
    accent: "#8F7F68",
    softRing: "#C7BBA6",
    dot: "#94846D",
  },
  mint: {
    bg: "#E9F2F0",
    fill: "#C9DFDA",
    ink: "#1F443E",
    accent: "#5A948A",
    softRing: "#9FC4BD",
    dot: "#629A90",
  },
  sun: {
    bg: "#FDF4D4",
    fill: "#F6DF8D",
    ink: "#453200",
    accent: "#E3A800",
    softRing: "#E6C652",
    dot: "#FFC20E",
  },
};
