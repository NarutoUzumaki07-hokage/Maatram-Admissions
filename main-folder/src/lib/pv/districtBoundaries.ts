import type { GeoJsonObject } from "geojson";
import rawMeta from "./districtBoundaryMeta.json";

export interface DistrictBoundaryMeta {
  name: string;
  center: [number, number];
  urbanCenter: [number, number];
  urbanBounds: [[number, number], [number, number]];
  maxBounds: [[number, number], [number, number]];
}

export const DISTRICT_BOUNDARIES = rawMeta as unknown as Record<string, DistrictBoundaryMeta>;

const DISTRICT_ALIAS: Record<string, string> = {
  kancheepuram: "Kanchipuram",
  kanniyakumari: "Kanyakumari",
  trichy: "Tiruchirappalli",
  tuticorin: "Thoothukudi",
  villupuram: "Viluppuram",
  sivagangai: "Sivaganga",
  thiruvallur: "Tiruvallur",
  thiruvannamalai: "Tiruvannamalai",
  thiruvarur: "Tiruvarur",
};

const LOWER_KEY_MAP = new Map(
  Object.keys(DISTRICT_BOUNDARIES).map((key) => [key.toLowerCase(), key]),
);

const boundaryGeoCache = new Map<string, GeoJsonObject>();

export function resolveBoundaryDistrictName(rawName: string | null | undefined): string {
  const clean = (rawName ?? "").trim();
  if (!clean) return "Chennai";
  const lower = clean.toLowerCase();
  if (DISTRICT_ALIAS[lower]) return DISTRICT_ALIAS[lower];
  return LOWER_KEY_MAP.get(lower) ?? clean;
}

export function getDistrictBoundary(districtName: string): DistrictBoundaryMeta | null {
  const key = resolveBoundaryDistrictName(districtName);
  return DISTRICT_BOUNDARIES[key] ?? null;
}

export function getAllBoundaryDistrictNames(): string[] {
  return Object.keys(DISTRICT_BOUNDARIES).sort((a, b) => a.localeCompare(b));
}

/** Lazily loads and caches a single district's GeoJSON polygon from /public/boundaries. */
export async function fetchDistrictGeoJson(
  districtName: string,
  signal?: AbortSignal,
): Promise<GeoJsonObject | null> {
  const key = resolveBoundaryDistrictName(districtName);
  const cached = boundaryGeoCache.get(key);
  if (cached) return cached;

  const res = await fetch(`/boundaries/${encodeURIComponent(key)}.json`, { signal });
  if (!res.ok) return null;

  const data = (await res.json()) as GeoJsonObject;
  boundaryGeoCache.set(key, data);
  return data;
}
