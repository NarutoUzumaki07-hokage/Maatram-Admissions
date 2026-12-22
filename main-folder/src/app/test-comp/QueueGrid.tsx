"use client";

import {
  Award,
  BadgeCheck,
  Building2,
  Compass,
  FileText,
  FolderCheck,
  Home,
  IdCard,
  MapPin,
  PhoneCall,
  ScanLine,
  Sprout,
  Target,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { BloomProgressStrip, PastelTile, SurfacePanel } from "@/components/ui";
import { TONE_PALETTE, type QueueTile, type TileIconKey } from "./mockData";

const TILE_ICONS: Record<TileIconKey, LucideIcon> = {
  "file-text": FileText,
  award: Award,
  "id-card": IdCard,
  wallet: Wallet,
  users: Users,
  "map-pin": MapPin,
  building: Building2,
  compass: Compass,
  "phone-call": PhoneCall,
  home: Home,
  target: Target,
  "scan-line": ScanLine,
  "folder-check": FolderCheck,
  "badge-check": BadgeCheck,
};

export default function QueueGrid({
  tiles,
  selectedId,
  onSelect,
  onToggle,
  onAdd,
}: {
  tiles: QueueTile[];
  selectedId: string;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  onAdd: () => void;
}) {
  const doneCount = tiles.filter(
    (tile) => tile.target > 0 && tile.current >= tile.target,
  ).length;

  return (
    <SurfacePanel
      title="Admissions"
      subtitle={`${doneCount} of ${tiles.length} cleared`}
      headerRight={
        <BloomProgressStrip
          items={tiles.map((tile) => ({
            id: tile.id,
            color: TONE_PALETTE[tile.tone].dot,
            filled: tile.target > 0 && tile.current >= tile.target,
          }))}
          onAdd={onAdd}
          addLabel="Add queue"
        />
      }
    >
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4">
        {tiles.map((tile) => {
          const Icon = TILE_ICONS[tile.icon];
          const ratio =
            tile.target > 0
              ? Math.min(1, Math.max(0, tile.current / tile.target))
              : 0;
          const isDone = ratio >= 1;
          const isPartial = ratio > 0 && ratio < 1;
          const isProgressLabel = /^\d+(?:\.\d+)?\s*\/|^not yet/i.test(
            tile.subtitleDone,
          );
          const subtitle = isPartial
            ? `${tile.current} / ${tile.target} ${tile.unitLabel}`
            : isDone
              ? isProgressLabel
                ? tile.target === 1
                  ? "Done"
                  : `${tile.target} ${tile.unitLabel}`
                : tile.subtitleDone
              : tile.target === 1
                ? "Not yet"
                : `0 / ${tile.target} ${tile.unitLabel}`;

          return (
            <PastelTile
              key={tile.id}
              tone={tile.tone}
              flower={tile.flower}
              icon={
                <Icon
                  size={15}
                  strokeWidth={isPartial ? 1.9 : 1.8}
                  aria-hidden="true"
                />
              }
              title={tile.title}
              subtitle={subtitle}
              current={tile.current}
              target={tile.target}
              badgeText={tile.badgeText}
              showMenu={tile.showMenu}
              selected={tile.id === selectedId}
              onSelect={() => onSelect(tile.id)}
              onToggle={() => onToggle(tile.id)}
            />
          );
        })}

        <button
          type="button"
          onClick={onAdd}
          className="flex min-h-[156px] w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-[20px] border border-dashed border-[rgba(38,33,27,0.16)] bg-transparent text-[#5C564E] hover:border-[rgba(38,33,27,0.3)] hover:bg-[#EFEBE3]/70 hover:text-[#24211D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] sm:min-h-[164px] motion-safe:transition-colors duration-200"
        >
          <Sprout size={18} strokeWidth={1.8} aria-hidden="true" />
          <span className="text-xs font-medium">Add queue</span>
        </button>
      </div>
    </SurfacePanel>
  );
}
