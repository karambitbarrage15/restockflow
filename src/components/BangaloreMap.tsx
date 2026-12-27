"use client";

import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { RankedSupplier, WarehouseLocation } from "../types/domain";

interface BangaloreMapProps {
  warehouse: WarehouseLocation;
  rankedSuppliers: RankedSupplier[];
  selectedSupplierId: string | null;
  onSelectSupplier: (supplierId: string) => void;
}

type MapStyle = "minimal" | "streets";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function shortAreaLabel(area: string): string {
  return area.split(",")[0].trim();
}

export default function BangaloreMap({
  warehouse,
  rankedSuppliers,
  selectedSupplierId,
  onSelectSupplier,
}: BangaloreMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayersRef = useRef<{
    minimalGroup: L.LayerGroup;
    streetsLayer: L.TileLayer;
    osmLayer: L.TileLayer;
  } | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectSupplier);
  const hasFittedRef = useRef(false);

  const [mapStyle, setMapStyle] = useState<MapStyle>("minimal");
  const [tileOffline, setTileOffline] = useState(false);

  useEffect(() => {
    onSelectRef.current = onSelectSupplier;
  }, [onSelectSupplier]);

  // Initialize Leaflet map once with free, no-key Esri World Light Gray + Street tiles (OSM fallback)
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [12.97, 77.6],
      zoom: 12,
      zoomControl: true,
      attributionControl: true,
    });

    // Free, no-API-key Esri World Light Gray Base + Reference labels (crisp minimal cartography)
    const esriGrayBase = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: "Tiles &copy; Esri, HERE, Garmin, OpenStreetMap contributors",
        maxZoom: 16,
      }
    );
    const esriGrayLabels = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
      {
        maxZoom: 16,
      }
    );
    const minimalGroup = L.layerGroup([esriGrayBase, esriGrayLabels]);

    // Free, no-API-key Esri World Street Map
    const streetsLayer = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: "Tiles &copy; Esri, OpenStreetMap contributors",
        maxZoom: 19,
      }
    );

    // Secondary free OSM fallback
    const osmLayer = L.tileLayer(
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19,
      }
    );

    let disposed = false;
    let errorCount = 0;

    const onBaseError = () => {
      if (disposed) return;
      errorCount += 1;
      if (errorCount >= 6 && !map.hasLayer(osmLayer)) {
        map.removeLayer(minimalGroup);
        map.removeLayer(streetsLayer);
        osmLayer.addTo(map);
      } else if (errorCount >= 14) {
        setTileOffline(true);
      }
    };

    const onBaseLoad = () => {
      if (!disposed) setTileOffline(false);
    };

    esriGrayBase.on("tileerror", onBaseError);
    esriGrayBase.on("tileload", onBaseLoad);
    streetsLayer.on("tileerror", onBaseError);
    osmLayer.on("tileerror", () => {
      if (disposed) return;
      errorCount += 1;
      if (errorCount >= 14) setTileOffline(true);
    });

    minimalGroup.addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    mapRef.current = map;
    baseLayersRef.current = { minimalGroup, streetsLayer, osmLayer };
    markersLayerRef.current = markersLayer;

    // Ensure Leaflet sizes correctly after tab mount
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 80);

    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });
    observer.observe(containerRef.current);

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      baseLayersRef.current = null;
      markersLayerRef.current = null;
      hasFittedRef.current = false;
    };
  }, []);

  // Switch between Minimal & Streets basemap
  useEffect(() => {
    const map = mapRef.current;
    const layers = baseLayersRef.current;
    if (!map || !layers) return;

    map.removeLayer(layers.minimalGroup);
    map.removeLayer(layers.streetsLayer);
    map.removeLayer(layers.osmLayer);

    if (mapStyle === "minimal") {
      layers.minimalGroup.addTo(map);
    } else {
      layers.streetsLayer.addTo(map);
    }
  }, [mapStyle]);

  // Render warehouse, supplier pins, area labels, and P1 route line
  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = markersLayerRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();

    const boundsPoints: L.LatLngExpression[] = [[warehouse.lat, warehouse.lng]];

    // Dashed route line to #1 Priority Red supplier
    const p1 = rankedSuppliers.find((r) => r.tier === "P1");
    if (p1) {
      L.polyline(
        [
          [warehouse.lat, warehouse.lng],
          [p1.supplier.lat, p1.supplier.lng],
        ],
        {
          color: "#DC2626",
          weight: 2.5,
          opacity: 0.9,
          dashArray: "7 6",
        }
      )
        .bindTooltip(
          `P1 · ${escapeHtml(p1.supplier.name)} · ${p1.distanceKm} km (~${p1.estimatedDrivingMins} min)`,
          { sticky: true }
        )
        .addTo(layerGroup);
    }

    // Central warehouse pin (Yeshwanthpur) — sits slightly above Peenya without hiding P1 Red
    const warehouseIcon = L.divIcon({
      className: "rf-div-icon",
      iconSize: [74, 24],
      iconAnchor: [37, -10],
      html: `
        <div style="
          padding:0 7px;height:22px;border-radius:5px;
          background:#1C1C1A;color:#FFFFFF;
          border:1.5px solid #FFFFFF;
          box-shadow:0 2px 6px rgba(17,24,39,0.28);
          display:flex;align-items:center;justify-content:center;
          font-size:9px;font-weight:700;letter-spacing:0.06em;white-space:nowrap;">
          HUB · BLR
        </div>
      `,
    });

    L.marker([warehouse.lat, warehouse.lng], {
      icon: warehouseIcon,
      zIndexOffset: 750,
    })
      .bindPopup(
        `<div style="font-size:12px;line-height:1.5;color:#1C1C1A;min-width:190px;">
          <div style="font-weight:700;font-size:13px;">${escapeHtml(warehouse.name)}</div>
          <div style="color:#6B6B66;">Central fulfillment warehouse</div>
          <div style="margin-top:4px;color:#1C1C1A;font-variant-numeric:tabular-nums;">
            ${warehouse.lat.toFixed(4)}, ${warehouse.lng.toFixed(4)}
          </div>
        </div>`
      )
      .addTo(layerGroup);

    // Supplier priority markers
    for (const item of rankedSuppliers) {
      boundsPoints.push([item.supplier.lat, item.supplier.lng]);
      const isSelected = item.supplier.id === selectedSupplierId;
      const isP1 = item.tier === "P1";
      const showLabel = isP1 || isSelected;
      const badgeText = item.rank !== null ? String(item.rank) : "×";
      const size = isP1 ? 32 : isSelected ? 30 : item.tier === "OOS" ? 22 : 26;
      const shortName = shortAreaLabel(item.supplier.area);

      const icon = L.divIcon({
        className: "rf-div-icon",
        iconSize: [showLabel ? 98 : size, showLabel ? 46 : size],
        iconAnchor: [showLabel ? 49 : size / 2, size / 2],
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;cursor:pointer;">
            <div style="position:relative;display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;">
              ${
                isP1
                  ? `<span style="position:absolute;inset:-4px;border-radius:9999px;background:#DC2626;opacity:0.25;"></span>`
                  : ""
              }
              <div style="
                position:relative;
                width:${size}px;height:${size}px;border-radius:9999px;
                background:${item.colorHex};color:#FFFFFF;
                border:${isSelected ? "2.5px solid #1C1C1A" : "2px solid #FFFFFF"};
                box-shadow:0 2px 8px rgba(17,24,39,0.28);
                display:flex;align-items:center;justify-content:center;
                font-size:${isP1 ? "13px" : "11px"};font-weight:700;
                font-variant-numeric:tabular-nums;">
                ${escapeHtml(badgeText)}
              </div>
            </div>
            ${
              showLabel
                ? `<div style="
                    margin-top:2px;padding:1px 5px;border-radius:8px;
                    background:${isSelected || isP1 ? "#1C1C1A" : "rgba(255,255,255,0.94)"};
                    color:${isSelected || isP1 ? "#FFFFFF" : "#0F6E57"};
                    font-size:10px;font-weight:600;white-space:nowrap;
                    box-shadow:0 1px 3px rgba(0,0,0,0.14);">
                    ${escapeHtml(shortName)}
                  </div>`
                : ""
            }
          </div>
        `,
      });

      // Strict priority layering: P1 > Selected > P2 > P3 > OOS
      const zOffset = isP1
        ? 1000
        : isSelected
        ? 950
        : item.tier === "P2"
        ? 600
        : item.tier === "P3"
        ? 400
        : 50;

      const marker = L.marker([item.supplier.lat, item.supplier.lng], {
        icon,
        zIndexOffset: zOffset,
      });

      marker.bindTooltip(
        `${escapeHtml(item.supplier.name)} · ${
          item.tier === "OOS" ? "Out of stock" : `${item.tier} (${item.breakdown.totalScore}/100)`
        }`,
        { direction: "top", offset: [0, -14] }
      );

      const tierPill =
        item.tier === "OOS"
          ? `<span style="display:inline-block;padding:1px 6px;border-radius:9999px;background:#E8E8E3;color:#6B6B66;font-weight:600;font-size:10px;">Out of stock</span>`
          : `<span style="display:inline-block;padding:1px 6px;border-radius:9999px;background:${item.colorHex}1A;color:${item.colorHex};font-weight:700;font-size:10px;">${escapeHtml(item.tier)} · ${item.breakdown.totalScore}/100</span>`;

      marker.bindPopup(
        `<div style="font-size:12px;line-height:1.5;color:#1C1C1A;min-width:210px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <strong style="font-size:13px;">${escapeHtml(item.supplier.name)}</strong>
            ${tierPill}
          </div>
          <div style="color:#6B6B66;font-size:11px;margin-top:2px;">
            ${escapeHtml(item.supplier.area)} · ${escapeHtml(item.supplier.phone)}
          </div>
          <div style="margin-top:8px;padding-top:6px;border-top:1px solid #E2E2E2;font-variant-numeric:tabular-nums;display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;font-size:11px;">
            <div><span style="color:#6B6B66;">Distance</span> <strong>${item.distanceKm} km</strong></div>
            <div><span style="color:#6B6B66;">ETA</span> <strong>${item.quote.leadTimeHours}h</strong></div>
            <div><span style="color:#6B6B66;">Landed</span> <strong>₹${item.unitLandedCost}</strong></div>
            <div><span style="color:#6B6B66;">Margin</span> <strong>${item.netMarginPct}%</strong></div>
          </div>
        </div>`
      );

      marker.on("click", () => {
        onSelectRef.current(item.supplier.id);
      });

      marker.addTo(layerGroup);
    }

    if (!hasFittedRef.current && boundsPoints.length > 1) {
      map.fitBounds(L.latLngBounds(boundsPoints), {
        padding: [42, 42],
        maxZoom: 12,
      });
      hasFittedRef.current = true;
    }
  }, [warehouse, rankedSuppliers, selectedSupplierId]);

  return (
    <div className="relative h-[500px] w-full overflow-hidden rounded-xl border border-[#E2E2E2] bg-[#EEF1F4] lg:h-[620px]">
      {tileOffline && (
        <div
          className="pointer-events-none absolute inset-0 z-[1]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #C5C5C5 1px, transparent 1px), linear-gradient(to bottom, #C5C5C5 1px, transparent 1px)",
            backgroundSize: "32px 32px",
          }}
        />
      )}

      <div ref={containerRef} className="h-full w-full" />

      {/* Top-right style switcher (free Esri Minimal vs Streets) */}
      <div className="pointer-events-auto absolute right-3 top-3 z-[400] flex items-center rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)]/95 p-0.5 shadow-sm backdrop-blur">
        <button
          type="button"
          onClick={() => setMapStyle("minimal")}
          className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
            mapStyle === "minimal"
              ? "bg-[#1C1C1A] text-white"
              : "text-[#6B6B66] hover:text-[#1C1C1A]"
          }`}
        >
          Minimal
        </button>
        <button
          type="button"
          onClick={() => setMapStyle("streets")}
          className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
            mapStyle === "streets"
              ? "bg-[#1C1C1A] text-white"
              : "text-[#6B6B66] hover:text-[#1C1C1A]"
          }`}
        >
          Streets
        </button>
      </div>

      {/* Bottom-left minimal inline legend */}
      <div className="pointer-events-auto absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-[#E2E2E2] bg-white shadow-[0_1px_2px_rgba(28,28,26,0.04),0_8px_24px_-16px_rgba(28,28,26,0.1)]/95 px-3 py-1.5 text-[11px] font-medium text-[#1C1C1A] shadow-sm backdrop-blur">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" />
          P1 Buy first
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#EA580C]" />
          P2 Backup
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#2563EB]" />
          P3 Alternate
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#94A3B8]" />
          Out of stock
        </span>
      </div>

      {tileOffline && (
        <div className="pointer-events-none absolute left-3 top-3 z-[400] rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1.5 text-xs font-medium text-[#92400E]">
          Map tiles unreachable — showing exact Bangalore coordinates on local grid.
        </div>
      )}
    </div>
  );
}
