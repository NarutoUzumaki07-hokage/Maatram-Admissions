import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, pool } from "./index";
import {
  departments,
  batches,
  classes,
  wards,
  students,
  users,
  accessAssignments,
} from "./schema";

async function seed() {
  console.log("Seeding MechaNexus database...");

  // 1. Department
  const [dept] = await db
    .insert(departments)
    .values({
      name: "Mechanical Engineering",
      code: "MECH",
      lowMarksCutoff: 5,
      lowMarksStreak: 3,
      minDurationSeconds: 120,
      fastStreak: 3,
    })
    .onConflictDoUpdate({
      target: departments.code,
      set: { name: "Mechanical Engineering" },
    })
    .returning();

  // 2. Batch (2024 admission year)
  const [batch] = await db
    .insert(batches)
    .values({ departmentId: dept.id, admissionYear: 2024 })
    .onConflictDoUpdate({
      target: [batches.departmentId, batches.admissionYear],
      set: { admissionYear: 2024 },
    })
    .returning();

  // 3. Classes A & B
  const classNames = ["A", "B"] as const;
  const classMap: Record<string, number> = {};
  for (const name of classNames) {
    const [cls] = await db
      .insert(classes)
      .values({ batchId: batch.id, name })
      .onConflictDoUpdate({
        target: [classes.batchId, classes.name],
        set: { name },
      })
      .returning();
    classMap[name] = cls.id;
  }

  // 4. Wards (2 per class)
  const wardMap: Record<string, number> = {};
  for (const clsName of classNames) {
    for (const wardName of ["Ward 1", "Ward 2"]) {
      const [ward] = await db
        .insert(wards)
        .values({ classId: classMap[clsName], name: wardName })
        .onConflictDoUpdate({
          target: [wards.classId, wards.name],
          set: { name: wardName },
        })
        .returning();
      wardMap[`${clsName}-${wardName}`] = ward.id;
    }
  }

  // 5. Sample Students
  const sampleStudents = [
    { registerNumber: "24MECH001", name: "Arjun Krishnan", email: "arjun.k@college.edu", wardKey: "A-Ward 1" },
    { registerNumber: "24MECH002", name: "Divya Bharathi", email: "divya.b@college.edu", wardKey: "A-Ward 1" },
    { registerNumber: "24MECH003", name: "Karthik Raja", email: "karthik.r@college.edu", wardKey: "A-Ward 2" },
    { registerNumber: "24MECH004", name: "Sneha Nair", email: "sneha.n@college.edu", wardKey: "A-Ward 2" },
    { registerNumber: "24MECH038", name: "Vikramaditya S", email: "vikram.s@college.edu", wardKey: "B-Ward 1" },
    { registerNumber: "24MECH039", name: "Priya Dharshini", email: "priya.d@college.edu", wardKey: "B-Ward 1" },
    { registerNumber: "24MECH040", name: "Rohan Mehta", email: "rohan.m@college.edu", wardKey: "B-Ward 2" },
  ];

  for (const s of sampleStudents) {
    await db
      .insert(students)
      .values({
        registerNumber: s.registerNumber,
        name: s.name,
        email: s.email,
        wardId: wardMap[s.wardKey],
      })
      .onConflictDoNothing({ target: students.registerNumber });
  }

  // 6. Tutors & Dept Head (password: Password123!)
  const passwordHash = await bcrypt.hash("Password123!", 10);

  const seedUsers = [
    {
      name: "Prof. Balaji (Class A - Ward 1)",
      email: "tutor.a1@mechanexus.edu",
      role: "ward_incharge",
      scopeType: "class",
      scopeId: classMap["A"],
      wardId: wardMap["A-Ward 1"],
    },
    {
      name: "Prof. Meena (Class B - Ward 1)",
      email: "tutor.b1@mechanexus.edu",
      role: "ward_incharge",
      scopeType: "class",
      scopeId: classMap["B"],
      wardId: wardMap["B-Ward 1"],
    },
    {
      name: "Dr. Sundar (HOD Mechanical)",
      email: "hod@mechanexus.edu",
      role: "dept_head",
      scopeType: "department",
      scopeId: dept.id,
      wardId: null,
    },
  ];

  for (const u of seedUsers) {
    const [user] = await db
      .insert(users)
      .values({ name: u.name, email: u.email, passwordHash })
      .onConflictDoUpdate({
        target: users.email,
        set: { name: u.name },
      })
      .returning();

    const existing = await db
      .select()
      .from(accessAssignments)
      .where(eq(accessAssignments.userId, user.id));

    if (existing.length === 0) {
      await db.insert(accessAssignments).values({
        userId: user.id,
        role: u.role,
        scopeType: u.scopeType,
        scopeId: u.scopeId,
        wardId: u.wardId,
      });
    }
  }

  console.log("Seed complete. Demo login: tutor.a1@mechanexus.edu / Password123!");
}

seed()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
