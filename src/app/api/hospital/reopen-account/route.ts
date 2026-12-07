import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requireFacilityStaff } from "@/lib/facility";
import { setAccountStatus } from "@/lib/account";
import { createNotification } from "@/lib/notifications";
import { ok, fail, parseBody } from "@/lib/api";

const schema = z.object({ patientId: z.string().uuid(), nationalId: z.string().regex(/^\d{12}$/, "Type the 12-digit number from the card") });

/**
 * Registration desk: reopen a closed (or deactivated) patient account after checking the
 * national ID card. The clerk must type the card number; it must match the record.
 */
export async function POST(req: NextRequest) {
  try {
    const [session, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const r = await query<{ national_id: string; account_status: string }>(
      "SELECT national_id, account_status FROM users WHERE id = $1 AND role = 'patient'", [body.patientId]);
    const p = r.rows[0];
    if (!p) return fail("Patient not found", 404);
    if (p.national_id !== body.nationalId) return fail("The card number does not match this patient", 400, { nationalId: "Does not match" });
    if (p.account_status === "active") return fail("This account is already open", 409);
    await setAccountStatus(body.patientId, "active", session.user.id, req, { facilityId: staff.facilityId, method: "desk_id_check" });
    await createNotification(body.patientId, "record_access", "Your account was reopened",
      `Your eHealth account was reopened at the registration desk of ${staff.facilityName} after your ID card was checked. If this was not you, report it from Who opened my record.`);
    return ok({ status: "active" }, { message: "Account reopened. The patient can sign in again." });
  } catch (e) {
    console.error("Reopen account error:", e);
    return fail("Server error", 500);
  }
}
