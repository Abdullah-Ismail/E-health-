"use client";
import { MapContainer, TileLayer, CircleMarker, Popup, Tooltip } from "react-leaflet";
import "leaflet/dist/leaflet.css";

import { FACILITY_COLORS, FACILITY_TYPE_LABEL, type TownFacility } from "@/components/town-shared";

export default function TownMap({ facilities, selected, onSelect }: {
  facilities: TownFacility[]; selected: string | null; onSelect: (id: string) => void;
}) {
  const pts = facilities.filter(f => f.latitude && f.longitude);
  const center: [number, number] = pts.length
    ? [pts.reduce((s, f) => s + parseFloat(f.latitude), 0) / pts.length, pts.reduce((s, f) => s + parseFloat(f.longitude), 0) / pts.length]
    : [32.482, 44.432];
  return (
    <MapContainer center={center} zoom={14} className="h-full w-full" scrollWheelZoom={false}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {pts.map(f => {
        const color = FACILITY_COLORS[f.type] || "#475569";
        const radius = f.type === "hospital" ? 13 : f.type === "lab" ? 8 : 10;
        return (
          <CircleMarker key={f.id} center={[parseFloat(f.latitude), parseFloat(f.longitude)]} radius={selected === f.id ? radius + 4 : radius}
            eventHandlers={{ click: () => onSelect(f.id) }}
            pathOptions={{ color: "#ffffff", weight: selected === f.id ? 4 : 2, fillColor: color, fillOpacity: 0.95 }}>
            <Tooltip direction="top" offset={[0, -8]}>{f.name}</Tooltip>
            <Popup>
              <div className="min-w-[210px]">
                <div className="font-semibold text-slate-900 text-sm">{f.name}</div>
                {f.name_ar && <div className="text-xs text-slate-500" dir="rtl">{f.name_ar}</div>}
                <div className="text-xs mt-1" style={{ color }}>
                  {FACILITY_TYPE_LABEL[f.type] || f.type} · {f.ownership}{f.emergency_room ? " · 24h ER" : ""}
                </div>
                <div className="text-xs text-slate-500 mt-1">{f.district}</div>
                <div className="text-xs text-slate-600 mt-1.5">
                  {f.doctor_count} doctors · {f.patients} patients · {f.visits_12m} visits (12 mo)
                </div>
              </div>
            </Popup>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
