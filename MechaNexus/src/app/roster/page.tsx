import { io } from "next/cache";
import { Suspense } from "react";
import Loading from "@/components/Loading";
import { inArray } from "drizzle-orm";
import { AppShell } from "@/components/AppShell";
import { db } from "@/db";
import { students } from "@/db/schema";
import { getDirectory } from "@/lib/directory";
import { StudentList } from "./StudentList";

export const metadata = { title: "Student roster — MechaNexus" };

export default function RosterPage() {
  return <Suspense fallback={<Loading />}><Roster /></Suspense>;
}

async function Roster() {
  await io();
  const { staff, groups } = await getDirectory();
  // Only query wards returned by the server's access check, regardless of URL filters.
  const allowedWards = groups.flatMap(c => c.wards.map(w => w.id));
  const rows = await db.select({
    name: students.name,
    registerNumber: students.registerNumber,
    email: students.email,
    wardId: students.wardId,
    active: students.isActive,
  })
    .from(students)
    .where(inArray(students.wardId, allowedWards))
    .orderBy(students.registerNumber);
  return (
    <AppShell staff={staff}>
      <StudentList groups={groups} rows={rows} />
    </AppShell>
  );
}
