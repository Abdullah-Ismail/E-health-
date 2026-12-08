import { NextRequest } from "next/server";
import { z } from "zod";
import { requirePatient } from "@/lib/patient-guard";
import { query } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";
import { REPORT_REQUEST_TYPES, listRequests } from "@/lib/public-health";

const schema = z.object({
  reportType: z.enum(REPORT_REQUEST_TYPES),
  facilityId: z.string().uuid(),
  reason: z.string().trim().max(1000).optional().nullable().transform((v) => v || null),
});


/** Apply for a medical report at a hospital or health centre (e-Nabız "Rapor başvurusu"). */
export async function GET() {
  const [session, deny] = await requirePatient();
  if (deny) return deny;
  return ok(await listRequests(session.user.id));
}

export async function POST(req: NextRequest) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const f = await query("SELECT 1 FROM facilities WHERE id = $1 AND type IN ('hospital','primary_care','clinic')", [body.facilityId]);
    if (!f.rows[0]) return fail("Choose a hospital, health centre or clinic", 400);
    const open = await query(
      "SELECT 1 FROM report_requests WHERE patient_id = $1 AND report_type = $2 AND status IN ('requested','scheduled')", [session.user.id, body.reportType]);
    if (open.rows[0]) return fail("You already have an open application for this report", 409);
    const actor = session.actingAs?.guardianId ?? session.user.id;
    const r = await query<{ id: string }>(
      "INSERT INTO report_requests (patient_id, facility_id, report_type, reason) VALUES ($1,$2,$3,$4) RETURNING id",
      [session.user.id, body.facilityId, body.reportType, body.reason]);
    await logAudit(actor, "REPORT_REQUESTED", "report_requests", r.rows[0].id, req, { patientId: session.user.id, facilityId: body.facilityId });
    return ok(await listRequests(session.user.id), { status: 201, message: "Application sent" });
  } catch (e) {
    console.error("Report request error:", e);
    return fail("Server error", 500);
  }
}
