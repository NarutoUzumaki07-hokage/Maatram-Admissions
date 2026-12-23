"use client";

import { useState } from "react";
import { MaatramMeadowBanner } from "./Botanicals";
import { BATCH_MOODS, INITIAL_TILES, type QueueTile } from "./mockData";
import QueueGrid from "./QueueGrid";
import SideWidgets from "./SideWidgets";

const EXTRA_QUEUES: Omit<QueueTile, "id">[] = [
  {
    title: "Trichy Queue",
    unitLabel: "batches",
    subtitleDone: "Done",
    current: 0,
    target: 3,
    tone: "sky",
    flower: "tulip",
    icon: "map-pin",
    districtNote: "Tiruchirappalli zonal desk · 3 fresh packets",
  },
  {
    title: "Salem Queue",
    unitLabel: "batches",
    subtitleDone: "Done",
    current: 0,
    target: 2,
    tone: "peach",
    flower: "peach_tulip",
    icon: "building",
    districtNote: "Salem intake cluster · pending scan check",
  },
  {
    title: "Scholarship Renewal",
    unitLabel: "batches",
    subtitleDone: "Renewals ready",
    current: 0,
    target: 4,
    tone: "sage",
    flower: "marigold",
    icon: "award",
    districtNote: "Continuing scholars · semester verification",
  },
  {
    title: "Hostel Requests",
    unitLabel: "batches",
    subtitleDone: "All assigned",
    current: 0,
    target: 2,
    tone: "lavender",
    flower: "lilac",
    icon: "home",
    districtNote: "Residential allotment · distance review",
  },
];

export default function TestCompPage() {
  const [tiles, setTiles] = useState<QueueTile[]>(INITIAL_TILES);
  const [selectedId, setSelectedId] = useState<string>(INITIAL_TILES[0].id);
  const [moodId, setMoodId] = useState<string>(
    BATCH_MOODS[Math.min(2, BATCH_MOODS.length - 1)].id
  );
  const [extraCount, setExtraCount] = useState<number>(0);

  const selectedTile =
    tiles.find((tile) => tile.id === selectedId) ?? tiles[0];

  function handleToggle(id: string) {
    setTiles((prev) =>
      prev.map((tile) =>
        tile.id !== id
          ? tile
          : { ...tile, current: tile.current >= tile.target ? 0 : tile.target }
      )
    );
  }

  function handleStep(delta: number) {
    setTiles((prev) =>
      prev.map((tile) => {
        if (tile.id !== selectedTile.id) return tile;
        const next = Math.round((tile.current + delta) * 10) / 10;
        return { ...tile, current: Math.min(tile.target, Math.max(0, next)) };
      })
    );
  }

  function handleAdd() {
    const template = EXTRA_QUEUES[extraCount % EXTRA_QUEUES.length];
    const id = `extra-${extraCount + 1}`;
    const cycleSuffix =
      extraCount >= EXTRA_QUEUES.length
        ? ` ${Math.floor(extraCount / EXTRA_QUEUES.length) + 1}`
        : "";
    setTiles((prev) => [
      ...prev,
      { ...template, id, title: `${template.title}${cycleSuffix}` },
    ]);
    setSelectedId(id);
    setExtraCount((count) => count + 1);
  }

  return (
    <main className="min-h-dvh bg-[#FDFCF9] text-[#24211D] px-3 py-3 sm:px-5 sm:py-4">
      <div className="mx-auto max-w-[1440px] space-y-4">
        <MaatramMeadowBanner tiles={tiles} />
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_316px] gap-4 items-start">
          <QueueGrid
            tiles={tiles}
            selectedId={selectedTile.id}
            onSelect={setSelectedId}
            onToggle={handleToggle}
            onAdd={handleAdd}
          />
          <SideWidgets
            tile={selectedTile}
            moodId={moodId}
            onMoodChange={setMoodId}
            onStep={handleStep}
          />
        </div>
      </div>
    </main>
  );
}
