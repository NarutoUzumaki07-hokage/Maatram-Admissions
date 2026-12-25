import { z } from "zod";

export type PvFormFieldType =
  | "text"
  | "textarea"
  | "phone"
  | "email"
  | "select"
  | "date"
  | "checkbox";

export type PvSectionTone = "sky" | "sage" | "lavender" | "apricot" | "honey" | "rose";

export interface PvFormField {
  key: string;
  label: string;
  type: PvFormFieldType;
  placeholder?: string;
  options?: string[];
  required: boolean;
}

export interface PvFormSection {
  key: string;
  title: string;
  tone: PvSectionTone;
  locked?: boolean;
  fields: PvFormField[];
}

export interface PvVolunteerForm {
  slugToken: string;
  title: string;
  description: string;
  dateFrom: string;
  dateTo: string;
  isOpen: boolean;
  sections: PvFormSection[];
  updatedBy: string;
  updatedAt: string;
  version: number;
}

export interface PvAvailabilityEntry {
  date: string;
  mode: "full_day" | "custom";
  startTime?: string;
  endTime?: string;
}

export interface PvVolunteerSubmission {
  id: string;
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
  submittedAt: string;
}

export const PV_SECTION_TONES: PvSectionTone[] = [
  "sky",
  "sage",
  "lavender",
  "apricot",
  "honey",
  "rose",
];

export const DEFAULT_PV_SECTIONS: PvFormSection[] = [
  {
    key: "personal",
    title: "Personal Details",
    tone: "sky",
    locked: true,
    fields: [
      { key: "name", label: "Full Name", type: "text", placeholder: "e.g. Karthik S.", required: true },
      { key: "phone", label: "Phone Number", type: "phone", placeholder: "10-digit mobile", required: true },
      { key: "email", label: "Email Address", type: "email", placeholder: "you@college.edu", required: true },
      { key: "district", label: "District", type: "select", required: true },
      { key: "college_name", label: "College Name", type: "text", placeholder: "e.g. Thiagarajar College", required: true },
      { key: "address", label: "Location / Area (Optional)", type: "text", placeholder: "Locality or pin on map", required: false },
    ],
  },
  {
    key: "availability",
    title: "Availability",
    tone: "sage",
    locked: true,
    fields: [],
  },
];

export const DEFAULT_PV_VOLUNTEER_FORM: PvVolunteerForm = {
  slugToken: "pv-vol-2026",
  title: "PV Volunteer Availability",
  description: "Share your college details, preferred location, and the days you can join physical verification visits.",
  dateFrom: "2026-12-21",
  dateTo: "2026-12-27",
  isOpen: true,
  sections: DEFAULT_PV_SECTIONS,
  updatedBy: "pv_admin",
  updatedAt: "2026-12-25T00:00:00.000Z",
  version: 1,
};

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format.");
const hhmm = z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM time format.");

export const pvFormFieldSchema = z.object({
  key: z.string().trim().regex(/^[a-z][a-z0-9_]{1,48}$/, "Invalid field key."),
  label: z.string().trim().min(1).max(80),
  type: z.enum(["text", "textarea", "phone", "email", "select", "date", "checkbox"]),
  placeholder: z.string().max(120).optional(),
  options: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  required: z.boolean().default(false),
});

export const pvFormSectionSchema = z.object({
  key: z.string().trim().regex(/^[a-z][a-z0-9_]{1,48}$/, "Invalid section key."),
  title: z.string().trim().min(1).max(60),
  tone: z.enum(["sky", "sage", "lavender", "apricot", "honey", "rose"]),
  locked: z.boolean().optional(),
  fields: z.array(pvFormFieldSchema).max(20),
});

export const updatePvFormSchema = z
  .object({
    title: z.string().trim().min(2).max(100),
    description: z.string().trim().max(400).default(""),
    dateFrom: isoDate,
    dateTo: isoDate,
    isOpen: z.boolean(),
    sections: z.array(pvFormSectionSchema).min(2).max(10),
    rotateToken: z.boolean().optional(),
  })
  .refine((v) => v.dateTo >= v.dateFrom, {
    message: "End date must be on or after start date.",
  })
  .refine((v) => getFormDateRange(v.dateFrom, v.dateTo).length <= 31, {
    message: "Keep the form window within 31 days.",
  });

export const pvAvailabilityEntrySchema = z
  .object({
    date: isoDate,
    mode: z.enum(["full_day", "custom"]),
    startTime: hhmm.optional(),
    endTime: hhmm.optional(),
  })
  .refine(
    (e) =>
      e.mode === "full_day" ||
      (Boolean(e.startTime && e.endTime) && String(e.endTime) > String(e.startTime)),
    { message: "Custom time end must be after start." },
  );

export const submitPvFormSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name.").max(120),
  phone: z
    .string()
    .trim()
    .refine((p) => p.replace(/\D/g, "").length >= 10, "Enter a valid 10-digit phone number."),
  email: z.string().trim().email("Enter a valid email address.").max(160),
  district: z.string().trim().min(2, "Select your district.").max(80),
  collegeName: z.string().trim().min(2, "Enter your college name.").max(160),
  address: z.string().trim().max(240).optional().default(""),
  latitude: z.number().min(-90).max(90).nullable().optional().default(null),
  longitude: z.number().min(-180).max(180).nullable().optional().default(null),
  availabilityDays: z.array(pvAvailabilityEntrySchema).min(1, "Add at least one available day.").max(31),
  customAnswers: z.record(z.string(), z.union([z.string().max(1000), z.boolean()])).optional().default({}),
});

export function getFormDateRange(dateFrom: string, dateTo: string): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) return [];
  const start = new Date(`${dateFrom}T00:00:00Z`);
  const end = new Date(`${dateTo}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return [];
  const out: string[] = [];
  for (let cur = new Date(start), guard = 0; cur <= end && guard < 32; guard += 1) {
    out.push(cur.toISOString().slice(0, 10));
    cur = new Date(cur.getTime() + 86_400_000);
  }
  return out;
}

export function slugifyKey(label: string, fallback = "field"): string {
  const cleaned = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 36);
  const base = cleaned && /^[a-z]/.test(cleaned) ? cleaned : `${fallback}_${cleaned || "item"}`;
  return base.slice(0, 40);
}

/** Ensures locked core sections (`personal`, `availability`) always remain first. */
export function ensureLockedSections(sections: PvFormSection[]): PvFormSection[] {
  const custom = sections.filter((s) => s.key !== "personal" && s.key !== "availability");
  return [...DEFAULT_PV_SECTIONS, ...custom];
}

export function missingRequiredCustomField(
  sections: PvFormSection[],
  customAnswers: Record<string, string | boolean>,
): string | null {
  for (const sec of sections) {
    if (sec.locked) continue;
    for (const f of sec.fields) {
      if (!f.required) continue;
      const val = customAnswers[`${sec.key}.${f.key}`];
      if (f.type === "checkbox") {
        if (val !== true) return `Please check "${f.label}" in ${sec.title}.`;
      } else if (typeof val !== "string" || !val.trim()) {
        return `Please fill "${f.label}" in ${sec.title}.`;
      }
    }
  }
  return null;
}
