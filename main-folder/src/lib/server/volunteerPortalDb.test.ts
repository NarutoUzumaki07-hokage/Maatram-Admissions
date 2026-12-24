import assert from "node:assert/strict";
import test from "node:test";
import type { DbPool } from "./adminDb.ts";
import {
  addVolunteerSlotDb,
  deleteVolunteerSlotDb,
  getVolunteerDashboardDb,
  updateVolunteerSlotDb,
} from "./volunteerPortalDb.ts";

function makePool(
  responder: (sql: string, params?: unknown[]) => { rows: Record<string, unknown>[] }
): DbPool {
  return {
    async connect() {
      return {
        async query(sql: string, params?: unknown[]) {
          if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [] };
          return responder(sql, params);
        },
        release() {},
      };
    },
  };
}

test("getVolunteerDashboardDb scopes slots and calls to one volunteer", async () => {
  const seenParams: unknown[][] = [];
  const res = await getVolunteerDashboardDb(
    "7",
    makePool((sql, params) => {
      seenParams.push(params ?? []);
      if (sql.includes("FROM volunteers")) return { rows: [{ id: "7", name: "Priya" }] };
      if (sql.includes("FROM volunteer_slots")) return { rows: [{ id: "1", date: "2026-12-24" }] };
      return { rows: [{ id: "42", full_name: "Arun K" }] };
    }),
    "2026-12-23"
  );
  assert.equal(res.ok, true);
  assert.equal(seenParams.every((p) => p[0] === "7"), true);
});

test("addVolunteerSlotDb blocks past dates and maps 23P01 to SLOT_OVERLAP", async () => {
  const past = await addVolunteerSlotDb(
    "7",
    { date: "2026-12-20", startTime: "10:00", endTime: "12:00" },
    makePool(() => ({ rows: [] })),
    "2026-12-23"
  );
  assert.equal(past.ok, false);
  if (!past.ok) assert.equal(past.status, 400);

  const overlapPool: DbPool = {
    async connect() {
      return {
        async query() {
          const err = new Error("overlap") as Error & { code?: string };
          err.code = "23P01";
          throw err;
        },
        release() {},
      };
    },
  };
  const overlap = await addVolunteerSlotDb(
    "7",
    { date: "2026-12-24", startTime: "10:00", endTime: "12:00" },
    overlapPool,
    "2026-12-23"
  );
  assert.equal(overlap.ok, false);
  if (!overlap.ok) {
    assert.equal(overlap.status, 409);
    assert.equal(overlap.error, "SLOT_OVERLAP");
  }
});

test("updateVolunteerSlotDb blocks moving booked slot to another day or shrinking below capacity", async () => {
  const moved = await updateVolunteerSlotDb(
    "7",
    "11",
    { date: "2026-12-25", startTime: "10:00", endTime: "12:00" },
    makePool(() => ({ rows: [{ id: "11", date: "2026-12-24", booked: 2, avg_call_minutes: 10 }] })),
    "2026-12-23"
  );
  assert.equal(moved.ok, false);
  if (!moved.ok) assert.equal(moved.status, 409);

  const shrunk = await updateVolunteerSlotDb(
    "7",
    "11",
    { date: "2026-12-24", startTime: "10:00", endTime: "10:30" },
    makePool(() => ({ rows: [{ id: "11", date: "2026-12-24", booked: 5, avg_call_minutes: 10 }] })),
    "2026-12-23"
  );
  assert.equal(shrunk.ok, false);
  if (!shrunk.ok) {
    assert.equal(shrunk.status, 409);
    assert.equal(shrunk.error, "CAPACITY_EXCEEDED");
  }
});

test("deleteVolunteerSlotDb blocks deleting slots with assigned students", async () => {
  const blocked = await deleteVolunteerSlotDb(
    "7",
    "11",
    makePool(() => ({ rows: [{ id: "11", date: "2026-12-24", booked: 1 }] })),
    "2026-12-23"
  );
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.status, 409);
    assert.equal(blocked.error, "SLOT_HAS_ASSIGNMENTS");
  }
});
