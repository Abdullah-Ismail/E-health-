import { z } from "zod";

const trimmed = (max = 255) => z.string().trim().min(1, "Required").max(max);

// ─── Auth ─────────────────────────────────────────────────────────────────────

export const registerSchema = z.object({
  nationalId: z.string().trim().regex(/^\d{12}$/, "National ID must be the 12-digit number on your Iraqi national card"),
  firstName: trimmed(100),
  lastName: trimmed(100),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
  gender: z.enum(["male", "female", "other"]),
  email: z.string().trim().toLowerCase().email("Invalid email"),
  phone: z.string().trim().regex(/^\+?\d[\d\s-]{6,18}$/, "Invalid phone number"),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  bloodType: z.enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]).optional().or(z.literal("")),
  allergies: z
    .array(z.object({ allergen: trimmed(200), reaction: z.string().trim().max(500).optional(), severity: z.enum(["mild", "moderate", "severe", "life-threatening"]).optional() }))
    .max(20)
    .optional(),
  emergencyContactName: z.string().trim().max(200).optional(),
  emergencyContactPhone: z.string().trim().max(30).optional(),
});

export const loginSchema = z.object({
  // Email address or the 12-digit national ID
  email: z.string().trim().toLowerCase().refine((v) => /^\d{12}$/.test(v) || z.string().email().safeParse(v).success, "Enter your email or 12-digit national ID"),
  password: z.string().min(1, "Password required").max(128),
  rememberMe: z.boolean().optional().default(false),
});

export const otpRequestSchema = z.object({
  // National ID (12 digits) or mobile number (07xx… or +9647xx…)
  identifier: z.string().trim().min(6).max(20),
  rememberMe: z.boolean().optional().default(false),
});
export const otpVerifySchema = z.object({
  otpId: z.string().uuid(),
  code: z.string().trim().regex(/^\d{6}$/, "The code is 6 digits"),
});

// ─── Profile ──────────────────────────────────────────────────────────────────

export const profileUpdateSchema = z.object({
  firstName: trimmed(100).optional(),
  lastName: trimmed(100).optional(),
  phone: z.string().trim().regex(/^\+?\d[\d\s-]{6,18}$/, "Invalid phone number").optional(),
  email: z.string().trim().toLowerCase().email("Invalid email").optional(),
  bloodType: z.enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]).optional().or(z.literal("")),
  emergencyContactName: z.string().trim().max(200).optional().or(z.literal("")),
  emergencyContactPhone: z.string().trim().max(30).optional().or(z.literal("")),
});

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, "Current password required"),
  newPassword: z.string().min(8, "New password must be at least 8 characters").max(128),
  confirmPassword: z.string(),
}).refine((d) => d.newPassword === d.confirmPassword, {
  message: "Passwords do not match",
  path: ["confirmPassword"],
});

// ─── Health records ───────────────────────────────────────────────────────────

export const allergyCreateSchema = z.object({
  allergen: trimmed(200),
  reaction: z.string().trim().max(500).optional(),
  severity: z.enum(["mild", "moderate", "severe", "life-threatening"]),
});

export const vitalsCreateSchema = z.object({
  bloodPressureSystolic: z.number().int().min(50).max(300).optional().nullable(),
  bloodPressureDiastolic: z.number().int().min(30).max(200).optional().nullable(),
  heartRate: z.number().int().min(20).max(300).optional().nullable(),
  temperature: z.number().min(30).max(45).optional().nullable(),
  oxygenSaturation: z.number().min(50).max(100).optional().nullable(),
  weight: z.number().min(1).max(500).optional().nullable(),
  height: z.number().min(30).max(280).optional().nullable(),
  bloodGlucose: z.number().min(10).max(1000).optional().nullable(),
});

export const vaccinationCreateSchema = z.object({
  vaccineName: trimmed(200),
  dose: z.string().trim().max(50).optional(),
  administeredAt: z.string().min(4),
  nextDueDate: z.string().optional().or(z.literal("")),
  batchNumber: z.string().trim().max(100).optional(),
  administeredBy: z.string().trim().max(200).optional(),
  location: z.string().trim().max(200).optional(),
});

export const refillRequestSchema = z.object({
  medicationId: z.string().uuid(),
});

// ─── Appointments ─────────────────────────────────────────────────────────────

export const appointmentCreateSchema = z.object({
  doctorId: z.string().uuid(),
  type: z.enum(["in-person", "telemedicine"]),
  scheduledAt: z.string().datetime({ offset: true }).or(z.string().datetime()),
  reason: trimmed(1000),
  durationMins: z.number().int().min(10).max(120).optional().default(30),
});

export const appointmentUpdateSchema = z.object({
  status: z.enum(["cancelled"]),
});

// ─── Doctors / reviews ────────────────────────────────────────────────────────

export const reviewCreateSchema = z.object({
  appointmentId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(2000).optional(),
});

// ─── Prescriptions ────────────────────────────────────────────────────────────

export const sendToPharmacySchema = z.object({
  pharmacyId: z.string().uuid(),
});

// ─── Assistant ────────────────────────────────────────────────────────────────

export const chatSchema = z.object({
  message: z.string().trim().min(1).max(4000),
});

export const symptomCheckSchema = z.object({
  location: trimmed(200),
  duration: trimmed(100),
  severity: z.number().int().min(1).max(10),
  associatedSymptoms: z.array(z.string().trim().max(100)).max(30),
  history: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const explainLabSchema = z.object({
  testName: trimmed(200),
  value: trimmed(100),
  unit: z.string().trim().max(50).optional().or(z.literal("")),
  referenceRange: z.string().trim().max(100).optional().or(z.literal("")),
  status: z.string().trim().max(20).optional().or(z.literal("")),
});

// ─── Messaging ────────────────────────────────────────────────────────────────

export const messageCreateSchema = z.object({
  content: z.string().trim().max(5000).default(""),
  attachmentUrl: z.string().trim().max(500).optional().or(z.literal("")),
}).refine((d) => d.content.length > 0 || (d.attachmentUrl && d.attachmentUrl.length > 0), {
  message: "Message cannot be empty",
  path: ["content"],
});

// ─── Billing ──────────────────────────────────────────────────────────────────

export const claimCreateSchema = z.object({
  appointmentId: z.string().uuid(),
  amount: z.number().positive().max(1_000_000),
  insuranceProvider: trimmed(200),
  policyNumber: trimmed(100),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const paySchema = z.object({
  claimId: z.string().uuid(),
});

export const attachCardSchema = z.object({
  paymentMethodId: z.string().trim().min(1).max(100),
});

// ─── Notifications ────────────────────────────────────────────────────────────

export const notificationPrefsSchema = z.object({
  preferences: z.array(z.object({ type: z.string().trim().min(1).max(50), enabled: z.boolean() })).max(30),
});
