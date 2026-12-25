import { getWritePool } from "./adminDb.ts";
import { saveTvVerificationDb } from "./tvDb.ts";
import {
  CHECKLIST_FIELDS,
  buildFlagBreakdown,
  buildPvHandoffItems,
  countChecklistVerified,
  type ChecklistItem,
  type HousingType,
  type ResultRowSummary,
  type SchoolingType,
  type TeleVerificationRecord,
  type TvDecision,
} from "../tv/checklist";

async function loadRawResultsFromDb() {
  const pool = getWritePool();
  if (!pool) return { verifications: [] as TeleVerificationRecord[], applications: [] as Record<string, unknown>[] };
  const client = await pool.connect();
  try {
    const [appsRes, tvRes, itemsRes] = await Promise.all([
      client.query(
        `SELECT a.id::text AS id, a.full_name, a.gender, a.mobile,
                coalesce(nullif(trim(a.district), ''), 'Unspecified') AS district,
                q.queue, q.stage, a.annual_family_income::float8 AS annual_family_income,
                a.father_name, a.father_occupation, a.father_mobile,
                a.mother_name, a.mother_occupation, a.mother_mobile,
                a.sibling_count, a.sibling_details, a.preferred_stream,
                ARRAY(SELECT json_build_object(
                        'grade', ax.grade, 'school', ax.school, 'board', ax.board,
                        'reported_total', ax.reported_total, 'maximum_marks', ax.maximum_marks
                      ) FROM academics ax WHERE ax.application_id = a.id ORDER BY ax.grade) AS academics,
                ARRAY(SELECT json_build_object(
                        'field_path', c.field_path, 'result', c.result,
                        'extracted_value', c.extracted_value, 'form_value', c.form_value,
                        'resolved_at', c.resolved_at
                      ) FROM checks c WHERE c.application_id = a.id ORDER BY c.id) AS checks
         FROM verification_queue q
         JOIN applications a ON a.id = q.id
         WHERE q.queue = 'all_clear'
         ORDER BY a.id ASC`
      ),
      client.query(
        `SELECT tv.application_id::text, v.name AS volunteer_name,
                tv.decision, tv.outcome,
                tv.reason, tv.schooling_type, tv.schooling_answer, tv.housing_type,
                tv.has_properties, tv.property_note, tv.monthly_revenue_text,
                tv.course_choice, tv.course_reason, tv.extra_pv_note,
                tv.comments, tv.comments_edited_at, tv.completed_at, tv.decided_by, tv.updated_at, tv.version
         FROM tele_verifications tv
         LEFT JOIN volunteers v ON v.id = tv.volunteer_id
         ORDER BY coalesce(tv.completed_at, tv.updated_at) DESC`
      ),
      client.query(
        `SELECT application_id::text, item_key, state, quick_reasons, note, send_to_pv, pv_resolved, pv_note
         FROM tv_checklist_items`
      ),
    ]);

    const itemsByApp = new Map<string, ChecklistItem[]>();
    for (const row of itemsRes.rows) {
      const appId = String(row.application_id);
      const list = itemsByApp.get(appId) ?? [];
      list.push({
        key: row.item_key as ChecklistItem["key"],
        state: row.state as ChecklistItem["state"],
        quickReasons: Array.isArray(row.quick_reasons) ? (row.quick_reasons as string[]) : [],
        note: String(row.note ?? ""),
        sendToPv: Boolean(row.send_to_pv),
        pvResolved: Boolean(row.pv_resolved),
        pvNote: row.pv_note ? String(row.pv_note) : undefined,
      });
      itemsByApp.set(appId, list);
    }

    const verifications: TeleVerificationRecord[] = tvRes.rows.map((r) => ({
      applicationId: String(r.application_id),
      volunteerName: String(r.volunteer_name ?? "Unassigned"),
      decision: (r.decision as TvDecision) ?? "pending",
      outcome: r.outcome as TeleVerificationRecord["outcome"],
      reason: r.reason ? String(r.reason) : undefined,
      schoolingType: (r.schooling_type as SchoolingType) ?? "govt_75",
      schoolingAnswer: String(r.schooling_answer ?? ""),
      housingType: (r.housing_type as HousingType) ?? "owned",
      hasProperties: Boolean(r.has_properties),
      propertyNote: String(r.property_note ?? ""),
      monthlyRevenueText: String(r.monthly_revenue_text ?? ""),
      courseChoice: String(r.course_choice ?? ""),
      courseReason: String(r.course_reason ?? ""),
      extraPvNote: String(r.extra_pv_note ?? ""),
      comments: r.comments != null ? String(r.comments) : undefined,
      commentsEditedAt: r.comments_edited_at ? String(r.comments_edited_at) : undefined,
      completedAt: r.completed_at ? String(r.completed_at) : null,
      decidedBy: String(r.decided_by ?? "tv_admin"),
      updatedAt: r.updated_at ? String(r.updated_at) : new Date().toISOString(),
      version: Number(r.version ?? 1),
      items: itemsByApp.get(String(r.application_id)) ?? [],
    }));

    return { verifications, applications: appsRes.rows };
  } finally {
    client.release();
  }
}

export async function listTvResults(params: {
  decision?: TvDecision | "all";
  flag?: string;
  query?: string;
}) {
  const raw = await loadRawResultsFromDb();
  const appById = new Map(raw.applications.map((a) => [String(a.id), a]));

  const allRows: ResultRowSummary[] = raw.verifications
    .filter((v) => v.decision === "selected" || v.decision === "rejected" || v.outcome === "flag")
    .map((v) => {
      const app = appById.get(String(v.applicationId));
      const pvFlags = buildPvHandoffItems(v);
      return {
        applicationId: String(v.applicationId),
        fullName: String(app?.full_name ?? `Applicant #${v.applicationId}`),
        gender: app?.gender ? String(app.gender) : null,
        mobile: app?.mobile ? String(app.mobile) : null,
        district: String(app?.district ?? "—"),
        decision: v.decision,
        volunteerName: v.volunteerName,
        schoolingType: v.schoolingType,
        housingType: v.housingType,
        answeredCount: v.items.length,
        verifiedCount: countChecklistVerified(v.items),
        pvFlags,
        completedAt: v.completedAt ?? null,
        updatedAt: v.updatedAt,
      };
    })
    .sort((a, b) => (b.completedAt ?? b.updatedAt).localeCompare(a.completedAt ?? a.updatedAt));

  const selectedRows = allRows.filter((r) => r.decision === "selected");
  const rejectedRows = allRows.filter((r) => r.decision === "rejected");
  const flagBreakdown = buildFlagBreakdown(selectedRows);

  const q = (params.query ?? "").trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  const rows = allRows.filter((r) => {
    if (params.decision && params.decision !== "all" && r.decision !== params.decision) return false;
    if (params.flag && !r.pvFlags.some((f) => f.key === params.flag)) return false;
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
      pending: allRows.filter((r) => r.decision === "pending").length,
      selected: selectedRows.length,
      rejected: rejectedRows.length,
      pvFlaggedSelected: selectedRows.filter((r) => r.pvFlags.length > 0).length,
      totalPvFlagsSelected: selectedRows.reduce((sum, r) => sum + r.pvFlags.length, 0),
    },
    flagBreakdown,
  };
}

export async function getTvVerificationDetail(applicationId: string) {
  const pool = getWritePool();
  if (!pool) return null;
  const client = await pool.connect();
  try {
    const [appRes, tvRes, itemsRes] = await Promise.all([
      client.query(
        `SELECT a.id::text AS id, a.full_name, a.gender, a.mobile,
                coalesce(nullif(trim(a.district), ''), 'Unspecified') AS district,
                q.queue, q.stage, a.annual_family_income::float8 AS annual_family_income,
                a.father_name, a.father_occupation, a.father_mobile,
                a.mother_name, a.mother_occupation, a.mother_mobile,
                a.sibling_count, a.sibling_details, a.preferred_stream,
                ARRAY(SELECT json_build_object(
                        'grade', ax.grade, 'school', ax.school, 'board', ax.board,
                        'reported_total', ax.reported_total, 'maximum_marks', ax.maximum_marks
                      ) FROM academics ax WHERE ax.application_id = a.id ORDER BY ax.grade) AS academics,
                ARRAY(SELECT json_build_object(
                        'field_path', c.field_path, 'result', c.result,
                        'extracted_value', c.extracted_value, 'form_value', c.form_value,
                        'resolved_at', c.resolved_at
                      ) FROM checks c WHERE c.application_id = a.id ORDER BY c.id) AS checks
         FROM verification_queue q
         JOIN applications a ON a.id = q.id
         WHERE q.queue = 'all_clear' AND a.id = $1
         LIMIT 1`,
        [applicationId]
      ),
      client.query(
        `SELECT tv.application_id::text, v.name AS volunteer_name, v.phone AS volunteer_phone,
                tv.decision, tv.outcome,
                tv.reason, tv.schooling_type, tv.schooling_answer, tv.housing_type,
                tv.has_properties, tv.property_note, tv.monthly_revenue_text,
                tv.course_choice, tv.course_reason, tv.extra_pv_note,
                tv.comments, tv.comments_edited_at, tv.completed_at, tv.interview,
                tv.decided_by, tv.updated_at, tv.version
         FROM tele_verifications tv
         LEFT JOIN volunteers v ON v.id = tv.volunteer_id
         WHERE tv.application_id = $1
         LIMIT 1`,
        [applicationId]
      ),
      client.query(
        `SELECT item_key, state, quick_reasons, note, send_to_pv, pv_resolved, pv_note
         FROM tv_checklist_items
         WHERE application_id = $1`,
        [applicationId]
      ),
    ]);

    const app = appRes.rows[0];
    if (!app) return null;
    const r = tvRes.rows[0];
    const items: ChecklistItem[] = itemsRes.rows.map((row) => ({
      key: row.item_key as ChecklistItem["key"],
      state: row.state as ChecklistItem["state"],
      quickReasons: Array.isArray(row.quick_reasons) ? (row.quick_reasons as string[]) : [],
      note: String(row.note ?? ""),
      sendToPv: Boolean(row.send_to_pv),
      pvResolved: Boolean(row.pv_resolved),
      pvNote: row.pv_note ? String(row.pv_note) : undefined,
    }));

    const verification: TeleVerificationRecord = r
      ? {
          applicationId: String(r.application_id),
          volunteerName: String(r.volunteer_name ?? "Unassigned"),
          decision: (r.decision as TvDecision) ?? "pending",
          outcome: r.outcome as TeleVerificationRecord["outcome"],
          reason: r.reason ? String(r.reason) : undefined,
          schoolingType: (r.schooling_type as SchoolingType) ?? "govt_75",
          schoolingAnswer: String(r.schooling_answer ?? ""),
          housingType: (r.housing_type as HousingType) ?? "owned",
          hasProperties: Boolean(r.has_properties),
          propertyNote: String(r.property_note ?? ""),
          monthlyRevenueText: String(r.monthly_revenue_text ?? ""),
          courseChoice: String(r.course_choice ?? ""),
          courseReason: String(r.course_reason ?? ""),
          extraPvNote: String(r.extra_pv_note ?? ""),
          comments: r.comments != null ? String(r.comments) : undefined,
          commentsEditedAt: r.comments_edited_at ? String(r.comments_edited_at) : undefined,
          completedAt: r.completed_at ? String(r.completed_at) : null,
          interview:
            r.interview && typeof r.interview === "object" && "answers" in (r.interview as Record<string, unknown>)
              ? (r.interview as TeleVerificationRecord["interview"])
              : undefined,
          decidedBy: String(r.decided_by ?? "tv_admin"),
          updatedAt: r.updated_at ? String(r.updated_at) : new Date().toISOString(),
          version: Number(r.version ?? 1),
          items,
        }
      : {
          applicationId: String(app.id),
          volunteerName: "Unassigned",
          decision: "pending",
          schoolingType: "govt_75",
          housingType: "owned",
          hasProperties: false,
          propertyNote: "",
          monthlyRevenueText: "",
          courseChoice: String(app.preferred_stream ?? ""),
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
          completedAt: null,
          updatedAt: new Date().toISOString(),
          version: 0,
        };

    const academics = (app.academics as Array<{ grade?: number; school?: string | null; board?: string | null; reported_total?: number | null; maximum_marks?: number | null }>) ?? [];
    const tenth = academics.find((x) => x.grade === 10) ?? null;
    const twelfth = academics.find((x) => x.grade === 12) ?? null;
    const checks = (app.checks as Array<{ field_path: string; result: string; extracted_value: string | null; form_value: string | null; resolved_at: string | null }>) ?? [];

    return {
      verification,
      volunteerPhone: r?.volunteer_phone ? String(r.volunteer_phone) : null,
      volunteerComments: [],
      limits: {
        tenth: tenth?.maximum_marks ?? 500,
        twelfth: twelfth?.maximum_marks ?? 600,
      },
      pvHandoffItems: buildPvHandoffItems(verification),
      applicant: {
        id: String(app.id),
        fullName: String(app.full_name ?? `Applicant #${app.id}`),
        gender: app.gender ? String(app.gender) : null,
        mobile: app.mobile ? String(app.mobile) : null,
        district: String(app.district ?? "—"),
        annualFamilyIncome: app.annual_family_income == null ? null : Number(app.annual_family_income),
        fatherPhone: app.father_mobile ? String(app.father_mobile) : null,
        motherPhone: app.mother_mobile ? String(app.mother_mobile) : null,
        marksChecks: checks.filter((c) => /^marks(10|12)\./.test(c.field_path) && !c.resolved_at && c.result !== "match"),
        fatherName: app.father_name ? String(app.father_name) : null,
        fatherOccupation: app.father_occupation ? String(app.father_occupation) : null,
        motherName: app.mother_name ? String(app.mother_name) : null,
        motherOccupation: app.mother_occupation ? String(app.mother_occupation) : null,
        siblingCount: app.sibling_count == null ? null : Number(app.sibling_count),
        siblingDetails: app.sibling_details ? String(app.sibling_details) : null,
        preferredStream: app.preferred_stream ? String(app.preferred_stream) : null,
        tenthTotal: tenth ? `${tenth.reported_total ?? "—"}/${tenth.maximum_marks ?? 500}` : "—",
        twelfthTotal: twelfth ? `${twelfth.reported_total ?? "—"}/${twelfth.maximum_marks ?? 600}` : "—",
        schoolName: twelfth?.school ?? null,
        board: twelfth?.board ?? null,
      },
    };
  } finally {
    client.release();
  }
}

export async function saveTvVerification(
  applicationId: string,
  payload: Omit<TeleVerificationRecord, "applicationId" | "updatedAt" | "version">
): Promise<TeleVerificationRecord> {
  const pool = getWritePool();
  const existing = await pool?.connect().then(async (c) => {
    try {
      const r = await c.query(
        `SELECT version FROM tele_verifications WHERE application_id = $1 LIMIT 1`,
        [applicationId]
      );
      return Number(r.rows[0]?.version ?? 0);
    } finally {
      c.release();
    }
  });
  const saved = await saveTvVerificationDb(
    applicationId,
    {
      version: existing ?? 0,
      decision: payload.decision,
      outcome: payload.outcome ?? null,
      reason: payload.reason ?? null,
      schoolingType: payload.schoolingType,
      schoolingAnswer: payload.schoolingAnswer,
      housingType: payload.housingType,
      hasProperties: payload.hasProperties,
      propertyNote: payload.propertyNote,
      monthlyRevenueText: payload.monthlyRevenueText,
      courseChoice: payload.courseChoice,
      courseReason: payload.courseReason,
      extraPvNote: payload.extraPvNote,
      comments: payload.comments ?? null,
      items: payload.items,
    },
    payload.decidedBy
  );
  if (!saved.ok) throw new Error(saved.error);
  return {
    ...payload,
    applicationId,
    updatedAt: String(saved.verification.updated_at ?? new Date().toISOString()),
    version: Number(saved.verification.version ?? 1),
  };
}

export async function updateVerificationComments(
  applicationId: string,
  version: number,
  comments: string,
  actor = "tv_admin"
): Promise<TeleVerificationRecord | null> {
  const pool = getWritePool();
  if (!pool) return null;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(
      `UPDATE tele_verifications
       SET comments = $1, comments_edited_at = now(), updated_at = now(), version = version + 1
       WHERE application_id = $2 AND version = $3
       RETURNING application_id::text, version`,
      [comments, applicationId, version]
    );
    if (!res.rows.length) {
      await client.query("ROLLBACK");
      return null;
    }
    await client.query(
      `INSERT INTO events (application_id, actor, action, details)
       VALUES ($1, $2, 'tv_comments_edited', $3::jsonb)`,
      [applicationId, actor, JSON.stringify({ version: Number(res.rows[0].version), length: comments.length })]
    );
    await client.query("COMMIT");
    const detail = await getTvVerificationDetail(applicationId);
    return detail?.verification ?? null;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
