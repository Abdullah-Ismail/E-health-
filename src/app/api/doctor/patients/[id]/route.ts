import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { doctorCanAccessPatient, getDoctorProfile } from "@/lib/doctor";
import { getPatientChart } from "@/lib/chart";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Doctors only", 403);
    if (!(await doctorCanAccessPatient(session.user.id, params.id))) return fail("Forbidden", 403);

    // Every record carries the facility it came from: this is the shared national record.
    const [viewer, chart] = await Promise.all([getDoctorProfile(session.user.id), getPatientChart(params.id)]);
    if (!chart) return fail("Patient not found", 404);

    await logAudit(session.user.id, "VIEW_PATIENT_CHART", "patients", params.id, req);

    return ok({ ...chart, viewerFacilityId: viewer?.facilityId ?? null });
  } catch (err) {
    console.error("Doctor patient chart GET error:", err);
    return fail("Server error", 500);
  }
}
