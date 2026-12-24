import { readFileSync } from "node:fs";
import path from "node:path";

type MockDb = {
  applications?: unknown[];
  health?: Record<string, unknown>;
  applicants?: unknown[];
  review?: unknown[];
};

export async function fetchMockResource<T>(
  endpoint: "dashboard" | "applicants" | "review"
): Promise<T | null> {
  // Never bypass PostgreSQL with mock/JSON server data in production.
  if (process.env.NODE_ENV === "production") return null;
  const baseUrl = process.env.MOCK_JSON_SERVER_URL?.trim().replace(/\/+$/, "");
  if (!baseUrl) return null;

  try {
    const res = await fetch(`${baseUrl}/${endpoint}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    });
    if (res.ok) {
      return (await res.json()) as T;
    }
  } catch {
    // shortcut: fall back to mock/db.json on disk if the local JSON server isn't running; unset MOCK_JSON_SERVER_URL for live DB
  }

  try {
    const raw = readFileSync(path.join(process.cwd(), "mock", "db.json"), "utf8");
    const db = JSON.parse(raw) as MockDb;
    if (endpoint === "dashboard") {
      return {
        applications: db.applications ?? [],
        health: { ...(db.health ?? {}), checked_at: new Date().toISOString() },
      } as T;
    }
    return (db[endpoint] ?? []) as T;
  } catch {
    return null;
  }
}
