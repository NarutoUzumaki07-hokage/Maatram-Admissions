export interface LatLngPoint {
  lat: number;
  lng: number;
}

/** Haversine distance in kilometers, rounded to 0.1 km. */
export function getDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function getNearbyItems<T extends LatLngPoint>(
  origin: LatLngPoint,
  items: T[],
  maxKm = 5.0,
  fallbackCount = 4,
): { withinRadius: Array<{ item: T; dist: number }>; displayList: Array<{ item: T; dist: number }>; usedFallback: boolean } {
  const allSorted = items
    .map((item) => ({
      item,
      dist: getDistanceKm(origin.lat, origin.lng, item.lat, item.lng),
    }))
    .sort((a, b) => a.dist - b.dist);

  const withinRadius = allSorted.filter((entry) => entry.dist <= maxKm);
  const usedFallback = withinRadius.length === 0;
  return {
    withinRadius,
    displayList: usedFallback ? allSorted.slice(0, fallbackCount) : withinRadius,
    usedFallback,
  };
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic point clustered around district urbanCenter (safe mock fallback until real geocoding lands). */
export function deterministicPointInBounds(
  seed: string,
  center: [number, number],
  bounds: [[number, number], [number, number]],
): LatLngPoint {
  const h1 = hashSeed(`${seed}:lat`);
  const h2 = hashSeed(`${seed}:lng`);
  const latSpan = Math.max(0.02, Math.min(0.09, (bounds[1][0] - bounds[0][0]) * 0.28));
  const lngSpan = Math.max(0.02, Math.min(0.09, (bounds[1][1] - bounds[0][1]) * 0.28));
  const rLat = ((h1 % 1000) / 1000 - 0.5) * 2;
  const rLng = ((h2 % 1000) / 1000 - 0.5) * 2;
  const lat = center[0] + rLat * (latSpan * 0.5);
  const lng = center[1] + rLng * (lngSpan * 0.5);
  return {
    lat: Math.round(lat * 100000) / 100000,
    lng: Math.round(lng * 100000) / 100000,
  };
}
