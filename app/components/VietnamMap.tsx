"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  MapContainer,
  TileLayer,
  LayersControl,
  useMap,
  useMapEvents,
  CircleMarker,
  Tooltip,
  Marker,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { SelectedLocation, Province } from "../types/administrative";
import {
  DbAgentPoint,
  HeatmapMetric,
  ProvinceSummaryItem,
  WardSummaryItem,
} from "../types/map-data";
import { User } from "../types/user";
import { formatCurrencyLarge, formatNumber } from "../utils/format";

// Fix for default marker icons
// eslint-disable-next-line @typescript-eslint/no-explicit-any
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl:
    "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png",
  iconUrl:
    "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png",
  shadowUrl:
    "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png",
});

const PROVINCE_GEOJSON_URL = "/data/vietnam-provinces.json";

const VIETNAM_BOUNDS: L.LatLngBoundsExpression = [
  [8.0, 101.5],
  [23.5, 114.0],
];

// Leaflet simplifies polylines per zoom level using this tolerance (px).
// Higher = fewer points drawn = smoother pan/zoom on the 26MB province file.
const POLYGON_SMOOTH_FACTOR = 1.5;
// GeoJSON forwards its options to the Polygon/Polyline it creates; the typings just omit it.
const SMOOTH_OPTS = { smoothFactor: POLYGON_SMOOTH_FACTOR } as unknown as L.GeoJSONOptions;
const AGENT_MIN_ZOOM = 5;
const AGENT_PIN_LIMIT = 500;

const HEATMAP_PALETTE = ["#dcfce7", "#86efac", "#22c55e", "#15803d", "#14532d"];

// ---------- Pure helpers ----------

function computeQuantiles(values: number[]): number[] {
  const pos = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (pos.length === 0) return [0, 0, 0, 0];
  const q = (p: number) => pos[Math.min(pos.length - 1, Math.floor(p * pos.length))];
  return [q(0.2), q(0.4), q(0.6), q(0.8)];
}

function getHeatColor(value: number, quantiles: number[]): string {
  if (value <= 0) return "transparent";
  if (value <= quantiles[0]) return HEATMAP_PALETTE[0];
  if (value <= quantiles[1]) return HEATMAP_PALETTE[1];
  if (value <= quantiles[2]) return HEATMAP_PALETTE[2];
  if (value <= quantiles[3]) return HEATMAP_PALETTE[3];
  return HEATMAP_PALETTE[4];
}

type MetricItem = {
  cropAreaHa: number;
  vol: number;
  val: number;
  valPerHa: number;
  agentCount: number;
};

function getMetricValue(item: MetricItem, metric: HeatmapMetric): number {
  if (metric === "val") return item.val;
  if (metric === "vol") return item.vol;
  if (metric === "area") return item.cropAreaHa;
  if (metric === "valPerHa") return item.valPerHa;
  // whitespace: only highlight where there is potential but no agent
  return item.agentCount === 0 ? item.val : 0;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function areaTooltipHtml(name: string, stat?: MetricItem): string {
  const title = `<div class="tt-title">${escapeHtml(name)}</div>`;
  if (!stat) return title;
  return `${title}
    <div class="tt-row">DT: ${formatNumber(Math.round(stat.cropAreaHa))} ha Â· C2: ${stat.agentCount}</div>
    <div class="tt-row">Val: <strong>${formatCurrencyLarge(stat.val)}</strong></div>`;
}

function agentTooltipHtml(a: DbAgentPoint): string {
  const rows: string[] = [`<div class="tt-title">${escapeHtml(a.name)}</div>`];
  rows.push(
    `<div class="tt-row tt-muted">${escapeHtml(a.customerCode)}${
      a.region ? ` Â· ${escapeHtml(a.region)}` : ""
    }</div>`
  );
  if (a.salesPerson) {
    rows.push(`<div class="tt-row tt-accent">NVBH: ${escapeHtml(a.salesPerson)}</div>`);
  }
  if (a.phone) rows.push(`<div class="tt-row">ðŸ“ž ${escapeHtml(a.phone)}</div>`);
  if (a.address) rows.push(`<div class="tt-row tt-muted">${escapeHtml(a.address)}</div>`);
  return rows.join("");
}

function ensurePane(map: L.Map, name: string, zIndex: number): string {
  if (!map.getPane(name)) {
    const pane = map.createPane(name);
    pane.style.zIndex = String(zIndex);
  }
  return name;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyFeature = any;

// ---------- Province choropleth layer (built ONCE, restyled in place) ----------

interface ProvinceLayerProps {
  geoJson: AnyFeature | null;
  summaries: ProvinceSummaryItem[];
  metric: HeatmapMetric;
  selectedProvinceCode: string | null;
  onFeatureClick: (location: SelectedLocation) => void;
}

function ProvinceLayer({
  geoJson,
  summaries,
  metric,
  selectedProvinceCode,
  onFeatureClick,
}: ProvinceLayerProps) {
  const map = useMap();
  const layerRef = useRef<L.GeoJSON | null>(null);

  const byCode = useMemo(() => new Map(summaries.map((p) => [p.code, p])), [summaries]);
  const quantiles = useMemo(
    () =>
      computeQuantiles(
        summaries.map((p) => (metric === "whitespace" ? p.val : getMetricValue(p, metric)))
      ),
    [summaries, metric]
  );

  // Latest values for Leaflet event handlers (avoid stale closures without rebuilding the layer)
  const stateRef = useRef({ byCode, quantiles, metric, selectedProvinceCode, onFeatureClick });
  useLayoutEffect(() => {
    stateRef.current = { byCode, quantiles, metric, selectedProvinceCode, onFeatureClick };
  });

  const styleFor = (code: string): L.PathOptions => {
    const s = stateRef.current;
    const stat = s.byCode.get(code);
    const val = stat
      ? s.metric === "whitespace"
        ? stat.val
        : getMetricValue(stat, s.metric)
      : 0;
    const isSelected = s.selectedProvinceCode === code;
    return {
      color: isSelected ? "#2563EB" : "#94a3b8",
      weight: isSelected ? 2.5 : 1,
      fillOpacity: isSelected ? 0.1 : val > 0 ? 0.48 : 0.02,
      fillColor: val > 0 ? getHeatColor(val, s.quantiles) : "transparent",
    };
  };

  // Build once per geometry
  useEffect(() => {
    if (!geoJson) return;
    const tooltipPane = ensurePane(map, "tooltips-pane", 2000);

    const layer = L.geoJSON(geoJson, {
      ...SMOOTH_OPTS,
      style: (f) => styleFor(f?.properties?.code),
      onEachFeature: (feature: AnyFeature, l: L.Layer) => {
        const code: string = feature.properties.code;
        const name: string = feature.properties.name;
        l.on({
          click: (e: L.LeafletMouseEvent) => {
            L.DomEvent.stopPropagation(e);
            stateRef.current.onFeatureClick({ type: "province", provinceCode: code, name });
          },
          mouseover: (e: L.LeafletMouseEvent) => {
            (e.target as L.Path).setStyle({ weight: 2.2, color: "#1e293b" });
          },
          mouseout: (e: L.LeafletMouseEvent) => {
            (e.target as L.Path).setStyle(styleFor(code));
          },
        });
        // Lazy content: computed only when the tooltip opens, always up to date
        l.bindTooltip(() => areaTooltipHtml(name, stateRef.current.byCode.get(code)), {
          direction: "top",
          offset: [0, -10],
          className: "map-tooltip",
          sticky: true,
          opacity: 1,
          pane: tooltipPane,
        });
      },
    }).addTo(map);

    layerRef.current = layer;
    return () => {
      layer.remove();
      layerRef.current = null;
    };
  }, [geoJson, map]);

  // Restyle in place when data/filters/selection change (no geometry rebuild)
  useEffect(() => {
    layerRef.current?.eachLayer((l) => {
      const code = (l as AnyFeature).feature?.properties?.code;
      if (code) (l as L.Path).setStyle(styleFor(code));
    });
  }, [byCode, quantiles, metric, selectedProvinceCode]);

  return null;
}

// ---------- Ward choropleth layer (built once per province, restyled in place) ----------

interface WardLayerProps {
  geoJson: AnyFeature | null;
  geoKey: string | null;
  summaries: WardSummaryItem[];
  metric: HeatmapMetric;
  onFeatureClick: (location: SelectedLocation) => void;
}

function WardLayer({ geoJson, geoKey, summaries, metric, onFeatureClick }: WardLayerProps) {
  const map = useMap();
  const layerRef = useRef<L.GeoJSON | null>(null);

  const byCode = useMemo(() => new Map(summaries.map((w) => [w.code, w])), [summaries]);
  const quantiles = useMemo(
    () => computeQuantiles(summaries.map((w) => getMetricValue(w, metric))),
    [summaries, metric]
  );

  const stateRef = useRef({ byCode, quantiles, metric, onFeatureClick });
  useLayoutEffect(() => {
    stateRef.current = { byCode, quantiles, metric, onFeatureClick };
  });

  const styleFor = (code: string): L.PathOptions => {
    const s = stateRef.current;
    const stat = s.byCode.get(code);
    if (s.metric === "whitespace") {
      const isWhitespace = Boolean(stat && stat.agentCount === 0 && stat.val > 0);
      return {
        color: isWhitespace ? "#be123c" : "#64748b",
        weight: isWhitespace ? 1.5 : 0.8,
        fillOpacity: isWhitespace ? 0.55 : 0.06,
        fillColor: isWhitespace ? "#f43f5e" : "#94a3b8",
      };
    }
    const val = stat ? getMetricValue(stat, s.metric) : 0;
    return {
      color: "#475569",
      weight: 0.9,
      fillOpacity: val > 0 ? 0.52 : 0.05,
      fillColor: val > 0 ? getHeatColor(val, s.quantiles) : "#000",
    };
  };

  useEffect(() => {
    if (!geoJson) return;
    const pane = ensurePane(map, "wards-pane", 500);
    const tooltipPane = ensurePane(map, "tooltips-pane", 2000);

    const layer = L.geoJSON(geoJson, {
      pane,
      ...SMOOTH_OPTS,
      style: (f) => styleFor(f?.properties?.code),
      onEachFeature: (feature: AnyFeature, l: L.Layer) => {
        const code: string = feature.properties.code;
        const name: string = feature.properties.name;
        l.on({
          click: (e: L.LeafletMouseEvent) => {
            L.DomEvent.stopPropagation(e);
            stateRef.current.onFeatureClick({
              type: "ward",
              provinceCode: feature.properties.provinceCode,
              wardCode: code,
              name,
            });
          },
          mouseover: (e: L.LeafletMouseEvent) => {
            (e.target as L.Path).setStyle({ weight: 2.2, fillOpacity: 0.7 });
          },
          mouseout: (e: L.LeafletMouseEvent) => {
            (e.target as L.Path).setStyle(styleFor(code));
          },
        });
        l.bindTooltip(() => areaTooltipHtml(name, stateRef.current.byCode.get(code)), {
          direction: "top",
          offset: [0, -10],
          className: "map-tooltip",
          sticky: true,
          opacity: 1,
          pane: tooltipPane,
        });
      },
    }).addTo(map);

    layerRef.current = layer;
    return () => {
      layer.remove();
      layerRef.current = null;
    };
  }, [geoJson, geoKey, map]);

  useEffect(() => {
    layerRef.current?.eachLayer((l) => {
      const code = (l as AnyFeature).feature?.properties?.code;
      if (code) (l as L.Path).setStyle(styleFor(code));
    });
  }, [byCode, quantiles, metric]);

  return null;
}

// ---------- Agents layer (SVG pins for <= 500 points, canvas fallback for large sets) ----------

const orangePinIcon = L.divIcon({
  html: `<svg width="14" height="18" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
           <path d="M16 0C10.5 0 6 4.5 6 10C6 17.5 16 32 16 32S26 17.5 26 10C26 4.5 21.5 0 16 0ZM16 14C13.8 14 12 12.2 12 10C12 7.8 13.8 6 16 6C18.2 6 20 7.8 20 10C20 12.2 18.2 14 16 14Z" fill="#f97316" stroke="#ffffff" stroke-width="2"/>
         </svg>`,
  className: "custom-pin",
  iconSize: [14, 18],
  iconAnchor: [7, 18],
  popupAnchor: [0, -18],
});

const hoveredOrangePinIcon = L.divIcon({
  html: `<svg width="18" height="23" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
           <path d="M16 0C10.5 0 6 4.5 6 10C6 17.5 16 32 16 32S26 17.5 26 10C26 4.5 21.5 0 16 0ZM16 14C13.8 14 12 12.2 12 10C12 7.8 13.8 6 16 6C18.2 6 20 7.8 20 10C20 12.2 18.2 14 16 14Z" fill="#c2410c" stroke="#ffffff" stroke-width="2.2"/>
         </svg>`,
  className: "custom-pin-hover",
  iconSize: [18, 23],
  iconAnchor: [9, 23],
  popupAnchor: [0, -23],
});

interface AgentLayerProps {
  agents: DbAgentPoint[];
  visible: boolean;
  hoveredAgentId: string | null;
  onAgentHover?: (id: string | null) => void;
}

const AGENT_STYLE: L.CircleMarkerOptions = {
  radius: 5,
  color: "#ffffff",
  weight: 1.5,
  fillColor: "#f97316",
  fillOpacity: 1,
};
const AGENT_HOVER_STYLE: L.CircleMarkerOptions = {
  radius: 8,
  color: "#ffffff",
  weight: 2,
  fillColor: "#c2410c",
  fillOpacity: 1,
};

function AgentLayer({ agents, visible, hoveredAgentId, onAgentHover }: AgentLayerProps) {
  const map = useMap();
  const groupRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef(new Map<string, L.CircleMarker | L.Marker>());
  const isPinModeRef = useRef(true);
  const rendererRef = useRef<L.Canvas | null>(null);
  const prevHoverRef = useRef<string | null>(null);
  const hoverCbRef = useRef(onAgentHover);
  useLayoutEffect(() => {
    hoverCbRef.current = onAgentHover;
  });

  useEffect(() => {
    const paneName = ensurePane(map, "agents-pane", 650);
    // Keep pane transparent to pointer events so underlying ward/province polygons remain clickable
    const paneEl = map.getPane(paneName);
    if (paneEl) paneEl.style.pointerEvents = "none";

    const tooltipPane = ensurePane(map, "tooltips-pane", 2000);
    const usePins = agents.length <= AGENT_PIN_LIMIT;
    isPinModeRef.current = usePins;

    if (!usePins && !rendererRef.current) {
      rendererRef.current = L.canvas({ padding: 0.5, pane: paneName });
    }

    const group = L.layerGroup();
    const markers = new Map<string, L.CircleMarker | L.Marker>();
    for (const a of agents) {
      const m = usePins
        ? L.marker([a.lat, a.lng], {
            icon: orangePinIcon,
            pane: paneName,
          })
        : L.circleMarker([a.lat, a.lng], {
            ...AGENT_STYLE,
            pane: paneName,
            renderer: rendererRef.current!,
          });

      m.bindTooltip(() => agentTooltipHtml(a), {
        direction: "top",
        offset: usePins ? [0, -18] : [0, -6],
        className: "agent-tooltip",
        opacity: 1,
        pane: tooltipPane,
      });
      m.on("mouseover", () => hoverCbRef.current?.(a.id));
      m.on("mouseout", () => hoverCbRef.current?.(null));
      group.addLayer(m);
      markers.set(a.id, m);
    }
    groupRef.current = group;
    markersRef.current = markers;
    prevHoverRef.current = null;

    return () => {
      group.remove();
      groupRef.current = null;
    };
  }, [agents, map]);

  useEffect(() => {
    const g = groupRef.current;
    if (!g) return;
    if (visible) g.addTo(map);
    else g.remove();
  }, [visible, agents, map]);

  // Only touch the 2 markers whose hover state changed
  useEffect(() => {
    const prev = prevHoverRef.current;
    const isPin = isPinModeRef.current;
    if (prev && prev !== hoveredAgentId) {
      const pm = markersRef.current.get(prev);
      if (pm) {
        if (isPin && pm instanceof L.Marker) {
          pm.setIcon(orangePinIcon);
          pm.setZIndexOffset(0);
        } else if (!isPin && pm instanceof L.CircleMarker) {
          pm.setStyle(AGENT_STYLE).setRadius(AGENT_STYLE.radius!);
        }
      }
    }
    if (hoveredAgentId) {
      const m = markersRef.current.get(hoveredAgentId);
      if (m) {
        if (isPin && m instanceof L.Marker) {
          m.setIcon(hoveredOrangePinIcon);
          m.setZIndexOffset(2000);
        } else if (!isPin && m instanceof L.CircleMarker) {
          m.setStyle(AGENT_HOVER_STYLE).setRadius(AGENT_HOVER_STYLE.radius!);
          m.bringToFront();
        }
      }
    }
    prevHoverRef.current = hoveredAgentId;
  }, [hoveredAgentId, agents]);

  return null;
}

// ---------- Selection highlight + fit bounds ----------

function SelectionHighlighter({
  provinceGeoJson,
  wardGeoJson,
  selectedLocation,
}: {
  provinceGeoJson: AnyFeature | null;
  wardGeoJson: AnyFeature | null;
  selectedLocation: SelectedLocation | null;
}) {
  const map = useMap();
  const highlightRef = useRef<L.GeoJSON | null>(null);
  const lastFitKeyRef = useRef<string | null>(null);

  useEffect(() => {
    highlightRef.current?.remove();
    highlightRef.current = null;
    if (!selectedLocation) {
      lastFitKeyRef.current = null;
      return;
    }

    let target: AnyFeature = null;
    if (selectedLocation.type === "province" && provinceGeoJson) {
      target = provinceGeoJson.features.find(
        (f: AnyFeature) => f.properties.code === selectedLocation.provinceCode
      );
    } else if (selectedLocation.type === "ward" && wardGeoJson) {
      target = wardGeoJson.features.find(
        (f: AnyFeature) => f.properties.code === selectedLocation.wardCode
      );
    }
    if (!target) return;

    const hl = L.geoJSON(target, {
      ...SMOOTH_OPTS,
      interactive: false,
      style: { color: "#2563EB", weight: 3.5, fillOpacity: 0.25, fillColor: "#3B82F6" },
    }).addTo(map);
    highlightRef.current = hl;

    // Only fly when the selection itself changes (not on every data refresh)
    const fitKey = `${selectedLocation.type}:${selectedLocation.provinceCode}:${selectedLocation.wardCode ?? ""}`;
    if (lastFitKeyRef.current !== fitKey) {
      lastFitKeyRef.current = fitKey;
      map.fitBounds(hl.getBounds(), {
        padding: [50, 50],
        maxZoom: selectedLocation.type === "ward" ? 14 : 11,
      });
    }

    return () => {
      hl.remove();
    };
  }, [selectedLocation, provinceGeoJson, wardGeoJson, map]);

  return null;
}

function FocusUser({ focusedUser }: { focusedUser: User | null }) {
  const map = useMap();
  useEffect(() => {
    if (focusedUser?.lat && focusedUser?.lng) {
      map.setView([focusedUser.lat, focusedUser.lng], 15, { animate: true, duration: 1 });
    }
  }, [focusedUser, map]);
  return null;
}

function FitVietnamOnce() {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(VIETNAM_BOUNDS, { padding: [10, 10] });
  }, [map]);
  return null;
}

function MapEvents({
  onMapClick,
  onZoomChange,
}: {
  onMapClick: () => void;
  onZoomChange: (zoom: number) => void;
}) {
  const map = useMapEvents({
    click: () => onMapClick(),
    zoomend: () => onZoomChange(map.getZoom()),
  });
  useEffect(() => {
    onZoomChange(map.getZoom());
  }, [map, onZoomChange]);
  return null;
}

// ---------- Main component ----------

const userIcon = L.divIcon({
  html: `<div class="relative flex items-center justify-center">
           <div class="absolute w-5 h-5 bg-yellow-400/40 rounded-full animate-ping"></div>
           <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
             <circle cx="12" cy="7" r="3" stroke="#eab308" stroke-width="2.5" fill="white"/>
             <path d="M17 21V19C17 17.3431 15.6569 16 14 16H10C8.34315 16 7 17.3431 7 19V21" stroke="#eab308" stroke-width="2.5" stroke-linecap="round"/>
           </svg>
         </div>`,
  className: "user-marker",
  iconSize: [18, 18],
  iconAnchor: [9, 9],
  popupAnchor: [0, -9],
});

interface VietnamMapProps {
  selectedLocation: SelectedLocation | null;
  onFeatureClick: (location: SelectedLocation) => void;
  onMapClick: () => void;
  provinceSummaries: ProvinceSummaryItem[];
  wardSummaries: WardSummaryItem[];
  heatmapMetric: HeatmapMetric;
  agents?: DbAgentPoint[];
  provinces?: Province[];
  hoveredAgentId?: string | null;
  onAgentHover?: (id: string | null) => void;
  users?: User[];
  focusedUser?: User | null;
  currentUserLocation?: { lat: number; lng: number } | null;
}

const EMPTY_AGENTS: DbAgentPoint[] = [];
const EMPTY_USERS: User[] = [];

export default function VietnamMap({
  selectedLocation,
  onFeatureClick,
  onMapClick,
  provinceSummaries,
  wardSummaries,
  heatmapMetric = "val",
  agents = EMPTY_AGENTS,
  hoveredAgentId = null,
  onAgentHover,
  users = EMPTY_USERS,
  focusedUser = null,
  currentUserLocation = null,
}: VietnamMapProps) {
  const [provinceGeoJson, setProvinceGeoJson] = useState<AnyFeature | null>(null);
  // Cache of loaded ward geometries by province code so revisiting a province is 0ms
  const wardGeoCacheRef = useRef(new Map<string, AnyFeature>());
  const [wardGeo, setWardGeo] = useState<{ key: string; data: AnyFeature } | null>(null);
  const [currentZoom, setCurrentZoom] = useState(6);

  useEffect(() => {
    fetch(PROVINCE_GEOJSON_URL)
      .then((res) => res.json())
      .then((data) => setProvinceGeoJson(data))
      .catch((err) => console.error("Failed to load map data", err));
  }, []);

  // Load ward geometry only when the selected PROVINCE changes
  const selectedProvinceCode = selectedLocation?.provinceCode ?? null;
  const wardGeoJson =
    wardGeo && wardGeo.key === selectedProvinceCode ? wardGeo.data : null;
  const wardGeoKey = wardGeoJson ? selectedProvinceCode : null;

  useEffect(() => {
    if (!selectedProvinceCode || wardGeo?.key === selectedProvinceCode) return;
    const cached = wardGeoCacheRef.current.get(selectedProvinceCode);
    if (cached) {
      queueMicrotask(() => setWardGeo({ key: selectedProvinceCode, data: cached }));
      return;
    }
    let cancelled = false;
    fetch(`/data/wards/${selectedProvinceCode}.json`)
      .then((res) => res.json())
      .then((data) => {
        wardGeoCacheRef.current.set(selectedProvinceCode, data);
        if (!cancelled) setWardGeo({ key: selectedProvinceCode, data });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedProvinceCode, wardGeo?.key]);

  const trackedUsers = useMemo(
    () => users.filter((u) => typeof u.lat === "number" && typeof u.lng === "number"),
    [users]
  );

  return (
    <div className="w-full h-full relative">
      <MapContainer
        center={[16.0, 108.0]}
        zoom={6}
        maxZoom={14}
        minZoom={3}
        maxBounds={VIETNAM_BOUNDS}
        maxBoundsViscosity={1.0}
        style={{ width: "100%", height: "100%" }}
        scrollWheelZoom={true}
        zoomControl={false}
        attributionControl={false}
      >
        <FitVietnamOnce />
        <MapEvents onMapClick={onMapClick} onZoomChange={setCurrentZoom} />

        <LayersControl position="topright">
          <LayersControl.BaseLayer checked name="Vá»‡ tinh (Satellite)">
            <TileLayer
              attribution="Esri World Imagery"
              url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
            />
          </LayersControl.BaseLayer>
          <LayersControl.BaseLayer name="Báº£n Ä‘á»“ Ä‘Æ°á»ng phá»‘ (OSM)">
            <TileLayer
              attribution="OpenStreetMap"
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
          </LayersControl.BaseLayer>
        </LayersControl>

        <TileLayer
          attribution="Esri World Boundaries and Places"
          url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
          zIndex={100}
        />

        <ProvinceLayer
          geoJson={provinceGeoJson}
          summaries={provinceSummaries}
          metric={heatmapMetric}
          selectedProvinceCode={selectedProvinceCode}
          onFeatureClick={onFeatureClick}
        />

        <WardLayer
          geoJson={wardGeoJson}
          geoKey={wardGeoKey}
          summaries={wardSummaries}
          metric={heatmapMetric}
          onFeatureClick={onFeatureClick}
        />

        <SelectionHighlighter
          provinceGeoJson={provinceGeoJson}
          wardGeoJson={wardGeoJson}
          selectedLocation={selectedLocation}
        />

        <AgentLayer
          agents={agents}
          visible={currentZoom >= AGENT_MIN_ZOOM}
          hoveredAgentId={hoveredAgentId}
          onAgentHover={onAgentHover}
        />

        <FocusUser focusedUser={focusedUser} />

        {currentUserLocation && (
          <CircleMarker
            center={[currentUserLocation.lat, currentUserLocation.lng]}
            radius={6}
            pathOptions={{ color: "#2563eb", fillColor: "#3b82f6", fillOpacity: 0.9, weight: 2 }}
          >
            <Tooltip direction="top" className="agent-tooltip">
              Vá»‹ trÃ­ cá»§a báº¡n
            </Tooltip>
          </CircleMarker>
        )}

        {trackedUsers.map((user) => (
          <Marker
            key={`user-tracking-${user.username}`}
            position={[user.lat!, user.lng!]}
            icon={userIcon}
          >
            <Tooltip direction="top" offset={[0, -10]} className="agent-tooltip">
              <div className="tt-title">{user.name || user.username}</div>
              <div className="tt-row tt-muted">{user.role}</div>
            </Tooltip>
          </Marker>
        ))}
      </MapContainer>

      {/* Heatmap Legend */}
      <div className="absolute bottom-4 right-3 z-[900] bg-white/95 backdrop-blur px-3 py-2 rounded-xl shadow-lg border border-gray-200 text-[10px]">
        <div className="font-bold text-gray-700 mb-1">
          {heatmapMetric === "whitespace"
            ? "VÃ¹ng tráº¯ng C2 (Val > 0, 0 Ä‘áº¡i lÃ½)"
            : `Thang phÃ¢n vá»‹ (${
                heatmapMetric === "val"
                  ? "Val"
                  : heatmapMetric === "vol"
                    ? "Vol"
                    : heatmapMetric === "area"
                      ? "Diá»‡n tÃ­ch"
                      : "Tr Ä‘/ha"
              })`}
        </div>
        {heatmapMetric === "whitespace" ? (
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded bg-rose-500 inline-block" />
            <span className="text-gray-600">
              XÃ£ cÃ³ tiá»m nÄƒng nhÆ°ng chÆ°a cÃ³ C2 (báº¥m vÃ o tá»‰nh Ä‘á»ƒ xem)
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1">
            <span className="text-gray-400">Tháº¥p</span>
            {HEATMAP_PALETTE.map((c) => (
              <span
                key={c}
                style={{ backgroundColor: c }}
                className="w-4 h-2.5 rounded-sm border border-black/10"
              />
            ))}
            <span className="text-gray-400">Cao</span>
          </div>
        )}
      </div>
    </div>
  );
}