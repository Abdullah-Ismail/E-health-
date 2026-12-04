import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { fail } from "@/lib/api";
import type { AuthSession } from "@/types";
import type { NextResponse } from "next/server";
import { decideFacilityAccess, type AccessDecision } from "@/lib/consent";

export interface FacilityStaffProfile {
  facilityId: string;
  facilityCode: string;
  facilityName: string;
  facilityType: "hospital" | "clinic" | "primary_care" | "lab";
  ownership: string | null;
  beds: number | null;
  emergencyRoom: boolean;
  jobTitle: string | null;
}

/** The facility a facility_admin account belongs to (null for anyone else). */
export async function getFacilityStaff(userId: string): Promise<FacilityStaffProfile | null> {
  const r = await query<{
    facility_id: string; code: string; name: string; type: FacilityStaffProfile["facilityType"];
    ownership: string | null; beds: number | null; emergency_room: boolean | null; job_title: string | null;
  }>(
    `SELECT s.facility_id, f.code, f.name, f.type, f.ownership, f.beds, f.emergency_room, s.job_title
     FROM facility_staff s JOIN facilities f ON f.id = s.facility_id
     JOIN users u ON u.id = s.user_id
     WHERE s.user_id = $1 AND u.role = 'facility_admin'`,
    [userId]
  );
  const row = r.rows[0];
  if (!row) return null;
  return {
    facilityId: row.facility_id,
    facilityCode: row.code,
    facilityName: row.name,
    facilityType: row.type,
    ownership: row.ownership,
    beds: row.beds,
    emergencyRoom: !!row.emergency_room,
    jobTitle: row.job_title,
  };
}

/**
 * Route guard for /api/hospital/*: signed in, role facility_admin, attached to
 * a facility. Returns [session, staff, null] or [null, null, errorResponse].
 */
export async function requireFacilityStaff(): Promise<
  [AuthSession, FacilityStaffProfile, null] | [null, null, NextResponse]
> {
  const session = await getSession();
  if (!session) return [null, null, fail("Unauthorized", 401)];
  if (session.user.role !== "facility_admin") return [null, null, fail("Hospital staff only", 403)];
  const staff = await getFacilityStaff(session.user.id);
  if (!staff) return [null, null, fail("Your account is not attached to a facility", 403)];
  return [session, staff, null];
}

/**
 * Does this facility have a care relationship with the patient?
 *
 * The patient has a visit (past, upcoming, or a check-in today) at this
 * facility, or is registered with a family physician who works here. A
 * national-ID lookup alone reveals identity only; checking the patient in
 * creates the visit that opens the record.
 *
 * Used on its own for WRITING results (a lab adding a result does not need to
 * read the record). Reading the record goes through facilityCanAccessPatient,
 * which also applies the patient's privacy choice.
 */
export async function facilityCareRelationship(facilityId: string, patientId: string) {
  const r = await query<{ has_visit: boolean; visit_today: boolean }>(
    `SELECT
       (EXISTS (SELECT 1 FROM appointments a
                LEFT JOIN doctors d ON d.id = a.doctor_id
                WHERE a.patient_id = $2 AND COALESCE(a.facility_id, d.facility_id) = $1)
        OR EXISTS (SELECT 1 FROM users u JOIN doctors fd ON fd.id = u.family_doctor_id
                   WHERE u.id = $2 AND fd.facility_id = $1)) AS has_visit,
       EXISTS (SELECT 1 FROM appointments a
               LEFT JOIN doctors d ON d.id = a.doctor_id
               WHERE a.patient_id = $2 AND COALESCE(a.facility_id, d.facility_id) = $1 AND a.status != 'cancelled'
                 AND (a.checked_in_at > NOW() - INTERVAL '24 hours'
                      OR a.scheduled_at BETWEEN NOW() - INTERVAL '24 hours' AND NOW() + INTERVAL '24 hours')) AS visit_today`,
    [facilityId, patientId]
  );
  return { hasVisit: !!r.rows[0]?.has_visit, visitToday: !!r.rows[0]?.visit_today };
}

export async function facilityHasCareRelationship(facilityId: string, patientId: string): Promise<boolean> {
  return (await facilityCareRelationship(facilityId, patientId)).hasVisit;
}

export async function facilityAccessDecision(facilityId: string, staffUserId: string, patientId: string): Promise<AccessDecision> {
  return decideFacilityAccess(staffUserId, patientId, await facilityCareRelationship(facilityId, patientId));
}

/**
 * May this facility account open (read) a patient's shared national record?
 * Care relationship (above) plus the patient's privacy choice
 * (lib/consent.ts), or emergency access this staff member opened. Every chart
 * view is audited and shown to the patient in their access log.
 */
export async function facilityCanAccessPatient(facilityId: string, patientId: string, staffUserId: string): Promise<boolean> {
  return (await facilityAccessDecision(facilityId, staffUserId, patientId)).allowed;
}
