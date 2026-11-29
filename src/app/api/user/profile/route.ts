import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { profileUpdateSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    return ok(session.user);
  } catch (err) {
    console.error("Profile GET error:", err);
    return fail("Server error", 500);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const [body, err] = await parseBody(req, profileUpdateSchema);
    if (err) return err;

    // Uniqueness checks for changed email/phone
    if (body.email && body.email !== session.user.email) {
      const dupe = await query("SELECT 1 FROM users WHERE email = $1 AND id != $2", [body.email, session.user.id]);
      if (dupe.rows.length) return fail("That email is already in use", 409);
    }
    if (body.phone && body.phone !== session.user.phone) {
      const dupe = await query("SELECT 1 FROM users WHERE phone = $1 AND id != $2", [body.phone, session.user.id]);
      if (dupe.rows.length) return fail("That phone number is already in use", 409);
    }

    const updates: string[] = [];
    const params: unknown[] = [];
    const set = (col: string, val: unknown) => {
      params.push(val);
      updates.push(`${col} = $${params.length}`);
    };
    if (body.firstName !== undefined) set("first_name", body.firstName);
    if (body.lastName !== undefined) set("last_name", body.lastName);
    if (body.email !== undefined) set("email", body.email);
    if (body.phone !== undefined) set("phone", body.phone);
    if (body.bloodType !== undefined) set("blood_type", body.bloodType || null);
    if (body.emergencyContactName !== undefined) set("emergency_contact_name", body.emergencyContactName || null);
    if (body.emergencyContactPhone !== undefined) set("emergency_contact_phone", body.emergencyContactPhone || null);
    if (updates.length === 0) return fail("Nothing to update", 400);

    set("updated_at", new Date().toISOString());
    params.push(session.user.id);

    const result = await query(
      `UPDATE users SET ${updates.join(", ")} WHERE id = $${params.length}
       RETURNING id, first_name, last_name, email, phone, blood_type, emergency_contact_name, emergency_contact_phone, avatar_url`,
      params
    );

    await logAudit(session.user.id, "UPDATE_PROFILE", "users", session.user.id, req);
    return ok(result.rows[0], { message: "Profile updated" });
  } catch (err) {
    console.error("Profile PATCH error:", err);
    return fail("Server error", 500);
  }
}
