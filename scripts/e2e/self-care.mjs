// Records and self-care (from e-Nabız): medication reminders and doses, side-effect diary,
// self-reported medicines, emergency notes, own documents, personal appointments and visit notes,
// follow-up plan, child growth percentiles, calculators, tests by test, favorites; and the doctor
// seeing what the patient wrote, labelled as patient-entered.
import { Client, check, done, db, one } from "./lib.mjs";

console.log("Records and self-care");
const sara = await one(`SELECT id FROM users WHERE email = 'sara@example.com'`);
const patient = new Client(); await patient.login("sara@example.com");
const today = new Date().toISOString().slice(0, 10);
const created = { reminders: [], "side-effects": [], medicines: [], "emergency-notes": [], documents: [], appointments: [] };

// ── Reminders and today's doses ──
let r = await patient.post("/api/self/reminders", { medicine: "E2E Vitamin D", dose: "1 tablet", times: ["25:00"] });
check("a reminder time must be HH:MM", r.status === 400, r.json);
r = await patient.post("/api/self/reminders", { medicine: "E2E Vitamin D", dose: "1 tablet", times: ["08:00", "20:00"] });
check("patient adds a medication reminder", r.status === 201, r.json);
const remId = r.json.data.id; created.reminders.push(remId);
r = await patient.get("/api/self/doses");
const mine = (r.json.data || []).filter((d) => d.reminderId === remId);
check("today's doses list both times", mine.length === 2 && mine.every((d) => !d.taken), r.json.data);
r = await patient.post("/api/self/doses", { reminderId: remId, time: "08:00", taken: true });
check("patient marks the morning dose taken", (r.json.data || []).find((d) => d.reminderId === remId && d.time === "08:00")?.taken === true, r.json);
r = await patient.get("/dashboard");
check("home shows today's medicines", r.json.raw?.includes('data-card="today-doses"') && r.json.raw.includes("E2E Vitamin D"));
r = await patient.patch(`/api/self/reminders/${remId}`, { active: false });
r = await patient.get("/api/self/doses");
check("a paused reminder has no doses today", !(r.json.data || []).some((d) => d.reminderId === remId), r.json.data);

// ── Side effects, own medicines ──
r = await patient.post("/api/self/side-effects", { medicine: "E2E Metformin", effect: "Upset stomach", severity: "moderate", started_on: today });
check("patient notes a side effect", r.status === 201, r.json); created["side-effects"].push(r.json.data?.id);
r = await patient.post("/api/self/medicines", { name: "E2E Herbal tea", dosage: "1 cup", frequency: "daily", start_date: today });
check("patient adds a medicine nobody prescribed", r.status === 201, r.json); created.medicines.push(r.json.data?.id);
const med = await one(`SELECT self_reported, status FROM medications WHERE id = $1`, [r.json.data?.id]);
check("it is stored as self-reported", med?.self_reported === true && med.status === "active", med);
const docMed = await one(`SELECT id FROM medications WHERE patient_id = $1 AND self_reported = FALSE LIMIT 1`, [sara.id]);
if (docMed) {
  r = await patient.del(`/api/self/medicines/${docMed.id}`);
  check("patient cannot delete a doctor's prescription", r.status === 404, r.status);
}

// ── Emergency notes and documents ──
r = await patient.post("/api/self/emergency-notes", { subject: "E2E Pacemaker", body: "Has a pacemaker since 2020." });
check("patient writes an emergency note", r.status === 201, r.json); created["emergency-notes"].push(r.json.data?.id);
r = await patient.post("/api/self/documents", { title: "E2E outside lab", kind: "lab", file_url: "https://evil.example/x.pdf", file_type: "application/pdf" });
check("a document must be a file uploaded here", r.status === 400, r.json);
const form = new FormData(); form.append("file", new Blob([Buffer.from("%PDF-1.4\n%%EOF")], { type: "application/pdf" }), "x.pdf");
const up = await fetch(`${process.env.E2E_BASE_URL || "http://localhost:3000"}/api/upload`, { method: "POST", body: form, headers: { Cookie: patient.cookie } }).then((x) => x.json());
r = await patient.post("/api/self/documents", { title: "E2E outside lab", kind: "lab", document_date: today, file_url: up.data?.url, file_type: "application/pdf" });
check("patient uploads a document from outside", r.status === 201, r.json); created.documents.push(r.json.data?.id);

// ── Personal appointments and a note for a visit ──
r = await patient.post("/api/self/appointments", { scheduled_at: new Date(Date.now() + 864e5).toISOString(), place: "E2E private clinic" });
check("patient adds an appointment booked elsewhere", r.status === 201, r.json); created.appointments.push(r.json.data?.id);
const docRow = await one(`SELECT id FROM doctors LIMIT 1`);
const appt = await one(`INSERT INTO appointments (patient_id, doctor_id, type, status, scheduled_at, reason) VALUES ($1, $2, 'in-person', 'confirmed', NOW() + INTERVAL '3 days', 'E2E check-up') RETURNING id`, [sara.id, docRow.id]);
r = await patient.patch(`/api/appointments/${appt.id}/note`, { note: "Ask about my knee" });
check("patient adds a note to an upcoming visit", r.json.success, r.json);

// ── Doctor sees what the patient wrote ──
const doc = new Client(); await doc.login("dr.hassan@example.com");
r = await doc.get(`/api/doctor/patients/${sara.id}`);
const pe = r.json.data?.patientEntered;
check("doctor chart has the patient's emergency note", pe?.emergencyNotes.some((n) => n.subject === "E2E Pacemaker"), pe);
check("and the side-effect diary and documents", pe?.sideEffects.some((x) => x.medicine === "E2E Metformin") && pe.documents.some((d) => d.title === "E2E outside lab"));
check("self-reported medicines are flagged", r.json.data?.medications.some((m) => m.name === "E2E Herbal tea" && m.self_reported === true));
check("the visit note shows on the visit", r.json.data?.visits.some((v) => v.id === appt.id && v.patient_note === "Ask about my knee"));

// ── Favorites ──
r = await patient.req("PUT", "/api/user/favorites", { href: "https://evil.example", favorite: true });
check("only portal pages can be pinned", r.status === 400, r.json);
r = await patient.req("PUT", "/api/user/favorites", { href: "/dashboard/tests", favorite: true });
check("patient pins a page", r.json.data?.includes("/dashboard/tests"), r.json);
r = await patient.req("PUT", "/api/user/favorites", { href: "/dashboard/tests", favorite: true });
check("pinning twice keeps one copy", r.json.data?.filter((x) => x === "/dashboard/tests").length === 1, r.json);
r = await patient.req("PUT", "/api/user/favorites", { href: "/dashboard/tests", favorite: false });
check("patient unpins it", r.json.success && !r.json.data.includes("/dashboard/tests"), r.json);

// ── Pages built from the record ──
r = await patient.get("/dashboard/tests?view=by-test");
check("tests can be viewed by test", r.json.raw?.includes('data-view="by-test"'));
r = await patient.get("/dashboard/calculators");
check("calculators page loads", r.json.raw?.includes('data-calc="bmi"') && r.json.raw.includes('data-calc="risk"'));
const diabetic = await one(`SELECT u.email FROM users u JOIN diagnoses d ON d.patient_id = u.id WHERE d.icd_code LIKE 'E11%' AND d.status IN ('chronic','active') AND u.role = 'patient' AND u.account_status = 'active' LIMIT 1`);
const dm = new Client(); await dm.login(diabetic.email);
r = await dm.get("/dashboard/follow-up");
check("a patient with diabetes gets a diabetes follow-up plan", r.json.raw?.includes('data-condition="diabetes"') && r.json.raw.includes("HbA1c"));

// ── Child growth ──
const link = await one(`SELECT g.guardian_id, c.id AS child_id, gu.email FROM guardian_links g JOIN users c ON c.id = g.child_id JOIN users gu ON gu.id = g.guardian_id
  WHERE g.status = 'active' AND c.date_of_birth > NOW() - INTERVAL '5 years' AND gu.account_status = 'active'
    AND EXISTS (SELECT 1 FROM vital_signs v WHERE v.patient_id = c.id AND v.weight IS NOT NULL) LIMIT 1`);
const parent = new Client(); await parent.login(link.email);
r = await parent.post("/api/family/switch", { childId: link.child_id });
check("parent switches to a child under 5", r.json.success, r.json);
r = await parent.post("/api/self/measurements", { measured_on: today });
check("a measurement needs a weight or a height", r.status === 400, r.json);
r = await parent.post("/api/self/measurements", { measured_on: today, weight_kg: 14.2, height_cm: 95 });
check("parent records a home measurement for the child", r.status === 201, r.json);
const measId = r.json.data?.id;
const stored = await one(`SELECT patient_id FROM growth_measurements WHERE id = $1`, [measId]);
check("it is saved on the child's record", stored?.patient_id === link.child_id, stored);
r = await parent.get("/dashboard/growth");
check("growth page shows percentiles", /data-percentile="\d+"/.test(r.json.raw || "") && r.json.raw.includes("Weight for age"));

// ── Clean up ──
await db.query(`DELETE FROM growth_measurements WHERE id = $1`, [measId]);
await db.query(`DELETE FROM appointments WHERE id = $1`, [appt.id]);
await db.query(`DELETE FROM medication_reminders WHERE id = ANY($1)`, [created.reminders]);
await db.query(`DELETE FROM medication_side_effects WHERE id = ANY($1)`, [created["side-effects"].filter(Boolean)]);
await db.query(`DELETE FROM medications WHERE id = ANY($1)`, [created.medicines.filter(Boolean)]);
await db.query(`DELETE FROM emergency_notes WHERE id = ANY($1)`, [created["emergency-notes"].filter(Boolean)]);
await db.query(`DELETE FROM patient_documents WHERE id = ANY($1)`, [created.documents.filter(Boolean)]);
if (up.data?.url) { const { rm } = await import("fs/promises"); await rm(new URL(`../../public${up.data.url}`, import.meta.url), { force: true }); }
await db.query(`DELETE FROM personal_appointments WHERE id = ANY($1)`, [created.appointments.filter(Boolean)]);
done();
