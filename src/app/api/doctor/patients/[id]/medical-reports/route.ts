import { NextRequest } from "next/server";
import { differenceInCalendarDays } from "date-fns";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { doctorCanAccessPatient, getDoctorProfile } from "@/lib/doctor";
import { visitAtFacility, nextDocumentNumber, REPORT_TITLES } from "@/lib/clinical-docs";
import { createNotification } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";
import { medicalReportSchema } from "@/lib/validation-doctor";

/** Issue a medical report: sick leave, fitness certificate, driving licence or disability report. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Doctors only", 403);
    if (!(await doctorCanAccessPatient(session.user.id, params.id))) return fail("Forbidden", 403);
    const [body, err] = await parseBody(req, medicalReportSchema);
    if (err) return err;

    const profile = await getDoctorProfile(session.user.id);
    if (body.appointmentId && !(await visitAtFacility(body.appointmentId, params.id, null))) return fail("Unknown visit", 400);
    const days = body.startDate && body.endDate ? differenceInCalendarDays(new Date(body.endDate), new Date(body.startDate)) + 1 : null;
    if (days !== null && days > 365) return fail("A report can cover at most a year", 400);
    const number = await nextDocumentNumber("MR", "medical_reports", "report_number", profile?.facilityId ?? null);
    const title = body.title || (body.reportType === "sick_leave" && days ? `Sick leave — ${days} day${days > 1 ? "s" : ""}` : REPORT_TITLES[body.reportType]);

    const ins = await query<{ id: string }>(
      `INSERT INTO medical_reports (patient_id, doctor_id, appointment_id, facility_id, report_number, report_type, title, issued_at, start_date, end_date, days, details)
       VALUES ($1,$2,$3,$4,$5,$6,$7,NOW(),$8,$9,$10,$11) RETURNING id`,
      [params.id, session.user.id, body.appointmentId || null, profile?.facilityId ?? null, number, body.reportType, title,
       body.startDate || null, body.endDate || null, days, body.details]
    );
    await logAudit(session.user.id, "ISSUE_MEDICAL_REPORT", "medical_reports", ins.rows[0].id, req, { patientId: params.id, reportType: body.reportType });
    await createNotification(params.id, "system", `${REPORT_TITLES[body.reportType]} issued`,
      `Dr. ${session.user.firstName} ${session.user.lastName} issued "${title}" (${number}). It is in My reports.`, { medicalReportId: ins.rows[0].id });
    return ok({ id: ins.rows[0].id, reportNumber: number }, { status: 201, message: `Report ${number} issued` });
  } catch (e) {
    console.error("Medical report error:", e);
    return fail("Server error", 500);
  }
}
