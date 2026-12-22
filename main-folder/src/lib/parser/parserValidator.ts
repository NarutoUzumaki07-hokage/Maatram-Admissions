import type { MappedApplicant } from "../importer/types.ts";
import { classifyDocumentLayout, type DocumentLayoutType, type OcrDetectionInput } from "../ocr/conditionEngine.ts";
import type { LayoutFeatures } from "../preprocessor/preprocessorService.ts";

export type ComparisonVerdict =
  | "match"
  | "mismatch"
  | "ocr_conflict"
  | "missing_in_ocr"
  | "missing_in_form"
  | "out_of_range";

export interface ParsedSubjectRow {
  subject: string;
  ocr_digits: number | null;
  ocr_words_value: number | null;
  ocr_marks: number | null;
  ocr_confidence: number | null;
  form_marks: number | null;
  verdict: ComparisonVerdict;
  note: string | null;
  bbox: [number, number, number, number] | null;
}

export interface ParsedFieldComparison {
  field: string;
  form_value: string | null;
  ocr_value: string | null;
  confidence: number | null;
  verdict: ComparisonVerdict;
  bbox: [number, number, number, number] | null;
}

export interface ParsedDocumentResult {
  doc_id: string;
  source_file_reference: string;
  page_number: number;
  layout_type: DocumentLayoutType;
  subjects: ParsedSubjectRow[];
  fields: ParsedFieldComparison[];
  ocr_printed_total: number | null;
  ocr_printed_total_words: number | null;
  computed_subject_sum: number | null;
  total_matches_sum: boolean | null;
  matched_count: number;
  mismatch_count: number;
  missing_count: number;
  conflict_count: number;
  status: "Completed" | "Needs Review" | "Failed";
}

const WORD_TO_DIGIT: Record<string, number> = {
  ZERO: 0,
  ONE: 1,
  TWO: 2,
  THREE: 3,
  FOUR: 4,
  FIVE: 5,
  SIX: 6,
  SEVEN: 7,
  EIGHT: 8,
  NINE: 9,
};

const SUBJECT_ALIASES: Array<{ canonical: string; patterns: RegExp[] }> = [
  { canonical: "Tamil", patterns: [/\btamil\b/i, /\btam\b/i, /\blanguage\s*i\b/i] },
  { canonical: "English", patterns: [/\benglish\b/i, /\beng\b/i] },
  { canonical: "Mathematics", patterns: [/\bmathematics\b/i, /\bmaths\b/i, /\bmath\b/i] },
  { canonical: "Physics", patterns: [/\bphysics\b/i, /\bphy\b/i] },
  { canonical: "Chemistry", patterns: [/\bchemistry\b/i, /\bchem\b/i] },
  { canonical: "Computer Science", patterns: [/\bcomputer\s*science\b/i, /\bcomputer\b/i, /\bcs\b/i, /\bcomp\b/i] },
  { canonical: "Biology", patterns: [/\bbiology\b/i, /\bbio\b/i] },
  { canonical: "Social Science", patterns: [/\bsocial\b/i] },
  { canonical: "Science", patterns: [/\bscience\b/i] },
];

/**
 * Parses English digit-by-digit mark words (e.g. "ZERO EIGHT NINE" -> 89, "FOUR FOUR ONE" -> 441).
 */
export function parseNumberWords(text: string): number | null {
  const cleaned = text
    .toUpperCase()
    .replace(/NINETWO/g, "NINE TWO")
    .replace(/EIGHTFIVE/g, "EIGHT FIVE")
    .replace(/[^A-Z\s]/g, " ");
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const digits: number[] = [];
  for (const tok of tokens) {
    if (tok in WORD_TO_DIGIT) digits.push(WORD_TO_DIGIT[tok]);
  }
  if (digits.length < 2 || digits.length > 4) return null;
  return Number(digits.join(""));
}

function normalizeSubjectName(raw: string): string | null {
  for (const rule of SUBJECT_ALIASES) {
    if (rule.patterns.some((p) => p.test(raw))) return rule.canonical;
  }
  return null;
}

interface RowCluster {
  yCenter: number;
  items: OcrDetectionInput[];
}

function clusterRowsByY(detections: OcrDetectionInput[], tolerancePx = 22): RowCluster[] {
  const sorted = [...detections].sort((a, b) => (a.bbox[1] + a.bbox[3]) / 2 - (b.bbox[1] + b.bbox[3]) / 2);
  const rows: RowCluster[] = [];

  for (const det of sorted) {
    const yc = (det.bbox[1] + det.bbox[3]) / 2;
    const match = rows.find((r) => Math.abs(r.yCenter - yc) <= tolerancePx);
    if (match) {
      match.items.push(det);
      match.yCenter =
        match.items.reduce((s, d) => s + (d.bbox[1] + d.bbox[3]) / 2, 0) / match.items.length;
    } else {
      rows.push({ yCenter: yc, items: [det] });
    }
  }

  for (const r of rows) {
    r.items.sort((a, b) => a.bbox[0] - b.bbox[0]);
  }
  return rows;
}

function findColumnBounds(rows: RowCluster[]): { marksXMin: number; wordsXMin: number } {
  let marksXMin = 920;
  let wordsXMin = 1070;
  for (const r of rows) {
    for (const d of r.items) {
      const up = d.text.trim().toUpperCase();
      if (up === "MARKS" || (up.includes("MARKS") && up.includes("100"))) {
        marksXMin = Math.max(400, d.bbox[0] - 80);
      }
      if (up.includes("WORDS")) {
        wordsXMin = d.bbox[0] - 40;
      }
    }
  }
  return { marksXMin, wordsXMin };
}

/**
 * Rebuilds subject marks table from raw OCR bounding boxes, verifies sum & range,
 * and compares values against the applicant's typed application form.
 */
export function parseAndValidateDocument(params: {
  docId: string;
  sourceFileReference: string;
  pageNumber: number;
  fullText: string;
  detections: OcrDetectionInput[];
  layoutFeatures?: LayoutFeatures;
  applicant?: MappedApplicant | null;
}): ParsedDocumentResult {
  const { docId, sourceFileReference, pageNumber, fullText, detections, layoutFeatures, applicant } = params;
  const layout = classifyDocumentLayout(fullText, layoutFeatures);
  const rows = clusterRowsByY(detections);
  const { marksXMin, wordsXMin } = findColumnBounds(rows);

  const subjects: ParsedSubjectRow[] = [];
  const fields: ParsedFieldComparison[] = [];
  let ocrPrintedTotal: number | null = null;
  let ocrPrintedTotalWords: number | null = null;
  let totalBbox: [number, number, number, number] | null = null;
  let totalConf: number | null = null;

  const isMarksheet = layout.type === "10th_marksheet" || layout.type === "12th_marksheet";
  const formAcademic =
    layout.type === "10th_marksheet"
      ? applicant?.academic_10th
      : layout.type === "12th_marksheet"
      ? applicant?.academic_12th
      : undefined;

  if (isMarksheet) {
    const isGenericSubject = (name: string) => /^subject\s*\d+$/i.test(name.trim());
    const formSubjectMap = new Map<string, number | null>();
    const positionalGenericMarks: Array<number | null> = [];

    for (const fs of formAcademic?.subjects ?? []) {
      if (isGenericSubject(fs.name)) {
        positionalGenericMarks.push(fs.marks);
      } else {
        const norm = normalizeSubjectName(fs.name) ?? fs.name;
        formSubjectMap.set(norm.toLowerCase(), fs.marks);
      }
    }

    const seenSubjects = new Set<string>();

    for (const row of rows) {
      const rowText = row.items.map((i) => i.text).join(" ");

      if (/total\s*marks/i.test(rowText)) {
        const numDet = row.items.find((d) => d.bbox[0] >= 650 && /^\d{3,4}$/.test(d.text.trim()));
        const wordsDet = row.items.find((d) => parseNumberWords(d.text) !== null);
        ocrPrintedTotal = numDet ? Number(numDet.text.trim()) : null;
        ocrPrintedTotalWords = wordsDet ? parseNumberWords(wordsDet.text) : null;
        totalBbox = numDet?.bbox ?? wordsDet?.bbox ?? null;
        totalConf = numDet?.confidence ?? wordsDet?.confidence ?? null;
        continue;
      }

      const subjectDet = row.items.find((d) => d.bbox[0] < marksXMin && normalizeSubjectName(d.text) !== null);
      if (!subjectDet) continue;

      const canonical = normalizeSubjectName(subjectDet.text)!;
      if (seenSubjects.has(canonical)) continue;
      seenSubjects.add(canonical);

      // Find final marks column (rightmost numeric <= wordsXMin or in marks zone) and words column
      const numericCands = row.items.filter(
        (d) => d.bbox[0] >= marksXMin - 80 && d.bbox[0] < wordsXMin && /^\d{2,3}$/.test(d.text.trim())
      );
      const digitDet = numericCands[numericCands.length - 1] ?? null;
      const wordsDet = row.items.find((d) => d.bbox[0] >= wordsXMin - 40 && parseNumberWords(d.text) !== null) ?? null;

      const ocrDigits = digitDet ? Number(digitDet.text.trim()) : null;
      const ocrWordsVal = wordsDet ? parseNumberWords(wordsDet.text) : null;

      let ocrMarks = ocrDigits;
      let verdict: ComparisonVerdict = "missing_in_form";
      let note: string | null = null;

      if (ocrDigits !== null && ocrWordsVal !== null && ocrDigits !== ocrWordsVal) {
        // Flag digit vs words conflict without hiding it
        ocrMarks = ocrWordsVal <= 100 ? ocrWordsVal : ocrDigits;
        verdict = "ocr_conflict";
        note = `Digits (${ocrDigits}) differ from words (${ocrWordsVal})`;
      } else if (ocrDigits === null && ocrWordsVal !== null) {
        ocrMarks = ocrWordsVal;
      }

      if (ocrMarks !== null && (ocrMarks < 0 || ocrMarks > 100)) {
        verdict = "out_of_range";
        note = `Marks ${ocrMarks} out of valid range (0-100)`;
      }

      const formMarks = formSubjectMap.has(canonical.toLowerCase())
        ? formSubjectMap.get(canonical.toLowerCase()) ?? null
        : null;

      if (verdict !== "ocr_conflict" && verdict !== "out_of_range") {
        if (ocrMarks === null) verdict = "missing_in_ocr";
        else if (formMarks === null) {
          // 10th form only collects Total/Year/RegNo (not subject-level marks)
          verdict = (formAcademic?.subjects.length ?? 0) === 0 ? "match" : "missing_in_form";
        } else {
          verdict = ocrMarks === formMarks ? "match" : "mismatch";
        }
      }

      subjects.push({
        subject: canonical,
        ocr_digits: ocrDigits,
        ocr_words_value: ocrWordsVal,
        ocr_marks: ocrMarks,
        ocr_confidence: digitDet?.confidence ?? wordsDet?.confidence ?? null,
        form_marks: formMarks,
        verdict,
        note,
        bbox: digitDet?.bbox ?? wordsDet?.bbox ?? subjectDet.bbox,
      });
    }

    // Align generic "Subject 1..6" form entries to extracted marksheet subjects in 2 passes:
    // Pass 1: exact numeric matches across all subjects; Pass 2: remaining core subjects (skip Tamil/English when 4 group subjects)
    if (positionalGenericMarks.length > 0) {
      const remainingPool = [...positionalGenericMarks];
      // Pass 1: exact score match
      for (const s of subjects) {
        if (s.form_marks !== null || s.ocr_marks === null) continue;
        const exactIdx = remainingPool.findIndex((m) => m === s.ocr_marks);
        if (exactIdx !== -1) {
          const picked = remainingPool.splice(exactIdx, 1)[0] ?? null;
          s.form_marks = picked;
          if (s.verdict !== "ocr_conflict" && s.verdict !== "out_of_range") {
            s.verdict = "match";
          }
        }
      }
      // Pass 2: remaining mismatches (prefer non-language core subjects if pool <= 4)
      const preferCore = positionalGenericMarks.length <= 4;
      for (const s of subjects) {
        if (remainingPool.length === 0) break;
        if (s.form_marks !== null || s.ocr_marks === null) continue;
        if (preferCore && (s.subject === "Tamil" || s.subject === "English")) continue;
        const picked = remainingPool.shift() ?? null;
        s.form_marks = picked;
        if (s.verdict !== "ocr_conflict" && s.verdict !== "out_of_range" && picked !== null) {
          s.verdict = s.ocr_marks === picked ? "match" : "mismatch";
        }
      }
    }

    // Check only explicitly named form subjects missing from OCR marksheet (hide generic Subject 1..6 placeholders)
    for (const fs of formAcademic?.subjects ?? []) {
      if (isGenericSubject(fs.name)) continue;
      const canonical = normalizeSubjectName(fs.name) ?? fs.name;
      if (!seenSubjects.has(canonical) && fs.marks !== null) {
        subjects.push({
          subject: canonical,
          ocr_digits: null,
          ocr_words_value: null,
          ocr_marks: null,
          ocr_confidence: null,
          form_marks: fs.marks,
          verdict: "missing_in_ocr",
          note: "Entered in application form but not found on marksheet",
          bbox: null,
        });
      }
    }

    // Total Marks, Year & Register Number Comparisons
    const effectiveTotal = ocrPrintedTotal ?? ocrPrintedTotalWords;
    const formTotal = formAcademic?.total_marks ?? null;
    if (effectiveTotal !== null || formTotal !== null) {
      let totalVerdict: ComparisonVerdict = "match";
      if (effectiveTotal === null) totalVerdict = "missing_in_ocr";
      else if (formTotal === null) totalVerdict = "missing_in_form";
      else totalVerdict = effectiveTotal === formTotal ? "match" : "mismatch";

      fields.push({
        field: `${layout.type === "10th_marksheet" ? "10th" : "12th"} Total Marks`,
        form_value: formTotal !== null ? String(formTotal) : null,
        ocr_value: effectiveTotal !== null ? String(effectiveTotal) : null,
        confidence: totalConf,
        verdict: totalVerdict,
        bbox: totalBbox,
      });
    }

    if (formAcademic?.year_of_passing) {
      const yearMatches = Array.from(fullText.matchAll(/(?:^|[^0-9])(20[12]\d)(?:[^0-9]|$)/g), (m) => m[1]);
      const uniqueYears = Array.from(new Set(yearMatches));
      const formYear = String(formAcademic.year_of_passing);
      const ocrYear = uniqueYears.includes(formYear) ? formYear : uniqueYears[0] ?? null;
      if (ocrYear) {
        fields.push({
          field: `${layout.type === "10th_marksheet" ? "10th" : "12th"} Year of Passing`,
          form_value: formYear,
          ocr_value: ocrYear,
          confidence: 95,
          verdict: ocrYear === formYear ? "match" : "mismatch",
          bbox: null,
        });
      }
    }

    if (formAcademic?.register_number) {
      const regDet = detections.find((d) => /\b(?:XM\d+[A-Z]\d+|\d{8,16})\b/i.test(d.text));
      const ocrReg = regDet?.text.match(/\b(?:XM\d+[A-Z]\d+|\d{8,16})\b/i)?.[0] ?? null;
      if (ocrReg) {
        fields.push({
          field: `${layout.type === "10th_marksheet" ? "10th" : "12th"} Register No`,
          form_value: formAcademic.register_number,
          ocr_value: ocrReg,
          confidence: regDet?.confidence ?? null,
          verdict: ocrReg.toUpperCase() === formAcademic.register_number.toUpperCase() ? "match" : "mismatch",
          bbox: regDet?.bbox ?? null,
        });
      }
    }
  } else if (layout.type === "aadhaar_card") {
    const aadhaarDet = detections.find((d) => /\b\d{4}\s*\d{4}\s*\d{4}\b/.test(d.text));
    const formLast4 = applicant?.personal.aadhaar_masked?.slice(-4) ?? null;
    const ocrDigits = aadhaarDet?.text.replace(/\D/g, "") ?? null;
    const ocrLast4 = ocrDigits && ocrDigits.length >= 4 ? ocrDigits.slice(-4) : null;
    fields.push({
      field: "Aadhaar Last 4 Digits",
      form_value: formLast4,
      ocr_value: ocrLast4,
      confidence: aadhaarDet?.confidence ?? null,
      verdict: !ocrLast4 ? "missing_in_ocr" : !formLast4 ? "missing_in_form" : ocrLast4 === formLast4 ? "match" : "mismatch",
      bbox: aadhaarDet?.bbox ?? null,
    });
  } else if (layout.type === "community_certificate") {
    const commDet = detections.find((d) => /\b(?:BC|MBC|SC|ST|OC|DNC)\b/.test(d.text));
    const formComm = applicant?.personal.community ?? null;
    const ocrComm = commDet?.text.match(/\b(?:BC|MBC|SC|ST|OC|DNC)\b/)?.[0] ?? null;
    fields.push({
      field: "Community Category",
      form_value: formComm,
      ocr_value: ocrComm,
      confidence: commDet?.confidence ?? null,
      verdict: !ocrComm ? "missing_in_ocr" : !formComm ? "missing_in_form" : ocrComm.toUpperCase() === formComm.toUpperCase() ? "match" : "mismatch",
      bbox: commDet?.bbox ?? null,
    });
  } else if (layout.type === "income_certificate") {
    const incDet = detections.find((d) => /\b\d{4,7}\b/.test(d.text));
    const formInc = applicant?.parents.annual_family_income ?? null;
    const ocrInc = incDet?.text.match(/\b\d{4,7}\b/)?.[0] ?? null;
    fields.push({
      field: "Annual Family Income",
      form_value: formInc !== null ? String(formInc) : null,
      ocr_value: ocrInc,
      confidence: incDet?.confidence ?? null,
      verdict: !ocrInc ? "missing_in_ocr" : formInc === null ? "missing_in_form" : Number(ocrInc) === formInc ? "match" : "mismatch",
      bbox: incDet?.bbox ?? null,
    });
  }

  const subjectMarksWithValues = subjects.map((s) => s.ocr_marks).filter((m): m is number => m !== null);
  const computedSubjectSum =
    subjectMarksWithValues.length > 0 ? subjectMarksWithValues.reduce((a, b) => a + b, 0) : null;
  const effectiveOcrTotal = ocrPrintedTotal ?? ocrPrintedTotalWords;
  const totalMatchesSum =
    computedSubjectSum !== null && effectiveOcrTotal !== null
      ? computedSubjectSum === effectiveOcrTotal
      : null;

  const allVerdicts = [...subjects.map((s) => s.verdict), ...fields.map((f) => f.verdict)];
  const matchedCount = allVerdicts.filter((v) => v === "match").length;
  const mismatchCount = allVerdicts.filter((v) => v === "mismatch" || v === "out_of_range").length;
  const missingCount = allVerdicts.filter((v) => v === "missing_in_ocr").length;
  const conflictCount = allVerdicts.filter((v) => v === "ocr_conflict").length;

  const needsReview = mismatchCount > 0 || missingCount > 0 || conflictCount > 0 || totalMatchesSum === false;

  return {
    doc_id: docId,
    source_file_reference: sourceFileReference,
    page_number: pageNumber,
    layout_type: layout.type,
    subjects,
    fields,
    ocr_printed_total: ocrPrintedTotal,
    ocr_printed_total_words: ocrPrintedTotalWords,
    computed_subject_sum: computedSubjectSum,
    total_matches_sum: totalMatchesSum,
    matched_count: matchedCount,
    mismatch_count: mismatchCount,
    missing_count: missingCount,
    conflict_count: conflictCount,
    status: needsReview ? "Needs Review" : "Completed",
  };
}
