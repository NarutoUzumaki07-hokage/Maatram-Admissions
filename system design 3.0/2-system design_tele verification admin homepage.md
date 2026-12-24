# System Design 3.0 — 2. Tele-Verification (TV) Admin Homepage (Database Schema Phase)

> **Phase:** **Database schema ONLY** (waiting for approval before API design, request/response formats, read queries, and app rewiring).
>
> **Canonical schema file:** [schema.sql](file:///c:/D_Files/Mavericks/system%20design%203.0/schema.sql) (Part A = existing core schema, Part B = new TV tables).
>
> **Deferred to Prompt 3:** `volunteer_slots`, weekly availability collection, and custom admin-editable form builder tables.

---

## 1. Current Audit Findings (JSON Server & `localStorage` Check)

Before designing the tables, I audited the actual TV code in `main-folder`:

| Place | Current Storage | What Needs Replacing |
|---|---|---|
| [applications/\[id\]/page.tsx](file:///c:/D_Files/Mavericks/main-folder/src/app/applications/%5Bid%5D/page.tsx#L23-L41) | `window.localStorage` (`maatram_tv_assignments`) | **Must remove** — TV assignments must live in `tv_assignments` in PostgreSQL. |
| [json-server.mjs](file:///c:/D_Files/Mavericks/main-folder/mock/json-server.mjs) | `mock/db.json` (`volunteers`, `volunteerSlots`, `tvScheduleAssignments`, `teleVerifications`, `volunteerComments`) | Replace with PostgreSQL tables. |
| [verificationStore.ts](file:///c:/D_Files/Mavericks/main-folder/src/lib/server/verificationStore.ts) | Calls JSON server, falls back to reading/writing `mock/db.json` on disk | Replace with `pg` queries against `tv_queue`, `tv_assignments`, `tele_verifications`, `tv_checklist_items`. |

---

## 2. How the New Tables Support the Existing Schema

Nothing in Part A (`applications`, `academics`, `subject_marks`, `documents`, `ocr_pages`, `checks`, `events`, `verification_queue`) is broken or changed.

```text
  [Existing: verification_queue WHERE queue = 'all_clear']
                  │   (Super Admin approved only)
                  ▼
  ┌───────────────────────────┐
  │       tv_assignments      │◄──── volunteer_id FK ────┐
  │  (1 row per assigned app) │                          │
  │  status: assigned|completed│                 ┌───────────────┐
  │  assigned_at, completed_at │                 │   volunteers  │
  └───────────────┬───────────┘                 │  (minimal FK  │
                  │ application_id FK            │   table now;  │
  ┌───────────────▼───────────┐                 │  slots in P3) │
  │    tele_verifications     │──── volunteer_id ┘──────────────┘
  │  (1:1 popup form record)  │
  └───────────────┬───────────┘
                  │ application_id FK (ON DELETE CASCADE)
  ┌───────────────▼───────────┐
  │     tv_checklist_items    │
  │  (6 rows per application) │
  │  verified|doubtful|mismatch│
  └───────────────────────────┘
```

### How the 3 TV Stages Work (Zero Redundant Columns)

- **`unassigned`** = application is in `verification_queue` (`queue = 'all_clear'`) with **no row** in `tv_assignments`.
- **`assigned`** (same as pending) = row exists in `tv_assignments` with `status = 'assigned'`.
- **`completed`** = row exists in `tv_assignments` with `status = 'completed'` and `completed_at IS NOT NULL`.

The `tv_queue` view computes this deterministically in one place so TV Admin homepage (all approved apps) and Volunteer dashboard (filtered by `WHERE volunteer_id = $1`) never disagree.

### How Progress Tracking Blocks Work

The two homepage progress blocks (**Verification** & **Verification Progress**) read directly from indexed timestamps on `tv_assignments`:
- **Assigned today:** `assigned_at` within today's IST date range.
- **Completed today:** `completed_at` within today's IST date range.
- **Remaining / unassigned / pending:** grouped counts from `tv_queue.tv_stage`.

*(No extra daily-stats table needed — `COUNT(*)` over indexed timestamps is exact and cannot drift.)*

---

## 3. Exact JSON Server → PostgreSQL Field Mapping

Every column name was verified against [checklist.ts](file:///c:/D_Files/Mavericks/main-folder/src/lib/tv/checklist.ts), [interview.ts](file:///c:/D_Files/Mavericks/main-folder/src/lib/tv/interview.ts), [schedule.ts](file:///c:/D_Files/Mavericks/main-folder/src/lib/tv/schedule.ts), and [volunteers.ts](file:///c:/D_Files/Mavericks/main-folder/src/lib/tv/volunteers.ts).

### 3.1 `volunteers` (Minimal stub for FKs; availability comes in Prompt 3)

| JSON Server Field | Postgres Column | Type / Constraint |
|---|---|---|
| `id` | `id` | `bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY` |
| `name` | `name` | `text NOT NULL` |
| `phone` | `phone` | `text NOT NULL` |
| *(derived)* | `phone_normalized` | `text GENERATED` last 10 digits, **`UNIQUE`** (prevents duplicate volunteer rows) |
| `email` | `email` | `text` |
| `color` | `color` | `text CHECK (IN ('rust','blue','sage','plum','ochre','lavender'))` |
| `active` | `active` | `boolean NOT NULL DEFAULT true` |
| `joinedAt` | `joined_at` | `timestamptz NOT NULL DEFAULT now()` |

### 3.2 `tv_assignments` (Replaces `tvScheduleAssignments` + `localStorage`)

| JSON Server Field | Postgres Column | Type / Constraint |
|---|---|---|
| `id` | `id` | `bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY` |
| `applicationId` | `application_id` | `bigint NOT NULL UNIQUE REFERENCES applications(id)` |
| `volunteerName` *(was string)* | `volunteer_id` | `bigint NOT NULL REFERENCES volunteers(id)` (normalized FK instead of fragile name matching) |
| `slotId` | `slot_id` | `bigint` nullable (FK to `volunteer_slots` will be added in Prompt 3) |
| `status` | `status` | `text CHECK (IN ('assigned','completed'))` |
| *(missing in JSON)* | `assigned_by` | `text NOT NULL` (admin email / actor) |
| `assignedAt` | `assigned_at` | `timestamptz NOT NULL DEFAULT now()` |
| *(missing in JSON)* | `completed_at` | `timestamptz` (`CHECK ((status='completed') = (completed_at IS NOT NULL))`) |

> **Why `UNIQUE (application_id)`?** A student can only have one active assignment at a time (matches `json-server.mjs` line 183 `409 Conflict`).

### 3.3 `tele_verifications` (Replaces `teleVerifications` — 1:1 popup record)

| JSON Server Field | Postgres Column | Type / Constraint |
|---|---|---|
| `applicationId` | `application_id` | `bigint PRIMARY KEY REFERENCES applications(id)` |
| `volunteerName` | `volunteer_id` | `bigint REFERENCES volunteers(id)` |
| `decision` | `decision` | `text CHECK (IN ('pending','selected','rejected'))` |
| `outcome` | `outcome` | `text CHECK (IN ('approve','reject','hold','flag'))` |
| `reason` | `reason` | `text` |
| `schoolingType` | `schooling_type` | `text CHECK (IN ('govt_75','matric','cbse','other'))` |
| `schoolingAnswer` | `schooling_answer` | `text` |
| `housingType` | `housing_type` | `text CHECK (IN ('owned','rental','other'))` |
| `hasProperties` | `has_properties` | `boolean NOT NULL DEFAULT false` |
| `propertyNote` | `property_note` | `text` |
| `monthlyRevenueText` | `monthly_revenue_text` | `text` |
| `courseChoice` | `course_choice` | `text` |
| `courseReason` | `course_reason` | `text` |
| `extraPvNote` | `extra_pv_note` | `text` |
| `interview` | `interview` | `jsonb NOT NULL DEFAULT '{}'` (holds flexible wizard answers, `fees[]`, `done[]`, `notes`, `flags[]`) |
| `comments` | `comments` | `text` |
| `commentsEditedAt` | `comments_edited_at` | `timestamptz` |
| `decidedBy` | `decided_by` | `text` |
| *(new)* | `completed_at` | `timestamptz` |
| `updatedAt` | `updated_at` | `timestamptz NOT NULL DEFAULT now()` |
| `version` | `version` | `bigint NOT NULL DEFAULT 1` (optimistic locking) |

### 3.4 `tv_checklist_items` (Replaces `teleVerifications.items[]`)

| JSON Server Field | Postgres Column | Type / Constraint |
|---|---|---|
| `applicationId` | `application_id` | `bigint REFERENCES tele_verifications(application_id) ON DELETE CASCADE` |
| `key` | `item_key` | `text CHECK (IN ('family','marks_totals','schooling','course','income','housing'))` |
| `state` | `state` | `text CHECK (IN ('verified','doubtful','mismatch'))` |
| `quickReasons` | `quick_reasons` | `text[] NOT NULL DEFAULT '{}'` |
| `note` | `note` | `text NOT NULL DEFAULT ''` |
| `sendToPv` | `send_to_pv` | `boolean NOT NULL DEFAULT false` |
| `pvResolved` | `pv_resolved` | `boolean NOT NULL DEFAULT false` |
| `pvNote` | `pv_note` | `text` |
| *(new)* | `updated_at` | `timestamptz NOT NULL DEFAULT now()` |

**Primary key:** `(application_id, item_key)` — guarantees at most one row per checklist section per student, and makes `WHERE send_to_pv = true AND pv_resolved = false` indexable for Physical Verification handoff.

---

## 4. Pop-up Derived Details (No Duplication)

When the TV Admin clicks an application card, the popup derives read-only info via JOINs (not copied into `tele_verifications`):
- **Form details:** `applications` + `academics` (10th & 12th) + `subject_marks`.
- **OCR validation result:** `checks` + `documents` + `ocr_pages`.
- **Editable TV checklist & notes:** `tele_verifications` + `tv_checklist_items`.

---

## 5. API Design, Request/Response Formats & SQL Queries

### 5.1 Auth & Concurrency Rules
- All routes require `checkDashboardReadAuth(request, { requireExplicitRoleMatch: false })` and allow `tv_admin` or `super_admin` (`403` otherwise).
- Actor identity comes from `getAdminActor(request)` (`x-admin-email`, fallback `"tv_admin"` / `"super_admin"`).
- Writes to `tele_verifications` use optimistic locking via `version`.
- **Zero `localStorage`, zero `mock/db.json`:** every read and write goes straight to PostgreSQL.

### 5.2 `GET /api/v1/tv/dashboard` — Homepage Queue, Progress & Available Volunteers

**Query params (optional):** `stage=all|unassigned|assigned|completed`, `volunteerId=<id>`, `q=<search>`

**Response (`200 OK`, `Cache-Control: private, no-store`):**
```json
{
  "as_of": "2026-12-23T15:55:00Z",
  "counts": {
    "total": 58,
    "unassigned": 20,
    "assigned": 25,
    "completed": 13
  },
  "progress_today": {
    "timezone": "Asia/Kolkata",
    "assigned_today": 12,
    "completed_today": 7
  },
  "items": [
    {
      "application_id": "42",
      "full_name": "Arun K",
      "gender": "Male",
      "mobile": "9876543210",
      "district": "Madurai",
      "preferred_stream": "Engineering",
      "confirmed_total": 542,
      "approved_at": "2026-12-22T10:15:00Z",
      "tv_stage": "assigned",
      "assignment_id": "9",
      "volunteer_id": "3",
      "volunteer_name": "Priya R.",
      "assigned_at": "2026-12-23T04:00:00Z",
      "completed_at": null,
      "tv_decision": "pending",
      "tv_outcome": null,
      "tv_version": "1"
    }
  ],
  "volunteers": [
    {
      "id": "3",
      "name": "Priya R.",
      "phone": "9876500001",
      "color": "sage",
      "active": true,
      "assigned_count": 4,
      "completed_count": 6
    }
  ]
}
```

**SQL Queries:**
```sql
-- 1. Stage counts + daily progress (IST)
SELECT
  now() AS as_of,
  count(*)::int AS total,
  count(*) FILTER (WHERE tv_stage = 'unassigned')::int AS unassigned,
  count(*) FILTER (WHERE tv_stage = 'assigned')::int AS assigned,
  count(*) FILTER (WHERE tv_stage = 'completed')::int AS completed,
  count(*) FILTER (
    WHERE assigned_at IS NOT NULL
      AND (assigned_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date
  )::int AS assigned_today,
  count(*) FILTER (
    WHERE completed_at IS NOT NULL
      AND (completed_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date
  )::int AS completed_today
FROM tv_queue;

-- 2. Applications list (same view powers Volunteer Dashboard with WHERE volunteer_id = $1)
SELECT application_id::text, full_name, gender, mobile, district, preferred_stream,
       confirmed_total, approved_at, tv_stage, assignment_id::text, volunteer_id::text,
       volunteer_name, assigned_at, completed_at, tv_decision, tv_outcome, tv_version::text
FROM tv_queue
WHERE ($1 = 'all' OR tv_stage = $1)
  AND ($2::bigint IS NULL OR volunteer_id = $2)
  AND ($3 = '' OR lower(coalesce(full_name,'')) LIKE '%' || lower($3) || '%'
       OR lower(coalesce(district,'')) LIKE '%' || lower($3) || '%'
       OR application_id::text = $3)
ORDER BY
  CASE tv_stage WHEN 'unassigned' THEN 1 WHEN 'assigned' THEN 2 ELSE 3 END,
  approved_at ASC, application_id ASC;

-- 3. Available volunteers side panel
SELECT v.id::text, v.name, v.phone, v.color, v.active,
  count(ta.id) FILTER (WHERE ta.status = 'assigned')::int AS assigned_count,
  count(ta.id) FILTER (WHERE ta.status = 'completed')::int AS completed_count
FROM volunteers v
LEFT JOIN tv_assignments ta ON ta.volunteer_id = v.id
WHERE v.active = true
GROUP BY v.id
ORDER BY assigned_count ASC, v.name ASC;
```

### 5.3 `POST /api/v1/tv/assignments` — Assign Approved Application to Volunteer

**Request:**
```json
{ "applicationId": "42", "volunteerId": "3", "slotId": null }
```

**Response (`201 Created`):**
```json
{
  "assignment": {
    "id": "9",
    "application_id": "42",
    "volunteer_id": "3",
    "slot_id": null,
    "status": "assigned",
    "assigned_by": "tv_admin@maatram.org",
    "assigned_at": "2026-12-23T15:56:00Z"
  }
}
```
*(Returns `404` if application is not in `verification_queue` with `queue = 'all_clear'` or volunteer inactive; `409` if already assigned.)*

**SQL:**
```sql
INSERT INTO tv_assignments (application_id, volunteer_id, slot_id, status, assigned_by)
SELECT q.id, v.id, $3, 'assigned', $4
FROM verification_queue q
JOIN volunteers v ON v.id = $2 AND v.active = true
WHERE q.id = $1 AND q.queue = 'all_clear'
RETURNING id::text, application_id::text, volunteer_id::text, slot_id::text, status, assigned_by, assigned_at;
```

### 5.4 `DELETE /api/v1/tv/assignments/:applicationId` — Unassign Application

**Response (`200 OK`):** `{ "unassigned": "42" }` (`404` if no assignment exists, `409` if already `completed`).

**SQL:**
```sql
DELETE FROM tv_assignments
WHERE application_id = $1 AND status = 'assigned'
RETURNING id::text, application_id::text;
```

### 5.5 `PUT /api/v1/tv/verifications/:applicationId` — Save Verification Popup & Checklist

**Request:**
```json
{
  "version": 0,
  "volunteerId": "3",
  "decision": "selected",
  "outcome": "approve",
  "reason": "All details verified on call.",
  "schoolingType": "govt_75",
  "schoolingAnswer": "Needs mentorship support",
  "housingType": "rental",
  "hasProperties": false,
  "propertyNote": "",
  "monthlyRevenueText": "12000",
  "courseChoice": "Engineering",
  "courseReason": "Strong interest in CS",
  "extraPvNote": "",
  "interview": {},
  "comments": "Verified on call.",
  "items": [
    { "key": "family", "state": "verified", "quickReasons": [], "note": "", "sendToPv": false }
  ]
}
```

**Response (`200 OK`):** `{ "verification": { "application_id": "42", "decision": "selected", "version": "1", ... }, "tv_stage": "completed" }`

**Transaction:**
1. Upsert `tele_verifications` (optimistic check on `version`; returns `409` on mismatch).
2. Upsert each item in `tv_checklist_items` (`ON CONFLICT (application_id, item_key) DO UPDATE`).
3. If `decision IN ('selected','rejected')`, set `tv_assignments.status = 'completed'`, `completed_at = now()`.
4. Insert audit row into `events` (`action = 'tv_verification_saved'`).

---

## 6. Implementation Status

- [x] Schema added to [schema.sql](file:///c:/D_Files/Mavericks/system%20design%203.0/schema.sql) (Part B)
- [x] API contracts & SQL queries documented
- [x] Postgres helper (`src/lib/server/tvDb.ts`) & `/api/v1/tv/*` routes
- [x] Remove `window.localStorage` (`maatram_tv_assignments`) from `applications/[id]/page.tsx`
- [x] Unit tests for `tvDb.ts`

