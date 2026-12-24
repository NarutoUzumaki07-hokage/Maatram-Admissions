import { z } from "zod";
import { checkDashboardReadAuth, getAdminActor } from "@/lib/server/adminDb";
import { getInterviewDetailDb, saveInterviewDb } from "@/lib/server/tvInterviewDb";
import { getVolunteerSession } from "@/lib/server/volunteerAuth";

const sectionSchema = z.object({
  key: z.enum(["family", "marks_totals", "schooling", "course", "income", "housing"]),
  state: z.enum(["verified", "doubtful", "mismatch"]),
  note: z.string().max(600).default(""),
  sendToPv: z.boolean().default(false),
});

const flagSchema = z.object({
  stepKey: z.enum(["family", "schooling", "course", "income", "housing"]),
  fieldKey: z.string().max(60).nullable().optional(),
  reason: z.string().trim().min(1).max(600),
  severity: z.enum(["doubtful", "mismatch", "info"]).optional(),
  sendToPv: z.boolean().optional(),
});

const putSchema = z.object({
  version: z.number().int().nonnegative(),
  outcome: z.enum(["approve", "reject", "hold", "flag"]),
  reason: z.string().max(600).nullable().optional(),
  interview: z.record(z.string(), z.unknown()).default({}),
  sections: z.array(sectionSchema).max(6).default([]),
  flags: z.array(flagSchema).max(30).default([]),
});

async function authorize(request: Request) {
  const adminHeader = request.headers.get("authorization");
  if (adminHeader) {
    const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
    if (auth instanceof Response) return auth;
    if (auth.role !== "tv_admin" && auth.role !== "super_admin") {
      return Response.json({ error: "Access denied." }, { status: 403 });
    }
    return { kind: "admin" as const, actor: getAdminActor(request) };
  }
  const vol = await getVolunteerSession(request);
  if (!vol) return Response.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (vol.mustChangePassword) {
    return Response.json({ error: "PASSWORD_CHANGE_REQUIRED" }, { status: 403 });
  }
  return { kind: "volunteer" as const, actor: vol.email, volunteerId: vol.volunteerId };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await authorize(request);
  if (caller instanceof Response) return caller;
  const { id } = await context.params;
  if (!/^\d+$/.test(id)) return Response.json({ error: "Invalid application id." }, { status: 400 });

  const result = await getInterviewDetailDb(id);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  if (caller.kind === "volunteer" && result.data.assignment?.volunteerId !== caller.volunteerId) {
    return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  return Response.json(result.data, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await authorize(request);
  if (caller instanceof Response) return caller;
  const { id } = await context.params;
  if (!/^\d+$/.test(id)) return Response.json({ error: "Invalid application id." }, { status: 400 });

  if (caller.kind === "volunteer") {
    const existing = await getInterviewDetailDb(id);
    if (!existing.ok) return Response.json({ error: existing.error }, { status: existing.status });
    if (existing.data.assignment?.volunteerId !== caller.volunteerId) {
      return Response.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    if (existing.data.locked) {
      return Response.json({ error: "This verification is already completed." }, { status: 409 });
    }
  }

  const parsed = putSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload." }, { status: 400 });
  }
  const result = await saveInterviewDb(id, parsed.data, caller.actor);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json(result.data);
}
