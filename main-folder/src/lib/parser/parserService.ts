import fs from "fs";
import path from "path";
import type { MappedApplicant } from "../importer/types.ts";
import { getOcrOutputDir, loadOcrCheckpoint, type OcrPageItem } from "../ocr/ocrService.ts";
import { loadPreprocessorCheckpoint } from "../preprocessor/preprocessorService.ts";
import { parseAndValidateDocument, type ParsedDocumentResult } from "./parserValidator.ts";

export interface ParserCheckpoint {
  complete: boolean;
  needs_manual_review: boolean;
  total_documents: number;
  completed_count: number;
  needs_review_count: number;
  total_matches: number;
  total_mismatches: number;
  last_run_at: string | null;
}

export interface ParserState {
  output_dir: string;
  checkpoint: ParserCheckpoint;
  documents: ParsedDocumentResult[];
}

export function getParserOutputDir(): string {
  const configured = process.env.PARSER_OUTPUT_DIR || "parsed_results";
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), configured);
}

export function getParserCheckpointPath(): string {
  return path.join(/*turbopackIgnore: true*/ process.cwd(), ".parser-checkpoint.json");
}

export function loadParserCheckpoint(): ParserState | null {
  const cpPath = getParserCheckpointPath();
  if (!fs.existsSync(cpPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(cpPath, "utf8"));
  } catch {
    return null;
  }
}

export function saveParserCheckpoint(state: ParserState): void {
  fs.writeFileSync(getParserCheckpointPath(), JSON.stringify(state, null, 2), "utf8");
}

export function clearParserCheckpoint(): void {
  const cpPath = getParserCheckpointPath();
  if (fs.existsSync(cpPath)) fs.unlinkSync(cpPath);
}

export function computeParserCheckpoint(
  documents: ParsedDocumentResult[],
  lastRunAt: string | null
): ParserCheckpoint {
  let completed = 0;
  let needsReview = 0;
  let totalMatches = 0;
  let totalMismatches = 0;

  for (const d of documents) {
    if (d.status === "Completed") completed++;
    else needsReview++;
    totalMatches += d.matched_count;
    totalMismatches += d.mismatch_count + d.conflict_count;
  }

  return {
    complete: documents.length > 0,
    needs_manual_review: needsReview > 0 || totalMismatches > 0,
    total_documents: documents.length,
    completed_count: completed,
    needs_review_count: needsReview,
    total_matches: totalMatches,
    total_mismatches: totalMismatches,
    last_run_at: lastRunAt,
  };
}

export function runParserOverOcrOutputs(
  ocrItems: OcrPageItem[],
  applicantById: Map<string, MappedApplicant>
): ParserState {
  const ocrDir = getOcrOutputDir();
  const prepCp = loadPreprocessorCheckpoint();
  const outDir = getParserOutputDir();
  fs.mkdirSync(outDir, { recursive: true });

  const documents: ParsedDocumentResult[] = [];

  for (const item of ocrItems) {
    if (!item.relative_raw_json_path) continue;
    const rawPath = path.join(ocrDir, item.relative_raw_json_path);
    if (!fs.existsSync(rawPath)) continue;

    const raw = JSON.parse(fs.readFileSync(rawPath, "utf8"));
    const prepDoc = prepCp?.items.find((p) => p.doc_id === item.doc_id);
    const prepPage = prepDoc?.pages.find((p) => p.page_number === item.page_number);
    const applicant = item.applicant_id ? applicantById.get(item.applicant_id) ?? null : null;

    const parsed = parseAndValidateDocument({
      docId: item.doc_id,
      sourceFileReference: item.source_file_reference,
      pageNumber: item.page_number,
      fullText: raw.full_text ?? "",
      detections: raw.detections ?? [],
      layoutFeatures: prepPage?.layout_features,
      applicant,
    });

    documents.push(parsed);

    const applicantKey = item.applicant_id || "unassigned";
    const appDir = path.join(/*turbopackIgnore: true*/ outDir, applicantKey);
    fs.mkdirSync(appDir, { recursive: true });
    fs.writeFileSync(
      path.join(/*turbopackIgnore: true*/ appDir, `${item.doc_id.replace(/[^a-zA-Z0-9._-]/g, "_")}_p${item.page_number}.json`),
      JSON.stringify(parsed, null, 2),
      "utf8"
    );
  }

  const now = new Date().toISOString();
  const state: ParserState = {
    output_dir: outDir,
    checkpoint: computeParserCheckpoint(documents, now),
    documents,
  };
  saveParserCheckpoint(state);
  return state;
}
