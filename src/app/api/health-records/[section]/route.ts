import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { ok, fail } from "@/lib/api";
import { logAudit } from "@/lib/audit";
import {
  getVisits, getUpcoming, getFamilyPhysician, getImaging, getPathology, getEpicrises, getReports, getScreenings, getDiseases,
} from "@/lib/portal";
import { screeningStatus } from "@/lib/screening";
import { isSectionLocked, LOCKED_ERROR, type LockableSection } from "@/lib/section-lock";

const SECTION_LOCK: Record<string, LockableSection> = {
  visits: "visits", imaging: "radiology", pathology: "pathology", epicrisis: "epicrisis", reports: "reports", screenings: "screening",
};

// GET /api/health-records/{visits|upcoming|family-physician|imaging|pathology|epicrisis|reports|screenings}
// The patient's own national-record sections (the portal pages render the same data server-side).
export async function GET(req: NextRequest, { params }: { params: { section: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    const uid = session.user.id;
    const lockAs = SECTION_LOCK[params.section];
    if (lockAs && (await isSectionLocked(session, lockAs))) return fail(LOCKED_ERROR, 423);

    let data: unknown;
    switch (params.section) {
      case "visits": {
        const encounter = req.nextUrl.searchParams.get("encounter") ?? undefined;
        if (encounter && !["outpatient", "emergency", "inpatient"].includes(encounter)) return fail("Invalid encounter type", 400);
        data = await getVisits(uid, { encounter });
        break;
      }
      case "upcoming": data = await getUpcoming(uid); break;
      case "family-physician": data = await getFamilyPhysician(uid); break;
      case "imaging": data = await getImaging(uid); break;
      case "pathology": data = await getPathology(uid); break;
      case "epicrisis": data = await getEpicrises(uid); break;
      case "reports": data = await getReports(uid); break;
      case "screenings": {
        const [rows, dx] = await Promise.all([getScreenings(uid), getDiseases(uid)]);
        data = screeningStatus(session.user.dateOfBirth, session.user.gender, rows, dx).map((s) => ({
          program: s.program.key, name: s.program.name, test: s.program.test, every: s.program.every,
          status: s.status, nextDue: s.nextDue, history: s.history,
        }));
        break;
      }
      default:
        return fail("Unknown section", 404);
    }

    await logAudit(uid, "view", `health_records.${params.section}`, null, req);
    return ok(data);
  } catch (err) {
    console.error("Health record section error:", err);
    return fail("Server error", 500);
  }
}
