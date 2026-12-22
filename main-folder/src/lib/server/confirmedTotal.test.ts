import assert from "node:assert/strict";
import test from "node:test";
import { handleConfirmedTotal, type DbPool } from "../../app/api/v1/applications/[id]/confirmed-total/route.ts";
import { handleDecision } from "../../app/api/v1/applications/[id]/decisions/route.ts";
import { handlePatchApplication } from "../../app/api/v1/applications/[id]/route.ts";
import { handleReopen } from "../../app/api/v1/applications/[id]/reopen/route.ts";
import { handleOperations } from "../../app/api/v1/operations/route.ts";
import { handleCheckResolution } from "../../app/api/v1/applications/[id]/checks/[checkId]/resolution/route.ts";
import { handleDocumentRetry } from "../../app/api/v1/applications/[id]/documents/[docId]/retries/route.ts";
import { probeVisionWorker } from "./adminDb.ts";

function makePool(responder: (sql: string, params?: unknown[]) => { rows: Record<string, unknown>[] }): DbPool {
  return {
    async connect() {
      return {
        async query(sql: string, params?: unknown[]) {
          if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [] };
          return responder(sql, params);
        },
        release() {},
      };
    },
  };
}

test("PUT confirmed-total enforces auth, version header, evidence, conflict, and 489/490 boundary", async () => {
  process.env.DASHBOARD_ACCESS_CODE = "secret-code";
  const headers = {
    authorization: "Bearer secret-code",
    "content-type": "application/json",
    "x-application-version": "7",
  };

  const unauth = await handleConfirmedTotal(
    new Request("https://app.test/api/v1/applications/42/confirmed-total", { method: "PUT" }),
    "42",
    makePool(() => ({ rows: [] }))
  );
  assert.equal(unauth.status, 401);

  const missingVer = await handleConfirmedTotal(
    new Request("https://app.test/api/v1/applications/42/confirmed-total", {
      method: "PUT",
      headers: { authorization: "Bearer secret-code", "content-type": "application/json" },
      body: JSON.stringify({ confirmed_total: 489, reason: "Verified marksheet" }),
    }),
    "42",
    makePool(() => ({ rows: [] }))
  );
  assert.equal(missingVer.status, 428);

  const noDoc = await handleConfirmedTotal(
    new Request("https://app.test/api/v1/applications/42/confirmed-total", {
      method: "PUT",
      headers,
      body: JSON.stringify({ confirmed_total: 489, reason: "Verified marksheet" }),
    }),
    "42",
    makePool(() => ({ rows: [] }))
  );
  assert.equal(noDoc.status, 422);

  const conflict = await handleConfirmedTotal(
    new Request("https://app.test/api/v1/applications/42/confirmed-total", {
      method: "PUT",
      headers,
      body: JSON.stringify({ confirmed_total: 489, reason: "Verified marksheet" }),
    }),
    "42",
    makePool((sql) => {
      if (sql.includes("FROM documents")) return { rows: [{ "?column?": 1 }] };
      if (sql.includes("UPDATE applications")) return { rows: [] };
      if (sql.includes("FROM applications")) return { rows: [{ "?column?": 1 }] };
      return { rows: [] };
    })
  );
  assert.equal(conflict.status, 409);

  const rejected = await handleConfirmedTotal(
    new Request("https://app.test/api/v1/applications/42/confirmed-total", {
      method: "PUT",
      headers,
      body: JSON.stringify({ confirmed_total: 489, reason: "Verified marksheet" }),
    }),
    "42",
    makePool((sql) => {
      if (sql.includes("FROM documents")) return { rows: [{ "?column?": 1 }] };
      if (sql.includes("UPDATE applications")) {
        return {
          rows: [
            {
              id: "42",
              confirmed_total: 489,
              total_source: "admin_marksheet",
              eligibility: "globally_rejected",
              stage: "verification",
              version: "8",
            },
          ],
        };
      }
      if (sql.includes("FROM verification_queue")) return { rows: [{ queue: "globally_rejected" }] };
      return { rows: [] };
    })
  );
  assert.equal(rejected.status, 200);
  const rejectedBody = (await rejected.json()) as Record<string, unknown>;
  assert.equal(rejectedBody.eligibility, "globally_rejected");
  assert.equal(rejectedBody.queue, "globally_rejected");
  assert.equal(rejectedBody.version, "8");

  const cutoffOk = await handleConfirmedTotal(
    new Request("https://app.test/api/v1/applications/43/confirmed-total", {
      method: "PUT",
      headers,
      body: JSON.stringify({ confirmed_total: 490, reason: "Exact 490 cutoff" }),
    }),
    "43",
    makePool((sql) => {
      if (sql.includes("FROM documents")) return { rows: [{ "?column?": 1 }] };
      if (sql.includes("UPDATE applications")) {
        return {
          rows: [
            {
              id: "43",
              confirmed_total: 490,
              total_source: "admin_marksheet",
              eligibility: "meets_cutoff",
              stage: "verification",
              version: "8",
            },
          ],
        };
      }
      if (sql.includes("FROM verification_queue")) return { rows: [{ queue: "manual_verification" }] };
      return { rows: [] };
    })
  );
  assert.equal(cutoffOk.status, 200);
  const cutoffBody = (await cutoffOk.json()) as Record<string, unknown>;
  assert.equal(cutoffBody.eligibility, "meets_cutoff");
});

test("POST decisions, PATCH application, and POST reopen enforce blockers, versioning, and audit", async () => {
  process.env.DASHBOARD_ACCESS_CODE = "secret-code";
  const headers = {
    authorization: "Bearer secret-code",
    "content-type": "application/json",
    "x-application-version": "9",
  };

  const blocked = await handleDecision(
    new Request("https://app.test/api/v1/applications/42/decisions", {
      method: "POST",
      headers,
      body: JSON.stringify({ decision: "approve" }),
    }),
    "42",
    makePool((sql) => {
      if (sql.includes("FOR UPDATE")) {
        return { rows: [{ id: "42", version: "9", review_state: "pending", on_hold: false, ocr_state: "flagged", confirmed_total: 485, eligibility: "globally_rejected" }] };
      }
      if (sql.includes("active_jobs")) return { rows: [{ active_jobs: false, open_checks: false, missing_docs: false }] };
      return { rows: [] };
    })
  );
  assert.equal(blocked.status, 409);

  const approved = await handleDecision(
    new Request("https://app.test/api/v1/applications/43/decisions", {
      method: "POST",
      headers,
      body: JSON.stringify({ decision: "approve" }),
    }),
    "43",
    makePool((sql) => {
      if (sql.includes("FOR UPDATE")) {
        return { rows: [{ id: "43", version: "9", review_state: "pending", on_hold: false, ocr_state: "successful", confirmed_total: 520, eligibility: "meets_cutoff" }] };
      }
      if (sql.includes("active_jobs")) return { rows: [{ active_jobs: false, open_checks: false, missing_docs: false }] };
      if (sql.includes("UPDATE applications")) {
        return { rows: [{ id: "43", review_state: "cleared", on_hold: false, stage: "tele_verification_ready", approved_by: "super_admin", approved_at: "2026-12-18T00:00:00Z", version: "10" }] };
      }
      if (sql.includes("FROM verification_queue")) return { rows: [{ queue: "all_clear" }] };
      return { rows: [] };
    })
  );
  assert.equal(approved.status, 200);
  assert.equal(((await approved.json()) as Record<string, unknown>).queue, "all_clear");

  const patched = await handlePatchApplication(
    new Request("https://app.test/api/v1/applications/43", {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        fields: { full_name: "BALAJI S", district: "Salem" },
        reason: "Fixed spelling",
        resolve_field_path: "aadhaar.name",
      }),
    }),
    "43",
    makePool((sql) =>
      sql.includes("UPDATE applications")
        ? { rows: [{ id: "43", full_name: "BALAJI S", district: "Salem", version: "10" }] }
        : { rows: [] }
    )
  );
  assert.equal(patched.status, 200);
  assert.equal(((await patched.json()) as Record<string, unknown>).full_name, "BALAJI S");

  const reopened = await handleReopen(
    new Request("https://app.test/api/v1/applications/43/reopen", {
      method: "POST",
      headers,
      body: JSON.stringify({ reason: "Re-verify marksheet" }),
    }),
    "43",
    makePool((sql) => {
      if (sql.includes("UPDATE applications")) {
        return { rows: [{ id: "43", review_state: "pending", confirmed_total: 520, eligibility: "meets_cutoff", stage: "verification", version: "10" }] };
      }
      if (sql.includes("FROM verification_queue")) return { rows: [{ queue: "manual_verification" }] };
      return { rows: [] };
    })
  );
  assert.equal(reopened.status, 200);
  assert.equal(((await reopened.json()) as Record<string, unknown>).queue, "manual_verification");
});

test("GET /api/v1/operations probes Cloudflare Vision /health cleanly", async () => {
  process.env.DASHBOARD_ACCESS_CODE = "secret-code";
  const okProbe = await probeVisionWorker("https://ocr.example.workers.dev", async () =>
    Response.json({ status: "ok", model: "@cf/meta/llama-3.2-11b-vision-instruct" })
  );
  assert.deepEqual(okProbe, {
    configured: true,
    status: "ok",
    model: "@cf/meta/llama-3.2-11b-vision-instruct",
  });

  const downProbe = await probeVisionWorker("https://ocr.example.workers.dev", async () => {
    throw new Error("timeout");
  });
  assert.deepEqual(downProbe, { configured: true, status: "unreachable", model: null });

  const res = await handleOperations(
    new Request("https://app.test/api/v1/operations", {
      headers: { authorization: "Bearer secret-code" },
    }),
    makePool(() => ({ rows: [{ workers: 2, healthy: 2, running: 0, queued: 1, failed: 0, pending_exports: 3, overdue_cleanups: 0 }] })),
    async () => okProbe
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as { healthy: number; pending_exports: number; overdue_cleanups: number; vision_worker: { status: string } };
  assert.equal(body.healthy, 2);
  assert.equal(body.pending_exports, 3);
  assert.equal(body.overdue_cleanups, 0);
  assert.equal(body.vision_worker.status, "ok");
});

test("FR-05 check resolution and document retry enforce locking, active jobs, and state updates", async () => {
  process.env.DASHBOARD_ACCESS_CODE = "secret-code";
  const headers = {
    authorization: "Bearer secret-code",
    "content-type": "application/json",
    "x-application-version": "5",
  };

  const resolved = await handleCheckResolution(
    new Request("https://app.test/api/v1/applications/42/checks/81/resolution", {
      method: "PUT",
      headers,
      body: JSON.stringify({ choice: "accept_document", reason: "Matches certificate" }),
    }),
    "42",
    "81",
    makePool((sql) => {
      if (sql.includes("FOR UPDATE")) return { rows: [{ id: "42" }] };
      if (sql.includes("UPDATE checks")) {
        return { rows: [{ check_id: "81", resolved_by: "super_admin", resolved_at: "2026-12-18T12:40:00Z" }] };
      }
      if (sql.includes("UPDATE applications")) return { rows: [{ ocr_state: "flagged", version: "6" }] };
      if (sql.includes("AS remaining")) return { rows: [{ remaining: 1 }] };
      if (sql.includes("FROM verification_queue")) return { rows: [{ queue: "manual_verification" }] };
      return { rows: [] };
    })
  );
  assert.equal(resolved.status, 200);
  const resBody = (await resolved.json()) as { remaining_open_checks: number; ocr_state: string; version: string };
  assert.equal(resBody.remaining_open_checks, 1);
  assert.equal(resBody.ocr_state, "flagged");
  assert.equal(resBody.version, "6");

  const activeConflict = await handleDocumentRetry(
    new Request("https://app.test/api/v1/applications/42/documents/102/retries", {
      method: "POST",
      headers,
    }),
    "42",
    "102",
    makePool((sql) => {
      if (sql.includes("FOR UPDATE")) return { rows: [{ id: "42" }] };
      if (sql.includes("FROM documents")) return { rows: [{ id: "102", availability: "available", drive_file_id: "drv_1" }] };
      if (sql.includes("FROM jobs")) return { rows: [{ "?column?": 1 }] };
      return { rows: [] };
    })
  );
  assert.equal(activeConflict.status, 409);

  const queued = await handleDocumentRetry(
    new Request("https://app.test/api/v1/applications/42/documents/102/retries", {
      method: "POST",
      headers,
    }),
    "42",
    "102",
    makePool((sql) => {
      if (sql.includes("FOR UPDATE")) return { rows: [{ id: "42" }] };
      if (sql.includes("FROM documents")) return { rows: [{ id: "102", availability: "available", drive_file_id: "drv_1" }] };
      if (sql.includes("FROM jobs")) return { rows: [] };
      if (sql.includes("INSERT INTO jobs")) {
        return { rows: [{ job_id: "204", document_id: "102", state: "queued", processing_step: "ocr" }] };
      }
      if (sql.includes("UPDATE applications")) return { rows: [{ version: "6" }] };
      return { rows: [] };
    })
  );
  assert.equal(queued.status, 202);
  const qBody = (await queued.json()) as { job_id: string; processing_step: string; version: string };
  assert.equal(qBody.job_id, "204");
  assert.equal(qBody.processing_step, "ocr");
  assert.equal(qBody.version, "6");
});
