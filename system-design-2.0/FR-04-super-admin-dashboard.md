# FR-04 — Super Admin Dashboard & Queue Visibility

## 1. Functional Requirement
Display applicant records, Cloudflare Vision extraction outputs, confidence scores, open discrepancies, holds, global/admin rejections, current stage (`verification` vs. `tele_verification_ready`), and aggregated queue counts in the Super Admin dashboard (`Server A` / Next.js). One application with multiple documents must count exactly once in its stage and queue.

---

## 2. Implementation Plan (System Design 2.0)

1. **Single Authoritative Queue View (`verification_queue`):**
   - Each unarchived application maps deterministically to one of 6 queues:
     `processing` · `ocr_success_pending_approval` · `manual_verification` · `all_clear` · `globally_rejected` · `admin_rejected`.
   - Holds (`on_hold = true`) overlap the queue and are counted separately without double-counting applications.
2. **Next.js Read API (`Server A`):**
   - `GET /api/v1/dashboard` returns live queue/stage totals, held count, failed job count, and applications-with-issues count from one consistent read-only snapshot.
   - `GET /api/v1/applications` (and current `/api/dashboard`) supports filtering by `queue`, `district`, `marks`, `search`, and cursor pagination (`limit = 25..100`).
   - `GET /api/v1/applications/{application_id}` returns the full applicant profile, 10th/12th `academics` + `subject_marks`, `documents` + `ocr_pages` (`extracted_fields` from Cloudflare Vision), `checks`, and `version`.
3. **Neo-Brutalist Super Admin UI (`main-folder`):**
   - Tabbed dock switching between **Applicants (`all_clear`)**, **Globally rejected**, and **OCR server** (`Student records` & `Health & import history`).
   - Clicking any applicant card or OCR record row opens `ApplicantResumeModal` with `OCR-results` (50/50 split: verification strip, issues list, Entered vs. Read table, document preview + per-document Vision findings) and `All-details` (7-section card grid + collapsible check summary) + high-priority yellow footer decision bar.

---

## 3. API Design

### A. Dashboard Summary (`GET /api/v1/dashboard`)

- **Response (`200 OK`, `Cache-Control: private, no-store`):**
```json
{
  "as_of": "2026-12-18T12:30:00Z",
  "active_applications": 120,
  "by_queue": {
    "processing": 4,
    "ocr_success_pending_approval": 28,
    "manual_verification": 19,
    "all_clear": 58,
    "globally_rejected": 7,
    "admin_rejected": 4
  },
  "by_stage": {
    "verification": 62,
    "tele_verification_ready": 58
  },
  "held": 3,
  "failed_jobs": 2,
  "applications_with_issues": 21
}
```

### B. Filtered Application List (`GET /api/v1/applications`)

- **Query Parameters:** `queue`, `district`, `min_percent`, `search`, `cursor`, `limit` (`1..100`, default `25`)
- **Response (`200 OK`):**
```json
{
  "items": [
    {
      "id": "1",
      "full_name": "Balaji S",
      "preferred_stream": "Engineering",
      "district": "Virudhunagar",
      "queue": "manual_verification",
      "ocr_state": "flagged",
      "on_hold": false,
      "stage": "verification",
      "eligibility": "unresolved",
      "reported_total": 560,
      "confirmed_total": null,
      "confidence": 88.3,
      "open_issue_count": 2,
      "version": "5"
    }
  ],
  "next_cursor": null
}
```

### C. Application Detail (`GET /api/v1/applications/{application_id}`)

- **Response (`200 OK`):** Returns full `applications` profile, `academics` (Grade 10 & 12), `subject_marks`, `documents` (with `ocr_pages`), `checks`, and `version`.

---

## 4. Database Tables & Exact Fields

| Table / View | Exact Columns Used |
|---|---|
| `verification_queue` | `id`, `stage`, `ocr_state`, `on_hold`, `eligibility`, `queue` |
| `applications` | `id`, `full_name`, `preferred_stream`, `district`, `date_of_birth`, `aadhaar_last4`, `mobile`, `email`, `community`, `gender`, `father_name`, `mother_name`, `annual_family_income`, `pincode`, `permanent_address`, `ocr_state`, `review_state`, `on_hold`, `confirmed_total`, `approved_by`, `approved_at`, `stage`, `eligibility`, `version`, `received_at`, `archived_at` |
| `academics` | `application_id`, `grade`, `school`, `board`, `passing_year`, `register_number`, `subject_group`, `reported_total`, `maximum_marks`, `percentage` |
| `subject_marks` | `application_id`, `grade`, `subject_slot`, `reported_mark` |
| `documents` | `id`, `application_id`, `kind`, `slot`, `availability`, `drive_file_id`, `drive_revision` |
| `jobs` | `id`, `document_id`, `state`, `error_code` |
| `ocr_pages` | `job_id`, `page`, `layout`, `confidence`, `extracted_fields`, `redacted_detections` |
| `checks` | `id`, `application_id`, `job_id`, `page`, `field_path`, `result`, `form_value`, `extracted_value`, `confidence`, `severity`, `resolved_at` |

---

## 5. Supporting SQL Queries

```sql
-- 1. Dashboard summary counts (single read-only snapshot)
SELECT
  now() AS as_of,
  count(*)::int AS active_applications,
  count(*) FILTER (WHERE queue = 'processing')::int AS processing,
  count(*) FILTER (WHERE queue = 'ocr_success_pending_approval')::int AS ocr_success_pending_approval,
  count(*) FILTER (WHERE queue = 'manual_verification')::int AS manual_verification,
  count(*) FILTER (WHERE queue = 'all_clear')::int AS all_clear,
  count(*) FILTER (WHERE queue = 'globally_rejected')::int AS globally_rejected,
  count(*) FILTER (WHERE queue = 'admin_rejected')::int AS admin_rejected,
  count(*) FILTER (WHERE stage = 'verification')::int AS stage_verification,
  count(*) FILTER (WHERE stage = 'tele_verification_ready')::int AS stage_tele_verification_ready,
  count(*) FILTER (WHERE on_hold)::int AS held,
  (SELECT count(*)::int FROM jobs WHERE state = 'failed') AS failed_jobs
FROM verification_queue;

-- 2. Full detail load for dashboard + popup inspection (Server A)
SELECT a.id::text AS id, a.full_name, a.preferred_stream,
  a.date_of_birth::text, a.gender, a.aadhaar_last4, a.mobile, a.email, a.community,
  a.father_name, a.father_occupation, a.mother_name, a.mother_occupation,
  a.annual_family_income::float8, a.sibling_count, a.sibling_details,
  coalesce(nullif(trim(a.district), ''), 'Unspecified') AS district,
  a.state, a.pincode, a.permanent_address,
  q.queue, q.ocr_state, q.on_hold, a.confirmed_total, a.approved_at, a.approved_by, a.version,
  ac.reported_total, ac.maximum_marks, ac.percentage::float8 AS percent,
  ARRAY(SELECT json_build_object('grade', ax.grade, 'school', ax.school, 'board', ax.board,
          'passing_year', ax.passing_year, 'register_number', ax.register_number,
          'reported_total', ax.reported_total, 'maximum_marks', ax.maximum_marks, 'percentage', ax.percentage::float8)
        FROM academics ax WHERE ax.application_id = a.id ORDER BY ax.grade) AS academics,
  ARRAY(SELECT json_build_object('grade', sm.grade, 'subject_slot', sm.subject_slot, 'reported_mark', sm.reported_mark)
        FROM subject_marks sm WHERE sm.application_id = a.id ORDER BY sm.grade, sm.subject_slot) AS subjects,
  ARRAY(SELECT json_build_object('field_path', c.field_path, 'result', c.result, 'form_value', c.form_value,
          'extracted_value', c.extracted_value, 'confidence', c.confidence::float8, 'severity', c.severity, 'resolved_at', c.resolved_at)
        FROM checks c WHERE c.application_id = a.id ORDER BY c.id) AS checks,
  ARRAY(SELECT json_build_object('id', d.id::text, 'kind', d.kind, 'availability', d.availability,
          'drive_file_id', d.drive_file_id, 'state', j.state,
          'confidence', (SELECT min(confidence)::float8 FROM ocr_pages WHERE job_id = j.id),
          'ocr_pages', COALESCE((SELECT json_agg(json_build_object('page', p.page, 'layout', p.layout,
            'confidence', p.confidence::float8, 'extracted_fields', p.extracted_fields) ORDER BY p.page)
            FROM ocr_pages p WHERE p.job_id = j.id), '[]'::json))
        FROM documents d LEFT JOIN LATERAL (
          SELECT id, state FROM jobs WHERE document_id = d.id ORDER BY id DESC LIMIT 1
        ) j ON true
        WHERE d.application_id = a.id ORDER BY d.kind, d.slot) AS documents
FROM verification_queue q
JOIN applications a ON a.id = q.id
LEFT JOIN academics ac ON ac.application_id = a.id AND ac.grade = 12
ORDER BY a.received_at DESC, a.id DESC;
```
