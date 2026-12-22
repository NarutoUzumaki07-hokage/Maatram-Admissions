import { NextResponse } from "next/server";
import { getFetcherDashboardData } from "@/lib/fetcher/fetcherService";

export async function GET() {
  try {
    const data = await getFetcherDashboardData();
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load Fetcher status.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
