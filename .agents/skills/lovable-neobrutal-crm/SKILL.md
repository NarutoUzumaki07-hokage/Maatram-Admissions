---
name: lovable-neobrutal-crm
description: >-
  Provides end-to-end design system, architecture, and component guidelines for building
  a polished, role-based Neo-Brutalist SaaS CRM. Activates whenever the user asks to build,
  refactor, style, or review UI, dashboards, design systems, data tables, Kanban views, or CRM features.
---

# Lovable Neo-Brutalist CRM Skill

Comprehensive guidelines for engineering a production-grade, multi-role CRM combining the clean UX feel of Lovable with bold, high-contrast Neo-Brutalist aesthetics.

## 1. Lovable Engineering & UX Feel
- **Tech Stack Baseline:** React, TypeScript, Tailwind CSS, shadcn/ui primitives, and Lucide React icons.
- **SaaS Polish:** Provide generous whitespace, clear typographic hierarchy, collapsible responsive sidebars, thoughtful empty states with actionable primary CTAs, sonner/toast notifications on mutations, and micro-interactions with immediate visual feedback (`transform: translate(-2px, -2px)` on hover).
- **Zero Clutter:** Ensure high information density without raw HTML appearance. Group related actions, format numbers consistently, and use accessible contrast across all viewports.

## 2. Neo-Brutalist Visual Tokens
- **Border Radius:** Sharp `0px` (or `2px` maximum) across cards, dialogs, badges, and controls.
- **Borders:** High-contrast solid `2px` to `3px` `#000000` on structural containers and interactive controls.
- **Hard Offset Shadows:**
  - Standard cards, interactive buttons, floating modals: `4px 4px 0px #000000` (hover: `6px 6px 0px #000000`, active: `1px 1px 0px #000000`).
  - Compact elements (inputs, tags, search bars, status badges): `2px 2px 0px #000000`.
- **Typography:**
  - Headings & Brand: Bold geometric sans (`Space Grotesk` or `Plus Jakarta Sans`, font weights 700 to 900).
  - Data Values, IDs, Currency & Metrics: Monospace (`JetBrains Mono` or `DM Mono`).
  - Body & Labels: Sans-serif (`Plus Jakarta Sans` or `Inter`, font weights 500 to 700).

## 3. Anti-Fatigue CRM Rules
- **Surface Hierarchy:**
  - Canvas / Background: Warm off-white (`#FAF9F6`).
  - Content Cards & Data Containers: Pure white (`#FFFFFF`).
  - Sticky Headers & Toolbars: White with translucent backdrop blur and black bottom divider.
- **Table Density & Restraint:**
  - Do NOT apply hard offset shadows to individual table rows to prevent visual vibration and cognitive fatigue during extended workflows.
  - Keep dense tabular data clean and flat, using `1.5px solid #000000` horizontal dividers.
  - Reserve hard offset shadows exclusively for interactive triggers: buttons, dropdown triggers, draggable Kanban cards, and modals.

## 4. Multi-Role Accent System
Role-based theming is driven by the CSS variable `--role-accent` and `--role-accent-foreground`, applied strictly to active sidebar navigation items, primary role CTAs, and role badges:

| Role | Role Key | Accent Color (`--role-accent`) | Hex |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin` | Electric Violet | `#A855F7` |
| **Sales Manager** | `sales_manager` | Hot Coral | `#FF6B6B` |
| **Sales Rep** | `sales_rep` | Cyber Yellow | `#FFE600` |
| **Support Agent** | `support_agent` | Mint Green | `#4ADE80` |

### Role Scope Implementation
- When the active user or role changes, set `data-role="<role_key>"` on the dashboard shell or apply CSS variables locally.
- Keep table data text `#000000` regardless of role; only accents and role pills take the accent color.

## 5. RBAC Guardrails (`<RoleGate>`)
Restrict privileged actions (such as deleting records, viewing company billing, modifying user accounts, or bulk CSV exports) behind the reusable `<RoleGate>` component:

```tsx
import React from 'react';

export type UserRole = 'admin' | 'sales_manager' | 'sales_rep' | 'support_agent';

interface RoleGateProps {
  allowedRoles: UserRole[];
  userRole: UserRole;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export function RoleGate({ allowedRoles, userRole, children, fallback = null }: RoleGateProps) {
  if (!allowedRoles.includes(userRole)) {
    return <>{fallback}</>;
  }
  return <>{children}</>;
}
```
