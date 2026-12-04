import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { requireFacilityStaff } from "@/lib/facility";
import { ok, fail, parseBody } from "@/lib/api";
import { hospitalCheckInSchema } from "@/lib/validation-hospital";
import { checkInPatient, checkInQueue } from "@/lib/check-in";

/** Today's check-ins at this facility (front-desk queue). */
export async function GET() {
  try {
    const [, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    return ok({ facility: { id: staff.facilityId, name: staff.facilityName }, items: await checkInQueue(staff.facilityId) });
  } catch (err) {
    console.error("Hospital check-in GET error:", err);
    return fail("Server error", 500);
  }
}

/**
 * Hospital front desk check-in. A booked visit is marked as arrived; a walk-in
 * is assigned to the doctor the desk picks (must be an active doctor here),
 * who is notified. See checkInPatient in src/lib/check-in.ts.
 */
export async function POST(req: NextRequest) {
  try {
    const [session, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;

    const [body, err] = await parseBody(req, hospitalCheckInSchema);
    if (err) return err;

    let walkInDoctorId = "";
    if (!body.appointmentId) {
      const d = await query(`SELECT 1 FROM doctors WHERE id = $1 AND facility_id = $2 AND is_active`, [body.doctorId, staff.facilityId]);
      if (!d.rows[0]) return fail("Choose an active doctor at this facility", 400, { doctorId: "Choose an active doctor at this facility" });
      walkInDoctorId = body.doctorId!;
    }

    const result = await checkInPatient({
      nationalId: body.nationalId || undefined,
      mrn: body.nationalId ? undefined : body.mrn || undefined,
      triageLevel: body.triageLevel,
      patientId: body.patientId,
      encounterType: body.encounterType ?? "outpatient",
      reason: body.reason,
      appointmentId: body.appointmentId || undefined,
      facilityId: staff.facilityId,
      facilityName: staff.facilityName,
      staffUserId: session.user.id,
      staffName: `the ${staff.facilityName} front desk`,
      walkInDoctorId,
    }, req);
    if (!result.ok) return fail(result.error, 400);

    return ok(
      { visitId: result.visitId, patientId: body.patientId, mode: result.mode, mrn: result.mrn, newFile: result.newFile },
      { status: result.mode === "walk-in" ? 201 : 200, message: result.mode === "already" ? "Already checked in today" : "Patient checked in" }
    );
  } catch (err) {
    console.error("Hospital check-in POST error:", err);
    return fail("Server error", 500);
  }
}
