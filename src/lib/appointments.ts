import { query } from "@/lib/db";
import { addDays, format, isBefore } from "date-fns";

export interface DaySlots {
  date: string; // YYYY-MM-DD
  slots: { time: string; iso: string }[];
}

interface AvailabilityRow {
  day_of_week: number;
  start_time: string; // HH:MM:SS
  end_time: string;
  slot_mins: number;
}

/**
 * Compute free slots for a doctor over the next `days` days from
 * doctor_availability, excluding slots already booked in appointments.
 */
export async function getAvailableSlots(doctorId: string, days = 14): Promise<DaySlots[]> {
  const [availability, booked] = await Promise.all([
    query<AvailabilityRow>(
      "SELECT day_of_week, start_time, end_time, slot_mins FROM doctor_availability WHERE doctor_id = $1",
      [doctorId]
    ),
    query<{ scheduled_at: string }>(
      `SELECT scheduled_at FROM appointments
       WHERE doctor_id = $1 AND status != 'cancelled' AND scheduled_at >= NOW()`,
      [doctorId]
    ),
  ]);

  const bookedTimes = new Set(booked.rows.map((b) => new Date(b.scheduled_at).getTime()));
  const now = new Date();
  const result: DaySlots[] = [];

  for (let d = 0; d < days; d++) {
    const day = addDays(now, d);
    const dow = day.getDay();
    const dateStr = format(day, "yyyy-MM-dd");
    const windows = availability.rows.filter((a) => a.day_of_week === dow);
    if (windows.length === 0) continue;

    const slots: { time: string; iso: string }[] = [];
    for (const w of windows) {
      const step = w.slot_mins || 30;
      const start = new Date(`${dateStr}T${w.start_time}`);
      const end = new Date(`${dateStr}T${w.end_time}`);
      for (let t = new Date(start); isBefore(t, end); t = new Date(t.getTime() + step * 60_000)) {
        if (isBefore(t, now)) continue; // no past slots today
        if (bookedTimes.has(t.getTime())) continue;
        slots.push({ time: format(t, "HH:mm"), iso: t.toISOString() });
      }
    }
    slots.sort((a, b) => a.iso.localeCompare(b.iso));
    if (slots.length > 0) result.push({ date: dateStr, slots });
  }

  return result;
}

/** First free slot within the next 7 days, or null. */
export async function getNextAvailableSlot(doctorId: string): Promise<string | null> {
  const days = await getAvailableSlots(doctorId, 7);
  return days[0]?.slots[0]?.iso ?? null;
}
