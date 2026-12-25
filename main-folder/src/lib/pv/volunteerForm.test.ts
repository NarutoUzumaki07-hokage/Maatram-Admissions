import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_PV_SECTIONS,
  ensureLockedSections,
  getFormDateRange,
  missingRequiredCustomField,
  slugifyKey,
  submitPvFormSchema,
  updatePvFormSchema,
} from "./volunteerForm.ts";

test("getFormDateRange returns inclusive daily dates and rejects inverted ranges", () => {
  assert.deepEqual(getFormDateRange("2026-12-21", "2026-12-23"), [
    "2026-12-21",
    "2026-12-22",
    "2026-12-23",
  ]);
  assert.deepEqual(getFormDateRange("2026-12-25", "2026-12-21"), []);
});

test("slugifyKey produces safe snake_case keys", () => {
  assert.equal(slugifyKey("Two-wheeler available?"), "two_wheeler_available");
  assert.equal(slugifyKey("123 Bus"), "field_123_bus");
});

test("ensureLockedSections keeps personal and availability first", () => {
  const custom = { key: "transport", title: "Transport", tone: "lavender" as const, fields: [] };
  const result = ensureLockedSections([custom]);
  assert.equal(result[0].key, "personal");
  assert.equal(result[1].key, "availability");
  assert.equal(result[2].key, "transport");
});

test("missingRequiredCustomField validates required custom entries", () => {
  const sections = [
    ...DEFAULT_PV_SECTIONS,
    {
      key: "travel",
      title: "Travel",
      tone: "apricot" as const,
      fields: [{ key: "vehicle", label: "Vehicle", type: "text" as const, required: true }],
    },
  ];
  assert.match(missingRequiredCustomField(sections, {}) ?? "", /Vehicle/);
  assert.equal(missingRequiredCustomField(sections, { "travel.vehicle": "Bike" }), null);
});

test("schemas accept valid day-based and custom-time availability", () => {
  const okForm = updatePvFormSchema.safeParse({
    title: "PV Form",
    description: "Madurai intake",
    dateFrom: "2026-12-21",
    dateTo: "2026-12-27",
    isOpen: true,
    sections: DEFAULT_PV_SECTIONS,
  });
  assert.equal(okForm.success, true);

  const badTime = submitPvFormSchema.safeParse({
    name: "Anu Priya",
    phone: "9840123456",
    email: "anu@college.edu",
    district: "Madurai",
    collegeName: "TCE",
    availabilityDays: [{ date: "2026-12-22", mode: "custom", startTime: "15:00", endTime: "12:00" }],
  });
  assert.equal(badTime.success, false);

  const okFullDay = submitPvFormSchema.safeParse({
    name: "Anu Priya",
    phone: "9840123456",
    email: "anu@college.edu",
    district: "Madurai",
    collegeName: "TCE",
    availabilityDays: [{ date: "2026-12-22", mode: "full_day" }],
  });
  assert.equal(okFullDay.success, true);
});
