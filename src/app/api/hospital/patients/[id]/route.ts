import { NextRequest, NextResponse } from "next/server";
import { DENIED_MESSAGE } from "@/lib/consent";
import { query } from "@/lib/db";
import { requireFacilityStaff, facilityAccessDecision } from "@/lib/facility";
import { getPatientChart } from "@/lib/chart";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";

/** A patient's whole national record, opened by a facility that cares for them. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Patient not found", 404);
    const access = await facilityAccessDecision(staff.facilityId, session.user.id, params.id);
    if (!access.allowed) {
      if (access.reason === "no_relationship") {
        return fail("This patient has no visit at your facility. Check them in by national ID to open their record.", 403);
      }
      return NextResponse.json({ success: false, error: DENIED_MESSAGE[access.reason], canUseEmergencyAccess: staff.emergencyRoom, reason: access.reason }, { status: 403 });
    }

    const [chart, visitsHere, file] = await Promise.all([
      getPatientChart(params.id),
      // Visits at this facility that a new result can be attached to
      query(
        `SELECT a.id, a.scheduled_at, a.reason, a.encounter_type
         FROM appointments a JOIN doctors d ON d.id = a.doctor_id
         WHERE a.patient_id = $1 AND COALESCE(a.facility_id, d.facility_id) = $2
           AND a.status != 'cancelled' AND (a.scheduled_at <= NOW() + INTERVAL '1 day' OR a.checked_in_at IS NOT NULL)
         ORDER BY a.scheduled_at DESC LIMIT 20`,
        [params.id, staff.facilityId]
      ),
      query<{ mrn: string; registered_at: string }>(
        `SELECT mrn, registered_at FROM facility_patients WHERE patient_id = $1 AND facility_id = $2`, [params.id, staff.facilityId]),
    ]);
    if (!chart) return fail("Patient not found", 404);

    await logAudit(session.user.id, "VIEW_PATIENT_CHART", "patients", params.id, req, { facilityId: staff.facilityId, as: "facility", emergency: access.reason === "emergency" });

    return ok({ ...chart, file: file.rows[0] ?? null, visitsHere: visitsHere.rows, viewerFacilityId: staff.facilityId, viewerFacilityName: staff.facilityName, emergencyAccess: access.reason === "emergency" });
  } catch (err) {
    console.error("Hospital patient chart error:", err);
    return fail("Server error", 500);
  }
}
