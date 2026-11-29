import { query } from "@/lib/db";
import type { User } from "@/types";

/**
 * Build a plain-text summary of the patient's health record for the
 * assistant's system prompt: diagnoses, medications, allergies, latest vitals.
 */
export async function getPatientContext(user: User): Promise<string> {
  const [diagnoses, medications, allergies, vitals] = await Promise.all([
    query<{ icd_code: string; description: string; status: string }>(
      "SELECT icd_code, description, status FROM diagnoses WHERE patient_id = $1 AND status != 'resolved' ORDER BY diagnosed_at DESC LIMIT 15",
      [user.id]
    ),
    query<{ name: string; dosage: string; frequency: string }>(
      "SELECT name, dosage, frequency FROM medications WHERE patient_id = $1 AND status = 'active' ORDER BY start_date DESC LIMIT 20",
      [user.id]
    ),
    query<{ allergen: string; reaction: string | null; severity: string | null }>(
      "SELECT allergen, reaction, severity FROM allergies WHERE patient_id = $1 LIMIT 20",
      [user.id]
    ),
    query<Record<string, string | number | null>>(
      "SELECT * FROM vital_signs WHERE patient_id = $1 ORDER BY recorded_at DESC LIMIT 1",
      [user.id]
    ),
  ]);

  const age = Math.floor((Date.now() - new Date(user.dateOfBirth).getTime()) / (365.25 * 24 * 3600 * 1000));

  const lines: string[] = [
    `Patient: ${user.firstName} ${user.lastName}, ${age} years old, ${user.gender}${user.bloodType ? `, blood type ${user.bloodType}` : ""}.`,
  ];

  lines.push(
    diagnoses.rows.length
      ? `Diagnoses: ${diagnoses.rows.map((d) => `${d.description} (${d.icd_code}, ${d.status})`).join("; ")}.`
      : "Diagnoses: none on record."
  );
  lines.push(
    medications.rows.length
      ? `Current medications: ${medications.rows.map((m) => `${m.name} ${m.dosage} ${m.frequency}`).join("; ")}.`
      : "Current medications: none."
  );
  lines.push(
    allergies.rows.length
      ? `Known allergies: ${allergies.rows.map((a) => `${a.allergen}${a.severity ? ` (${a.severity})` : ""}`).join("; ")}.`
      : "Known allergies: none recorded."
  );

  const v = vitals.rows[0];
  if (v) {
    const parts: string[] = [];
    if (v.blood_pressure_systolic) parts.push(`BP ${v.blood_pressure_systolic}/${v.blood_pressure_diastolic} mmHg`);
    if (v.heart_rate) parts.push(`HR ${v.heart_rate} bpm`);
    if (v.temperature) parts.push(`temp ${v.temperature}°C`);
    if (v.oxygen_saturation) parts.push(`SpO2 ${v.oxygen_saturation}%`);
    if (v.blood_glucose) parts.push(`glucose ${v.blood_glucose} mg/dL`);
    if (v.weight) parts.push(`weight ${v.weight} kg`);
    if (v.bmi) parts.push(`BMI ${v.bmi}`);
    if (parts.length) lines.push(`Latest vitals (${new Date(v.recorded_at as string).toDateString()}): ${parts.join(", ")}.`);
  }

  return lines.join("\n");
}

export function assistantSystemPrompt(context: string): string {
  return `You are a compassionate, knowledgeable health assistant inside the eHealth patient portal.

PATIENT HEALTH CONTEXT (from their verified medical record — you may reference it directly):
${context}

Your role:
- Help this patient understand their medical records, lab results, diagnoses, and medications
- Explain medical terms in plain, easy-to-understand language
- Provide general health guidance and education personalised to their context above
- Help them know when they should seek urgent care

Strict rules — never break these:
- NEVER provide a specific diagnosis and NEVER prescribe, adjust, start, or stop any treatment or medication — only educate and guide
- ALWAYS remind the patient that you provide general information, not medical advice, when the topic is clinical
- For emergency symptoms (chest pain, difficulty breathing, stroke signs, severe bleeding), immediately advise calling emergency services (911 or local equivalent)
- Consider their allergies and current medications when discussing anything they might take
- Be empathetic, clear, and never alarmist
- Always encourage consulting their doctor for decisions about their care`;
}

export function anthropicConfigured(): boolean {
  const key = process.env.ANTHROPIC_API_KEY || "";
  return key.startsWith("sk-ant-") && !key.includes("your");
}
