"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Search, MapPin, Heart, FlaskConical, Pill, Ambulance, Navigation, Phone, Star } from "lucide-react";
import { TYPE_COLORS, type PlaceRow } from "@/components/map-shared";

// Leaflet touches `window` — must render client-side only
const CareMap = dynamic(() => import("@/components/CareMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full flex items-center justify-center text-sm text-slate-400 bg-slate-100">Loading map…</div>,
});

const AMMAN: [number, number] = [31.9539, 35.9106];

const categories = [
  { id: "", label: "All", icon: MapPin },
  { id: "hospital", label: "Hospitals", icon: Heart },
  { id: "lab", label: "Labs", icon: FlaskConical },
  { id: "pharmacy", label: "Pharmacies", icon: Pill },
  { id: "emergency", label: "Emergency", icon: Ambulance },
];

export default function MapPage() {
  const [places, setPlaces] = useState<PlaceRow[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [radius, setRadius] = useState(10);
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [center, setCenter] = useState<[number, number]>(AMMAN);
  const [locStatus, setLocStatus] = useState<"pending" | "granted" | "denied">("pending");

  // Ask for the user's location once (10.3)
  useEffect(() => {
    if (!("geolocation" in navigator)) { setLocStatus("denied"); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setUserLocation(loc);
        setCenter(loc);
        setLocStatus("granted");
      },
      () => setLocStatus("denied"),
      { timeout: 8000 }
    );
  }, []);

  const load = useCallback(async () => {
    const [lat, lng] = userLocation ?? AMMAN;
    const params = new URLSearchParams({ lat: String(lat), lng: String(lng), radius: String(radius) });
    if (category) params.set("type", category);
    const res = await fetch(`/api/map/places?${params}`);
    const data = await res.json();
    if (data.success) setPlaces(data.data);
  }, [userLocation, radius, category]);

  useEffect(() => {
    if (locStatus === "pending") return; // wait for the geolocation answer
    load();
  }, [load, locStatus]);

  // Real-time name filter over the loaded markers (10.5)
  const visible = useMemo(
    () => places.filter(p => !search.trim() || p.name.toLowerCase().includes(search.trim().toLowerCase())),
    [places, search]
  );

  return (
    <div className="flex h-screen">
      {/* Left panel */}
      <div className="w-96 shrink-0 border-r border-slate-200 bg-white flex flex-col">
        <div className="px-6 py-5 border-b border-slate-100">
          <h1 className="text-xl font-bold text-slate-900">Nearby care</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {locStatus === "granted" ? "Showing places near your location" : locStatus === "denied" ? "Location off — showing central Amman" : "Locating you…"}
          </p>
          <div className="relative mt-4">
            <Search className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
            <input value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search by name…"
              className="w-full rounded-xl border border-slate-200 pl-10 pr-4 py-2.5 text-sm outline-none focus:border-health-400 focus:ring-1 focus:ring-health-400" />
          </div>
          <div className="flex gap-1.5 mt-3 flex-wrap">
            {categories.map(c => (
              <button key={c.id} onClick={() => setCategory(c.id)}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  category === c.id ? "bg-health-600 text-white border-health-600" : "bg-white text-slate-600 border-slate-200 hover:border-health-300"}`}>
                <c.icon className="w-3 h-3" /> {c.label}
              </button>
            ))}
          </div>
          <div className="mt-4">
            <div className="flex justify-between text-xs text-slate-500 mb-1">
              <span>Search radius</span><span className="font-medium text-slate-700">{radius} km</span>
            </div>
            <input type="range" min={1} max={20} value={radius} onChange={e => setRadius(parseInt(e.target.value))}
              className="w-full accent-health-600" />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {visible.length === 0 && <p className="p-6 text-sm text-slate-400">No places found — try widening the radius.</p>}
          {visible.map(p => (
            <div key={p.id} className="border-b border-slate-50 px-6 py-4 hover:bg-slate-50">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: TYPE_COLORS[p.type] || "#475569" }} />
                    <span className="text-sm font-semibold text-slate-900 truncate">{p.name}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{p.address}</div>
                  <div className="flex items-center gap-3 mt-1 text-[11px] text-slate-400 flex-wrap">
                    <span className="capitalize">{p.type}</span>
                    {p.open_24h ? <span className="text-green-600 font-medium">Open 24h</span> : p.hours && <span>{p.hours}</span>}
                    {p.rating && <span className="flex items-center gap-0.5"><Star className="w-3 h-3 text-amber-400 fill-amber-400" />{parseFloat(p.rating).toFixed(1)}</span>}
                    {p.phone && <span className="flex items-center gap-0.5"><Phone className="w-3 h-3" />{p.phone}</span>}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-semibold text-slate-700">{parseFloat(p.distance_km).toFixed(1)} km</div>
                  <a href={`https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`}
                    target="_blank" rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-[11px] text-health-700 hover:underline">
                    <Navigation className="w-3 h-3" /> Directions
                  </a>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Map */}
      <div className="flex-1 relative z-0">
        <CareMap center={center} userLocation={userLocation} places={visible} />
      </div>
    </div>
  );
}
