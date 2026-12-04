// Writing clinical documents (discharge summary, medical report, vaccination, pathology) and LOINC / ATC coding.
import { Client, check, done, db, one } from "./lib.mjs";

console.log("Clinical documents and standard codes");
const sara = await one(`SELECT id FROM users WHERE email = 'sara@example.com'`);
const khalil = await one(`SELECT d.facility_id FROM doctors d JOIN users u ON u.id = d.user_id WHERE u.email = 'dr.khalil@example.com'`);
const visit = await one(
  `SELECT a.id FROM appointments a WHERE a.patient_id = $1 AND a.facility_id = $2 AND a.scheduled_at < NOW()
     AND NOT EXISTS (SELECT 1 FROM discharge_summaries ds WHERE ds.appointment_id = a.id) ORDER BY a.scheduled_at DESC LIMIT 1`, [sara.id, khalil.facility_id]);

const originalEncounter = (await one(`SELECT encounter_type FROM appointments WHERE id = $1`, [visit.id])).encounter_type;
const doc = new Client(); await doc.login("dr.khalil@example.com");
const pat = new Client(); await pat.login("sara@example.com");
const now = new Date();
const marker = `e2e-${Date.now()}`;

let r = await doc.post(`/api/doctor/patients/${sara.id}/discharge-summaries`, {
  appointmentId: visit.id, admittedAt: new Date(now - 3 * 864e5).toISOString(), dischargedAt: new Date(now - 864e5).toISOString(),
  admissionReason: "Palpitations", finalDiagnosis: `Paroxysmal SVT (I47.1) ${marker}`, hospitalCourse: "Adenosine, converted.", conditionAtDischarge: "Improved",
});
check("doctor writes a discharge summary", r.status === 201, r.json);
const dsId = r.json.data?.id;
r = await doc.post(`/api/doctor/patients/${sara.id}/discharge-summaries`, {
  appointmentId: visit.id, admittedAt: now.toISOString(), dischargedAt: now.toISOString(), admissionReason: "x", finalDiagnosis: "y", conditionAtDischarge: "Improved" });
check("only one discharge summary per admission", r.status === 409, r.status);
r = await pat.get("/api/health-records/epicrisis");
check("patient sees it under discharge summaries", (r.json.data || []).some((e) => e.final_diagnosis.includes(marker)), r.json);
const enc = await one(`SELECT encounter_type FROM appointments WHERE id = $1`, [visit.id]);
check("the visit becomes an admission", enc.encounter_type === "inpatient", enc);

r = await doc.post(`/api/doctor/patients/${sara.id}/medical-reports`, { reportType: "sick_leave", startDate: "2026-12-01", endDate: "2026-12-03", details: `Viral illness ${marker}` });
check("doctor issues sick leave with a report number", r.status === 201 && /^MR-[A-Z-]+-\d{4}-\d{6}$/.test(r.json.data?.reportNumber || ""), r.json);
r = await pat.get("/api/health-records/reports");
const rep = (r.json.data || []).find((x) => (x.details || "").includes(marker));
check("patient sees the report, 3 days", rep && rep.days === 3, rep);
r = await doc.post(`/api/doctor/patients/${sara.id}/medical-reports`, { reportType: "sick_leave", details: "no dates" });
check("sick leave needs dates", r.status === 400, r.status);

r = await doc.post(`/api/doctor/patients/${sara.id}/vaccinations`, { vaccineName: `Influenza (seasonal) ${marker}`, dose: "Annual", administeredAt: now.toISOString() });
check("doctor records a vaccination", r.status === 201, r.json);
r = await pat.get("/api/health-records/vaccinations");
check("vaccination on the patient's card", (r.json.data || []).some((v) => v.vaccine_name.includes(marker)), r.json.data?.length);

const desk = new Client(); await desk.login("admin.gth@town.ehealth.iq");
r = await desk.post(`/api/hospital/patients/${sara.id}/pathology`, { specimen: `Thyroid FNA ${marker}`, collectedAt: now.toISOString(), diagnosis: "Benign follicular nodule (Bethesda II)", status: "final" });
check("hospital enters a pathology report", r.status === 201 && /^PATH-/.test(r.json.data?.accessionNumber || ""), r.json);
r = await pat.get("/api/health-records/pathology");
check("patient sees the pathology report", (r.json.data || []).some((p) => p.specimen.includes(marker)), r.json.data?.length);

r = await desk.post(`/api/hospital/patients/${sara.id}/labs`, { testedAt: now.toISOString(), results: [
  { testName: "HbA1c", value: "7.1", unit: "%", referenceRange: "4.0–5.6", status: "high" },
  { testName: "Mystery marker", value: "3", status: "normal" } ] });
check("lab results saved", r.json.success, r.json);
const codes = await db.query(`SELECT test_name, loinc_code FROM lab_results WHERE patient_id = $1 AND test_name IN ('HbA1c','Mystery marker') ORDER BY tested_at DESC LIMIT 2`, [sara.id]);
check("known test gets its LOINC code (HbA1c = 4548-4)", codes.rows.some((x) => x.test_name === "HbA1c" && x.loinc_code === "4548-4"), codes.rows);
check("unknown test stays uncoded", codes.rows.some((x) => x.test_name === "Mystery marker" && x.loinc_code === null), codes.rows);

r = await doc.post(`/api/doctor/patients/${sara.id}/prescriptions`, { validDays: 30, medications: [{ name: "Bisoprolol", dosage: "2.5 mg", frequency: "Once daily" }] });
check("prescription issued", r.json.success, r.json);
const atc = await one(`SELECT atc_code FROM prescription_medications WHERE name = 'Bisoprolol' ORDER BY id DESC LIMIT 1`);
check("prescribed medicine gets its ATC code (bisoprolol = C07AB07)", atc?.atc_code === "C07AB07", atc);

r = await doc.get(`/api/doctor/patients/${sara.id}`);
check("doctor chart lists clinical documents", (r.json.data?.documents || []).some((d) => d.kind === "discharge" && d.id === dsId), r.json.data?.documents?.length);

const uncoded = await one(`SELECT COUNT(*)::int AS n FROM lab_results WHERE loinc_code IS NULL AND test_name IN ('HbA1c','Creatinine','Troponin I (0h)','WBC (CBC)')`);
check("seeded labs were backfilled with LOINC codes", uncoded.n === 0, uncoded);

// clean up the e2e records
await db.query(`DELETE FROM discharge_summaries WHERE id = $1`, [dsId]);
await db.query(`UPDATE appointments SET encounter_type = $2 WHERE id = $1`, [visit.id, originalEncounter]);
await db.query(`DELETE FROM medical_reports WHERE details LIKE $1`, [`%${marker}`]);
await db.query(`DELETE FROM vaccinations WHERE vaccine_name LIKE $1`, [`%${marker}`]);
await db.query(`DELETE FROM pathology_reports WHERE specimen LIKE $1`, [`%${marker}`]);
await db.query(`DELETE FROM prescriptions p USING prescription_medications pm WHERE pm.prescription_id = p.id AND pm.name = 'Bisoprolol' AND p.patient_id = $1`, [sara.id]);
await db.end();
done();
