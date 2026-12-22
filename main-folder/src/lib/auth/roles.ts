export type DashboardRole = "super_admin" | "pv_admin" | "tv_admin";
export type RoleTone = "honey" | "sage" | "lavender";

export interface DashboardRoleMeta {
  id: DashboardRole;
  label: string;
  shortCode: string;
  badge: string;
  scope: string;
  tagline: string;
  tone: RoleTone;
  capabilities: readonly string[];
}

export const DASHBOARD_ROLES: readonly DashboardRoleMeta[] = [
  {
    id: "super_admin",
    label: "Super Admin",
    shortCode: "SA",
    badge: "Full Command",
    scope: "Global Operations & Approvals",
    tagline: "Full pipeline oversight, OCR audits, server health & final admissions decisions.",
    tone: "honey",
    capabilities: ["OCR Server & Health", "Manual Verification", "Final Decisions"],
  },
  {
    id: "pv_admin",
    label: "PV Admin",
    shortCode: "PV",
    badge: "Field Audit",
    scope: "Physical Verification",
    tagline: "Coordinate district field visits, household verification & original document audits.",
    tone: "sage",
    capabilities: ["District Field Queue", "Home Visit Checks", "Original Doc Audit"],
  },
  {
    id: "tv_admin",
    label: "TV Admin",
    shortCode: "TV",
    badge: "Tele-Verify",
    scope: "Tele-Verification",
    tagline: "Conduct structured scholar interviews, family income checks & readiness screening.",
    tone: "lavender",
    capabilities: ["Tele-Verify Queue", "Call Screening", "Eligibility Review"],
  },
] as const;

export function isDashboardRole(value: string): value is DashboardRole {
  return value === "super_admin" || value === "pv_admin" || value === "tv_admin";
}

export function getRoleMeta(role: DashboardRole): DashboardRoleMeta {
  return DASHBOARD_ROLES.find((r) => r.id === role) ?? DASHBOARD_ROLES[0];
}
