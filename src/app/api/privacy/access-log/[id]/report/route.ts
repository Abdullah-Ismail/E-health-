import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requirePatient } from "@/lib/patient-guard";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";

const schema = z.object({ reason: z.string().trim().min(5, "Tell us what is wrong (at least 5 characters)").max(1000) });

/** Report an entry in my access log as possible misuse. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Entry not found", 404);
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const entry = await query("SELECT 1 FROM audit_logs WHERE id = $1 AND patient_id = $2 AND user_id IS DISTINCT FROM $2", [params.id, session.user.id]);
    if (!entry.rows[0]) return fail("Entry not found", 404);
    const ins = await query<{ id: string }>(
      `INSERT INTO access_reports (patient_id, audit_log_id, reason) VALUES ($1, $2, $3)
       ON CONFLICT (audit_log_id) DO NOTHING RETURNING id`,
      [session.user.id, params.id, body.reason]
    );
    if (!ins.rows[0]) return fail("You have already reported this entry", 409);
    await logAudit(session.user.id, "REPORT_RECORD_ACCESS", "access_reports", ins.rows[0].id, req, { auditLogId: params.id });
    return ok({ id: ins.rows[0].id, status: "received" }, { message: "Report received" });
  } catch (err) {
    console.error("Access report error:", err);
    return fail("Server error", 500);
  }
}
