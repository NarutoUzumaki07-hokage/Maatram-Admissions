import { toMappedApplicant, type ApplicantDbRow } from "../../lib/applicants/mapper.ts";
import type {
  DocumentCategory,
  DocumentReference,
  MappedApplicant,
  SubjectMark,
} from "../../lib/importer/types.ts";
import type {
  ComparisonVerdict,
  ParsedDocumentResult,
  ParsedFieldComparison,
  ParsedSubjectRow,
} from "../../lib/parser/parserValidator.ts";
import type { PreprocessorItem } from "../../lib/preprocessor/preprocessorService.ts";
import type { ApplicantScoreReport } from "../../lib/scorer/scorerService.ts";
import type { Application, DashboardCheck, DashboardDocument } from "./data.ts";

const KNOWN_CATEGORIES = new Set<DocumentCategory>([
  "10th_marksheet",
  "12th_marksheet",
  "income_certificate",
  "aadhaar_card",
  "community_certificate",
]);

export function normalizeCategory(kind: string): DocumentCategory | null {
  const k = kind.toLowerCase().trim();
  if (KNOWN_CATEGORIES.has(k as DocumentCategory)) return k as DocumentCategory;
  if (k.includes("10") || k.includes("sslc")) return "10th_marksheet";
  if (k.includes("12") || k.includes("hsc")) return "12th_marksheet";
  if (k.includes("income")) return "income_certificate";
  if (k.includes("aadhaar") || k.includes("aadhar")) return "aadhaar_card";
  if (k.includes("community")) return "community_certificate";
  return null;
}

function toDriveUrl(driveFileId: string | null | undefined): string | null {
  if (!driveFileId) return null;
  if (/^https?:\/\//i.test(driveFileId)) return driveFileId;
  return `https://drive.google.com/file/d/${driveFileId}/view`;
}

function toVerdict(result: string): ComparisonVerdict {
  const r = result.toLowerCase();
  if (r === "match") return "match";
  if (r === "mismatch" || r === "total_mismatch") return "mismatch";
  if (r === "ocr_conflict" || r === "ambiguous") return "ocr_conflict";
  if (r === "missing_in_form") return "missing_in_form";
  if (r === "invalid_sum_or_range") return "out_of_range";
  return "missing_in_ocr";
}

function formatSubjectName(slot: string): string {
  return slot.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function mapCheckToCategoryAndField(
  check: DashboardCheck
): { category: DocumentCategory; fieldName: string; isSubject: boolean } | null {
  const fp = check.field_path;
  if (fp === "12" || fp === "marks12.total") {
    return { category: "12th_marksheet", fieldName: "12th Total Marks", isSubject: false };
  }
  if (fp === "10" || fp === "marks10.total") {
    return { category: "10th_marksheet", fieldName: "10th Total Marks", isSubject: false };
  }
  if (fp === "marks12.passing_year" || fp === "marks12.year") {
    return { category: "12th_marksheet", fieldName: "12th Year of Passing", isSubject: false };
  }
  if (fp === "marks12.register_number" || fp === "marks12.reg") {
    return { category: "12th_marksheet", fieldName: "12th Register No", isSubject: false };
  }
  if (fp === "marks10.passing_year" || fp === "marks10.year") {
    return { category: "10th_marksheet", fieldName: "10th Year of Passing", isSubject: false };
  }
  if (fp === "aadhaar.last4") {
    return { category: "aadhaar_card", fieldName: "Aadhaar Last 4 Digits", isSubject: false };
  }
  if (fp === "community_certificate.community") {
    return { category: "community_certificate", fieldName: "Community Category", isSubject: false };
  }
  if (fp === "income_certificate.income" || fp === "income_certificate.annual_family_income") {
    return { category: "income_certificate", fieldName: "Annual Family Income", isSubject: false };
  }

  const [prefix, rawSub] = fp.split(".");
  const cat = normalizeCategory(prefix);
  if (!cat || !rawSub) return null;

  const isMarksheet = cat === "10th_marksheet" || cat === "12th_marksheet";
  const nonSubjectKeys = new Set(["name", "dob", "subject", "layout", "document", "total"]);
  const isSubject = isMarksheet && !nonSubjectKeys.has(rawSub.toLowerCase());

  return {
    category: cat,
    fieldName: formatSubjectName(rawSub),
    isSubject,
  };
}

function parseNumeric(val: string | number | null | undefined): number | null {
  if (val == null || val === "") return null;
  const n = Number(String(val).replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) ? n : null;
}

function buildParsedDocsFromApplication(
  app: Application,
  docIdByCategory: Partial<Record<DocumentCategory, string>>
): ParsedDocumentResult[] {
  const byCategory = new Map<
    DocumentCategory,
    {
      doc: DashboardDocument | undefined;
      fields: Map<string, ParsedFieldComparison>;
      subjects: Map<string, ParsedSubjectRow>;
    }
  >();

  for (const cat of KNOWN_CATEGORIES) {
    const doc = app.documents.find((d) => normalizeCategory(d.kind) === cat);
    byCategory.set(cat, {
      doc,
      fields: new Map(),
      subjects: new Map(),
    });
  }

  // 1) Populate from Postgres `checks` (prioritize higher-severity / non-resolved checks)
  const severityRank = (v: ComparisonVerdict) =>
    v === "mismatch" || v === "out_of_range" ? 4 : v === "ocr_conflict" ? 3 : v === "missing_in_ocr" ? 2 : 1;

  for (const check of app.checks ?? []) {
    const info = mapCheckToCategoryAndField(check);
    if (!info) continue;
    const bucket = byCategory.get(info.category);
    if (!bucket) continue;

    const verdict = toVerdict(check.result);
    if (info.isSubject) {
      const existing = bucket.subjects.get(info.fieldName);
      if (!existing || severityRank(verdict) >= severityRank(existing.verdict)) {
        const ocrMarks = parseNumeric(check.extracted_value);
        bucket.subjects.set(info.fieldName, {
          subject: info.fieldName,
          ocr_digits: ocrMarks,
          ocr_words_value: null,
          ocr_marks: ocrMarks,
          ocr_confidence: check.confidence,
          form_marks: parseNumeric(check.form_value),
          verdict,
          note: check.result.replace(/_/g, " "),
          bbox: null,
        });
      }
    } else {
      const existing = bucket.fields.get(info.fieldName);
      if (!existing || severityRank(verdict) >= severityRank(existing.verdict)) {
        bucket.fields.set(info.fieldName, {
          field: info.fieldName,
          form_value: check.form_value,
          ocr_value: check.extracted_value,
          confidence: check.confidence,
          verdict,
          bbox: null,
        });
      }
    }
  }

  // 2) Enrich with `ocr_pages.extracted_fields` for any fields not already in `checks`
  for (const doc of app.documents) {
    const cat = normalizeCategory(doc.kind);
    if (!cat) continue;
    const bucket = byCategory.get(cat);
    if (!bucket) continue;

    for (const page of doc.ocr_pages ?? []) {
      const fields = page.extracted_fields ?? {};
      for (const [rawKey, rawVal] of Object.entries(fields)) {
        if (rawVal == null || rawVal === "") continue;
        const valStr = String(rawVal);

        if (cat === "12th_marksheet" && rawKey === "total") {
          if (!bucket.fields.has("12th Total Marks")) {
            bucket.fields.set("12th Total Marks", {
              field: "12th Total Marks",
              form_value: app.reported_total != null ? String(app.reported_total) : null,
              ocr_value: valStr,
              confidence: page.confidence,
              verdict:
                app.reported_total != null && Number(valStr) === app.reported_total
                  ? "match"
                  : app.reported_total != null
                    ? "mismatch"
                    : "missing_in_form",
              bbox: null,
            });
          }
          continue;
        }
        if (cat === "10th_marksheet" && rawKey === "total") {
          const ac10 = app.academics?.find((a) => a.grade === 10);
          if (!bucket.fields.has("10th Total Marks")) {
            bucket.fields.set("10th Total Marks", {
              field: "10th Total Marks",
              form_value: ac10?.reported_total != null ? String(ac10.reported_total) : null,
              ocr_value: valStr,
              confidence: page.confidence,
              verdict:
                ac10?.reported_total != null && Number(valStr) === ac10.reported_total
                  ? "match"
                  : ac10?.reported_total != null
                    ? "mismatch"
                    : "missing_in_form",
              bbox: null,
            });
          }
          continue;
        }
        if (cat === "aadhaar_card" && rawKey === "last4") {
          if (!bucket.fields.has("Aadhaar Last 4 Digits")) {
            bucket.fields.set("Aadhaar Last 4 Digits", {
              field: "Aadhaar Last 4 Digits",
              form_value: app.aadhaar_last4 ?? null,
              ocr_value: valStr,
              confidence: page.confidence,
              verdict:
                app.aadhaar_last4 && valStr === app.aadhaar_last4
                  ? "match"
                  : app.aadhaar_last4
                    ? "mismatch"
                    : "missing_in_form",
              bbox: null,
            });
          }
          continue;
        }
        if (cat === "community_certificate" && rawKey === "community") {
          if (!bucket.fields.has("Community Category")) {
            bucket.fields.set("Community Category", {
              field: "Community Category",
              form_value: app.community ?? null,
              ocr_value: valStr,
              confidence: page.confidence,
              verdict:
                app.community && valStr.toLowerCase() === app.community.toLowerCase()
                  ? "match"
                  : app.community
                    ? "mismatch"
                    : "missing_in_form",
              bbox: null,
            });
          }
          continue;
        }

        const isMarksheet = cat === "10th_marksheet" || cat === "12th_marksheet";
        const isSubject = isMarksheet && !["name", "dob", "total"].includes(rawKey.toLowerCase());
        const prettyName = formatSubjectName(rawKey);

        if (isSubject) {
          if (!bucket.subjects.has(prettyName)) {
            const num = parseNumeric(valStr);
            bucket.subjects.set(prettyName, {
              subject: prettyName,
              ocr_digits: num,
              ocr_words_value: null,
              ocr_marks: num,
              ocr_confidence: page.confidence,
              form_marks: null,
              verdict: "missing_in_form",
              note: "Extracted from OCR",
              bbox: null,
            });
          }
        } else if (!bucket.fields.has(prettyName)) {
          bucket.fields.set(prettyName, {
            field: prettyName,
            form_value: rawKey === "name" ? app.full_name : null,
            ocr_value: valStr,
            confidence: page.confidence,
            verdict:
              rawKey === "name" && app.full_name
                ? valStr.toLowerCase() === app.full_name.toLowerCase()
                  ? "match"
                  : "mismatch"
                : "missing_in_form",
            bbox: null,
          });
        }
      }
    }
  }

  const results: ParsedDocumentResult[] = [];
  for (const [cat, bucket] of byCategory.entries()) {
    if (!bucket.doc && bucket.fields.size === 0 && bucket.subjects.size === 0) continue;
    const fields = [...bucket.fields.values()];
    const subjects = [...bucket.subjects.values()];
    const docId = docIdByCategory[cat] ?? bucket.doc?.id ?? `${app.id}-${cat}`;

    const matchedCount =
      fields.filter((f) => f.verdict === "match").length +
      subjects.filter((s) => s.verdict === "match").length;
    const mismatchCount =
      fields.filter((f) => f.verdict === "mismatch" || f.verdict === "out_of_range").length +
      subjects.filter((s) => s.verdict === "mismatch" || s.verdict === "out_of_range").length;
    const conflictCount =
      fields.filter((f) => f.verdict === "ocr_conflict").length +
      subjects.filter((s) => s.verdict === "ocr_conflict").length;
    const missingCount =
      fields.filter((f) => f.verdict === "missing_in_ocr" || f.verdict === "missing_in_form").length +
      subjects.filter((s) => s.verdict === "missing_in_ocr" || s.verdict === "missing_in_form").length;

    results.push({
      doc_id: docId,
      source_file_reference: bucket.doc?.drive_file_id ?? cat,
      page_number: 1,
      layout_type: cat,
      subjects,
      fields,
      ocr_printed_total: null,
      ocr_printed_total_words: null,
      computed_subject_sum: null,
      total_matches_sum: null,
      matched_count: matchedCount,
      mismatch_count: mismatchCount,
      missing_count: missingCount,
      conflict_count: conflictCount,
      status: mismatchCount + conflictCount > 0 ? "Needs Review" : "Completed",
    });
  }

  return results;
}

export function buildDashboardModalData(
  app: Application,
  dbRow: ApplicantDbRow | undefined,
  existingScore: ApplicantScoreReport | null
): {
  mapped: MappedApplicant;
  scoreReport: ApplicantScoreReport;
  parsedDocs: ParsedDocumentResult[];
  prepItems: PreprocessorItem[];
  docIdByCategory: Partial<Record<DocumentCategory, string>>;
} {
  const ac10 = app.academics?.find((a) => a.grade === 10);
  const ac12 = app.academics?.find((a) => a.grade === 12);

  const mapSubjects = (grade: number): SubjectMark[] =>
    (app.subjects ?? [])
      .filter((s) => s.grade === grade)
      .map((s) => ({
        name: formatSubjectName(s.subject_slot),
        marks: s.reported_mark,
      }));

  const docIdByCategory: Partial<Record<DocumentCategory, string>> = {};
  const mappedDocuments: DocumentReference[] = [];
  const prepItems: PreprocessorItem[] = [];

  for (const d of app.documents) {
    if (d.availability === "missing") continue;
    const category = normalizeCategory(d.kind);
    if (!category) continue;
    const docId = d.id ?? `${app.id}-${category}`;
    docIdByCategory[category] = docId;

    mappedDocuments.push({
      category,
      original_filename: d.kind,
      drive_reference: toDriveUrl(d.drive_file_id),
      source_submission_id: app.id,
      upload_metadata: {
        id: docId,
        availability: d.availability,
        unverifiedType: app.checks?.some(check =>
          !check.resolved_at && check.result === "wrong_or_unknown" &&
          normalizeCategory(check.field_path.split(".")[0]) === category
        ),
        detectedCategory: normalizeCategory(d.ocr_pages?.[0]?.layout ?? ""),
        state: d.state,
        confidence: d.confidence,
      },
    });

    const isDone = d.state === "done" || d.state === "completed" || (d.ocr_pages?.length ?? 0) > 0;
    prepItems.push({
      doc_id: docId,
      applicant_id: app.id,
      applicant_name: app.full_name || "Unnamed applicant",
      original_filename: d.kind,
      source_path: d.drive_file_id ?? d.kind,
      processing_status: isDone ? "Completed" : d.state === "failed" ? "Failed" : "Pending",
      readability_verdict: isDone ? "READABLE" : "PENDING",
      page_count: d.ocr_pages?.length || 1,
      attempts: 1,
      last_updated_at: app.imported_at,
      duration_ms: null,
      errors: [],
      pages: [],
    });
  }

  const mapped: MappedApplicant = dbRow
    ? toMappedApplicant(dbRow)
    : {
        source_submission_id: app.id,
        source_timestamp: app.imported_at,
        raw_row: {},
        personal: {
          full_name: app.full_name || "Unnamed applicant",
          dob: app.date_of_birth ?? null,
          gender: app.gender ?? null,
          blood_group: app.blood_group ?? null,
          aadhaar_masked: app.aadhaar_last4 ? `XXXX-XXXX-${app.aadhaar_last4}` : null,
          aadhaar_hash: null,
          mobile: app.mobile ?? "",
          email: app.email?.trim() ?? "",
          nationality: app.nationality ?? null,
          community: app.community ?? null,
        },
        parents: {
          father_name: app.father_name ?? null,
          father_occupation: app.father_occupation ?? null,
          father_mobile: null,
          mother_name: app.mother_name ?? null,
          mother_occupation: app.mother_occupation ?? null,
          mother_mobile: null,
          guardian_details: app.guardian_details ?? null,
          annual_family_income: app.annual_family_income ?? null,
          sibling_info: app.sibling_details ?? null,
          num_siblings: app.sibling_count ?? null,
        },
        address: {
          door_street: app.street ?? null,
          village_town: app.village_town ?? null,
          district: app.district || null,
          state: app.state ?? null,
          pincode: app.pincode ?? null,
          communication_address: null,
          permanent_address: app.permanent_address ?? null,
        },
        academic_10th: {
          school_name: ac10?.school ?? null,
          board: ac10?.board ?? null,
          year_of_passing: ac10?.passing_year ?? null,
          register_number: ac10?.register_number ?? null,
          subjects: mapSubjects(10),
          total_marks: ac10?.reported_total ?? null,
          max_marks: ac10?.maximum_marks ?? null,
          percentage: ac10?.percentage ?? null,
        },
        academic_12th: {
          school_name: ac12?.school ?? null,
          board: ac12?.board ?? null,
          year_of_passing: ac12?.passing_year ?? null,
          register_number: ac12?.register_number ?? null,
          group_combination: ac12?.subject_group ?? null,
          subjects: mapSubjects(12),
          total_marks: ac12?.reported_total ?? app.reported_total,
          max_marks: ac12?.maximum_marks ?? app.maximum_marks,
          percentage: ac12?.percentage ?? app.percent,
        },
        interested_stream:
          app.preferred_stream === "Engineering" || app.preferred_stream === "Arts"
            ? app.preferred_stream
            : null,
        documents: mappedDocuments,
      };

  const parsedDocs = buildParsedDocsFromApplication(app, docIdByCategory);

  if (existingScore) {
    return { mapped, scoreReport: existingScore, parsedDocs, prepItems, docIdByCategory };
  }

  const confidences = app.documents
    .map((d) => d.confidence)
    .filter((c): c is number => c != null);
  const avgConf =
    confidences.length > 0
      ? Math.round(confidences.reduce((sum, c) => sum + c, 0) / confidences.length)
      : app.queue === "all_clear"
        ? 95
        : app.ocr_state === "flagged"
          ? 45
          : 70;

  const verdict =
    app.queue === "all_clear"
      ? "Verified"
      : app.ocr_state === "flagged" || app.queue === "globally_rejected" || app.queue === "admin_rejected"
        ? "Flagged"
        : "Needs Review";

  const scoreReport: ApplicantScoreReport = {
    applicant_id: app.id,
    applicant_name: app.full_name || "Unnamed applicant",
    trust_score: avgConf,
    verdict,
    severity: verdict === "Flagged" ? "HIGH" : verdict === "Needs Review" ? "MEDIUM" : "NONE",
    in_manual_review: app.queue === "manual_verification" || app.on_hold,
    rules_version: "dashboard",
    reasons: app.issues,
    caller_note: "",
    disputed_doc_id: null,
    disputed_image_path: null,
    disputed_bbox: null,
    disputed_field: null,
    entered_value: app.reported_total != null ? String(app.reported_total) : null,
    uploaded_value: app.confirmed_total != null ? String(app.confirmed_total) : null,
    created_at: app.imported_at ?? new Date().toISOString(),
  };

  return { mapped, scoreReport, parsedDocs, prepItems, docIdByCategory };
}
