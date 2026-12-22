import { NextResponse } from "next/server";
import { getFetchHistory } from "@/lib/fetcher/fetcherService";

export async function GET() {
  try {
    const data = await getFetchHistory(100);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load fetch history.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
