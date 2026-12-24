import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { submissionSchema } from "@/lib/tv/interview";
import { volunteerInterview, volunteerDashboard, type AvailabilityChange } from "@/lib/server/scheduleStore";
import {
  VOLUNTEER_COOKIE_NAME,
  getVolunteerSession,
  loginVolunteer,
  logoutVolunteer,
} from "@/lib/server/volunteerAuth";

const times = z.object({
  date: z.iso.date(),
  startTime: z.iso.time({ precision: -1 }),
  endTime: z.iso.time({ precision: -1 }),
});
const change = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), id: z.string().min(1).optional(), times }),
  z.object({ action: z.literal("delete"), id: z.string().min(1) }),
]);

function unauthorized() {
  return NextResponse.json({ error: "Sign in with your volunteer account." }, { status: 401 });
}

async function renderDashboard(volunteerId: string, input?: AvailabilityChange) {
  const data = await volunteerDashboard(volunteerId, input);
  return NextResponse.json(data, {
    status: "error" in data ? (data.status ?? 409) : 200,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: NextRequest) {
  if (request.headers.get("content-type")?.includes("application/json") !== true) return unauthorized();
  const parsed = z.object({ email: z.string().trim().email(), password: z.string().min(1) }).safeParse(
    await request.json().catch(() => null)
  );
  if (!parsed.success) return unauthorized();
  const login = await loginVolunteer(parsed.data.email, parsed.data.password);
  if (!login.ok) return NextResponse.json({ error: login.error }, { status: login.status });
  const response = await renderDashboard(login.volunteer.volunteerId);
  response.cookies.set(VOLUNTEER_COOKIE_NAME, login.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(login.expiresAt),
  });
  return response;
}

export async function GET(request: NextRequest) {
  const session = await getVolunteerSession(request);
  if (!session) return unauthorized();
  if (session.mustChangePassword) {
    return NextResponse.json({ error: "PASSWORD_CHANGE_REQUIRED" }, { status: 403 });
  }
  const id = request.nextUrl.searchParams.get("applicationId");
  if (id === null) return renderDashboard(session.volunteerId);
  const result = await volunteerInterview(session.volunteerId, id);
  return NextResponse.json(result, {
    status: result.status ?? 200,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function PUT(request: NextRequest) {
  const session = await getVolunteerSession(request);
  if (!session) return unauthorized();
  if (session.mustChangePassword) {
    return NextResponse.json({ error: "PASSWORD_CHANGE_REQUIRED" }, { status: 403 });
  }
  const id = request.nextUrl.searchParams.get("applicationId");
  const input = submissionSchema.safeParse(await request.json().catch(() => null));
  if (!id || !input.success) {
    return NextResponse.json({ error: "Check your answers and flag reasons." }, { status: 400 });
  }
  const result = await volunteerInterview(session.volunteerId, id, input.data);
  return NextResponse.json(result, { status: result.status ?? 200 });
}

export async function PATCH(request: NextRequest) {
  const session = await getVolunteerSession(request);
  if (!session) return unauthorized();
  if (session.mustChangePassword) {
    return NextResponse.json({ error: "PASSWORD_CHANGE_REQUIRED" }, { status: 403 });
  }
  const parsed = change.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Check the date and times." }, { status: 400 });
  return renderDashboard(session.volunteerId, parsed.data);
}

export async function DELETE(request: NextRequest) {
  await logoutVolunteer(request);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(VOLUNTEER_COOKIE_NAME, "", { path: "/", maxAge: 0 });
  return response;
}
