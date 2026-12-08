// Public health and hospitals (from e-Nabız): donation declarations, side-effect reports to the
// Ministry, condition updates for relatives, visit ratings, feedback, report applications,
// devices and glasses, pharmacies on night duty.
import { Client, check, done, db, one } from "./lib.mjs";

console.log("Public health and hospitals");
const sara = await one(`SELECT id, national_id FROM users WHERE email = 'sara@example.com'`);
const other = await one(`SELECT id, email, national_id FROM users WHERE email = 'mohammed.hilli.89@town.ehealth.iq'`);
const gth = await one(`SELECT id FROM facilities WHERE code = 'RAF-GTH'`);
const patient = new Client(); await patient.login("sara@example.com");
const anon = new Client();
const today = new Date().toISOString().slice(0, 10);

// ── Donation ──
let r = await patient.req("PUT", "/api/donation", { kind: "organ", organs: ["kidneys"] });
check("a declaration must be confirmed", r.status === 400, r.json);
r = await patient.req("PUT", "/api/donation", { kind: "organ", organs: [], confirm: true });
check("organ donation needs at least one organ", r.status === 400, r.json);
r = await patient.req("PUT", "/api/donation", { kind: "organ", organs: ["kidneys", "corneas"], family_informed: true, confirm: true });
check("patient declares organ donation", r.json.data?.some((d) => d.kind === "organ" && !d.withdrawn_at), r.json);
r = await patient.req("PUT", "/api/donation", { kind: "blood", confirm: true });
r = await patient.get("/dashboard/emergency");
check("the emergency card shows the donor status", r.json.raw?.includes("Organ and tissue donor"));
const doc = new Client(); await doc.login("dr.hassan@example.com");
r = await doc.get(`/api/doctor/patients/${sara.id}`);
check("doctors see the declaration", r.json.data?.donations.some((d) => d.kind === "organ"), r.json.data?.donations);
r = await patient.del("/api/donation?kind=organ");
check("patient withdraws it", r.json.data?.find((d) => d.kind === "organ")?.withdrawn_at != null, r.json);
const link = await one(`SELECT gu.email, c.id AS child_id FROM guardian_links g JOIN users c ON c.id = g.child_id JOIN users gu ON gu.id = g.guardian_id
  WHERE g.status = 'active' AND gu.account_status = 'active' LIMIT 1`);
const parent = new Client(); await parent.login(link.email);
await parent.post("/api/family/switch", { childId: link.child_id });
r = await parent.req("PUT", "/api/donation", { kind: "blood", confirm: true });
check("a parent cannot declare donation for a child", r.status === 403, r.json);

// ── Side-effect report to the Ministry ──
r = await patient.post("/api/self/side-effects", { medicine: "E2E Atorvastatin", effect: "Muscle aches", severity: "moderate", started_on: today });
const seId = r.json.data?.id;
r = await patient.post("/api/adr-reports", { sideEffectId: seId, outcome: "recovering" });
check("patient reports a side effect to the Ministry", r.status === 201 && /^ADR-\d{4}-[0-9A-F]{6}$/.test(r.json.data?.reference), r.json);
r = await patient.post("/api/adr-reports", { sideEffectId: seId });
check("the same side effect is reported once", r.status === 409, r.json);
const otherClient = new Client(); await otherClient.login(other.email);
r = await otherClient.post("/api/adr-reports", { sideEffectId: seId });
check("nobody can report someone else's diary entry", r.status === 404, r.status);

// ── Updates for relatives ──
r = await patient.post("/api/relatives", { nationalId: "123", relationship: "Brother" });
check("a relative is chosen by a 12-digit national ID", r.status === 400, r.json);
r = await patient.post("/api/relatives", { nationalId: other.national_id, relationship: "Brother" });
check("patient chooses a relative for hospital updates", r.status === 201 && r.json.data.aboutMe.some((c) => c.relationship === "Brother"), r.json);
const hosp = new Client(); await hosp.login("admin.gth@town.ehealth.iq");
r = await hosp.post(`/api/hospital/patients/${sara.id}/relatives`, { action: "post_update", condition: "stable", unit: "ICU bed 4", message: "E2E: breathing on her own, resting." });
check("the hospital posts a condition update", r.status === 201 && r.json.data.told === 1, r.json);
r = await otherClient.get("/api/relatives");
const rel = r.json.data?.myRelatives.find((x) => x.name.startsWith("Sara"));
check("the relative sees the update", rel?.updates.some((u) => u.message.startsWith("E2E:") && u.condition === "stable"), r.json.data?.myRelatives);
check("and gets a notification", !!(await one(`SELECT 1 FROM notifications WHERE user_id = $1 AND title LIKE 'Update about%' AND created_at > NOW() - INTERVAL '1 minute'`, [other.id])));
const shf = new Client(); await shf.login("admin.mch@town.ehealth.iq");
const mchSeen = await one(`SELECT 1 FROM facilities f WHERE f.code = 'RAF-MCH' AND (
  EXISTS (SELECT 1 FROM appointments a LEFT JOIN doctors d ON d.id = a.doctor_id WHERE a.patient_id = $1 AND COALESCE(a.facility_id, d.facility_id) = f.id)
  OR EXISTS (SELECT 1 FROM users u JOIN doctors fd ON fd.id = u.family_doctor_id WHERE u.id = $1 AND fd.facility_id = f.id))`, [sara.id]);
check("(the test needs a hospital that never saw Sara)", !mchSeen);
if (!mchSeen) {
  r = await shf.post(`/api/hospital/patients/${sara.id}/relatives`, { action: "post_update", condition: "critical", message: "Should not be allowed" });
  check("a hospital that never saw the patient cannot post", r.status === 403, r.status);
}
r = await otherClient.del(`/api/relatives/${rel.id}`);
check("the relative can stop the updates", r.json.success && !r.json.data.myRelatives.some((x) => x.id === rel.id), r.json);

// ── Visit rating ──
const visit = await one(`SELECT a.id FROM appointments a WHERE a.patient_id = $1 AND a.status = 'completed' AND a.facility_id = $2 ORDER BY a.scheduled_at DESC LIMIT 1`, [sara.id, gth.id]);
await db.query(`DELETE FROM visit_ratings WHERE appointment_id = $1`, [visit.id]);
r = await patient.req("PUT", `/api/visits/${visit.id}/rating`, { stars: 6 });
check("stars go from 1 to 5", r.status === 400, r.json);
r = await patient.req("PUT", `/api/visits/${visit.id}/rating`, { stars: 4, comment: "E2E quick and kind" });
check("patient rates a finished visit", r.json.success, r.json);
r = await hosp.get("/api/hospital/overview?days=365");
check("the hospital sees its average rating", r.json.data?.ratings.count > 0 && Number(r.json.data.ratings.average) >= 1, r.json.data?.ratings);

// ── Feedback to the Ministry ──
r = await patient.post("/api/feedback", { kind: "suggestion", subject: "E2E idea", body: "Please add evening clinic hours at the PHC." });
check("patient sends a suggestion and gets a reference", r.status === 201 && /^MOH-/.test(r.json.data?.reference), r.json);
const fbId = r.json.data?.id;

// ── Report applications ──
await db.query(`DELETE FROM report_requests WHERE patient_id = $1 AND report_type = 'hajj'`, [sara.id]);
await db.query(`DELETE FROM medical_reports WHERE patient_id = $1 AND report_type = 'hajj'`, [sara.id]);
r = await patient.post("/api/report-requests", { reportType: "hajj", facilityId: gth.id, reason: "Hajj this year" });
check("patient applies for a Hajj fitness report", r.status === 201, r.json);
const reqId = r.json.data?.[0]?.id;
r = await patient.post("/api/report-requests", { reportType: "hajj", facilityId: gth.id });
check("only one open application per report", r.status === 409, r.json);
r = await hosp.get("/api/hospital/report-requests");
check("the hospital desk sees the application", r.json.data?.some((x) => x.id === reqId), r.json);
r = await hosp.patch(`/api/hospital/report-requests/${reqId}`, { status: "scheduled", scheduledAt: new Date(Date.now() + 2 * 864e5).toISOString() });
check("the desk books the examination", r.json.success, r.json);
r = await hosp.patch(`/api/hospital/report-requests/${reqId}`, { status: "issued" });
check("it can't be marked issued before a doctor writes the report", r.status === 409, r.json);
const rep = await one(`INSERT INTO medical_reports (patient_id, facility_id, report_number, report_type, title, issued_at, details)
  VALUES ($1, $2, 'E2E-HJ-1', 'hajj', 'Hajj and Umrah fitness certificate', NOW(), 'Fit to travel for Hajj.') RETURNING id`, [sara.id, gth.id]);
r = await hosp.patch(`/api/hospital/report-requests/${reqId}`, { status: "issued" });
check("then the desk marks it issued", r.json.success, r.json);
r = await patient.get("/api/report-requests");
check("the patient sees it ready with the report number", r.json.data?.find((x) => x.id === reqId)?.report_number === "E2E-HJ-1", r.json.data?.[0]);

// ── Devices and glasses ──
r = await doc.post(`/api/doctor/patients/${sara.id}/devices`, { deviceType: "E2E Coronary stent", bodySite: "LAD", mriSafety: "conditional" });
check("a doctor records an implant", r.status === 201, r.json);
const devId = r.json.data?.id;
r = await doc.post(`/api/doctor/patients/${sara.id}/optical`, { reSph: -1.3 });
check("lens powers go in steps of 0.25", r.status === 400, r.json);
r = await doc.post(`/api/doctor/patients/${sara.id}/optical`, { reSph: -1.25, reCyl: -0.5 });
check("a cylinder needs an axis", r.status === 400, r.json);
r = await patient.get("/dashboard/devices");
check("the patient sees devices and glasses", r.json.raw?.includes("E2E Coronary stent") && r.json.raw.includes("data-optical"));

// ── Pharmacies on duty ──
r = await anon.get("/api/pharmacies/on-duty");
check("anyone can see the night-duty rota without signing in", r.status === 200 && r.json.data.roster.length > 0, r.json);
r = await anon.get("/pharmacies-on-duty");
check("the public page loads", r.status === 200 && r.json.raw?.includes("Pharmacies on duty"));
const pharm = new Client(); await pharm.login("pharm.jamiaa@town.ehealth.iq");
r = await pharm.post("/api/pharmacy/duty", { dutyDate: "2020-01-01" });
check("a pharmacy can't add duty in the past", r.status === 400, r.json);
const later = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
r = await pharm.post("/api/pharmacy/duty", { dutyDate: later, startsAt: "20:00", endsAt: "08:00" });
const duty = r.json.data?.find((d) => d.duty_date === later);
check("the pharmacist adds a duty night", r.status === 201 && duty?.starts_at === "20:00", r.json);
r = await pharm.del(`/api/pharmacy/duty?id=${duty?.id}`);
check("and removes it", r.json.success && !r.json.data.some((d) => d.duty_date === later));
const onDuty = await one(`SELECT f.name FROM pharmacy_duty d JOIN facilities f ON f.id = d.facility_id
  WHERE (NOW() AT TIME ZONE 'Asia/Baghdad') >= d.duty_date + d.starts_at AND (NOW() AT TIME ZONE 'Asia/Baghdad') < d.duty_date + d.ends_at + CASE WHEN d.ends_at <= d.starts_at THEN INTERVAL '1 day' ELSE INTERVAL '0' END LIMIT 1`);
r = await anon.get("/api/pharmacies/on-duty");
check("'open now' matches the rota for this hour", (r.json.data.now[0]?.name ?? null) === (onDuty?.name ?? null), { api: r.json.data.now.map((x) => x.name), db: onDuty });

// ── Clean up ──
await db.query(`DELETE FROM donation_declarations WHERE patient_id = $1`, [sara.id]);
await db.query(`DELETE FROM adr_reports WHERE side_effect_id = $1`, [seId]);
await db.query(`DELETE FROM medication_side_effects WHERE id = $1`, [seId]);
await db.query(`DELETE FROM relative_contacts WHERE patient_id = $1`, [sara.id]);
await db.query(`DELETE FROM relative_updates WHERE patient_id = $1 AND message LIKE 'E2E:%'`, [sara.id]);
await db.query(`DELETE FROM visit_ratings WHERE appointment_id = $1`, [visit.id]);
await db.query(`DELETE FROM ministry_feedback WHERE id = $1`, [fbId]);
await db.query(`DELETE FROM report_requests WHERE id = $1`, [reqId]);
await db.query(`DELETE FROM medical_reports WHERE id = $1`, [rep.id]);
await db.query(`DELETE FROM medical_devices WHERE id = $1`, [devId]);
done();
