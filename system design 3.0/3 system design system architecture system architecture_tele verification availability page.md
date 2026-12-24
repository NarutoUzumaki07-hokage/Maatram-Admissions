# System Design 3.0 — 3. Tele-Verification Volunteer Collection & Weekly Availability (Database Schema Phase)

> **Phase:** **Database schema ONLY** (waiting for your approval before API design, request/response formats, SQL read/write queries, and backend code).
>
> **Canonical schema file:** [schema.sql](file:///c:/D_Files/Mavericks/system%20design%203.0/schema.sql) (Part C).

---

## 1. Goal & How It Supports the Existing Schema

Admins create a **weekly availability collection form** with editable custom fields. Volunteers submit their **name, phone number, custom answers, and multiple availability slots** across that 1-week window.

- If a volunteer **has submitted** for that week → we show their availability slots (`volunteer_weekly_status.has_submitted = true`).
- If **not** → they appear as pending collection so admins can share the form link (`availability_forms.slug_token`).

```text
  [Existing: volunteers] ◄───────────────┐
         │                               │
         │ volunteer_id                  │ volunteer_id
         ▼                               │
  ┌──────────────────────────┐    ┌──────────────────────────┐
  │   availability_forms     │    │  availability_submissions│
  │ (1 row per 1-week window)│◄───│  UNIQUE(form_id, vol_id) │
  └────────────┬─────────────┘    │  custom_answers jsonb    │
               │ form_id          │  schema_snapshot jsonb   │
               ▼                  └────────────┬─────────────┘
  ┌──────────────────────────┐                 │ submission_id
  │ availability_form_fields │                 ▼
  │ (admin-editable fields;  │    ┌──────────────────────────┐
  │  soft-hide is_active)    │    │     volunteer_slots      │
  └──────────────────────────┘    │  1 day -> many slots     │
                                  │  EXCLUDE gist no overlap │
                                  │  per volunteer per day   │
                                  └────────────▲─────────────┘
                                               │ slot_id FK (nullable)
                                  [Existing: tv_assignments]
```

**Compatibility with Part A & Part B:**
- Reuses `volunteers.id` and `volunteers.phone_normalized` (unique last 10 digits) from Part B — no duplicate volunteer table.
- Connects cleanly to `tv_assignments.slot_id` (already created as nullable `bigint` in Part B) via `fk_tv_assignments_slot`.
- Does **not** touch `applications`, `checks`, `ocr_pages`, or `tele_verifications`.

---

## 2. Tables Summary (Part C in `schema.sql`)

| Table / View | Purpose | Key Constraints |
|---|---|---|
| `availability_forms` | One record per weekly form window (`slug_token`, `title`, `description`, `date_from`, `date_to`, `timezone`, `is_open`, `avg_call_minutes`, `version`). | `UNIQUE(slug_token)`, `date_to >= date_from`, max 14-day window (`date_to - date_from <= 13`). |
| `availability_form_fields` | Separate table for admin-added/edited custom form fields (`field_key`, `label`, `field_type`, `placeholder`, `options jsonb`, `is_required`, `sort_order`, `is_active`, `field_version`). | `UNIQUE(form_id, field_key)`, `field_type` check enum, soft-hide via `is_active = false`. |
| `availability_submissions` | One submission per volunteer per weekly form (`submitted_name`, `submitted_phone`, `submitted_email`, `custom_answers jsonb`, `schema_snapshot jsonb`, `version`). | `UNIQUE(form_id, volunteer_id)` — prevents duplicate submissions for the same week. |
| `volunteer_slots` | Individual date + start/end time slots (`slot_date`, `start_time`, `end_time`, generated `slot_minutes int4range`, `is_active`). | `end_time > start_time`, min 30 min, **`EXCLUDE USING gist`** prevents same-volunteer overlap on the same day. |
| `volunteer_weekly_status` *(VIEW)* | Shows every active volunteer for a given week with `has_submitted`, `active_slot_count`, and `total_hours`. | Computed live — never drifts. |

---

## 3. Edge Cases Studied & How the DB Schema Handles Each One

| # | Edge Case | What Goes Wrong Without Protection | How Our DB Schema Handles It |
|---|---|---|---|
| 1 | **Same volunteer books overlapping slots on the same day** (e.g., 10:00–12:00 and 11:00–13:00, even in two concurrent browser tabs) | Double-booked capacity; check-then-write race in JS fails under concurrency. | PostgreSQL `EXCLUDE USING gist (volunteer_id WITH =, slot_date WITH =, slot_minutes WITH &&) WHERE (is_active = true)` rejects overlaps atomically at write time. |
| 2 | **Back-to-back slots** (e.g., 10:00–11:00 and 11:00–12:00) | Naive `<= / >=` overlap checks falsely reject touching slots. | `int4range(..., '[)')` is **half-open** (`[600,660)` and `[660,720)` do NOT overlap), so back-to-back slots are allowed. |
| 3 | **Many volunteers book the exact same date & time** | Accidental `UNIQUE(slot_date, start_time, end_time)` would block other volunteers. | The exclusion constraint is scoped to `volunteer_id` only — 100+ volunteers can book the exact same slot simultaneously with zero conflict. |
| 4 | **One volunteer enters different phone formats** (`+91 98765 43210` vs `09876543210` vs `9876543210`) | Duplicate volunteer rows; weekly status shows them as both "submitted" and "missing". | `volunteers.phone_normalized` (generated last 10 digits) has a `UNIQUE` constraint, forcing upsert onto the single volunteer record. |
| 5 | **Volunteer submits the same week's form twice** | Duplicate submissions & doubled hours in dashboard stats. | `availability_submissions` has `UNIQUE(form_id, volunteer_id)`. A resubmit updates the existing row (with `version` check) instead of creating a duplicate. |
| 6 | **Admin edits/renames/disables a form field *after* volunteers already submitted** | Old answers disappear, change meaning, or fail FK constraints. | `field_key` is immutable, fields are soft-hidden with `is_active = false` (no hard `DELETE`), and each submission saves `schema_snapshot jsonb` capturing the exact labels/types seen at submission time. |
| 7 | **Admin deletes/deactivates a slot that already has assigned students** | Orphaned `tv_assignments.slot_id` rows or lost call history. | `volunteer_slots.is_active` supports soft-deactivation, and `fk_tv_assignments_slot` uses `ON DELETE SET NULL` so student assignments are never accidentally wiped. |
| 8 | **Slot duration too short / reversed / midnight-crossing** (e.g., 14:00–13:00 or 10:00–10:05) | Zero or negative capacity in `computeSlotCapacity()`. | `CHECK (end_time > start_time)` and `CHECK ((EXTRACT(EPOCH FROM (end_time - start_time)) / 60) >= 30)` enforce valid ≥ 30-min slots in DB. |
| 9 | **Slot date outside the form's 1-week window** (e.g., submitting next month on this week's link) | Pollutes the wrong week's calendar. | Cross-table rule enforced in the write transaction (`slot_date BETWEEN form.date_from AND form.date_to`) plus `CHECK ((date_to - date_from) <= 13)` on the form itself. |
| 10 | **Timezone / day boundary mismatch** (IST vs UTC server clock) | A 00:30 IST slot shifts to the previous day in UTC. | `availability_forms.timezone` is explicit (`'Asia/Kolkata'`), and `slot_date` (`date`) + `start_time`/`end_time` (`time`) are stored as wall-clock local schedule values, not shifted UTC instants. |
| 11 | **Form closed mid-submission** | Volunteer loads open form, admin toggles `is_open = false`, volunteer clicks Submit. | Write transaction locks `availability_forms` (`SELECT ... FOR SHARE`) and checks `is_open = true` before inserting. |
| 12 | **Admin rotates leaked share link (`slug_token`)** | Old link must stop working without losing existing submissions. | Submissions link to `form_id` (immutable PK), **not** `slug_token` — rotating `slug_token` invalidates the old URL cleanly while preserving all history. |
| 13 | **Deactivated volunteer (`active = false`)** | Still appears as "missing availability" or gets new assignments. | `volunteer_weekly_status` filters `WHERE v.active = true`; past submissions and slots remain intact for audit/history. |
| 14 | **Volunteer submits with 0 slots (just profile fields)** | Either ambiguous "did they submit?" or breaks slot queries. | `has_submitted = true` with `active_slot_count = 0` is clearly surfaced by `volunteer_weekly_status` (API validation decides whether ≥ 1 slot is mandatory). |
| 15 | **Same volunteer changes their display name on a newer form** | Breaks name-based joins across weeks. | Joins always use `volunteer_id` (never `name`), while `submitted_name` preserves the historical snapshot submitted for that week. |

---

## 4. API Design, Contracts & SQL Queries

### 4.1 API Conventions & Error Contract
- **Style:** REST JSON under `/api/v1/tv/*` (admin, auth required: `tv_admin` or `super_admin`) and `/api/v1/public/availability/*` (public volunteer form, scoped by `slug_token`).
- **Concurrency:** Mutations on forms use `X-Form-Version: <bigint>`; mutations on submissions use `version` in the body (`409 VERSION_CONFLICT` on mismatch).
- **Standard Error Shape:**
  ```json
  { "error": { "code": "SLOT_OVERLAP", "message": "This volunteer already has an overlapping slot on 2026-12-26.", "details": { "date": "2026-12-26" } } }
  ```
- **Common Error Codes:** `400 INVALID_PAYLOAD` · `401 UNAUTHORIZED` · `403 FORM_CLOSED` · `404 FORM_NOT_FOUND` · `409 VERSION_CONFLICT` · `409 SLOT_OVERLAP` (PostgreSQL `23P01` exclusion violation) · `422 SLOT_OUT_OF_WINDOW` · `428 VERSION_HEADER_REQUIRED`.

---

### 4.2 Admin: Create Weekly Availability Form
- **Endpoint:** `POST /api/v1/tv/availability/forms`
- **Auth:** `tv_admin` or `super_admin`
- **Request:**
  ```json
  {
    "title": "Week of Dec 24 – Dec 30",
    "description": "Share the times you can call applicants this week.",
    "dateFrom": "2026-12-24",
    "dateTo": "2026-12-30",
    "timezone": "Asia/Kolkata",
    "avgCallMinutes": 10,
    "fields": [
      {
        "fieldKey": "preferred_language",
        "label": "Preferred call language",
        "fieldType": "select",
        "options": ["Tamil", "English", "Both"],
        "isRequired": true,
        "sortOrder": 1
      }
    ]
  }
  ```
- **Response (`201 Created`):**
  ```json
  {
    "form": {
      "id": "1",
      "slugToken": "a8f39b12c4d5e6f7",
      "title": "Week of Dec 24 – Dec 30",
      "dateFrom": "2026-12-24",
      "dateTo": "2026-12-30",
      "timezone": "Asia/Kolkata",
      "isOpen": true,
      "avgCallMinutes": 10,
      "version": "1"
    },
    "fields": [
      { "id": "10", "fieldKey": "preferred_language", "label": "Preferred call language", "fieldType": "select", "options": ["Tamil", "English", "Both"], "isRequired": true, "sortOrder": 1, "isActive": true }
    ]
  }
  ```
- **SQL (single transaction):**
  ```sql
  INSERT INTO availability_forms (slug_token, title, description, date_from, date_to, timezone, avg_call_minutes, created_by)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
  RETURNING id::text, slug_token, title, description, date_from, date_to, timezone, is_open, avg_call_minutes, version::text;

  INSERT INTO availability_form_fields (form_id, field_key, label, field_type, placeholder, options, is_required, sort_order)
  VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
  RETURNING id::text, field_key, label, field_type, options, is_required, sort_order, is_active;
  ```

---

### 4.3 Admin: Edit Form Settings / Rotate Link
- **Endpoint:** `PATCH /api/v1/tv/availability/forms/:formId`
- **Headers:** `X-Form-Version: <bigint>`
- **Request:** `{ "title"?: "...", "isOpen"?: false, "avgCallMinutes"?: 12, "rotateToken"?: true }`
- **Response (`200 OK`):** Updated `form` with incremented `version` (`409 VERSION_CONFLICT` if stale).
- **SQL:**
  ```sql
  UPDATE availability_forms
  SET title = coalesce($1, title),
      description = coalesce($2, description),
      is_open = coalesce($3, is_open),
      avg_call_minutes = coalesce($4, avg_call_minutes),
      slug_token = CASE WHEN $5::boolean THEN $6 ELSE slug_token END,
      updated_at = now(),
      version = version + 1
  WHERE id = $7 AND version = $8
  RETURNING id::text, slug_token, title, date_from, date_to, is_open, avg_call_minutes, version::text;
  ```

---

### 4.4 Admin: Manage Custom Form Fields (Add / Edit / Soft-Hide)
- **Add field:** `POST /api/v1/tv/availability/forms/:formId/fields`
- **Edit / disable field:** `PATCH /api/v1/tv/availability/forms/:formId/fields/:fieldId`
  - Request: `{ "label"?: "...", "options"?: [...], "isRequired"?: false, "sortOrder"?: 2, "isActive"?: false }`
  - `field_key` is immutable — never updated. Soft-hide sets `is_active = false` so past `availability_submissions.custom_answers` stay readable.
- **SQL:**
  ```sql
  UPDATE availability_form_fields
  SET label = coalesce($1, label),
      placeholder = coalesce($2, placeholder),
      options = coalesce($3::jsonb, options),
      is_required = coalesce($4, is_required),
      sort_order = coalesce($5, sort_order),
      is_active = coalesce($6, is_active),
      field_version = field_version + 1,
      updated_at = now()
  WHERE id = $7 AND form_id = $8
  RETURNING id::text, field_key, label, field_type, options, is_required, sort_order, is_active, field_version;
  ```

---

### 4.5 Admin: Weekly Schedule & Who-Submitted Overview
- **Endpoint:** `GET /api/v1/tv/availability/forms/:formId/schedule`
- **Response (`200 OK`, `Cache-Control: private, no-store`):**
  ```json
  {
    "form": { "id": "1", "dateFrom": "2026-12-24", "dateTo": "2026-12-30", "isOpen": true, "avgCallMinutes": 10 },
    "summary": { "activeVolunteers": 18, "submitted": 12, "pending": 6, "totalSlots": 44, "totalHours": 76.5 },
    "volunteers": [
      { "volunteerId": "3", "name": "Priya R.", "phone": "9876500001", "hasSubmitted": true, "activeSlotCount": 3, "totalHours": 6.0 }
    ],
    "slots": [
      { "id": "101", "volunteerId": "3", "volunteerName": "Priya R.", "date": "2026-12-24", "startTime": "10:00", "endTime": "12:00", "assignedCount": 4, "capacity": 12 }
    ]
  }
  ```
- **SQL Queries:**
  ```sql
  -- 1. Volunteer submission status (submitted vs. pending collection)
  SELECT volunteer_id::text, volunteer_name, phone, has_submitted, submitted_at, active_slot_count, total_hours::float8
  FROM volunteer_weekly_status
  WHERE form_id = $1
  ORDER BY has_submitted ASC, volunteer_name ASC;

  -- 2. Calendar slots + current assigned count
  SELECT s.id::text, s.volunteer_id::text, v.name AS volunteer_name,
         s.slot_date::text AS date, to_char(s.start_time, 'HH24:MI') AS start_time,
         to_char(s.end_time, 'HH24:MI') AS end_time,
         count(ta.id)::int AS assigned_count
  FROM volunteer_slots s
  JOIN volunteers v ON v.id = s.volunteer_id
  LEFT JOIN tv_assignments ta ON ta.slot_id = s.id
  WHERE s.form_id = $1 AND s.is_active = true
  GROUP BY s.id, v.name
  ORDER BY s.slot_date ASC, s.start_time ASC, v.name ASC;
  ```

---

### 4.6 Public: Load Volunteer Availability Form by Token
- **Endpoint:** `GET /api/v1/public/availability/:token`
- **Auth:** Public (capability token `slug_token`). Returns `404 FORM_NOT_FOUND` if invalid/rotated.
- **Response (`200 OK`, `Cache-Control: no-store`):**
  ```json
  {
    "form": { "title": "Week of Dec 24 – Dec 30", "description": "...", "dateFrom": "2026-12-24", "dateTo": "2026-12-30", "timezone": "Asia/Kolkata", "isOpen": true },
    "fields": [
      { "fieldKey": "preferred_language", "label": "Preferred call language", "fieldType": "select", "options": ["Tamil", "English", "Both"], "isRequired": true, "sortOrder": 1 }
    ]
  }
  ```
- **SQL:**
  ```sql
  SELECT id::text, title, description, date_from::text, date_to::text, timezone, is_open
  FROM availability_forms WHERE slug_token = $1;

  SELECT field_key, label, field_type, placeholder, options, is_required, sort_order
  FROM availability_form_fields
  WHERE form_id = $1 AND is_active = true
  ORDER BY sort_order ASC, id ASC;
  ```

---

### 4.7 Public: Submit / Update Weekly Availability (Atomic Transaction)
- **Endpoint:** `PUT /api/v1/public/availability/:token/submissions`
- **Request:**
  ```json
  {
    "name": "Priya R.",
    "phone": "+91 98765 00001",
    "email": "priya@example.org",
    "customAnswers": { "preferred_language": "Tamil" },
    "slots": [
      { "date": "2026-12-24", "startTime": "10:00", "endTime": "12:00" },
      { "date": "2026-12-24", "startTime": "14:00", "endTime": "16:00" }
    ]
  }
  ```
- **Response (`200 OK` / `201 Created`):**
  ```json
  {
    "submissionId": "55",
    "volunteerId": "3",
    "updated": false,
    "slots": [
      { "id": "101", "date": "2026-12-24", "startTime": "10:00", "endTime": "12:00" },
      { "id": "102", "date": "2026-12-24", "startTime": "14:00", "endTime": "16:00" }
    ]
  }
  ```
- **Atomic Write Steps (Single Transaction):**
  1. `SELECT id, date_from, date_to, is_open FROM availability_forms WHERE slug_token = $1 FOR SHARE;` (`404` if missing, `403 FORM_CLOSED` if closed).
  2. Load active `availability_form_fields` for `form_id`; validate required keys + option values; save them into `schema_snapshot`.
  3. Validate every slot has `slot_date BETWEEN date_from AND date_to` (`422 SLOT_OUT_OF_WINDOW`) and `>= 30 min`.
  4. Upsert `volunteers` by `phone_normalized`:
     ```sql
     INSERT INTO volunteers (name, phone, email)
     VALUES ($1, $2, $3)
     ON CONFLICT (phone_normalized) DO UPDATE SET
       name = EXCLUDED.name,
       email = coalesce(nullif(EXCLUDED.email, ''), volunteers.email)
     RETURNING id::text;
     ```
  5. Upsert `availability_submissions` on `(form_id, volunteer_id)` (increments `version` on resubmit).
  6. Soft-deactivate removed previous slots (`UPDATE volunteer_slots SET is_active = false WHERE submission_id = $1 AND ...`) **only if** they have no active `tv_assignments`, then insert new `volunteer_slots`. Catch PostgreSQL error **`23P01`** (`exclusion_violation`) → rollback and return `409 SLOT_OVERLAP`.
  7. `COMMIT`.

---

## 5. Next Step (When You're Ready)

1. Apply Part C (including `CREATE EXTENSION IF NOT EXISTS btree_gist;` and uncommenting `fk_tv_assignments_slot`) to Postgres.
2. Implement `src/lib/server/availabilityDb.ts` + `/api/v1/tv/availability/*` and `/api/v1/public/availability/*` routes with unit tests.
3. Switch `/tv-admin/schedule`, `/tv-admin/volunteers`, and the public form page off `mock/db.json` onto these endpoints.
