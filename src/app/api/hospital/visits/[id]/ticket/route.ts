import { requireFacilityStaff } from "@/lib/facility";
import { visitTicket } from "@/lib/check-in";
import { ok, fail } from "@/lib/api";

/** The visit ticket for a visit at this facility (for printing at the desk). */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const [, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Visit not found", 404);
    const t = await visitTicket(params.id, staff.facilityId);
    if (!t) return fail("Visit not found at your facility", 404);
    return ok(t);
  } catch (err) {
    console.error("Ticket error:", err);
    return fail("Server error", 500);
  }
}
