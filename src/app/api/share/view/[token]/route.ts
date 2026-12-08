import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { openShare } from "@/lib/sharing";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/audit";
import { ok, fail } from "@/lib/api";

/** Public: open a shared part of a record by its link (no sign-in unless the share is for one account). */
export async function GET(req: NextRequest, { params }: { params: { token: string } }) {
  try {
    const limit = rateLimit(`share-view:${getClientIp(req) ?? "unknown"}`, 60, 15 * 60 * 1000);
    if (!limit.ok) return fail("Too many requests. Try again later.", 429);
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(params.token)) return fail("This link is not valid.", 404);
    const session = await getSession();
    const r = await openShare({ token: params.token }, { userId: session ? session.actingAs?.guardianId ?? session.user.id : null, name: null }, req);
    if (!r.ok) return fail(r.error, r.status);
    return ok({ share: { categories: r.share.categories, data_from: r.share.data_from, data_to: r.share.data_to, expires_at: r.share.expires_at }, patient: r.patient, record: r.record });
  } catch (e) {
    console.error("Share view error:", e);
    return fail("Server error", 500);
  }
}
