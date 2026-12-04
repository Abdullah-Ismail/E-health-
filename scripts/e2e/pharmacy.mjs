// Pharmacy: find e-prescriptions by national ID / code / QR, dispense in parts, patient sees it.
import { Client, check, done, db, one } from "./lib.mjs";

console.log("Pharmacy dispensing");
const sara = await one(`SELECT id, national_id FROM users WHERE email = 'sara@example.com'`);
const doc = new Client(); await doc.login("dr.khalil@example.com");
let r = await doc.post(`/api/doctor/patients/${sara.id}/prescriptions`, { validDays: 30, medications: [
  { name: "Amoxicillin", dosage: "500 mg", frequency: "Three times daily", duration: "7 days", quantity: 2 },
  { name: "Paracetamol", dosage: "500 mg", frequency: "When needed", quantity: 1 } ] });
check("doctor issues a prescription", r.json.success, r.json);
const rx = await one(`SELECT id, rx_code FROM prescriptions WHERE patient_id = $1 ORDER BY issued_at DESC LIMIT 1`, [sara.id]);
check("prescription has an 8-character code", /^[0-9A-F]{8}$/.test(rx.rx_code), rx);

const ph = new Client(); await ph.login("pharm.jamiaa@town.ehealth.iq");
r = await ph.post("/api/pharmacy/lookup", { q: sara.national_id });
check("lookup by national ID lists valid prescriptions and allergies", r.json.success && r.json.data.prescriptions.some((p) => p.id === rx.id) && Array.isArray(r.json.data.allergies), r.json);
r = await ph.post("/api/pharmacy/lookup", { q: `RX-${rx.rx_code}` });
check("lookup by prescription code", r.json.data?.prescriptions?.[0]?.id === rx.id, r.json);
r = await ph.post("/api/pharmacy/lookup", { q: JSON.stringify({ prescriptionId: rx.id, nationalId: sara.national_id }) });
check("lookup by the QR from the patient's app", r.json.data?.prescriptions?.[0]?.id === rx.id, r.json);
r = await ph.post("/api/pharmacy/lookup", { q: JSON.stringify({ prescriptionId: rx.id, nationalId: "199999999999" }) });
check("QR with someone else's national ID is refused", r.status === 400, r.status);

const lines = r.json.data?.prescriptions?.[0]?.medications ?? (await ph.post("/api/pharmacy/lookup", { q: rx.rx_code })).json.data.prescriptions[0].medications;
const amox = lines.find((m) => m.name === "Amoxicillin"), para = lines.find((m) => m.name === "Paracetamol");
r = await ph.post(`/api/pharmacy/prescriptions/${rx.id}/dispense`, { lines: [{ medicationId: amox.id, quantity: 3 }] });
check("can't give more than prescribed", r.status === 400, r.json);
r = await ph.post(`/api/pharmacy/prescriptions/${rx.id}/dispense`, { lines: [{ medicationId: amox.id, quantity: 1, product: "Amoxil 500" }] });
check("partial dispense", r.json.data?.status === "partially_dispensed", r.json);

const ph2 = new Client(); await ph2.login("pharm.shifa@town.ehealth.iq");
r = await ph2.post(`/api/pharmacy/prescriptions/${rx.id}/dispense`, { lines: [{ medicationId: amox.id, quantity: 1 }, { medicationId: para.id, quantity: 1 }] });
check("another pharmacy completes it", r.json.data?.status === "dispensed", r.json);
r = await ph2.post(`/api/pharmacy/prescriptions/${rx.id}/dispense`, { lines: [{ medicationId: para.id, quantity: 1 }] });
check("a dispensed prescription can't be dispensed again", r.status === 409, r.status);

const pat = new Client(); await pat.login("sara@example.com");
r = await pat.get("/api/prescriptions");
const mine = (r.json.data || []).find((p) => p.id === rx.id);
check("patient sees it as dispensed", mine?.status === "dispensed" && mine?.pharmacy_name === "Al-Shifa Pharmacy", mine);
r = await pat.get("/api/privacy/access-log");
check("pharmacy lookups and dispensing are in the access log", (r.json.data || []).some((x) => x.action === "DISPENSE_PRESCRIPTION") && (r.json.data || []).some((x) => x.action === "PHARMACY_VIEW_PRESCRIPTIONS"));
r = await ph.get("/api/pharmacy/today");
check("pharmacy sees today's dispensing", (r.json.data?.items || []).some((i) => i.rx_code === rx.rx_code), r.json);
r = await doc.post("/api/pharmacy/lookup", { q: sara.national_id });
check("doctors can't use the pharmacy API", r.status === 403, r.status);

await db.query(`DELETE FROM prescriptions WHERE id = $1`, [rx.id]);
await db.end();
done();
