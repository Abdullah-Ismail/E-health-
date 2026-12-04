import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requireFacilityStaff } from "@/lib/facility";
import { ok, fail, parseBody } from "@/lib/api";
import { logAudit } from "@/lib/audit";
import { newApiKey } from "@/lib/fhir/server";

/** API keys this facility's hospital / lab systems use for the FHIR API. */
export async function GET() {
  try {
    const [, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    const r = await query(
      `SELECT c.id, c.name, c.key_prefix, c.scopes, c.created_at, c.last_used_at, c.revoked_at,
              u.first_name || ' ' || u.last_name AS created_by_name,
              (SELECT COUNT(*)::int FROM audit_logs l WHERE l.action = 'FHIR_WRITE' AND l.metadata->>'clientId' = c.id::text) AS writes,
              (SELECT COUNT(*)::int FROM audit_logs l WHERE l.action = 'FHIR_READ' AND l.metadata->>'clientId' = c.id::text) AS reads
       FROM fhir_clients c LEFT JOIN users u ON u.id = c.created_by
       WHERE c.facility_id = $1 ORDER BY c.revoked_at NULLS FIRST, c.created_at DESC`,
      [staff.facilityId]
    );
    return ok({ facilityCode: staff.facilityCode, clients: r.rows });
  } catch (e) {
    console.error("FHIR clients GET error:", e);
    return fail("Server error", 500);
  }
}

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  scopes: z.array(z.enum(["read", "write"])).min(1).default(["read", "write"]),
});

/** Create a key. The full key is returned once and only its hash is stored. */
export async function POST(req: NextRequest) {
  try {
    const [session, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    const [body, bad] = await parseBody(req, schema);
    if (bad) return bad;
    const active = await query<{ n: number }>("SELECT COUNT(*)::int AS n FROM fhir_clients WHERE facility_id = $1 AND revoked_at IS NULL", [staff.facilityId]);
    if (active.rows[0].n >= 10) return fail("A facility can have at most 10 active keys. Revoke one first.", 400);
    const k = newApiKey();
    const r = await query<{ id: string }>(
      `INSERT INTO fhir_clients (facility_id, name, key_prefix, key_hash, scopes, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [staff.facilityId, body.name, k.prefix, k.hash, Array.from(new Set(body.scopes)), session.user.id]
    );
    await logAudit(session.user.id, "CREATE_FHIR_KEY", "fhir_clients", r.rows[0].id, req, { facilityId: staff.facilityId, name: body.name });
    return ok({ id: r.rows[0].id, key: k.key }, { status: 201 });
  } catch (e) {
    console.error("FHIR clients POST error:", e);
    return fail("Server error", 500);
  }
}
