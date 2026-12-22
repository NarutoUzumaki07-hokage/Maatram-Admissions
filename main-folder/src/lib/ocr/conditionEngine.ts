import type { LayoutFeatures } from "../preprocessor/preprocessorService.ts";

export type DocumentLayoutType =
  | "10th_marksheet"
  | "12th_marksheet"
  | "aadhaar_card"
  | "community_certificate"
  | "income_certificate"
  | "unknown";

export interface OcrDetectionInput {
  text: string;
  confidence: number;
  bbox: [number, number, number, number];
  low_confidence: boolean;
}

export interface KeyFieldHighlight {
  label: string;
  value: string;
  confidence: number;
  bbox: [number, number, number, number];
  ok: boolean;
}

export interface TaggedDetection {
  index: number;
  text: string;
  confidence: number;
  bbox: [number, number, number, number];
  kind: "key" | "problem" | "normal";
  tag: string;
}

export interface ConditionBreakdown {
  tag: string;
  count: number;
  severity: "critical" | "warning" | "info";
}

export interface ConditionEngineResult {
  layout_type: DocumentLayoutType;
  layout_label: string;
  layout_confidence: "High" | "Medium" | "Low";
  verdict: "Auto-Pass" | "Needs Review" | "Critical Issue";
  key_fields: KeyFieldHighlight[];
  tagged_detections: TaggedDetection[];
  breakdown: ConditionBreakdown[];
}

const LAYOUT_LABELS: Record<DocumentLayoutType, string> = {
  "10th_marksheet": "10th Marksheet (SSLC)",
  "12th_marksheet": "12th Marksheet (HSC)",
  aadhaar_card: "Aadhaar Card (UIDAI)",
  community_certificate: "Community Certificate",
  income_certificate: "Income Certificate",
  unknown: "Unclassified Layout",
};

const LAYOUT_ANCHORS: Array<{ type: DocumentLayoutType; patterns: RegExp[]; hint?: LayoutFeatures["layout_hint"] }> = [
  {
    type: "12th_marksheet",
    patterns: [/higher\s*secondary/i, /\bxii\s*standard/i, /\bhsc\b/i, /second\s*year/i],
    hint: "tabular_marksheet",
  },
  {
    type: "10th_marksheet",
    patterns: [/secondary\s*school\s*leaving/i, /\bx\s*standard/i, /\bsslc\b/i],
    hint: "tabular_marksheet",
  },
  {
    type: "aadhaar_card",
    patterns: [/unique\s*identification/i, /\buidai\b/i, /\baadhaar\b/i, /government\s*of\s*india/i, /\b\d{4}\s*\d{4}\s*\d{4}\b/],
    hint: "id_card",
  },
  {
    type: "community_certificate",
    patterns: [/community\s*certificate/i, /\bbackward\s*class/i, /\bmbc\b/i, /\bbc\b/i, /\bsc\b/i, /\bcaste\b/i],
    hint: "certificate_portrait",
  },
  {
    type: "income_certificate",
    patterns: [/income\s*certificate/i, /annual\s*income/i, /family\s*income/i],
    hint: "certificate_portrait",
  },
];

/**
 * Classifies document layout from OpenCV geometry + OCR layout anchors (never by filename).
 */
export function classifyDocumentLayout(
  fullText: string,
  layoutFeatures?: LayoutFeatures
): { type: DocumentLayoutType; label: string; confidence: "High" | "Medium" | "Low" } {
  let bestType: DocumentLayoutType = "unknown";
  let bestScore = 0;

  for (const rule of LAYOUT_ANCHORS) {
    let score = 0;
    for (const pat of rule.patterns) {
      if (pat.test(fullText)) score += 2;
    }
    if (layoutFeatures?.layout_hint && rule.hint === layoutFeatures.layout_hint) {
      score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestType = rule.type;
    }
  }

  const confidence: "High" | "Medium" | "Low" =
    bestScore >= 4 ? "High" : bestScore >= 2 ? "Medium" : "Low";

  return {
    type: bestScore >= 2 ? bestType : "unknown",
    label: LAYOUT_LABELS[bestScore >= 2 ? bestType : "unknown"],
    confidence,
  };
}

function extractKeyFields(
  layout: DocumentLayoutType,
  detections: OcrDetectionInput[]
): Map<number, KeyFieldHighlight> {
  const byIdx = new Map<number, KeyFieldHighlight>();

  const addIfMatch = (idx: number, det: OcrDetectionInput, label: string, pattern: RegExp) => {
    const m = det.text.match(pattern);
    if (m && !byIdx.has(idx)) {
      byIdx.set(idx, {
        label,
        value: m[0].trim(),
        confidence: det.confidence,
        bbox: det.bbox,
        ok: det.confidence >= 80,
      });
    }
  };

  detections.forEach((det, idx) => {
    const t = det.text.trim();
    if (!t) return;

    if (layout === "10th_marksheet" || layout === "12th_marksheet") {
      addIfMatch(idx, det, "Serial / Reg No", /\b\d{7,10}\b/);
      addIfMatch(idx, det, "Total / Marks", /\b(?:[1-5]\d{2}|600)\b/);
      addIfMatch(idx, det, "Year", /\b20[12]\d\b/);
    } else if (layout === "aadhaar_card") {
      addIfMatch(idx, det, "Aadhaar No", /\b\d{4}\s*\d{4}\s*\d{4}\b/);
      addIfMatch(idx, det, "DOB", /\b\d{2}[\/-]\d{2}[\/-]\d{4}\b/);
      addIfMatch(idx, det, "Gender", /\b(?:MALE|FEMALE|TRANSGENDER)\b/i);
    } else if (layout === "community_certificate" || layout === "income_certificate") {
      addIfMatch(idx, det, "Certificate No", /\bTN[-/]?\d{5,}\b|\b\d{8,14}\b/i);
      addIfMatch(idx, det, "Date", /\b\d{2}[\/-]\d{2}[\/-]\d{4}\b/);
      if (layout === "income_certificate") {
        addIfMatch(idx, det, "Income Amount", /\b\d{4,7}\b/);
      } else {
        addIfMatch(idx, det, "Community", /\b(?:BC|MBC|SC|ST|OC|DNC)\b/);
      }
    } else {
      addIfMatch(idx, det, "ID / Number", /\b\d{6,12}\b/);
    }
  });

  return byIdx;
}

/**
 * Deterministic Condition Engine: tags every OCR region with an explicit rule-based reason
 * and summarizes key highlighted fields + problem counts for high-volume admin triage.
 */
export function evaluateOcrConditions(params: {
  fullText: string;
  detections: OcrDetectionInput[];
  averageConfidence: number;
  layoutFeatures?: LayoutFeatures;
}): ConditionEngineResult {
  const { fullText, detections, averageConfidence, layoutFeatures } = params;
  const layout = classifyDocumentLayout(fullText, layoutFeatures);
  const keyMap = extractKeyFields(layout.type, detections);

  const counts = new Map<string, { count: number; severity: ConditionBreakdown["severity"] }>();
  const bump = (tag: string, severity: ConditionBreakdown["severity"]) => {
    const cur = counts.get(tag);
    counts.set(tag, { count: (cur?.count ?? 0) + 1, severity });
  };

  const tagged: TaggedDetection[] = detections.map((det, index) => {
    const keyHit = keyMap.get(index);
    if (keyHit) {
      if (!keyHit.ok) {
        bump("Key Number Unclear", "critical");
        return { index, text: det.text, confidence: det.confidence, bbox: det.bbox, kind: "problem", tag: "Key Number Unclear" };
      }
      return { index, text: det.text, confidence: det.confidence, bbox: det.bbox, kind: "key", tag: keyHit.label };
    }

    if (!det.low_confidence) {
      return { index, text: det.text, confidence: det.confidence, bbox: det.bbox, kind: "normal", tag: "Clear" };
    }

    const trimmed = det.text.trim();
    if (/[^\x20-\x7E]/.test(trimmed)) {
      bump("Regional Script (Tamil)", "info");
      return { index, text: det.text, confidence: det.confidence, bbox: det.bbox, kind: "problem", tag: "Regional Script (Tamil)" };
    }
    if (trimmed.length <= 3) {
      bump("Stamp / Border Noise", "warning");
      return { index, text: det.text, confidence: det.confidence, bbox: det.bbox, kind: "problem", tag: "Stamp / Border Noise" };
    }
    bump("Faint Print / Spacing", "warning");
    return { index, text: det.text, confidence: det.confidence, bbox: det.bbox, kind: "problem", tag: "Faint Print / Spacing" };
  });

  const keyFields = Array.from(keyMap.values()).slice(0, 6);
  const hasCritical = Array.from(counts.values()).some((v) => v.severity === "critical") || averageConfidence < 65;
  const hasWarning = Array.from(counts.values()).some((v) => v.severity === "warning") || keyFields.length === 0;

  const verdict: ConditionEngineResult["verdict"] = hasCritical
    ? "Critical Issue"
    : hasWarning
    ? "Needs Review"
    : "Auto-Pass";

  const breakdown: ConditionBreakdown[] = Array.from(counts.entries()).map(([tag, info]) => ({
    tag,
    count: info.count,
    severity: info.severity,
  }));

  return {
    layout_type: layout.type,
    layout_label: layout.label,
    layout_confidence: layout.confidence,
    verdict,
    key_fields: keyFields,
    tagged_detections: tagged,
    breakdown,
  };
}
