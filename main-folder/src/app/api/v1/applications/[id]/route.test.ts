import assert from "node:assert/strict";
import test from "node:test";
import type { DbPool } from "../../../../../lib/server/adminDb.ts";
import { handleArchiveApplication } from "./route.ts";

function makePool(
  responder: (sql: string, params?: unknown[]) => { rows: Record<string, unknown>[] }
): DbPool {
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

test("DELETE archive enforces auth, version header, reason, conflict, and records actor email", async () => {
  process.env.DASHBOARD_ACCESS_CODE = "secret-code";
  const baseHeaders = {
    authorization: "Bearer secret-code",
    "content-type": "application/json",
    "x-application-version": "3",
    "x-admin-email": "admin@maatram.org",
  };

  const unauth = await handleArchiveApplication(
    new Request("https://app.test/api/v1/applications/10", { method: "DELETE" }),
    "10",
    makePool(() => ({ rows: [] }))
  );
  assert.equal(unauth.status, 401);

  const missingVer = await handleArchiveApplication(
    new Request("https://app.test/api/v1/applications/10", {
      method: "DELETE",
      headers: { authorization: "Bearer secret-code", "content-type": "application/json" },
      body: JSON.stringify({ reason: "Duplicate submission" }),
    }),
    "10",
    makePool(() => ({ rows: [] }))
  );
  assert.equal(missingVer.status, 428);

  const missingReason = await handleArchiveApplication(
    new Request("https://app.test/api/v1/applications/10", {
      method: "DELETE",
      headers: baseHeaders,
      body: JSON.stringify({ reason: "   " }),
    }),
    "10",
    makePool(() => ({ rows: [] }))
  );
  assert.equal(missingReason.status, 400);

  const conflict = await handleArchiveApplication(
    new Request("https://app.test/api/v1/applications/10", {
      method: "DELETE",
      headers: baseHeaders,
      body: JSON.stringify({ reason: "Duplicate submission" }),
    }),
    "10",
    makePool((sql) => {
      if (sql.includes("UPDATE applications")) return { rows: [] };
      if (sql.includes("FROM applications")) return { rows: [{ "?column?": 1 }] };
      return { rows: [] };
    })
  );
  assert.equal(conflict.status, 409);

  let recordedActor: unknown;
  const ok = await handleArchiveApplication(
    new Request("https://app.test/api/v1/applications/10", {
      method: "DELETE",
      headers: baseHeaders,
      body: JSON.stringify({ reason: "Duplicate submission" }),
    }),
    "10",
    makePool((sql, params) => {
      if (sql.includes("UPDATE applications")) {
        return { rows: [{ id: "10", archived_at: "2026-12-23T15:00:00Z", version: "4" }] };
      }
      if (sql.includes("INSERT INTO events")) {
        recordedActor = params?.[1];
      }
      return { rows: [] };
    })
  );
  assert.equal(ok.status, 200);
  const body = (await ok.json()) as Record<string, unknown>;
  assert.equal(body.version, "4");
  assert.equal(recordedActor, "admin@maatram.org");
});
