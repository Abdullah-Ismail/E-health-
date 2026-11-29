import { query } from "@/lib/db";

/** Mask all but the last 3 digits of a phone number for identity checks at the desk. */
export function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  return digits.length <= 3 ? phone : `•••• ••• ${digits.slice(-3)}`;
}

/** Group a 12-digit national ID as 4-4-4 for display. */
export function formatNationalId(id: string): string {
  return /^\d{12}$/.test(id) ? `${id.slice(0, 4)} ${id.slice(4, 8)} ${id.slice(8)}` : id;
}

/** Today's booked visits for a patient at one facility that can still be checked in. */
export async function todaysBookingsAt(patientId: string, facilityId: string) {
  const r = await query<{
    id: string; scheduled_at: string; status: string; reason: string; checked_in_at: string | null;
    specialization: string; doctor_first_name: string; doctor_last_name: string; doctor_user_id: string;
  }>(
    `SELECT a.id, a.scheduled_at, a.status, a.reason, a.checked_in_at, d.specialization,
            u.first_name AS doctor_first_name, u.last_name AS doctor_last_name, u.id AS doctor_user_id
     FROM appointments a
     JOIN doctors d ON d.id = a.doctor_id
     JOIN users u ON u.id = d.user_id
     WHERE a.patient_id = $1
       AND COALESCE(a.facility_id, d.facility_id) = $2
       AND a.status IN ('pending','confirmed')
       AND a.scheduled_at::date = CURRENT_DATE
     ORDER BY a.scheduled_at`,
    [patientId, facilityId]
  );
  return r.rows;
}
