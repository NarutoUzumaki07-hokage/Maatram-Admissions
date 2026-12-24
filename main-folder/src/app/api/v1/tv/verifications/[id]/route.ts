import { z } from "zod";
import { checkDashboardReadAuth, getAdminActor } from "@/lib/server/adminDb";
import { saveTvVerificationDb } from "@/lib/server/tvDb";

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
  version: z.number().int().nonnegative(),
  volunteerId: z.string().regex(/^\d+$/).nullable().optional(),
  decision: z.enum(["pending", "selected", "rejected"]),
  outcome: z.enum(["approve", "reject", "hold", "flag"]).nullable().optional(),
  reason: z.string().max(600).nullable().optional(),
  schoolingType: z.enum(["govt_75", "matric", "cbse", "other"]).nullable().optional(),
  schoolingAnswer: z.string().max(600).nullable().optional(),
  housingType: z.enum(["owned", "rental", "other"]).nullable().optional(),
  hasProperties: z.boolean().optional(),
  propertyNote: z.string().max(600).nullable().optional(),
  monthlyRevenueText: z.string().max(120).nullable().optional(),
  courseChoice: z.string().max(120).nullable().optional(),
  courseReason: z.string().max(600).nullable().optional(),
  extraPvNote: z.string().max(600).nullable().optional(),
  interview: z.record(z.string(), z.unknown()).optional(),
  comments: z.string().max(10000).nullable().optional(),
  items: z.array(itemSchema).min(1).max(6),
});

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
  if (!/^\d+$/.test(id)) {
    return Response.json({ error: "Invalid application id." }, { status: 400 });
  }
  const parsed = putSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid verification payload." },
      { status: 400 }
    );
  }
  const result = await saveTvVerificationDb(id, parsed.data, getAdminActor(request));
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ verification: result.verification, tv_stage: result.tv_stage });
}
