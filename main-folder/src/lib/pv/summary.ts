export type PvStatus = "pending" | "assigned" | "completed" | "selected";
export type DistrictSort = "urgent" | "most" | "az";

export interface PvApplicantInput {
  id: string;
  district: string;
  pvStatus: PvStatus;
  volunteerId?: string;
  flagCount?: number;
}

export interface PvVolunteer {
  id: string;
  name: string;
  phone: string;
  district: string;
  assignedCount: number;
  pvCount: number;
}

export interface DistrictRollup {
  district: string;
  total: number;
  pending: number;
  assigned: number;
  completed: number;
  selected: number;
  volunteerCount: number;
  flaggedCount: number;
  completionPct: number;
  urgency: "no_volunteers" | "pending" | "done" | "empty";
}

function normalizeDistrict(raw: string | null | undefined): string {
  return (raw ?? "").trim() || "Unspecified";
}

export function buildDistrictRollups(
  allDistricts: string[],
  applicants: PvApplicantInput[],
  volunteers: PvVolunteer[],
): DistrictRollup[] {
  const map = new Map<string, DistrictRollup>();
  const keyByLower = new Map<string, string>();

  function ensure(name: string): DistrictRollup {
    const clean = normalizeDistrict(name);
    const lower = clean.toLowerCase();
    const existingKey = keyByLower.get(lower);
    if (existingKey) return map.get(existingKey)!;
    const row: DistrictRollup = {
      district: clean,
      total: 0,
      pending: 0,
      assigned: 0,
      completed: 0,
      selected: 0,
      volunteerCount: 0,
      flaggedCount: 0,
      completionPct: 0,
      urgency: "empty",
    };
    map.set(clean, row);
    keyByLower.set(lower, clean);
    return row;
  }

  for (const name of allDistricts) ensure(name);

  for (const app of applicants) {
    const row = ensure(app.district);
    row.total += 1;
    if (app.pvStatus === "selected") row.selected += 1;
    else if (app.pvStatus === "completed") row.completed += 1;
    else if (app.pvStatus === "assigned") row.assigned += 1;
    else row.pending += 1;
    if ((app.flagCount ?? 0) > 0) row.flaggedCount += 1;
  }

  for (const vol of volunteers) {
    ensure(vol.district).volunteerCount += 1;
  }

  for (const row of map.values()) {
    row.completionPct =
      row.total > 0 ? Math.round(((row.completed + row.selected) / row.total) * 100) : 0;
    if (row.total === 0) row.urgency = "empty";
    else if (row.pending > 0 && row.volunteerCount === 0) row.urgency = "no_volunteers";
    else if (row.pending > 0) row.urgency = "pending";
    else row.urgency = "done";
  }

  return Array.from(map.values());
}

const URGENCY_RANK: Record<DistrictRollup["urgency"], number> = {
  no_volunteers: 0,
  pending: 1,
  done: 2,
  empty: 3,
};

export function sortAndFilterDistricts(
  rows: DistrictRollup[],
  opts: { query?: string; sort?: DistrictSort; activeOnly?: boolean },
): DistrictRollup[] {
  const q = (opts.query ?? "").trim().toLowerCase();
  const sort = opts.sort ?? "urgent";

  const filtered = rows.filter((row) => {
    if (opts.activeOnly && row.total === 0) return false;
    if (q && !row.district.toLowerCase().includes(q)) return false;
    return true;
  });

  return filtered.sort((a, b) => {
    if (sort === "az") return a.district.localeCompare(b.district);
    if (sort === "most") return b.total - a.total || b.pending - a.pending || a.district.localeCompare(b.district);
    const rankDiff = URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency];
    if (rankDiff !== 0) return rankDiff;
    return b.pending - a.pending || b.total - a.total || a.district.localeCompare(b.district);
  });
}

export function rankVolunteers(
  volunteers: PvVolunteer[],
  districtFilter?: string | null,
): PvVolunteer[] {
  const target = (districtFilter ?? "").trim().toLowerCase();
  const filtered = target
    ? volunteers.filter((v) => v.district.trim().toLowerCase() === target)
    : volunteers;
  return [...filtered].sort(
    (a, b) => b.pvCount - a.pvCount || b.assignedCount - a.assignedCount || a.name.localeCompare(b.name),
  );
}
