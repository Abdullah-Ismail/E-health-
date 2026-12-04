import type { NextRequest } from "next/server";
import { query } from "@/lib/db";

export function getClientIp(req: NextRequest | Request): string | null {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim();
  return null;
}

/**
 * Write an entry to audit_logs. Never throws — auditing must not break the
 * request it is attached to.
 */
export async function logAudit(
  userId: string | null,
  action: string,
  resource: string,
  resourceId: string | null,
  req?: NextRequest | Request,
  metadata?: Record<string, unknown>
): Promise<void> {
  try {
    const ip = req ? getClientIp(req) : null;
    const userAgent = req ? req.headers.get("user-agent") : null;
    // Which patient this entry is about, so the patient can see it in their access log
    const metaPatient = typeof metadata?.patientId === "string" ? (metadata.patientId as string) : null;
    const patientId = metaPatient ?? (resource === "patients" ? resourceId : null);
    await query(
      `INSERT INTO audit_logs (user_id, action, resource, resource_id, ip_address, user_agent, metadata, patient_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [userId, action, resource, resourceId, ip, userAgent, metadata ? JSON.stringify(metadata) : null, patientId]
    );
  } catch (err) {
    console.error("Audit log failed:", err);
  }
}
