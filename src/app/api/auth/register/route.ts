import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { hashPassword, signToken, sessionCookieOptions, SESSION_COOKIE } from "@/lib/auth";
import { createFhirPatientForUser } from "@/lib/fhir";
import { sendSMS } from "@/lib/sms";
import { logAudit } from "@/lib/audit";
import { registerSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";

export async function POST(req: NextRequest) {
  try {
    const [body, err] = await parseBody(req, registerSchema);
    if (err) return err;

    // Duplicate checks with specific messages
    const dupes = await query<{ email: string; national_id: string; phone: string }>(
      "SELECT email, national_id, phone FROM users WHERE email = $1 OR national_id = $2 OR phone = $3",
      [body.email, body.nationalId, body.phone]
    );
    for (const row of dupes.rows) {
      if (row.email === body.email) return fail("An account with this email already exists", 409);
      if (row.national_id === body.nationalId) return fail("An account with this national ID already exists", 409);
      if (row.phone === body.phone) return fail("An account with this phone number already exists", 409);
    }

    const passwordHash = await hashPassword(body.password);

    // Best-effort FHIR Patient resource (null if no FHIR server is running)
    const fhirPatientId = await createFhirPatientForUser(body);

    const result = await query<{ id: string; role: string }>(
      `INSERT INTO users (national_id, email, phone, password_hash, first_name, last_name,
                          date_of_birth, gender, blood_type, emergency_contact_name,
                          emergency_contact_phone, fhir_patient_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING id, role`,
      [
        body.nationalId, body.email, body.phone, passwordHash, body.firstName, body.lastName,
        body.dateOfBirth, body.gender, body.bloodType || null,
        body.emergencyContactName || null, body.emergencyContactPhone || null, fhirPatientId,
      ]
    );
    const user = result.rows[0];

    // Health-profile allergies from step 3
    if (body.allergies?.length) {
      for (const a of body.allergies) {
        await query(
          "INSERT INTO allergies (patient_id, allergen, reaction, severity) VALUES ($1,$2,$3,$4)",
          [user.id, a.allergen, a.reaction || null, a.severity || "moderate"]
        );
      }
    }

    await logAudit(user.id, "REGISTER", "users", user.id, req);

    // Welcome SMS (no-op when Twilio isn't configured)
    sendSMS(body.phone, `Welcome to eHealth, ${body.firstName}! Your patient portal account is ready. Sign in anytime to view your records and book appointments.`).catch(() => {});

    const token = signToken({ userId: user.id, role: user.role });
    const response = ok({ id: user.id }, { status: 201, message: "Account created" });
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return response;
  } catch (err) {
    console.error("Register error:", err);
    return fail("Server error", 500);
  }
}
