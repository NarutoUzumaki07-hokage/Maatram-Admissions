import { getSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import type { DocumentCategory, MappedApplicant, SubjectMark } from "@/lib/importer/types";
import { loadCheckpointState } from "@/lib/fetcher/documentTracker";
import { loadPreprocessorCheckpoint } from "@/lib/preprocessor/preprocessorService";
import { loadOcrCheckpoint } from "@/lib/ocr/ocrService";
import { loadParserCheckpoint, runParserOverOcrOutputs } from "@/lib/parser/parserService";
import {
  computeScorerSummary,
  loadScorerCheckpoint,
  saveApplicantReport,
  saveScorerCheckpoint,
  scoreApplicant,
  type ApplicantScoreReport,
  type ScorerState,
} from "@/lib/scorer/scorerService";

export async function loadMappedApplicantsById(): Promise<Map<string, MappedApplicant>> {
  const map = new Map<string, MappedApplicant>();
  if (!isSupabaseConfigured()) return map;
  const supabase = getSupabaseServerClient();
  const { data } = await supabase
    .from("applicants")
    .select("*, applicant_parents(*), applicant_addresses(*), applicant_academics(*), applicant_documents(*)")
    .limit(100);

  for (const a of data ?? []) {
    const ac10 = (a.applicant_academics ?? []).find((x: { level: string }) => x.level === "10th");
    const ac12 = (a.applicant_academics ?? []).find((x: { level: string }) => x.level === "12th");
    map.set(a.id, {
      source_submission_id: a.source_submission_id,
      source_timestamp: a.source_timestamp,
      raw_row: {},
      personal: {
        full_name: a.full_name,
        dob: a.dob,
        gender: a.gender,
        blood_group: a.blood_group,
        aadhaar_masked: a.aadhaar_masked,
        aadhaar_hash: a.aadhaar_hash,
        mobile: a.mobile,
        email: a.email,
        nationality: a.nationality,
        community: a.community,
      },
      parents: {
        father_name: a.applicant_parents?.father_name ?? null,
        father_occupation: a.applicant_parents?.father_occupation ?? null,
        father_mobile: a.applicant_parents?.father_mobile ?? null,
        mother_name: a.applicant_parents?.mother_name ?? null,
        mother_occupation: a.applicant_parents?.mother_occupation ?? null,
        mother_mobile: a.applicant_parents?.mother_mobile ?? null,
        guardian_details: a.applicant_parents?.guardian_details ?? null,
        annual_family_income: a.applicant_parents?.annual_family_income ?? null,
        sibling_info: a.applicant_parents?.sibling_info ?? null,
        num_siblings: a.applicant_parents?.num_siblings ?? null,
      },
      address: {
        door_street: a.applicant_addresses?.door_street ?? null,
        village_town: a.applicant_addresses?.village_town ?? null,
        district: a.applicant_addresses?.district ?? null,
        state: a.applicant_addresses?.state ?? null,
        pincode: a.applicant_addresses?.pincode ?? null,
        communication_address: a.applicant_addresses?.communication_address ?? null,
        permanent_address: a.applicant_addresses?.permanent_address ?? null,
      },
      academic_10th: {
        school_name: ac10?.school_name ?? null,
        board: ac10?.board ?? null,
        year_of_passing: ac10?.year_of_passing ?? null,
        register_number: ac10?.register_number ?? null,
        subjects: (ac10?.subjects ?? []) as SubjectMark[],
        total_marks: ac10?.total_marks ?? null,
        max_marks: ac10?.max_marks ?? null,
        percentage: ac10?.percentage ?? null,
      },
      academic_12th: {
        school_name: ac12?.school_name ?? null,
        board: ac12?.board ?? null,
        year_of_passing: ac12?.year_of_passing ?? null,
        register_number: ac12?.register_number ?? null,
        group_combination: ac12?.group_combination ?? null,
        subjects: (ac12?.subjects ?? []) as SubjectMark[],
        total_marks: ac12?.total_marks ?? null,
        max_marks: ac12?.max_marks ?? null,
        percentage: ac12?.percentage ?? null,
      },
      interested_stream: a.interested_stream,
      documents: (a.applicant_documents ?? []).map((d: { category: DocumentCategory; original_filename: string | null; drive_reference: string | null }) => ({
        category: d.category,
        original_filename: d.original_filename,
        drive_reference: d.drive_reference,
        source_submission_id: a.source_submission_id,
        upload_metadata: {},
      })),
    });
  }
  return map;
}

export async function runPipelineScorer(): Promise<ScorerState> {
  const tracked = loadCheckpointState()?.items ?? [];
  const prep = loadPreprocessorCheckpoint()?.items ?? [];
  const ocr = loadOcrCheckpoint()?.items ?? [];
  const applicantMap = await loadMappedApplicantsById();

  let parserDocs = loadParserCheckpoint()?.documents ?? [];
  if (ocr.length > 0 && parserDocs.length === 0) {
    parserDocs = runParserOverOcrOutputs(ocr, applicantMap).documents;
  }

  const namesById = new Map<string, string>();
  for (const [id, mapped] of applicantMap.entries()) {
    namesById.set(id, mapped.personal.full_name);
  }
  for (const t of tracked) {
    if (t.applicant_id && !namesById.has(t.applicant_id)) {
      namesById.set(t.applicant_id, t.applicant_name);
    }
  }

  const now = new Date().toISOString();
  const reports: ApplicantScoreReport[] = [];

  for (const [applicantId, applicantName] of namesById.entries()) {
    const appTracked = tracked.filter((t) => t.applicant_id === applicantId);
    const appPrep = prep.filter((p) => p.applicant_id === applicantId);
    const appOcr = ocr.filter((o) => o.applicant_id === applicantId);
    const appDocIds = new Set([...appTracked.map((t) => t.id), ...appOcr.map((o) => o.doc_id)]);
    const appParsed = parserDocs.filter((d) => appDocIds.has(d.doc_id));

    const report = scoreApplicant({
      applicantId,
      applicantName,
      trackedItems: appTracked,
      prepItems: appPrep,
      ocrItems: appOcr,
      parsedDocs: appParsed,
      now,
    });
    saveApplicantReport(report);
    reports.push(report);
  }

  const state: ScorerState = {
    summary: computeScorerSummary(reports, now),
    reports,
  };
  saveScorerCheckpoint(state);
  return state;
}

export async function ensureScorerState(): Promise<ScorerState> {
  const saved = loadScorerCheckpoint();
  if (saved && saved.reports.length > 0) return saved;
  const ocr = loadOcrCheckpoint()?.items ?? [];
  if (ocr.length > 0 || isSupabaseConfigured()) {
    return runPipelineScorer();
  }
  return { summary: computeScorerSummary([], null), reports: [] };
}
