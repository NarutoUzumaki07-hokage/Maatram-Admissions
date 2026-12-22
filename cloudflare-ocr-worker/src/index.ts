import { DEFAULT_MODEL, QuotaExceededError, extractDocument, isQuotaExceededError } from "./ocr.ts";
import type { DocumentKind, Env, ExtractDocumentInput, ExtractResponse, ExtractResultItem } from "./types.ts";

const DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;
// ~2 MB binary image ≈ 2.67 MB base64 characters
const MAX_DATA_URL_LENGTH = 2_800_000;
const ALLOWED_KINDS = new Set<DocumentKind>([
  "aadhaar",
  "marks10",
  "marks12",
  "community_certificate",
  "income_certificate",
]);

function corsHeaders(env: Env): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-API-Key",
  };
}

function jsonResponse(body: unknown, status: number, env: Env): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...corsHeaders(env),
    },
  });
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const headers = corsHeaders(env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === "/health") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "METHOD_NOT_ALLOWED" }, 405, env);
      }
      return jsonResponse({ status: "ok", model: env.PRIMARY_MODEL || DEFAULT_MODEL }, 200, env);
    }

    if (url.pathname !== "/api/extract") {
      return jsonResponse({ error: "NOT_FOUND" }, 404, env);
    }

    if (request.method !== "POST") {
      return jsonResponse({ error: "METHOD_NOT_ALLOWED" }, 405, env);
    }

    if (env.API_SECRET) {
      const provided = request.headers.get("X-API-Key") ?? "";
      if (!constantTimeEqual(provided, env.API_SECRET)) {
        return jsonResponse({ error: "UNAUTHORIZED" }, 401, env);
      }
    }

    let body: { applicant_id?: unknown; documents?: unknown };
    try {
      body = (await request.json()) as { applicant_id?: unknown; documents?: unknown };
    } catch {
      return jsonResponse({ error: "INVALID_JSON" }, 400, env);
    }

    const applicantId = typeof body.applicant_id === "string" ? body.applicant_id.trim() : "";
    const maxDocs = Math.max(1, Number(env.MAX_IMAGES_PER_REQUEST || "5") || 5);
    if (!applicantId || !Array.isArray(body.documents) || body.documents.length === 0 || body.documents.length > maxDocs) {
      return jsonResponse(
        { error: `applicant_id and 1..${maxDocs} documents are required` },
        400,
        env
      );
    }

    const validated: ExtractDocumentInput[] = [];
    for (const item of body.documents) {
      if (!item || typeof item !== "object") {
        return jsonResponse({ error: "INVALID_DOCUMENT_ENTRY" }, 400, env);
      }
      const raw = item as { doc_id?: unknown; doc_kind?: unknown; image_data_url?: unknown };
      const docId = typeof raw.doc_id === "string" ? raw.doc_id.trim() : "";
      const dataUrl = typeof raw.image_data_url === "string" ? raw.image_data_url.trim() : "";
      const docKind =
        typeof raw.doc_kind === "string" && ALLOWED_KINDS.has(raw.doc_kind as DocumentKind)
          ? (raw.doc_kind as DocumentKind)
          : undefined;

      if (!docId || !DATA_URL_RE.test(dataUrl)) {
        return jsonResponse({ error: `Invalid doc_id or image_data_url for ${docId || "unknown"}` }, 400, env);
      }
      if (dataUrl.length > MAX_DATA_URL_LENGTH) {
        return jsonResponse({ error: `Image payload exceeds ~2 MB limit for ${docId}` }, 400, env);
      }
      validated.push({ doc_id: docId, doc_kind: docKind, image_data_url: dataUrl });
    }

    const started = Date.now();
    const settled = await Promise.allSettled(validated.map((doc) => extractDocument(env, doc)));

    for (const outcome of settled) {
      if (outcome.status === "rejected" && isQuotaExceededError(outcome.reason)) {
        return jsonResponse({ error: "DAILY_FREE_QUOTA_EXCEEDED", reset_utc: "00:00 UTC" }, 429, env);
      }
    }

    const results: ExtractResultItem[] = settled.map((outcome, i) => {
      if (outcome.status === "fulfilled") return outcome.value;
      const reason = outcome.reason;
      const msg = reason instanceof QuotaExceededError ? reason.message : reason instanceof Error ? reason.message : "Failed";
      return { doc_id: validated[i].doc_id, status: "error", error: msg };
    });

    const payload: ExtractResponse = {
      applicant_id: applicantId,
      processed_count: results.length,
      elapsed_ms: Date.now() - started,
      results,
    };

    return jsonResponse(payload, 200, env);
  },
};
