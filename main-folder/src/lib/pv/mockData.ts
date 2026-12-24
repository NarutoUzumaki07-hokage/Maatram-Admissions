import type { Application } from "@/app/dashboard/data";
import type { PvStatus, PvVolunteer } from "./summary";

export const TN_DISTRICTS = [
  "Ariyalur",
  "Chengalpattu",
  "Chennai",
  "Coimbatore",
  "Cuddalore",
  "Dharmapuri",
  "Dindigul",
  "Erode",
  "Kallakurichi",
  "Kancheepuram",
  "Kanniyakumari",
  "Karur",
  "Krishnagiri",
  "Madurai",
  "Mayiladuthurai",
  "Nagapattinam",
  "Namakkal",
  "Nilgiris",
  "Perambalur",
  "Pudukkottai",
  "Ramanathapuram",
  "Ranipet",
  "Salem",
  "Sivaganga",
  "Tenkasi",
  "Thanjavur",
  "Theni",
  "Thoothukudi",
  "Tiruchirappalli",
  "Tirunelveli",
  "Tirupathur",
  "Tiruppur",
  "Tiruvallur",
  "Tiruvannamalai",
  "Tiruvarur",
  "Vellore",
];

// shortcut: mock PV volunteers until /api/v1/pv/* endpoints are wired, replace with live DB fetch
export const MOCK_PV_VOLUNTEERS: PvVolunteer[] = [
  { id: "pv-1", name: "Priya Raman", phone: "9840123456", district: "Chennai", assignedCount: 4, pvCount: 19 },
  { id: "pv-2", name: "Karthik Sundaram", phone: "9840234567", district: "Chennai", assignedCount: 3, pvCount: 14 },
  { id: "pv-3", name: "Divya Krishnan", phone: "9840345678", district: "Coimbatore", assignedCount: 5, pvCount: 16 },
  { id: "pv-4", name: "Senthil Murugan", phone: "9840456789", district: "Salem", assignedCount: 2, pvCount: 11 },
  { id: "pv-5", name: "Anitha Raj", phone: "9840567890", district: "Tiruchirappalli", assignedCount: 3, pvCount: 13 },
  { id: "pv-6", name: "Vignesh Kumar", phone: "9840678901", district: "Erode", assignedCount: 2, pvCount: 9 },
  { id: "pv-7", name: "Meenakshi S.", phone: "9840789012", district: "Vellore", assignedCount: 4, pvCount: 10 },
  { id: "pv-8", name: "Aravindhan P.", phone: "9840890123", district: "Tirunelveli", assignedCount: 3, pvCount: 8 },
  { id: "pv-9", name: "Deepika N.", phone: "9840901234", district: "Thanjavur", assignedCount: 2, pvCount: 7 },
  { id: "pv-10", name: "Suresh Babu", phone: "9840012345", district: "Chengalpattu", assignedCount: 1, pvCount: 6 },
];

export interface PvMeta {
  status: PvStatus;
  volunteerId: string;
  volunteerName: string;
  tvVolunteer: string;
  tvNotes: string;
  tvFlags: Array<{ section: string; label: string; note: string }>;
  checklist: Array<{
    key: "family" | "marks_totals" | "schooling" | "course" | "income" | "housing";
    title: string;
    state: "verified" | "doubtful" | "mismatch";
    summary: string;
    note?: string;
  }>;
}

const SAMPLE_FLAGS = [
  { section: "housing", label: "EB card required", note: "Rental house — collect latest EB bill during visit." },
  { section: "income", label: "Confirm monthly income", note: "Parent reported seasonal wages; verify on site." },
  { section: "schooling", label: "Fee sponsor receipt", note: "Confirm sponsor name mentioned on call." },
];

function hashIndex(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}

export function seedPvMeta(app: Application, volunteers: PvVolunteer[]): PvMeta {
  const h = hashIndex(app.id);
  const districtVols = volunteers.filter(
    (v) => v.district.toLowerCase() === (app.district || "").toLowerCase(),
  );
  const statusRoll = h % 10;
  const status: PvStatus = statusRoll < 4 ? "pending" : statusRoll < 7 ? "assigned" : "completed";
  const vol = status !== "pending" && districtVols.length > 0 ? districtVols[h % districtVols.length] : undefined;
  const flagCount = h % 3 === 0 ? 1 : h % 5 === 0 ? 2 : 0;
  const tvFlags = SAMPLE_FLAGS.slice(0, flagCount);
  const tvVolunteer = ["Lakshmi N.", "Ramesh V.", "Kavitha S.", "Prakash M."][h % 4];

  return {
    status: status !== "pending" && !vol ? "pending" : status,
    volunteerId: vol?.id ?? "",
    volunteerName: vol?.name ?? "",
    tvVolunteer,
    tvNotes:
      tvFlags.length > 0
        ? `Spoke with applicant and parent. Family details match application form. Physical verification needed for: ${tvFlags.map((f) => f.label).join(", ")}.`
        : "Spoke with applicant and parent. All 6 sections verified clearly over call with no discrepancies.",
    tvFlags,
    checklist: [
      {
        key: "family",
        title: "Family details",
        state: "verified",
        summary: app.father_name || `${app.sibling_count ?? 1} sibling(s)`,
        note: "Parents confirmed details over phone.",
      },
      {
        key: "marks_totals",
        title: "10th & 12th marks",
        state: "verified",
        summary: app.reported_total != null ? `12th: ${app.reported_total}/${app.maximum_marks ?? 600}` : "Confirmed",
      },
      {
        key: "schooling",
        title: "Schooling",
        state: tvFlags.some((f) => f.section === "schooling") ? "doubtful" : "verified",
        summary: app.academics?.find((a) => a.grade === 12)?.board || "State Board",
      },
      {
        key: "course",
        title: "Course of interest",
        state: "verified",
        summary: app.preferred_stream || "Engineering",
      },
      {
        key: "income",
        title: "Source of income",
        state: tvFlags.some((f) => f.section === "income") ? "doubtful" : "verified",
        summary:
          app.annual_family_income != null
            ? `₹${app.annual_family_income.toLocaleString("en-IN")}/yr`
            : "Reported",
      },
      {
        key: "housing",
        title: "Properties & loans",
        state: tvFlags.some((f) => f.section === "housing") ? "doubtful" : "verified",
        summary: tvFlags.some((f) => f.section === "housing") ? "Rental house" : "Own house",
        note: tvFlags.some((f) => f.section === "housing") ? "Check EB card on visit." : undefined,
      },
    ],
  };
}
