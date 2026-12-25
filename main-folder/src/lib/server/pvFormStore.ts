import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getWritePool } from "./adminDb.ts";
import {
  DEFAULT_PV_VOLUNTEER_FORM,
  ensureLockedSections,
  missingRequiredCustomField,
  type PvAvailabilityEntry,
  type PvFormSection,
  type PvVolunteerForm,
  type PvVolunteerSubmission,
} from "../pv/volunteerForm";

interface MockDb {
  pvDistricts?: string[];
  pvVolunteers?: Array<Record<string, unknown>>;
  pvAvailabilitySlots?: Array<Record<string, unknown>>;
  pvVolunteerForm?: PvVolunteerForm;
  pvVolunteerSubmissions?: PvVolunteerSubmission[];
  [key: string]: unknown;
}

const DB_PATH = () => path.join(process.cwd(), "mock", "db.json");
const SLOT_COLORS = ["rust", "blue", "sage", "plum", "ochre", "lavender"] as const;

function readMockDb(): MockDb {
  return JSON.parse(readFileSync(DB_PATH(), "utf8")) as MockDb;
}

function writeMockDb(db: MockDb) {
  writeFileSync(DB_PATH(), JSON.stringify(db, null, 2), "utf8");
}

function mapPgForm(row: Record<string, unknown>): PvVolunteerForm {
  return {
    slugToken: String(row.slug_token),
    title: String(row.title),
    description: String(row.description ?? ""),
    dateFrom: String(row.date_from).slice(0, 10),
    dateTo: String(row.date_to).slice(0, 10),
    isOpen: Boolean(row.is_open),
    sections: ensureLockedSections(
      Array.isArray(row.sections) ? (row.sections as PvFormSection[]) : [],
    ),
    updatedBy: String(row.updated_by ?? "pv_admin"),
    updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : new Date().toISOString(),
    version: Number(row.version ?? 1),
  };
}

export async function getPvVolunteerForm(): Promise<{
  form: PvVolunteerForm;
  submissionsCount: number;
  districts: string[];
}> {
  const pool = getWritePool();
  if (pool) {
    const client = await pool.connect();
    try {
      let res = await client.query(`SELECT * FROM pv_volunteer_forms ORDER BY id ASC LIMIT 1`);
      if (res.rows.length === 0) {
        res = await client.query(
          `INSERT INTO pv_volunteer_forms
             (slug_token, title, description, date_from, date_to, is_open, sections, updated_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)
           ON CONFLICT (slug_token) DO UPDATE SET slug_token = EXCLUDED.slug_token
           RETURNING *`,
          [
            DEFAULT_PV_VOLUNTEER_FORM.slugToken,
            DEFAULT_PV_VOLUNTEER_FORM.title,
            DEFAULT_PV_VOLUNTEER_FORM.description,
            DEFAULT_PV_VOLUNTEER_FORM.dateFrom,
            DEFAULT_PV_VOLUNTEER_FORM.dateTo,
            DEFAULT_PV_VOLUNTEER_FORM.isOpen,
            JSON.stringify(DEFAULT_PV_VOLUNTEER_FORM.sections),
            "pv_admin",
          ],
        );
      }
      const formRow = res.rows[0];
      const countRes = await client.query(
        `SELECT count(*)::int AS cnt FROM pv_volunteer_submissions WHERE form_id = $1`,
        [formRow.id],
      );
      const distRes = await client.query(
        `SELECT DISTINCT trim(district) AS district FROM applications
         WHERE district IS NOT NULL AND btrim(district) <> '' ORDER BY 1 ASC`,
      );
      const districts =
        distRes.rows.length > 0
          ? distRes.rows.map((r) => String(r.district))
          : readMockDb().pvDistricts ?? [];
      return {
        form: mapPgForm(formRow),
        submissionsCount: Number(countRes.rows[0]?.cnt ?? 0),
        districts,
      };
    } finally {
      client.release();
    }
  }

  const db = readMockDb();
  if (!db.pvVolunteerForm) {
    db.pvVolunteerForm = { ...DEFAULT_PV_VOLUNTEER_FORM, updatedAt: new Date().toISOString() };
    writeMockDb(db);
  }
  return {
    form: {
      ...db.pvVolunteerForm,
      sections: ensureLockedSections(db.pvVolunteerForm.sections ?? []),
    },
    submissionsCount: (db.pvVolunteerSubmissions ?? []).length,
    districts: db.pvDistricts ?? [],
  };
}

export async function getPublicPvFormByToken(token: string): Promise<{
  form: PvVolunteerForm;
  districts: string[];
} | null> {
  const { form, districts } = await getPvVolunteerForm();
  if (form.slugToken !== token) return null;
  return { form, districts };
}

export async function updatePvVolunteerForm(
  input: {
    title: string;
    description: string;
    dateFrom: string;
    dateTo: string;
    isOpen: boolean;
    sections: PvFormSection[];
    rotateToken?: boolean;
  },
  actor: string,
): Promise<PvVolunteerForm> {
  const sections = ensureLockedSections(input.sections);
  const pool = getWritePool();
  if (pool) {
    const client = await pool.connect();
    try {
      const existing = await client.query(`SELECT * FROM pv_volunteer_forms ORDER BY id ASC LIMIT 1`);
      const nextToken = input.rotateToken
        ? `pv-${randomBytes(6).toString("hex")}`
        : String(existing.rows[0]?.slug_token ?? DEFAULT_PV_VOLUNTEER_FORM.slugToken);

      if (existing.rows.length === 0) {
        const ins = await client.query(
          `INSERT INTO pv_volunteer_forms
             (slug_token, title, description, date_from, date_to, is_open, sections, updated_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)
           RETURNING *`,
          [
            nextToken,
            input.title,
            input.description,
            input.dateFrom,
            input.dateTo,
            input.isOpen,
            JSON.stringify(sections),
            actor,
          ],
        );
        return mapPgForm(ins.rows[0]);
      }

      const upd = await client.query(
        `UPDATE pv_volunteer_forms
         SET slug_token = $1,
             title = $2,
             description = $3,
             date_from = $4,
             date_to = $5,
             is_open = $6,
             sections = $7::jsonb,
             updated_by = $8,
             updated_at = now(),
             version = version + 1
         WHERE id = $9
         RETURNING *`,
        [
          nextToken,
          input.title,
          input.description,
          input.dateFrom,
          input.dateTo,
          input.isOpen,
          JSON.stringify(sections),
          actor,
          existing.rows[0].id,
        ],
      );
      return mapPgForm(upd.rows[0]);
    } finally {
      client.release();
    }
  }

  const db = readMockDb();
  const current = db.pvVolunteerForm ?? DEFAULT_PV_VOLUNTEER_FORM;
  const next: PvVolunteerForm = {
    slugToken: input.rotateToken ? `pv-${randomBytes(6).toString("hex")}` : current.slugToken,
    title: input.title,
    description: input.description,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    isOpen: input.isOpen,
    sections,
    updatedBy: actor,
    updatedAt: new Date().toISOString(),
    version: (current.version ?? 1) + 1,
  };
  db.pvVolunteerForm = next;
  writeMockDb(db);
  return next;
}

export async function submitPvVolunteerForm(
  token: string,
  payload: {
    name: string;
    phone: string;
    email: string;
    district: string;
    collegeName: string;
    address: string;
    latitude: number | null;
    longitude: number | null;
    availabilityDays: PvAvailabilityEntry[];
    customAnswers: Record<string, string | boolean>;
  },
): Promise<{ status: 201 | 400 | 403 | 404; error?: string; submission?: PvVolunteerSubmission; createdSlots?: number }> {
  const pool = getWritePool();
  if (pool) {
    const client = await pool.connect();
    try {
      const fRes = await client.query(`SELECT * FROM pv_volunteer_forms WHERE slug_token = $1 LIMIT 1`, [token]);
      if (fRes.rows.length === 0) return { status: 404, error: "Volunteer form link is invalid or expired." };
      const formRow = fRes.rows[0];
      if (!formRow.is_open) return { status: 403, error: "This volunteer form is currently closed." };
      const form = mapPgForm(formRow);
      const missing = missingRequiredCustomField(form.sections, payload.customAnswers);
      if (missing) return { status: 400, error: missing };

      const ins = await client.query(
        `INSERT INTO pv_volunteer_submissions
           (form_id, volunteer_name, phone, email, district, college_name, address,
            latitude, longitude, availability_days, custom_answers, schema_snapshot)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12::jsonb)
         RETURNING id::text, submitted_at`,
        [
          formRow.id,
          payload.name,
          payload.phone,
          payload.email,
          payload.district,
          payload.collegeName,
          payload.address,
          payload.latitude,
          payload.longitude,
          JSON.stringify(payload.availabilityDays),
          JSON.stringify(payload.customAnswers),
          JSON.stringify(form.sections),
        ],
      );
      return {
        status: 201,
        submission: {
          id: String(ins.rows[0].id),
          ...payload,
          submittedAt: new Date(String(ins.rows[0].submitted_at)).toISOString(),
        },
        createdSlots: payload.availabilityDays.length,
      };
    } finally {
      client.release();
    }
  }

  const db = readMockDb();
  const form = db.pvVolunteerForm ?? DEFAULT_PV_VOLUNTEER_FORM;
  if (form.slugToken !== token) return { status: 404, error: "Volunteer form link is invalid or expired." };
  if (!form.isOpen) return { status: 403, error: "This volunteer form is currently closed." };
  const missing = missingRequiredCustomField(ensureLockedSections(form.sections ?? []), payload.customAnswers);
  if (missing) return { status: 400, error: missing };

  db.pvVolunteerSubmissions = db.pvVolunteerSubmissions ?? [];
  const submission: PvVolunteerSubmission = {
    id: `pvsub-${randomBytes(4).toString("hex")}`,
    ...payload,
    submittedAt: new Date().toISOString(),
  };
  db.pvVolunteerSubmissions.push(submission);

  // Also register volunteer & day-based slots in mock collections so /pv-admin reflects them immediately
  db.pvVolunteers = db.pvVolunteers ?? [];
  db.pvAvailabilitySlots = db.pvAvailabilitySlots ?? [];
  const normPhone = payload.phone.replace(/\D/g, "").slice(-10);
  let vol = db.pvVolunteers.find((v) => String(v.phone ?? "").replace(/\D/g, "").slice(-10) === normPhone);
  if (!vol) {
    const id = `pv-form-${randomBytes(3).toString("hex")}`;
    vol = {
      id,
      name: payload.name,
      phone: normPhone,
      district: payload.district,
      college: payload.collegeName,
      address: payload.address,
      lat: payload.latitude,
      lng: payload.longitude,
      pvCount: 0,
      color: SLOT_COLORS[db.pvVolunteers.length % SLOT_COLORS.length],
    };
    db.pvVolunteers.push(vol);
  }
  const volId = String(vol.id);
  const volColor = String(vol.color ?? "blue");
  for (const day of payload.availabilityDays) {
    db.pvAvailabilitySlots.push({
      id: `pvs-${randomBytes(4).toString("hex")}`,
      volunteerId: volId,
      volunteerName: payload.name,
      phone: normPhone,
      district: payload.district,
      date: day.date,
      startTime: day.mode === "custom" && day.startTime ? day.startTime : "09:00",
      endTime: day.mode === "custom" && day.endTime ? day.endTime : "18:00",
      capacity: 3,
      assigned: 0,
      color: volColor,
    });
  }

  writeMockDb(db);
  return { status: 201, submission, createdSlots: payload.availabilityDays.length };
}
