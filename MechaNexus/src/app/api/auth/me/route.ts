import { NextResponse } from "next/server";
import { getCurrentScope } from "@/lib/scope";

export async function GET() {
  const scope = await getCurrentScope();
  if (!scope) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  return NextResponse.json({ scope });
}
