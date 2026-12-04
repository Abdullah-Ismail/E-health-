// Inbound FHIR R4 API for hospital information systems (HIS / LIS).
//
// A facility's system authenticates with an API key created in the hospital
// view (Integrations) and can:
//   - find a patient by national ID (identity only),
//   - read the shared record of patients it has a care relationship with
//     (the patient's privacy choice applies, as in the hospital view),
//   - send records in: Encounter, Observation (lab), Condition, Immunization,
//     AllergyIntolerance, one at a time or in a Bundle (batch / transaction).
// Everything is stamped with the facility, written to the patient's access log,
// and shows up for the patient and every facility that treats them.
import { createHash, randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { facilityCareRelationship } from "@/lib/facility";
import { decideFacilityAccess } from "@/lib/consent";
import { ensureFacilityFile } from "@/lib/check-in";
import { findLabTest, loincCode } from "@/lib/codes";

// Identifier systems. The ministry should assign official URIs before production.
export const NATIONAL_ID_SYSTEM = process.env.FHIR_NATIONAL_ID_SYSTEM || "urn:ehealth-iq:national-id";
export const LICENSE_SYSTEM = process.env.FHIR_LICENSE_SYSTEM || "urn:ehealth-iq:practitioner-license";
export const mrnSystem = (facilityCode: string) => `urn:ehealth-iq:mrn:${facilityCode}`;
export const LOINC = "http://loinc.org";
export const ICD10 = "http://hl7.org/fhir/sid/icd-10";
export const ATC = "http://www.whocc.no/atc";

export const FHIR_RESOURCES = ["Patient", "Encounter", "Observation", "Condition", "MedicationRequest", "Immunization", "AllergyIntolerance", "DiagnosticReport"] as const;
export const WRITABLE = ["Encounter", "Observation", "Condition", "Immunization", "AllergyIntolerance"] as const;

// ─── Responses ──────────────────────────────────────────────────────────────
const FHIR_JSON = { "Content-Type": "application/fhir+json; charset=utf-8" };
export const fhirJson = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { ...FHIR_JSON, ...headers } });

export function outcome(status: number, code: string, diagnostics: string) {
  return fhirJson({ resourceType: "OperationOutcome", issue: [{ severity: status >= 500 ? "fatal" : "error", code, diagnostics }] }, status);
}

export function searchBundle(base: string, resources: unknown[]) {
  return {
    resourceType: "Bundle", type: "searchset", total: resources.length,
    entry: resources.map((r) => ({ fullUrl: `${base}/${(r as { resourceType: string; id: string }).resourceType}/${(r as { id: string }).id}`, resource: r, search: { mode: "match" } })),
  };
}

// ─── API keys ───────────────────────────────────────────────────────────────
export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

export function newApiKey() {
  const prefix = randomBytes(4).toString("hex");
  const key = `ehk_${prefix}_${randomBytes(24).toString("base64url")}`;
  return { key, prefix, hash: hashKey(key) };
}

export interface FhirClient { id: string; name: string; facilityId: string; facilityName: string; facilityCode: string; scopes: string[] }

export async function authenticate(req: Request): Promise<FhirClient | null> {
  const h = req.headers.get("authorization") || "";
  const m = h.match(/^Bearer\s+(ehk_[0-9a-f]{8}_[A-Za-z0-9_-]{20,})$/);
  if (!m) return null;
  const r = await query<{ id: string; name: string; facility_id: string; fname: string; code: string; scopes: string[] }>(
    `UPDATE fhir_clients c SET last_used_at = NOW() FROM facilities f
     WHERE c.key_hash = $1 AND c.revoked_at IS NULL AND f.id = c.facility_id
     RETURNING c.id, c.name, c.facility_id, f.name AS fname, f.code, c.scopes`,
    [hashKey(m[1])]
  );
  const c = r.rows[0];
  return c ? { id: c.id, name: c.name, facilityId: c.facility_id, facilityName: c.fname, facilityCode: c.code, scopes: c.scopes } : null;
}

/** Read access: care relationship + the patient's privacy choice (no emergency access for systems). */
export async function clientCanRead(client: FhirClient, patientId: string) {
  const rel = await facilityCareRelationship(client.facilityId, patientId);
  return (await decideFacilityAccess("00000000-0000-0000-0000-000000000000", patientId, rel)).allowed;
}

// ─── Mapping: database → FHIR ───────────────────────────────────────────────
const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : undefined);
const dateOnly = (d: unknown) => (d ? new Date(d as string).toISOString().slice(0, 10) : undefined);
const ref = (type: string, id: string | null | undefined, display?: string | null) => (id ? { reference: `${type}/${id}`, ...(display ? { display } : {}) } : undefined);
const clean = <T extends Record<string, unknown>>(o: T): T => { for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === null) delete o[k]; return o; };

export function toPatient(u: any, mrns: { code: string; mrn: string }[] = []) {
  return clean({
    resourceType: "Patient", id: u.id,
    identifier: [{ use: "official", system: NATIONAL_ID_SYSTEM, value: u.national_id }, ...mrns.map((m) => ({ use: "usual", system: mrnSystem(m.code), value: m.mrn }))],
    name: [{ use: "official", family: u.last_name, given: [u.first_name] }],
    gender: u.gender === "other" ? "other" : u.gender,
    birthDate: dateOnly(u.date_of_birth),
    telecom: u.phone ? [{ system: "phone", value: u.phone, use: "mobile" }] : undefined,
    address: u.district ? [{ district: u.district, country: "IQ" }] : undefined,
  });
}

const ENC_CLASS: Record<string, { code: string; display: string }> = {
  outpatient: { code: "AMB", display: "ambulatory" }, emergency: { code: "EMER", display: "emergency" }, inpatient: { code: "IMP", display: "inpatient encounter" },
};
export function toEncounter(a: any) {
  const cls = ENC_CLASS[a.encounter_type || "outpatient"] ?? ENC_CLASS.outpatient;
  return clean({
    resourceType: "Encounter", id: a.id,
    status: a.status === "completed" ? "finished" : a.status === "cancelled" ? "cancelled" : a.checked_in_at ? "arrived" : "planned",
    class: { system: "http://terminology.hl7.org/CodeSystem/v3-ActCode", ...cls },
    subject: ref("Patient", a.patient_id),
    participant: a.doctor_name ? [{ individual: { display: `Dr. ${a.doctor_name}`, identifier: a.license_number ? { system: LICENSE_SYSTEM, value: a.license_number } : undefined } }] : undefined,
    period: { start: iso(a.checked_in_at || a.scheduled_at) },
    reasonCode: a.reason ? [{ text: a.reason }] : undefined,
    serviceProvider: ref("Organization", a.facility_id, a.facility_name),
  });
}

const INTERP: Record<string, { code: string; display: string }> = {
  normal: { code: "N", display: "Normal" }, high: { code: "H", display: "High" }, low: { code: "L", display: "Low" }, critical: { code: "AA", display: "Critical abnormal" },
};
export function toObservation(l: any) {
  const num = Number(String(l.value).replace(",", "."));
  const isNum = l.value !== null && l.value !== "" && Number.isFinite(num) && /^[<>]?\s*-?[\d.,]+$/.test(String(l.value)) && !/^[<>]/.test(String(l.value));
  return clean({
    resourceType: "Observation", id: l.id, status: "final",
    category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/observation-category", code: "laboratory", display: "Laboratory" }] }],
    code: { coding: l.loinc_code ? [{ system: LOINC, code: l.loinc_code, display: findLabTest(l.test_name)?.name ?? l.test_name }] : undefined, text: l.test_name },
    subject: ref("Patient", l.patient_id),
    encounter: ref("Encounter", l.appointment_id),
    effectiveDateTime: iso(l.tested_at),
    ...(isNum ? { valueQuantity: clean({ value: num, unit: l.unit || undefined }) } : { valueString: String(l.value) }),
    interpretation: l.status && INTERP[l.status] ? [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation", ...INTERP[l.status] }] }] : undefined,
    referenceRange: l.reference_range ? [{ text: l.reference_range }] : undefined,
    performer: l.facility_id ? [ref("Organization", l.facility_id, l.facility_name || l.lab_name)] : undefined,
  });
}

export function toCondition(d: any) {
  return clean({
    resourceType: "Condition", id: d.id,
    clinicalStatus: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-clinical", code: d.status === "resolved" ? "resolved" : "active" }] },
    category: d.status === "chronic" ? [{ text: "chronic" }] : undefined,
    severity: d.severity ? { text: d.severity } : undefined,
    code: { coding: [{ system: ICD10, code: d.icd_code, display: d.description }], text: d.description },
    subject: ref("Patient", d.patient_id),
    encounter: ref("Encounter", d.appointment_id),
    recordedDate: iso(d.diagnosed_at),
    note: d.notes ? [{ text: d.notes }] : undefined,
  });
}

export function toImmunization(v: any) {
  return clean({
    resourceType: "Immunization", id: v.id, status: "completed",
    vaccineCode: { text: v.vaccine_name },
    patient: ref("Patient", v.patient_id),
    occurrenceDateTime: iso(v.administered_at),
    lotNumber: v.batch_number || undefined,
    performer: v.administered_by ? [{ actor: { display: v.administered_by } }] : undefined,
    location: v.location ? { display: v.location } : undefined,
    protocolApplied: v.dose ? [{ doseNumberString: v.dose }] : undefined,
  });
}

const CRIT: Record<string, string> = { mild: "low", moderate: "low", severe: "high", "life-threatening": "high" };
export function toAllergy(a: any) {
  return clean({
    resourceType: "AllergyIntolerance", id: a.id,
    clinicalStatus: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical", code: "active" }] },
    code: { text: a.allergen },
    patient: ref("Patient", a.patient_id),
    criticality: a.severity ? CRIT[a.severity] : undefined,
    reaction: a.reaction ? [{ manifestation: [{ text: a.reaction }], severity: a.severity === "mild" ? "mild" : a.severity === "moderate" ? "moderate" : a.severity ? "severe" : undefined }] : undefined,
    recordedDate: iso(a.recorded_at),
  });
}

export function toMedicationRequest(m: any) {
  return clean({
    resourceType: "MedicationRequest", id: m.id,
    status: m.rx_status === "active" || m.rx_status === "partially_dispensed" ? "active" : m.rx_status === "cancelled" ? "cancelled" : "completed",
    intent: "order",
    medicationCodeableConcept: { coding: m.atc_code ? [{ system: ATC, code: m.atc_code, display: m.name }] : undefined, text: `${m.name} ${m.dosage}` },
    subject: ref("Patient", m.patient_id),
    authoredOn: iso(m.issued_at),
    requester: m.doctor_name ? { display: `Dr. ${m.doctor_name}` } : undefined,
    groupIdentifier: m.rx_code ? { value: m.rx_code } : undefined,
    dosageInstruction: [{ text: [m.frequency, m.duration, m.instructions].filter(Boolean).join(" · ") }],
    dispenseRequest: m.quantity ? { quantity: { value: m.quantity }, validityPeriod: { end: dateOnly(m.valid_until) } } : { validityPeriod: { end: dateOnly(m.valid_until) } },
  });
}

export function toDiagnosticReport(r: any) {
  return clean({
    resourceType: "DiagnosticReport", id: r.id, status: r.status === "preliminary" || r.status === "pending" ? "preliminary" : "final",
    category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/v2-0074", code: r.kind === "imaging" ? "RAD" : "PAT", display: r.kind === "imaging" ? "Radiology" : "Pathology" }] }],
    code: { text: r.title },
    subject: ref("Patient", r.patient_id),
    encounter: ref("Encounter", r.appointment_id),
    effectiveDateTime: iso(r.at),
    identifier: r.accession_number ? [{ value: r.accession_number }] : undefined,
    performer: r.facility_id ? [ref("Organization", r.facility_id, r.facility_name)] : undefined,
    conclusion: r.conclusion || undefined,
    presentedForm: r.body ? [{ contentType: "text/plain", data: Buffer.from(r.body).toString("base64") }] : undefined,
  });
}

// ─── Reading a patient's resources ──────────────────────────────────────────
export async function readResources(type: string, patientId: string, id?: string): Promise<unknown[]> {
  const byId = id ? " AND x.id = $2" : "";
  const p = id ? [patientId, id] : [patientId];
  switch (type) {
    case "Encounter":
      return (await query(`SELECT x.*, du.first_name || ' ' || du.last_name AS doctor_name, d.license_number, COALESCE(x.facility_id, d.facility_id) AS facility_id, f.name AS facility_name
        FROM appointments x JOIN doctors d ON d.id = x.doctor_id JOIN users du ON du.id = d.user_id LEFT JOIN facilities f ON f.id = COALESCE(x.facility_id, d.facility_id)
        WHERE x.patient_id = $1${byId} ORDER BY x.scheduled_at DESC LIMIT 200`, p)).rows.map(toEncounter);
    case "Observation":
      return (await query(`SELECT x.*, f.name AS facility_name FROM lab_results x LEFT JOIN facilities f ON f.id = x.facility_id WHERE x.patient_id = $1${byId} ORDER BY x.tested_at DESC LIMIT 500`, p)).rows.map(toObservation);
    case "Condition":
      return (await query(`SELECT x.* FROM diagnoses x WHERE x.patient_id = $1${byId} ORDER BY x.diagnosed_at DESC LIMIT 200`, p)).rows.map(toCondition);
    case "Immunization":
      return (await query(`SELECT x.* FROM vaccinations x WHERE x.patient_id = $1${byId} ORDER BY x.administered_at DESC LIMIT 200`, p)).rows.map(toImmunization);
    case "AllergyIntolerance":
      return (await query(`SELECT x.* FROM allergies x WHERE x.patient_id = $1${byId}`, p)).rows.map(toAllergy);
    case "MedicationRequest":
      return (await query(`SELECT x.*, rx.patient_id, rx.issued_at, rx.valid_until, rx.status AS rx_status, rx.rx_code, du.first_name || ' ' || du.last_name AS doctor_name
        FROM prescription_medications x JOIN prescriptions rx ON rx.id = x.prescription_id LEFT JOIN users du ON du.id = rx.doctor_id
        WHERE rx.patient_id = $1${byId} ORDER BY rx.issued_at DESC LIMIT 200`, p)).rows.map(toMedicationRequest);
    case "DiagnosticReport":
      return (await query(`SELECT * FROM (
          SELECT 'imaging' AS kind, i.id, i.patient_id, i.appointment_id, i.facility_id, f.name AS facility_name, i.accession_number, i.status, i.performed_at AS at,
                 i.study_name AS title, i.impression AS conclusion, i.findings AS body
          FROM imaging_studies i LEFT JOIN facilities f ON f.id = i.facility_id WHERE i.patient_id = $1
          UNION ALL
          SELECT 'pathology', pr.id, pr.patient_id, pr.appointment_id, pr.facility_id, f.name, pr.accession_number, pr.status, COALESCE(pr.reported_at, pr.collected_at),
                 pr.specimen, pr.diagnosis, concat_ws(E'\\n\\n', pr.gross, pr.microscopic)
          FROM pathology_reports pr LEFT JOIN facilities f ON f.id = pr.facility_id WHERE pr.patient_id = $1
        ) x WHERE TRUE${byId} ORDER BY at DESC LIMIT 200`, p)).rows.map(toDiagnosticReport);
    default:
      return [];
  }
}

/** Which patient a resource belongs to (for GET /Type/:id). */
export async function patientOf(type: string, id: string): Promise<string | null> {
  const sql: Record<string, string> = {
    Encounter: "SELECT patient_id FROM appointments WHERE id = $1",
    Observation: "SELECT patient_id FROM lab_results WHERE id = $1",
    Condition: "SELECT patient_id FROM diagnoses WHERE id = $1",
    Immunization: "SELECT patient_id FROM vaccinations WHERE id = $1",
    AllergyIntolerance: "SELECT patient_id FROM allergies WHERE id = $1",
    MedicationRequest: "SELECT rx.patient_id FROM prescription_medications x JOIN prescriptions rx ON rx.id = x.prescription_id WHERE x.id = $1",
    DiagnosticReport: "SELECT patient_id FROM imaging_studies WHERE id = $1 UNION ALL SELECT patient_id FROM pathology_reports WHERE id = $1",
  };
  if (!sql[type] || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  return (await query<{ patient_id: string }>(sql[type], [id])).rows[0]?.patient_id ?? null;
}

// ─── Writing: FHIR → database ───────────────────────────────────────────────
export class FhirError extends Error { constructor(public status: number, public code: string, msg: string) { super(msg); } }

/** subject / patient: "Patient/<uuid>" or an identifier with the national ID. */
async function resolvePatient(r: any): Promise<string> {
  const s = r.subject ?? r.patient;
  if (!s) throw new FhirError(400, "required", `${r.resourceType}.${r.resourceType === "Immunization" || r.resourceType === "AllergyIntolerance" ? "patient" : "subject"} is required`);
  if (typeof s.reference === "string") {
    const m = s.reference.match(/^Patient\/([0-9a-f-]{36})$/i);
    if (m) { const u = await query("SELECT 1 FROM users WHERE id = $1 AND role = 'patient'", [m[1]]); if (u.rows[0]) return m[1]; }
    const q = s.reference.match(/^Patient\?identifier=(?:[^|]*\|)?(\d{12})$/);
    if (q) { const u = await query<{ id: string }>("SELECT id FROM users WHERE national_id = $1 AND role = 'patient'", [q[1]]); if (u.rows[0]) return u.rows[0].id; }
  }
  if (s.identifier?.value && /^\d{12}$/.test(s.identifier.value)) {
    const u = await query<{ id: string }>("SELECT id FROM users WHERE national_id = $1 AND role = 'patient'", [s.identifier.value]);
    if (u.rows[0]) return u.rows[0].id;
  }
  throw new FhirError(422, "not-found", "Patient not found: use subject.reference 'Patient/<id>' or subject.identifier with the national ID");
}

async function resolveEncounter(r: any, patientId: string, facilityId: string): Promise<string | null> {
  const m = typeof r.encounter?.reference === "string" ? r.encounter.reference.match(/^Encounter\/([0-9a-f-]{36})$/i) : null;
  if (!m) return null;
  const a = await query(`SELECT 1 FROM appointments a JOIN doctors d ON d.id = a.doctor_id WHERE a.id = $1 AND a.patient_id = $2 AND COALESCE(a.facility_id, d.facility_id) = $3`, [m[1], patientId, facilityId]);
  if (!a.rows[0]) throw new FhirError(422, "invalid", "encounter must be one of this patient's encounters at your facility");
  return m[1];
}

const codingOf = (cc: any, system: string) => (cc?.coding || []).find((c: any) => c.system === system);
const textOf = (cc: any) => cc?.text || cc?.coding?.[0]?.display || null;
const when = (v: unknown, field: string) => {
  if (!v || Number.isNaN(Date.parse(String(v)))) throw new FhirError(400, "required", `${field} is required (ISO date/time)`);
  if (Date.parse(String(v)) > Date.now() + 10 * 60 * 1000) throw new FhirError(400, "invalid", `${field} is in the future`);
  return new Date(String(v)).toISOString();
};

export interface WriteResult { resourceType: string; id: string; patientId: string; summary: string }

export async function createResource(client: FhirClient, r: any): Promise<WriteResult> {
  if (!r || typeof r !== "object" || !r.resourceType) throw new FhirError(400, "structure", "Body must be a FHIR resource");
  if (!(WRITABLE as readonly string[]).includes(r.resourceType)) throw new FhirError(405, "not-supported", `Creating ${r.resourceType} is not supported. Writable: ${WRITABLE.join(", ")}`);
  const patientId = await resolvePatient(r);

  // Encounter registers a visit at the facility (like a check-in), which
  // creates the care relationship. Everything else needs one already.
  if (r.resourceType !== "Encounter" && !(await facilityCareRelationship(client.facilityId, patientId)).hasVisit) {
    throw new FhirError(403, "forbidden", "This patient has no encounter at your facility. Send an Encounter first.");
  }

  switch (r.resourceType) {
    case "Encounter": {
      const lic = (r.participant || []).map((p: any) => p.individual?.identifier?.value).find(Boolean);
      if (!lic) throw new FhirError(400, "required", "Encounter.participant[0].individual.identifier.value must be the treating doctor's licence number");
      const d = await query<{ id: string; user_id: string }>("SELECT id, user_id FROM doctors WHERE license_number = $1 AND facility_id = $2 AND is_active", [lic, client.facilityId]);
      if (!d.rows[0]) throw new FhirError(422, "not-found", `No active doctor with licence ${lic} at ${client.facilityName}`);
      const cls = r.class?.code === "EMER" ? "emergency" : r.class?.code === "IMP" ? "inpatient" : "outpatient";
      const start = when(r.period?.start, "Encounter.period.start");
      const finished = r.status === "finished" || !!r.period?.end;
      const ext = (r.identifier || [])[0]?.value || null;
      if (ext) {
        const dup = await query<{ id: string }>("SELECT id FROM appointments WHERE external_id = $1 AND source_client_id = $2", [ext, client.id]);
        if (dup.rows[0]) return { resourceType: "Encounter", id: dup.rows[0].id, patientId, summary: "encounter (already received)" };
      }
      const ins = await query<{ id: string }>(
        `INSERT INTO appointments (patient_id, doctor_id, type, status, scheduled_at, reason, facility_id, encounter_type, checked_in_at, source_client_id, external_id)
         VALUES ($1,$2,'in-person',$3,$4,$5,$6,$7,$4,$8,$9) RETURNING id`,
        [patientId, d.rows[0].id, finished ? "completed" : "confirmed", start, textOf(r.reasonCode?.[0]) || "Visit (from hospital system)", client.facilityId, cls, client.id, ext]
      );
      await ensureFacilityFile(client.facilityId, patientId, null);
      return { resourceType: "Encounter", id: ins.rows[0].id, patientId, summary: `${cls} visit` };
    }
    case "Observation": {
      const loinc = codingOf(r.code, LOINC);
      const name = textOf(r.code) || (loinc && findLabTest(loinc.display || "")?.name) || loinc?.display;
      if (!name) throw new FhirError(400, "required", "Observation.code needs text or a LOINC coding with display");
      const vq = r.valueQuantity, vs = r.valueString ?? r.valueCodeableConcept?.text;
      if (vq?.value === undefined && vs === undefined) throw new FhirError(400, "required", "Observation needs valueQuantity or valueString");
      const interp = r.interpretation?.[0]?.coding?.[0]?.code as string | undefined;
      const status = !interp ? "normal" : ["H", "HU", ">"].includes(interp) ? "high" : ["L", "LU", "<"].includes(interp) ? "low" : ["HH", "LL", "AA", "A"].includes(interp) ? "critical" : "normal";
      const rr = r.referenceRange?.[0];
      const range = rr?.text || (rr?.low?.value !== undefined || rr?.high?.value !== undefined ? `${rr?.low?.value ?? ""}–${rr?.high?.value ?? ""}` : null);
      const enc = await resolveEncounter(r, patientId, client.facilityId);
      const ins = await query<{ id: string }>(
        `INSERT INTO lab_results (patient_id, test_name, value, unit, reference_range, status, tested_at, lab_name, facility_id, appointment_id, loinc_code, source_client_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [patientId, name, String(vq?.value ?? vs), vq?.unit || vq?.code || null, range, status, when(r.effectiveDateTime || r.issued, "Observation.effectiveDateTime"),
         `${client.facilityName} laboratory`, client.facilityId, enc, loinc?.code || loincCode(name), client.id]
      );
      return { resourceType: "Observation", id: ins.rows[0].id, patientId, summary: name };
    }
    case "Condition": {
      const icd = codingOf(r.code, ICD10);
      if (!icd?.code) throw new FhirError(400, "required", `Condition.code needs an ICD-10 coding (system ${ICD10})`);
      const clin = r.clinicalStatus?.coding?.[0]?.code;
      const chronic = (r.category || []).some((c: any) => /chronic/i.test(textOf(c) || ""));
      const sev = /severe/i.test(textOf(r.severity) || "") ? "severe" : /moderate/i.test(textOf(r.severity) || "") ? "moderate" : "mild";
      const enc = await resolveEncounter(r, patientId, client.facilityId);
      const ins = await query<{ id: string }>(
        `INSERT INTO diagnoses (patient_id, icd_code, description, severity, status, diagnosed_at, notes, facility_id, appointment_id, source_client_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [patientId, icd.code, icd.display || textOf(r.code) || icd.code, sev, ["resolved", "inactive", "remission"].includes(clin) ? "resolved" : chronic ? "chronic" : "active",
         r.recordedDate ? when(r.recordedDate, "Condition.recordedDate") : new Date().toISOString(), r.note?.[0]?.text || null, client.facilityId, enc, client.id]
      );
      return { resourceType: "Condition", id: ins.rows[0].id, patientId, summary: `${icd.display || icd.code}` };
    }
    case "Immunization": {
      const name = textOf(r.vaccineCode);
      if (!name) throw new FhirError(400, "required", "Immunization.vaccineCode needs text or display");
      const ins = await query<{ id: string }>(
        `INSERT INTO vaccinations (patient_id, vaccine_name, dose, administered_at, batch_number, administered_by, location, facility_id, source_client_id)
         VALUES ($1,$2,$3,$4,$5,$6,$6,$7,$8) RETURNING id`,
        [patientId, name, r.protocolApplied?.[0]?.doseNumberString ?? (r.protocolApplied?.[0]?.doseNumberPositiveInt ? `Dose ${r.protocolApplied[0].doseNumberPositiveInt}` : null),
         when(r.occurrenceDateTime, "Immunization.occurrenceDateTime"), r.lotNumber || null, client.facilityName, client.facilityId, client.id]
      );
      return { resourceType: "Immunization", id: ins.rows[0].id, patientId, summary: name };
    }
    case "AllergyIntolerance": {
      const name = textOf(r.code);
      if (!name) throw new FhirError(400, "required", "AllergyIntolerance.code needs text or display");
      const rs = r.reaction?.[0]?.severity;
      const severity = r.criticality === "high" ? (rs === "severe" ? "life-threatening" : "severe") : rs === "moderate" ? "moderate" : rs === "severe" ? "severe" : "mild";
      const ins = await query<{ id: string }>(
        `INSERT INTO allergies (patient_id, allergen, reaction, severity, source_client_id) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
        [patientId, name, r.reaction?.[0]?.manifestation?.map((m: any) => textOf(m)).filter(Boolean).join(", ") || null, severity, client.id]
      );
      return { resourceType: "AllergyIntolerance", id: ins.rows[0].id, patientId, summary: name };
    }
  }
  throw new FhirError(405, "not-supported", "Not supported");
}

/** After writes: one access-log entry and one notification per patient. */
export async function afterWrites(client: FhirClient, results: WriteResult[], req: Request) {
  const byPatient = new Map<string, WriteResult[]>();
  for (const r of results) byPatient.set(r.patientId, [...(byPatient.get(r.patientId) || []), r]);
  for (const [patientId, rs] of Array.from(byPatient.entries())) {
    await logAudit(null, "FHIR_WRITE", "fhir", rs[0].id, req, { patientId, facilityId: client.facilityId, client: client.name, clientId: client.id, resources: rs.map((r: WriteResult) => r.resourceType) });
    const labs = rs.filter((r: WriteResult) => r.resourceType === "Observation");
    if (labs.length) {
      await createNotification(patientId, "lab_result", `New test results from ${client.facilityName}`,
        `${labs.length} result${labs.length > 1 ? "s" : ""} (${labs.map((l: WriteResult) => l.summary).slice(0, 4).join(", ")}) were added to your record.`, { source: "fhir" });
    }
  }
}
