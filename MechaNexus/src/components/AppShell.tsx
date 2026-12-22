"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ChevronDown, LayoutDashboard, LogOut, Users } from "lucide-react";
import type { UserRole } from "@/lib/scope";
import { Brand } from "./Brand";
import "./workspace.css";

const roles = {
  ward_incharge: "Ward in-charge",
  dept_head: "Department head",
  admin: "Administrator",
};

const pages = [
  { href: "/", name: "Overview", icon: LayoutDashboard },
  { href: "/roster", name: "Student roster", icon: Users },
];

interface AppShellProps {
  staff: { name: string; email: string; role: UserRole };
  children: ReactNode;
}

export function AppShell({ staff, children }: AppShellProps) {
  const path = usePathname();
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const initials = staff.name.replace(/^(Dr|Prof|Mr|Ms)\.\s*/i, "").split(" ").slice(0, 2).map(n => n[0]).join("");

  async function signOut() {
    setLeaving(true);
    setFailed(false);
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (!res.ok) throw new Error();
      window.location.replace("/login");
    } catch {
      setLeaving(false);
      setFailed(true);
    }
  }

  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <Link href="/" className="home"><Brand /></Link>
          <nav aria-label="Workspace">
            {pages.map(({ href, name, icon: Icon }) => (
              <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
                <Icon size={18} />{name}
              </Link>
            ))}
          </nav>
          <button className="profile" popoverTarget="account" aria-label="Account menu">
            <span className="avatar">{initials}</span>
            <span className="identity">{staff.name}<small>{roles[staff.role]}</small></span>
            <ChevronDown size={16} />
          </button>
          <div popover="auto" id="account" className="panel">
            <strong>{staff.name}</strong>
            <span>{roles[staff.role]}</span>
            <span>{staff.email}</span>
            <button type="button" onClick={signOut} disabled={leaving}>
              <LogOut size={17} />{leaving ? "Signing out…" : "Sign out"}
            </button>
            {failed && <p role="alert">Couldn’t sign out. Please try again.</p>}
          </div>
        </div>
      </header>
      <main className="wrap workspace">{children}</main>
    </>
  );
}
