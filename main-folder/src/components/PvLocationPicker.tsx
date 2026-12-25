"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const TAMIL_NADU_CENTER: [number, number] = [10.85, 78.65];

export default function PvLocationPicker({
  lat,
  lng,
  onPick,
}: {
  lat: number | null;
  lng: number | null;
  onPick: (coords: { lat: number; lng: number }) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const onPickRef = useRef(onPick);

  useEffect(() => {
    onPickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;
    const center: [number, number] = lat != null && lng != null ? [lat, lng] : TAMIL_NADU_CENTER;
    const map = L.map(el, { center, zoom: lat != null ? 13 : 7, scrollWheelZoom: false });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 18,
    }).addTo(map);
    map.on("click", (e: L.LeafletMouseEvent) => {
      onPickRef.current({
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
      });
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // Mount map once; marker position updates in the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (lat == null || lng == null) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      return;
    }
    if (!markerRef.current) {
      markerRef.current = L.circleMarker([lat, lng], {
        radius: 8,
        color: "#24211D",
        weight: 2,
        fillColor: "#FFC20E",
        fillOpacity: 1,
      }).addTo(map);
    } else {
      markerRef.current.setLatLng([lat, lng]);
    }
  }, [lat, lng]);

  return (
    <div className="overflow-hidden rounded-[14px] border border-[rgba(38,33,27,0.12)]">
      <div ref={containerRef} className="h-44 w-full bg-[#F3F1EA]" />
      <p className="border-t border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] px-3 py-1.5 font-mono text-[10px] text-[#5C564E] tabular-nums">
        {lat != null && lng != null
          ? `Pinned: ${lat.toFixed(5)}, ${lng.toFixed(5)} · click map to adjust`
          : "Click anywhere on the map to pin your location"}
      </p>
    </div>
  );
}
