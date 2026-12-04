// Patient privacy: sharing levels, blocking a doctor, emergency access, access log, reporting.
import { Client, check, done, db, one } from "./lib.mjs";

console.log("Privacy and access log");
const sara = await one(`SELECT u.id, u.family_doctor_id FROM users u WHERE email = 'sara@example.com'`);
const fam = await one(`SELECT u.email, d.id FROM doctors d JOIN users u ON u.id = d.user_id WHERE d.id = $1`, [sara.family_doctor_id]);
const other = await one(
  `SELECT u.email, d.id FROM appointments a JOIN doctors d ON d.id = a.doctor_id JOIN users u ON u.id = d.user_id
   WHERE a.patient_id = $1 AND d.id != $2 AND u.email IS NOT NULL ORDER BY a.scheduled_at DESC LIMIT 1`, [sara.id, sara.family_doctor_id]);

const patient = new Client(); await patient.login("sara@example.com");
const famDoc = new Client(); await famDoc.login(fam.email);
const otherDoc = new Client(); await otherDoc.login(other.email);

await patient.patch("/api/privacy/settings", { level: "all_care" });
await patient.del(`/api/privacy/blocks/${other.id}`);

let r = await patient.get("/api/privacy/settings");
check("patient sees sharing level and linked doctors", r.json.success && r.json.data.level === "all_care" && r.json.data.doctors.some((d) => d.is_family), r.json);

r = await otherDoc.get(`/api/doctor/patients/${sara.id}`);
check("treating doctor opens chart at default level", r.status === 200, r.status);

await patient.patch("/api/privacy/settings", { level: "family" });
r = await otherDoc.get(`/api/doctor/patients/${sara.id}`);
check("level 'family' shuts out a non-family doctor", r.status === 403 && r.json.reason === "patient_choice", r.json);
r = await famDoc.get(`/api/doctor/patients/${sara.id}`);
check("family doctor still opens chart", r.status === 200, r.status);

await patient.patch("/api/privacy/settings", { level: "all_care" });
r = await patient.post("/api/privacy/blocks", { doctorId: other.id });
check("patient blocks a doctor", r.json.success, r.json);
r = await otherDoc.get(`/api/doctor/patients/${sara.id}`);
check("blocked doctor is refused", r.status === 403 && r.json.reason === "blocked", r.json);
r = await patient.post("/api/privacy/blocks", { doctorId: fam.id });
check("family doctor cannot be blocked", r.status === 400, r.json);

r = await otherDoc.post(`/api/doctor/patients/${sara.id}/emergency-access`, { reason: "short" });
check("emergency access needs a real reason", r.status === 400, r.json);
r = await otherDoc.post(`/api/doctor/patients/${sara.id}/emergency-access`, { reason: "Collapsed in clinic, need allergy list" });
check("emergency access granted", r.json.success, r.json);
r = await otherDoc.get(`/api/doctor/patients/${sara.id}`);
check("chart opens under emergency access", r.status === 200 && r.json.data.emergencyAccess === true, r.json);

r = await patient.get("/api/privacy/access-log");
const log = r.json.data || [];
check("access log lists the emergency access with its reason", log.some((x) => x.action === "EMERGENCY_ACCESS" && x.reason?.includes("Collapsed")), log.slice(0, 3));
check("access log never lists the patient's own actions", log.every((x) => x.actor_name !== "Sara Ahmed"));
const n = await one(`SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'record_access' AND created_at > NOW() - INTERVAL '1 minute'`, [sara.id]);
check("patient notified of emergency access", n.n >= 1, n);

const entry = log.find((x) => !x.report_status);
r = await patient.post(`/api/privacy/access-log/${entry.id}/report`, { reason: "I don't know this person" });
check("patient reports an access", r.json.success, r.json);
r = await patient.post(`/api/privacy/access-log/${entry.id}/report`, { reason: "again please" });
check("same entry cannot be reported twice", r.status === 409, r.status);

r = await famDoc.get("/api/privacy/access-log");
check("doctors cannot call patient privacy APIs", r.status === 403, r.status);

// clean up so the demo stays at the default
await patient.del(`/api/privacy/blocks/${other.id}`);
await db.query(`DELETE FROM emergency_access WHERE patient_id = $1 AND reason = 'Collapsed in clinic, need allergy list'`, [sara.id]);
await db.query(`DELETE FROM access_reports WHERE patient_id = $1`, [sara.id]);
await db.end();
done();
