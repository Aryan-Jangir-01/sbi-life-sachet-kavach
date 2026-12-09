import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { formatINR } from "@/lib/utils";

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function LeafletRiskMap({
  hub,
  isHighRisk,
  weatherCondition,
  riskScore,
  activeCoverAmount,
  riderName,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const circleRef = useRef(null);
  const markerRef = useRef(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [hub.lat, hub.lon],
      zoom: 13,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(map);

    const circle = L.circle([hub.lat, hub.lon], {
      radius: 2100,
      color: isHighRisk ? "#D97706" : "#059669",
      fillColor: isHighRisk ? "#EF4444" : "#10B981",
      fillOpacity: isHighRisk ? 0.22 : 0.16,
      weight: 2,
    }).addTo(map);

    const pinIcon = L.divIcon({
      className: "",
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      html: `<div style="width:28px;height:28px;border-radius:9999px;background:${
        isHighRisk ? "#D97706" : "#059669"
      };border:3px solid #ffffff;box-shadow:0 4px 12px rgba(15,30,70,0.45);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:9999px;background:#ffffff;"></div></div>`,
    });

    const marker = L.marker([hub.lat, hub.lon], { icon: pinIcon }).addTo(map);

    mapRef.current = map;
    circleRef.current = circle;
    markerRef.current = marker;

    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      circleRef.current = null;
      markerRef.current = null;
    };
    // Initialize map instance once on mount; prop updates are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const circle = circleRef.current;
    const marker = markerRef.current;
    if (!map || !circle || !marker) return;

    map.flyTo([hub.lat, hub.lon], 13, { duration: 0.65 });

    circle.setLatLng([hub.lat, hub.lon]);
    circle.setStyle({
      color: isHighRisk ? "#D97706" : "#059669",
      fillColor: isHighRisk ? "#EF4444" : "#10B981",
      fillOpacity: isHighRisk ? 0.24 : 0.16,
      weight: isHighRisk ? 2.5 : 2,
    });

    const pinIcon = L.divIcon({
      className: "",
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      html: `<div style="width:28px;height:28px;border-radius:9999px;background:${
        isHighRisk ? "#D97706" : "#059669"
      };border:3px solid #ffffff;box-shadow:0 4px 12px rgba(15,30,70,0.45);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:9999px;background:#ffffff;"></div></div>`,
    });

    marker.setLatLng([hub.lat, hub.lon]);
    marker.setIcon(pinIcon);

    const coverLabel =
      activeCoverAmount > 0 ? formatINR(activeCoverAmount) : "Pending 1st Ride";
    marker.bindPopup(
      `<div style="font-family:Inter,sans-serif;min-width:190px;line-height:1.4;">
        <div style="font-weight:700;color:#0F1E46;font-size:13px;">${escapeHtml(hub.name)} Shift Zone</div>
        <div style="color:#475569;font-size:11px;margin-bottom:6px;">${escapeHtml(hub.hubLabel)}</div>
        <div style="font-size:11px;color:#0F172A;"><b>Rider:</b> ${escapeHtml(riderName)}</div>
        <div style="font-size:11px;color:#0F172A;"><b>Weather:</b> ${escapeHtml(weatherCondition)}</div>
        <div style="font-size:11px;color:#0F172A;"><b>ML Risk:</b> ${Math.round(riskScore * 100)}% (${
          isHighRisk ? "2x High-Risk" : "Normal"
        })</div>
        <div style="font-size:11px;color:#059669;font-weight:600;margin-top:3px;">Term Cover: ${escapeHtml(
          coverLabel
        )}</div>
      </div>`
    );
  }, [hub, isHighRisk, weatherCondition, riskScore, activeCoverAmount, riderName]);

  return (
    <div
      ref={containerRef}
      className="h-[260px] w-full rounded-xl border border-slate-200 bg-slate-100"
      aria-label={`OpenStreetMap shift and weather telemetry map for ${hub.name}`}
    />
  );
}
