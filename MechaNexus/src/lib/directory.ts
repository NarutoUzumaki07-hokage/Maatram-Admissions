import { eq, inArray, sql, desc } from "drizzle-orm";
import { db } from "@/db";
import { batches, classes, departments, students, wards } from "@/db/schema";
import { requirePageScope } from "@/lib/scope";
import { computeYearOfStudy } from "@/lib/academic-year";

export async function getDirectory() {
  const scope = await requirePageScope();
  const classRows = await db.select({
    id: classes.id,
    name: classes.name,
    batch: batches.admissionYear,
    department: departments.name,
    code: departments.code,
  })
    .from(classes)
    .innerJoin(batches, eq(classes.batchId, batches.id))
    .innerJoin(departments, eq(batches.departmentId, departments.id))
    .where(scope.allowedClassIds === null ? undefined : inArray(classes.id, scope.allowedClassIds))
    .orderBy(departments.code, desc(batches.admissionYear), classes.name);

  const wardRows = await db.select({
    id: wards.id,
    name: wards.name,
    classId: wards.classId,
    count: sql<number>`count(${students.id})::int`,
  })
    .from(wards)
    .leftJoin(students, eq(students.wardId, wards.id))
    .where(inArray(wards.classId, classRows.map(c => c.id)))
    .groupBy(wards.id)
    .orderBy(wards.name);

  const groups = classRows.map(c => {
    const classWards = wardRows.filter(w => w.classId === c.id);
    return {
      ...c,
      year: computeYearOfStudy(c.batch),
      wards: classWards.map(w => ({ ...w, own: w.id === scope.ownWardId })),
      count: classWards.reduce((sum, w) => sum + w.count, 0),
    };
  });

  const staff = {
    name: scope.name.replace(/\s*\([^()]*\)$/, ""),
    email: scope.email,
    role: scope.role,
  };
  return { staff, groups };
}

export type ClassGroup = Awaited<ReturnType<typeof getDirectory>>["groups"][number];
