import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { query } from "@/lib/db";
import type { User, AuthSession } from "@/types";

const JWT_SECRET = process.env.JWT_SECRET!;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

export const SESSION_COOKIE = "ehealth_token";
/** Which family member's record a parent is viewing (child user id); see getSession. */
export const PROFILE_COOKIE = "ehealth_profile";

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signToken(payload: { userId: string; role: string }, rememberMe = false): string {
  const expiresIn = (rememberMe ? "30d" : JWT_EXPIRES_IN) as jwt.SignOptions["expiresIn"];
  return jwt.sign(payload, JWT_SECRET, { expiresIn });
}

export function verifyToken(token: string): { userId: string; role: string; iat?: number } | null {
  try {
    return jwt.verify(token, JWT_SECRET) as { userId: string; role: string; iat?: number };
  } catch {
    return null;
  }
}

export function sessionCookieOptions(rememberMe = false) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    maxAge: 60 * 60 * 24 * (rememberMe ? 30 : 7),
    path: "/",
  };
}

interface UserRow {
  id: string;
  national_id: string;
  email: string;
  phone: string;
  first_name: string;
  last_name: string;
  date_of_birth: string;
  gender: User["gender"];
  blood_type: string | null;
  role: User["role"];
  avatar_url: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  fhir_patient_id: string | null;
  stripe_customer_id: string | null;
  created_at: string;
  sessions_valid_after?: string | null;
}

export function mapUserRow(row: UserRow): User {
  return {
    id: row.id,
    nationalId: row.national_id,
    email: row.email,
    phone: row.phone,
    firstName: row.first_name,
    lastName: row.last_name,
    dateOfBirth: row.date_of_birth,
    gender: row.gender,
    bloodType: row.blood_type ?? undefined,
    role: row.role,
    avatarUrl: row.avatar_url ?? undefined,
    emergencyContactName: row.emergency_contact_name ?? undefined,
    emergencyContactPhone: row.emergency_contact_phone ?? undefined,
    fhirPatientId: row.fhir_patient_id ?? undefined,
    stripeCustomerId: row.stripe_customer_id ?? undefined,
    createdAt: row.created_at,
  };
}

export async function getSession(): Promise<AuthSession | null> {
  const cookieStore = cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const payload = verifyToken(token);
  if (!payload) return null;

  const result = await query<UserRow>(
    `SELECT id, national_id, email, phone, first_name, last_name,
            date_of_birth, gender, blood_type, role, avatar_url,
            emergency_contact_name, emergency_contact_phone,
            fhir_patient_id, stripe_customer_id, created_at, sessions_valid_after
     FROM users WHERE id = $1 AND account_status = 'active'`,
    [payload.userId]
  );

  // A deactivated or closed account has no session, so signing out everywhere is immediate
  if (!result.rows[0]) return null;
  // "Log out from all devices" ends every session signed before it (iat is in whole seconds)
  const after = result.rows[0].sessions_valid_after;
  if (after && (payload.iat ?? 0) * 1000 < Math.floor(new Date(after).getTime() / 1000) * 1000) return null;
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const me = mapUserRow(result.rows[0]);

  // Family accounts: a parent who switched to a child's record acts as that
  // child for the patient portal, while the link is verified and the child is under 18.
  const profileId = cookieStore.get(PROFILE_COOKIE)?.value;
  if (profileId && profileId !== me.id && me.role === "patient" && /^[0-9a-f-]{36}$/i.test(profileId)) {
    const child = await query<UserRow & { relationship: string }>(
      `SELECT c.id, c.national_id, c.email, c.phone, c.first_name, c.last_name, c.date_of_birth, c.gender, c.blood_type, c.role,
              c.avatar_url, c.emergency_contact_name, c.emergency_contact_phone, c.fhir_patient_id, c.stripe_customer_id, c.created_at,
              g.relationship
       FROM guardian_links g JOIN users c ON c.id = g.child_id
       WHERE g.guardian_id = $1 AND g.child_id = $2 AND g.status = 'active'
         AND c.date_of_birth > (CURRENT_DATE - INTERVAL '18 years')`,
      [me.id, profileId]
    );
    if (child.rows[0]) {
      return {
        user: mapUserRow(child.rows[0]), token, expiresAt,
        actingAs: { guardianId: me.id, guardianName: `${me.firstName} ${me.lastName}`, relationship: child.rows[0].relationship },
      };
    }
  }

  return { user: me, token, expiresAt };
}

export async function requireAuth(): Promise<AuthSession> {
  const session = await getSession();
  if (!session) throw new Error("Unauthorized");
  return session;
}

export async function requireRole(role: User["role"]): Promise<AuthSession> {
  const session = await requireAuth();
  if (session.user.role !== role) throw new Error("Forbidden");
  return session;
}

/** Doctors may only access a patient's data if they share an appointment. */
export async function doctorCanAccessPatient(doctorUserId: string, patientId: string): Promise<boolean> {
  const result = await query(
    `SELECT 1 FROM appointments a
     JOIN doctors d ON d.id = a.doctor_id
     WHERE d.user_id = $1 AND a.patient_id = $2
     LIMIT 1`,
    [doctorUserId, patientId]
  );
  return result.rows.length > 0;
}
