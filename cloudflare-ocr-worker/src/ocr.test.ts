import test from "node:test";
import assert from "node:assert/strict";
import worker from "./index.ts";
import { sanitizeAndParseJson } from "./ocr.ts";
import type { Env } from "./types.ts";

const SAMPLE_DATA_URL = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/";

test("sanitizeAndParseJson strips markdown fences and handles malformed output", () => {
  const clean = sanitizeAndParseJson('```json\n{"document_type":"ID Card","full_name":"BALAJI S","confidence":"high"}\n```');
  assert.equal(clean.ok, true);
  if (clean.ok) assert.equal(clean.data.full_name, "BALAJI S");

  const broken = sanitizeAndParseJson("Sorry, I cannot read that image.");
  assert.equal(broken.ok, false);
});

test("GET /health returns 200 ok with configured model", async () => {
  const env = { PRIMARY_MODEL: "@cf/meta/llama-3.2-11b-vision-instruct" } as Env;
  const res = await worker.fetch(new Request("https://worker.test/health"), env);
  assert.equal(res.status, 200);
  const body = (await res.json()) as { status: string; model: string };
  assert.equal(body.status, "ok");
  assert.equal(body.model, "@cf/meta/llama-3.2-11b-vision-instruct");
});

test("POST /api/extract enforces method, X-API-Key, batch size, and data URL rules", async () => {
  const env = { API_SECRET: "secret-123", MAX_IMAGES_PER_REQUEST: "5" } as Env;

  const wrongMethod = await worker.fetch(new Request("https://worker.test/api/extract", { method: "GET" }), env);
  assert.equal(wrongMethod.status, 405);

  const unauth = await worker.fetch(
    new Request("https://worker.test/api/extract", {
      method: "POST",
      body: JSON.stringify({ applicant_id: "1", documents: [{ doc_id: "d1", image_data_url: SAMPLE_DATA_URL }] }),
    }),
    env
  );
  assert.equal(unauth.status, 401);

  const tooMany = await worker.fetch(
    new Request("https://worker.test/api/extract", {
      method: "POST",
      headers: { "X-API-Key": "secret-123" },
      body: JSON.stringify({
        applicant_id: "1",
        documents: Array.from({ length: 6 }, (_, i) => ({ doc_id: `d${i}`, image_data_url: SAMPLE_DATA_URL })),
      }),
    }),
    env
  );
  assert.equal(tooMany.status, 400);
});

test("POST /api/extract isolates parse_error via Promise.allSettled and returns 429 on quota error", async () => {
  let call = 0;
  const env = {
    AI: {
      run: async () => {
        call += 1;
        if (call === 1) {
          return { response: '{"document_type":"ID Card","full_name":"BALAJI S","confidence":"high"}' };
        }
        return { response: "unreadable text" };
      },
    } as unknown as Ai,
  } as Env;

  const res = await worker.fetch(
    new Request("https://worker.test/api/extract", {
      method: "POST",
      body: JSON.stringify({
        applicant_id: "1",
        documents: [
          { doc_id: "d1", image_data_url: SAMPLE_DATA_URL },
          { doc_id: "d2", image_data_url: SAMPLE_DATA_URL },
        ],
      }),
    }),
    env
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as { processed_count: number; results: Array<{ status: string }> };
  assert.equal(body.processed_count, 2);
  assert.equal(body.results[0].status, "success");
  assert.equal(body.results[1].status, "parse_error");

  const quotaEnv = {
    AI: {
      run: async () => {
        throw new Error("InferenceError: 4006 Daily neuron quota reached");
      },
    } as unknown as Ai,
  } as Env;

  const quotaRes = await worker.fetch(
    new Request("https://worker.test/api/extract", {
      method: "POST",
      body: JSON.stringify({
        applicant_id: "1",
        documents: [{ doc_id: "d1", image_data_url: SAMPLE_DATA_URL }],
      }),
    }),
    quotaEnv
  );
  assert.equal(quotaRes.status, 429);
  const quotaBody = (await quotaRes.json()) as { error: string; reset_utc: string };
  assert.equal(quotaBody.error, "DAILY_FREE_QUOTA_EXCEEDED");
  assert.equal(quotaBody.reset_utc, "00:00 UTC");
});

test("POST /api/extract unwraps completion envelope when output.response is an object", async () => {
  const envelopeEnv = {
    AI: {
      run: async () => ({
        id: "chatcmpl-123",
        object: "chat.completion",
        response: { document_type: "marks12", full_name: "BALAJI S", total: 560, confidence: "high" },
      }),
    } as unknown as Ai,
  } as Env;

  const res = await worker.fetch(
    new Request("https://worker.test/api/extract", {
      method: "POST",
      body: JSON.stringify({
        applicant_id: "101",
        documents: [{ doc_id: "p1", doc_kind: "marks12", image_data_url: SAMPLE_DATA_URL }],
      }),
    }),
    envelopeEnv
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as { results: Array<{ status: string; data: Record<string, unknown> }> };
  assert.equal(body.results[0].status, "success");
  assert.equal(body.results[0].data.document_type, "marks12");
  assert.equal(body.results[0].data.full_name, "BALAJI S");
  assert.equal(body.results[0].data.total, 560);
});
