import { NextRequest } from "next/server";
import { requirePatient } from "@/lib/patient-guard";
import { SELF_KINDS, listSelf, updateSelf, deleteSelf } from "@/lib/self-records";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";

const isId = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

export async function PATCH(req: NextRequest, { params }: { params: { kind: string; id: string } }) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    const kind = SELF_KINDS[params.kind];
    if (!kind || !isId(params.id)) return fail("Not found", 404);
    const [body, err] = await parseBody(req, kind.schema.partial());
    if (err) return err;
    if (!(await updateSelf(kind, session.user.id, params.id, body as Record<string, unknown>))) return fail("Not found", 404);
    await logAudit(session.actingAs?.guardianId ?? session.user.id, `UPDATE_${kind.audit}`, kind.table, params.id, req, { patientId: session.user.id });
    return ok({ items: await listSelf(kind, session.user.id) }, { message: "Saved" });
  } catch (e) {
    if ((e as { code?: string }).code === "23514") return fail("That change would leave the entry incomplete", 400);
    console.error("Self records PATCH error:", e);
    return fail("Server error", 500);
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { kind: string; id: string } }) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    const kind = SELF_KINDS[params.kind];
    if (!kind || !isId(params.id)) return fail("Not found", 404);
    if (!(await deleteSelf(kind, session.user.id, params.id))) return fail("Not found", 404);
    await logAudit(session.actingAs?.guardianId ?? session.user.id, `DELETE_${kind.audit}`, kind.table, params.id, req, { patientId: session.user.id });
    return ok({ items: await listSelf(kind, session.user.id) }, { message: "Removed" });
  } catch (e) {
    console.error("Self records DELETE error:", e);
    return fail("Server error", 500);
  }
}
