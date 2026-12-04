import { z } from "zod";

const trimmed = (max = 255) => z.string().trim().min(1, "Required").max(max);

// ─── Diagnoses ──────────────────────────────────────────────────────────────

export const diagnosisCreateSchema = z.object({
  icdCode: trimmed(20),
  description: trimmed(500),
  severity: z.enum(["mild", "moderate", "severe"]),
  status: z.enum(["active", "resolved", "chronic"]).optional().default("active"),
  notes: z.string().trim().max(2000).optional().or(z.literal("")),
});

// ─── Medications (added directly to a patient's active list) ────────────────

export const doctorMedicationCreateSchema = z.object({
  name: trimmed(200),
  dosage: trimmed(100),
  frequency: trimmed(100),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
});

// ─── Prescriptions (formal Rx with QR/PDF on the patient side) ──────────────

export const prescriptionIssueSchema = z.object({
  appointmentId: z.string().uuid().optional().or(z.literal("")),
  validDays: z.number().int().min(1).max(365).optional().default(30),
  medications: z
    .array(
      z.object({
        name: trimmed(200),
        dosage: trimmed(100),
        frequency: trimmed(100),
        duration: z.string().trim().max(100).optional().or(z.literal("")),
        quantity: z.number().int().min(1).max(1000).optional(),
        instructions: z.string().trim().max(500).optional().or(z.literal("")),
      })
    )
    .min(1, "Add at least one medication")
    .max(10),
});

// ─── Appointment status updates (doctor side — broader than patient's) ──────

export const doctorAppointmentUpdateSchema = z.object({
  status: z.enum(["confirmed", "completed", "cancelled"]),
  notes: z.string().trim().max(2000).optional().or(z.literal("")),
});

// ─── Front-desk check-in by national ID ─────────────────────────────────────

/** Accepts "2198 5079 0001" or "219850790001"; normalises to 12 digits. */
const nationalIdField = z
  .string()
  .transform((s) => s.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\d{12}$/, "Enter the 12-digit national ID"));

export const checkInLookupSchema = z.object({
  nationalId: nationalIdField,
});

export const checkInCreateSchema = z.object({
  nationalId: nationalIdField,
  patientId: z.string().uuid(),
  encounterType: z.enum(["outpatient", "emergency"]).default("outpatient"),
  reason: trimmed(500),
  appointmentId: z.string().uuid().optional().or(z.literal("")),
});

// ─── Refill requests (doctor decision) ──────────────────────────────────────

export const refillDecisionSchema = z
  .object({
    decision: z.enum(["approve", "reject"]),
    note: z.string().trim().max(1000).optional().or(z.literal("")),
    // Approve only: how many days to extend the medication by (default 30).
    extendDays: z.number().int().min(1).max(180).optional(),
  })
  .refine((d) => d.decision === "approve" || !d.extendDays, {
    message: "extendDays only applies to approvals",
    path: ["extendDays"],
  });

// ─── Emergency (break-glass) access ─────────────────────────────────────────
export const emergencyAccessSchema = z.object({
  reason: z.string().trim().min(10, "Describe the emergency (at least 10 characters)").max(500),
});
