// Shared between the map page and the Leaflet component. Kept free of any
// leaflet imports so pages can import it without pulling Leaflet into SSR.

export interface PlaceRow {
  id: string; name: string; type: string; address: string | null; phone: string | null;
  latitude: string; longitude: string; rating: string | null; open_24h: boolean;
  hours: string | null; emergency_room: boolean; distance_km: string;
}

// Marker colors by place type (10.4)
export const TYPE_COLORS: Record<string, string> = {
  hospital: "#dc2626",  // red
  lab: "#9333ea",       // purple
  pharmacy: "#16a34a",  // green
  emergency: "#ea580c", // orange
};
