"use client";
import { MapContainer, TileLayer, CircleMarker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { Navigation, Phone, Clock, Star } from "lucide-react";
import { TYPE_COLORS, type PlaceRow } from "@/components/map-shared";

export default function CareMap({
  center, userLocation, places,
}: {
  center: [number, number];
  userLocation: [number, number] | null;
  places: PlaceRow[];
}) {
  return (
    <MapContainer center={center} zoom={13} className="h-full w-full" scrollWheelZoom>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {userLocation && (
        <CircleMarker center={userLocation} radius={9}
          pathOptions={{ color: "#ffffff", weight: 3, fillColor: "#2563eb", fillOpacity: 1 }}>
          <Popup><span className="text-sm font-medium">You are here</span></Popup>
        </CircleMarker>
      )}

      {places.map(p => {
        const lat = parseFloat(p.latitude);
        const lng = parseFloat(p.longitude);
        const color = TYPE_COLORS[p.type] || "#475569";
        return (
          <CircleMarker key={p.id} center={[lat, lng]} radius={8}
            pathOptions={{ color: "#ffffff", weight: 2, fillColor: color, fillOpacity: 0.95 }}>
            <Popup>
              <div className="min-w-[200px]">
                <div className="font-semibold text-slate-900 text-sm">{p.name}</div>
                <div className="text-xs capitalize mb-1.5" style={{ color }}>{p.type}{p.emergency_room ? " · ER available" : ""}</div>
                {p.address && <div className="text-xs text-slate-600 mb-1">{p.address}</div>}
                <div className="space-y-0.5 text-xs text-slate-500">
                  {p.phone && <div className="flex items-center gap-1"><Phone className="w-3 h-3" />{p.phone}</div>}
                  <div className="flex items-center gap-1"><Clock className="w-3 h-3" />{p.open_24h ? "Open 24 hours" : p.hours || "Hours unknown"}</div>
                  {p.rating && <div className="flex items-center gap-1"><Star className="w-3 h-3 text-amber-400" />{parseFloat(p.rating).toFixed(1)}</div>}
                  <div>{parseFloat(p.distance_km).toFixed(1)} km away</div>
                </div>
                <a href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`}
                  target="_blank" rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium !text-white no-underline">
                  <Navigation className="w-3 h-3" /> Get directions
                </a>
              </div>
            </Popup>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
