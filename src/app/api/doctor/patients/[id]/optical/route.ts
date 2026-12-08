import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { doctorCanAccessPatient } from "@/lib/doctor";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { ok, fail, parseBody } from "@/lib/api";

const power = (lo: number, hi: number) => z.number().min(lo).max(hi).multipleOf(0.25, "Use steps of 0.25").optional().nullable();
const axis = z.number().int().min(0).max(180).optional().nullable();
const schema = z.object({
  lensType: z.enum(["glasses", "contact"]).default("glasses"),
  reSph: power(-30, 30), reCyl: power(-10, 10), reAxis: axis,
  leSph: power(-30, 30), leCyl: power(-10, 10), leAxis: axis,
  addPower: power(0, 4), pdMm: z.number().min(40).max(80).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable().transform((v) => v || null),
}).refine((d) => (d.reCyl == null || d.reAxis != null) && (d.leCyl == null || d.leAxis != null), { message: "A cylinder needs an axis", path: ["reAxis"] });

/** A doctor writes a glasses or contact lens prescription. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Doctors only", 403);
    if (!(await doctorCanAccessPatient(session.user.id, params.id))) return fail("Forbidden", 403);
    const [b, err] = await parseBody(req, schema);
    if (err) return err;
    const r = await query<{ id: string }>(
      `INSERT INTO optical_prescriptions (patient_id, doctor_id, facility_id, lens_type, re_sph, re_cyl, re_axis, le_sph, le_cyl, le_axis, add_power, pd_mm, notes)
       VALUES ($1,$2,(SELECT facility_id FROM doctors WHERE user_id = $2),$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [params.id, session.user.id, b.lensType, b.reSph ?? null, b.reCyl ?? null, b.reAxis ?? null, b.leSph ?? null, b.leCyl ?? null, b.leAxis ?? null, b.addPower ?? null, b.pdMm ?? null, b.notes]);
    await createNotification(params.id, "prescription", "New glasses prescription", `Dr. ${session.user.firstName} ${session.user.lastName} wrote a ${b.lensType === "contact" ? "contact lens" : "glasses"} prescription. See it under Devices & glasses.`, {});
    await logAudit(session.user.id, "ADD_OPTICAL_PRESCRIPTION", "optical_prescriptions", r.rows[0].id, req, { patientId: params.id });
    return ok({ id: r.rows[0].id }, { status: 201 });
  } catch (e) {
    console.error("Add optical prescription error:", e);
    return fail("Server error", 500);
  }
}
