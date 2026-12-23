import assert from "node:assert/strict";
import test from "node:test";
import {
  computeDayWeight,
  computeSlotCapacity,
  computeWindowBounds,
  getWeekDates,
  layoutDaySlots,
  type VolunteerSlot,
} from "./schedule.ts";

const makeSlot = (id: string, startTime: string, endTime: string, date = "2026-12-22"): VolunteerSlot => ({
  id,
  volunteerName: id,
  phone: "9876543210",
  date,
  startTime,
  endTime,
  color: "blue",
});

test("computeWindowBounds defaults to 9-21 and expands only for out-of-range slots", () => {
  assert.deepEqual(computeWindowBounds([makeSlot("a", "18:00", "20:00")]), { startHour: 9, endHour: 21 });
  assert.deepEqual(computeWindowBounds([makeSlot("a", "07:30", "10:00")]), { startHour: 7, endHour: 21 });
  assert.deepEqual(computeWindowBounds([makeSlot("a", "20:00", "22:15")]), { startHour: 9, endHour: 23 });
});

test("layoutDaySlots places overlapping slots in distinct lanes and non-overlapping in lane 0", () => {
  const { items, peakConcurrent } = layoutDaySlots([
    makeSlot("s1", "14:00", "16:00"),
    makeSlot("s2", "14:00", "15:30"),
    makeSlot("s3", "14:30", "17:00"),
    makeSlot("s4", "18:00", "20:00"),
  ]);
  assert.equal(peakConcurrent, 3);
  const byId = Object.fromEntries(items.map((x) => [x.slot.id, x]));
  assert.equal(byId.s1.totalLanes, 3);
  assert.equal(byId.s2.totalLanes, 3);
  assert.equal(byId.s3.totalLanes, 3);
  assert.notEqual(byId.s1.lane, byId.s2.lane);
  assert.notEqual(byId.s2.lane, byId.s3.lane);
  assert.equal(byId.s4.lane, 0);
  assert.equal(byId.s4.totalLanes, 1);
});

test("week dates, day weights, and capacity behave as expected", () => {
  const week = getWeekDates("2026-12-22");
  assert.equal(week[0], "2026-12-21");
  assert.equal(week[6], "2026-12-27");
  assert.equal(computeDayWeight(1), 1);
  assert.ok(computeDayWeight(3) > computeDayWeight(2));
  assert.equal(computeSlotCapacity(makeSlot("a", "18:00", "20:00"), 10), 12);
});
