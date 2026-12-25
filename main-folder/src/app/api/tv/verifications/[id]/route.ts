import { z } from "zod";
import { checkDashboardReadAuth, getAdminActor } from "@/lib/server/adminDb";
import { getTvVerificationDetail, saveTvVerification, updateVerificationComments } from "@/lib/server/verificationStore";
import { buildPvHandoffItems, validateChecklistSubmission } from "@/lib/tv/checklist";

const itemSchema = z.object({
  key: z.enum(["family", "marks_totals", "schooling", "course", "income", "housing"]),
  state: z.enum(["verified", "doubtful", "mismatch"]),
  quickReasons: z.array(z.string().trim().min(1).max(80)).max(6).default([]),
  note: z.string().max(240).default(""),
  sendToPv: z.boolean().default(false),
  pvResolved: z.boolean().optional(),
  pvNote: z.string().max(240).optional(),
});

const putSchema = z.object({
  volunteerName: z.string().trim().min(1).max(80).default("tv_admin"),
  decision: z.enum(["selected", "rejected", "pending"]),
  schoolingType: z.enum(["govt_75", "matric", "cbse", "other"]),
  housingType: z.enum(["owned", "rental", "other"]),
  hasProperties: z.boolean(),
  propertyNote: z.string().max(240).default(""),
  monthlyRevenueText: z.string().max(120).default(""),
  courseChoice: z.string().max(120).default(""),
  courseReason: z.string().max(240).default(""),
  schoolingAnswer: z.string().max(300).default(""),
  items: z.array(itemSchema).min(6).max(6),
  extraPvNote: z.string().max(240).default(""),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin" && auth.role !== "pv_admin") {
    return Response.json({ error: "Verification access required." }, { status: 403 });
  }
  const { id } = await context.params;
  const detail = await getTvVerificationDetail(decodeURIComponent(id));
  if (!detail) {
    return Response.json({ error: "Application not found." }, { status: 404 });
  }
  return Response.json(detail, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Tele-Verification Admin access required." }, { status: 403 });
  }
  const { id } = await context.params;
  const parsed = putSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid checklist payload." },
      { status: 400 }
    );
  }
  const ruleError = validateChecklistSubmission(parsed.data);
  if (ruleError) {
    return Response.json({ error: ruleError }, { status: 400 });
  }
  const normalizedItems = parsed.data.items.map((item) => ({
    ...item,
    sendToPv: item.state !== "verified" ? true : item.sendToPv,
  }));
  const saved = await saveTvVerification(decodeURIComponent(id), {
    ...parsed.data,
    items: normalizedItems,
    decidedBy: auth.role,
  });
  return Response.json({
    verification: saved,
    pvHandoffItems: buildPvHandoffItems(saved),
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;
  if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
    return Response.json({ error: "Tele-Verification Admin access required." }, { status: 403 });
  }
  const { id } = await context.params;
  const parsed = z.object({
    version: z.number().int().nonnegative(),
    comments: z.string().max(10000),
  }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid comments or version." }, { status: 400 });
  const verification = await updateVerificationComments(
    id,
    parsed.data.version,
    parsed.data.comments,
    getAdminActor(request)
  );
  if (!verification) {
    return Response.json({ error: "This record changed. Copy your edits and reopen it before saving." }, { status: 409 });
  }
  return Response.json({ verification });
}
