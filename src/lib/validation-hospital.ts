import { z } from "zod";

const trimmed = (max = 255) => z.string().trim().min(1, "Required").max(max);
const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));
const isoDateTime = z.string().refine((s) => !Number.isNaN(Date.parse(s)), "Invalid date/time")
  .refine((s) => Date.parse(s) <= Date.now() + 5 * 60 * 1000, "Can't be in the future");
const nationalIdField = z
  .string()
  .transform((s) => s.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\d{12}$/, "Enter the 12-digit national ID"));

// ─── Hospital front desk: check-in (walk-ins need a treating doctor) ────────

export const hospitalCheckInSchema = z
  .object({
    patientId: z.string().uuid(),
    // Identity check at the desk: the national card, or the hospital card (file number)
    nationalId: nationalIdField.optional(),
    mrn: z.string().trim().max(30).optional().or(z.literal("")),
    encounterType: z.enum(["outpatient", "emergency"]).default("outpatient"),
    triageLevel: z.enum(["red", "yellow", "green"]).optional(),
    reason: trimmed(500),
    appointmentId: z.string().uuid().optional().or(z.literal("")),
    doctorId: z.string().uuid().optional().or(z.literal("")),
  })
  .refine((d) => !!d.nationalId || !!d.mrn, {
    message: "Type the national ID from the patient's card, or their hospital file number",
    path: ["nationalId"],
  })
  .refine((d) => !!d.appointmentId || !!d.doctorId, {
    message: "Choose the doctor who will see this walk-in patient",
    path: ["doctorId"],
  })
  .refine((d) => d.encounterType !== "emergency" || !!d.triageLevel, {
    message: "Choose a triage colour for an emergency patient",
    path: ["triageLevel"],
  });

export const deskSearchSchema = z.union([
  z.object({ q: z.string().trim().min(1, "Type something to search").max(100) }),
  z.object({ patientId: z.string().uuid() }),
]);

// ─── Recording test results into the national record ────────────────────────

export const labResultsCreateSchema = z.object({
  appointmentId: z.string().uuid().optional().or(z.literal("")),
  testedAt: isoDateTime,
  labName: optionalText(200),
  results: z
    .array(
      z.object({
        testName: trimmed(200),
        value: trimmed(100),
        unit: optionalText(50),
        referenceRange: optionalText(100),
        status: z.enum(["normal", "low", "high", "critical"]),
      })
    )
    .min(1, "Add at least one result")
    .max(20),
});

export const imagingCreateSchema = z.object({
  appointmentId: z.string().uuid().optional().or(z.literal("")),
  modality: z.enum(["X-ray", "Ultrasound", "CT", "MRI", "Mammography", "Echo"]),
  bodyPart: optionalText(100),
  studyName: trimmed(200),
  performedAt: isoDateTime,
  findings: optionalText(4000),
  impression: trimmed(2000),
  radiologist: optionalText(200),
  status: z.enum(["preliminary", "final"]).default("final"),
});

// ─── Managing the facility's doctors ────────────────────────────────────────

export const facilityDoctorCreateSchema = z.object({
  firstName: trimmed(100),
  lastName: trimmed(100),
  gender: z.enum(["male", "female"]),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
  nationalId: nationalIdField,
  email: z.string().trim().toLowerCase().email("Invalid email").max(255),
  phone: z.string().trim().regex(/^\+?[0-9 ]{7,20}$/, "Invalid phone number"),
  specialization: trimmed(100),
  licenseNumber: trimmed(50),
});

export const facilityDoctorUpdateSchema = z.object({
  isActive: z.boolean(),
});
