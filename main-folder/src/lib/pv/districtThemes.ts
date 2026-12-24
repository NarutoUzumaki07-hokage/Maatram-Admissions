import {
  Anchor,
  Castle,
  CloudFog,
  Crown,
  Droplets,
  Flame,
  Landmark,
  Layers,
  MapPin,
  Mountain,
  Shield,
  Sparkles,
  Sunrise,
  Trees,
  Waves,
  type LucideIcon,
} from "lucide-react";

export interface DistrictTheme {
  icon: LucideIcon;
  bg: string;
  border: string;
  ink: string;
  label: string;
}

const DEFAULT_THEME: DistrictTheme = {
  icon: MapPin,
  bg: "#DCEEE2",
  border: "#72A481",
  ink: "#1F4430",
  label: "Tamil Nadu",
};

const DISTRICT_THEMES: Record<string, DistrictTheme> = {
  madurai: { icon: Landmark, bg: "#FDF1E1", border: "#DFA864", ink: "#7A4212", label: "Temple City" },
  chennai: { icon: Waves, bg: "#E7F5FA", border: "#70B4CB", ink: "#155166", label: "Marina Coast" },
  coimbatore: { icon: Mountain, bg: "#EBF6F0", border: "#75B193", ink: "#1A4B34", label: "Western Ghats" },
  ariyalur: { icon: Layers, bg: "#F8F1E5", border: "#CCB084", ink: "#5C4020", label: "Fossil & Limestone" },
  salem: { icon: Trees, bg: "#EFF7EB", border: "#89BC72", ink: "#2B501B", label: "Yercaud Hills" },
  tiruchirappalli: { icon: Castle, bg: "#FAF0EA", border: "#D99B83", ink: "#6B3420", label: "Rockfort" },
  thanjavur: { icon: Crown, bg: "#FEF6DB", border: "#DCBA5E", ink: "#5C4100", label: "Brihadeeswarar" },
  kanyakumari: { icon: Sunrise, bg: "#FFF0EB", border: "#E39B80", ink: "#7A2E1A", label: "Sunrise Cape" },
  kanniyakumari: { icon: Sunrise, bg: "#FFF0EB", border: "#E39B80", ink: "#7A2E1A", label: "Sunrise Cape" },
  nilgiris: { icon: CloudFog, bg: "#EDF2FA", border: "#8BA3CD", ink: "#233A63", label: "Blue Mountains" },
  thoothukudi: { icon: Anchor, bg: "#E9F6F5", border: "#6FB3AC", ink: "#134E4A", label: "Pearl Port" },
  kanchipuram: { icon: Sparkles, bg: "#F3EDF9", border: "#AD91CC", ink: "#422B61", label: "Silk & Temples" },
  kancheepuram: { icon: Sparkles, bg: "#F3EDF9", border: "#AD91CC", ink: "#422B61", label: "Silk & Temples" },
  tirunelveli: { icon: Droplets, bg: "#ECF4FC", border: "#7AADDA", ink: "#1D4268", label: "Tamirabarani" },
  erode: { icon: Flame, bg: "#FEF7E0", border: "#DCBE54", ink: "#5B4400", label: "Turmeric City" },
  vellore: { icon: Shield, bg: "#EFF2F6", border: "#96A6BC", ink: "#2D3E52", label: "Vellore Fort" },
  dindigul: { icon: Castle, bg: "#FAF1EC", border: "#D4A388", ink: "#66371F", label: "Hill Fort" },
  theni: { icon: Mountain, bg: "#ECF6EE", border: "#7AB588", ink: "#1E4D2B", label: "Cardamom Hills" },
  cuddalore: { icon: Waves, bg: "#E9F4FA", border: "#7BB1CE", ink: "#184B66", label: "Coast" },
  nagapattinam: { icon: Anchor, bg: "#EBF5F7", border: "#77B1BD", ink: "#174A54", label: "Harbor" },
  ramanathapuram: { icon: Landmark, bg: "#FDF0EB", border: "#DDA08A", ink: "#723420", label: "Rameswaram" },
};

export function getDistrictTheme(districtName: string | null | undefined): DistrictTheme {
  const key = (districtName ?? "").trim().toLowerCase();
  return DISTRICT_THEMES[key] ?? DEFAULT_THEME;
}
