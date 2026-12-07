import { requireFacilityStaff } from "@/lib/facility";
import { waitingRoomQueue } from "@/lib/check-in";
import { ok, fail } from "@/lib/api";

/** Waiting-room screen data: ticket, masked name and clinic of patients waiting today. */
export async function GET() {
  try {
    const [, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    return ok({ facility: staff.facilityName, items: await waitingRoomQueue(staff.facilityId) });
  } catch (e) {
    console.error("Waiting-room screen error:", e);
    return fail("Server error", 500);
  }
}
