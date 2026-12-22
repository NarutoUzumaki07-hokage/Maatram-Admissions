import crypto from "crypto";
import { z } from "zod";
import {
  DOCUMENT_KEY_TO_CATEGORY,
  resolveHeaderMap,
} from "./fieldMapping.ts";
import type {
  DocumentReference,
  MappedApplicant,
  PreviewSummary,
  RecordClassification,
  SubjectMark,
  ValidatedRecord,
} from "./types.ts";

const mobileSchema = z
  .string()
  .regex(/^(\+91[\s-]?)?[6-9]\d{9}$/, "Invalid Indian mobile number (expected 10 digits starting with 6-9)");

const emailSchema = z.string().email("Invalid email address format");

const pincodeSchema = z.string().regex(/^\d{6}$/, "Invalid pincode (expected 6 digits)");

function parseOptionalNumber(raw: string): { value: number | null; invalid: boolean } {
  if (!raw) return { value: null, invalid: false };
  const cleaned = raw.replace(/[,₹\s]/g, "");
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return { value: null, invalid: true };
  return { value: num, invalid: false };
}

function parseOptionalInt(raw: string): { value: number | null; invalid: boolean } {
  if (!raw) return { value: null, invalid: false };
  const num = Number(raw.trim());
  if (!Number.isInteger(num)) return { value: null, invalid: true };
  return { value: num, invalid: false };
}

function normalizeDate(raw: string): { isoDate: string | null; invalid: boolean } {
  if (!raw) return { isoDate: null, invalid: false };
  const s = raw.trim();
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(s + "T00:00:00Z");
    return Number.isNaN(d.getTime()) ? { isoDate: null, invalid: true } : { isoDate: s, invalid: false };
  }
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    const iso = `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
    const d = new Date(iso + "T00:00:00Z");
    return Number.isNaN(d.getTime()) ? { isoDate: null, invalid: true } : { isoDate: iso, invalid: false };
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return { isoDate: parsed.toISOString().slice(0, 10), invalid: false };
  }
  return { isoDate: null, invalid: true };
}

function normalizeTimestamp(raw: string): string | null {
  if (!raw) return null;
  const d = new Date(raw.trim());
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function maskAndHashAadhaar(raw: string): { masked: string | null; hash: string | null; invalid: boolean } {
  if (!raw) return { masked: null, hash: null, invalid: false };
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 12) return { masked: null, hash: null, invalid: true };
  const masked = `XXXX-XXXX-${digits.slice(-4)}`;
  const hash = crypto.createHash("sha256").update(digits).digest("hex");
  return { masked, hash, invalid: false };
}

function normalizeStream(raw: string): "Engineering" | "Arts" | null {
  const low = raw.trim().toLowerCase();
  if (!low) return null;
  if (low.includes("eng")) return "Engineering";
  if (low.includes("art")) return "Arts";
  return null;
}

function extractFilenameFromRef(ref: string): string | null {
  if (!ref) return null;
  try {
    const url = new URL(ref);
    const idParam = url.searchParams.get("id");
    if (idParam) return `drive_${idParam}`;
    const seg = url.pathname.split("/").filter(Boolean).pop();
    return seg ?? null;
  } catch {
    return ref.split(/[\\/]/).pop() || null;
  }
}

function buildStableSubmissionId(
  explicitId: string,
  timestamp: string,
  email: string,
  reg12: string,
  reg10: string,
  mobile: string
): string {
  if (explicitId) return explicitId.trim();
  const fingerprint = `${timestamp.trim()}|${email.trim().toLowerCase()}|${reg12.trim()}|${reg10.trim()}|${mobile.trim()}`;
  return "gf_" + crypto.createHash("sha256").update(fingerprint).digest("hex").slice(0, 24);
}

/**
 * Maps, normalizes, validates, and classifies parsed CSV rows against existing DB submission IDs.
 */
export function validateAndPreviewCsv(params: {
  filename: string;
  fileSizeBytes: number;
  headers: string[];
  rows: Record<string, string>[];
  existingSubmissionIds?: Set<string>;
}): PreviewSummary {
  const { filename, fileSizeBytes, headers, rows, existingSubmissionIds = new Set() } = params;
  const { keyToHeader, unmappedHeaders, missingRequiredKeys } = resolveHeaderMap(headers);
  const getVal = (row: Record<string, string>, key: string): string => {
    const h = keyToHeader[key];
    return h ? (row[h] ?? "").trim() : "";
  };

  const seenInCsv = new Set<string>();
  const validatedRecords: ValidatedRecord[] = [];
  let validCount = 0;
  let invalidCount = 0;
  let duplicateCount = 0;
  let needsReviewCount = 0;

  rows.forEach((rawRow, idx) => {
    const rowNumber = idx + 1;
    const hardErrors: string[] = [];
    const reviewWarnings: string[] = [];

    const fullName = getVal(rawRow, "full_name");
    const mobile = getVal(rawRow, "mobile");
    const email = getVal(rawRow, "email");
    const rawStream = getVal(rawRow, "interested_stream");
    const stream = normalizeStream(rawStream);

    if (!fullName) hardErrors.push("Missing required Full Name");
    if (!mobile) hardErrors.push("Missing required Mobile Number");
    else if (!mobileSchema.safeParse(mobile).success) hardErrors.push("Invalid Mobile Number format");

    if (!email) hardErrors.push("Missing required Email Address");
    else if (!emailSchema.safeParse(email).success) hardErrors.push("Invalid Email Address format");

    if (!rawStream) hardErrors.push("Missing required Interested Stream");
    else if (!stream) hardErrors.push(`Unsupported Interested Stream '${rawStream}' (expected Engineering or Arts)`);

    const dobRes = normalizeDate(getVal(rawRow, "dob"));
    if (dobRes.invalid) hardErrors.push("Invalid Date of Birth format");

    const pincode = getVal(rawRow, "pincode");
    if (pincode && !pincodeSchema.safeParse(pincode).success) {
      hardErrors.push("Invalid Pincode format (expected 6 digits)");
    }

    const aadhaar = maskAndHashAadhaar(getVal(rawRow, "aadhaar_number"));
    if (aadhaar.invalid) reviewWarnings.push("Aadhaar number is not 12 digits");

    // 10th Academics
    const subjects10: SubjectMark[] = [
      { name: "Tamil", marks: parseOptionalNumber(getVal(rawRow, "10th_tamil")).value },
      { name: "English", marks: parseOptionalNumber(getVal(rawRow, "10th_english")).value },
      { name: "Mathematics", marks: parseOptionalNumber(getVal(rawRow, "10th_maths")).value },
      { name: "Science", marks: parseOptionalNumber(getVal(rawRow, "10th_science")).value },
      { name: "Social Science", marks: parseOptionalNumber(getVal(rawRow, "10th_social")).value },
    ].filter((s) => s.marks !== null);

    const t10Total = parseOptionalNumber(getVal(rawRow, "10th_total"));
    const t10Max = parseOptionalNumber(getVal(rawRow, "10th_max"));
    const t10Pct = parseOptionalNumber(getVal(rawRow, "10th_pct"));
    const t10Year = parseOptionalInt(getVal(rawRow, "10th_year"));
    if (t10Total.invalid || t10Max.invalid || t10Pct.invalid || t10Year.invalid) {
      hardErrors.push("Non-numeric 10th academic marks/year/percentage");
    }
    if (t10Pct.value !== null && (t10Pct.value < 0 || t10Pct.value > 100)) {
      hardErrors.push("10th percentage out of range (0-100)");
    }
    if (t10Total.value !== null && t10Max.value !== null && t10Total.value > t10Max.value) {
      hardErrors.push("10th total marks exceed maximum marks");
    }

    // 12th Academics (6 subjects)
    const subjects12: SubjectMark[] = [];
    for (let sIdx = 1; sIdx <= 6; sIdx++) {
      const sName = getVal(rawRow, `12th_sub${sIdx}_name`) || `Subject ${sIdx}`;
      const sMarks = parseOptionalNumber(getVal(rawRow, `12th_sub${sIdx}_marks`));
      if (sMarks.invalid) {
        hardErrors.push(`Non-numeric 12th marks for ${sName}`);
      } else if (sMarks.value !== null) {
        if (sMarks.value < 0 || sMarks.value > 100) {
          hardErrors.push(`12th marks out of range (0-100) for ${sName}`);
        }
        subjects12.push({ name: sName, marks: sMarks.value });
      }
    }

    const t12Total = parseOptionalNumber(getVal(rawRow, "12th_total"));
    const t12Max = parseOptionalNumber(getVal(rawRow, "12th_max"));
    const t12Pct = parseOptionalNumber(getVal(rawRow, "12th_pct"));
    const t12Year = parseOptionalInt(getVal(rawRow, "12th_year"));
    if (t12Total.invalid || t12Max.invalid || t12Pct.invalid || t12Year.invalid) {
      hardErrors.push("Non-numeric 12th academic marks/year/percentage");
    }
    if (t12Pct.value !== null && (t12Pct.value < 0 || t12Pct.value > 100)) {
      hardErrors.push("12th percentage out of range (0-100)");
    }
    if (t12Total.value !== null && t12Max.value !== null && t12Total.value > t12Max.value) {
      hardErrors.push("12th total marks exceed maximum marks");
    }

    const rawTimestamp = getVal(rawRow, "source_timestamp");
    const sourceSubmissionId = buildStableSubmissionId(
      getVal(rawRow, "source_submission_id"),
      rawTimestamp,
      email,
      getVal(rawRow, "12th_reg_no"),
      getVal(rawRow, "10th_reg_no"),
      mobile
    );

    const documents: DocumentReference[] = [];
    for (const [fieldKey, category] of Object.entries(DOCUMENT_KEY_TO_CATEGORY)) {
      const refVal = getVal(rawRow, fieldKey);
      if (refVal) {
        documents.push({
          category,
          original_filename: extractFilenameFromRef(refVal),
          drive_reference: refVal,
          source_submission_id: sourceSubmissionId,
          upload_metadata: { source_column: keyToHeader[fieldKey] ?? fieldKey },
        });
      }
    }
    if (documents.length === 0) {
      reviewWarnings.push("No document URLs/references attached");
    }

    const isDuplicate = seenInCsv.has(sourceSubmissionId) || existingSubmissionIds.has(sourceSubmissionId);
    seenInCsv.add(sourceSubmissionId);

    let classification: RecordClassification = "Valid";
    const reasons: string[] = [];
    if (isDuplicate) {
      classification = "Duplicate";
      reasons.push(
        existingSubmissionIds.has(sourceSubmissionId)
          ? "Already imported previously (matching source submission ID)"
          : "Duplicate row within the same CSV file"
      );
      duplicateCount++;
    } else if (hardErrors.length > 0) {
      classification = "Invalid";
      reasons.push(...hardErrors, ...reviewWarnings);
      invalidCount++;
    } else if (reviewWarnings.length > 0) {
      classification = "Needs Review";
      reasons.push(...reviewWarnings);
      needsReviewCount++;
    } else {
      validCount++;
    }

    const incomeRes = parseOptionalNumber(getVal(rawRow, "annual_family_income"));
    const siblingsRes = parseOptionalInt(getVal(rawRow, "num_siblings"));

    const mapped: MappedApplicant = {
      source_submission_id: sourceSubmissionId,
      source_timestamp: normalizeTimestamp(rawTimestamp),
      raw_row: rawRow,
      personal: {
        full_name: fullName,
        dob: dobRes.isoDate,
        gender: getVal(rawRow, "gender") || null,
        blood_group: getVal(rawRow, "blood_group") || null,
        aadhaar_masked: aadhaar.masked,
        aadhaar_hash: aadhaar.hash,
        mobile,
        email,
        nationality: getVal(rawRow, "nationality") || null,
        community: getVal(rawRow, "community") || null,
      },
      parents: {
        father_name: getVal(rawRow, "father_name") || null,
        father_occupation: getVal(rawRow, "father_occupation") || null,
        father_mobile: getVal(rawRow, "father_mobile") || null,
        mother_name: getVal(rawRow, "mother_name") || null,
        mother_occupation: getVal(rawRow, "mother_occupation") || null,
        mother_mobile: getVal(rawRow, "mother_mobile") || null,
        guardian_details: getVal(rawRow, "guardian_details") || null,
        annual_family_income: incomeRes.value,
        sibling_info: getVal(rawRow, "sibling_info") || null,
        num_siblings: siblingsRes.value,
      },
      address: {
        door_street: getVal(rawRow, "door_street") || null,
        village_town: getVal(rawRow, "village_town") || null,
        district: getVal(rawRow, "district") || null,
        state: getVal(rawRow, "state") || null,
        pincode: pincode || null,
        communication_address: getVal(rawRow, "communication_address") || null,
        permanent_address: getVal(rawRow, "permanent_address") || null,
      },
      academic_10th: {
        school_name: getVal(rawRow, "10th_school") || null,
        board: getVal(rawRow, "10th_board") || null,
        year_of_passing: t10Year.value,
        register_number: getVal(rawRow, "10th_reg_no") || null,
        subjects: subjects10,
        total_marks: t10Total.value,
        max_marks: t10Max.value,
        percentage: t10Pct.value,
      },
      academic_12th: {
        school_name: getVal(rawRow, "12th_school") || null,
        board: getVal(rawRow, "12th_board") || null,
        year_of_passing: t12Year.value,
        register_number: getVal(rawRow, "12th_reg_no") || null,
        group_combination: getVal(rawRow, "12th_group") || null,
        subjects: subjects12,
        total_marks: t12Total.value,
        max_marks: t12Max.value,
        percentage: t12Pct.value,
      },
      interested_stream: stream,
      documents,
    };

    validatedRecords.push({ row_number: rowNumber, classification, reasons, mapped });
  });

  return {
    filename,
    file_size_bytes: fileSizeBytes,
    headers_detected: headers,
    mapped_fields: keyToHeader,
    unmapped_headers: unmappedHeaders,
    missing_expected_fields: missingRequiredKeys,
    total_records: rows.length,
    valid_count: validCount,
    invalid_count: invalidCount,
    duplicate_count: duplicateCount,
    needs_review_count: needsReviewCount,
    records: validatedRecords,
  };
}

export interface ApplicantSectionSummary {
  section: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  shortLabel: string;
  title: string;
  status: "complete" | "partial" | "missing";
  filledCount: number;
  totalCount: number;
}

function countFilled(values: Array<unknown>): number {
  return values.filter((v) => v !== null && v !== undefined && String(v).trim() !== "").length;
}

function toSectionStatus(filled: number, total: number): "complete" | "partial" | "missing" {
  if (filled === 0) return "missing";
  if (filled >= total) return "complete";
  return "partial";
}

/**
 * Evaluates completeness across all 7 Google Form sections for an applicant record.
 */
export function getApplicantSectionStatus(mapped: MappedApplicant): ApplicantSectionSummary[] {
  const s1Vals = [
    mapped.personal.full_name,
    mapped.personal.dob,
    mapped.personal.gender,
    mapped.personal.mobile,
    mapped.personal.email,
    mapped.personal.aadhaar_masked,
  ];
  const s2Vals = [
    mapped.parents.father_name,
    mapped.parents.mother_name,
    mapped.parents.annual_family_income,
  ];
  const s3Vals = [
    mapped.address.district,
    mapped.address.pincode,
    mapped.address.permanent_address || mapped.address.communication_address || mapped.address.door_street,
  ];
  const s4Vals = [
    mapped.academic_10th.board,
    mapped.academic_10th.register_number,
    mapped.academic_10th.total_marks,
    mapped.academic_10th.percentage,
  ];
  const s5Vals = [
    mapped.academic_12th.board,
    mapped.academic_12th.register_number,
    mapped.academic_12th.total_marks,
    mapped.academic_12th.percentage,
    mapped.academic_12th.subjects.length > 0 ? "yes" : null,
  ];
  const s6Filled = mapped.interested_stream ? 1 : 0;
  const s7Filled = mapped.documents.length;

  const defs: Array<{ section: 1 | 2 | 3 | 4 | 5 | 6 | 7; title: string; filled: number; total: number }> = [
    { section: 1, title: "Personal Information", filled: countFilled(s1Vals), total: s1Vals.length },
    { section: 2, title: "Parent & Family Income", filled: countFilled(s2Vals), total: s2Vals.length },
    { section: 3, title: "Address Information", filled: countFilled(s3Vals), total: s3Vals.length },
    { section: 4, title: "10th Academic Details", filled: countFilled(s4Vals), total: s4Vals.length },
    { section: 5, title: "12th Academic Details", filled: countFilled(s5Vals), total: s5Vals.length },
    { section: 6, title: "Interested Stream", filled: s6Filled, total: 1 },
    { section: 7, title: "Document Uploads", filled: Math.min(s7Filled, 5), total: 5 },
  ];

  return defs.map((d) => ({
    section: d.section,
    shortLabel: `S${d.section}`,
    title: d.title,
    status: toSectionStatus(d.filled, d.total),
    filledCount: d.filled,
    totalCount: d.total,
  }));
}
