// FHIR R4 client — wraps fetch calls to your HAPI FHIR server
// Replace FHIR_BASE_URL in .env with your actual server

const BASE = process.env.FHIR_BASE_URL || "http://localhost:8080/fhir";

async function fhirRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/fhir+json",
      Accept: "application/fhir+json",
      ...options.headers,
    },
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`FHIR error ${res.status}: ${err}`);
  }
  return res.json() as T;
}

// ─── Patient ──────────────────────────────────────────────────────────────────
export async function getFhirPatient(patientId: string) {
  return fhirRequest(`/Patient/${patientId}`);
}

export async function searchFhirPatient(nationalId: string) {
  return fhirRequest(`/Patient?identifier=${nationalId}`);
}

// ─── Observations (vitals, lab results) ──────────────────────────────────────
export async function getPatientObservations(patientId: string, category?: string) {
  const cat = category ? `&category=${category}` : "";
  return fhirRequest(`/Observation?patient=${patientId}&_sort=-date&_count=50${cat}`);
}

// ─── Conditions (diagnoses) ───────────────────────────────────────────────────
export async function getPatientConditions(patientId: string) {
  return fhirRequest(`/Condition?patient=${patientId}&_sort=-recorded-date`);
}

// ─── MedicationRequest ────────────────────────────────────────────────────────
export async function getPatientMedications(patientId: string) {
  return fhirRequest(`/MedicationRequest?patient=${patientId}&status=active`);
}

// ─── Immunizations ────────────────────────────────────────────────────────────
export async function getPatientImmunizations(patientId: string) {
  return fhirRequest(`/Immunization?patient=${patientId}&_sort=-date`);
}

// ─── DiagnosticReport (lab results) ──────────────────────────────────────────
export async function getPatientLabReports(patientId: string) {
  return fhirRequest(`/DiagnosticReport?patient=${patientId}&_sort=-date`);
}

// ─── AllergyIntolerance ───────────────────────────────────────────────────────
export async function getPatientAllergies(patientId: string) {
  return fhirRequest(`/AllergyIntolerance?patient=${patientId}`);
}

// ─── Write back ───────────────────────────────────────────────────────────────
export async function createFhirResource(resourceType: string, body: unknown) {
  return fhirRequest(`/${resourceType}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/**
 * Create a FHIR Patient resource for a newly registered user.
 * Best-effort with a short timeout: returns the new resource id, or null if
 * no FHIR server is reachable (registration must not depend on it).
 */
export async function createFhirPatientForUser(u: {
  nationalId: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  gender: string;
  email: string;
  phone: string;
}): Promise<string | null> {
  try {
    const res = await fetch(`${BASE}/Patient`, {
      method: "POST",
      headers: { "Content-Type": "application/fhir+json", Accept: "application/fhir+json" },
      signal: AbortSignal.timeout(3000),
      body: JSON.stringify({
        resourceType: "Patient",
        identifier: [{ system: "urn:oid:2.16.840.1.113883.2.16.1", value: u.nationalId }],
        name: [{ use: "official", family: u.lastName, given: [u.firstName] }],
        gender: u.gender === "other" ? "unknown" : u.gender,
        birthDate: u.dateOfBirth,
        telecom: [
          { system: "email", value: u.email },
          { system: "phone", value: u.phone },
        ],
        active: true,
      }),
    });
    if (!res.ok) return null;
    const created = (await res.json()) as { id?: string };
    return created.id ?? null;
  } catch {
    return null; // FHIR server unavailable — continue without it
  }
}
