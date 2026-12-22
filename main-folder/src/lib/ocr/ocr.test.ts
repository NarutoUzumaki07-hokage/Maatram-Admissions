import test from "node:test";
import assert from "node:assert/strict";
import path from "path";
import { applyOcrResults, computeOcrCheckpoint, syncOcrItems } from "./ocrService.ts";
import { classifyDocumentLayout, evaluateOcrConditions } from "./conditionEngine.ts";
import type { PreprocessorItem } from "../preprocessor/preprocessorService.ts";

function makePrep(docId: string, verdict: "READABLE" | "UNREADABLE"): PreprocessorItem {
  return {
    doc_id: docId,
    applicant_id: "app-uuid-1",
    applicant_name: "Balaji S",
    original_filename: `${docId}.pdf`,
    source_path: `/tmp/${docId}.pdf`,
    processing_status: verdict === "READABLE" ? "Completed" : "Needs Review",
    readability_verdict: verdict,
    page_count: 1,
    attempts: 1,
    last_updated_at: "2026-11-26T00:00:00Z",
    duration_ms: 100,
    errors: [],
    pages: [
      {
        page_number: 1,
        relative_image_path: `app-uuid-1/${docId}_p1.png`,
        original_width: 1200,
        original_height: 1600,
        output_width: 1600,
        output_height: 2133,
        blur_variance: verdict === "READABLE" ? 200 : 12,
        readability_status: verdict,
        readability_reasons: verdict === "READABLE" ? [] : ["Too blurry"],
      },
    ],
  };
}

test("ocrService queues only READABLE pages and flags low-confidence detections as Needs Review", () => {
  const prepItems: PreprocessorItem[] = [
    makePrep("doc-ok", "READABLE"),
    makePrep("doc-low", "READABLE"),
    makePrep("doc-unreadable", "UNREADABLE"),
  ];

  const synced = syncOcrItems(prepItems, []);
  assert.equal(synced.length, 2); // UNREADABLE page excluded

  const outDir = path.resolve("/tmp/ocr_results");
  const updated = applyOcrResults(
    synced,
    {
      "doc-ok::p1": {
        ok: true,
        raw_json_path: path.join(outDir, "app-uuid-1", "doc-ok_p1.json"),
        average_confidence: 95.4,
        detection_count: 42,
        low_confidence_count: 0,
        duration_ms: 850,
      },
      "doc-low::p1": {
        ok: true,
        raw_json_path: path.join(outDir, "app-uuid-1", "doc-low_p1.json"),
        average_confidence: 76.2,
        detection_count: 30,
        low_confidence_count: 5,
        duration_ms: 910,
      },
    },
    outDir,
    "2026-11-26T02:00:00Z"
  );

  const cp = computeOcrCheckpoint(updated, "2026-11-26T02:00:00Z");
  assert.equal(cp.complete, true);
  assert.equal(cp.needs_manual_review, true);
  assert.equal(cp.completed_count, 1);
  assert.equal(cp.needs_review_count, 1);
  assert.equal(cp.low_confidence_pages, 1);
});

test("conditionEngine classifies document layout without filename, highlights key fields, and tags problem boxes", () => {
  const layout = classifyDocumentLayout(
    "DEPARTMENT OF GOVERNMENT EXAMINATIONS SECONDARY SCHOOL LEAVING CERTIFICATE X STANDARD",
    { aspect_ratio: 0.72, table_line_density: 0.015, qr_detected: true, layout_hint: "tabular_marksheet" }
  );
  assert.equal(layout.type, "10th_marksheet");
  assert.equal(layout.confidence, "High");

  const evalRes = evaluateOcrConditions({
    fullText: "SECONDARY SCHOOL LEAVING CERTIFICATE 22148201 445",
    averageConfidence: 88,
    layoutFeatures: { aspect_ratio: 0.72, table_line_density: 0.015, qr_detected: true, layout_hint: "tabular_marksheet" },
    detections: [
      { text: "SECONDARY SCHOOL LEAVING CERTIFICATE", confidence: 95, bbox: [10, 10, 400, 40], low_confidence: false },
      { text: "22148201", confidence: 99, bbox: [10, 50, 150, 80], low_confidence: false },
      { text: "445", confidence: 92, bbox: [10, 90, 80, 120], low_confidence: false },
      { text: "தமிழ்", confidence: 55, bbox: [10, 130, 90, 160], low_confidence: true },
      { text: "Q", confidence: 62, bbox: [10, 170, 30, 190], low_confidence: true },
    ],
  });

  assert.equal(evalRes.layout_type, "10th_marksheet");
  assert.equal(evalRes.key_fields.length, 2); // 22148201 (Serial/Reg) and 445 (Total)
  assert.ok(evalRes.breakdown.some((b) => b.tag === "Regional Script (Tamil)" && b.count === 1));
  assert.ok(evalRes.breakdown.some((b) => b.tag === "Stamp / Border Noise" && b.count === 1));
});
