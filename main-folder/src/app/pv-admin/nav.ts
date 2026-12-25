import { Award, Map as MapIcon, MapPinned, ShieldCheck } from "lucide-react";

export const PV_NAV = [
  { href: "/pv-admin", label: "Physical Verify", icon: ShieldCheck },
  { href: "/pv-admin/districts", label: "Students & Volunteers", icon: MapPinned },
  { href: "/pv-admin/map", label: "Map View", icon: MapIcon },
  { href: "/pv-admin/selected", label: "Selected", icon: Award },
];
