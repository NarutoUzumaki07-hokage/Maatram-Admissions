"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowLeft, ClipboardCheck, FileCheck2, History, LayoutDashboard,
  LogOut, PanelLeftClose, ScanLine, ShieldCheck, Upload, Users, FolderSync,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/applicants", label: "All applicants", icon: Users },
  { href: "/review", label: "Manual review", icon: ClipboardCheck },
  { href: "/importer", label: "CSV importer", icon: Upload },
  { href: "/importer/preview", label: "Preview & commit", icon: FileCheck2 },
  { href: "/fetcher", label: "Document fetcher", icon: FolderSync },
  { href: "/pipeline", label: "OCR pipeline", icon: ScanLine },
  { href: "/importer/history", label: "Import history", icon: History },
];

export default function AppShell({
  title,
  subtitle,
  roleLabel = "Super Admin",
  navItems,
  onLogout,
  hideHeader = false,
  fullBleed = false,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  roleLabel?: string;
  navItems?: { href: string; label: string; icon: React.ComponentType<{ size?: number }> }[];
  onLogout?: () => void;
  hideHeader?: boolean;
  fullBleed?: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleNav = navItems ?? NAV_ITEMS.filter((item) => item.href === "/dashboard");

  useEffect(() => {
    if (!mobileOpen) return;
    function close(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileOpen(false);
    }
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [mobileOpen]);

  function back() {
    if (window.history.length > 1) router.back();
    else router.push("/dashboard");
  }

  return (
    <div className={`admin flex min-h-dvh bg-[#FDFCF9] text-[#24211D] ${collapsed ? "compact" : ""}`}>
      {mobileOpen && (
        <button
          aria-label="Close menu"
          className="fixed inset-0 z-30 bg-[#24211D]/20 backdrop-blur-[2px] md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside className={`rail ${mobileOpen ? "open" : ""}`}>
        <button
          className="brand hover:bg-white/70 motion-safe:transition-colors"
          aria-label="Toggle navigation"
          aria-expanded={!collapsed}
          onClick={() => {
            if (mobileOpen) setMobileOpen(false);
            else setCollapsed(!collapsed);
          }}
        >
          <span className="mark">
            <Image
              src="/maatram-logo-round.png"
              alt="Maatram"
              width={36}
              height={36}
              className="h-full w-full scale-[1.08] object-cover"
            />
          </span>
          <span>Maatram</span>
          <PanelLeftClose size={17} className="ml-auto text-[#6B655D]" />
        </button>
        <nav aria-label="Main navigation">
          {visibleNav.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              title={label}
              aria-label={label}
              aria-current={pathname === href ? "page" : undefined}
              onClick={() => setMobileOpen(false)}
            >
              <Icon size={18} />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="mt-auto space-y-2">
          <div className="flex items-center gap-2.5 rounded-xl border border-[rgba(38,33,27,0.09)] bg-white/80 px-3 py-2.5 text-xs font-medium text-[#24211D]">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#FAF4DF] text-[#4A3500]">
              <ShieldCheck size={14} />
            </span>
            <span className="truncate">{roleLabel}</span>
          </div>
          {onLogout && (
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onLogout();
              }}
              aria-label="Log out"
              title="Log out"
              className="flex w-full items-center gap-2.5 rounded-xl border border-[rgba(38,33,27,0.09)] bg-white/70 px-3 py-2 text-xs font-medium text-[#5C564E] hover:border-[#DCB5A9] hover:bg-[#F7ECE9] hover:text-[#7A2E1D] motion-safe:transition-colors"
            >
              <LogOut size={16} />
              <span>Log out</span>
            </button>
          )}
        </div>
      </aside>
      <main
        className={
          fullBleed
            ? "min-w-0 flex-1 h-dvh overflow-hidden p-2 sm:p-3"
            : "mx-auto w-full max-w-[1440px] min-w-0 flex-1 space-y-4 px-4 pt-4 pb-16 md:px-6 md:pt-5 xl:px-8"
        }
      >
        {!hideHeader ? (
          <div className="flex flex-wrap items-center gap-3 border-b border-[rgba(38,33,27,0.09)] pb-4">
            <button
              className="mark md:hidden!"
              aria-label="Toggle navigation"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(!mobileOpen)}
            >
              <Image
                src="/maatram-logo-round.png"
                alt="Maatram"
                width={36}
                height={36}
                className="h-full w-full scale-[1.08] object-cover"
              />
            </button>
            <button
              className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-[rgba(38,33,27,0.09)] bg-white text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D] motion-safe:transition-colors"
              onClick={back}
              aria-label="Go back"
            >
              <ArrowLeft size={16} />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="font-serif text-2xl leading-tight font-semibold tracking-tight text-[#24211D] md:text-[26px]">{title}</h1>
              {subtitle && <p className="mt-0.5 text-xs text-[#6B655D]">{subtitle}</p>}
            </div>
            {actions}
          </div>
        ) : (
          <div className="flex items-center md:hidden">
            <button
              className="mark"
              aria-label="Toggle navigation"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(!mobileOpen)}
            >
              <Image
                src="/maatram-logo-round.png"
                alt="Maatram"
                width={36}
                height={36}
                className="h-full w-full scale-[1.08] object-cover"
              />
            </button>
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
