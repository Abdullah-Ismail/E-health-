import { NextRequest, NextResponse } from "next/server";
import { DENIED_MESSAGE } from "@/lib/consent";
import { getSession } from "@/lib/auth";
import { doctorAccessDecision, getDoctorProfile } from "@/lib/doctor";
import { getPatientChart } from "@/lib/chart";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Doctors only", 403);
    const access = await doctorAccessDecision(session.user.id, params.id);
    if (!access.allowed) {
      return NextResponse.json({ success: false, error: DENIED_MESSAGE[access.reason] || "Forbidden", reason: access.reason,
        canUseEmergencyAccess: access.reason !== "no_relationship" || !!(await getDoctorProfile(session.user.id))?.facilityId }, { status: 403 });
    }

    // Every record carries the facility it came from: this is the shared national record.
    const [viewer, chart] = await Promise.all([getDoctorProfile(session.user.id), getPatientChart(params.id)]);
    if (!chart) return fail("Patient not found", 404);

    await logAudit(session.user.id, "VIEW_PATIENT_CHART", "patients", params.id, req, access.reason === "emergency" ? { emergency: true } : undefined);

    return ok({ ...chart, viewerFacilityId: viewer?.facilityId ?? null, emergencyAccess: access.reason === "emergency" });
  } catch (err) {
    console.error("Doctor patient chart GET error:", err);
    return fail("Server error", 500);
  }
}
