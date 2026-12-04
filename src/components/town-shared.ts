// Shared between the town page and the Leaflet map. No leaflet imports here so
// the page can use it during SSR.

export interface TownFacility {
  id: string; name: string; name_ar: string | null; type: string; ownership: string; district: string | null;
  latitude: string; longitude: string; beds: number | null; emergency_room: boolean; phone: string | null;
  doctor_count: number; visits_12m: number; patients: number; er_visits: number; admissions: number; upcoming: number;
}

export const FACILITY_COLORS: Record<string, string> = {
  hospital: "#e11d48",     // rose
  primary_care: "#059669", // emerald
  clinic: "#0284c7",       // sky
  lab: "#7c3aed",          // violet
  pharmacy: "#d97706",     // amber
};
export const FACILITY_TYPE_LABEL: Record<string, string> = {
  hospital: "Hospital", primary_care: "Primary health care", clinic: "Clinic", lab: "Laboratory", pharmacy: "Pharmacy",
};
