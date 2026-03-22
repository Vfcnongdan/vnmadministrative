"use client";

import { useEffect, useState, useRef } from "react";
import { MapContainer, TileLayer, LayersControl, GeoJSON, useMap, useMapEvents, Pane, CircleMarker } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { SelectedLocation } from "../types/administrative";
import { AgentPoint } from "../types/sheet-data";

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

interface MapControllerProps {
  provinceGeoJson: any;
  selectedLocation: SelectedLocation | null;
  onFeatureClick: (location: SelectedLocation) => void;
  highlightedProvinceCodes?: string[];
  highlightedWardCodes?: string[];
}

function MapController({ provinceGeoJson, selectedLocation, onFeatureClick, highlightedProvinceCodes = [], highlightedWardCodes = [] }: MapControllerProps) {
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
                  opacity: 1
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
  hoveredAgentId?: string | null;
}

export default function VietnamMap({ selectedLocation, onFeatureClick, onMapClick, highlightedProvinceCodes = [], highlightedWardCodes = [], agents = [], hoveredAgentId = null }: VietnamMapProps) {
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
        opacity: 1
      });
    }
  };

  return (
    <div className="w-full h-full relative">
      <MapContainer
        center={[16.0, 108.0]}
        zoom={6}
        maxZoom={14}
        minZoom={6}
        maxBounds={VIETNAM_BOUNDS}
        maxBoundsViscosity={1.0}
        style={{ width: "100%", height: "100%" }}
        scrollWheelZoom={true}
        zoomControl={false}
        attributionControl={false}
      >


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
        />

        {/* Agent Points (Red dots) */}
        <Pane name="agents-pane" style={{ zIndex: 1000 }}>
          {agents && agents.length > 0 && agents.map((agent, idx) => {
            const isHovered = hoveredAgentId === agent.id;
            return (
              <CircleMarker
                key={`agent-marker-${agent.id || idx}`}
                center={[agent.lat, agent.lng]}
                radius={isHovered ? 4 : (currentZoom >= 10 ? 2 : 1)}
                color={isHovered ? "#b91c1c" : "#dc2626"}
                fillColor={isHovered ? "#b91c1c" : "#ef4444"}
                fillOpacity={1}
                weight={isHovered ? 1 : 0.5}
                eventHandlers={{
                  mouseover: (e) => {
                    if (!hoveredAgentId) {
                      const layer = e.target;
                      layer.bringToFront();
                    }
                  }
                }}
              />
            );
          })}
        </Pane>
      </MapContainer>
    </div>
  );
}
