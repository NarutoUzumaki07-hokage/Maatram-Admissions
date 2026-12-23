import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { submissionSchema } from "@/lib/tv/interview";
import { volunteerInterview, volunteerDashboard, type AvailabilityChange } from "@/lib/server/scheduleStore";

const account = "vol-demo-tv";
const cookie = "maatram_volunteer";
// shortcut: local demo sessions expire on restart, use the identity provider before enabling production access.
const sessions = new Map<string, number>();
const maxAge = 8 * 60 * 60;
const times = z.object({
  date: z.iso.date(),
  startTime: z.iso.time({ precision: -1 }),
  endTime: z.iso.time({ precision: -1 }),
});
const change = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), id: z.string().min(1).optional(), times }),
  z.object({ action: z.literal("delete"), id: z.string().min(1) }),
]);

function authenticated(request: NextRequest) {
  const token = request.cookies.get(cookie)?.value;
  return process.env.NODE_ENV === "development" && token && (sessions.get(token) ?? 0) > Date.now();
}

function unauthorized() {
  return NextResponse.json({ error: "Sign in with your volunteer account." }, { status: 401 });
}

function dashboard(input?: AvailabilityChange) {
  const data = volunteerDashboard(account, input);
  return NextResponse.json(data, {
    status: data.error ? 409 : 200, headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV !== "development" || request.headers.get("content-type") !== "application/json") return unauthorized();
  const body = await request.json().catch(() => null);
  if (body?.email !== "volunteer@example.test" || body?.password !== "Meadow-TV-26!") return unauthorized();
  const response = dashboard();
  if (!response.ok) return response;
  for (const [id, expires] of sessions) if (expires <= Date.now()) sessions.delete(id);
  const token = randomUUID();
  sessions.set(token, Date.now() + maxAge * 1000);
  response.cookies.set(cookie, token, { httpOnly: true, sameSite: "strict", path: "/api/volunteer", maxAge });
  return response;
}

export function GET(request: NextRequest) {
  if (!authenticated(request)) return unauthorized();
  const id = request.nextUrl.searchParams.get("applicationId");
  if (id === null) return dashboard();
  const result = volunteerInterview(account, id);
  return NextResponse.json(result, { status: result.status ?? 200, headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(request: NextRequest) {
  if (!authenticated(request)) return unauthorized();
  const id = request.nextUrl.searchParams.get("applicationId");
  const input = submissionSchema.safeParse(await request.json().catch(() => null));
  if (!id || !input.success) return NextResponse.json({ error: "Check your answers and flag reasons." }, { status: 400 });
  const result = volunteerInterview(account, id, input.data);
  return NextResponse.json(result, { status: result.status ?? 200 });
}

export async function PATCH(request: NextRequest) {
  if (!authenticated(request)) return unauthorized();
  const parsed = change.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Check the date and times." }, { status: 400 });
  return dashboard(parsed.data);
}

export function DELETE(request: NextRequest) {
  sessions.delete(request.cookies.get(cookie)?.value ?? "");
  const response = NextResponse.json({ ok: true });
  response.cookies.set(cookie, "", { path: "/api/volunteer", maxAge: 0 });
  return response;
}
