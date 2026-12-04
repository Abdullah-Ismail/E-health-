// Family accounts: parents and legal guardians see and manage the records of
// their children under 18 (e-Nabız "Family" / child accounts).
//
// A parent asks for a link by entering the child's national ID and date of
// birth. It stays pending until a registration desk (any facility's hospital
// view) checks the family documents and verifies it. Once active the parent
// can switch to the child's record (cookie ehealth_profile, see getSession).
// Access stops by itself on the child's 18th birthday.
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { fail } from "@/lib/api";
import type { NextResponse } from "next/server";

export const RELATIONSHIPS = ["father", "mother", "legal_guardian"] as const;
export const RELATIONSHIP_LABEL: Record<string, string> = { father: "Father", mother: "Mother", legal_guardian: "Legal guardian" };

export interface FamilyLink {
  id: string; child_id: string; first_name: string; last_name: string; date_of_birth: string; age: number; gender: string;
  relationship: string; status: string; requested_at: string; verified_at: string | null; verified_facility: string | null;
  national_id_last4: string; adult: boolean;
}

export async function listFamily(guardianId: string) {
  const r = await query<FamilyLink>(
    `SELECT g.id, g.child_id, c.first_name, c.last_name, c.date_of_birth, EXTRACT(YEAR FROM AGE(c.date_of_birth))::int AS age, c.gender,
            g.relationship, g.status, g.requested_at, g.verified_at, f.name AS verified_facility,
            RIGHT(c.national_id, 4) AS national_id_last4, (c.date_of_birth <= CURRENT_DATE - INTERVAL '18 years') AS adult
     FROM guardian_links g JOIN users c ON c.id = g.child_id LEFT JOIN facilities f ON f.id = g.verified_facility_id
     WHERE g.guardian_id = $1 AND g.status IN ('pending','active','rejected')
     ORDER BY (g.status = 'active') DESC, c.date_of_birth DESC`,
    [guardianId]
  );
  return r.rows;
}

/**
 * Guard for family-management APIs. Always resolves to the person really
 * signed in (the guardian), even while they are viewing a child's record.
 */
export async function requireGuardian(): Promise<[{ guardianId: string; actingChildId: string | null }, null] | [null, NextResponse]> {
  const session = await getSession();
  if (!session) return [null, fail("Unauthorized", 401)];
  const guardianId = session.actingAs?.guardianId ?? session.user.id;
  if (!session.actingAs && session.user.role !== "patient") return [null, fail("Patients only", 403)];
  return [{ guardianId, actingChildId: session.actingAs ? session.user.id : null }, null];
}
