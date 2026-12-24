import { NextResponse } from "next/server";
import { z } from "zod";
import {
  VOLUNTEER_COOKIE_NAME,
  changeVolunteerPassword,
  getVolunteerSession,
  loginVolunteer,
  logoutVolunteer,
} from "@/lib/server/volunteerAuth";

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const changeSchema = z.object({
  newPassword: z.string().min(8).max(128),
});

export async function POST(request: Request) {
  const parsed = loginSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid email and password." }, { status: 400 });
  }
  const result = await loginVolunteer(parsed.data.email, parsed.data.password);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });

  const response = NextResponse.json({ volunteer: result.volunteer });
  response.cookies.set(VOLUNTEER_COOKIE_NAME, result.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(result.expiresAt),
  });
  return response;
}

export async function PATCH(request: Request) {
  const session = await getVolunteerSession(request);
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const parsed = changeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose a password with at least 8 characters." }, { status: 400 });
  }
  const result = await changeVolunteerPassword(session.volunteerId, parsed.data.newPassword);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, mustChangePassword: false });
}

export async function DELETE(request: Request) {
  await logoutVolunteer(request);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(VOLUNTEER_COOKIE_NAME, "", { path: "/", maxAge: 0 });
  return response;
}
