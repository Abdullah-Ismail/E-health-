import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { openShare } from "@/lib/sharing";
import { ok, fail } from "@/lib/api";

/** Open a share someone sent to my account (by national ID). */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Not found", 404);
    const viewerId = session.actingAs?.guardianId ?? session.user.id;
    const r = await openShare({ id: params.id }, { userId: viewerId, name: null }, req);
    if (!r.ok) return fail(r.error, r.status);
    return ok({ share: r.share, patient: r.patient, record: r.record });
  } catch (e) {
    console.error("Received share error:", e);
    return fail("Server error", 500);
  }
}
