// Things the patient records themselves (e-Nabız lets patients add these too):
// emergency notes, own documents, medicines nobody prescribed in the system, medication
// reminders, a side-effect diary, appointments booked elsewhere. One small config per kind
// keeps the API (src/app/api/self/[kind]) uniform: list, add, change, remove — own rows only.
import { z } from "zod";
import { query } from "@/lib/db";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").refine((d) => !Number.isNaN(Date.parse(d)), "Not a real date");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");
const text = (max: number) => z.string().trim().min(1, "Required").max(max);
const optText = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);

interface Kind {
  table: string;
  /** columns a patient may set, in insert order */
  cols: string[];
  schema: z.ZodObject<z.ZodRawShape>;
  list: string;          // SELECT … with $1 = patient id
  extraWhere?: string;   // extra condition for update/delete (e.g. only self-reported medicines)
  fixed?: Record<string, unknown>; // columns always set on insert
  audit: string;
  /** a rule across fields that zod's object schema can't hold (kept out so PATCH can use .partial()) */
  check?: (data: Record<string, unknown>) => string | null;
}

export const SELF_KINDS: Record<string, Kind> = {
  "emergency-notes": {
    table: "emergency_notes", cols: ["subject", "body"], audit: "EMERGENCY_NOTE",
    schema: z.object({ subject: text(120), body: text(2000) }),
    list: "SELECT id, subject, body, created_at, updated_at FROM emergency_notes WHERE patient_id = $1 ORDER BY updated_at DESC",
  },
  documents: {
    table: "patient_documents", cols: ["title", "kind", "document_date", "file_url", "file_type", "note"], audit: "PATIENT_DOCUMENT",
    schema: z.object({
      title: text(160), kind: z.enum(["lab", "imaging", "report", "prescription", "letter", "other"]).default("other"),
      document_date: date.optional().nullable().transform((v) => v || null),
      file_url: z.string().regex(/^\/uploads\/[0-9a-f-]{36}\.(png|jpg|gif|webp|pdf)$/, "Upload the file first"),
      file_type: z.enum(["image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf"]),
      note: optText(1000),
    }),
    list: "SELECT id, title, kind, document_date, file_url, file_type, note, created_at FROM patient_documents WHERE patient_id = $1 ORDER BY COALESCE(document_date, created_at::date) DESC, created_at DESC",
  },
  medicines: {
    table: "medications", cols: ["name", "dosage", "frequency", "start_date", "end_date", "notes"], audit: "SELF_MEDICATION",
    fixed: { self_reported: true, status: "active" }, extraWhere: "self_reported = TRUE",
    schema: z.object({
      name: text(200), dosage: text(100), frequency: text(100), start_date: date,
      end_date: date.optional().nullable().transform((v) => v || null), notes: optText(500),
    }),
    list: "SELECT id, name, dosage, frequency, start_date, end_date, status, notes FROM medications WHERE patient_id = $1 AND self_reported = TRUE ORDER BY start_date DESC",
  },
  reminders: {
    table: "medication_reminders", cols: ["medicine", "dose", "times", "start_date", "end_date", "active"], audit: "MEDICATION_REMINDER",
    schema: z.object({
      medicine: text(200), dose: optText(100), times: z.array(time).min(1, "Add at least one time").max(8),
      start_date: date.optional().transform((v) => v || new Date().toISOString().slice(0, 10)),
      end_date: date.optional().nullable().transform((v) => v || null), active: z.boolean().default(true),
    }),
    list: "SELECT id, medicine, dose, times, start_date, end_date, active, created_at FROM medication_reminders WHERE patient_id = $1 ORDER BY active DESC, created_at DESC",
  },
  "side-effects": {
    table: "medication_side_effects", cols: ["medicine", "effect", "severity", "started_on", "ended_on", "note"], audit: "SIDE_EFFECT_NOTE",
    schema: z.object({
      medicine: text(200), effect: text(200), severity: z.enum(["mild", "moderate", "severe"]).default("mild"), started_on: date,
      ended_on: date.optional().nullable().transform((v) => v || null), note: optText(1000),
    }),
    list: "SELECT id, medicine, effect, severity, started_on, ended_on, note, created_at FROM medication_side_effects WHERE patient_id = $1 ORDER BY started_on DESC",
  },
  measurements: {
    table: "growth_measurements", cols: ["measured_on", "weight_kg", "height_cm", "note"], audit: "GROWTH_MEASUREMENT",
    check: (d) => (d.weight_kg == null && d.height_cm == null ? "Enter a weight, a height, or both" : null),
    schema: z.object({
      measured_on: date.refine((d) => d <= new Date().toISOString().slice(0, 10), "Can't be in the future"),
      weight_kg: z.coerce.number().positive().max(199).optional().nullable(),
      height_cm: z.coerce.number().min(25).max(249).optional().nullable(),
      note: optText(300),
    }),
    list: "SELECT id, measured_on::text AS measured_on, weight_kg::float AS weight_kg, height_cm::float AS height_cm, note FROM growth_measurements WHERE patient_id = $1 ORDER BY measured_on",
  },
  appointments: {
    table: "personal_appointments", cols: ["scheduled_at", "place", "clinic", "doctor_name", "note"], audit: "PERSONAL_APPOINTMENT",
    schema: z.object({
      scheduled_at: z.string().refine((d) => !Number.isNaN(Date.parse(d)), "Not a real date and time"),
      place: text(160), clinic: optText(120), doctor_name: optText(120), note: optText(1000),
    }),
    list: "SELECT id, scheduled_at, place, clinic, doctor_name, note FROM personal_appointments WHERE patient_id = $1 ORDER BY scheduled_at DESC",
  },
};

export async function listSelf(kind: Kind, patientId: string) {
  return (await query(kind.list, [patientId])).rows;
}

export async function addSelf(kind: Kind, patientId: string, data: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const all = { ...Object.fromEntries(kind.cols.filter((c) => c in data).map((c) => [c, data[c]])), ...(kind.fixed ?? {}), ...extra };
  const cols = Object.keys(all);
  const r = await query<{ id: string }>(
    `INSERT INTO ${kind.table} (patient_id, ${cols.join(", ")}) VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(", ")}) RETURNING id`,
    [patientId, ...cols.map((c) => all[c])]
  );
  return r.rows[0].id;
}

export async function updateSelf(kind: Kind, patientId: string, id: string, data: Record<string, unknown>) {
  const cols = kind.cols.filter((c) => c in data && data[c] !== undefined);
  if (!cols.length) return false;
  const touch = kind.table === "emergency_notes" ? ", updated_at = NOW()" : "";
  const r = await query(
    `UPDATE ${kind.table} SET ${cols.map((c, i) => `${c} = $${i + 3}`).join(", ")}${touch}
     WHERE id = $1 AND patient_id = $2${kind.extraWhere ? ` AND ${kind.extraWhere}` : ""}`,
    [id, patientId, ...cols.map((c) => data[c])]
  );
  return (r.rowCount ?? 0) > 0;
}

export async function deleteSelf(kind: Kind, patientId: string, id: string) {
  const r = await query(`DELETE FROM ${kind.table} WHERE id = $1 AND patient_id = $2${kind.extraWhere ? ` AND ${kind.extraWhere}` : ""}`, [id, patientId]);
  return (r.rowCount ?? 0) > 0;
}

/** Today's doses from active reminders, with what was already marked taken. */
export async function todaysDoses(patientId: string) {
  const r = await query<{ id: string; medicine: string; dose: string | null; times: string[]; taken: string[] }>(
    `SELECT r.id, r.medicine, r.dose, r.times,
            COALESCE((SELECT array_agg(d.dose_time) FROM medication_doses d WHERE d.reminder_id = r.id AND d.dose_date = CURRENT_DATE), '{}') AS taken
     FROM medication_reminders r
     WHERE r.patient_id = $1 AND r.active AND r.start_date <= CURRENT_DATE AND (r.end_date IS NULL OR r.end_date >= CURRENT_DATE)
     ORDER BY r.created_at`, [patientId]);
  return r.rows.flatMap((x) => [...x.times].sort().map((t) => ({ reminderId: x.id, medicine: x.medicine, dose: x.dose, time: t, taken: x.taken.includes(t) })))
    .sort((a, b) => a.time.localeCompare(b.time));
}
