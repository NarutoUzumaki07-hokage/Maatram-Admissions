import type { DashboardRole } from "./roles";

const SESSION_KEY = "maatram_admin_session";

export interface AdminSession {
  email: string;
  secret: string;
  role: DashboardRole;
}

export function readAdminSession(): AdminSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AdminSession>;
    if (typeof parsed.secret !== "string" || !parsed.secret) return null;
    return {
      email: typeof parsed.email === "string" ? parsed.email : "",
      secret: parsed.secret,
      role: parsed.role === "tv_admin" || parsed.role === "pv_admin" ? parsed.role : "super_admin",
    };
  } catch {
    return null;
  }
}

export function saveAdminSession(session: AdminSession): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage quota errors
  }
}

export function clearAdminSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}
