import { requireGuardian, listFamily } from "@/lib/family";
import { ok, fail } from "@/lib/api";

/** My children (verified, pending and declined links) and whose record I am viewing now. */
export async function GET() {
  try {
    const [g, deny] = await requireGuardian();
    if (deny) return deny;
    return ok({ links: await listFamily(g.guardianId), actingChildId: g.actingChildId });
  } catch (e) {
    console.error("Family GET error:", e);
    return fail("Server error", 500);
  }
}
