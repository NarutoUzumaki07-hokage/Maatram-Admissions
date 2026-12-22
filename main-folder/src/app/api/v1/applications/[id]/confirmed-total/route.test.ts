import assert from "node:assert/strict";
import test from "node:test";
import { handleConfirmedTotal, type DbPool } from "./route.ts";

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
    makePool((sql) => (sql.includes("FROM documents") ? { rows: [] } : { rows: [] }))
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
