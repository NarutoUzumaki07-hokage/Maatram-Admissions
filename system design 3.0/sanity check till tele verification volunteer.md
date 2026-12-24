# Sanity Check — Through Tele-Verification Volunteer (System Design 3.0)

> **Scope:** End-to-end audit of **availability collection**, **volunteer schedule/calendar**, **TV Admin & Volunteer dashboards**, **auto account creation (`Welcome`)**, **atomicity**, **1NF/2NF/3NF normalization**, and the **Volunteer Profile popup** across both the live codebase (`main-folder`) and [schema.sql](file:///c:/D_Files/Mavericks/system%20design%203.0/schema.sql) (Parts A–D).

---

## 1. Executive Verdict

| Area | Schema Ready (`schema.sql`)? | Live Code (`main-folder`) Ready? | Biggest Gap |
|---|---|---|---|
| **Weekly Availability Collection** | ✅ Part C | ❌ `mock/db.json` | No overlap check on public submit; `volunteerId` not saved on created slots |
| **Calendar / Schedule View** | ✅ Part C | ❌ `mock/db.json` + pinned `TODAY_ISO = "2026-12-22"` | Hardcoded mock date in `schedule/page.tsx` & `volunteerStore.ts` |
| **TV Admin Homepage** | ✅ Parts B & D | 🟡 New `/api/v1/tv/*` wired to PG; `/tv-admin/page.tsx` still needs switch | Needs `tv_queue_v2` once Part D is applied |
| **Volunteer Account Auto-Create (`email` + `phone` + `name` + `"Welcome"`)** | ❌ **Missing auth columns** | ❌ Hardcoded demo login (`volunteer@example.test` / `Meadow-TV-26!`) | In-memory `sessions = new Map()` resets on restart; no `password_hash` / `sessions` table |
| **Atomicity (ACID)** | ✅ Strong DB constraints | ❌ JSON file read-modify-write races | Concurrent requests overwrite `mock/db.json` |
| **Normalization (1NF / 2NF / 3NF)** | 🟡 Mostly 3NF | ❌ Name-based joins in JSON | 3 small cleanups listed in Section 5 |
| **Volunteer Profile Popup** | ✅ All data in DB (with 1 note on unassign history) | ❌ `volunteerStore.ts` reads `mock/db.json` | `DELETE FROM tv_assignments` removes unassigned history from `tv_assignments` (only `events` keeps it) |

---

## 2. How Everything Is Handled & Fetched Today vs. Target DB

### 2.1 Availability & Calendar
- **Today (broken for prod):**
  - [scheduleStore.ts](file:///c:/D_Files/Mavericks/main-folder/src/lib/server/scheduleStore.ts#L114-L157) reads/writes `mock/db.json`, does **not** check overlapping slots on public submit, and does **not** attach `volunteerId` to newly created slots (only `volunteerName` and `phone`).
  - [schedule/page.tsx](file:///c:/D_Files/Mavericks/main-folder/src/app/tv-admin/schedule/page.tsx#L52) and [volunteerStore.ts](file:///c:/D_Files/Mavericks/main-folder/src/lib/server/volunteerStore.ts#L29-L31) pin `TODAY_ISO = "2026-12-22"`.
- **Target (Postgres Part C):**
  - Availability is stored in `availability_forms` → `availability_form_fields` → `availability_submissions` → `volunteer_slots`.
  - Calendar fetches `volunteer_slots JOIN volunteers LEFT JOIN tv_assignments` for the active `form_id` / date range (`idx_volunteer_slots_date_active`).
  - `volunteer_weekly_status` view shows who submitted vs. who still needs to submit.
  - Overlap is blocked **only for the same volunteer** via `EXCLUDE USING gist (volunteer_id WITH =, slot_date WITH =, slot_minutes WITH &&) WHERE (is_active = true)`.

### 2.2 Dashboard & Assignment Fetching
| Screen | Today | Target (Single Source of Truth) |
|---|---|---|
| **Super Admin Dashboard** | `GET /api/dashboard` (PG in prod; mock bypassed in prod) | `verification_queue` + `applications` + `checks` + `documents` |
| **TV Admin Homepage** | `/api/v1/tv/dashboard` (PG) ready; legacy pages on `mock/db.json` | `tv_queue_v2` (counts, IST daily progress, `needs_admin_review`) |
| **TV Calendar / Schedule** | `mock/db.json` | `volunteer_slots` + `tv_assignments` + `volunteer_weekly_status` |
| **Volunteer Dashboard ("My calls")** | `scheduleStore.ts` (`mock/db.json`, single demo ID `vol-demo-tv`) | `tv_assignments WHERE volunteer_id = $session_vol_id` joined to `applications` & `volunteer_slots` |
| **Volunteer Profile Popup** | `volunteerStore.ts` (`mock/db.json`) | `volunteers` + `tv_assignments` + `tele_verifications` + `tv_comments` + `events` |

---

## 3. Critical Gap: Auto-Creating Volunteer Accounts (`Welcome`)

### What happens today
- [api/volunteer/route.ts](file:///c:/D_Files/Mavericks/main-folder/src/app/api/volunteer/route.ts#L7-L45) hardcodes **one** account (`volunteer@example.test` / `Meadow-TV-26!`), works only when `NODE_ENV === "development"`, and stores sessions in an in-memory `Map`.
- If a volunteer submits the availability form with `(name, phone, email)` and gets assigned a student, **no login account exists for them**.
- `volunteers` in `schema.sql` Part B currently has **no** `password_hash`, **no** `must_change_password`, and `email` is **not** `UNIQUE`.

### Proposed Additive Schema Block (Add as Part E once approved)
```sql
-- Part E: Volunteer login credentials & persistent DB sessions (additive to `volunteers`)
ALTER TABLE volunteers
  ADD COLUMN IF NOT EXISTS password_hash text,
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS account_created_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_login_at timestamptz;

-- Case-insensitive unique email when provided
CREATE UNIQUE INDEX IF NOT EXISTS idx_volunteers_email_unique
  ON volunteers (lower(btrim(email)))
  WHERE email IS NOT NULL AND btrim(email) <> '';

-- Survives server restarts & serverless deployments (replaces in-memory Map)
CREATE TABLE IF NOT EXISTS volunteer_sessions (
  token_hash text PRIMARY KEY, -- SHA-256 of cookie token (never store raw token)
  volunteer_id bigint NOT NULL REFERENCES volunteers(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_volunteer_sessions_expiry
  ON volunteer_sessions(expires_at);
```

### Safe Atomic Account Auto-Creation Rules
When a volunteer submits `(name, phone, email)` on the availability form **OR** when an admin assigns a student to a volunteer without an account:
1. **Hash `"Welcome"` once in Node (`crypto.scrypt` + random 16-byte salt)** — store `salt:hash`, **never** plaintext `"Welcome"`.
2. **Never overwrite an existing password:**
   ```sql
   INSERT INTO volunteers (name, phone, email, password_hash, must_change_password, account_created_at)
   VALUES ($1, $2, lower(btrim($3)), $4, true, now())
   ON CONFLICT (phone_normalized) DO UPDATE SET
     name = EXCLUDED.name,
     email = coalesce(nullif(lower(btrim(EXCLUDED.email)), ''), volunteers.email),
     password_hash = coalesce(volunteers.password_hash, EXCLUDED.password_hash),
     account_created_at = coalesce(volunteers.account_created_at, now())
   RETURNING id::text, (password_hash = $4) AS used_default_password, must_change_password;
   ```
   - New volunteer → account created immediately with hashed `"Welcome"` and `must_change_password = true`.
   - Returning volunteer who already changed their password → existing `password_hash` is **preserved** (never silently reset back to `"Welcome"`!).
3. **Require `email` when auto-creating an account** — also catch unique-email collision (`23505` on `idx_volunteers_email_unique`) if someone types a different phone number with an already-registered email → return `409 EMAIL_PHONE_MISMATCH`.
4. **Security warning you must know:** Because every new account shares the known default password `"Welcome"`, enforce **`must_change_password = true` on first login** before returning any student PII (phone, address, income, marks). Otherwise anyone who guesses a volunteer's email can read assigned students.

---

## 4. How Our DB Schema Handles Atomicity (ACID)

| Flow | Single DB Transaction + Guarantees |
|---|---|
| **Public Availability Submit** | `BEGIN` → lock `availability_forms` (`FOR SHARE`, verify `is_open = true`) → upsert `volunteers` (`UNIQUE phone_normalized`, auto-create hashed `"Welcome"` account only if `password_hash IS NULL`) → upsert `availability_submissions` (`UNIQUE (form_id, volunteer_id)`) → deactivate removed unassigned slots → insert `volunteer_slots` (`EXCLUDE gist` catches concurrent overlap with `23P01`) → `COMMIT`. If *any* step fails, **nothing** is saved (no orphan volunteer or half-saved week). |
| **Assign Student to Volunteer / Slot** | `BEGIN` → insert `tv_assignments` (`UNIQUE (application_id)` prevents double-assignment under concurrent clicks) → verify app is `all_clear` and volunteer `active` → insert `events` row → `COMMIT`. |
| **Volunteer Saves Checklist + Flags** | `BEGIN` → upsert `tele_verifications` (optimistic `version` check prevents lost updates) → upsert `tv_checklist_items` → sync `tv_flags` (soft-hide removed flags, insert new) → update `tv_assignments.status = 'completed'` **only** on `approve`/`reject` → insert `events` row → `COMMIT`. |
| **Admin Resolves One Flag** | Single `UPDATE tv_flags SET resolved_by, resolved_at, resolution_note WHERE id = $1 AND resolved_at IS NULL` — cannot double-resolve or accidentally clear sibling flags. |
| **Admin / Volunteer Posts Comment** | Independent `INSERT INTO tv_comments` — never blocked by or overwriting `tele_verifications.version`. |
| **Super Admin Approval** | `guard_approval()` trigger inside the same transaction enforces cutoff (`>= 490`), all required docs available, no active jobs, no unresolved checks. |

---

## 5. Normalization Audit (1NF, 2NF, 3NF)

| Rule | Status | Details & Intentional Exceptions |
|---|---|---|
| **1NF (Atomic values, no repeating groups)** | ✅ Mostly clean | `academics` / `subject_marks`, `volunteer_slots`, `tv_checklist_items`, `tv_flags`, `tv_comments`, `availability_form_fields` are all proper child rows. **Cleanup needed:** retire `tv_checklist_items.quick_reasons text[]` (superseded by `tv_flags`). **Intentional exceptions:** `jsonb` for schema-flexible `extracted_fields`, `interview`, `custom_answers`, `schema_snapshot`, `options`. |
| **2NF (No partial dependency on composite PK)** | ✅ Clean | Every composite PK table (`academics(application_id, grade)`, `subject_marks(application_id, grade, subject_slot)`, `tv_checklist_items(application_id, item_key)`, `ocr_pages(job_id, page)`, `sheet_exports(application_id, version)`) stores only attributes depending on the **entire** key. |
| **3NF (No transitive non-key dependencies)** | 🟡 2 minor items | Core FKs (`volunteer_id`, `application_id`, `form_id`, `submission_id`, `flag_id`) eliminated name-based copying (no `volunteer_name` copied into `tv_assignments` or `volunteer_slots`). **Two intentional / minor exceptions:** (1) `availability_submissions.submitted_name/phone/email` snapshots what the volunteer typed that week for audit (intentional history snapshot); (2) `tele_verifications.comments` duplicates derived text from `tv_flags` + `tv_checklist_items` (can be retired once `tv_comments` + `tv_flags` are live). |

---

## 6. Volunteer Profile Popup — Is Everything in the DB?

Checking every item you asked the Volunteer Profile popup to show:

| Popup Section | In `schema.sql`? | Exact Query Source | Status / Catch |
|---|---|---|---|
| **Who they are** (name, phone, email, color, active, joined) | ✅ Yes | `volunteers` | Complete once Part E adds `email` unique index + account metadata. |
| **Assignments: assigned / completed / pending** | ✅ Yes | `tv_assignments WHERE volunteer_id = $1` | Note: `pending` = `status = 'assigned'`. |
| **How many students they verified** | ✅ Yes | `tele_verifications WHERE volunteer_id = $1 AND decision IN ('selected','rejected')` | Exact count. |
| **Comments they gave (and received)** | ✅ Yes | `tv_comments WHERE volunteer_id = $1 OR created_by = $email` | Append-only with `tag`, `application_id`, `flag_id`, `created_at`. |
| **Overall history** | 🟡 **Partial catch** | `events` + `tv_assignments` + `tele_verifications` + `tv_comments` | `DELETE FROM tv_assignments` removes **unassigned** rows from `tv_assignments`, so unassign history lives only in `events`. Keep `events` as the audit timeline (no extra table needed unless you want `unassigned_at` soft-unassign later). |

---

## 7. Recommended Next Action

1. **Approve Part E** (`password_hash`, `must_change_password`, unique `email`, `volunteer_sessions`) to add to [schema.sql](file:///c:/D_Files/Mavericks/system%20design%203.0/schema.sql).
2. **Enforce first-login password change** when `must_change_password = true` (because default password is `"Welcome"`).
3. **Migrate the remaining 3 `mock/db.json` stores** (`scheduleStore.ts`, `volunteerStore.ts`, `api/volunteer/route.ts`) to PostgreSQL using Parts C, D, and E.
