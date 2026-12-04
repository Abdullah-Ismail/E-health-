import { getSession } from "@/lib/auth";
import { fail } from "@/lib/api";
import type { AuthSession } from "@/types";
import type { NextResponse } from "next/server";

/** Route guard for patient-only APIs: [session, null] or [null, errorResponse]. */
export async function requirePatient(): Promise<[AuthSession, null] | [null, NextResponse]> {
  const session = await getSession();
  if (!session) return [null, fail("Unauthorized", 401)];
  if (session.user.role !== "patient") return [null, fail("Patients only", 403)];
  return [session, null];
}
