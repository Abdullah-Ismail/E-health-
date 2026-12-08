import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/api";
import { pharmaciesOnDuty, dutyRoster } from "@/lib/public-health";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/audit";

/** Public: pharmacies on night duty now, and the rota for the coming week. */
export async function GET(req: NextRequest) {
  try {
    if (!rateLimit(`duty:${getClientIp(req) ?? "unknown"}`, 120, 15 * 60 * 1000).ok) return fail("Too many requests", 429);
    const [now, roster] = await Promise.all([pharmaciesOnDuty(), dutyRoster(7)]);
    return ok({ now, roster });
  } catch (e) {
    console.error("On-duty pharmacies error:", e);
    return fail("Server error", 500);
  }
}
