import { NextResponse } from "next/server";
import { launchChromeSignIn } from "@/lib/fetcher/fetcherService";

export async function POST() {
  try {
    const result = await launchChromeSignIn();
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Chrome sign-in failed.";
    const status = message.includes("already running") ? 409 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
