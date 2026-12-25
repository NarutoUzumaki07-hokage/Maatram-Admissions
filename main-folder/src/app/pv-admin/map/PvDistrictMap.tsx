"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import {
  MapContainer,
  Marker,
  Polyline,
  Tooltip,
  useMap,
  useMapEvents,
} from "react-leaflet";
import L from "leaflet";
import type { GeoJsonObject } from "geojson";
import {
  Check,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  FileText,
  Flag,
  Maximize2,
  Phone,
  Route,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { StudentAvatar } from "@/app/tv-admin/StudentAvatar";
import {
  fetchDistrictGeoJson,
  getDistrictBoundary,
  type DistrictBoundaryMeta,
} from "@/lib/pv/districtBoundaries";
import { getDistanceKm, getNearbyItems } from "@/lib/pv/geo";

export interface MapStudent {
  id: string;
  name: string;
  gender: "boy" | "girl" | "neutral";
  mobile: string;
  district: string;
  status: "pending" | "assigned" | "completed" | "selected";
  volunteerId: string;
  flagCount: number;
  stream: string | null;
  marks: number | null;
  maxMarks: number;
  annualIncome: number | null;
  lat: number;
  lng: number;
}

export interface MapVolunteer {
  id: string;
  name: string;
  phone: string;
  district: string;
  pvCount: number;
  assignedCount: number;
  lat: number;
  lng: number;
}

type ZoomTier = "compact" | "medium" | "large";

const PROXIMITY_ZOOM_THRESHOLD = 12.25;
const iconCache = new Map<string, L.DivIcon>();

function getCachedIcon(key: string, create: () => L.DivIcon): L.DivIcon {
  let icon = iconCache.get(key);
  if (!icon) {
    icon = create();
    iconCache.set(key, icon);
  }
  return icon;
}

function getZoomTier(zoom: number): ZoomTier {
  if (zoom < 11.4) return "compact";
  if (zoom < 13.0) return "medium";
  return "large";
}

function getStudentIcon(
  gender: MapStudent["gender"],
  status: MapStudent["status"],
  isSelected: boolean,
  tier: ZoomTier,
  opacity: number,
) {
  return getCachedIcon(`pv-s3-${gender}-${status}-${isSelected}-${tier}-${opacity}`, () => {
    const effective: ZoomTier = isSelected && tier === "compact" ? "medium" : tier;
    const isGirl = gender === "girl";
    const accent = isGirl ? "#EC4899" : gender === "boy" ? "#2563EB" : "#94846D";
    const bg = isGirl ? "#FFF0F7" : gender === "boy" ? "#EFF6FF" : "#F7F4EE";
    const stageRing =
      status === "selected"
        ? "0 0 0 2.5px #5A8F6B"
        : status === "completed"
          ? "0 0 0 2px #8474B4"
          : status === "assigned"
            ? "0 0 0 2px #FFC20E"
            : "";
    const ring = isSelected
      ? "0 0 0 2px #FFFFFF, 0 0 0 4.5px #1F4430"
      : stageRing || "0 1px 4px rgba(38,33,27,0.2)";

    const starBadge =
      status === "selected"
        ? `<span style="position:absolute;top:-5px;right:-5px;width:13px;height:13px;border-radius:9999px;background:#1F4430;color:#EEF7F1;border:1.5px solid #FFFFFF;font-size:8px;line-height:10px;text-align:center;font-weight:700;">★</span>`
        : "";

    if (effective === "compact") {
      const size = isSelected ? 16 : 12;
      return L.divIcon({
        className: "pv-map-marker",
        html: `<div style="position:relative;width:${size}px;height:${size}px;background:${accent};border:2px solid #FFFFFF;border-radius:9999px;box-shadow:${ring};opacity:${opacity};cursor:pointer;">${starBadge}</div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });
    }

    const size = effective === "large" ? (isSelected ? 36 : 30) : isSelected ? 28 : 24;
    const svg = isGirl
      ? `<svg viewBox="0 0 24 24" width="${size - 6}" height="${size - 6}" aria-hidden="true">
          <path d="M6.2 13.8C5.8 8.2 8 4 12 4s6.2 4.2 5.8 9.8l-1.6.9H7.8z" fill="#3B2F2F"/>
          <circle cx="12" cy="9.8" r="3.4" fill="#FDE68A" stroke="#3B2F2F" stroke-width="1"/>
          <path d="M5.5 21c.7-3.7 3.1-5.6 6.5-5.6s5.8 1.9 6.5 5.6z" fill="${accent}" stroke="#FFFFFF" stroke-width="1.1" stroke-linejoin="round"/>
        </svg>`
      : `<svg viewBox="0 0 24 24" width="${size - 6}" height="${size - 6}" aria-hidden="true">
          <path d="M7.6 9c0-2.9 1.9-4.7 4.4-4.7s4.4 1.8 4.4 4.7v.6H7.6z" fill="#1F2937"/>
          <circle cx="12" cy="10" r="3.4" fill="#FDE68A" stroke="#1F2937" stroke-width="1"/>
          <path d="M5.5 21c.7-3.7 3.1-5.6 6.5-5.6s5.8 1.9 6.5 5.6z" fill="${accent}" stroke="#FFFFFF" stroke-width="1.1" stroke-linejoin="round"/>
        </svg>`;

    return L.divIcon({
      className: "pv-map-marker",
      html: `<div style="position:relative;width:${size}px;height:${size}px;background:${bg};border:2px solid ${accent};border-radius:10px;box-shadow:${ring};opacity:${opacity};display:flex;align-items:center;justify-content:center;cursor:pointer;">${svg}${starBadge}</div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
  });
}

function getVolunteerIcon(isSelected: boolean, tier: ZoomTier, opacity: number) {
  return getCachedIcon(`pv-v-${isSelected}-${tier}-${opacity}`, () => {
    const effective: ZoomTier = isSelected && tier === "compact" ? "medium" : tier;
    const ring = isSelected
      ? "0 0 0 2px #FFFFFF, 0 0 0 4.5px #1F4430"
      : "0 1px 4px rgba(38,33,27,0.24)";

    if (effective === "compact") {
      const size = isSelected ? 18 : 15;
      return L.divIcon({
        className: "pv-map-marker",
        html: `<div style="width:${size}px;height:${size}px;background:#FFC20E;border:1.5px solid #24211D;border-radius:9999px;box-shadow:${ring};opacity:${opacity};display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:8px;font-weight:700;color:#24211D;line-height:1;">V</div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });
    }

    const size = effective === "large" ? (isSelected ? 34 : 28) : isSelected ? 26 : 22;
    const fontSize = effective === "large" ? 13 : 11;
    return L.divIcon({
      className: "pv-map-marker",
      html: `<div style="width:${size}px;height:${size}px;background:#FFC20E;border:1.5px solid #24211D;border-radius:9999px;box-shadow:${ring};opacity:${opacity};display:flex;align-items:center;justify-content:center;cursor:pointer;font-weight:700;font-size:${fontSize}px;color:#24211D;line-height:1;">V</div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
  });
}

function isMapAlive(map: L.Map): boolean {
  try {
    const internal = map as unknown as {
      _loaded?: boolean;
      _mapPane?: HTMLElement | null;
      _panes?: {
        tilePane?: HTMLElement | null;
        overlayPane?: HTMLElement | null;
        markerPane?: HTMLElement | null;
        tooltipPane?: HTMLElement | null;
      };
      _container?: HTMLElement | null;
    };
    return Boolean(
      internal._loaded &&
        internal._mapPane &&
        internal._panes?.tilePane &&
        internal._panes?.overlayPane &&
        internal._panes?.markerPane &&
        internal._panes?.tooltipPane &&
        internal._container?.isConnected,
    );
  } catch {
    return false;
  }
}

function MapOverlaysGate({ children }: { children: React.ReactNode }) {
  const map = useMap();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    let rafId = 0;
    const markReady = () => {
      if (active && isMapAlive(map)) setReady(true);
    };
    map.whenReady(() => {
      // Wait one frame so React 19 Strict Mode unmount completes before overlays attach.
      rafId = requestAnimationFrame(markReady);
    });
    return () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      setReady(false);
    };
  }, [map]);

  return ready ? <>{children}</> : null;
}

function SafeTileLayer() {
  const map = useMap();
  useEffect(() => {
    if (!isMapAlive(map)) return;
    const layer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    });
    layer.addTo(map);
    return () => {
      if (isMapAlive(map) && map.hasLayer(layer)) map.removeLayer(layer);
    };
  }, [map]);
  return null;
}

function DistrictBoundaryLayer({ data }: { data: GeoJsonObject }) {
  const map = useMap();
  useEffect(() => {
    if (!isMapAlive(map)) return;
    const layer = L.geoJSON(data, {
      style: () => ({
        color: "#24211D",
        weight: 2,
        dashArray: "5, 5",
        fillColor: "#5A8F6B",
        fillOpacity: 0.08,
        lineCap: "round",
        lineJoin: "round",
      }),
    });
    layer.addTo(map);
    return () => {
      if (isMapAlive(map) && map.hasLayer(layer)) map.removeLayer(layer);
    };
  }, [map, data]);
  return null;
}

function MapController({
  district,
  boundary,
  students,
  volunteers,
  selectedStudent,
  selectedVolunteer,
  panelOpen,
  recenterTrigger,
  fitPolygonTrigger,
  onZoomChange,
  onClearFocus,
}: {
  district: string;
  boundary: DistrictBoundaryMeta | null;
  students: MapStudent[];
  volunteers: MapVolunteer[];
  selectedStudent: MapStudent | null;
  selectedVolunteer: MapVolunteer | null;
  panelOpen: boolean;
  recenterTrigger: number;
  fitPolygonTrigger: number;
  onZoomChange: (z: number) => void;
  onClearFocus: () => void;
}) {
  const map = useMapEvents({
    zoomend() {
      onZoomChange(map.getZoom());
    },
    click() {
      onClearFocus();
    },
  });

  const { clusterBounds, polygonBounds, maxBounds } = useMemo(() => {
    const pts: L.LatLngExpression[] = [];
    if (boundary) pts.push(boundary.urbanCenter);
    for (const s of students) pts.push([s.lat, s.lng]);
    for (const v of volunteers) pts.push([v.lat, v.lng]);
    const fallbackCenter: L.LatLngExpression = boundary?.urbanCenter ?? [13.055, 80.225];
    const cBounds =
      pts.length > 0
        ? L.latLngBounds(pts).pad(0.14)
        : L.latLngBounds(fallbackCenter, fallbackCenter).pad(0.1);

    if (boundary) {
      return {
        clusterBounds: cBounds,
        polygonBounds: L.latLngBounds(boundary.urbanBounds[0], boundary.urbanBounds[1]),
        maxBounds: L.latLngBounds(boundary.maxBounds[0], boundary.maxBounds[1]),
      };
    }

    return {
      clusterBounds: cBounds,
      polygonBounds: cBounds.pad(0.2),
      maxBounds: cBounds.pad(0.5),
    };
  }, [boundary, students, volunteers]);

  useEffect(() => {
    const container = map.getContainer();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let active = true;
    const safeInvalidate = () => {
      if (active && isMapAlive(map)) map.invalidateSize({ animate: false });
    };
    const observer = new ResizeObserver(() => {
      safeInvalidate();
      if (timer) clearTimeout(timer);
      timer = setTimeout(safeInvalidate, 120);
    });
    observer.observe(container);
    return () => {
      active = false;
      observer.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, [map]);

  // Default to full district polygon view on open / district switch, preventing extreme zoom-out on huge rural districts.
  useEffect(() => {
    if (!isMapAlive(map)) return;
    map.invalidateSize({ animate: false });
    map.setMaxBounds(maxBounds);
    const polyZoom = map.getBoundsZoom(polygonBounds, false, L.point(18, 18));
    map.setMinZoom(Math.max(9.25, polyZoom - 0.5));
    const targetZoom = Math.min(13, Math.max(9.75, polyZoom));
    map.setView(polygonBounds.getCenter(), targetZoom, { animate: false });
    onZoomChange(map.getZoom());
  }, [district, polygonBounds, maxBounds, map, onZoomChange]);

  const prevRecenterRef = useRef(recenterTrigger);
  const prevPolygonRef = useRef(fitPolygonTrigger);
  const prevPanelOpenRef = useRef(panelOpen);

  useEffect(() => {
    const shouldRecenter = recenterTrigger !== prevRecenterRef.current;
    const shouldFitPoly = fitPolygonTrigger !== prevPolygonRef.current;
    const panelClosed = prevPanelOpenRef.current && !panelOpen;
    prevRecenterRef.current = recenterTrigger;
    prevPolygonRef.current = fitPolygonTrigger;
    prevPanelOpenRef.current = panelOpen;

    let active = true;
    const timer = setTimeout(() => {
      if (!active || !isMapAlive(map)) return;
      map.invalidateSize({ animate: false });

      if (shouldFitPoly) {
        map.flyToBounds(polygonBounds, { duration: 0.45, padding: [36, 36], maxZoom: 13 });
        return;
      }

      if (shouldRecenter) {
        map.flyToBounds(clusterBounds, {
          duration: 0.45,
          padding: [40, 40],
          maxZoom: panelOpen ? 13.75 : 14.5,
        });
        return;
      }

      if (selectedVolunteer && selectedStudent) {
        const pairBounds = L.latLngBounds(
          [selectedVolunteer.lat, selectedVolunteer.lng],
          [selectedStudent.lat, selectedStudent.lng],
        );
        map.flyToBounds(pairBounds, { padding: [64, 64], maxZoom: 14.5, duration: 0.45 });
        return;
      }

      if (selectedVolunteer) {
        map.flyTo([selectedVolunteer.lat, selectedVolunteer.lng], 13.25, { duration: 0.45 });
        return;
      }

      if (selectedStudent && !panelOpen) {
        map.flyTo([selectedStudent.lat, selectedStudent.lng], Math.max(map.getZoom(), 12.75), {
          duration: 0.45,
        });
        return;
      }

      if (panelClosed) {
        // Returning from 70% to 100% map smoothly re-frames the full district view.
        map.flyToBounds(polygonBounds, { duration: 0.45, padding: [36, 36], maxZoom: 13 });
      }
    }, 90);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    panelOpen,
    selectedVolunteer,
    selectedStudent,
    recenterTrigger,
    fitPolygonTrigger,
    clusterBounds,
    polygonBounds,
    map,
  ]);

  return null;
}

export default function PvDistrictMap({
  district,
  students,
  volunteers,
  selectedStudentId,
  selectedVolunteerId,
  panelOpen,
  topLeftSlot,
  onSelectStudent,
  onSelectVolunteer,
  onOpenStudentDetails,
  onToggleSelectedStatus,
  onClearSelection,
}: {
  district: string;
  students: MapStudent[];
  volunteers: MapVolunteer[];
  selectedStudentId: string | null;
  selectedVolunteerId: string | null;
  panelOpen: boolean;
  topLeftSlot?: React.ReactNode;
  onSelectStudent: (id: string | null) => void;
  onSelectVolunteer: (id: string | null) => void;
  onOpenStudentDetails: (id: string) => void;
  onToggleSelectedStatus?: (id: string) => void;
  onClearSelection: () => void;
}) {
  const [recenterCount, setRecenterCount] = useState(0);
  const [fitPolygonCount, setFitPolygonCount] = useState(0);
  const [isDimmed, setIsDimmed] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);
  const [showDefaultLines, setShowDefaultLines] = useState(true);
  const [stageFilter, setStageFilter] = useState<"all" | MapStudent["status"]>("all");
  const [currentZoom, setCurrentZoom] = useState(10);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [loadedBoundary, setLoadedBoundary] = useState<{
    name: string;
    data: GeoJsonObject | null;
  } | null>(null);

  const boundary = useMemo(() => getDistrictBoundary(district), [district]);

  useEffect(() => {
    const controller = new AbortController();
    fetchDistrictGeoJson(district, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setLoadedBoundary({ name: district, data });
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [district]);

  const districtGeoJson = loadedBoundary?.name === district ? loadedBoundary.data : null;

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) ?? null,
    [students, selectedStudentId],
  );
  const selectedVolunteer = useMemo(
    () => volunteers.find((v) => v.id === selectedVolunteerId) ?? null,
    [volunteers, selectedVolunteerId],
  );

  const pairDistanceKm = useMemo(() => {
    if (!selectedVolunteer || !selectedStudent) return null;
    return getDistanceKm(
      selectedVolunteer.lat,
      selectedVolunteer.lng,
      selectedStudent.lat,
      selectedStudent.lng,
    );
  }, [selectedVolunteer, selectedStudent]);

  const initialMaxBounds = useMemo(() => {
    if (boundary) return L.latLngBounds(boundary.maxBounds[0], boundary.maxBounds[1]);
    return L.latLngBounds([12.8, 80.0], [13.3, 80.4]);
  }, [boundary]);

  const connections = useMemo(() => {
    if (selectedVolunteer && selectedStudent) {
      const dist = getDistanceKm(
        selectedVolunteer.lat,
        selectedVolunteer.lng,
        selectedStudent.lat,
        selectedStudent.lng,
      );
      return [
        {
          id: `pair-${selectedVolunteer.id}-${selectedStudent.id}`,
          from: [selectedVolunteer.lat, selectedVolunteer.lng] as [number, number],
          to: [selectedStudent.lat, selectedStudent.lng] as [number, number],
          dist,
          color: dist <= 5 ? "#15803D" : "#C2410C",
          isPair: true,
        },
      ];
    }

    if (selectedVolunteer) {
      const { displayList } = getNearbyItems(selectedVolunteer, students, 5.0, 3);
      return displayList.slice(0, 3).map(({ item, dist }) => ({
        id: `vol-${selectedVolunteer.id}-${item.id}`,
        from: [selectedVolunteer.lat, selectedVolunteer.lng] as [number, number],
        to: [item.lat, item.lng] as [number, number],
        dist,
        color: dist <= 5 ? "#15803D" : "#C2410C",
        isPair: false,
      }));
    }

    if (!showDefaultLines || volunteers.length === 0 || students.length === 0) return [];

    return volunteers.flatMap((v) => {
      const { withinRadius } = getNearbyItems(v, students, 5.0, 1);
      const nearest = withinRadius[0];
      if (!nearest) return [];
      return [
        {
          id: `def-${v.id}-${nearest.item.id}`,
          from: [v.lat, v.lng] as [number, number],
          to: [nearest.item.lat, nearest.item.lng] as [number, number],
          dist: nearest.dist,
          color: "#15803D",
          isPair: false,
        },
      ];
    });
  }, [students, volunteers, selectedStudent, selectedVolunteer, showDefaultLines]);

  const zoomTier = getZoomTier(currentZoom);
  const markerOpacity = isDimmed ? 0.2 : 1;
  const showLines =
    currentZoom >= PROXIMITY_ZOOM_THRESHOLD || Boolean(selectedVolunteer || selectedStudent);

  function copyStudentPhone(mobile: string) {
    if (!mobile) return;
    navigator.clipboard?.writeText(mobile).catch(() => {});
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 1500);
  }

  const containerWrapRef = useRef<HTMLDivElement>(null);
  const [mapReady, setMapReady] = useState(false);
  const mapInstanceKey = useId();

  useEffect(() => {
    const wrap = containerWrapRef.current;
    const clearStaleIds = () => {
      wrap?.querySelectorAll<HTMLElement & { _leaflet_id?: number }>(".leaflet-container").forEach((el) => {
        delete el._leaflet_id;
      });
    };
    clearStaleIds();
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setMapReady(true);
    });
    return () => {
      cancelled = true;
      setMapReady(false);
      clearStaleIds();
    };
  }, []);

  return (
    <div ref={containerWrapRef} className="relative h-full w-full overflow-hidden rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3]">
      {/* Floating top-left controls (DistrictPicker lives above Leaflet at z-[1200]) */}
      {topLeftSlot && (
        <div className="absolute left-3 top-3 z-[1200] max-w-[calc(100%-24px)]">
          {topLeftSlot}
        </div>
      )}

      {/* Editorial Legend + Stage Filter Pills (Top-right) */}
      <div className="absolute right-3 top-3 z-[900] hidden flex-col items-end gap-1.5 md:flex">
        <div className="flex items-center gap-2.5 rounded-full border border-[rgba(38,33,27,0.12)] bg-[#FAF8F3]/95 px-3.5 py-2 backdrop-blur-sm">
          <span className="font-mono text-[10px] font-semibold text-[#5C564E] tabular-nums">
            {panelOpen ? "70%" : "100%"} · {currentZoom.toFixed(1)}×
          </span>
          <span aria-hidden="true" className="h-3.5 w-px bg-[rgba(38,33,27,0.14)]" />
          <div className="flex shrink-0 items-center gap-2.5 text-[11px] font-medium text-[#5C564E]">
            <span className="inline-flex items-center gap-1" title="Boy student">
              <i className="size-2.5 rounded-[3px] border border-[#2563EB] bg-[#EFF6FF]" />
              Boy
            </span>
            <span className="inline-flex items-center gap-1" title="Girl student">
              <i className="size-2.5 rounded-[3px] border border-[#EC4899] bg-[#FFF0F7]" />
              Girl
            </span>
            <span className="inline-flex items-center gap-1" title="PV Volunteer">
              <i className="grid size-4 place-items-center rounded-full border border-[#24211D] bg-[#FFC20E] font-mono text-[9px] font-bold text-[#24211D]">
                V
              </i>
              Vol
            </span>
            <span className="inline-flex items-center gap-1" title="Selected scholar">
              <i className="grid size-3.5 place-items-center rounded-full bg-[#1F4430] text-[8px] font-bold text-[#EEF7F1]">
                ★
              </i>
              Selected
            </span>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Filter map pins by stage"
          className="inline-flex items-center gap-0.5 rounded-full border border-[rgba(38,33,27,0.1)] bg-[#FAF8F3]/95 p-0.5 text-[10px] backdrop-blur-sm"
        >
          {(
            [
              { id: "all", label: "All" },
              { id: "pending", label: "TV Verified" },
              { id: "assigned", label: "Assigned" },
              { id: "completed", label: "PV Done" },
              { id: "selected", label: "Selected" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={stageFilter === item.id}
              onClick={() => setStageFilter(item.id)}
              className={`rounded-full px-2.5 py-1 font-medium cursor-pointer motion-safe:transition-colors ${
                stageFilter === item.id
                  ? "bg-[#24211D] text-[#FFC20E]"
                  : "text-[#5C564E] hover:text-[#24211D]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* FLOATING BOTTOM-LEFT STUDENT INSPECTOR CARD (same pattern as osm-map-app, Paper Flat pastel style) */}
      {selectedStudent && (
        <div
          className={`absolute bottom-3.5 left-3.5 z-[1050] w-[300px] max-w-[calc(100%-76px)] rounded-[20px] border p-3.5 shadow-md ${
            selectedStudent.gender === "girl"
              ? "border-[#E7C5D3] bg-[#FCF1F5]/98"
              : "border-[#C8D8EB] bg-[#F2F7FD]/98"
          }`}
        >
          <div className="flex items-start justify-between gap-2 border-b border-black/10 pb-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <StudentAvatar gender={selectedStudent.gender} className="h-11 w-9 shrink-0" />
              <div className="min-w-0">
                <h3 className="truncate font-serif text-[16px] font-semibold leading-tight text-[#24211D]">
                  {selectedStudent.name}
                </h3>
                <button
                  type="button"
                  onClick={() => copyStudentPhone(selectedStudent.mobile)}
                  className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#5C564E] tabular-nums cursor-pointer hover:text-[#24211D]"
                >
                  <Phone size={10} aria-hidden="true" />
                  {selectedStudent.mobile || "No contact"}
                  {copiedPhone ? (
                    <Check size={10} className="text-[#1F4430]" />
                  ) : (
                    <Copy size={9} className="opacity-60" />
                  )}
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectStudent(null)}
              aria-label="Close student card"
              title="Close student card (keeps volunteer open)"
              className="grid size-7 shrink-0 place-items-center rounded-full border border-black/10 bg-white/85 text-[#24211D] hover:bg-white cursor-pointer"
            >
              <X size={13} />
            </button>
          </div>

          {selectedVolunteer && pairDistanceKm !== null && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-full bg-[#24211D] px-3 py-1 text-[11px] text-[#FDFCF9]">
              <span className="truncate font-medium">{selectedVolunteer.name}</span>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                  pairDistanceKm <= 5
                    ? "bg-[#DCEEE2] text-[#1F4430]"
                    : "bg-[#F3CFC1] text-[#6E2E1C]"
                }`}
              >
                {pairDistanceKm} km
              </span>
            </div>
          )}

          <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[11px]">
            <div className="rounded-[12px] border border-black/[0.06] bg-white/85 px-2.5 py-1.5">
              <span className="block text-[9px] text-[#6B655D]">12th Marks</span>
              <strong className="font-mono text-[#24211D] tabular-nums">
                {selectedStudent.marks ?? "—"} / {selectedStudent.maxMarks}
              </strong>
            </div>
            <div className="rounded-[12px] border border-black/[0.06] bg-white/85 px-2.5 py-1.5">
              <span className="block text-[9px] text-[#6B655D]">Stream · Status</span>
              <strong className="capitalize text-[#24211D]">
                {selectedStudent.stream || "—"} · {selectedStudent.status}
              </strong>
            </div>
            <div
              className={`rounded-[12px] border px-2.5 py-1.5 ${
                selectedStudent.annualIncome != null && selectedStudent.annualIncome > 100000
                  ? "border-[#E4B6A4] bg-[#FDF1EB]"
                  : "border-black/[0.06] bg-white/85"
              }`}
            >
              <span className="block text-[9px] text-[#6B655D]">Annual Income</span>
              <strong
                className={`font-mono tabular-nums ${
                  selectedStudent.annualIncome != null && selectedStudent.annualIncome > 100000
                    ? "text-[#6E2E1C]"
                    : "text-[#1F4430]"
                }`}
              >
                {selectedStudent.annualIncome != null
                  ? `₹${selectedStudent.annualIncome.toLocaleString("en-IN")}`
                  : "Not recorded"}
              </strong>
            </div>
            <div className="rounded-[12px] border border-black/[0.06] bg-white/85 px-2.5 py-1.5">
              <span className="block text-[9px] text-[#6B655D]">TV Flags</span>
              <strong className="inline-flex items-center gap-1 font-mono text-[#4F3700] tabular-nums">
                <Flag size={10} aria-hidden="true" />
                {selectedStudent.flagCount}
              </strong>
            </div>
          </div>

          <div className="mt-2.5 flex items-center gap-1.5">
            {onToggleSelectedStatus && (
              <button
                type="button"
                onClick={() => onToggleSelectedStatus(selectedStudent.id)}
                className={`flex-1 rounded-full border px-2.5 py-2 text-[11px] font-semibold cursor-pointer motion-safe:transition-colors ${
                  selectedStudent.status === "selected"
                    ? "border-[#B2CCB9] bg-[#EEF7F1] text-[#1F4430] hover:bg-[#DCEEE2]"
                    : "border-[rgba(38,33,27,0.14)] bg-white text-[#24211D] hover:bg-[#EEF7F1]"
                }`}
              >
                {selectedStudent.status === "selected" ? "★ Selected" : "Select Scholar"}
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenStudentDetails(selectedStudent.id)}
              className="flex flex-1 items-center justify-center gap-1 rounded-full bg-[#FFC20E] px-2.5 py-2 text-[11px] font-semibold text-[#24211D] hover:bg-[#EAB000] cursor-pointer"
            >
              <FileText size={12} aria-hidden="true" />
              Checklist &amp; Docs
            </button>
          </div>
        </div>
      )}

      {/* Editorial Map Controls FAB with crisp hover name labels */}
      <div className="absolute bottom-6 right-3.5 z-[1050] flex flex-col-reverse items-end gap-2">
        <div className="group relative flex items-center">
          <span className="pointer-events-none mr-2 whitespace-nowrap rounded-full border border-[rgba(38,33,27,0.12)] bg-[#24211D] px-2.5 py-1 font-sans text-[11px] font-medium text-[#FFC20E] opacity-0 transition-opacity duration-150 group-hover:opacity-100">
            {fabOpen ? "Close Tools" : "Map Tools"}
          </span>
          <button
            type="button"
            onClick={() => setFabOpen((v) => !v)}
            aria-label="Map tools menu"
            aria-expanded={fabOpen}
            className={`grid size-10 place-items-center rounded-full border shadow-sm cursor-pointer motion-safe:transition-colors ${
              fabOpen
                ? "border-[#24211D] bg-[#24211D] text-[#FFC20E]"
                : "border-[rgba(38,33,27,0.16)] bg-[#FFC20E] text-[#24211D] hover:bg-[#EAB000]"
            }`}
          >
            {fabOpen ? <X size={16} /> : <SlidersHorizontal size={16} />}
          </button>
        </div>

        {fabOpen && (
          <div className="flex flex-col items-end gap-1.5">
            {(
              [
                {
                  key: "cluster",
                  label: "Focus Active Cluster",
                  Icon: Crosshair,
                  active: false,
                  onClick: () => {
                    onClearSelection();
                    setRecenterCount((c) => c + 1);
                  },
                },
                {
                  key: "bounds",
                  label: "Full District Bounds",
                  Icon: Maximize2,
                  active: false,
                  onClick: () => {
                    onClearSelection();
                    setFitPolygonCount((c) => c + 1);
                  },
                },
                {
                  key: "ghost",
                  label: isDimmed ? "Restore Pins" : "Ghost Pins",
                  Icon: isDimmed ? EyeOff : Eye,
                  active: isDimmed,
                  onClick: () => setIsDimmed((v) => !v),
                },
                {
                  key: "lines",
                  label: showDefaultLines ? "Hide Distance Lines" : "Show Distance Lines",
                  Icon: Route,
                  active: showDefaultLines,
                  onClick: () => setShowDefaultLines((v) => !v),
                },
              ] as const
            ).map(({ key, label, Icon, active, onClick }) => (
              <div key={key} className="group flex items-center">
                <span className="pointer-events-none mr-2 whitespace-nowrap rounded-full border border-[rgba(38,33,27,0.12)] bg-[#24211D] px-2.5 py-1 text-[11px] font-medium text-[#FDFCF9] opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                  {label}
                </span>
                <button
                  type="button"
                  onClick={onClick}
                  aria-label={label}
                  className={`grid size-9 place-items-center rounded-full border shadow-sm cursor-pointer motion-safe:transition-colors ${
                    key === "ghost" && active
                      ? "border-[#E4B6A4] bg-[#FDF1EB] text-[#6E2E1C]"
                      : key === "lines" && active
                        ? "border-[#72A481] bg-[#DCEEE2] text-[#1F4430]"
                        : "border-[rgba(38,33,27,0.14)] bg-[#FAF8F3] text-[#24211D] hover:bg-[#DCEEE2]"
                  }`}
                >
                  <Icon size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {mapReady && (
      <MapContainer
        key={mapInstanceKey}
        center={boundary?.urbanCenter ?? [13.055, 80.225]}
        zoom={10}
        minZoom={8}
        maxZoom={17}
        maxBounds={initialMaxBounds}
        maxBoundsViscosity={1.0}
        wheelPxPerZoomLevel={160}
        wheelDebounceTime={80}
        zoomSnap={0.25}
        scrollWheelZoom
        zoomControl={false}
        className="h-full w-full z-0"
      >
        <MapController
          district={district}
          boundary={boundary}
          students={students}
          volunteers={volunteers}
          selectedStudent={selectedStudent}
          selectedVolunteer={selectedVolunteer}
          panelOpen={panelOpen}
          recenterTrigger={recenterCount}
          fitPolygonTrigger={fitPolygonCount}
          onZoomChange={setCurrentZoom}
          onClearFocus={onClearSelection}
        />

        <SafeTileLayer />

        <MapOverlaysGate>
          {districtGeoJson && (
            <DistrictBoundaryLayer key={`boundary-${district}`} data={districtGeoJson} />
          )}

        {showLines &&
          connections.map((conn) => {
            // Bias label slightly toward the student end (60%) so lines near the volunteer never cloud together.
            const labelLat = conn.from[0] * 0.4 + conn.to[0] * 0.6;
            const labelLng = conn.from[1] * 0.4 + conn.to[1] * 0.6;
            return (
              <Polyline
                key={conn.id}
                positions={[conn.from, conn.to]}
                pathOptions={{
                  color: conn.isPair ? "#18181B" : conn.color,
                  weight: conn.isPair ? 4.5 : 3.5,
                  opacity: isDimmed ? 0.1 : conn.isPair ? 0.96 : 0.9,
                  dashArray: conn.dist > 5 && !conn.isPair ? "6, 5" : undefined,
                }}
              >
                {!isDimmed && (
                  <Tooltip
                    position={[labelLat, labelLng]}
                    permanent
                    direction="center"
                    className="pv-clean-tooltip"
                  >
                    <span
                      style={{
                        display: "inline-block",
                        backgroundColor: conn.isPair ? "#18181B" : conn.color,
                        color: conn.isPair ? "#FFC20E" : "#FFFFFF",
                        border: "1.5px solid #FFFFFF",
                        borderRadius: "9999px",
                        padding: "1px 6px",
                        fontFamily: "var(--font-geist-mono), monospace",
                        fontSize: "9.5px",
                        fontWeight: 700,
                        lineHeight: "14px",
                        boxShadow: "0 1px 3px rgba(0,0,0,0.22)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {conn.dist} km
                    </span>
                  </Tooltip>
                )}
              </Polyline>
            );
          })}

        {students
          .filter((s) => stageFilter === "all" || s.status === stageFilter)
          .map((student) => {
          const isSelected = selectedStudentId === student.id;
          return (
            <Marker
              key={student.id}
              position={[student.lat, student.lng]}
              icon={getStudentIcon(student.gender, student.status, isSelected, zoomTier, markerOpacity)}
              eventHandlers={{
                click: (e) => {
                  L.DomEvent.stopPropagation(e);
                  onSelectStudent(isSelected ? null : student.id);
                },
              }}
            >
              {isSelected && (
                <Tooltip
                  direction="top"
                  offset={[0, -22]}
                  permanent
                  className="pv-clean-tooltip"
                >
                  <span
                    style={{
                      display: "inline-block",
                      backgroundColor: student.gender === "girl" ? "#EC4899" : "#2563EB",
                      color: "#FFFFFF",
                      border: "1.5px solid #FFFFFF",
                      borderRadius: "9999px",
                      padding: "2px 8px",
                      fontSize: "11px",
                      fontWeight: 600,
                      boxShadow: "0 2px 5px rgba(0,0,0,0.22)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {student.name}
                  </span>
                </Tooltip>
              )}
            </Marker>
          );
        })}

        {volunteers.map((vol) => {
          const isSelected = selectedVolunteerId === vol.id;
          return (
            <Marker
              key={vol.id}
              position={[vol.lat, vol.lng]}
              icon={getVolunteerIcon(isSelected, zoomTier, markerOpacity)}
              eventHandlers={{
                click: (e) => {
                  L.DomEvent.stopPropagation(e);
                  onSelectVolunteer(isSelected ? null : vol.id);
                },
              }}
            >
              {isSelected && (
                <Tooltip
                  direction="top"
                  offset={[0, -24]}
                  permanent
                  className="pv-clean-tooltip"
                >
                  <span
                    style={{
                      display: "inline-block",
                      backgroundColor: "#FFC20E",
                      color: "#24211D",
                      border: "1.5px solid #24211D",
                      borderRadius: "9999px",
                      padding: "2px 9px",
                      fontSize: "11px",
                      fontWeight: 700,
                      boxShadow: "0 2px 6px rgba(0,0,0,0.2)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {vol.name}
                  </span>
                </Tooltip>
              )}
            </Marker>
          );
        })}
        </MapOverlaysGate>
      </MapContainer>
      )}
    </div>
  );
}
