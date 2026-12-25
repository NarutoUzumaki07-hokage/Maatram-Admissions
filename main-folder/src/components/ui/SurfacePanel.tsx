import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import { TinyBloomDot } from "./Botanicals";

export function SurfacePanel({
  title,
  subtitle,
  headerRight,
  className = "",
  children,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  headerRight?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={`rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] p-5 sm:p-6 ${className}`.trim()}
    >
      {(title || subtitle || headerRight) && (
        <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
          {(title || subtitle) && (
            <div>
              {title && (
                <h2 className="font-serif text-[28px] font-semibold leading-none tracking-tight text-[#24211D] sm:text-[32px]">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="mt-1.5 text-xs font-medium tabular-nums text-[#6B655D]">
                  {subtitle}
                </p>
              )}
            </div>
          )}
          {headerRight}
        </header>
      )}
      {children}
    </section>
  );
}

export function BloomProgressStrip({
  items,
  onAdd,
  addLabel = "Add item",
}: {
  items: readonly { id: string; color: string; filled: boolean }[];
  onAdd?: () => void;
  addLabel?: string;
}) {
  return (
    <div className="flex max-w-full items-center gap-2.5">
      <div
        aria-hidden="true"
        className="relative flex max-w-[calc(100vw-11rem)] items-center gap-1.5 overflow-x-auto py-1 sm:max-w-none sm:gap-2"
      >
        <span className="pointer-events-none absolute inset-x-1 top-1/2 h-px -translate-y-1/2 bg-[#DED9CF]" />
        {items.map((item) => (
          <span
            key={item.id}
            className="relative z-10 flex shrink-0 rounded-full bg-[#FAF8F3]"
          >
            <TinyBloomDot color={item.color} filled={item.filled} />
          </span>
        ))}
      </div>

      {onAdd && (
        <button
          type="button"
          aria-label={addLabel}
          onClick={onAdd}
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[rgba(38,33,27,0.12)] bg-white/70 text-[#24211D] hover:border-[rgba(38,33,27,0.22)] hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] motion-safe:transition-colors duration-200"
        >
          <Plus size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
