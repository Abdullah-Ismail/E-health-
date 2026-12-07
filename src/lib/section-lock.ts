// Protected sections: the patient picks parts of their record that need a fresh SMS code
// before they open (e-Nabız asks for one before showing visits). A correct code unlocks
// all of the patient's protected sections in this browser for UNLOCK_MINUTES.
import { cookies } from "next/headers";
import jwt from "jsonwebtoken";
import { query } from "@/lib/db";
import type { AuthSession } from "@/types";

export const LOCKABLE_SECTIONS = ["visits", "diseases", "tests", "reports", "radiology", "pathology", "epicrisis", "screening"] as const;
export type LockableSection = (typeof LOCKABLE_SECTIONS)[number];

export const SECTION_LABELS: Record<LockableSection, string> = {
  visits: "My visits", diseases: "My diseases", tests: "My tests", reports: "My reports",
  radiology: "Radiology", pathology: "Pathology", epicrisis: "Discharge summaries", screening: "Screening",
};

export const LOCKED_ERROR = "This section is protected. Unlock it with the SMS code first.";
export const UNLOCK_COOKIE = "ehealth_unlock";
export const UNLOCK_MINUTES = 15;

export async function getLockedSections(patientId: string): Promise<LockableSection[]> {
  const r = await query<{ locked_sections: string[] }>("SELECT locked_sections FROM users WHERE id = $1", [patientId]);
  return (r.rows[0]?.locked_sections ?? []).filter((s): s is LockableSection => (LOCKABLE_SECTIONS as readonly string[]).includes(s));
}

/** The person holding the phone: the parent when a parent is viewing a child's record. */
export function unlockHolderId(session: AuthSession) {
  return session.actingAs?.guardianId ?? session.user.id;
}

export function signUnlock(session: AuthSession) {
  return jwt.sign({ p: session.user.id, h: unlockHolderId(session), k: "unlock" }, process.env.JWT_SECRET!, { expiresIn: `${UNLOCK_MINUTES}m` });
}

function unlockValid(session: AuthSession): boolean {
  const raw = cookies().get(UNLOCK_COOKIE)?.value;
  if (!raw) return false;
  try {
    const t = jwt.verify(raw, process.env.JWT_SECRET!) as { p?: string; h?: string; k?: string };
    return t.k === "unlock" && t.p === session.user.id && t.h === unlockHolderId(session);
  } catch {
    return false;
  }
}

/** True when this section is protected and not unlocked in this browser right now. */
export async function isSectionLocked(session: AuthSession, section: LockableSection): Promise<boolean> {
  const locked = await getLockedSections(session.user.id);
  if (!locked.includes(section)) return false;
  return !unlockValid(session);
}

/** The protected sections still closed in this browser (for APIs that return several at once). */
export async function closedSections(session: AuthSession): Promise<Set<LockableSection>> {
  const locked = await getLockedSections(session.user.id);
  if (!locked.length || unlockValid(session)) return new Set();
  return new Set(locked);
}
