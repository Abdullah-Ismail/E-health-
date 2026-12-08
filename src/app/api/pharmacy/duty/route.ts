import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requirePharmacist } from "@/lib/pharmacy";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";
import { localTimestamp } from "@/lib/public-health";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");
const schema = z.object({
  dutyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  startsAt: time.default("18:00"),
  endsAt: time.default("08:00"),
});

const list = (facilityId: string) => query(
  `SELECT id, duty_date::text AS duty_date, to_char(starts_at, 'HH24:MI') AS starts_at, to_char(ends_at, 'HH24:MI') AS ends_at
   FROM pharmacy_duty WHERE facility_id = $1 AND duty_date >= $2::date - 1 ORDER BY duty_date LIMIT 60`,
  [facilityId, localTimestamp(new Date()).slice(0, 10)]).then((r) => r.rows);

/** The pharmacy's own night and holiday duty days, shown to the public on /pharmacies-on-duty. */
export async function GET() {
  const [, pharmacy, deny] = await requirePharmacist();
  if (deny) return deny;
  return ok(await list(pharmacy.facilityId));
}

export async function POST(req: NextRequest) {
  try {
    const [session, pharmacy, deny] = await requirePharmacist();
    if (deny) return deny;
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const today = localTimestamp(new Date()).slice(0, 10);
    if (body.dutyDate < today) return fail("Pick today or a later date", 400);
    if (body.startsAt === body.endsAt) return fail("Start and end can't be the same", 400);
    await query(
      `INSERT INTO pharmacy_duty (facility_id, duty_date, starts_at, ends_at) VALUES ($1,$2,$3,$4)
       ON CONFLICT (facility_id, duty_date) DO UPDATE SET starts_at = EXCLUDED.starts_at, ends_at = EXCLUDED.ends_at`,
      [pharmacy.facilityId, body.dutyDate, body.startsAt, body.endsAt]);
    await logAudit(session.user.id, "PHARMACY_DUTY_SET", "pharmacy_duty", null, req, { facilityId: pharmacy.facilityId, date: body.dutyDate });
    return ok(await list(pharmacy.facilityId), { status: 201 });
  } catch (e) {
    console.error("Pharmacy duty error:", e);
    return fail("Server error", 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const [session, pharmacy, deny] = await requirePharmacist();
    if (deny) return deny;
    const id = req.nextUrl.searchParams.get("id") ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) return fail("Not found", 404);
    const r = await query("DELETE FROM pharmacy_duty WHERE id = $1 AND facility_id = $2 RETURNING id", [id, pharmacy.facilityId]);
    if (!r.rows[0]) return fail("Not found", 404);
    await logAudit(session.user.id, "PHARMACY_DUTY_REMOVED", "pharmacy_duty", id, req, { facilityId: pharmacy.facilityId });
    return ok(await list(pharmacy.facilityId));
  } catch (e) {
    console.error("Pharmacy duty delete error:", e);
    return fail("Server error", 500);
  }
}
