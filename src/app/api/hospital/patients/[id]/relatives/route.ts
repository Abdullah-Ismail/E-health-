import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requireFacilityStaff, facilityHasCareRelationship } from "@/lib/facility";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { notifyRelatives } from "@/lib/relatives";
import { ok, fail, parseBody } from "@/lib/api";

const contactSchema = z.object({
  action: z.literal("add_contact"),
  nationalId: z.string().trim().regex(/^\d{12}$/, "Enter the 12-digit national ID"),
  relationship: z.string().trim().min(2).max(40),
});
const updateSchema = z.object({
  action: z.literal("post_update"),
  condition: z.enum(["stable", "improving", "serious", "critical", "discharged"]),
  unit: z.string().trim().max(80).optional().nullable().transform((v) => v || null),
  message: z.string().trim().min(5, "Write a short message").max(1000),
});
const schema = z.discriminatedUnion("action", [contactSchema, updateSchema]);

/**
 * Updates for relatives about a patient in this hospital. Needs a care relationship (the patient
 * is or was seen here), like writing a result; relatives never see the record itself.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Patient not found", 404);
    if (!(await facilityHasCareRelationship(staff.facilityId, params.id))) return fail("This patient has no visit at your facility", 403);
    const [contacts, updates] = await Promise.all([
      query(`SELECT c.id, c.relationship, u.first_name || ' ' || u.last_name AS name, c.created_at FROM relative_contacts c JOIN users u ON u.id = c.contact_user_id
             WHERE c.patient_id = $1 ORDER BY c.created_at`, [params.id]),
      query(`SELECT x.id, x.condition, x.unit, x.message, x.created_at, u.first_name || ' ' || u.last_name AS author
             FROM relative_updates x LEFT JOIN users u ON u.id = x.author_id WHERE x.patient_id = $1 AND x.facility_id = $2
             ORDER BY x.created_at DESC LIMIT 20`, [params.id, staff.facilityId]),
    ]);
    await logAudit(session.user.id, "VIEW_RELATIVE_UPDATES", "relative_updates", null, req, { patientId: params.id, facilityId: staff.facilityId });
    return ok({ contacts: contacts.rows, updates: updates.rows });
  } catch (e) {
    console.error("Hospital relatives GET error:", e);
    return fail("Server error", 500);
  }
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Patient not found", 404);
    if (!(await facilityHasCareRelationship(staff.facilityId, params.id))) return fail("This patient has no visit at your facility", 403);
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const p = await query<{ name: string }>("SELECT first_name || ' ' || last_name AS name FROM users WHERE id = $1", [params.id]);

    if (body.action === "add_contact") {
      const c = await query<{ id: string }>("SELECT id FROM users WHERE national_id = $1 AND role = 'patient' AND account_status = 'active' AND id != $2", [body.nationalId, params.id]);
      if (!c.rows[0]) return fail("No eHealth account with that national ID. The relative needs an account to get updates.", 404);
      const n = await query<{ n: number }>("SELECT COUNT(*)::int AS n FROM relative_contacts WHERE patient_id = $1", [params.id]);
      if (n.rows[0].n >= 5) return fail("A patient can have up to 5 relatives for updates", 400);
      const r = await query<{ id: string }>(
        `INSERT INTO relative_contacts (patient_id, contact_user_id, relationship, added_by, facility_id) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (patient_id, contact_user_id) DO UPDATE SET relationship = EXCLUDED.relationship RETURNING id`,
        [params.id, c.rows[0].id, body.relationship, session.user.id, staff.facilityId]);
      await createNotification(params.id, "record_access", "A relative will get updates about you",
        `${staff.facilityName} added a ${body.relationship.toLowerCase()} to get condition updates while you are in hospital. You can remove them under Relatives in hospital.`, {});
      await createNotification(c.rows[0].id, "system", `Updates about ${p.rows[0]?.name}`, `${staff.facilityName} will send you updates on their condition.`, {});
      await logAudit(session.user.id, "RELATIVE_CONTACT_ADDED", "relative_contacts", r.rows[0].id, req, { patientId: params.id, facilityId: staff.facilityId });
      return ok({ id: r.rows[0].id }, { status: 201 });
    }

    const r = await query<{ id: string }>(
      "INSERT INTO relative_updates (patient_id, facility_id, author_id, condition, unit, message) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
      [params.id, staff.facilityId, session.user.id, body.condition, body.unit, body.message]);
    const told = await notifyRelatives(params.id, p.rows[0]?.name ?? "your relative", body.condition, staff.facilityName);
    await logAudit(session.user.id, "RELATIVE_UPDATE_POSTED", "relative_updates", r.rows[0].id, req, { patientId: params.id, facilityId: staff.facilityId, told });
    return ok({ id: r.rows[0].id, told }, { status: 201, message: told ? `Sent to ${told} relative${told > 1 ? "s" : ""}` : "Saved. No relatives are chosen yet." });
  } catch (e) {
    console.error("Hospital relatives POST error:", e);
    return fail("Server error", 500);
  }
}
