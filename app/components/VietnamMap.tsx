"use client";

import { useEffect, useState, useRef } from "react";
import { MapContainer, TileLayer, LayersControl, GeoJSON, useMap, useMapEvents, Pane, CircleMarker, Tooltip, Marker } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { SelectedLocation, Province } from "../types/administrative";
import { normalizeLocationName } from "../utils/location";
import { AgentPoint } from "../types/sheet-data";
import { User } from "../types/user";

// Fix for default marker icons
// eslint-disable-next-line @typescript-eslint/no-explicit-any
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png",
  iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png",
  shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png",
});

const PROVINCE_GEOJSON_URL = "/data/vietnam-provinces.json";

const VIETNAM_BOUNDS: L.LatLngBoundsExpression = [
  [8.0, 101.5],
  [23.5, 114.0],
];

const orangeIcon = L.divIcon({
  html: `<svg width="10" height="13" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
             <path d="M16 0C10.5 0 6 4.5 6 10C6 17.5 16 32 16 32S26 17.5 26 10C26 4.5 21.5 0 16 0ZM16 14C13.8 14 12 12.2 12 10C12 7.8 13.8 6 16 6C18.2 6 20 7.8 20 10C20 12.2 18.2 14 16 14Z" fill="#f97316" stroke="#fff" stroke-width="2"/>
           </svg>`,
  className: 'custom-pin',
  iconSize: [10, 13],
  iconAnchor: [5, 13],
  popupAnchor: [0, -13]
});

const hoveredOrangeIcon = L.divIcon({
  html: `<svg width="14" height="18" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
             <path d="M16 0C10.5 0 6 4.5 6 10C6 17.5 16 32 16 32S26 17.5 26 10C26 4.5 21.5 0 16 0ZM16 14C13.8 14 12 12.2 12 10C12 7.8 13.8 6 16 6C18.2 6 20 7.8 20 10C20 12.2 18.2 14 16 14Z" fill="#ea580c" stroke="#fff" stroke-width="2"/>
           </svg>`,
  className: 'custom-pin-hover',
  iconSize: [14, 18],
  iconAnchor: [7, 18],
  popupAnchor: [0, -18]
});

const userIcon = L.divIcon({
  html: `<div class="relative flex items-center justify-center">
           <div class="absolute w-5 h-5 bg-yellow-400/40 rounded-full animate-ping"></div>
           <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
             <circle cx="12" cy="7" r="3" stroke="#eab308" stroke-width="2.5" fill="white"/>
             <path d="M17 21V19C17 17.3431 15.6569 16 14 16H10C8.34315 16 7 17.3431 7 19V21" stroke="#eab308" stroke-width="2.5" stroke-linecap="round"/>
           </svg>
         </div>`,
  className: 'user-marker',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
  popupAnchor: [0, -9]
});

interface MapControllerProps {
  provinceGeoJson: any;
  selectedLocation: SelectedLocation | null;
  onFeatureClick: (location: SelectedLocation) => void;
  highlightedProvinceCodes?: string[];
  highlightedWardCodes?: string[];
  focusedUser?: User | null;
}

function MapController({ 
  provinceGeoJson, 
  selectedLocation, 
  onFeatureClick, 
  highlightedProvinceCodes = [], 
  highlightedWardCodes = [],
  focusedUser = null 
}: MapControllerProps) {
  const map = useMap();
  const highlightLayerRef = useRef<L.LayerGroup | null>(null);
  const [wardGeoJson, setWardGeoJson] = useState<any>(null);
  const [currentProvinceLoaded, setCurrentProvinceLoaded] = useState<string | null>(null);

  // Initial view is handled by MapContainer center and zoom
  // We avoid fitBounds here to prevent Jumping back to full extent
  useEffect(() => {
    // Use our custom mainland-focused bounds instead of full GeoJSON bounds
    // to keep the focus on the mainland while still allowing fitBounds to work.
    map.fitBounds(VIETNAM_BOUNDS, { padding: [10, 10] });
  }, [provinceGeoJson, map]);

  // Load ward GeoJSON when a province is selected
  useEffect(() => {
    if (!selectedLocation) {
      setWardGeoJson(null);
      setCurrentProvinceLoaded(null);
      return;
    }

    const pCode = selectedLocation.provinceCode;
    if (pCode && pCode !== currentProvinceLoaded) {
      fetch(`/data/wards/${pCode}.json`)
        .then(res => res.json())
        .then(data => {
          setWardGeoJson(data);
          setCurrentProvinceLoaded(pCode);
        })
        .catch(err => {
          console.error(`Failed to load wards for province ${pCode}:`, err);
          setWardGeoJson(null);
        });
    }
  }, [selectedLocation, currentProvinceLoaded]);

  // Handle selected location - zoom and highlight
  useEffect(() => {
    if (!selectedLocation) {
      // Clear highlight when nothing is selected
      if (highlightLayerRef.current) {
        map.removeLayer(highlightLayerRef.current);
        highlightLayerRef.current = null;
      }
      return;
    }

    // Clear previous highlight
    if (highlightLayerRef.current) {
      map.removeLayer(highlightLayerRef.current);
    }

    let targetFeature: any = null;

    if (selectedLocation.type === 'province' && provinceGeoJson) {
      targetFeature = provinceGeoJson.features.find((f: any) => f.properties.code === selectedLocation.provinceCode);
    } else if (selectedLocation.type === 'ward' && wardGeoJson) {
      targetFeature = wardGeoJson.features.find((f: any) => f.properties.code === selectedLocation.wardCode);
    }

    if (targetFeature) {
      const group = L.layerGroup();

      const highlight = L.geoJSON(targetFeature, {
        style: {
          color: "#3B82F6",
          weight: 4,
          fillOpacity: 0.3,
          fillColor: "#3B82F6",
        }
      });

      highlight.addTo(group);
      highlightLayerRef.current = group;
      group.addTo(map);

      // Zoom to feature
      const bounds = highlight.getBounds();
      map.fitBounds(bounds, {
        padding: [50, 50],
        maxZoom: selectedLocation.type === 'ward' ? 14 : 12
      });
    }
  }, [selectedLocation, provinceGeoJson, wardGeoJson, map]);

  // Handle focused user
  useEffect(() => {
    if (focusedUser && focusedUser.lat && focusedUser.lng) {
      map.setView([focusedUser.lat, focusedUser.lng], 15, {
        animate: true,
        duration: 1
      });
    }
  }, [focusedUser, map]);

  // Handle highlighted provinces (from filter)
  useEffect(() => {
    if (!provinceGeoJson || !map) return;

    const group = L.layerGroup();

    if (highlightedProvinceCodes.length > 0) {
      highlightedProvinceCodes.forEach(code => {
        // Only highlight province if it's NOT the selected province (blue has priority)
        if (selectedLocation?.provinceCode === code && selectedLocation.type === 'province') return;

        const feature = provinceGeoJson.features.find((f: any) => f.properties.code === code);
        if (feature) {
          L.geoJSON(feature, {
            style: {
              color: "#10B981", // Green for filtered results
              weight: 2,
              fillOpacity: 0.4,
              fillColor: "#10B981",
            },
            interactive: false
          }).addTo(group);
        }
      });

      group.addTo(map);
    }

    return () => {
      map.removeLayer(group);
    };
  }, [highlightedProvinceCodes, provinceGeoJson, map, selectedLocation]);

  // Handle highlighted wards (from filter + province selected)
  useEffect(() => {
    if (!wardGeoJson || !map) return;

    const group = L.layerGroup();

    if (highlightedWardCodes.length > 0) {
      highlightedWardCodes.forEach(code => {
        // Only highlight ward if it's NOT the strictly selected ward (blue has priority)
        if (selectedLocation?.wardCode === code && selectedLocation.type === 'ward') return;

        const feature = wardGeoJson.features.find((f: any) => f.properties.code === code);
        if (feature) {
          L.geoJSON(feature, {
            style: {
              color: "#10B981", // Green for filtered results
              weight: 2,
              fillOpacity: 0.5,
              fillColor: "#10B981",
            },
            interactive: false
          }).addTo(group);
        }
      });

      group.addTo(map);
    }

    return () => {
      map.removeLayer(group);
    };
  }, [highlightedWardCodes, wardGeoJson, map, selectedLocation]);

  return (
    <>
      {/* Show ward borders of the selected province if available */}
      {wardGeoJson && (
        <Pane name="wards-pane" style={{ zIndex: 500 }}>
          <GeoJSON
            key={`wards-${currentProvinceLoaded}`}
            data={wardGeoJson}
            style={{
              color: "#666",
              weight: 1,
              fillOpacity: 0.05,
              fillColor: "#000"
            }}
            onEachFeature={(feature, layer) => {
              layer.on({
                click: (e) => {
                  L.DomEvent.stopPropagation(e);
                  onFeatureClick({
                    type: 'ward',
                    provinceCode: feature.properties.provinceCode,
                    wardCode: feature.properties.code,
                    name: feature.properties.name
                  });
                },
                mouseover: (e) => {
                  const l = e.target;
                  l.setStyle({ fillOpacity: 0.2, weight: 2 });
                },
                mouseout: (e) => {
                  const l = e.target;
                  l.setStyle({ fillOpacity: 0.05, weight: 1 });
                }
              });
              // Add tooltip
              if (feature.properties && feature.properties.name) {
                layer.bindTooltip(feature.properties.name, {
                  direction: "top",
                  offset: [0, -10],
                  className: "map-tooltip",
                  sticky: true,
                  opacity: 1,
                  pane: "tooltips-pane"
                });
              }
            }}
          />
        </Pane>
      )}
    </>
  );
}

interface MapEventsProps {
  onMapClick: () => void;
  onZoomChange: (zoom: number) => void;
}

function MapEvents({ onMapClick, onZoomChange }: MapEventsProps) {
  const map = useMapEvents({
    click: () => {
      onMapClick();
    },
    zoomend: () => {
      onZoomChange(map.getZoom());
    }
  });

  // Also set initial zoom
  useEffect(() => {
    onZoomChange(map.getZoom());
  }, [map, onZoomChange]);

  return null;
}

interface VietnamMapProps {
  selectedLocation: SelectedLocation | null;
  onFeatureClick: (location: SelectedLocation) => void;
  onMapClick: () => void;
  highlightedProvinceCodes?: string[];
  highlightedWardCodes?: string[];
  agents?: AgentPoint[];
  provinces?: Province[];
  hoveredAgentId?: string | null;
  onAgentHover?: (id: string | null) => void;
  users?: User[];
  focusedUser?: User | null;
  currentUserLocation?: { lat: number; lng: number } | null;
}

export default function VietnamMap({
  selectedLocation,
  onFeatureClick,
  onMapClick,
  highlightedProvinceCodes = [],
  highlightedWardCodes = [],
  agents = [],
  provinces = [],
  hoveredAgentId = null,
  onAgentHover,
  users = [],
  focusedUser = null,
  currentUserLocation = null
}: VietnamMapProps) {
  const [geoJson, setGeoJson] = useState<any>(null);
  const [currentZoom, setCurrentZoom] = useState(6);

  useEffect(() => {

    fetch(PROVINCE_GEOJSON_URL)
      .then((res) => res.json())
      .then((data) => {
        setGeoJson(data);
      })
      .catch((err) => console.error("Failed to load map data", err));
  }, []);

  const onEachFeature = (feature: any, layer: L.Layer) => {
    layer.on({
      click: (e) => {
        L.DomEvent.stopPropagation(e);
        const props = feature.properties;
        onFeatureClick({
          type: "province",
          provinceCode: props.code,
          name: props.name,
        });
      },
      mouseover: (e: L.LeafletMouseEvent) => {
        const layer = e.target;
        layer.setStyle({
          weight: 2,
          color: "#444",
          fillOpacity: 0.1,
        });
      },
      mouseout: (e: L.LeafletMouseEvent) => {
        const layer = e.target;
        layer.setStyle({
          weight: 1,
          color: "#999",
          fillOpacity: 0,
        });
      },
    });

    // Add tooltip for provinces
    if (feature.properties && feature.properties.name) {
      layer.bindTooltip(feature.properties.name, {
        direction: "top",
        offset: [0, -10],
        className: "map-tooltip",
        sticky: true,
        opacity: 1,
        pane: "tooltips-pane"
      });
    }
  };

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
        <Pane name="tooltips-pane" style={{ zIndex: 2000 }} />


        <MapEvents onMapClick={onMapClick} onZoomChange={setCurrentZoom} />

        <LayersControl position="topright">
          <LayersControl.BaseLayer checked name="Vệ tinh (Satellite)">
            <TileLayer
              attribution="Esri World Imagery"
              url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
            />
          </LayersControl.BaseLayer>

          <LayersControl.BaseLayer name="Bản đồ đường phố (OSM)">
            <TileLayer
              attribution="OpenStreetMap"
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
          </LayersControl.BaseLayer>
        </LayersControl>

        <TileLayer
          attribution="CartoDB"
          url="https://{s}.basemaps.cartocdn.com/light_only_labels/{z}/{x}/{y}{r}.png"
          zIndex={100}
        />

        {/* Interactive Province Layer */}
        {geoJson && (
          <GeoJSON
            data={geoJson}
            style={{
              color: "#999",
              weight: 1,
              fillOpacity: 0,
            }}
            onEachFeature={onEachFeature}
          />
        )}

        <MapController
          provinceGeoJson={geoJson}
          selectedLocation={selectedLocation}
          onFeatureClick={onFeatureClick}
          highlightedProvinceCodes={highlightedProvinceCodes}
          highlightedWardCodes={highlightedWardCodes}
          focusedUser={focusedUser}
        />

        {/* Agent Points (Red dots) */}
        <Pane name="agents-pane" style={{ zIndex: 1000 }}>
          {agents && agents.length > 0 && agents.map((agent, idx) => {
            const isHovered = hoveredAgentId === agent.id;

            // Check if agent is in the selected location (province based)
            let isAgentInFocus = false;
            if (selectedLocation) {
              const normAgentProv = normalizeLocationName(agent.province);
              const selectedProvince = provinces.find(p => p.code === selectedLocation.provinceCode);
              const normSelectedProv = normalizeLocationName(selectedProvince?.name || "");

              // Keep the whole province active even if a ward is selected
              isAgentInFocus = normAgentProv === normSelectedProv;
            }

            const isSelectedMode = !!selectedLocation;
            const isAgentInFocusFinal = isSelectedMode && isAgentInFocus;

            if (isAgentInFocusFinal) {
              return (
                <Marker
                  key={`agent-marker-${agent.id || idx}-${idx}`}
                  position={[agent.lat, agent.lng]}
                  icon={isHovered ? hoveredOrangeIcon : orangeIcon}
                  zIndexOffset={isHovered ? 1000 : 0}
                  eventHandlers={{
                    mouseover: (e) => {
                      onAgentHover?.(agent.id);
                      const layer = e.target;
                      layer.setZIndexOffset(2000);
                    },
                    mouseout: (e) => {
                      onAgentHover?.(null);
                      const layer = e.target;
                      layer.setZIndexOffset(0);
                    }
                  }}
                >
                  {isHovered && (
                    <Tooltip
                      permanent={true}
                      direction="top"
                      offset={[0, -13]}
                      className="agent-tooltip"
                      interactive={true}
                      sticky={true}
                      opacity={1}
                      pane="tooltips-pane"
                    >
                      <div className="p-1 min-w-[200px] max-w-[300px] whitespace-normal break-words z-[5000]">
                        <div className="font-bold text-red-700 border-b border-gray-100 pb-1 mb-1 text-[13px] leading-tight flex justify-between items-start gap-2">
                          <span>{agent.name}</span>
                          <span className="text-[9px] bg-red-50 text-red-500 px-1 rounded border border-red-100 shrink-0 capitalize">Agent</span>
                        </div>
                        <div className="text-[11px] text-gray-600 leading-snug mb-2 font-medium">
                          {agent.address}
                        </div>
                        <div className="grid grid-cols-1 gap-1 pt-1 border-t border-gray-50">
                          {agent.ward && (
                            <div className="flex items-center gap-1.5 text-[10px] text-emerald-700 font-semibold italic">
                              <span className="opacity-50 not-italic">Xã mới:</span> {agent.ward}
                            </div>
                          )}
                          {agent.province && (
                            <div className="flex items-center gap-1.5 text-[10px] text-blue-700 font-semibold italic">
                              <span className="opacity-50 not-italic">Tỉnh mới:</span> {agent.province}
                            </div>
                          )}
                          {agent.phone && (
                            <div className="text-[11px] font-bold text-blue-600 flex items-center gap-1.5 mt-1 pt-1 border-t border-gray-50">
                              📞 {agent.phone}
                            </div>
                          )}
                        </div>
                      </div>
                    </Tooltip>
                  )}
                </Marker>
              );
            }

            // Normal state: Blue dot
            const radius = currentZoom < 8 ? 1 : 2;
            const fillColor = "#1d4ed8";

            return (
              <CircleMarker
                key={`agent-marker-${agent.id || idx}-${idx}`}
                center={[agent.lat, agent.lng]}
                radius={radius}
                stroke={false}
                fillColor={fillColor}
                fillOpacity={1}
              />
            );
          })}
        </Pane>

        {/* Tracked Users Layer */}
        <Pane name="users-pane" style={{ zIndex: 1100 }}>
          {users.map((user, idx) => {
            if (user.lat && user.lng) {
              return (
                <Marker
                  key={`user-tracking-${user.username}-${idx}`}
                  position={[user.lat, user.lng]}
                  icon={userIcon}
                >
                  <Tooltip
                    direction="top"
                    offset={[0, -12]}
                    className="user-tooltip"
                    opacity={1}
                    sticky={true}
                  >
                    <div className="p-1">
                      <div className="font-bold text-blue-700 text-xs">{user.name || user.username}</div>
                      <div className="text-[10px] text-gray-500 mb-1">{user.role}</div>
                      {user.lastActive && (
                        <div className="flex items-center gap-1 text-[9px] text-emerald-600 font-medium pt-1 border-t border-gray-50">
                          <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
                          {new Date(user.lastActive).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                          <span className="opacity-70 ml-0.5">{new Date(user.lastActive).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })}</span>
                        </div>
                      )}
                    </div>
                  </Tooltip>
                </Marker>
              );
            }
            return null;
          })}
        </Pane>
      </MapContainer>
    </div>
  );
}
