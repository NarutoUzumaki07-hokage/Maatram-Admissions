import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { extractDriveFileId } from "./driveUrlParser.ts";
import {
  buildInitialTrackingItems,
  computeCheckpoint,
  inspectLocalDocumentFile,
  processTrackingItems,
  scanRootDocumentSource,
} from "./documentTracker.ts";
import {
  DriveFetchError,
  fetchSingleDocument,
  type DocumentRepoAdapter,
  type DriveClientAdapter,
  type StorageAdapter,
} from "./driveFetcher.ts";
import type { DocumentRow } from "./types.ts";

function makeDoc(overrides: Partial<DocumentRow> = {}): DocumentRow {
  return {
    id: "doc-1",
    applicant_id: "app-uuid-1",
    category: "10th_marksheet",
    original_filename: "10th.pdf",
    drive_reference: "https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz",
    source_submission_id: "sub-1",
    fetch_status: "pending_fetch",
    storage_bucket: null,
    storage_path: null,
    file_size_bytes: null,
    mime_type: null,
    sha256_hash: null,
    fetch_attempts: 0,
    last_error: null,
    fetched_at: null,
    ...overrides,
  };
}

function makeFakeRepo() {
  const updates: Array<Partial<DocumentRow>> = [];
  const logs: Array<Record<string, unknown>> = [];
  const repo: DocumentRepoAdapter = {
    async updateDocument(_id, patch) {
      updates.push(patch);
    },
    async logAttempt(entry) {
      logs.push(entry);
    },
  };
  return { repo, updates, logs };
}

test("extractDriveFileId parses Drive link formats and rejects invalid references", () => {
  assert.equal(
    extractDriveFileId("https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz"),
    "1AbCdEfGhIjKlMnOpQrStUvWxYz"
  );
  assert.equal(
    extractDriveFileId("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing"),
    "1AbCdEfGhIjKlMnOpQrStUvWxYz"
  );
  assert.equal(extractDriveFileId("not-a-drive-url"), null);
  assert.equal(extractDriveFileId("https://example.com/file.pdf"), null);
});

test("fetchSingleDocument downloads valid PDF, computes sha256, and skips duplicates", async () => {
  const { repo, updates, logs } = makeFakeRepo();
  const uploaded: string[] = [];
  const drive: DriveClientAdapter = {
    async getMetadata() {
      return { name: "marksheet.pdf", mimeType: "application/pdf", sizeBytes: 12 };
    },
    async downloadBytes() {
      return Buffer.from("%PDF-1.4test");
    },
  };
  const storage: StorageAdapter = {
    async exists() {
      return false;
    },
    async upload(_b, path) {
      uploaded.push(path);
    },
  };

  const res = await fetchSingleDocument({
    doc: makeDoc(),
    bucket: "applicant-documents",
    drive,
    storage,
    repo,
    retryDelayMs: 0,
  });

  assert.equal(res.status, "downloaded");
  assert.equal(uploaded.length, 1);
  assert.equal(updates[0].fetch_status, "downloaded");
  assert.equal(logs.length, 1);

  // Duplicate request should skip without calling Drive or Storage
  const dupRes = await fetchSingleDocument({
    doc: makeDoc({ fetch_status: "downloaded", storage_path: uploaded[0] }),
    bucket: "applicant-documents",
    drive,
    storage,
    repo,
    retryDelayMs: 0,
  });
  assert.equal(dupRes.skipped_duplicate, true);
  assert.equal(uploaded.length, 1);
});

test("fetchSingleDocument handles missing (404), permission error (403), and invalid reference", async () => {
  const storage: StorageAdapter = { async exists() { return false; }, async upload() {} };

  // Invalid reference
  const r1 = makeFakeRepo();
  const invalidRes = await fetchSingleDocument({
    doc: makeDoc({ drive_reference: "https://evil.example/bad" }),
    bucket: "applicant-documents",
    drive: { async getMetadata() { throw new Error("should not call"); }, async downloadBytes() { return Buffer.alloc(0); } },
    storage,
    repo: r1.repo,
    retryDelayMs: 0,
  });
  assert.equal(invalidRes.status, "invalid_reference");

  // Missing file (404)
  const r2 = makeFakeRepo();
  const missingRes = await fetchSingleDocument({
    doc: makeDoc(),
    bucket: "applicant-documents",
    drive: { async getMetadata() { throw new DriveFetchError("Not Found", 404); }, async downloadBytes() { return Buffer.alloc(0); } },
    storage,
    repo: r2.repo,
    retryDelayMs: 0,
  });
  assert.equal(missingRes.status, "missing");
  assert.equal(r2.logs.length, 1);

  // Permission denied (403)
  const r3 = makeFakeRepo();
  const permRes = await fetchSingleDocument({
    doc: makeDoc(),
    bucket: "applicant-documents",
    drive: { async getMetadata() { throw new DriveFetchError("Forbidden", 403); }, async downloadBytes() { return Buffer.alloc(0); } },
    storage,
    repo: r3.repo,
    retryDelayMs: 0,
  });
  assert.equal(permRes.status, "permission_denied");
  assert.equal(r3.logs.length, 1);
});

test("fetchSingleDocument retries transient 503 failure and succeeds on retry", async () => {
  const { repo, logs } = makeFakeRepo();
  let calls = 0;
  const drive: DriveClientAdapter = {
    async getMetadata() {
      calls++;
      if (calls === 1) throw new DriveFetchError("Service Unavailable", 503);
      return { name: "income.jpg", mimeType: "image/jpeg", sizeBytes: 4 };
    },
    async downloadBytes() {
      return Buffer.from("jpeg");
    },
  };
  const storage: StorageAdapter = { async exists() { return false; }, async upload() {} };

  const res = await fetchSingleDocument({
    doc: makeDoc({ category: "income_certificate" }),
    bucket: "applicant-documents",
    drive,
    storage,
    repo,
    maxRetries: 3,
    retryDelayMs: 0,
  });
  assert.equal(res.status, "downloaded");
  assert.equal(calls, 2);
  assert.equal(logs.length, 2);
});

test("documentTracker inspects root files without filename classification, flags missing/unsupported docs, and supports resume", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "maatram-doc-track-"));
  try {
    const validPdf = path.join(tmpDir, "random_99812.pdf");
    const badTxt = path.join(tmpDir, "notes.txt");
    const corruptPdf = path.join(tmpDir, "broken.pdf");
    fs.writeFileSync(validPdf, "%PDF-1.4 valid");
    fs.writeFileSync(badTxt, "plain text");
    fs.writeFileSync(corruptPdf, "not a pdf");

    const scanned = scanRootDocumentSource(tmpDir);
    assert.equal(scanned.length, 3);

    const items = buildInitialTrackingItems({
      rootFilePaths: scanned,
      applicants: [
        {
          id: "app-1",
          full_name: "Balaji S",
          applicant_documents: [
            { id: "d1", category: "10th_marksheet", original_filename: null, drive_reference: null },
          ],
        },
      ],
      expectedDocsPerApplicant: 2,
    });

    // Simulate interruption: 1 item already Completed, rest Pending
    items[0].processing_status = "Completed";
    items[0].attempts = 1;
    const preResumeCp = computeCheckpoint(items, null);
    assert.equal(preResumeCp.complete, false);

    const processed = processTrackingItems(items);
    const cp = computeCheckpoint(processed, new Date().toISOString());

    // Checkpoint is complete (no Pending/In Progress), but missing/unsupported items remain flagged
    assert.equal(cp.complete, true);
    assert.equal(cp.needs_manual_review, true);
    assert.ok(cp.missing_flagged_count >= 3); // badTxt, corruptPdf, missing-ref, missing-slot
    assert.equal(processed[0].attempts, 1); // Completed item was not re-run on resume

    // Missing file on disk is flagged as Missing PDF / Missing Image
    const missingPdf = inspectLocalDocumentFile(path.join(tmpDir, "absent.pdf"));
    assert.equal(missingPdf.availability_status, "Missing PDF");
    const missingImg = inspectLocalDocumentFile(path.join(tmpDir, "absent.png"));
    assert.equal(missingImg.availability_status, "Missing Image");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
