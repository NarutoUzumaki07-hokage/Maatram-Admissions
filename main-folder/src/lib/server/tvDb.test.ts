import assert from "node:assert/strict";
import test from "node:test";
import type { DbPool } from "./adminDb.ts";
import {
  createTvAssignment,
  getTvDashboardData,
  removeTvAssignment,
  saveTvVerificationDb,
} from "./tvDb.ts";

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

test("getTvDashboardData returns stage counts, availability, items, and ranked volunteers", async () => {
  const res = await getTvDashboardData(
    { stage: "all", query: "" },
    makePool((sql) => {
      if (sql.includes("AS today_ist")) {
        return {
          rows: [{ as_of: "2026-12-23T15:00:00Z", today_ist: "2026-12-23", tomorrow_ist: "2026-12-24", total: 10, unassigned: 4, assigned: 4, completed: 2 }],
        };
      }
      if (sql.includes("FROM volunteer_slots")) {
        return {
          rows: [{ id: "11", volunteer_id: "3", volunteer_name: "Priya R.", phone: "9876500001", color: "sage", date: "2026-12-23", start_time: "10:00", end_time: "12:00" }],
        };
      }
      if (sql.includes("FROM volunteers")) {
        return { rows: [{ id: "3", name: "Priya R.", phone: "9876500001", color: "sage", active: true, assigned_count: 2, completed_count: 1 }] };
      }
      return { rows: [{ application_id: "42", full_name: "Arun K", tv_stage: "assigned" }] };
    })
  );
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.data.counts.unassigned, 4);
  assert.equal(res.data.today, "2026-12-23");
  assert.equal(res.data.tomorrow, "2026-12-24");
  assert.equal(res.data.availability.length, 1);
  assert.equal(res.data.volunteers.length, 1);
});

test("createTvAssignment returns 409 on duplicate and 404 when app not approved", async () => {
  const dup = await createTvAssignment(
    { applicationId: "42", volunteerId: "3", actor: "tv@maatram.org" },
    makePool((sql) => (sql.includes("SELECT id FROM tv_assignments") ? { rows: [{ id: "1" }] } : { rows: [] }))
  );
  assert.equal(dup.ok, false);
  if (!dup.ok) assert.equal(dup.status, 409);

  const missing = await createTvAssignment(
    { applicationId: "99", volunteerId: "3", actor: "tv@maatram.org" },
    makePool(() => ({ rows: [] }))
  );
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.status, 404);
});

test("removeTvAssignment returns 409 for completed assignments", async () => {
  const res = await removeTvAssignment(
    { applicationId: "42", actor: "tv@maatram.org" },
    makePool((sql) => (sql.includes("SELECT status") ? { rows: [{ status: "completed" }] } : { rows: [] }))
  );
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.status, 409);
});

test("saveTvVerificationDb handles version conflict and marks assignment completed on final decision", async () => {
  const conflict = await saveTvVerificationDb(
    "42",
    {
      version: 1,
      decision: "selected",
      items: [{ key: "family", state: "verified", quickReasons: [], note: "", sendToPv: false }],
    },
    "tv@maatram.org",
    makePool(() => ({ rows: [] }))
  );
  assert.equal(conflict.ok, false);
  if (!conflict.ok) assert.equal(conflict.status, 409);

  let completedUpdated = false;
  const saved = await saveTvVerificationDb(
    "42",
    {
      version: 0,
      volunteerId: "3",
      decision: "selected",
      items: [{ key: "family", state: "doubtful", quickReasons: ["Confirm sibling count"], note: "", sendToPv: false }],
    },
    "tv@maatram.org",
    makePool((sql) => {
      if (sql.includes("INSERT INTO tele_verifications")) {
        return { rows: [{ application_id: "42", decision: "selected", version: "1" }] };
      }
      if (sql.includes("UPDATE tv_assignments")) completedUpdated = true;
      return { rows: [] };
    })
  );
  assert.equal(saved.ok, true);
  assert.equal(completedUpdated, true);
  if (saved.ok) assert.equal(saved.tv_stage, "completed");
});
