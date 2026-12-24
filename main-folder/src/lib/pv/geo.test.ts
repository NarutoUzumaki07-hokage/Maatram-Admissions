import test from "node:test";
import assert from "node:assert/strict";
import { deterministicPointInBounds, getDistanceKm, getNearbyItems } from "./geo.ts";

test("getDistanceKm computes accurate Haversine distance rounded to 0.1 km", () => {
  assert.equal(getDistanceKm(13.0827, 80.2707, 13.0827, 80.2707), 0);
  const chennaiToGuindy = getDistanceKm(13.0827, 80.2707, 13.0067, 80.2206);
  assert.ok(chennaiToGuindy >= 9.5 && chennaiToGuindy <= 10.5, `unexpected dist ${chennaiToGuindy}`);
});

test("getNearbyItems returns items within radius and falls back to closest N when empty", () => {
  const origin = { lat: 13.05, lng: 80.22 };
  const close = { id: "c", lat: 13.06, lng: 80.23 };
  const far1 = { id: "f1", lat: 13.2, lng: 80.22 };
  const far2 = { id: "f2", lat: 13.4, lng: 80.22 };

  const hit = getNearbyItems(origin, [far2, close, far1], 5.0, 2);
  assert.equal(hit.usedFallback, false);
  assert.deepEqual(hit.withinRadius.map((e) => e.item.id), ["c"]);

  const fallback = getNearbyItems(origin, [far2, far1], 5.0, 1);
  assert.equal(fallback.usedFallback, true);
  assert.deepEqual(fallback.displayList.map((e) => e.item.id), ["f1"]);
});

test("deterministicPointInBounds is stable and stays inside district bounds", () => {
  const center: [number, number] = [13.055, 80.225];
  const bounds: [[number, number], [number, number]] = [[12.965, 80.14], [13.155, 80.29]];
  const p1 = deterministicPointInBounds("app-1", center, bounds);
  const p2 = deterministicPointInBounds("app-1", center, bounds);
  assert.deepEqual(p1, p2);
  assert.ok(p1.lat >= bounds[0][0] && p1.lat <= bounds[1][0]);
  assert.ok(p1.lng >= bounds[0][1] && p1.lng <= bounds[1][1]);
});
