import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { query } from "@/lib/db";
import type { User, AuthSession } from "@/types";

const JWT_SECRET = process.env.JWT_SECRET!;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

export const SESSION_COOKIE = "ehealth_token";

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

export function verifyToken(token: string): { userId: string; role: string } | null {
  try {
    return jwt.verify(token, JWT_SECRET) as { userId: string; role: string };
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
            fhir_patient_id, stripe_customer_id, created_at
     FROM users WHERE id = $1`,
    [payload.userId]
  );

  if (!result.rows[0]) return null;

  return {
    user: mapUserRow(result.rows[0]),
    token,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  };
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
