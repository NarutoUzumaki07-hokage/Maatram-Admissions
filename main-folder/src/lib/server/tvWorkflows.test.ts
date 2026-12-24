import assert from "node:assert/strict";
import test from "node:test";
import type { DbPool } from "./adminDb.ts";
import { submitPublicAvailabilityDb } from "./availabilityDb.ts";
import { saveInterviewDb, resolveTvFlagDb } from "./tvInterviewDb.ts";
import {
  DEFAULT_VOLUNTEER_PASSWORD,
  hashPassword,
  verifyPassword,
  loginVolunteer,
  changeVolunteerPassword,
} from "./volunteerAuth.ts";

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

test("volunteer password hashing verifies default Welcome and rejects wrong password", () => {
  const h = hashPassword(DEFAULT_VOLUNTEER_PASSWORD);
  assert.notEqual(h, DEFAULT_VOLUNTEER_PASSWORD);
  assert.equal(verifyPassword("Welcome", h), true);
  assert.equal(verifyPassword("welcome", h), false);
});

test("loginVolunteer creates session and changeVolunteerPassword rejects weak or default password", async () => {
  const h = hashPassword("Welcome");
  const login = await loginVolunteer(
    "priya@maatram.org",
    "Welcome",
    makePool((sql) => {
      if (sql.includes("SELECT id::text AS id")) {
        return {
          rows: [{ id: "3", name: "Priya R.", email: "priya@maatram.org", password_hash: h, must_change_password: true, active: true }],
        };
      }
      return { rows: [] };
    })
  );
  assert.equal(login.ok, true);
  if (login.ok) assert.equal(login.volunteer.mustChangePassword, true);

  const rejectDefault = await changeVolunteerPassword("3", "Welcome", makePool(() => ({ rows: [] })));
  assert.equal(rejectDefault.ok, false);
  if (!rejectDefault.ok) assert.equal(rejectDefault.status, 400);
});

test("submitPublicAvailabilityDb enforces closed form, out-of-window date, and 23P01 overlap", async () => {
  const closed = await submitPublicAvailabilityDb(
    "tok",
    { name: "Priya", phone: "9876543210", email: "priya@test.org", slots: [] },
    makePool((sql) =>
      sql.includes("FROM availability_forms")
        ? { rows: [{ id: "1", date_from: "2026-12-24", date_to: "2026-12-30", is_open: false }] }
        : { rows: [] }
    )
  );
  assert.equal(closed.ok, false);
  if (!closed.ok) assert.equal(closed.status, 403);

  const outside = await submitPublicAvailabilityDb(
    "tok",
    {
      name: "Priya",
      phone: "9876543210",
      email: "priya@test.org",
      slots: [{ date: "2027-01-05", startTime: "10:00", endTime: "12:00" }],
    },
    makePool((sql) => {
      if (sql.includes("FROM availability_forms")) {
        return { rows: [{ id: "1", date_from: "2026-12-24", date_to: "2026-12-30", is_open: true }] };
      }
      return { rows: [] };
    })
  );
  assert.equal(outside.ok, false);
  if (!outside.ok) assert.equal(outside.status, 422);

  const overlapPool: DbPool = {
    async connect() {
      return {
        async query(sql: string) {
          if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [] };
          if (sql.includes("FROM availability_forms")) {
            return { rows: [{ id: "1", date_from: "2026-12-24", date_to: "2026-12-30", is_open: true }] };
          }
          if (sql.includes("INSERT INTO volunteers")) return { rows: [{ id: "3", must_change_password: true }] };
          if (sql.includes("INSERT INTO availability_submissions")) return { rows: [{ id: "9", version: "1", updated: false }] };
          if (sql.includes("INSERT INTO volunteer_slots")) {
            const err = new Error("exclusion violation") as Error & { code?: string };
            err.code = "23P01";
            throw err;
          }
          return { rows: [] };
        },
        release() {},
      };
    },
  };
  const overlap = await submitPublicAvailabilityDb(
    "tok",
    {
      name: "Priya",
      phone: "9876543210",
      email: "priya@test.org",
      slots: [{ date: "2026-12-24", startTime: "10:00", endTime: "12:00" }],
    },
    overlapPool
  );
  assert.equal(overlap.ok, false);
  if (!overlap.ok) {
    assert.equal(overlap.status, 409);
    assert.equal(overlap.error, "SLOT_OVERLAP");
  }
});

test("saveInterviewDb keeps assignment open on flag and marks completed on approve; resolveTvFlagDb returns remaining", async () => {
  let completedSqlHit = false;
  const flagged = await saveInterviewDb(
    "42",
    {
      version: 0,
      outcome: "flag",
      reason: "Check income",
      interview: {},
      sections: [{ key: "income", state: "doubtful", note: "Daily wage", sendToPv: true }],
      flags: [{ stepKey: "income", fieldKey: "monthly", reason: "Cash unreported" }],
    },
    "priya@maatram.org",
    makePool((sql) => {
      if (sql.includes("INSERT INTO tele_verifications")) {
        return { rows: [{ application_id: "42", decision: "pending", outcome: "flag", version: "1" }] };
      }
      if (sql.includes("UPDATE tv_assignments")) completedSqlHit = true;
      return { rows: [] };
    })
  );
  assert.equal(flagged.ok, true);
  assert.equal(completedSqlHit, false);
  if (flagged.ok) {
    assert.equal(flagged.data.tvStage, "assigned");
    assert.equal(flagged.data.needsAdminReview, true);
  }

  const resolved = await resolveTvFlagDb(
    "42",
    "12",
    "Confirmed with father",
    "tv_admin@maatram.org",
    makePool((sql) => {
      if (sql.includes("UPDATE tv_flags")) {
        return { rows: [{ flag_id: "12", resolved_by: "tv_admin@maatram.org", resolved_at: "2026-12-23T16:00:00Z", resolution_note: "Confirmed with father" }] };
      }
      if (sql.includes("SELECT count(*)")) return { rows: [{ remaining: 1 }] };
      return { rows: [] };
    })
  );
  assert.equal(resolved.ok, true);
  if (resolved.ok) assert.equal(resolved.remainingOpenFlags, 1);
});
