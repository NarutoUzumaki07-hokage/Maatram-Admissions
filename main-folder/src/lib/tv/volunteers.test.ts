import assert from "node:assert/strict";
import test from "node:test";
import {
  buildVolunteerDossier,
  buildVolunteerSummaries,
  filterVolunteerSummaries,
  resolveVolunteerRecords,
  slotMatchesVolunteer,
  type VolunteerComment,
  type VolunteerRecord,
} from "./volunteers.ts";
import type { TvScheduleAssignment, VolunteerSlot } from "./schedule.ts";

test("slotMatchesVolunteer prefers normalized phone to avoid same-name collisions", () => {
  const karthikA = { name: "Karthik M.", phone: "9443334455" };
  const karthikB = { name: "Karthik M.", phone: "+91 98400 11223" };
  const slot = { volunteerName: "Karthik M.", phone: "9840011223" };

  assert.equal(slotMatchesVolunteer(slot, karthikA), false);
  assert.equal(slotMatchesVolunteer(slot, karthikB), true);
});

test("resolveVolunteerRecords auto-registers unseen submitters by phone", () => {
  const seeded: VolunteerRecord[] = [
    { id: "vol-priya", name: "Priya R.", phone: "9840011223", color: "rust", active: true, joinedAt: "2026-12-10T00:00:00.000Z" },
  ];
  const slots: VolunteerSlot[] = [
    { id: "s1", volunteerName: "Priya R.", phone: "9840011223", date: "2026-12-22", startTime: "10:00", endTime: "12:00", color: "rust" },
    { id: "s2", volunteerName: "Meena K.", phone: "9944112233", date: "2026-12-23", startTime: "18:00", endTime: "20:00", color: "sage" },
  ];
  const resolved = resolveVolunteerRecords(seeded, slots);
  assert.equal(resolved.length, 2);
  assert.equal(resolved[1].id, "vol-meena-k-2233");
});

test("buildVolunteerSummaries and buildVolunteerDossier derive counts from assignments and comments", () => {
  const volunteers: VolunteerRecord[] = [
    { id: "vol-balaji", name: "Balaji S.", phone: "9876501234", color: "blue", active: true, joinedAt: "2026-12-10T00:00:00.000Z" },
    { id: "vol-divya", name: "Divya S.", phone: "9789112233", color: "sage", active: true, joinedAt: "2026-12-10T00:00:00.000Z" },
  ];
  const slots: VolunteerSlot[] = [
    { id: "slot-1", volunteerName: "Balaji S.", phone: "9876501234", date: "2026-12-22", startTime: "18:00", endTime: "20:00", color: "blue" },
    { id: "slot-2", volunteerName: "Divya S.", phone: "9789112233", date: "2026-12-23", startTime: "14:00", endTime: "16:00", color: "sage" },
  ];
  const assignments: TvScheduleAssignment[] = [
    { id: "a1", applicationId: "1001", slotId: "slot-1", volunteerName: "Balaji S.", status: "assigned" },
    { id: "a2", applicationId: "1002", slotId: "slot-2", volunteerName: "Divya S.", status: "completed" },
  ];
  const comments: VolunteerComment[] = [
    { id: "c1", volunteerId: "vol-divya", applicationId: "1002", tag: "verified", body: "Family confirmed income details.", createdBy: "Divya S.", createdAt: "2026-12-22T06:00:00.000Z" },
  ];
  const apps = [
    { id: "1001", full_name: "Kavya Ramesh", mobile: "9876543210", district: "Chennai", gender: "Female" },
    { id: "1002", full_name: "Arun Kumar", mobile: "9876543211", district: "Madurai", gender: "Male" },
  ];

  const { volunteers: list, teamStats } = buildVolunteerSummaries({
    volunteers,
    slots,
    assignments,
    comments,
    todayIso: "2026-12-22",
    weekEndIso: "2026-12-27",
    avgCallMinutes: 10,
  });

  assert.equal(teamStats.total, 2);
  assert.equal(teamStats.freeToday, 1);
  assert.equal(teamStats.assigned, 1);
  assert.equal(teamStats.completed, 1);
  assert.equal(teamStats.totalHours, 4);
  assert.equal(filterVolunteerSummaries(list, "9789", "week").length, 1);
  assert.equal(filterVolunteerSummaries(list, "", "assigned")[0].id, "vol-balaji");

  const dossier = buildVolunteerDossier({
    volunteerId: "vol-divya",
    volunteers,
    slots,
    assignments,
    comments,
    applications: apps,
    todayIso: "2026-12-22",
    weekEndIso: "2026-12-27",
    avgCallMinutes: 10,
  });
  assert.ok(dossier);
  assert.equal(dossier.handledApps.length, 1);
  assert.equal(dossier.handledApps[0].applicant?.full_name, "Arun Kumar");
  assert.equal(dossier.comments[0].applicantName, "Arun Kumar");
});
