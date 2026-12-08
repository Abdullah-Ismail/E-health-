import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requirePatient } from "@/lib/patient-guard";
import { LOCKABLE_SECTIONS, SECTION_LABELS } from "@/lib/section-lock";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";

async function read(patientId: string) {
  const r = await query<{ locked_sections: string[]; hide_name_on_screens: boolean }>(
    "SELECT locked_sections, hide_name_on_screens FROM users WHERE id = $1", [patientId]);
  return {
    lockedSections: r.rows[0]?.locked_sections ?? [],
    hideNameOnScreens: !!r.rows[0]?.hide_name_on_screens,
    sections: LOCKABLE_SECTIONS.map((id) => ({ id, label: SECTION_LABELS[id] })),
  };
}

/** Extra protection: sections that need an SMS code, and hiding my name on waiting-room screens. */
export async function GET() {
  const [session, deny] = await requirePatient();
  if (deny) return deny;
  return ok(await read(session.user.id));
}

const schema = z.object({
  lockedSections: z.array(z.enum(LOCKABLE_SECTIONS)).max(LOCKABLE_SECTIONS.length).optional(),
  hideNameOnScreens: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    if (body.lockedSections) {
      await query("UPDATE users SET locked_sections = $1, updated_at = NOW() WHERE id = $2", [Array.from(new Set(body.lockedSections)), session.user.id]);
    }
    if (body.hideNameOnScreens !== undefined) {
      await query("UPDATE users SET hide_name_on_screens = $1, updated_at = NOW() WHERE id = $2", [body.hideNameOnScreens, session.user.id]);
    }
    await logAudit(session.actingAs?.guardianId ?? session.user.id, "UPDATE_RECORD_PROTECTION", "users", session.user.id, req, { patientId: session.user.id, ...body });
    return ok(await read(session.user.id), { message: "Saved" });
  } catch (e) {
    console.error("Protection settings error:", e);
    return fail("Server error", 500);
  }
}
