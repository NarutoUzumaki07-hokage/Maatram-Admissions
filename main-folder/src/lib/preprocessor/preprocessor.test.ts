import test from "node:test";
import assert from "node:assert/strict";
import path from "path";
import {
  applyWorkerResults,
  buildOcrQueue,
  computePreprocessorCheckpoint,
  syncPreprocessorItems,
} from "./preprocessorService.ts";
import type { TrackedDocumentItem } from "../fetcher/documentTracker.ts";

function makeTracked(id: string, filename: string): TrackedDocumentItem {
  return {
    id,
    applicant_id: "app-uuid-1",
    applicant_name: "Balaji S",
    original_filename: filename,
    file_format: "PDF",
    file_size_bytes: 1024,
    availability_status: "Available",
    processing_status: "Completed",
    attempts: 1,
    last_updated_at: "2026-11-26T00:00:00Z",
    errors: [],
    failure_reason: null,
    missing_flag: false,
    source_path: `/tmp/${filename}`,
  };
}

test("preprocessorService tracks checkpoints, flags UNREADABLE for manual review, and queues only READABLE pages for OCR", () => {
  const fetched: TrackedDocumentItem[] = [
    makeTracked("doc-1", "scan_a.pdf"),
    makeTracked("doc-2", "blurry_b.jpg"),
    {
      ...makeTracked("doc-3", "missing.pdf"),
      availability_status: "Missing PDF",
      processing_status: "Needs Review",
      missing_flag: true,
      source_path: null,
    },
  ];

  const synced = syncPreprocessorItems(fetched, []);
  assert.equal(synced.length, 2); // Only Completed + Available enter preprocessor

  const outDir = path.resolve("/tmp/preprocessed");
  const updated = applyWorkerResults(
    synced,
    {
      "doc-1": {
        ok: true,
        page_count: 1,
        readability_verdict: "READABLE",
        duration_ms: 120,
        pages: [
          {
            page_number: 1,
            cleaned_image_path: path.join(outDir, "app-uuid-1", "doc-1_p1.png"),
            original_width: 1200,
            original_height: 1600,
            output_width: 1600,
            output_height: 2133,
            blur_variance: 180.5,
            readability_status: "READABLE",
            readability_reasons: [],
          },
        ],
      },
      "doc-2": {
        ok: true,
        page_count: 1,
        readability_verdict: "UNREADABLE",
        duration_ms: 90,
        pages: [
          {
            page_number: 1,
            cleaned_image_path: path.join(outDir, "app-uuid-1", "doc-2_p1.png"),
            original_width: 200,
            original_height: 150,
            output_width: 1600,
            output_height: 1200,
            blur_variance: 12.1,
            readability_status: "UNREADABLE",
            readability_reasons: ["Image resolution too small", "Image too blurry"],
          },
        ],
      },
    },
    outDir,
    "2026-11-26T01:00:00Z"
  );

  const cp = computePreprocessorCheckpoint(updated, "2026-11-26T01:00:00Z");
  assert.equal(cp.complete, true);
  assert.equal(cp.needs_manual_review, true);
  assert.equal(cp.completed_count, 1);
  assert.equal(cp.needs_review_count, 1);
  assert.equal(cp.readable_pages_count, 1);
  assert.equal(cp.unreadable_pages_count, 1);

  const ocrQueue = buildOcrQueue(updated);
  assert.equal(ocrQueue.length, 1);
  assert.equal(ocrQueue[0].applicant_id, "app-uuid-1");
  assert.equal(ocrQueue[0].source_file_reference, "scan_a.pdf");
  assert.equal(ocrQueue[0].page_number, 1);
  assert.equal(ocrQueue[0].readability_status, "READABLE");
});
