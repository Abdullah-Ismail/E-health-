import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requirePatient } from "@/lib/patient-guard";
import { todaysDoses } from "@/lib/self-records";
import { ok, fail, parseBody } from "@/lib/api";

/** Today's medicine doses from my reminders. */
export async function GET() {
  const [session, deny] = await requirePatient();
  if (deny) return deny;
  return ok(await todaysDoses(session.user.id));
}

const schema = z.object({ reminderId: z.string().uuid(), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), taken: z.boolean() });

/** Mark a dose taken (or not) today. */
export async function POST(req: NextRequest) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const own = await query("SELECT 1 FROM medication_reminders WHERE id = $1 AND patient_id = $2 AND $3 = ANY(times)", [body.reminderId, session.user.id, body.time]);
    if (!own.rows.length) return fail("Not found", 404);
    if (body.taken) {
      await query("INSERT INTO medication_doses (reminder_id, dose_date, dose_time) VALUES ($1, CURRENT_DATE, $2) ON CONFLICT DO NOTHING", [body.reminderId, body.time]);
    } else {
      await query("DELETE FROM medication_doses WHERE reminder_id = $1 AND dose_date = CURRENT_DATE AND dose_time = $2", [body.reminderId, body.time]);
    }
    return ok(await todaysDoses(session.user.id));
  } catch (e) {
    console.error("Doses error:", e);
    return fail("Server error", 500);
  }
}
