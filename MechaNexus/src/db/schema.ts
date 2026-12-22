import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  date,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export const departments = pgTable("departments", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  code: text("code").notNull().unique(),
  lowMarksCutoff: integer("low_marks_cutoff"),
  lowMarksStreak: integer("low_marks_streak").notNull().default(3),
  minDurationSeconds: integer("min_duration_seconds"),
  fastStreak: integer("fast_streak").notNull().default(3),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const batches = pgTable(
  "batches",
  {
    id: serial("id").primaryKey(),
    departmentId: integer("department_id")
      .notNull()
      .references(() => departments.id, { onDelete: "cascade" }),
    admissionYear: integer("admission_year").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("batches_dept_year_uidx").on(t.departmentId, t.admissionYear)]
);

export const classes = pgTable(
  "classes",
  {
    id: serial("id").primaryKey(),
    batchId: integer("batch_id")
      .notNull()
      .references(() => batches.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("classes_batch_name_uidx").on(t.batchId, t.name)]
);

export const wards = pgTable(
  "wards",
  {
    id: serial("id").primaryKey(),
    classId: integer("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("wards_class_name_uidx").on(t.classId, t.name)]
);

export const students = pgTable(
  "students",
  {
    id: serial("id").primaryKey(),
    registerNumber: text("register_number").notNull().unique(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    wardId: integer("ward_id")
      .notNull()
      .references(() => wards.id, { onDelete: "restrict" }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("students_ward_idx").on(t.wardId)]
);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Extensible RBAC: adding a dept_head or admin requires only a new row here.
export const accessAssignments = pgTable(
  "access_assignments",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // 'ward_incharge' | 'dept_head' | 'admin'
    scopeType: text("scope_type").notNull(), // 'ward' | 'class' | 'department' | 'all'
    scopeId: integer("scope_id"), // ID of class, department, or null for 'all'
    wardId: integer("ward_id").references(() => wards.id, { onDelete: "set null" }), // highlighted as "yours"
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("access_assignments_user_idx").on(t.userId)]
);

export const importLogs = pgTable("import_logs", {
  id: serial("id").primaryKey(),
  uploadedBy: integer("uploaded_by")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  fileName: text("file_name").notNull(),
  fileHash: text("file_hash").notNull().unique(),
  challengeDate: date("challenge_date").notNull(),
  matchedCount: integer("matched_count").notNull().default(0),
  newCount: integer("new_count").notNull().default(0),
  updatedCount: integer("updated_count").notNull().default(0),
  unmatchedCount: integer("unmatched_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const dailyCompletions = pgTable(
  "daily_completions",
  {
    id: serial("id").primaryKey(),
    studentId: integer("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    challengeDate: date("challenge_date").notNull(),
    marks: integer("marks").notNull(),
    durationSeconds: integer("duration_seconds").notNull(),
    // Snapshot class & ward on that day so promotions/transfers never rewrite history.
    classIdSnapshot: integer("class_id_snapshot")
      .notNull()
      .references(() => classes.id, { onDelete: "restrict" }),
    wardIdSnapshot: integer("ward_id_snapshot")
      .notNull()
      .references(() => wards.id, { onDelete: "restrict" }),
    importLogId: integer("import_log_id").references(() => importLogs.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("daily_completions_student_date_uidx").on(t.studentId, t.challengeDate),
    index("daily_completions_date_class_idx").on(t.challengeDate, t.classIdSnapshot),
    index("daily_completions_student_date_idx").on(t.studentId, t.challengeDate),
  ]
);

export const emailLogs = pgTable(
  "email_logs",
  {
    id: serial("id").primaryKey(),
    studentId: integer("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    challengeDate: date("challenge_date").notNull(),
    sentBy: integer("sent_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: text("status").notNull(), // 'sent' | 'failed'
    errorMessage: text("error_message"),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("email_logs_student_date_idx").on(t.studentId, t.challengeDate)]
);
