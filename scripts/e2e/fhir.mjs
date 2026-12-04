// FHIR API: a hospital system gets a key, finds a patient, registers a visit,
// sends lab results / diagnosis in a Bundle, reads the record; privacy applies.
import { Client, check, done, db, one, BASE } from "./lib.mjs";

console.log("FHIR API for hospital systems");
const F = `${BASE}/api/fhir/r4`;
const fhir = async (key, method, path, body) => {
  const res = await fetch(F + path, { method, headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(body ? { "Content-Type": "application/fhir+json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null), type: res.headers.get("content-type") };
};

let r = await fhir(null, "GET", "/metadata");
check("metadata is public and is a CapabilityStatement", r.status === 200 && r.json.resourceType === "CapabilityStatement" && r.type.includes("fhir+json"), r);
r = await fhir(null, "GET", "/Observation?patient=x");
check("no key → 401 OperationOutcome", r.status === 401 && r.json.resourceType === "OperationOutcome", r.status);

const gth = await one(`SELECT f.id FROM facilities f WHERE f.code = 'RAF-GTH'`);
const lic = (await one(`SELECT license_number FROM doctors WHERE facility_id = $1 AND is_active ORDER BY license_number LIMIT 1`, [gth.id])).license_number;
// A resident with no link to this hospital yet
const pat = await one(`SELECT u.id, u.national_id, u.email FROM users u
  WHERE u.role = 'patient' AND u.email LIKE '%@town.ehealth.iq' AND u.record_sharing = 'all_care'
    AND NOT EXISTS (SELECT 1 FROM appointments a LEFT JOIN doctors d ON d.id = a.doctor_id WHERE a.patient_id = u.id AND COALESCE(a.facility_id, d.facility_id) = $1)
    AND NOT EXISTS (SELECT 1 FROM doctors fd WHERE fd.id = u.family_doctor_id AND fd.facility_id = $1)
    AND NOT EXISTS (SELECT 1 FROM facility_patients fp WHERE fp.patient_id = u.id AND fp.facility_id = $1)
  ORDER BY u.national_id LIMIT 1`, [gth.id]);

const admin = new Client(); await admin.login("admin.gth@town.ehealth.iq");
r = await admin.post("/api/hospital/fhir-clients", { name: "E2E laboratory system" });
check("hospital creates an API key (shown once)", r.json.success && /^ehk_[0-9a-f]{8}_/.test(r.json.data.key), r.json);
const key = r.json.data.key, clientId = r.json.data.id;
r = await admin.post("/api/hospital/fhir-clients", { name: "E2E read only", scopes: ["read"] });
const roKey = r.json.data.key, roId = r.json.data.id;
r = await admin.get("/api/hospital/fhir-clients");
check("key list shows prefix, never the key", r.json.data.clients.some((c) => c.id === clientId) && !JSON.stringify(r.json).includes(key.slice(14)), r.json);

r = await fhir(key, "GET", `/Patient?identifier=urn:ehealth-iq:national-id|${pat.national_id}`);
check("find patient by national ID", r.json.total === 1 && r.json.entry[0].resource.id === pat.id, r.json);
r = await fhir(key, "GET", `/Observation?patient=${pat.id}`);
check("no care relationship → record is closed", r.status === 403, r.status);
r = await fhir(key, "POST", "/Observation", { resourceType: "Observation", status: "final", subject: { reference: `Patient/${pat.id}` }, code: { text: "Glucose" }, valueQuantity: { value: 5, unit: "mmol/L" }, effectiveDateTime: new Date().toISOString() });
check("can't add results before a visit", r.status === 403, r.json);

const now = new Date().toISOString();
const ext = `E2E-${Date.now()}`;
const bundle = { resourceType: "Bundle", type: "transaction", entry: [
  { fullUrl: "urn:uuid:enc1", request: { method: "POST", url: "Encounter" }, resource: { resourceType: "Encounter", status: "finished", class: { code: "AMB" }, identifier: [{ value: ext }],
      subject: { identifier: { system: "urn:ehealth-iq:national-id", value: pat.national_id } }, participant: [{ individual: { identifier: { value: lic } } }], period: { start: now }, reasonCode: [{ text: "Fatigue" }] } },
  { request: { method: "POST", url: "Observation" }, resource: { resourceType: "Observation", status: "final", subject: { reference: `Patient/${pat.id}` }, encounter: { reference: "urn:uuid:enc1" },
      code: { coding: [{ system: "http://loinc.org", code: "718-7", display: "Hemoglobin" }], text: "Hemoglobin" }, valueQuantity: { value: 9.1, unit: "g/dL" }, interpretation: [{ coding: [{ code: "L" }] }], referenceRange: [{ low: { value: 12 }, high: { value: 16 } }], effectiveDateTime: now } },
  { request: { method: "POST", url: "Condition" }, resource: { resourceType: "Condition", subject: { reference: `Patient/${pat.id}` }, encounter: { reference: "urn:uuid:enc1" },
      code: { coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: "D50.9", display: "Iron deficiency anaemia" }] }, recordedDate: now } },
] };
r = await fhir(key, "POST", "", bundle);
check("bad path rejected", r.status === 404 || r.status === 405, r.status);
const bad = JSON.parse(JSON.stringify(bundle)); bad.entry[2].resource.code = { text: "no ICD" };
r = await fhir(key, "POST", "/Bundle", bad);
check("transaction with an invalid entry is rolled back", r.status === 400 && !(await one(`SELECT 1 AS x FROM appointments WHERE external_id = $1`, [ext])), r.json);
r = await fhir(key, "POST", "/Bundle", bundle);
check("transaction Bundle: visit + lab + diagnosis created", r.status === 200 && r.json.type === "transaction-response" && r.json.entry.length === 3 && r.json.entry.every((e) => e.response.status.startsWith("201")), r.json);
const lab = await one(`SELECT l.loinc_code, l.status, l.appointment_id, a.external_id FROM lab_results l JOIN appointments a ON a.id = l.appointment_id WHERE l.patient_id = $1 AND l.source_client_id = $2`, [pat.id, clientId]);
check("lab result linked to the new visit, LOINC kept, flagged low", lab?.loinc_code === "718-7" && lab.status === "low" && lab.external_id === ext, lab);
r = await fhir(key, "POST", "/Encounter", bundle.entry[0].resource);
check("re-sending the same visit doesn't duplicate it", (await one(`SELECT COUNT(*)::int AS n FROM appointments WHERE external_id = $1`, [ext])).n === 1, r.json);

r = await fhir(key, "GET", `/Observation?patient=${pat.id}&code=http://loinc.org|718-7`);
check("search Observation by patient and LOINC", r.json.resourceType === "Bundle" && r.json.total >= 1 && r.json.entry.every((e) => e.resource.code.coding.some((c) => c.code === "718-7")), r.json);
const obsId = r.json.entry?.[0]?.resource.id;
r = await fhir(key, "GET", `/Observation/${obsId}`);
check("read Observation by id", r.json.id === obsId && r.json.valueQuantity?.value === 9.1, r.json);
r = await fhir(key, "GET", `/Condition?patient=${pat.id}`);
check("Condition with ICD-10", r.json.entry?.some((e) => e.resource.code.coding.some((c) => c.code === "D50.9")), r.json);
r = await fhir(key, "GET", `/Patient/${pat.id}`);
check("read Patient with national ID and hospital file number", r.json.identifier?.some((i) => i.value === pat.national_id) && r.json.identifier?.some((i) => i.system === "urn:ehealth-iq:mrn:RAF-GTH"), r.json);
r = await fhir(roKey, "POST", "/Observation", bundle.entry[1].resource);
check("read-only key can't write", r.status === 403, r.status);

// The patient sees it and controls it
const p = new Client(); await p.login(pat.email);
r = await p.get("/api/health-records/labs");
check("patient sees the result from the hospital system", JSON.stringify(r.json).includes("Hemoglobin"), r.status);
r = await p.get("/api/privacy/access-log");
const log = r.json.data || [];
check("reads and writes are in the patient's access log", log.some((x) => x.action === "FHIR_WRITE" && x.actor_name === "E2E laboratory system") && log.some((x) => x.action === "FHIR_READ"), log.slice(0, 3));
r = await p.patch("/api/privacy/settings", { level: "none" });
r = await fhir(key, "GET", `/Observation?patient=${pat.id}`);
check("patient turns sharing off → system can't read", r.status === 403, r.status);
await p.patch("/api/privacy/settings", { level: "all_care" });

r = await admin.del(`/api/hospital/fhir-clients/${clientId}`);
r = await fhir(key, "GET", `/Patient?identifier=${pat.national_id}`);
check("revoked key stops working", r.status === 401, r.status);

// Clean up
await db.query(`DELETE FROM lab_results WHERE source_client_id = ANY($1)`, [[clientId, roId]]);
await db.query(`DELETE FROM diagnoses WHERE source_client_id = ANY($1)`, [[clientId, roId]]);
await db.query(`DELETE FROM notifications WHERE user_id = $1 AND metadata->>'source' = 'fhir'`, [pat.id]).catch(() => {});
await db.query(`DELETE FROM appointments WHERE source_client_id = ANY($1)`, [[clientId, roId]]);
await db.query(`DELETE FROM facility_patients WHERE patient_id = $1 AND facility_id = $2`, [pat.id, gth.id]);
await db.query(`DELETE FROM audit_logs WHERE metadata->>'clientId' = ANY($1)`, [[clientId, roId]]);
await db.query(`DELETE FROM fhir_clients WHERE id = ANY($1)`, [[clientId, roId]]);
await db.end();
done();
