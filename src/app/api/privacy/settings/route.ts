import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requirePatient } from "@/lib/patient-guard";
import { getPrivacyOverview } from "@/lib/privacy";
import { SHARING_LEVELS } from "@/lib/consent";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";

/** Who can open my record: the level I chose, the doctors and facilities involved, emergency accesses. */
export async function GET() {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    return ok(await getPrivacyOverview(session.user.id));
  } catch (err) {
    console.error("Privacy settings GET error:", err);
    return fail("Server error", 500);
  }
}

const schema = z.object({ level: z.enum(SHARING_LEVELS) });

export async function PATCH(req: NextRequest) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    await query("UPDATE users SET record_sharing = $1, updated_at = NOW() WHERE id = $2", [body.level, session.user.id]);
    await logAudit(session.user.id, "UPDATE_RECORD_SHARING", "users", session.user.id, req, { level: body.level });
    return ok(await getPrivacyOverview(session.user.id), { message: "Saved" });
  } catch (err) {
    console.error("Privacy settings PATCH error:", err);
    return fail("Server error", 500);
  }
}
