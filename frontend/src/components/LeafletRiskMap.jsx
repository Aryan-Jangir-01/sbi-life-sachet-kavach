import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair, Globe, Layers, Map as MapIcon } from "lucide-react";
import { formatINR } from "@/lib/utils";

const MAP_STYLE_OPTIONS = [
  { id: "street", label: "Map", icon: MapIcon },
  { id: "satellite", label: "Satellite", icon: Globe },
  { id: "hybrid", label: "Hybrid (Sat+Labels)", icon: Layers },
];

const POPUP_OPTIONS = {
  maxWidth: 270,
  minWidth: 215,
  closeButton: true,
  autoPan: true,
  autoPanPaddingTopLeft: [16, 58],
  autoPanPaddingBottomRight: [16, 42],
};

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeCoords(hub) {
  const rawLat = Number(hub?.lat);
  const rawLon = Number(hub?.lon);
  return {
    lat: Number.isFinite(rawLat) ? rawLat : 12.9716,
    lon: Number.isFinite(rawLon) ? rawLon : 77.5946,
  };
}

function getPinSourceMeta(pinSource, locationAccuracyM) {
  const accuracyNum = Number(locationAccuracyM);
  const hasAcc = Number.isFinite(accuracyNum) && accuracyNum > 0;

  switch (pinSource) {
    case "gps":
      return {
        label: hasAcc ? `Live GPS (±${Math.round(accuracyNum)}m)` : "Live GPS",
        bg: "#E0F2FE",
        color: "#0369A1",
        border: "#7DD3FC",
        accent: "#0284C7",
      };
    case "search":
      return {
        label: "Searched Location",
        bg: "#EEF2FF",
        color: "#4338CA",
        border: "#A5B4FC",
        accent: "#4F46E5",
      };
    case "map-click":
      return {
        label: "Map Pin",
        bg: "#FEF3C7",
        color: "#B45309",
        border: "#FCD34D",
        accent: "#D97706",
      };
    default:
      return {
        label: "City Hub",
        bg: "#ECFDF5",
        color: "#047857",
        border: "#6EE7B7",
        accent: "#059669",
      };
  }
}

function formatTermCoverLabel(activeCoverAmount) {
  const amount = Number(activeCoverAmount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return "Pending 1st Ride";
  }
  if (amount >= 100000) {
    const lakhs = amount / 100000;
    const lakhText = Number.isInteger(lakhs) ? `${lakhs}L` : `${lakhs.toFixed(1)}L`;
    return `₹${lakhText} (${formatINR(amount)})`;
  }
  return formatINR(amount);
}

function buildPinIcon(isHighRisk, pinSource) {
  const sourceMeta = getPinSourceMeta(pinSource, null);
  const pinFill = isHighRisk ? "#EA580C" : "#059669";
  const pinDark = isHighRisk ? "#9A3412" : "#065F46";
  const haloColor = isHighRisk
    ? "rgba(249, 115, 22, 0.55)"
    : "rgba(16, 185, 129, 0.55)";
  const ringBorder = isHighRisk ? "#F97316" : "#10B981";
  const centerDot = pinSource === "gps" ? "#0284C7" : sourceMeta.accent;

  return L.divIcon({
    className: "sbi-pinpoint-wrapper",
    iconSize: [48, 56],
    iconAnchor: [24, 48],
    popupAnchor: [0, -46],
    html: `
      <div style="position:relative;width:48px;height:56px;pointer-events:auto;">
        <div
          class="sbi-map-radar-ring"
          style="position:absolute;left:24px;top:48px;width:30px;height:30px;margin-left:-15px;margin-top:-15px;border-radius:9999px;background:${haloColor};border:2px solid ${ringBorder};pointer-events:none;"
        ></div>
        <div
          style="position:absolute;left:24px;top:48px;width:12px;height:12px;margin-left:-6px;margin-top:-6px;border-radius:9999px;background:#ffffff;border:2.5px solid ${pinDark};box-shadow:0 0 0 2px rgba(15,30,70,0.28);pointer-events:none;"
        ></div>
        <div
          style="position:absolute;left:24px;top:48px;width:4px;height:4px;margin-left:-2px;margin-top:-2px;border-radius:9999px;background:${centerDot};pointer-events:none;"
        ></div>
        <div
          style="position:absolute;left:13px;top:47.5px;width:22px;height:1px;background:rgba(255,255,255,0.85);box-shadow:0 0 2px rgba(15,23,42,0.75);pointer-events:none;"
        ></div>
        <div
          style="position:absolute;left:23.5px;top:42px;width:1px;height:12px;background:rgba(255,255,255,0.85);box-shadow:0 0 2px rgba(15,23,42,0.75);pointer-events:none;"
        ></div>
        <svg
          class="sbi-pin-drop"
          width="34"
          height="44"
          viewBox="0 0 34 44"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          style="position:absolute;left:7px;top:3px;filter:drop-shadow(0 5px 8px rgba(15,23,42,0.55));"
        >
          <path
            d="M17 2C8.716 2 2 8.716 2 17C2 28.25 17 42 17 42C17 42 32 28.25 32 17C32 8.716 25.284 2 17 2Z"
            fill="${pinFill}"
            stroke="#FFFFFF"
            stroke-width="2.6"
          />
          <circle cx="17" cy="17" r="6.5" fill="#FFFFFF" />
          <circle cx="17" cy="17" r="3" fill="${pinDark}" />
        </svg>
      </div>
    `,
  });
}

function buildPopupHtml({
  hub,
  lat,
  lon,
  isHighRisk,
  weatherCondition,
  riskScore,
  activeCoverAmount,
  riderName,
  pinSource,
  locationAccuracyM,
}) {
  const locationName = escapeHtml(hub?.name || "Delivery Zone");
  const pinnedAddress = escapeHtml(
    hub?.address || hub?.hubLabel || "Pinned India Delivery Location"
  );
  const coordText = escapeHtml(`${lat.toFixed(5)}, ${lon.toFixed(5)}`);
  const sourceMeta = getPinSourceMeta(pinSource, locationAccuracyM);
  const coverLabel = escapeHtml(formatTermCoverLabel(activeCoverAmount));
  const riskPct = Math.round((Number(riskScore) || 0) * 100);
  const riskText = escapeHtml(
    `${riskPct}% (${isHighRisk ? "2x Surge" : "Normal"})`
  );
  const weatherText = escapeHtml(weatherCondition || "Clear Sky");
  const riderText = escapeHtml(riderName || "Gig Partner");

  return `
    <div style="font-family:Inter,system-ui,sans-serif;min-width:210px;max-width:255px;line-height:1.4;">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:6px;margin-bottom:4px;">
        <div style="font-weight:700;color:#0F1E46;font-size:13px;line-height:1.25;">${locationName}</div>
        <span style="display:inline-block;flex-shrink:0;padding:1px 6px;border-radius:9999px;font-size:10px;font-weight:700;background:${sourceMeta.bg};color:${sourceMeta.color};border:1px solid ${sourceMeta.border};">
          ${escapeHtml(sourceMeta.label)}
        </span>
      </div>
      <div style="color:#475569;font-size:11px;margin-bottom:6px;">${pinnedAddress}</div>
      <div style="display:inline-block;background:#F1F5F9;border:1px solid #E2E8F0;border-radius:6px;padding:2px 6px;font-family:ui-monospace,SFMono-Regular,monospace;font-size:10px;color:#0F172A;margin-bottom:6px;">
        ${coordText}
      </div>
      <div style="border-top:1px solid #E2E8F0;padding-top:5px;display:grid;gap:2px;">
        <div style="font-size:11px;color:#0F172A;"><b>Rider:</b> ${riderText}</div>
        <div style="font-size:11px;color:#0F172A;"><b>Weather:</b> ${weatherText}</div>
        <div style="font-size:11px;color:#0F172A;"><b>ML Risk:</b> <span style="font-weight:600;color:${
          isHighRisk ? "#C2410C" : "#047857"
        };">${riskText}</span></div>
        <div style="font-size:11px;color:#047857;font-weight:700;margin-top:2px;">
          Active Term Cover: ${coverLabel}
        </div>
      </div>
    </div>
  `;
}

export function LeafletRiskMap({
  hub,
  isHighRisk = false,
  weatherCondition = "Clear Sky",
  riskScore = 0.25,
  activeCoverAmount = 0,
  riderName = "Gig Partner",
  mapStyle = "hybrid",
  onMapStyleChange,
  zoomLevel = 14,
  pinSource = "hub",
  locationAccuracyM = null,
  autoOpenPopup = true,
  onMapClickLocation,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef(null);
  const circleRef = useRef(null);
  const accuracyCircleRef = useRef(null);
  const markerRef = useRef(null);
  const onMapClickRef = useRef(onMapClickLocation);
  const autoOpenPopupRef = useRef(autoOpenPopup);
  const moveEndHandlerRef = useRef(null);
  const lastCameraRef = useRef({ lat: null, lon: null, zoom: null });
  const lastPinSourceRef = useRef(pinSource);

  const [internalStyle, setInternalStyle] = useState(mapStyle || "hybrid");

  useEffect(() => {
    if (mapStyle) {
      setInternalStyle(mapStyle);
    }
  }, [mapStyle]);

  useEffect(() => {
    onMapClickRef.current = onMapClickLocation;
  }, [onMapClickLocation]);

  useEffect(() => {
    autoOpenPopupRef.current = autoOpenPopup;
  }, [autoOpenPopup]);

  const activeMapStyle =
    mapStyle && onMapStyleChange ? mapStyle : internalStyle;

  const handleStyleSelect = (e, nextStyle) => {
    e.stopPropagation();
    setInternalStyle(nextStyle);
    onMapStyleChange?.(nextStyle);
  };

  const stopMapEvent = (e) => {
    e.stopPropagation();
  };

  const { lat, lon } = normalizeCoords(hub);
  const safeZoom =
    Number.isFinite(Number(zoomLevel)) && Number(zoomLevel) > 0
      ? Number(zoomLevel)
      : 14;

  // Initialize Leaflet map, tile layers, shift zone, accuracy ring, and draggable pinpoint marker once.
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [lat, lon],
      zoom: safeZoom,
      zoomControl: false,
      scrollWheelZoom: false,
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);

    if (!map.getPane("labelsOverlay")) {
      const labelsPane = map.createPane("labelsOverlay");
      labelsPane.style.zIndex = "450";
      labelsPane.style.pointerEvents = "none";
    }

    const streetLayer = L.tileLayer(
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19,
      }
    );

    const satelliteLayer = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar",
        maxZoom: 19,
      }
    );

    const labelsLayer = L.tileLayer(
      "https://{s}.basemaps.cartocdn.com/light_only_labels/{z}/{x}/{y}{r}.png",
      {
        attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
        subdomains: "abcd",
        maxZoom: 19,
        pane: "labelsOverlay",
      }
    );

    layersRef.current = { streetLayer, satelliteLayer, labelsLayer };

    if (activeMapStyle === "street") {
      streetLayer.addTo(map);
    } else if (activeMapStyle === "satellite") {
      satelliteLayer.addTo(map);
    } else {
      satelliteLayer.addTo(map);
      labelsLayer.addTo(map);
    }

    const isSat = activeMapStyle !== "street";
    const circle = L.circle([lat, lon], {
      radius: 2100,
      color: isHighRisk ? (isSat ? "#F59E0B" : "#D97706") : isSat ? "#34D399" : "#059669",
      fillColor: isHighRisk ? "#EF4444" : "#10B981",
      fillOpacity: isSat ? (isHighRisk ? 0.2 : 0.14) : isHighRisk ? 0.22 : 0.16,
      weight: isHighRisk ? 2.5 : 2,
    }).addTo(map);

    const accValue = Number(locationAccuracyM);
    const accuracyCircle = L.circle([lat, lon], {
      radius: Number.isFinite(accValue) && accValue > 0 ? Math.max(15, accValue) : 40,
      color: "#38BDF8",
      fillColor: "#0EA5E9",
      fillOpacity: 0.16,
      weight: 2,
      dashArray: "5 5",
    });
    if (Number.isFinite(accValue) && accValue > 0) {
      accuracyCircle.addTo(map);
    }

    const marker = L.marker([lat, lon], {
      icon: buildPinIcon(isHighRisk, pinSource),
      draggable: true,
      zIndexOffset: 500,
    }).addTo(map);

    const initialPopupHtml = buildPopupHtml({
      hub,
      lat,
      lon,
      isHighRisk,
      weatherCondition,
      riskScore,
      activeCoverAmount,
      riderName,
      pinSource,
      locationAccuracyM,
    });
    marker.bindPopup(initialPopupHtml, POPUP_OPTIONS);

    map.on("click", (ev) => {
      const nextLat = Number(ev.latlng.lat.toFixed(6));
      const nextLon = Number(ev.latlng.lng.toFixed(6));
      onMapClickRef.current?.({ lat: nextLat, lon: nextLon });
    });

    marker.on("dragend", (ev) => {
      const pos = ev.target.getLatLng();
      const nextLat = Number(pos.lat.toFixed(6));
      const nextLon = Number(pos.lng.toFixed(6));
      onMapClickRef.current?.({ lat: nextLat, lon: nextLon });
    });

    mapRef.current = map;
    circleRef.current = circle;
    accuracyCircleRef.current = accuracyCircle;
    markerRef.current = marker;
    lastCameraRef.current = { lat, lon, zoom: safeZoom };
    lastPinSourceRef.current = pinSource;

    const timer = window.setTimeout(() => {
      map.invalidateSize();
      if (autoOpenPopupRef.current) {
        marker.openPopup();
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      if (moveEndHandlerRef.current) {
        map.off("moveend", moveEndHandlerRef.current);
        moveEndHandlerRef.current = null;
      }
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
      circleRef.current = null;
      accuracyCircleRef.current = null;
      markerRef.current = null;
    };
    // Initialize map instance once on mount; prop updates are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch tile layers cleanly when activeMapStyle changes.
  useEffect(() => {
    const map = mapRef.current;
    const layers = layersRef.current;
    if (!map || !layers) return;

    const { streetLayer, satelliteLayer, labelsLayer } = layers;

    if (activeMapStyle === "street") {
      if (map.hasLayer(satelliteLayer)) map.removeLayer(satelliteLayer);
      if (map.hasLayer(labelsLayer)) map.removeLayer(labelsLayer);
      if (!map.hasLayer(streetLayer)) streetLayer.addTo(map);
    } else if (activeMapStyle === "satellite") {
      if (map.hasLayer(streetLayer)) map.removeLayer(streetLayer);
      if (map.hasLayer(labelsLayer)) map.removeLayer(labelsLayer);
      if (!map.hasLayer(satelliteLayer)) satelliteLayer.addTo(map);
    } else {
      if (map.hasLayer(streetLayer)) map.removeLayer(streetLayer);
      if (!map.hasLayer(satelliteLayer)) satelliteLayer.addTo(map);
      if (!map.hasLayer(labelsLayer)) labelsLayer.addTo(map);
    }
  }, [activeMapStyle]);

  // Update pinpoint marker, circles, popup telemetry, and smooth camera flyTo.
  useEffect(() => {
    const map = mapRef.current;
    const circle = circleRef.current;
    const accuracyCircle = accuracyCircleRef.current;
    const marker = markerRef.current;
    if (!map || !circle || !marker) return;

    const isSat = activeMapStyle !== "street";
    circle.setLatLng([lat, lon]);
    circle.setStyle({
      color: isHighRisk ? (isSat ? "#F59E0B" : "#D97706") : isSat ? "#34D399" : "#059669",
      fillColor: isHighRisk ? "#EF4444" : "#10B981",
      fillOpacity: isSat ? (isHighRisk ? 0.22 : 0.14) : isHighRisk ? 0.24 : 0.16,
      weight: isHighRisk ? 2.5 : 2,
    });

    if (accuracyCircle) {
      const accValue = Number(locationAccuracyM);
      if (Number.isFinite(accValue) && accValue > 0) {
        accuracyCircle.setLatLng([lat, lon]);
        accuracyCircle.setRadius(Math.max(15, accValue));
        if (!map.hasLayer(accuracyCircle)) {
          accuracyCircle.addTo(map);
        }
      } else if (map.hasLayer(accuracyCircle)) {
        map.removeLayer(accuracyCircle);
      }
    }

    marker.setLatLng([lat, lon]);
    marker.setIcon(buildPinIcon(isHighRisk, pinSource));

    const popupHtml = buildPopupHtml({
      hub,
      lat,
      lon,
      isHighRisk,
      weatherCondition,
      riskScore,
      activeCoverAmount,
      riderName,
      pinSource,
      locationAccuracyM,
    });

    if (marker.getPopup()) {
      marker.setPopupContent(popupHtml);
    } else {
      marker.bindPopup(popupHtml, POPUP_OPTIONS);
    }

    const prev = lastCameraRef.current;
    const coordsChanged =
      prev.lat === null ||
      Math.abs(prev.lat - lat) > 1e-6 ||
      Math.abs(prev.lon - lon) > 1e-6;
    const zoomChanged = prev.zoom !== safeZoom;
    const sourceChanged = lastPinSourceRef.current !== pinSource;

    lastCameraRef.current = { lat, lon, zoom: safeZoom };
    lastPinSourceRef.current = pinSource;

    if (coordsChanged || zoomChanged) {
      if (moveEndHandlerRef.current) {
        map.off("moveend", moveEndHandlerRef.current);
        moveEndHandlerRef.current = null;
      }

      if (autoOpenPopupRef.current) {
        const handleMoveEnd = () => {
          moveEndHandlerRef.current = null;
          if (autoOpenPopupRef.current && markerRef.current) {
            markerRef.current.openPopup();
          }
        };
        moveEndHandlerRef.current = handleMoveEnd;
        map.once("moveend", handleMoveEnd);
      }

      map.flyTo([lat, lon], safeZoom, { duration: 0.85 });
    } else if (sourceChanged && autoOpenPopupRef.current) {
      marker.openPopup();
    }
  }, [
    hub,
    lat,
    lon,
    safeZoom,
    isHighRisk,
    weatherCondition,
    riskScore,
    activeCoverAmount,
    riderName,
    pinSource,
    locationAccuracyM,
    activeMapStyle,
  ]);

  const handleRecenterPin = (e) => {
    e.stopPropagation();
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;

    if (moveEndHandlerRef.current) {
      map.off("moveend", moveEndHandlerRef.current);
      moveEndHandlerRef.current = null;
    }

    const center = map.getCenter();
    const nearPin =
      Math.abs(center.lat - lat) < 1e-5 &&
      Math.abs(center.lng - lon) < 1e-5 &&
      map.getZoom() === safeZoom;

    if (nearPin) {
      marker.openPopup();
      return;
    }

    const handleMoveEnd = () => {
      moveEndHandlerRef.current = null;
      markerRef.current?.openPopup();
    };
    moveEndHandlerRef.current = handleMoveEnd;
    map.once("moveend", handleMoveEnd);
    map.flyTo([lat, lon], safeZoom, { duration: 0.75 });
  };

  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-900">
      <style>{`
        @keyframes sbiMapRadarPulse {
          0% {
            transform: scale(0.55);
            opacity: 0.9;
          }
          70% {
            transform: scale(1.7);
            opacity: 0;
          }
          100% {
            transform: scale(1.75);
            opacity: 0;
          }
        }
        @keyframes sbiPinHover {
          0%, 100% {
            transform: translateY(0px);
          }
          50% {
            transform: translateY(-2px);
          }
        }
        .sbi-map-radar-ring {
          animation: sbiMapRadarPulse 1.9s cubic-bezier(0.22, 1, 0.36, 1) infinite;
        }
        .sbi-pin-drop {
          animation: sbiPinHover 2.4s ease-in-out infinite;
        }
        .sbi-pinpoint-wrapper {
          background: transparent !important;
          border: none !important;
        }
      `}</style>

      <div
        ref={containerRef}
        className="h-[300px] w-full"
        aria-label={`Interactive satellite and street shift telemetry map for ${
          hub?.name || "Delivery Hub"
        }`}
      />

      {/* Top-Left Layer Switcher Pill */}
      <div
        className="absolute left-3 top-3 z-[500] flex items-center gap-0.5 rounded-xl border border-slate-200/90 bg-white/95 p-1 shadow-lg backdrop-blur-md"
        onClick={stopMapEvent}
        onMouseDown={stopMapEvent}
        onDoubleClick={stopMapEvent}
        onTouchStart={stopMapEvent}
        role="group"
        aria-label="Map layer style switcher"
      >
        {MAP_STYLE_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const isActive = activeMapStyle === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={(e) => handleStyleSelect(e, opt.id)}
              className={`flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-semibold transition-all ${
                isActive
                  ? "bg-[#0F1E46] text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
              aria-pressed={isActive}
            >
              <Icon className="h-3 w-3 shrink-0" />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {/* Bottom-Left Quick Re-center Pin Button */}
      <div
        className="absolute bottom-3 left-3 z-[500]"
        onClick={stopMapEvent}
        onMouseDown={stopMapEvent}
        onDoubleClick={stopMapEvent}
        onTouchStart={stopMapEvent}
      >
        <button
          type="button"
          onClick={handleRecenterPin}
          className="flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-[#0F1E46] shadow-lg backdrop-blur-md transition hover:bg-white active:scale-95"
        >
          <Crosshair className="h-3.5 w-3.5 text-[#059669]" />
          <span>Re-center Pin</span>
        </button>
      </div>
    </div>
  );
}
