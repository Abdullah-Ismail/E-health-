import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requireFacilityStaff } from "@/lib/facility";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { ok, fail, parseBody } from "@/lib/api";
import { REPORT_REQUEST_LABELS } from "@/lib/public-health";

const schema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("scheduled"), scheduledAt: z.string().refine((d) => !Number.isNaN(Date.parse(d)) && Date.parse(d) > Date.now() - 3600_000, "Pick a time in the future"), staffNote: z.string().trim().max(500).optional().nullable() }),
  z.object({ status: z.literal("declined"), staffNote: z.string().trim().min(5, "Tell the patient why").max(500) }),
  z.object({ status: z.literal("issued"), reportNumber: z.string().trim().max(40).optional().nullable(), staffNote: z.string().trim().max(500).optional().nullable() }),
]);

/** The desk books an examination, declines, or marks the report issued (linking the doctor's report when it exists). */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Not found", 404);
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const cur = await query<{ patient_id: string; report_type: keyof typeof REPORT_REQUEST_LABELS; status: string; created_at: string }>(
      "SELECT patient_id, report_type, status, created_at FROM report_requests WHERE id = $1 AND facility_id = $2", [params.id, staff.facilityId]);
    const row = cur.rows[0];
    if (!row) return fail("Not found", 404);
    if (!["requested", "scheduled"].includes(row.status)) return fail("This application is already finished", 409);

    let reportId: string | null = null;
    if (body.status === "issued") {
      const rep = await query<{ id: string }>(
        `SELECT id FROM medical_reports WHERE patient_id = $1 AND facility_id = $2 AND report_type = $3 AND ($4::text IS NULL OR report_number = $4)
           AND issued_at >= $5::timestamptz - INTERVAL '1 day'
         ORDER BY issued_at DESC LIMIT 1`, [row.patient_id, staff.facilityId, row.report_type, body.reportNumber || null, row.created_at]);
      if (!rep.rows[0]) return fail("No report of this type from your facility yet. A doctor writes it from the patient's chart first.", 409);
      reportId = rep.rows[0].id;
    }
    await query(
      `UPDATE report_requests SET status = $2, scheduled_at = COALESCE($3, scheduled_at), staff_note = $4, report_id = COALESCE($5, report_id),
         handled_by = $6, updated_at = NOW() WHERE id = $1`,
      [params.id, body.status, body.status === "scheduled" ? new Date(body.scheduledAt) : null, body.staffNote ?? null, reportId, session.user.id]);
    const what = REPORT_REQUEST_LABELS[row.report_type];
    const text = body.status === "scheduled" ? `${staff.facilityName} booked your examination for ${new Date(body.scheduledAt).toLocaleString("en-GB", { timeZone: "Asia/Baghdad", dateStyle: "medium", timeStyle: "short" })}.`
      : body.status === "declined" ? `${staff.facilityName} could not accept your application: ${body.staffNote}` : `Your report is ready. You can see it under My reports.`;
    await createNotification(row.patient_id, "system", `${what}: ${body.status}`, text, { reportRequestId: params.id });
    await logAudit(session.user.id, "REPORT_REQUEST_" + body.status.toUpperCase(), "report_requests", params.id, req, { patientId: row.patient_id, facilityId: staff.facilityId });
    return ok({ id: params.id, status: body.status });
  } catch (e) {
    console.error("Hospital report request PATCH error:", e);
    return fail("Server error", 500);
  }
}
