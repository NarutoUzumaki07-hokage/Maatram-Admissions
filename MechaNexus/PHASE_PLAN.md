# MechaNexus — Daily Challenge Tracker: Phase-Wise Implementation Plan

**Stack:** Next.js (App Router, TypeScript, Tailwind CSS) · PostgreSQL · Prisma or Drizzle ORM · Auth (Auth.js / Iron-Session / Lucia-style hashed credentials) · Resend or Nodemailer  
**Scale Target:** ~73 students today (~27,000 completion rows/year), designed to scale cleanly to a few thousand students on a single PostgreSQL instance (no caching layer, queues, or sharding).

---

## Phase 0: Discovery & Open Questions Sign-Off
Before writing the CSV parser and email triggers, confirm these 5 open items with stakeholders:

| # | Open Question | Impact on Build |
|---|---|---|
| 1 | Exact CSV column headers (register no, year, date, marks, duration, etc.) | Phase 3 CSV parser & column mapping |
| 2 | Maximum marks and typical completion duration | Phase 4 default threshold settings |
| 3 | Is one college-wide CSV shared with all tutors, or one file per class? | Phase 3 import scoping (shared ingest vs. class-filtered ingest) |
| 4 | Is the 73-student roster (reg no, name, email, class, ward) ready? | Phase 2 one-time roster import |
| 5 | Should email reminders be manual-only in v1, or also scheduled? | Phase 6 trigger mechanism |

> **Note on Requirement Tension (Import Scoping):**  
> The requirements state both *"One import serves every class, so a second tutor never has to repeat it"* and *"A tutor cannot see, export or import data for another class."*  
> **Recommended resolution:** Allow a single upload of the college-wide CSV to ingest valid rows for all rostered students atomically (preventing duplicate work), **but** scope the preview, unmatched list, import summary, and all subsequent views/exports strictly to the logged-in tutor's assigned class. Confirm this in Phase 0.

---

## Phase 1: Project Foundation, Database Schema & Server-Enforced Auth

### 1.1 Database Setup & Core Schema (PostgreSQL)
Design a data-driven hierarchy with zero hardcoded class names, ward counts, or academic years:

- **`departments`**: `id`, `name`, `code`, `low_marks_cutoff`, `low_marks_streak` (default `3`), `min_duration_seconds`, `fast_streak` (default `3`), `created_at`
- **`batches`**: `id`, `department_id`, `admission_year` (e.g. `2024`) — *Year of study is computed dynamically from `admission_year` and current academic year (July rollover), never stored as a mutable column.*
- **`classes`**: `id`, `batch_id`, `name` (e.g. `"A"`, `"B"`)
- **`wards`**: `id`, `class_id`, `name` (e.g. `"Ward 1"`, `"Ward 2"`)
- **`students`**: `id`, `register_number` (unique), `name`, `email`, `ward_id`, `is_active`, `created_at`
- **`users` (Tutors / Staff)**: `id`, `name`, `email` (unique), `password_hash` (bcrypt/argon2), `is_active`, `created_at`
- **`access_assignments`** *(Extensible RBAC)*: `id`, `user_id`, `role` (`ward_incharge`, `dept_head`, `admin`), `scope_type` (`ward`, `class`, `department`, `all`), `scope_id` (nullable FK), `ward_id` (optional highlight for `"yours"`).  
  *Adding a Department Head or Admin later only requires inserting an `access_assignments` row—no code changes.*
- **`import_logs`**: `id`, `uploaded_by` (`user_id`), `file_name`, `file_hash` (SHA-256, unique), `challenge_date`, `matched_count`, `new_count`, `updated_count`, `unmatched_count`, `created_at`
- **`daily_completions`**: `id`, `student_id`, `challenge_date`, `marks`, `duration_seconds`, `class_id_snapshot`, `ward_id_snapshot`, `import_log_id`, `created_at`, `updated_at`
  - **Unique constraint:** `(student_id, challenge_date)` — guarantees at most one completion per student per day.
  - **Snapshot columns:** `class_id_snapshot` & `ward_id_snapshot` preserve historical reports when a student changes ward/class.
  - **Indexes:** `(challenge_date, class_id_snapshot)`, `(student_id, challenge_date DESC)`.
- **`email_logs`**: `id`, `student_id`, `challenge_date`, `sent_by` (`user_id`), `status` (`sent`, `failed`), `error_message`, `sent_at`
  - **Unique constraint / guard:** `(student_id, challenge_date)` where `status = 'sent'` to prevent double-emailing.

### 1.2 Auth & Server-Side Access Guard
- Credential login (`/login`) with hashed passwords and HTTP-only signed session cookies.
- Central `requireScope()` server helper used by **every** Server Component, Server Action, and API Route:
  - Resolves the tutor's allowed `class_id` (and `ward_id` for `"yours"` highlighting) from `access_assignments`.
  - Rejects any request attempting to query, mutate, or export data outside the resolved scope (`403 Forbidden`).
- No public data routes; middleware redirects unauthenticated users to `/login`.

**Exit Criteria:** Migrations run cleanly; seed script creates sample department, batch, classes, wards, and 2 tutors; cross-class API request returns `403`.

---

## Phase 2: Student Roster & Department Settings

### 2.1 One-Time Roster Import & Student Management
- **Roster CSV Importer** (`/settings/roster` or `/roster`):
  - Upload roster CSV (`register_number`, `name`, `email`, `department`, `admission_year`, `class`, `ward`).
  - Auto-creates or maps `department` → `batch` → `class` → `ward` → `student`.
  - Scoped to the tutor's class (or admin setup).
- **Roster Management UI** (`/roster`):
  - View students in the tutor's class grouped by ward (with `"Yours"` badge on the tutor's ward).
  - Edit student details or transfer a student to another ward/class without altering historical `daily_completions` snapshots.

### 2.2 Department Threshold Settings
- **Settings Page** (`/settings/thresholds`):
  - Editable per-department settings:
    - `Low marks cutoff`
    - `Low marks streak` (default `3`)
    - `Minimum duration (seconds)`
    - `Fast completion streak` (default `3`)
  - Changes take effect immediately on dashboard flag calculations.

**Exit Criteria:** 73 students loaded via roster CSV; moving a student to a different ward updates future records while preserving past completion snapshots.

---

## Phase 3: Daily CSV Import Pipeline (Preview + Atomic Commit)

### 3.1 Two-Layer Duplicate Protection
1. **Friendly Layer (File Hash):** Compute SHA-256 of the uploaded CSV. If `file_hash` exists in `import_logs`, abort immediately and show:  
   `"Already imported by <Tutor Name> at <Timestamp>"`.
2. **Strong Layer (DB Constraint):** `INSERT ... ON CONFLICT (student_id, challenge_date) DO UPDATE` ensures re-imports or concurrent uploads never create duplicate rows.

### 3.2 Preview & Confirm Flow (`/import`)
1. **Upload & Dry-Run Preview** (`POST /api/import/preview`):
   - Parse CSV in memory; match rows to `students` by `(register_number, batch.admission_year)`.
   - Classify rows into: **Matched**, **New**, **Updated**, **Unmatched** (not in roster).
   - Display summary counts and the list of unmatched rows (never saved to DB).
   - *Nothing is written to the database during preview.*
2. **Confirm & Atomic Commit** (`POST /api/import/commit`):
   - Runs inside a single PostgreSQL transaction (`BEGIN ... COMMIT`).
   - Inserts `import_logs` record, upserts `daily_completions` with `class_id_snapshot` and `ward_id_snapshot`.
   - Any failure rolls back the entire import (all-or-nothing).
3. **Import History Table** (`/import`):
   - Lists who imported, when, file name, challenge date covered, and row counts.

**Exit Criteria:** Re-uploading the same CSV shows the friendly duplicate message; uploading a modified CSV for the same date updates existing rows without duplicates; DB failure rolls back cleanly.

---

## Phase 4: Tutor Home Dashboard & Flagging Engine

### 4.1 Home Screen (`/`)
Scoped strictly to the logged-in tutor's class, with their own ward highlighted as **"Yours"**:
- **Today's Completion Summary:** Class total (`X / 73`) and per-ward completion counts/percentages.
- **Yesterday's Non-Completers:** Students in the class who have no `daily_completions` row for yesterday, grouped by ward.
- **Flagged Students — Continuous Low Marks:**
  - Students whose marks are `< low_marks_cutoff` for `low_marks_streak` (e.g., 3) consecutive days.
- **Flagged Students — Suspiciously Fast Completion:**
  - Students whose `duration_seconds < min_duration_seconds` on `fast_streak` (e.g., 3) recent days.

### 4.2 Performance
- All aggregations run in indexed SQL queries (single round-trip per widget or combined server loader) so dashboard load stays well under 2 seconds.

**Exit Criteria:** Dashboard renders in <2s with 27k+ seeded rows; non-completers are accurately derived from roster minus completions; flags respond dynamically to threshold edits.

---

## Phase 5: Reports & CSV Export

### 5.1 Analytics & Period Views (`/reports`)
- Date range presets: **This Week**, **This Month**, **This Year**, and **Custom Date Range**.
- **Class Overview:** Overall completion rate, average marks, average duration.
- **Per-Ward Breakdown:** Side-by-side comparison of wards in the tutor's class (`"Yours"` highlighted).
- **Per-Student Table:** Sortable/filterable list showing each student's completion rate, avg marks, avg duration, and flag status for the selected period.
- Uses `class_id_snapshot` and `ward_id_snapshot` so historical reports reflect where the student belonged on each date.

### 5.2 CSV Download (`GET /api/reports/export`)
- Exports the exact dataset (date range + class) currently viewed by the tutor.
- Server-enforced class check prevents downloading another class's data via URL parameter tampering.

**Exit Criteria:** Custom date-range report matches raw SQL totals; exported CSV contains only the tutor's class; tampering with `classId` query param returns `403`.

---

## Phase 6: Email Reminders & Delivery Logging

### 6.1 Email Service Integration
- Implement a provider-agnostic `sendReminderEmail(student, date)` helper backed by **Resend** or **Nodemailer** (configured via `.env`).
- Triggered from the Home Screen for yesterday's (or today's) non-completers in the **tutor's own class only**.

### 6.2 Duplicate-Send Protection & Logging
- Before sending, check `email_logs` for `(student_id, challenge_date, status = 'sent')`.
- Skip already-emailed students and record each attempt (`sent` / `failed`, timestamp, `sent_by`) in `email_logs`.
- Show per-student delivery status in the UI so tutors know who was already reminded.
- Keep the sending logic in a standalone service function so a future cron job can call it without refactoring.

**Exit Criteria:** Clicking "Send Reminders" emails only un-notified non-completers in the tutor's class; clicking again skips already-sent students; cross-class student IDs are rejected.

---

## Phase 7: Hardening, Testing & Deployment

- **Automated Checks:**
  - Unit tests for CSV parser, duplicate hash detection, year-of-study calculation, and streak flagging logic.
  - Integration tests verifying server-side class isolation across all API routes (`403` on cross-class access).
- **Security & Privacy:**
  - Verify no unauthenticated routes expose student emails or marks.
  - Verify `npm run build` and `npm run lint` pass with zero errors.
- **Deployment:**
  - Deploy Next.js app (Vercel / Docker / Node server) + managed PostgreSQL (Neon / Supabase / RDS).
  - Run production migrations, seed initial departments/tutors, and import the 73-student roster.
