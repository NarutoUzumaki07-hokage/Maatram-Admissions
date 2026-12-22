"use client";

import { MeadowBanner } from "@/components/ui/Botanicals";
import type { QueueTile } from "./mockData";

export { FlowerStem, TinyBloomDot } from "@/components/ui/Botanicals";

export function MaatramMeadowBanner({ tiles }: { tiles: QueueTile[] }) {
  return (
    <MeadowBanner
      items={tiles.map((t) => ({
        id: t.id,
        tone: t.tone,
        flower: t.flower,
        completed: t.current >= t.target,
      }))}
    />
  );
}
