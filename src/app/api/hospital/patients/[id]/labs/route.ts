import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { requireFacilityStaff, facilityHasCareRelationship } from "@/lib/facility";
import { createNotification } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";
import { loincCode } from "@/lib/codes";
import { labResultsCreateSchema } from "@/lib/validation-hospital";

/**
 * Record lab results for a patient. Each row is stamped with this facility,
 * so it shows up in the patient's portal and at every other facility that
 * opens the record. The patient is notified.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Patient not found", 404);
    if (!(await facilityHasCareRelationship(staff.facilityId, params.id))) return fail("This patient has no visit at your facility", 403);

    const [body, err] = await parseBody(req, labResultsCreateSchema);
    if (err) return err;

    if (body.appointmentId) {
      const a = await query(
        `SELECT 1 FROM appointments a JOIN doctors d ON d.id = a.doctor_id
         WHERE a.id = $1 AND a.patient_id = $2 AND COALESCE(a.facility_id, d.facility_id) = $3`,
        [body.appointmentId, params.id, staff.facilityId]
      );
      if (!a.rows[0]) return fail("That visit isn't this patient's visit at your facility", 400);
    }

    const labName = body.labName || `${staff.facilityName} laboratory`;
    const ids: string[] = [];
    for (const r of body.results) {
      const ins = await query<{ id: string }>(
        `INSERT INTO lab_results (patient_id, test_name, value, unit, reference_range, status, tested_at, lab_name, facility_id, appointment_id, recorded_by, loinc_code)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [params.id, r.testName, r.value, r.unit || null, r.referenceRange || null, r.status, body.testedAt, labName,
         staff.facilityId, body.appointmentId || null, session.user.id, loincCode(r.testName)]
      );
      ids.push(ins.rows[0].id);
    }

    await logAudit(session.user.id, "RECORD_LAB_RESULTS", "lab_results", ids[0], req, {
      patientId: params.id, facilityId: staff.facilityId, count: ids.length,
    });
    const flagged = body.results.filter((r) => r.status !== "normal").length;
    await createNotification(params.id, "lab_result", `New test results from ${staff.facilityName}`,
      `${ids.length} result${ids.length !== 1 ? "s" : ""} (${body.results.map((r) => r.testName).slice(0, 4).join(", ")}${ids.length > 4 ? "…" : ""}) ` +
      `were added to your health record${flagged ? `; ${flagged} outside the normal range` : ""}. Any doctor treating you can now see them.`,
      { facilityId: staff.facilityId, labResultIds: ids });

    return ok({ ids }, { status: 201, message: "Results saved to the national record" });
  } catch (err) {
    console.error("Hospital lab POST error:", err);
    return fail("Server error", 500);
  }
}
