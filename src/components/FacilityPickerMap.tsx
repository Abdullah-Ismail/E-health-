"use client";
import { useEffect } from "react";
import { MapContainer, TileLayer, CircleMarker, Popup, Tooltip, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";

import { FACILITY_COLORS, FACILITY_TYPE_LABEL } from "@/components/town-shared";

export interface PickerFacility {
  id: string; name: string; name_ar: string | null; type: string; ownership: string; district: string | null;
  latitude: string; longitude: string; emergency_room: boolean; doctor_count: number; distance_km: number | null;
}

/** Keeps the highlighted facility in view without jumping the map around. */
function PanTo({ point }: { point: [number, number] | null }) {
  const map = useMap();
  useEffect(() => { if (point && !map.getBounds().pad(-0.1).contains(point)) map.panTo(point, { duration: 0.4 }); }, [point, map]);
  return null;
}

/** On first render, frame every facility and the patient's home. */
function FitAll({ points }: { points: [number, number][] }) {
  const map = useMap();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (points.length > 1) map.fitBounds(points, { padding: [28, 28] }); }, [map]);
  return null;
}

export default function FacilityPickerMap({ facilities, home, highlighted, onHighlight, onChoose }: {
  facilities: PickerFacility[];
  home: { district: string; lat: number; lng: number } | null;
  highlighted: string | null;
  onHighlight: (id: string) => void;
  onChoose: (id: string) => void;
}) {
  const pts = facilities.filter(f => f.latitude && f.longitude);
  const center: [number, number] = home
    ? [home.lat, home.lng]
    : pts.length
      ? [pts.reduce((s, f) => s + parseFloat(f.latitude), 0) / pts.length, pts.reduce((s, f) => s + parseFloat(f.longitude), 0) / pts.length]
      : [32.482, 44.432];
  const hl = pts.find(f => f.id === highlighted);

  return (
    <MapContainer center={center} zoom={14} className="h-full w-full rounded-xl" scrollWheelZoom={false}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitAll points={[...pts.map(f => [parseFloat(f.latitude), parseFloat(f.longitude)] as [number, number]), ...(home ? [[home.lat, home.lng] as [number, number]] : [])]} />
      <PanTo point={hl ? [parseFloat(hl.latitude), parseFloat(hl.longitude)] : null} />
      {home && (
        <CircleMarker center={[home.lat, home.lng]} radius={7}
          pathOptions={{ color: "#0f172a", weight: 3, fillColor: "#facc15", fillOpacity: 1 }}>
          <Tooltip direction="top" offset={[0, -6]} permanent>Home · {home.district}</Tooltip>
        </CircleMarker>
      )}
      {pts.map(f => {
        const color = FACILITY_COLORS[f.type] || "#475569";
        const base = f.type === "hospital" ? 12 : 9;
        const on = highlighted === f.id;
        return (
          <CircleMarker key={f.id} center={[parseFloat(f.latitude), parseFloat(f.longitude)]} radius={on ? base + 5 : base}
            eventHandlers={{ click: () => onHighlight(f.id) }}
            pathOptions={{ color: "#ffffff", weight: on ? 4 : 2, fillColor: color, fillOpacity: 0.95 }}>
            <Tooltip direction="top" offset={[0, -8]}>{f.name}</Tooltip>
            <Popup>
              <div className="min-w-[200px]">
                <div className="font-semibold text-slate-900 text-sm">{f.name}</div>
                {f.name_ar && <div className="text-xs text-slate-500" dir="rtl">{f.name_ar}</div>}
                <div className="text-xs mt-1" style={{ color }}>
                  {FACILITY_TYPE_LABEL[f.type] || f.type} · {f.ownership}{f.emergency_room ? " · 24h ER" : ""}
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  {f.district}{f.distance_km !== null ? ` · ${f.distance_km} km from home` : ""}
                </div>
                <button type="button" onClick={() => onChoose(f.id)}
                  className="mt-2 w-full rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700">
                  Book here
                </button>
              </div>
            </Popup>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
