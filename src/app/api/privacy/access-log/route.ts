import { NextRequest } from "next/server";
import { requirePatient } from "@/lib/patient-guard";
import { getAccessLog } from "@/lib/privacy";
import { ok, fail } from "@/lib/api";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Who opened or added to my record, newest first. ?from=YYYY-MM-DD&to=YYYY-MM-DD */
export async function GET(req: NextRequest) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    const sp = req.nextUrl.searchParams;
    const from = sp.get("from"); const to = sp.get("to");
    if ((from && !DATE.test(from)) || (to && !DATE.test(to))) return fail("Dates must be YYYY-MM-DD", 400);
    return ok(await getAccessLog(session.user.id, { from: from || undefined, to: to || undefined }));
  } catch (err) {
    console.error("Access log error:", err);
    return fail("Server error", 500);
  }
}
