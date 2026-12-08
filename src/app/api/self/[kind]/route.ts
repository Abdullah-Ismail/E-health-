import { NextRequest } from "next/server";
import { requirePatient } from "@/lib/patient-guard";
import { SELF_KINDS, listSelf, addSelf } from "@/lib/self-records";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";

/** GET /api/self/{emergency-notes|documents|medicines|reminders|side-effects|measurements|appointments}: my own entries */
export async function GET(_req: NextRequest, { params }: { params: { kind: string } }) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    const kind = SELF_KINDS[params.kind];
    if (!kind) return fail("Not found", 404);
    return ok(await listSelf(kind, session.user.id));
  } catch (e) {
    console.error("Self records GET error:", e);
    return fail("Server error", 500);
  }
}

export async function POST(req: NextRequest, { params }: { params: { kind: string } }) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    const kind = SELF_KINDS[params.kind];
    if (!kind) return fail("Not found", 404);
    const [body, err] = await parseBody(req, kind.schema);
    if (err) return err;
    const problem = kind.check?.(body as Record<string, unknown>);
    if (problem) return fail(problem, 400);
    const extra = params.kind === "documents" ? { uploaded_by: session.actingAs?.guardianId ?? session.user.id } : {};
    const id = await addSelf(kind, session.user.id, body as Record<string, unknown>, extra);
    await logAudit(session.actingAs?.guardianId ?? session.user.id, `ADD_${kind.audit}`, kind.table, id, req, { patientId: session.user.id });
    return ok({ id, items: await listSelf(kind, session.user.id) }, { status: 201, message: "Saved" });
  } catch (e) {
    console.error("Self records POST error:", e);
    return fail("Server error", 500);
  }
}
