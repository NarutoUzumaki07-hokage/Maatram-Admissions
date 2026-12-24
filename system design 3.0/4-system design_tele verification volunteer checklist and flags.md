# System Design 3.0 — 4. Tele-Verification Volunteer Checklist, Flags & Comments (Database Schema Phase)

> **Phase:** **Database schema & redesign analysis ONLY** (waiting for your approval before API design, request/response formats, and backend implementation).
>
> **Canonical schema file:** [schema.sql](file:///c:/D_Files/Mavericks/system%20design%203.0/schema.sql) (Part D).

---

## 1. Audit Verdict: Should We Redesign Part B?

**Yes — a small, targeted normalization is needed.** Checking [interview.ts](file:///c:/D_Files/Mavericks/main-folder/src/lib/tv/interview.ts), [InterviewDialog.tsx](file:///c:/D_Files/Mavericks/main-folder/src/app/volunteer/InterviewDialog.tsx), and [checklist.ts](file:///c:/D_Files/Mavericks/main-folder/src/lib/tv/checklist.ts) exposed three concrete problems with Part B's `tv_checklist_items` alone:

1. **Multi-flag & field-level loss:** In `InterviewDialog.tsx`, a volunteer can attach **up to 30 flags**, each either tied to a specific field (`step = 'income'`, `field = 'monthly'`) OR to the whole section (`field = NULL`) — *and* also write a separate section note (`notes[step]`). Cramming those into `tv_checklist_items.quick_reasons text[]` + one `note text` loses which field was flagged and prevents resolving flags individually.
2. **Duplicate / stale comment blobs:** Flattening flags, answers, and notes into a single `tele_verifications.comments text` column causes edits to go out of sync with the actual flags and mixes volunteer-generated notes with admin comments (`volunteerComments` in JSON Server).
3. **No structured link between OCR checks and volunteer flags:** Volunteers cross-verify OCR values (`father`, `mother`, `tenth`, `twelfth`, `annual`), and admins need to see which assigned calls were flagged/held (`outcome IN ('flag','hold')`) separately from untouched `assigned` calls.

---

## 2. Minimal Redesign (Part D — Additive, Zero Breaking Changes)

We **keep** `volunteers`, `tv_assignments`, `tele_verifications`, and `tv_checklist_items` from Part B, and add **2 small normalized tables + 1 view**:

```text
  [Existing: tele_verifications (1:1 with applications)]
         │
         ├──► tv_checklist_items  (1 row per section: verified/doubtful/mismatch + section note)
         │
         ├──► tv_flags            (0..N rows per section: field_key NULL or specific field,
         │                         reason, severity, send_to_pv, resolution audit)
         │
         └──► tv_comments         (0..N append-only rows: optional flag_id FK,
                                   tag, body, created_by, created_at)
```

### What stays where (Single Source of Truth)
- **Section completion & section note** → `tv_checklist_items` (`state`, `note`).
- **Flagged items (0..N per section, optional `field_key`)** → **`tv_flags`**.
- **Human/admin comments & follow-up log** → **`tv_comments`** (replaces JSON Server `volunteerComments`).
- **Raw OCR vs. Form values** → derived via JOIN from existing `applications`, `academics`, `checks`, `ocr_pages` (never copied).
- **Review-needed indicator (`hold` / `flag` / open flags)** → computed live in **`tv_queue_v2`**.

### New Columns Kept Clean
- `tv_flags.field_key` is **nullable** (`NULL` = whole-section flag, `'annual'` = specific field).
- `tv_flags.is_active` supports soft-hiding when a volunteer switches an answer (e.g., `government = 'Yes'` hides `schoolType`/`fees`) without losing audit history.
- `tv_flags.resolved_by`, `resolved_at`, `resolution_note` let PV/TV Admin close **one** flag while leaving others open.
- `tv_comments.application_id` is **nullable** so the same table also supports general volunteer notes (matching existing `POST /api/tv/volunteers/[id]/comments`).
- `tv_comments.flag_id` (`ON DELETE SET NULL`) links a comment directly to a specific flag when applicable.

---

## 3. Edge Case Matrix & How the Schema Handles Each One

| # | Edge Case | What Goes Wrong Without Part D | How Our Schema Handles It |
|---|---|---|---|
| 1 | **Section has a note, NO flags** | Easy to accidentally treat non-empty note as a flag. | `tv_checklist_items.note` stores the note; `tv_flags` has 0 rows → `open_flag_count = 0`, `needs_admin_review = false`. |
| 2 | **Section has 1+ flags, NO section note** | UI mixes flag reason into the section note box. | `tv_flags` holds the flag rows; `tv_checklist_items.note` stays `''`. |
| 3 | **Section has BOTH a flag AND a separate section note** | Both strings get concatenated and cannot be edited independently. | Stored in separate tables (`tv_flags` vs. `tv_checklist_items.note`). |
| 4 | **Multiple flags in the same section** (e.g., `income.annual` + `income.monthly` + whole `income` section) | `text[]` cannot store per-flag severity, `field_key`, or resolution status. | Each flag is its own row in `tv_flags` with its own `field_key`, `severity`, `send_to_pv`, and `resolved_at`. |
| 5 | **Volunteer changes an answer that hides a previously flagged field** (e.g., `home` from `Owned` → `Rental` hides `propertyDetails`) | Orphaned flag refers to a hidden question. | `tv_flags.is_active = false` soft-hides the flag instead of deleting it (preserving history if needed). |
| 6 | **Volunteer clicks `Hold` mid-call** (partial sections done, not finalized) | Either loses progress or falsely marks `tv_assignments.status = 'completed'`. | `tele_verifications.outcome = 'hold'` saves draft `interview jsonb` + flags; `tv_assignments.status` stays `'assigned'`, `completed_at` stays `NULL`. |
| 7 | **Volunteer clicks `Flag for review`** (needs TV Admin decision) | Indistinguishable from untouched `assigned` calls. | `tele_verifications.outcome = 'flag'`; `tv_queue_v2.needs_admin_review = true` surfaces it immediately on the TV Admin homepage. |
| 8 | **Admin resolves 1 of 2 open flags** | Closing the section clears the second unresolved flag too. | Resolution updates `resolved_at` / `resolved_by` on a single `tv_flags.id`; the other flag remains open until resolved. |
| 9 | **Mandatory EB-card rule when `housingType = 'rental'`** | Duplicated rows if volunteer also flags `housing`. | Derived deterministically in the read layer / PV handoff (just like `buildPvHandoffItems()` in `checklist.ts`) instead of inserting fake duplicate flags. |
| 10 | **Volunteer edits/re-saves comments vs. admin adding a comment** | Last writer overwrites the entire `comments text` blob. | `tv_comments` is append-only (each comment is a row with `created_by` and `created_at`). `tele_verifications.comments` remains optional legacy summary. |
| 11 | **OCR value differs from volunteer-entered value** (e.g., OCR `annual` = `120000`, student says `180000`) | Overwrites the original form or OCR data. | Form stays in `applications`, OCR stays in `ocr_pages`/`checks`, volunteer's confirmed/entered value lives in `tele_verifications.interview` + any discrepancy flag in `tv_flags`. |
| 12 | **Concurrent edits (admin comments while volunteer saves checklist)** | One wipes the other's write. | `tv_comments` inserts are independent of `tele_verifications.version`; checklist/outcome updates are guarded by optimistic `version`. |
| 13 | **General volunteer note not tied to any student** | Forced dummy `application_id` or a second comments table. | `tv_comments.application_id` is nullable (`WHERE application_id IS NOT NULL` partial index keeps student lookups fast). |

---

## 4. Compatibility with Prompts 1, 2 & 3

- **Prompt 1 (Super Admin / OCR):** zero changes to `applications`, `academics`, `documents`, `ocr_pages`, `checks`, `events`.
- **Prompt 2 (TV Admin Homepage):** `tv_queue` continues to work unchanged; `tv_queue_v2` extends it with `open_flag_count`, `comment_count`, and `needs_admin_review`.
- **Prompt 3 (Availability):** zero changes to `availability_forms`, `availability_form_fields`, `availability_submissions`, `volunteer_slots`.

**One small deprecation note:** Once Part D is live, we can stop writing `tv_checklist_items.quick_reasons` (use `tv_flags` as the single source of truth) and retire `mock/db.json`'s `volunteerComments`.

---

## 5. API Design, Request/Response Contracts & SQL Queries

### 5.1 Auth, Concurrency & Error Contract
- **Roles:**
  - Volunteers (`volunteer` session) can read/save **only** applications assigned to their `volunteer_id` (`403 FORBIDDEN` otherwise).
  - Admins (`tv_admin`, `super_admin`) can read all applications, resolve flags, and post comments.
- **Concurrency:** `PUT .../interview` uses `version` optimistic locking (`409 VERSION_CONFLICT` if stale). `POST .../comments` is append-only and never conflicts with checklist saves.
- **Standard Error Shape:**
  ```json
  { "error": { "code": "VERSION_CONFLICT", "message": "This record changed. Refresh before saving." } }
  ```
- **Error Codes:** `400 INVALID_PAYLOAD` · `401 UNAUTHORIZED` · `403 FORBIDDEN` · `404 NOT_FOUND` · `409 VERSION_CONFLICT` · `409 ALREADY_RESOLVED` · `422 INVALID_FLAG_TARGET`.

---

### 5.2 Volunteer / Admin: Load Interview Detail (Read)
- **Endpoint:** `GET /api/v1/tv/applications/:applicationId/interview`
- **Response (`200 OK`, `Cache-Control: private, no-store`):**
  ```json
  {
    "applicationId": "42",
    "locked": false,
    "assignment": { "volunteerId": "3", "status": "assigned", "assignedAt": "2026-12-23T04:00:00Z" },
    "formSnapshot": { "fullName": "Arun K", "fatherName": "Karthik", "annualFamilyIncome": 120000, "tenthTotal": 462, "twelfthTotal": 542 },
    "ocrChecks": [
      { "fieldPath": "marks12.total", "result": "match", "formValue": "542", "extractedValue": "542", "resolvedAt": null }
    ],
    "verification": { "decision": "pending", "outcome": null, "interview": {}, "version": "1", "updatedAt": "2026-12-23T05:00:00Z" },
    "checklistItems": [
      { "itemKey": "family", "state": "verified", "note": "", "sendToPv": false }
    ],
    "flags": [
      { "id": "12", "stepKey": "income", "fieldKey": "monthly", "reason": "Cash income unreported", "severity": "doubtful", "sendToPv": true, "isActive": true, "resolvedAt": null }
    ],
    "comments": [
      { "id": "7", "volunteerId": "3", "flagId": "12", "tag": "issue", "body": "Parent mentioned seasonal farm income.", "createdBy": "priya@maatram.org", "createdAt": "2026-12-23T05:02:00Z" }
    ]
  }
  ```
- **SQL Queries:**
  ```sql
  -- 1. Application + TV verification header
  SELECT a.id::text, a.full_name, a.father_name, a.mother_name, a.annual_family_income::float8,
         ta.volunteer_id::text, ta.status AS assignment_status, ta.assigned_at,
         tv.decision, tv.outcome, tv.interview, tv.version::text, tv.updated_at
  FROM applications a
  LEFT JOIN tv_assignments ta ON ta.application_id = a.id
  LEFT JOIN tele_verifications tv ON tv.application_id = a.id
  WHERE a.id = $1 AND a.archived_at IS NULL;

  -- 2. Section states & notes
  SELECT item_key, state, note, send_to_pv, pv_resolved, pv_note
  FROM tv_checklist_items WHERE application_id = $1 ORDER BY item_key;

  -- 3. Active flags
  SELECT id::text, step_key, field_key, reason, severity, send_to_pv,
         is_active, resolved_by, resolved_at, resolution_note, created_by, created_at
  FROM tv_flags WHERE application_id = $1 AND is_active = true ORDER BY created_at ASC;

  -- 4. Append-only comments
  SELECT id::text, volunteer_id::text, flag_id::text, tag, body, created_by, created_at
  FROM tv_comments WHERE application_id = $1 ORDER BY created_at DESC;
  ```

---

### 5.3 Volunteer: Save Checklist, Section Notes & Flags (Atomic Transaction)
- **Endpoint:** `PUT /api/v1/tv/applications/:applicationId/interview`
- **Request:**
  ```json
  {
    "version": 1,
    "outcome": "flag",
    "reason": "Need TV Admin review on income details.",
    "interview": { "answers": {}, "confirmed": [], "fees": [], "done": ["family","income"], "notes": { "income": "Parent works daily wage." } },
    "sections": [
      { "key": "family", "state": "verified", "note": "", "sendToPv": false },
      { "key": "income", "state": "doubtful", "note": "Parent works daily wage.", "sendToPv": true }
    ],
    "flags": [
      { "stepKey": "income", "fieldKey": "monthly", "reason": "Cash income unreported", "severity": "doubtful", "sendToPv": true }
    ]
  }
  ```
- **Response (`200 OK`):**
  ```json
  {
    "applicationId": "42",
    "decision": "pending",
    "outcome": "flag",
    "tvStage": "assigned",
    "needsAdminReview": true,
    "openFlagCount": 1,
    "version": "2"
  }
  ```
- **Atomic Write Steps:**
  1. Verify caller is the assigned volunteer (or `tv_admin`/`super_admin`) and `tv_assignments.status <> 'completed'`.
  2. Upsert `tele_verifications` checking `version` (`409 VERSION_CONFLICT` if stale).
     - `outcome = 'approve'` → `decision = 'selected'`, marks `tv_assignments.status = 'completed'`, `completed_at = now()`.
     - `outcome = 'reject'` → `decision = 'rejected'`, marks `tv_assignments.status = 'completed'`, `completed_at = now()`.
     - `outcome IN ('hold','flag')` → `decision = 'pending'`, leaves `tv_assignments.status = 'assigned'`, `completed_at = NULL`.
  3. Upsert `tv_checklist_items` (`state`, `note`, `send_to_pv`) — stop writing `quick_reasons`.
  4. Sync `tv_flags`:
     ```sql
     -- Soft-hide previously active flags removed by the volunteer (preserves history)
     UPDATE tv_flags SET is_active = false
     WHERE application_id = $1 AND is_active = true AND resolved_at IS NULL
       AND NOT (step_key || ':' || coalesce(field_key,'') || ':' || reason = ANY($2::text[]));

     -- Insert new active flags
     INSERT INTO tv_flags (application_id, step_key, field_key, reason, severity, send_to_pv, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7);
     ```
  5. Insert audit row into `events` (`action = 'tv_interview_saved'`).
  6. `COMMIT`.

---

### 5.4 Admin: Resolve Single Flag (Leaves Other Flags Open)
- **Endpoint:** `PUT /api/v1/tv/applications/:applicationId/flags/:flagId/resolution`
- **Auth:** `tv_admin` or `super_admin`
- **Request:** `{ "resolutionNote": "Verified salary slip over call with father." }`
- **Response (`200 OK`):**
  ```json
  { "flagId": "12", "resolvedBy": "tv_admin@maatram.org", "resolvedAt": "2026-12-23T16:10:00Z", "remainingOpenFlags": 0 }
  ```
- **SQL:**
  ```sql
  UPDATE tv_flags
  SET resolved_by = $1, resolved_at = now(), resolution_note = $2
  WHERE id = $3 AND application_id = $4 AND is_active = true AND resolved_at IS NULL
  RETURNING id::text, resolved_by, resolved_at, resolution_note;
  ```

---

### 5.5 Volunteer / Admin: Add Append-Only Comment
- **Endpoint:** `POST /api/v1/tv/comments`
- **Request:**
  ```json
  {
    "applicationId": "42",
    "volunteerId": "3",
    "flagId": "12",
    "tag": "follow_up",
    "body": "Called twice; father will send receipt tomorrow morning."
  }
  ```
  *(Pass `applicationId: null` for a general volunteer note.)*
- **Response (`201 Created`):**
  ```json
  { "comment": { "id": "8", "applicationId": "42", "volunteerId": "3", "flagId": "12", "tag": "follow_up", "body": "...", "createdBy": "tv_admin@maatram.org", "createdAt": "2026-12-23T16:12:00Z" } }
  ```
- **SQL:**
  ```sql
  INSERT INTO tv_comments (application_id, volunteer_id, flag_id, tag, body, created_by)
  VALUES ($1, $2, $3, $4, $5, $6)
  RETURNING id::text, application_id::text, volunteer_id::text, flag_id::text, tag, body, created_by, created_at;
  ```

---

### 5.6 TV Admin Homepage (Updated to `tv_queue_v2`)
- `GET /api/v1/tv/dashboard` simply reads from `tv_queue_v2` instead of `tv_queue` to expose `open_flag_count`, `comment_count`, and `needs_admin_review` with zero breaking changes to existing fields.

---

## 6. Next Step (When You're Ready)
1. Apply `schema.sql` Parts B, C, and D to Postgres (after enabling `btree_gist`).
2. Implement the `/api/v1/tv/applications/:id/interview`, `/flags/:flagId/resolution`, and `/comments` handlers + switch `InterviewDialog.tsx` off `mock/db.json`.
