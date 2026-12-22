import { PASTEL_PALETTE, type FlowerKind, type PastelTone } from "@/components/ui/theme";

export type TileTone = PastelTone;
export type { FlowerKind };

export type TileIconKey =
  | "file-text"
  | "award"
  | "id-card"
  | "wallet"
  | "users"
  | "map-pin"
  | "building"
  | "compass"
  | "phone-call"
  | "home"
  | "target"
  | "scan-line"
  | "folder-check"
  | "badge-check";

export interface QueueTile {
  id: string;
  title: string;
  unitLabel: string;
  subtitleDone: string;
  current: number;
  target: number;
  badgeText?: string;
  showMenu?: boolean;
  tone: TileTone;
  flower: FlowerKind;
  icon: TileIconKey;
  districtNote: string;
}

export const TONE_PALETTE = PASTEL_PALETTE;

export const INITIAL_TILES: QueueTile[] = [
  {
    id: "marksheets-12",
    title: "12th Marksheets",
    unitLabel: "batches",
    subtitleDone: "8 batches",
    current: 8,
    target: 8,
    badgeText: "30",
    tone: "sky",
    flower: "tulip",
    icon: "file-text",
    districtNote: "All HSC scans matched with register numbers across state boards.",
  },
  {
    id: "marksheets-10",
    title: "10th Marksheets",
    unitLabel: "verified",
    subtitleDone: "45 verified",
    current: 45,
    target: 45,
    tone: "peach",
    flower: "daisy",
    icon: "award",
    districtNote: "SSLC birth dates and parent names confirmed with no mismatches.",
  },
  {
    id: "aadhaar-checks",
    title: "Aadhaar Checks",
    unitLabel: "batches",
    subtitleDone: "4.5 / 8 batches",
    current: 4.5,
    target: 8,
    tone: "lavender",
    flower: "bud",
    icon: "id-card",
    districtNote: "3.5 batches queued for blurred address-side re-verification.",
  },
  {
    id: "income-certs",
    title: "Income Certs",
    unitLabel: "batches",
    subtitleDone: "11 batches",
    current: 11,
    target: 11,
    badgeText: "19",
    tone: "sage",
    flower: "spire",
    icon: "wallet",
    districtNote: "Tahsildar seals and validity dates cleared for the current cycle.",
  },
  {
    id: "community-certs",
    title: "Community Certs",
    unitLabel: "checked",
    subtitleDone: "20 checked",
    current: 20,
    target: 20,
    badgeText: "13",
    tone: "caramel",
    flower: "seed",
    icon: "users",
    districtNote: "Category entries aligned across application and scanned certificates.",
  },
  {
    id: "chennai-queue",
    title: "Chennai Queue",
    unitLabel: "batches",
    subtitleDone: "0 / 2 batches",
    current: 0,
    target: 2,
    tone: "mist",
    flower: "sprout",
    icon: "map-pin",
    districtNote: "North and South Chennai folders assigned for morning review.",
  },
  {
    id: "madurai-queue",
    title: "Madurai Queue",
    unitLabel: "batch",
    subtitleDone: "Done",
    current: 1,
    target: 1,
    badgeText: "48",
    tone: "apricot",
    flower: "peach_tulip",
    icon: "building",
    districtNote: "All Madurai regional scholar packets reviewed and signed off.",
  },
  {
    id: "coimbatore",
    title: "Coimbatore",
    unitLabel: "batch",
    subtitleDone: "Done",
    current: 1,
    target: 1,
    badgeText: "2",
    tone: "lilac",
    flower: "lilac",
    icon: "compass",
    districtNote: "Western zone desk cleared Pollachi and Coimbatore city files.",
  },
  {
    id: "tele-verify",
    title: "Tele-Verify",
    unitLabel: "batch",
    subtitleDone: "Done",
    current: 1,
    target: 1,
    badgeText: "3",
    tone: "meadow",
    flower: "pom",
    icon: "phone-call",
    districtNote: "Volunteer call notes completed for shortlisted family contacts.",
  },
  {
    id: "home-visits",
    title: "Home Visits",
    unitLabel: "batch",
    subtitleDone: "Done",
    current: 1,
    target: 1,
    badgeText: "6w",
    showMenu: true,
    tone: "rose",
    flower: "cone",
    icon: "home",
    districtNote: "Six-week field verification schedule logged by regional mentors.",
  },
  {
    id: "cutoff-490",
    title: "Cutoff 490+",
    unitLabel: "batches",
    subtitleDone: "490+ cutoff",
    current: 8,
    target: 8,
    tone: "honey",
    flower: "marigold",
    icon: "target",
    districtNote: "Priority high-score cohort double-checked against board totals.",
  },
  {
    id: "duplicate-scan",
    title: "Duplicate Scan",
    unitLabel: "run",
    subtitleDone: "Not yet",
    current: 0,
    target: 1,
    tone: "linen",
    flower: "sprout",
    icon: "scan-line",
    districtNote: "Pending final cross-district check on phone and register numbers.",
  },
  {
    id: "docs-archive",
    title: "Docs Archive",
    unitLabel: "batches",
    subtitleDone: "0 / 15 batches",
    current: 0,
    target: 15,
    tone: "mint",
    flower: "sprout",
    icon: "folder-check",
    districtNote: "Ready to archive verified PDFs once pending district queues clear.",
  },
  {
    id: "final-approval",
    title: "Final Approval",
    unitLabel: "batch",
    subtitleDone: "Done",
    current: 1,
    target: 1,
    tone: "sun",
    flower: "sunflower",
    icon: "badge-check",
    districtNote: "Cleared scholars moved into the Maatram committee sign-off tray.",
  },
];

export const BATCH_MOODS: readonly {
  id: string;
  label: string;
  color: string;
  summary: string;
}[] = [
  {
    id: "backed-up",
    label: "Backed up",
    color: "#E8C9BF",
    summary: "A few districts need extra review hands today.",
  },
  {
    id: "steady",
    label: "Steady",
    color: "#E5DAC9",
    summary: "Batches are moving at a calm, even pace.",
  },
  {
    id: "smooth",
    label: "Smooth",
    color: "#CFE1BE",
    summary: "Most document checks are clearing on first pass.",
  },
  {
    id: "ready",
    label: "Ready",
    color: "#F6DF8D",
    summary: "Verification queues are clear for final sign-off.",
  },
];
