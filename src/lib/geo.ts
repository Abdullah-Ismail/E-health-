// Town geography helpers. District centroids for Al-Rafidain (the simulated
// town seeded by scripts/seed-town.js). Used to estimate how far each facility
// is from a patient's home district when booking.

export const DISTRICT_CENTROIDS: Record<string, { lat: number; lng: number }> = {
  "Hay Al-Jamiaa":     { lat: 32.4928, lng: 44.4378 },
  "Hay Al-Muallimeen": { lat: 32.4748, lng: 44.4382 },
  "Hay Al-Zahraa":     { lat: 32.4884, lng: 44.4502 },
  "Hay Al-Shuhada":    { lat: 32.4688, lng: 44.4240 },
  "Hay Al-Askari":     { lat: 32.4863, lng: 44.4283 },
  "Al-Souq Al-Kabir":  { lat: 32.4806, lng: 44.4222 },
};

/** Great-circle distance in kilometres. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
