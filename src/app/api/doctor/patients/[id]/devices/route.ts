import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { doctorCanAccessPatient } from "@/lib/doctor";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").optional().nullable().transform((v) => v || null);
const opt = (n: number) => z.string().trim().max(n).optional().nullable().transform((v) => v || null);
const schema = z.object({
  deviceType: z.string().trim().min(2, "Name the device").max(120),
  bodySite: opt(120), implantedAt: date, manufacturer: opt(120), model: opt(120), serialNumber: opt(80),
  mriSafety: z.enum(["safe", "conditional", "unsafe", "unknown"]).default("unknown"), notes: opt(1000),
});

/** A doctor records a medical device or implant (pacemaker, stent, joint replacement, insulin pump …). */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Doctors only", 403);
    if (!(await doctorCanAccessPatient(session.user.id, params.id))) return fail("Forbidden", 403);
    const [b, err] = await parseBody(req, schema);
    if (err) return err;
    const r = await query<{ id: string }>(
      `INSERT INTO medical_devices (patient_id, device_type, body_site, implanted_at, manufacturer, model, serial_number, mri_safety, notes, doctor_id, facility_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,(SELECT facility_id FROM doctors WHERE user_id = $10)) RETURNING id`,
      [params.id, b.deviceType, b.bodySite, b.implantedAt, b.manufacturer, b.model, b.serialNumber, b.mriSafety, b.notes, session.user.id]);
    await logAudit(session.user.id, "ADD_MEDICAL_DEVICE", "medical_devices", r.rows[0].id, req, { patientId: params.id });
    return ok({ id: r.rows[0].id }, { status: 201 });
  } catch (e) {
    console.error("Add device error:", e);
    return fail("Server error", 500);
  }
}
