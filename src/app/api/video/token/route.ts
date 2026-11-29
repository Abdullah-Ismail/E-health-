import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";

export const runtime = "nodejs";

function videoConfigured(): boolean {
  const sid = process.env.TWILIO_ACCOUNT_SID || "";
  const keySid = process.env.TWILIO_API_KEY_SID || "";
  const keySecret = process.env.TWILIO_API_KEY_SECRET || "";
  return sid.startsWith("AC") && keySid.startsWith("SK") && keySecret.length > 10 && !sid.includes("your");
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const appointmentId = req.nextUrl.searchParams.get("appointmentId");
    if (!appointmentId) return fail("appointmentId is required", 400);

    const result = await query<{
      id: string; patient_id: string; doctor_user_id: string; type: string;
      status: string; scheduled_at: string; duration_mins: number;
    }>(
      `SELECT a.id, a.patient_id, a.type, a.status, a.scheduled_at, a.duration_mins, d.user_id AS doctor_user_id
       FROM appointments a JOIN doctors d ON a.doctor_id = d.id
       WHERE a.id = $1`,
      [appointmentId]
    );
    const appt = result.rows[0];
    if (!appt) return fail("Appointment not found", 404);

    // Only the patient or the doctor on this appointment may join
    if (appt.patient_id !== session.user.id && appt.doctor_user_id !== session.user.id) {
      return fail("Forbidden", 403);
    }
    if (appt.type !== "telemedicine") return fail("This appointment is not a video consultation", 400);
    if (appt.status === "cancelled") return fail("This appointment was cancelled", 400);

    // Join window: 30 minutes before start until the end of the slot
    const start = new Date(appt.scheduled_at).getTime();
    const end = start + (appt.duration_mins || 30) * 60_000;
    const now = Date.now();
    if (now < start - 30 * 60_000) return fail("The video room opens 30 minutes before your appointment", 400);
    if (now > end + 30 * 60_000) return fail("This appointment has already ended", 400);

    if (!videoConfigured()) {
      return fail("Video calling is not configured (missing TWILIO_API_KEY_SID / TWILIO_API_KEY_SECRET)", 503);
    }

    const twilio = (await import("twilio")).default;
    const AccessToken = twilio.jwt.AccessToken;
    const VideoGrant = AccessToken.VideoGrant;

    const identity = `${session.user.firstName} ${session.user.lastName} - ${session.user.role}`;
    const token = new AccessToken(
      process.env.TWILIO_ACCOUNT_SID!,
      process.env.TWILIO_API_KEY_SID!,
      process.env.TWILIO_API_KEY_SECRET!,
      { identity, ttl: 3600 }
    );
    token.addGrant(new VideoGrant({ room: appt.id }));

    await logAudit(session.user.id, "JOIN_VIDEO_CALL", "appointments", appt.id, req);
    return ok({ token: token.toJwt(), roomName: appt.id, identity });
  } catch (err) {
    console.error("Video token error:", err);
    return fail("Could not create video token", 500);
  }
}
