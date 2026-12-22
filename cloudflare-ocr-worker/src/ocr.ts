import type { DocumentKind, Env, ExtractDocumentInput, ExtractResultItem } from "./types.ts";

export const DEFAULT_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";

export const EXTRACTION_PROMPT = `You are a strict document OCR data-extraction engine. Read the attached document image and extract ONLY the requested fields into a valid, minified JSON object.

Rules:
1. Output ONLY raw JSON. Do not include markdown code fences, explanations, or extra text.
2. Copy text, numbers, and dates exactly as printed on the document.
3. Format dates as DD-MM-YYYY if possible; otherwise keep the exact printed string.
4. Set confidence_score (0-100), set per-field confidence (0-100) in field_confidence for every extracted key (including subjects), list uncertain keys in low_conf_fields, and use null if unreadable. Do not guess.

Required JSON schema:
{"document_type":null,"full_name":null,"date_of_birth":null,"id_number":null,"issue_date":null,"confidence":"high|medium|low","confidence_score":0,"field_confidence":{},"low_conf_fields":[]}`;

const KIND_PROMPTS: Record<DocumentKind, string> = {
  aadhaar: EXTRACTION_PROMPT,
  marks10: `You are a strict Tamil Nadu SSLC (10th) marksheet OCR engine. Output ONLY raw minified JSON with no markdown fences. Extract all header fields (full_name, date_of_birth, register_number, passing_year), total marks, and each subject's final mark out of 100 (strip honorifics like Selvan/Selvi/Thiru, never strip Selvam). Set confidence_score (0-100), field_confidence (0-100 per key including each subject), and put uncertain keys in low_conf_fields; use null if unreadable. Format dates DD-MM-YYYY.
Required JSON schema:
{"document_type":"marks10","full_name":null,"date_of_birth":null,"register_number":null,"passing_year":null,"total":null,"subjects":{"Tamil":null,"English":null,"Mathematics":null,"Science":null,"Social_Science":null},"confidence":"high|medium|low","confidence_score":0,"field_confidence":{},"low_conf_fields":[]}`,
  marks12: `You are a strict Tamil Nadu HSC (12th) marksheet OCR engine. Output ONLY raw minified JSON with no markdown fences. Extract full_name (strip honorifics like Selvan/Selvi/Thiru, never strip Selvam), date_of_birth, register_number, passing_year, total, and ONLY the final total mark out of 100 for each subject (ignore theory/practical splits). Set confidence_score (0-100), field_confidence (0-100 per key including each subject), and put uncertain keys in low_conf_fields; use null if unreadable. Format dates DD-MM-YYYY.
Required JSON schema:
{"document_type":"marks12","full_name":null,"date_of_birth":null,"register_number":null,"passing_year":null,"total":null,"subjects":{},"confidence":"high|medium|low","confidence_score":0,"field_confidence":{},"low_conf_fields":[]}`,
  community_certificate: `You are a strict Tamil Nadu Community Certificate OCR engine. Output ONLY raw minified JSON with no markdown fences. Strip minor/adult honorifics (Selvan/Selvi/Thiru/Kumari) from full_name, never strip real names like Selvam. Map category (Backward Class->BC, Most Backward Class->MBC, Scheduled Caste->SC, Scheduled Tribe->ST) into community_category. Set confidence_score (0-100), field_confidence (0-100 per key), and put uncertain keys in low_conf_fields.
Required JSON schema:
{"document_type":"community_certificate","full_name":null,"community_category":null,"caste_name":null,"issue_date":null,"confidence":"high|medium|low","confidence_score":0,"field_confidence":{},"low_conf_fields":[]}`,
  income_certificate: `You are a strict Tamil Nadu Income Certificate OCR engine. Output ONLY raw minified JSON with no markdown fences. Strip honorifics (Selvan/Selvi/Thiru/Kumari) from full_name, never strip Selvam. Extract annual_income as digits only (e.g. 120000). Set confidence_score (0-100), field_confidence (0-100 per key), and put uncertain keys in low_conf_fields.
Required JSON schema:
{"document_type":"income_certificate","full_name":null,"annual_income":null,"issue_date":null,"confidence":"high|medium|low","confidence_score":0,"field_confidence":{},"low_conf_fields":[]}`,
};

export function selectPrompt(docKind?: DocumentKind): string {
  return docKind && docKind in KIND_PROMPTS ? KIND_PROMPTS[docKind] : EXTRACTION_PROMPT;
}

export function sanitizeAndParseJson(
  rawText: string
): { ok: true; data: Record<string, unknown> } | { ok: false; raw_text: string } {
  const trimmed = rawText.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const tryParse = (candidate: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(unfenced);
  if (direct) return { ok: true, data: direct };

  const start = unfenced.indexOf("{");
  const end = unfenced.lastIndexOf("}");
  if (start >= 0 && end > start) {
    const sliced = tryParse(unfenced.slice(start, end + 1));
    if (sliced) return { ok: true, data: sliced };
  }

  return { ok: false, raw_text: rawText };
}

export class QuotaExceededError extends Error {
  constructor(message = "DAILY_FREE_QUOTA_EXCEEDED") {
    super(message);
  }
}

export function isQuotaExceededError(err: unknown): boolean {
  if (err instanceof QuotaExceededError) return true;
  const text = err instanceof Error ? err.message : String(err ?? "");
  return /\b429\b|\b4006\b|quota|neurons|rate limit/i.test(text);
}

export async function extractDocument(
  env: Env,
  doc: ExtractDocumentInput
): Promise<ExtractResultItem> {
  const model = (env.PRIMARY_MODEL || DEFAULT_MODEL) as keyof AiModels;
  const systemPrompt = selectPrompt(doc.doc_kind);
  const userText = doc.doc_kind
    ? `Extract fields for document kind "${doc.doc_kind}" as minified JSON.`
    : "Extract the requested fields as minified JSON.";

  try {
    const output = (await env.AI.run(model, {
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: [
            { type: "text", text: userText },
            { type: "image_url", image_url: { url: doc.image_data_url } },
          ],
        },
      ],
      temperature: 0,
      max_tokens: 320,
    } as Ai_Cf_Meta_Llama_3_2_11B_Vision_Instruct_Input)) as {
      response?: unknown;
      choices?: Array<{ message?: { content?: unknown } }>;
    };

    // Cloudflare Workers AI can return output.response already parsed as an object inside the completion envelope.
    if (output?.response && typeof output.response === "object" && !Array.isArray(output.response)) {
      return { doc_id: doc.doc_id, status: "success", data: output.response as Record<string, unknown> };
    }
    const rawCandidate =
      typeof output?.response === "string"
        ? output.response
        : typeof output?.choices?.[0]?.message?.content === "string"
          ? output.choices[0].message.content
          : JSON.stringify(output ?? "");
    const parsed = sanitizeAndParseJson(rawCandidate);
    if (!parsed.ok) {
      return { doc_id: doc.doc_id, status: "parse_error", raw_text: parsed.raw_text };
    }
    return { doc_id: doc.doc_id, status: "success", data: parsed.data };
  } catch (err) {
    if (isQuotaExceededError(err)) {
      throw new QuotaExceededError();
    }
    const message = err instanceof Error ? err.message : "Vision inference failed";
    return { doc_id: doc.doc_id, status: "error", error: message };
  }
}
