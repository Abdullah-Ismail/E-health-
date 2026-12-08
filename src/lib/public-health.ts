// Public health and hospital services from e-Nabız, adapted for Iraq: donation declarations,
// reports of drug side effects to the national pharmacovigilance centre, feedback to the
// Ministry, star ratings for visits, condition updates for relatives, report applications and
// pharmacies on night duty.
import { randomBytes } from "crypto";
import { query } from "@/lib/db";

export * from "@/lib/public-health-shared";
import type { DonationKind } from "@/lib/public-health-shared";

/** Short reference the patient can quote, e.g. ADR-2026-7F3A9C */
export function newReference(prefix: string) {
  return `${prefix}-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export async function activeDonations(patientId: string) {
  const r = await query<{ kind: DonationKind; organs: string[]; family_informed: boolean; declared_at: string }>(
    "SELECT kind, organs, family_informed, declared_at FROM donation_declarations WHERE patient_id = $1 AND withdrawn_at IS NULL ORDER BY kind", [patientId]);
  return r.rows;
}

/** Pharmacies on duty at a moment (default now): a duty runs from starts_at on duty_date to ends_at, next morning if earlier. */
export async function pharmaciesOnDuty(at: Date = new Date()) {
  const r = await query<{ id: string; name: string; name_ar: string | null; district: string | null; address: string | null; phone: string | null;
    latitude: string | null; longitude: string | null; duty_date: string; starts_at: string; ends_at: string }>(
    `SELECT f.id, f.name, f.name_ar, f.district, f.address, f.phone, f.latitude, f.longitude,
            d.duty_date::text AS duty_date, to_char(d.starts_at, 'HH24:MI') AS starts_at, to_char(d.ends_at, 'HH24:MI') AS ends_at
     FROM pharmacy_duty d JOIN facilities f ON f.id = d.facility_id
     WHERE f.type = 'pharmacy'
       AND $1::timestamp >= d.duty_date + d.starts_at
       AND $1::timestamp < d.duty_date + d.ends_at + CASE WHEN d.ends_at <= d.starts_at THEN INTERVAL '1 day' ELSE INTERVAL '0' END
     ORDER BY f.district NULLS LAST, f.name`,
    [localTimestamp(at)]);
  return r.rows;
}

/** The roster for the coming days (for the public page) */
export async function dutyRoster(days = 7) {
  const r = await query<{ duty_date: string; name: string; district: string | null; phone: string | null; starts_at: string; ends_at: string }>(
    `SELECT d.duty_date::text AS duty_date, f.name, f.district, f.phone, to_char(d.starts_at, 'HH24:MI') AS starts_at, to_char(d.ends_at, 'HH24:MI') AS ends_at
     FROM pharmacy_duty d JOIN facilities f ON f.id = d.facility_id
     WHERE d.duty_date BETWEEN $1::date AND $1::date + $2::int ORDER BY d.duty_date, f.name`,
    [localTimestamp(new Date()).slice(0, 10), days]);
  return r.rows;
}

/** Duty times are Iraq local time (UTC+3, no daylight saving). */
export function localTimestamp(d: Date) {
  return new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 19).replace("T", " ");
}

/** A patient's report applications, newest first */
export const listRequests = (patientId: string) => query(
  `SELECT r.id, r.report_type, r.reason, r.status, r.scheduled_at, r.staff_note, r.report_id, r.created_at, r.updated_at,
          f.name AS facility_name, m.report_number
   FROM report_requests r JOIN facilities f ON f.id = r.facility_id LEFT JOIN medical_reports m ON m.id = r.report_id
   WHERE r.patient_id = $1 ORDER BY r.created_at DESC`, [patientId]).then((x) => x.rows);
