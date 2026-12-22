import test from "node:test";
import assert from "node:assert/strict";
import { createSessionToken, verifySessionToken } from "../session";
import { canAccessClass } from "../scope";
import { computeYearOfStudy } from "../academic-year";

test("session token round-trip, tamper rejection, and expiry", () => {
  const now = 1_700_000_000;
  const token = createSessionToken(42, now);
  const verified = verifySessionToken(token, now + 60);
  assert.deepEqual(verified?.userId, 42);

  // Tamper payload
  const [payload, sig] = token.split(".");
  const tampered = `${payload}x.${sig}`;
  assert.equal(verifySessionToken(tampered, now + 60), null);

  // Expired after 7 days
  assert.equal(verifySessionToken(token, now + 60 * 60 * 24 * 8), null);
});

test("canAccessClass enforces class-level isolation", () => {
  const tutorA = { allowedClassIds: [1] };
  assert.equal(canAccessClass(tutorA, 1), true);
  assert.equal(canAccessClass(tutorA, 2), false);

  const admin = { allowedClassIds: null };
  assert.equal(canAccessClass(admin, 999), true);
});

test("computeYearOfStudy handles July academic rollover", () => {
  // 2024 batch in May 2026 (before July) -> Year 2
  assert.equal(computeYearOfStudy(2024, new Date("2026-05-15")), 2);
  // 2024 batch in July 2026 (after July rollover) -> Year 3
  assert.equal(computeYearOfStudy(2024, new Date("2026-07-01")), 3);
  // 2026 batch in Dec 2026 -> Year 1
  assert.equal(computeYearOfStudy(2026, new Date("2026-12-15")), 1);
});
