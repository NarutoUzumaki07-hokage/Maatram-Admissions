import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDistrictRollups,
  rankVolunteers,
  sortAndFilterDistricts,
  type PvVolunteer,
} from "./summary.ts";

const volunteers: PvVolunteer[] = [
  { id: "v1", name: "Arjun K.", phone: "9876543210", district: "Chennai", assignedCount: 4, pvCount: 12 },
  { id: "v2", name: "Priya R.", phone: "9876543211", district: "Chennai", assignedCount: 2, pvCount: 15 },
  { id: "v3", name: "Siva M.", phone: "9876543212", district: "Coimbatore", assignedCount: 5, pvCount: 6 },
];

test("buildDistrictRollups aggregates counts case-insensitively and flags zero-volunteer backlogs", () => {
  const rows = buildDistrictRollups(
    ["Chennai", "Madurai", "Coimbatore", "Erode"],
    [
      { id: "a1", district: "chennai", pvStatus: "selected" },
      { id: "a2", district: "Chennai", pvStatus: "pending", flagCount: 2 },
      { id: "a3", district: "Madurai", pvStatus: "pending" },
      { id: "a4", district: "Coimbatore", pvStatus: "assigned" },
    ],
    volunteers,
  );

  const byName = new Map(rows.map((r) => [r.district, r]));
  assert.equal(byName.get("Chennai")?.total, 2);
  assert.equal(byName.get("Chennai")?.selected, 1);
  assert.equal(byName.get("Chennai")?.volunteerCount, 2);
  assert.equal(byName.get("Chennai")?.completionPct, 50);
  assert.equal(byName.get("Chennai")?.flaggedCount, 1);
  assert.equal(byName.get("Chennai")?.urgency, "pending");

  assert.equal(byName.get("Madurai")?.volunteerCount, 0);
  assert.equal(byName.get("Madurai")?.urgency, "no_volunteers");

  assert.equal(byName.get("Coimbatore")?.urgency, "done");
  assert.equal(byName.get("Erode")?.urgency, "empty");
});

test("sortAndFilterDistricts puts urgent zero-volunteer districts first and supports search/activeOnly", () => {
  const rows = buildDistrictRollups(
    ["Chennai", "Madurai", "Coimbatore", "Erode"],
    [
      { id: "a1", district: "Chennai", pvStatus: "pending" },
      { id: "a2", district: "Chennai", pvStatus: "pending" },
      { id: "a3", district: "Madurai", pvStatus: "pending" },
      { id: "a4", district: "Coimbatore", pvStatus: "completed" },
    ],
    volunteers,
  );

  const urgent = sortAndFilterDistricts(rows, { sort: "urgent" });
  assert.deepEqual(
    urgent.map((r) => r.district),
    ["Madurai", "Chennai", "Coimbatore", "Erode"],
  );

  const activeOnly = sortAndFilterDistricts(rows, { sort: "most", activeOnly: true });
  assert.deepEqual(
    activeOnly.map((r) => r.district),
    ["Chennai", "Madurai", "Coimbatore"],
  );

  const search = sortAndFilterDistricts(rows, { query: "mad" });
  assert.deepEqual(search.map((r) => r.district), ["Madurai"]);
});

test("rankVolunteers sorts by pvCount descending and filters by district", () => {
  assert.deepEqual(
    rankVolunteers(volunteers).map((v) => v.id),
    ["v2", "v1", "v3"],
  );
  assert.deepEqual(
    rankVolunteers(volunteers, "chennai").map((v) => v.id),
    ["v2", "v1"],
  );
});
