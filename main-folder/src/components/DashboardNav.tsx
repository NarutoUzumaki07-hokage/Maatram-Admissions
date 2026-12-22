"use client";

import React from "react";
import Link from "next/link";
import { Users, UserRoundX, ScanLine, Activity } from "lucide-react";

const tabs = [
  { id: "approved", label: "Applicants", icon: Users, href: "/dashboard?view=approved" },
  { id: "rejected", label: "Globally rejected", icon: UserRoundX, href: "/dashboard?view=rejected" },
  { id: "ocr", label: "OCR server", icon: ScanLine, href: "/dashboard?view=ocr" },
];

export default function DashboardNav({
  view,
  toolbarRight,
}: {
  view: "approved" | "rejected" | "ocr" | "history";
  toolbarRight?: React.ReactNode;
}) {
  const history = view === "history";
  const showOcrTabs = history || view === "ocr";
  return (
    <>
      {(showOcrTabs || toolbarRight) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {showOcrTabs ? (
            <nav className="ocr-nav" aria-label="OCR server">
              <Link href="/dashboard?view=ocr" aria-current={!history ? "page" : undefined}>
                <ScanLine size={15} />
                Student records
              </Link>
              <Link href="/dashboard?view=history" aria-current={history ? "page" : undefined}>
                <Activity size={15} />
                Health &amp; import history
              </Link>
            </nav>
          ) : (
            <div />
          )}
          {toolbarRight}
        </div>
      )}
      <nav className="dock" aria-label="Dashboard views">
        {tabs.map(({ id, label, icon: Icon, href }) => (
          <Link key={id} href={href} aria-current={id === (history ? "ocr" : view) ? "page" : undefined}>
            <Icon size={18} />
            {label}
          </Link>
        ))}
      </nav>
    </>
  );
}
