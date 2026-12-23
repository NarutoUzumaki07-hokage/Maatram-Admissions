import { verificationVolunteer } from "./volunteerStore";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  CHECKLIST_FIELDS,
  buildFlagBreakdown,
  buildPvHandoffItems,
  countChecklistVerified,
  type ResultRowSummary,
  type TeleVerificationRecord,
  type TvDecision,
} from "../tv/checklist";

interface VerificationAppRecord {
  id: string;
  full_name?: string | null;
  gender?: string | null;
  mobile?: string | null;
  district?: string | null;
  queue?: string;
  stage?: string;
  annual_family_income?: number | null;
  father_mobile?: string | null;
  mother_mobile?: string | null;
  checks?: Array<{ field_path: string; result: string; extracted_value: string | null; form_value: string | null; resolved_at: string | null }>;
  father_name?: string | null;
  father_occupation?: string | null;
  mother_name?: string | null;
  mother_occupation?: string | null;
  sibling_count?: number | null;
  sibling_details?: string | null;
  preferred_stream?: string | null;
  academics?: Array<{
    grade?: number;
    school?: string | null;
    board?: string | null;
    reported_total?: number | null;
    maximum_marks?: number | null;
  }>;
}

interface VerificationDb {
  teleVerifications?: TeleVerificationRecord[];
  applications?: VerificationAppRecord[];
}

const DB_PATH = path.join(process.cwd(), "mock", "db.json");

function mockBaseUrl(): string | null {
  const raw = process.env.MOCK_JSON_SERVER_URL?.trim().replace(/\/+$/, "");
  return raw || null;
}

function readLocalDb(): VerificationDb {
  return JSON.parse(readFileSync(DB_PATH, "utf8")) as VerificationDb;
}

function writeLocalDb(db: VerificationDb): void {
  writeFileSync(DB_PATH, JSON.stringify(db, null, 2), "utf8");
}

async function readRawResults() {
  const base = mockBaseUrl();
  if (base) {
    try {
      const res = await fetch(`${base}/tv-results-raw`, {
        cache: "no-store",
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        return (await res.json()) as {
          verifications: TeleVerificationRecord[];
          applications: VerificationAppRecord[];
        };
      }
    } catch {
      // shortcut: fall back to mock/db.json on disk when the local JSON server isn't running
    }
  }
  const db = readLocalDb();
  return {
    verifications: db.teleVerifications ?? [],
    applications: (db.applications ?? []).filter(
      (a) => a.queue === "all_clear" || a.stage === "tele_verification_ready"
    ),
  };
}

function defaultVerification(app: VerificationAppRecord): TeleVerificationRecord {
  return {
    applicationId: String(app.id),
    volunteerName: "Unassigned",
    decision: "pending",
    schoolingType: "govt_75",
    housingType: "owned",
    hasProperties: false,
    propertyNote: "",
    monthlyRevenueText: "",
    courseChoice: app.preferred_stream ?? "",
    courseReason: "",
    schoolingAnswer: "",
    items: CHECKLIST_FIELDS.map((f) => ({
      key: f.key,
      state: "verified",
      quickReasons: [],
      note: "",
      sendToPv: false,
    })),
    extraPvNote: "",
    decidedBy: "tv_admin",
    updatedAt: new Date().toISOString(),
    version: 0,
  };
}

export async function listTvResults(params: {
  decision?: TvDecision | "all";
  flag?: string;
  query?: string;
}) {
  const raw = await readRawResults();
  const appById = new Map(raw.applications.map((a) => [String(a.id), a]));

  const allRows: ResultRowSummary[] = raw.verifications
    .filter((v) => v.decision === "selected" || v.decision === "rejected" || v.outcome === "flag")
    .map((v) => {
      const app = appById.get(String(v.applicationId));
      const pvFlags = buildPvHandoffItems(v);
      return {
        applicationId: String(v.applicationId),
        fullName: app?.full_name ?? `Applicant #${v.applicationId}`,
        gender: app?.gender ?? null,
        mobile: app?.mobile ?? null,
        district: app?.district ?? "—",
        decision: v.decision,
        volunteerName: v.volunteerName,
        schoolingType: v.schoolingType,
        housingType: v.housingType,
        answeredCount: v.items.length,
        verifiedCount: countChecklistVerified(v.items),
        pvFlags,
        updatedAt: v.updatedAt,
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const selectedRows = allRows.filter((r) => r.decision === "selected");
  const rejectedRows = allRows.filter((r) => r.decision === "rejected");
  const flagBreakdown = buildFlagBreakdown(selectedRows);

  const q = (params.query ?? "").trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  const rows = allRows.filter((r) => {
    if (params.decision && params.decision !== "all" && r.decision !== params.decision) {
      return false;
    }
    if (params.flag && !r.pvFlags.some((f) => f.key === params.flag)) {
      return false;
    }
    if (!q) return true;
    return (
      r.fullName.toLowerCase().includes(q) ||
      r.district.toLowerCase().includes(q) ||
      r.volunteerName.toLowerCase().includes(q) ||
      (qDigits.length > 0 && (r.mobile ?? "").replace(/\D/g, "").includes(qDigits))
    );
  });

  return {
    rows,
    counts: {
      pending: allRows.filter(r => r.decision === "pending").length,
      selected: selectedRows.length,
      rejected: rejectedRows.length,
      pvFlaggedSelected: selectedRows.filter((r) => r.pvFlags.length > 0).length,
      totalPvFlagsSelected: selectedRows.reduce((sum, r) => sum + r.pvFlags.length, 0),
    },
    flagBreakdown,
  };
}

export async function getTvVerificationDetail(applicationId: string) {
  const raw = await readRawResults();
  const app = raw.applications.find((a) => String(a.id) === String(applicationId));
  if (!app) return null;
  const existing = raw.verifications.find((v) => String(v.applicationId) === String(applicationId));
  const verification = existing ?? defaultVerification(app);
  const volunteer = await verificationVolunteer(verification.volunteerName, applicationId);
  const tenth = app.academics?.find((x) => x.grade === 10) ?? null;
  const twelfth = app.academics?.find((x) => x.grade === 12) ?? null;

  return {
    verification,
    volunteerPhone: volunteer.phone,
    volunteerComments: volunteer.comments,
    pvHandoffItems: buildPvHandoffItems(verification),
    applicant: {
      id: String(app.id),
      fullName: app.full_name ?? `Applicant #${app.id}`,
      gender: app.gender ?? null,
      mobile: app.mobile ?? null,
      district: app.district ?? "—",
      annualFamilyIncome: app.annual_family_income ?? null,
      fatherPhone: app.father_mobile ?? null,
      motherPhone: app.mother_mobile ?? null,
      marksChecks: (app.checks ?? []).filter(c => /^marks(10|12)\./.test(c.field_path) && !c.resolved_at && c.result !== "match"),
      fatherName: app.father_name ?? null,
      fatherOccupation: app.father_occupation ?? null,
      motherName: app.mother_name ?? null,
      motherOccupation: app.mother_occupation ?? null,
      siblingCount: app.sibling_count ?? null,
      siblingDetails: app.sibling_details ?? null,
      preferredStream: app.preferred_stream ?? null,
      tenthTotal: tenth ? `${tenth.reported_total ?? "—"}/${tenth.maximum_marks ?? 500}` : "—",
      twelfthTotal: twelfth ? `${twelfth.reported_total ?? "—"}/${twelfth.maximum_marks ?? 600}` : "—",
      schoolName: twelfth?.school ?? null,
      board: twelfth?.board ?? null,
    },
  };
}

export async function saveTvVerification(
  applicationId: string,
  payload: Omit<TeleVerificationRecord, "applicationId" | "updatedAt" | "version">
): Promise<TeleVerificationRecord> {
  const base = mockBaseUrl();
  if (base) {
    try {
      const res = await fetch(`${base}/tv-verifications/${encodeURIComponent(applicationId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        cache: "no-store",
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        const body = (await res.json()) as { verification: TeleVerificationRecord };
        return body.verification;
      }
    } catch {
      // fall through to local file
    }
  }

  const db = readLocalDb();
  db.teleVerifications = db.teleVerifications ?? [];
  const idx = db.teleVerifications.findIndex((v) => String(v.applicationId) === String(applicationId));
  const prevVersion = idx >= 0 ? Number(db.teleVerifications[idx].version || 0) : 0;
  const record: TeleVerificationRecord = {
    ...payload,
    applicationId: String(applicationId),
    updatedAt: new Date().toISOString(),
    version: prevVersion + 1,
  };
  if (idx >= 0) db.teleVerifications[idx] = record;
  else db.teleVerifications.push(record);
  writeLocalDb(db);
  return record;
}

export async function updateVerificationComments(applicationId: string, version: number, comments: string) {
  const base = mockBaseUrl();
  if (base) {
    try {
      const res = await fetch(`${base}/tv-verifications/${encodeURIComponent(applicationId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version, comments }),
        signal: AbortSignal.timeout(3000),
      });
      if (res.status === 409) return null;
      if (!res.ok) throw new Error("Comment update failed");
      return (await res.json()).verification as TeleVerificationRecord;
    } catch (error) {
      if (!(error instanceof TypeError && (error.cause as NodeJS.ErrnoException)?.code === "ECONNREFUSED")) throw error;
    }
  }
  const db = readLocalDb();
  const record = db.teleVerifications?.find(v => String(v.applicationId) === applicationId);
  if (!record || record.version !== version) return null;
  record.comments = comments;
  record.commentsEditedAt = new Date().toISOString();
  record.version++;
  writeLocalDb(db);
  return record;
}
