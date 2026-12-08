// scripts/seed-town.js — simulated Iraqi town for the shared-national-record demo
//
// Builds a fictional town ("Al-Rafidain", Babil governorate) with public and
// private clinics and hospitals, ~100 residents in households, and three years
// of realistic visit history. Every visit, diagnosis, medication, lab and vital
// is stamped with the facility it happened at, so the same patient's history
// follows them from a primary-care clinic to a hospital and back.
//
// Run:  node scripts/seed-town.js        (after migrate + seed.js)
// Idempotent: removes only what a previous run created (users @town.ehealth.iq
// and their records), then rebuilds. Existing demo accounts are kept; the three
// demo doctors are placed at town facilities and Sara becomes a town resident.
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const DOMAIN = "town.ehealth.iq";
const RESIDENTS = 100;

// ─── Deterministic randomness (same town every run) ──────────────────────────
let seedState = 20261129;
function rand() {
  seedState |= 0; seedState = (seedState + 0x6d2b79f5) | 0;
  let t = Math.imul(seedState ^ (seedState >>> 15), 1 | seedState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const chance = (p) => rand() < p;
const between = (a, b) => a + Math.floor(rand() * (b - a + 1));

// A second, independent stream for the patient-portal sections (radiology,
// pathology, epicrisis, reports, screening, family physician). Keeping it
// separate means adding these never changes the town the first stream builds.
let seed2 = 9071;
function rand2() {
  seed2 |= 0; seed2 = (seed2 + 0x6d2b79f5) | 0;
  let t = Math.imul(seed2 ^ (seed2 >>> 15), 1 | seed2);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick2 = (arr) => arr[Math.floor(rand2() * arr.length)];
const chance2 = (p) => rand2() < p;
const between2 = (a, b) => a + Math.floor(rand2() * (b - a + 1));
const RADIOLOGISTS = ["Dr. Firas Al-Hilli", "Dr. Sundus Al-Kaabi", "Dr. Omar Al-Azzawi"];
const PATHOLOGISTS = ["Dr. Raghad Al-Lami", "Dr. Kamil Al-Fatlawi"];
let accession = 0;
const acc = (prefix, d) => `${prefix}-${d.getFullYear()}-${String(++accession).padStart(5, "0")}`;
const DAY = 24 * 3600 * 1000;

// Working hours on Iraqi working days (Sun–Thu); ER/admissions any time.
function visitTime(daysAgo, { anyDay = false, anyHour = false } = {}) {
  const d = new Date(Date.now() - daysAgo * DAY);
  if (!anyDay) while (d.getDay() === 5 || d.getDay() === 6) d.setDate(d.getDate() - 1); // skip Fri/Sat
  const hour = anyHour ? between(0, 23) : between(8, 13);
  d.setHours(hour, pick([0, 30]), 0, 0);
  return d;
}
const isoDate = (d) => d.toISOString().slice(0, 10);
// Iraqi-style 12-digit national ID (Unified National Card length). Layout used
// here — illustrative, not the official algorithm:
//   [1 male / 2 female][birth year YYYY][governorate code, 07 = Babil][5-digit serial]
const GOV_CODE = "07";
const nationalId = (gender, birthYear, serial) =>
  `${gender === "male" ? 1 : 2}${birthYear}${GOV_CODE}${String(serial).padStart(5, "0")}`;
const SARA_NATIONAL_ID = nationalId("female", 1985, 90001); // 219850790001

// ─── Facilities ──────────────────────────────────────────────────────────────
const CITY = "Al-Rafidain", GOV = "Babil";
const FACILITIES = [
  { code: "RAF-GTH", name: "Al-Rafidain General Teaching Hospital", ar: "مستشفى الرافدين التعليمي العام", type: "hospital", own: "public", district: "Hay Al-Askari", lat: 32.4842, lng: 44.4291, beds: 320, er: true, phone: "+964 30 222 1100" },
  { code: "RAF-MCH", name: "Ibn Sina Maternity & Children Hospital", ar: "مستشفى ابن سينا للنسائية والأطفال", type: "hospital", own: "public", district: "Hay Al-Muallimeen", lat: 32.4768, lng: 44.4402, beds: 180, er: true, phone: "+964 30 222 1200" },
  { code: "RAF-SHF", name: "Al-Shifa Private Hospital", ar: "مستشفى الشفاء الأهلي", type: "hospital", own: "private", district: "Al-Souq Al-Kabir", lat: 32.4795, lng: 44.4218, beds: 60, er: true, phone: "+964 780 300 4400" },
  { code: "RAF-PHC-JAM", name: "Hay Al-Jamiaa Primary Health Care Center", ar: "مركز الرعاية الصحية الأولية في حي الجامعة", type: "primary_care", own: "public", district: "Hay Al-Jamiaa", lat: 32.4911, lng: 44.4352, beds: null, er: false, phone: "+964 30 222 3100" },
  { code: "RAF-PHC-SHU", name: "Hay Al-Shuhada Primary Health Care Center", ar: "مركز الرعاية الصحية الأولية في حي الشهداء", type: "primary_care", own: "public", district: "Hay Al-Shuhada", lat: 32.4705, lng: 44.4264, beds: null, er: false, phone: "+964 30 222 3200" },
  { code: "RAF-CLN-ZAH", name: "Al-Zahraa Family Medicine Clinic", ar: "عيادة الزهراء لطب الأسرة", type: "clinic", own: "private", district: "Hay Al-Zahraa", lat: 32.4869, lng: 44.4471, beds: null, er: false, phone: "+964 770 512 3300" },
  { code: "RAF-CLN-NOR", name: "Al-Nour Specialist Polyclinic", ar: "مجمع النور التخصصي", type: "clinic", own: "private", district: "Al-Souq Al-Kabir", lat: 32.4818, lng: 44.4245, beds: null, er: false, phone: "+964 781 455 9900" },
  { code: "RAF-PHR-JAM", name: "Al-Jamiaa Pharmacy", ar: "صيدلية الجامعة", type: "pharmacy", own: "private", district: "Hay Al-Jamiaa", lat: 32.4902, lng: 44.4339, beds: null, er: false, phone: "+964 780 222 6100" },
  { code: "RAF-PHR-SHF", name: "Al-Shifa Pharmacy", ar: "صيدلية الشفاء", type: "pharmacy", own: "private", district: "Al-Souq Al-Kabir", lat: 32.4801, lng: 44.4226, beds: null, er: false, phone: "+964 770 455 6200" },
  { code: "RAF-PHR-ASK", name: "Al-Askari Pharmacy", ar: "صيدلية العسكري", type: "pharmacy", own: "private", district: "Hay Al-Askari", lat: 32.4858, lng: 44.4402, beds: null, er: false, phone: "+964 781 330 6300" },
  { code: "RAF-PHR-SHU", name: "Al-Shuhada Pharmacy", ar: "صيدلية الشهداء", type: "pharmacy", own: "private", district: "Hay Al-Shuhada", lat: 32.4757, lng: 44.4291, beds: null, er: false, phone: "+964 771 208 6400" },
  { code: "RAF-LAB", name: "Al-Rafidain Central Public Health Laboratory", ar: "مختبر الصحة العامة المركزي", type: "lab", own: "public", district: "Hay Al-Askari", lat: 32.4851, lng: 44.4316, beds: null, er: false, phone: "+964 30 222 5000" },
];
const DISTRICTS = [
  { name: "Hay Al-Jamiaa", phc: "RAF-PHC-JAM" },
  { name: "Hay Al-Muallimeen", phc: "RAF-PHC-JAM" },
  { name: "Hay Al-Zahraa", phc: "RAF-PHC-JAM" },
  { name: "Hay Al-Shuhada", phc: "RAF-PHC-SHU" },
  { name: "Hay Al-Askari", phc: "RAF-PHC-SHU" },
  { name: "Al-Souq Al-Kabir", phc: "RAF-PHC-SHU" },
];

// ─── Doctors (town staff) ────────────────────────────────────────────────────
// Demo doctors from seed.js are placed too: Mansour → PHC, Hassan → polyclinic, Khalil → hospital.
const DEMO_PLACEMENT = {
  "dr.mansour@example.com": "RAF-PHC-JAM",
  "dr.hassan@example.com": "RAF-CLN-NOR",
  "dr.khalil@example.com": "RAF-GTH",
};
const TOWN_DOCTORS = [
  ["Ali", "Al-Jubouri", "male", "Emergency Medicine", "RAF-GTH"],
  ["Zainab", "Al-Obaidi", "female", "Emergency Medicine", "RAF-GTH"],
  ["Haider", "Al-Tamimi", "male", "Internal Medicine", "RAF-GTH"],
  ["Mustafa", "Al-Khafaji", "male", "General Surgery", "RAF-GTH"],
  ["Ahmed", "Al-Dulaimi", "male", "Orthopedics", "RAF-GTH"],
  ["Shaimaa", "Al-Saadi", "female", "Obstetrics & Gynecology", "RAF-MCH"],
  ["Rusul", "Al-Musawi", "female", "Pediatrics", "RAF-MCH"],
  ["Karrar", "Al-Hashimi", "male", "Pediatrics", "RAF-MCH"],
  ["Hussein", "Al-Zubaidi", "male", "Orthopedics", "RAF-SHF"],
  ["Noor", "Al-Shammari", "female", "Internal Medicine", "RAF-SHF"],
  ["Sajjad", "Al-Rubaie", "male", "Family Medicine", "RAF-PHC-JAM"],
  ["Huda", "Al-Ameri", "female", "Family Medicine", "RAF-PHC-SHU"],
  ["Abbas", "Al-Bayati", "male", "Family Medicine", "RAF-PHC-SHU"],
  ["Maryam", "Al-Janabi", "female", "Family Medicine", "RAF-CLN-ZAH"],
  ["Yasir", "Al-Khazali", "male", "Pulmonology", "RAF-CLN-NOR"],
  ["Dalia", "Al-Hakim", "female", "Dermatology", "RAF-CLN-NOR"],
];

// ─── Hospital (facility) system accounts ─────────────────────────────────────
// One facility_admin login per hospital. They open the hospital view at /hospital.
const FACILITY_ADMINS = [
  ["RAF-GTH", "admin.gth", "Wissam", "Al-Karbalai", "male", "Hospital administrator"],
  ["RAF-MCH", "admin.mch", "Sundus", "Al-Hilli", "female", "Hospital administrator"],
  ["RAF-SHF", "admin.shf", "Laith", "Al-Asadi", "male", "Hospital manager"],
];

// Pharmacist logins. They open the pharmacy view at /pharmacy.
const PHARMACISTS = [
  ["RAF-PHR-JAM", "pharm.jamiaa", "Rana", "Al-Khafaji", "female"],
  ["RAF-PHR-SHF", "pharm.shifa", "Omar", "Al-Ani", "male"],
];

// Specialty outpatient clinics at the hospitals, so the registration desk can
// send a patient to the clinic they ask for ("I want the eye doctor").
// Fixed values, no randomness: adding them doesn't change the town's history.
const CLINIC_DOCTORS = [
  ["Saif", "Al-Mamouri", "male", "Ophthalmology", "RAF-GTH"],
  ["Asmaa", "Al-Jumaili", "female", "Ophthalmology", "RAF-GTH"],
  ["Hayder", "Al-Shimmari", "male", "ENT (Otolaryngology)", "RAF-GTH"],
  ["Nawal", "Al-Daraji", "female", "Dermatology", "RAF-GTH"],
  ["Firas", "Al-Rikabi", "male", "Urology", "RAF-GTH"],
  ["Ghufran", "Al-Taie", "female", "Neurology", "RAF-GTH"],
  ["Ayat", "Al-Khalidi", "female", "ENT (Otolaryngology)", "RAF-MCH"],
  ["Muhannad", "Al-Ani", "male", "Ophthalmology", "RAF-SHF"],
  ["Riyam", "Al-Sudani", "female", "ENT (Otolaryngology)", "RAF-SHF"],
  ["Qusay", "Al-Hamdani", "male", "Cardiology", "RAF-SHF"],
];

// ─── Residents ───────────────────────────────────────────────────────────────
const MALE = ["Mohammed", "Ali", "Hussein", "Hassan", "Ahmed", "Omar", "Abbas", "Mustafa", "Haider", "Karrar", "Sajjad", "Murtadha", "Yousif", "Ibrahim", "Kadhim", "Jabbar", "Saad", "Qasim", "Muntadhar", "Ammar", "Zaid", "Bilal", "Hamza", "Taha"];
const FEMALE = ["Fatima", "Zainab", "Maryam", "Noor", "Huda", "Sara", "Aya", "Rusul", "Ruqaya", "Zahraa", "Hawraa", "Shahad", "Duaa", "Ban", "Iman", "Israa", "Amal", "Suha", "Layla", "Hiba", "Tabarak", "Fadak", "Basma", "Wafaa"];
const FAMILY = ["Al-Jubouri", "Al-Obaidi", "Al-Tamimi", "Al-Khafaji", "Al-Saadi", "Al-Musawi", "Al-Hashimi", "Al-Dulaimi", "Al-Zubaidi", "Al-Shammari", "Al-Rubaie", "Al-Ameri", "Al-Bayati", "Al-Janabi", "Al-Khazali", "Al-Hilli", "Al-Maliki", "Al-Kaabi", "Al-Lami", "Al-Fatlawi", "Al-Mousawi", "Al-Azzawi", "Al-Karbalai", "Al-Asadi"];
const BLOOD = ["O+", "O+", "O+", "A+", "A+", "B+", "B+", "AB+", "O-", "A-", "B-"];

// ─── Clinical vocabulary ─────────────────────────────────────────────────────
const VAX_SCHEDULE = [ // simplified Iraqi EPI schedule: [ageMonths, vaccine, dose]
  [0, "BCG", "Birth"], [0, "Hepatitis B", "Birth dose"], [0, "OPV (oral polio)", "Dose 0"],
  [2, "Hexavalent (DTaP-IPV-Hib-HepB)", "Dose 1/3"], [2, "Rotavirus", "Dose 1/2"], [2, "Pneumococcal (PCV)", "Dose 1/3"],
  [4, "Hexavalent (DTaP-IPV-Hib-HepB)", "Dose 2/3"], [4, "Rotavirus", "Dose 2/2"], [4, "Pneumococcal (PCV)", "Dose 2/3"],
  [6, "Hexavalent (DTaP-IPV-Hib-HepB)", "Dose 3/3"], [6, "Pneumococcal (PCV)", "Dose 3/3"],
  [9, "Measles", "Dose 1"], [15, "MMR", "Dose 1/2"], [18, "MMR", "Dose 2/2"], [18, "DTP booster", "Booster 1"],
  [72, "DTP booster", "Booster 2"], [72, "OPV (oral polio)", "Booster"],
];

async function main() {
  const db = await pool.connect();
  const q = (sql, params) => db.query(sql, params);
  const counts = { visits: 0, diagnoses: 0, medications: 0, labs: 0, vitals: 0, vaccinations: 0, upcoming: 0, imaging: 0, pathology: 0, epicrises: 0, reports: 0, screenings: 0 };

  try {
    // Make sure the newer tables exist (schema.sql is idempotent)
    await q(require("fs").readFileSync(require("path").join(__dirname, "..", "src", "lib", "db", "schema.sql"), "utf8"));
    await q("BEGIN");
    console.log("🏙  Building the town of Al-Rafidain…");

    // ── 1. Clean up a previous run (town users + everything they touched) ────
    const townUsers = (await q(`SELECT id FROM users WHERE email LIKE $1`, [`%@${DOMAIN}`])).rows.map((r) => r.id);
    if (townUsers.length) {
      const townDocs = (await q(`SELECT id FROM doctors WHERE user_id = ANY($1)`, [townUsers])).rows.map((r) => r.id);
      const townAppts = (await q(`SELECT id FROM appointments WHERE patient_id = ANY($1) OR doctor_id = ANY($2)`, [townUsers, townDocs])).rows.map((r) => r.id);
      await q(`DELETE FROM audit_logs WHERE user_id = ANY($1)`, [townUsers]);
      for (const t of ["imaging_studies", "pathology_reports", "discharge_summaries", "medical_reports", "screenings"]) {
        await q(`DELETE FROM ${t} WHERE patient_id = ANY($1) OR doctor_id = ANY($1) OR appointment_id = ANY($2)`, [townUsers, townAppts]);
      }
      await q(`DELETE FROM insurance_claims WHERE patient_id = ANY($1) OR appointment_id = ANY($2)`, [townUsers, townAppts]);
      await q(`DELETE FROM prescriptions WHERE patient_id = ANY($1) OR doctor_id = ANY($1) OR appointment_id = ANY($2)`, [townUsers, townAppts]);
      await q(`DELETE FROM refill_requests WHERE patient_id = ANY($1) OR doctor_id = ANY($1)`, [townUsers]);
      await q(`DELETE FROM diagnoses WHERE patient_id = ANY($1) OR doctor_id = ANY($1) OR appointment_id = ANY($2)`, [townUsers, townAppts]);
      await q(`DELETE FROM medications WHERE patient_id = ANY($1) OR prescribed_by = ANY($1) OR appointment_id = ANY($2)`, [townUsers, townAppts]);
      await q(`DELETE FROM lab_results WHERE patient_id = ANY($1) OR appointment_id = ANY($2)`, [townUsers, townAppts]);
      await q(`DELETE FROM vital_signs WHERE patient_id = ANY($1) OR appointment_id = ANY($2)`, [townUsers, townAppts]);
      await q(`DELETE FROM appointments WHERE id = ANY($1)`, [townAppts]);
      await q(`DELETE FROM users WHERE id = ANY($1)`, [townUsers]); // cascades doctors, availability, notifications, messages
      console.log(`   removed previous run (${townUsers.length} users, ${townAppts.length} visits)`);
    }
    // Hospital file numbers restart after the files of removed residents are gone
    await q(`UPDATE facilities f SET mrn_seq = COALESCE((SELECT MAX(substring(fp.mrn from '(\\d+)$')::int) FROM facility_patients fp WHERE fp.facility_id = f.id), 0)`);

    // ── 2. Facilities (upsert by code so ids stay stable across runs) ────────
    const fac = {};
    for (const f of FACILITIES) {
      const r = await q(
        `INSERT INTO facilities (code, name, name_ar, type, ownership, district, city, governorate, address, phone, latitude, longitude, beds, emergency_room)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         ON CONFLICT (code) DO UPDATE SET name=EXCLUDED.name, name_ar=EXCLUDED.name_ar, type=EXCLUDED.type, ownership=EXCLUDED.ownership,
           district=EXCLUDED.district, city=EXCLUDED.city, governorate=EXCLUDED.governorate, address=EXCLUDED.address, phone=EXCLUDED.phone,
           latitude=EXCLUDED.latitude, longitude=EXCLUDED.longitude, beds=EXCLUDED.beds, emergency_room=EXCLUDED.emergency_room
         RETURNING id`,
        [f.code, f.name, f.ar, f.type, f.own, f.district, CITY, GOV, `${f.district}, ${CITY}, ${GOV}`, f.phone, f.lat, f.lng, f.beds, f.er]
      );
      fac[f.code] = { ...f, id: r.rows[0].id };
    }
    console.log(`   ${FACILITIES.length} facilities`);

    // Night-duty rota: one pharmacy each night 18:00 to 08:00, from yesterday for two weeks
    const pharmacies = FACILITIES.filter((f) => f.type === "pharmacy").map((f) => fac[f.code].id);
    await q(`DELETE FROM pharmacy_duty WHERE facility_id = ANY($1)`, [pharmacies]);
    for (let d = -1; d < 14; d++) {
      const day = new Date(Date.now() + 3 * 3600 * 1000 + d * DAY); // Iraq date
      const dayNo = Math.floor(day.getTime() / DAY);
      await q(`INSERT INTO pharmacy_duty (facility_id, duty_date) VALUES ($1, $2)`, [pharmacies[((dayNo % pharmacies.length) + pharmacies.length) % pharmacies.length], isoDate(day)]);
    }

    // ── 3. Doctors ───────────────────────────────────────────────────────────
    const hash = await bcrypt.hash("password123", 12);
    const doctors = []; // { userId, doctorId, spec, facility, name }
    for (const [email, code] of Object.entries(DEMO_PLACEMENT)) {
      const r = await q(
        `UPDATE doctors d SET facility_id = $2, hospital = $3 FROM users u
         WHERE d.user_id = u.id AND u.email = $1
         RETURNING d.id, d.user_id, d.specialization, u.first_name, u.last_name`,
        [email, fac[code].id, fac[code].name]
      );
      if (!r.rows[0]) { console.warn(`   ⚠ demo doctor ${email} not found — run scripts/seed.js first`); continue; }
      const d = r.rows[0];
      doctors.push({ userId: d.user_id, doctorId: d.id, spec: d.specialization, facility: code, name: `${d.first_name} ${d.last_name}`, demo: true });
    }
    let i = 0;
    for (const [first, last, gender, spec, code] of TOWN_DOCTORS) {
      i++;
      const email = `dr.${first}.${last.replace("Al-", "")}@${DOMAIN}`.toLowerCase();
      const u = await q(
        `INSERT INTO users (national_id, email, phone, password_hash, first_name, last_name, date_of_birth, gender, role, is_verified, district)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'doctor',TRUE,$9) RETURNING id`,
        [`19${String(70000000 + i).padStart(10, "0")}`, email, `+964770900${String(i).padStart(4, "0")}`, hash, first, last,
         `${between(1968, 1990)}-${String(between(1, 12)).padStart(2, "0")}-${String(between(1, 28)).padStart(2, "0")}`, gender, fac[code].district]
      );
      const d = await q(
        `INSERT INTO doctors (user_id, specialization, license_number, hospital, facility_id, bio, fee, experience_years, education, telemedicine, in_person, rating, languages)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,TRUE,$11,ARRAY['Arabic','English']) RETURNING id`,
        [u.rows[0].id, spec, `IQ-MOH-${2000 + between(0, 20)}-${String(1000 + i * 37).slice(-4)}${i}`, fac[code].name, fac[code].id,
         `${spec} at ${fac[code].name}.`, fac[code].own === "private" ? between(25, 50) : 10, between(4, 25),
         pick(["MBChB, University of Baghdad", "MBChB, University of Babylon", "MBChB, University of Kufa", "MBChB, Al-Mustansiriya University"]) + (spec.includes("Family") ? " · Arab Board in Family Medicine" : ` · Iraqi Board in ${spec}`),
         fac[code].type !== "hospital", (4.2 + rand() * 0.7).toFixed(1)]
      );
      for (let dow = 0; dow <= 4; dow++) { // Sunday–Thursday
        await q(`INSERT INTO doctor_availability (doctor_id, day_of_week, start_time, end_time, slot_mins) VALUES ($1,$2,'08:00','14:00',30)`, [d.rows[0].id, dow]);
      }
      doctors.push({ userId: u.rows[0].id, doctorId: d.rows[0].id, spec, facility: code, name: `${first} ${last}`, email });
    }
    const doctorAt = (code, specMatch) => {
      const pool = doctors.filter((d) => d.facility === code && (!specMatch || specMatch.test(d.spec)));
      return pool.length ? pick(pool) : pick(doctors.filter((d) => d.facility === code));
    };
    console.log(`   ${doctors.length} doctors`);

    // ── 3b. Hospital system accounts (no randomness: keeps the town identical)
    const facilityAdmins = [];
    for (const [idx, [code, local, first, last, gender, title]] of FACILITY_ADMINS.entries()) {
      const email = `${local}@${DOMAIN}`;
      const u = await q(
        `INSERT INTO users (national_id, email, phone, password_hash, first_name, last_name, date_of_birth, gender, role, is_verified, district)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'facility_admin',TRUE,$9) RETURNING id`,
        [`18${String(80000000 + idx + 1).padStart(10, "0")}`, email, `+964770800${String(idx + 1).padStart(4, "0")}`, hash, first, last,
         `198${idx}-0${idx + 3}-1${idx}`, gender, fac[code].district]
      );
      await q(`INSERT INTO facility_staff (user_id, facility_id, job_title) VALUES ($1,$2,$3)`, [u.rows[0].id, fac[code].id, title]);
      facilityAdmins.push({ email, facility: fac[code].name });
    }
    console.log(`   ${facilityAdmins.length} hospital system accounts`);
    const pharmacists = [];
    for (const [idx, [code, local, first, last, gender]] of PHARMACISTS.entries()) {
      const email = `${local}@${DOMAIN}`;
      const u = await q(
        `INSERT INTO users (national_id, email, phone, password_hash, first_name, last_name, date_of_birth, gender, role, is_verified, district)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pharmacist',TRUE,$9) RETURNING id`,
        [`18${String(80000100 + idx + 1).padStart(10, "0")}`, email, `+964770810${String(idx + 1).padStart(4, "0")}`, hash, first, last,
         `198${idx + 5}-0${idx + 2}-2${idx}`, gender, fac[code].district]
      );
      await q(`INSERT INTO facility_staff (user_id, facility_id, job_title) VALUES ($1,$2,'Pharmacist')`, [u.rows[0].id, fac[code].id]);
      pharmacists.push({ email, facility: fac[code].name });
    }

    // ── 3c. Specialty clinic doctors (kept out of the visit history above)
    const clinicDoctors = [];
    for (const [idx, [first, last, gender, spec, code]] of CLINIC_DOCTORS.entries()) {
      const email = `dr.${first}.${last.replace("Al-", "")}@${DOMAIN}`.toLowerCase();
      const u = await q(
        `INSERT INTO users (national_id, email, phone, password_hash, first_name, last_name, date_of_birth, gender, role, is_verified, district)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'doctor',TRUE,$9) RETURNING id`,
        [`19${String(70000100 + idx).padStart(10, "0")}`, email, `+964770901${String(idx).padStart(4, "0")}`, hash, first, last,
         `${1972 + idx}-0${(idx % 9) + 1}-1${idx % 9}`, gender, fac[code].district]
      );
      const d = await q(
        `INSERT INTO doctors (user_id, specialization, license_number, hospital, facility_id, bio, fee, experience_years, education, telemedicine, in_person, rating, languages)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,FALSE,TRUE,$10,ARRAY['Arabic','English']) RETURNING id`,
        [u.rows[0].id, spec, `IQ-MOH-CLN-${String(100 + idx)}`, fac[code].name, fac[code].id, `${spec} outpatient clinic at ${fac[code].name}.`,
         fac[code].own === "private" ? 35 : 10, 6 + idx, `MBChB, University of Babylon · Iraqi Board in ${spec.replace(/ \(.*\)/, "")}`, (4.3 + (idx % 6) / 10).toFixed(1)]
      );
      await q(`INSERT INTO doctor_availability (doctor_id, day_of_week, start_time, end_time, slot_mins)
               SELECT $1, dow, '08:00', '14:00', 20 FROM generate_series(0, 4) AS dow`, [d.rows[0].id]);
      clinicDoctors.push({ userId: u.rows[0].id, doctorId: d.rows[0].id, spec, facility: code, name: `${first} ${last}`, email });
    }
    console.log(`   ${clinicDoctors.length} specialty clinic doctors`);

    // ── 4. Visit helper: one appointment + its records, all stamped with the facility
    const takenSlots = new Set();
    async function visit(p, { code, spec, daysAgo, type = "outpatient", reason, notes, dx = [], meds = [], labs = [], vitals = true, labAtCentral = false,
                              imaging = [], pathology = [], epicrisis = null, leave = undefined }) {
      const doc = doctorAt(code, spec);
      let when = visitTime(daysAgo, { anyDay: type !== "outpatient", anyHour: type === "emergency" });
      while (takenSlots.has(doc.doctorId + when.getTime())) when = new Date(when.getTime() + 30 * 60 * 1000);
      takenSlots.add(doc.doctorId + when.getTime());
      const facId = fac[code].id;
      const appt = await q(
        `INSERT INTO appointments (patient_id, doctor_id, type, status, scheduled_at, duration_mins, reason, notes, facility_id, encounter_type, created_at)
         VALUES ($1,$2,'in-person','completed',$3,$4,$5,$6,$7,$8,$3) RETURNING id`,
        [p.id, doc.doctorId, when, type === "inpatient" ? 60 : 30, reason, notes || null, facId, type]
      );
      const apptId = appt.rows[0].id;
      counts.visits++;
      for (const d of dx) {
        await q(
          `INSERT INTO diagnoses (patient_id, doctor_id, icd_code, description, severity, status, diagnosed_at, notes, facility_id, appointment_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [p.id, doc.userId, d[0], d[1], d[2] || "mild", d[3] || "active", when, d[4] || null, facId, apptId]
        );
        counts.diagnoses++;
      }
      for (const m of meds) {
        const end = m[4] ? new Date(when.getTime() + m[4] * DAY) : null;
        await q(
          `INSERT INTO medications (patient_id, prescribed_by, name, dosage, frequency, start_date, end_date, status, notes, facility_id, appointment_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [p.id, doc.userId, m[0], m[1], m[2], isoDate(when), end ? isoDate(end) : null,
           end && end < new Date() ? "completed" : "active", m[3] || null, facId, apptId]
        );
        counts.medications++;
      }
      for (const l of labs) {
        const labFac = labAtCentral ? fac["RAF-LAB"] : fac[code];
        await q(
          `INSERT INTO lab_results (patient_id, test_name, value, unit, reference_range, status, tested_at, lab_name, facility_id, appointment_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [p.id, l[0], String(l[1]), l[2], l[3], l[4], new Date(when.getTime() + 2 * 3600 * 1000), labFac.name, labFac.id, apptId]
        );
        counts.labs++;
      }
      if (vitals && p.age >= 3) {
        const v = p.vitalsFor(type, when);
        await q(
          `INSERT INTO vital_signs (patient_id, recorded_at, blood_pressure_systolic, blood_pressure_diastolic, heart_rate, temperature, oxygen_saturation, weight, height, bmi, blood_glucose, facility_id, appointment_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [p.id, when, v.sys, v.dia, v.hr, v.temp, v.spo2, v.weight, v.height, v.bmi, v.glucose, facId, apptId]
        );
        counts.vitals++;
      }
      // Radiology: the scan is read at the same facility (the hospital has the scanners)
      for (const im of imaging) {
        const at = new Date(when.getTime() + 60 * 60 * 1000);
        await q(
          `INSERT INTO imaging_studies (patient_id, doctor_id, appointment_id, facility_id, accession_number, modality, body_part, study_name, performed_at, findings, impression, radiologist)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [p.id, doc.userId, apptId, facId, acc("RAD", at), im[0], im[1], im[2], at, im[3], im[4], pick2(RADIOLOGISTS)]
        );
        counts.imaging++;
      }
      // Pathology: specimens go to the central public health laboratory
      for (const pa of pathology) {
        await q(
          `INSERT INTO pathology_reports (patient_id, doctor_id, appointment_id, facility_id, accession_number, specimen, procedure, collected_at, reported_at, gross, microscopic, diagnosis, pathologist)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [p.id, doc.userId, apptId, fac["RAF-LAB"].id, acc("PATH", when), pa[0], pa[1], when, new Date(when.getTime() + between2(4, 9) * DAY), pa[2], pa[3], pa[4], pick2(PATHOLOGISTS)]
        );
        counts.pathology++;
      }
      // Epicrisis (discharge summary) for every admission
      let stayDays = 0;
      if (type === "inpatient") {
        const e = epicrisis || {};
        stayDays = e.stay ?? between2(1, 4);
        await q(
          `INSERT INTO discharge_summaries (patient_id, doctor_id, appointment_id, facility_id, department, admitted_at, discharged_at, admission_reason, final_diagnosis,
             hospital_course, procedures, discharge_medications, follow_up, condition_at_discharge)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
          [p.id, doc.userId, apptId, facId, doc.spec, when, new Date(Math.min(when.getTime() + stayDays * DAY + between2(2, 6) * 3600 * 1000, Date.now() - 3600 * 1000)), reason,
           dx.map((d) => `${d[1]} (${d[0]})`).join("; ") || reason,
           e.course || (dx[0] && dx[0][4]) || "Uneventful admission.",
           e.procedures || null,
           e.dischargeMeds || (meds.length ? meds.map((m) => `${m[0]} ${m[1]} — ${m[2]}`).join("\n") : "None"),
           e.followUp || `Review at ${fac[p.phc || "RAF-PHC-JAM"].name} within 7 days.`,
           e.condition || "Improved"]
        );
        counts.epicrises++;
      }
      // Sick leave for working-age adults after ER visits and admissions (or when asked for)
      const days = leave !== undefined ? leave
        : p.age >= 18 && p.age < 65 && type === "inpatient" ? stayDays + between2(3, 7)
        : p.age >= 18 && p.age < 65 && type === "emergency" ? between2(1, 3) : 0;
      if (days > 0) {
        const start = new Date(when); const end = new Date(when.getTime() + (days - 1) * DAY);
        await q(
          `INSERT INTO medical_reports (patient_id, doctor_id, appointment_id, facility_id, report_number, report_type, title, issued_at, start_date, end_date, days, details)
           VALUES ($1,$2,$3,$4,$5,'sick_leave',$6,$7,$8,$9,$10,$11)`,
          [p.id, doc.userId, apptId, facId, acc("MR", when), `Sick leave — ${days} day${days > 1 ? "s" : ""}`, when, isoDate(start), isoDate(end), days,
           `${dx[0] ? dx[0][1] : reason}. Unfit for work for the period stated.`]
        );
        counts.reports++;
      }
      return { apptId, doc, when };
    }
    async function upcoming(p, { code, spec, inDays, reason }) {
      const doc = doctorAt(code, spec);
      const when = new Date(Date.now() + inDays * DAY);
      while (when.getDay() === 5 || when.getDay() === 6) when.setDate(when.getDate() + 1);
      when.setHours(between(9, 13), pick([0, 30]), 0, 0);
      while (takenSlots.has(doc.doctorId + when.getTime())) when.setTime(when.getTime() + 30 * 60 * 1000);
      takenSlots.add(doc.doctorId + when.getTime());
      await q(
        `INSERT INTO appointments (patient_id, doctor_id, type, status, scheduled_at, reason, facility_id, encounter_type)
         VALUES ($1,$2,'in-person',$3,$4,$5,$6,'outpatient')`,
        [p.id, doc.doctorId, chance(0.6) ? "confirmed" : "pending", when, reason, fac[code].id]
      );
      counts.upcoming++;
    }

    // ── 5. Residents in households ───────────────────────────────────────────
    const residents = [];
    let n = 0, household = 0;
    while (residents.length < RESIDENTS) {
      household++;
      const family = pick(FAMILY);
      const district = pick(DISTRICTS);
      const members = [];
      const fatherAge = between(28, 62);
      members.push({ gender: "male", age: fatherAge });
      if (chance(0.92)) members.push({ gender: "female", age: Math.max(20, fatherAge - between(2, 8)) });
      const kids = fatherAge < 55 ? between(0, 4) : between(0, 1);
      for (let k = 0; k < kids; k++) members.push({ gender: chance(0.5) ? "male" : "female", age: between(0, Math.min(17, fatherAge - 22)) });
      if (chance(0.25)) members.push({ gender: chance(0.5) ? "male" : "female", age: between(65, 86) }); // grandparent
      for (const m of members) {
        if (residents.length >= RESIDENTS) break;
        n++;
        const first = m.gender === "male" ? pick(MALE) : pick(FEMALE);
        const dob = new Date(Date.now() - (m.age * 365.25 + between(0, 360)) * DAY);
        const email = `${first}.${family.replace("Al-", "")}.${n}@${DOMAIN}`.toLowerCase();
        const r = await q(
          `INSERT INTO users (national_id, email, phone, password_hash, first_name, last_name, date_of_birth, gender, blood_type, role, is_verified, district, emergency_contact_name, emergency_contact_phone)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'patient',TRUE,$10,$11,$12) RETURNING id`,
          [nationalId(m.gender, dob.getFullYear(), n), email, `+96478${String(10000000 + n * 104729).slice(-8)}`, hash,
           first, family, isoDate(dob), m.gender, pick(BLOOD), district.name,
           `${pick(MALE)} ${family}`, `+96477${String(20000000 + household * 3571).slice(-8)}`]
        );
        const heightCm = m.age < 18 ? 50 + m.age * 6.5 : m.gender === "male" ? between(165, 185) : between(152, 170);
        const baseWeight = m.age < 18 ? 3.5 + m.age * 3.2 : Math.round((heightCm / 100) ** 2 * between(22, 33));
        const p = {
          id: r.rows[0].id, first, last: family, gender: m.gender, age: m.age, dob, district: district.name, phc: district.phc, household,
          conditions: new Set(),
        };
        // Children grow over the 3 years of history: size follows the age on the visit date, near the
        // WHO median with a fixed per-child offset (no extra random draws, so the rest of the town stays the same).
        const childZ = (((n * 37) % 25) - 12) / 10;
        const childSize = (at) => {
          const a = Math.max(0, (at.getTime() - dob.getTime()) / (365.25 * DAY));
          const h = a < 1 ? 50 + 25 * a : a < 2 ? 75 + 12 * (a - 1) : a < 12 ? 87 + 6.4 * (a - 2) : Math.min(151 + 5.5 * (a - 12), m.gender === "male" ? 176 : 162);
          const w = a < 1 ? 3.3 + 6.3 * a : a < 2 ? 9.6 + 2.5 * (a - 1) : a < 5 ? 12.1 + 2 * (a - 2) : a < 12 ? 18 + 3 * (a - 5) : Math.min(39 + 4.5 * (a - 12), m.gender === "male" ? 68 : 56);
          return { h: h * (1 + 0.035 * childZ), w: w * (1 + 0.09 * childZ) };
        };
        p.vitalsFor = (type, at = new Date()) => {
          const htn = p.conditions.has("htn"), dm = p.conditions.has("dm");
          const kid = m.age < 18 ? childSize(at) : null;
          const sys = p.age < 12 ? between(90, 110) : between(110, 128) + (htn ? between(10, 30) : 0) + (type === "emergency" && htn ? 20 : 0);
          const noise = rand() * 2 - 1;
          const weight = kid ? Math.round((kid.w + noise * 0.3) * 10) / 10 : Math.round((baseWeight + noise) * 10) / 10;
          const hCm = kid ? kid.h : heightCm;
          return {
            sys, dia: Math.round(sys * 0.63 + between(-4, 4)), hr: p.age < 5 ? between(95, 130) : between(64, 92) + (type === "emergency" ? 15 : 0),
            temp: type === "emergency" || chance(0.15) ? (37 + rand() * 1.8).toFixed(1) : (36.4 + rand() * 0.6).toFixed(1),
            spo2: p.conditions.has("asthma") && type === "emergency" ? between(89, 94) : between(96, 99),
            weight, height: Math.round(hCm), bmi: (weight / (hCm / 100) ** 2).toFixed(1),
            glucose: dm ? between(140, 260) : p.age >= 18 ? between(80, 110) : null,
          };
        };
        residents.push(p);
      }
    }
    console.log(`   ${residents.length} residents in ${household} households`);

    // ── 5b. Family physician: every resident is registered with a family /
    //        general practice doctor at their home primary health care center
    const familyDocsAt = (code) => doctors.filter((d) => d.facility === code && /Family|General Practice/.test(d.spec));
    for (const p of residents) {
      p.familyDoc = pick2(familyDocsAt(p.phc));
      await q(`UPDATE users SET family_doctor_id = $2 WHERE id = $1`, [p.id, p.familyDoc.doctorId]);
    }
    console.log("   family physicians assigned");

    // ── 5c. Family accounts: parents see their children's records (under 18).
    //        Most links were confirmed at the home PHC; one mother's request is
    //        still waiting so the hospital "Family links" desk has something to do.
    let famLinks = 0, pendingLeft = 1;
    const byHousehold = new Map();
    for (const p of residents) { if (!byHousehold.has(p.household)) byHousehold.set(p.household, []); byHousehold.get(p.household).push(p); }
    for (const members of byHousehold.values()) {
      const [father, second] = members;
      const mother = second && second.gender === "female" && second.age >= 18 ? second : null;
      const kids = members.filter((m) => m.age < 18);
      for (const kid of kids) {
        for (const [parent, rel] of [[father, "father"], [mother, "mother"]]) {
          if (!parent || parent.age < 18) continue;
          const pending = rel === "mother" && pendingLeft > 0;
          if (pending) pendingLeft--;
          await q(
            `INSERT INTO guardian_links (guardian_id, child_id, relationship, status, requested_at, verified_at, verified_facility_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
            [parent.id, kid.id, rel, pending ? "pending" : "active",
             // fixed dates (no random draws, so the rest of the town stays the same as before)
             new Date(Date.now() - (pending ? 2 : 120) * DAY), pending ? null : new Date(Date.now() - 110 * DAY), pending ? null : fac[parent.phc].id]
          );
          famLinks++;
        }
      }
    }
    console.log(`   ${famLinks} parent-child links (family accounts)`);

    // ── 6. Allergies (from the national record, shown everywhere) ────────────
    for (const p of residents) {
      if (chance(0.08)) await q(`INSERT INTO allergies (patient_id, allergen, reaction, severity, recorded_at) VALUES ($1,'Penicillin','Urticarial rash','moderate',$2)`, [p.id, visitTime(between(200, 1000))]);
      if (chance(0.04)) await q(`INSERT INTO allergies (patient_id, allergen, reaction, severity, recorded_at) VALUES ($1,'NSAIDs (Ibuprofen)','Bronchospasm','severe',$2)`, [p.id, visitTime(between(200, 1000))]);
      if (chance(0.03)) await q(`INSERT INTO allergies (patient_id, allergen, reaction, severity, recorded_at) VALUES ($1,'Sulfonamides','Anaphylaxis','life-threatening',$2)`, [p.id, visitTime(between(200, 1000))]);
    }

    // ── 7. Care pathways — each crosses facilities on purpose ───────────────
    for (const p of residents) {
      const adult = p.age >= 18, child = p.age < 18;

      // Childhood vaccinations at the home PHC (Iraqi EPI schedule)
      if (child || p.age < 20) {
        for (const [months, vaccine, dose] of VAX_SCHEDULE) {
          const at = new Date(p.dob.getTime() + months * 30.4 * DAY + between(0, 10) * DAY);
          if (at > new Date() || Date.now() - at.getTime() > 6 * 365 * DAY) continue; // keep the last ~6 years on file
          await q(
            `INSERT INTO vaccinations (patient_id, vaccine_name, dose, administered_at, batch_number, administered_by, location, facility_id)
             VALUES ($1,$2,$3,$4,$5,$6,$6,$7)`,
            [p.id, vaccine, dose, at, `IQ-${String(between(10000, 99999))}`, fac[p.phc].name, fac[p.phc].id]
          );
          counts.vaccinations++;
        }
      }
      // Adult COVID-19 vaccination campaign (2021–22) at the home PHC
      if (adult && chance(0.65)) {
        const brand = pick(["Pfizer-BioNTech", "Sinopharm", "AstraZeneca"]);
        for (const [dose, daysBack] of [["Dose 1/2", between(1500, 1700)], ["Dose 2/2", between(1420, 1490)]]) {
          await q(
            `INSERT INTO vaccinations (patient_id, vaccine_name, dose, administered_at, batch_number, administered_by, location, facility_id)
             VALUES ($1,$2,$3,$4,$5,$6,$6,$7)`,
            [p.id, `COVID-19 (${brand})`, dose, visitTime(daysBack), `CV-${between(1000, 9999)}`, fac[p.phc].name, fac[p.phc].id]
          );
          counts.vaccinations++;
        }
      }

      // Type 2 diabetes: found at PHC → endocrinology at Al-Nour → hypo/hyperglycaemia admission at the hospital
      if (adult && p.age >= 35 && chance(p.age >= 50 ? 0.3 : 0.15)) {
        p.conditions.add("dm");
        const start = between(500, 1000);
        const hb = (6.8 + rand() * 3).toFixed(1);
        await visit(p, { code: p.phc, spec: /Family|General/, daysAgo: start, reason: "Fatigue, thirst and frequent urination",
          dx: [["E11.9", "Type 2 Diabetes Mellitus", "moderate", "chronic", "Found on routine screening at PHC. Referred to endocrinology."]],
          meds: [["Metformin", "500mg", "Twice daily with meals"]],
          labs: [["Fasting blood glucose", between(150, 240), "mg/dL", "70–100", "high"], ["HbA1c", hb, "%", "4.0–5.6", "high"]], labAtCentral: true });
        await visit(p, { code: "RAF-CLN-NOR", spec: /Endocrin/, daysAgo: start - between(20, 40), reason: "Referral from PHC — newly diagnosed diabetes",
          notes: "Reviewed PHC diagnosis and labs from the national record.",
          meds: [["Gliclazide MR", "30mg", "Once daily with breakfast"]],
          labs: [["Lipid panel — LDL", between(95, 170), "mg/dL", "<100", "high"], ["Creatinine", (0.7 + rand() * 0.6).toFixed(2), "mg/dL", "0.6–1.2", "normal"]] });
        for (let k = 1; k <= between(1, 3); k++) {
          const hb2 = Math.max(6.2, hb - k * 0.4).toFixed(1);
          await visit(p, { code: "RAF-CLN-NOR", spec: /Endocrin/, daysAgo: Math.max(10, start - 40 - k * between(90, 150)), reason: "Diabetes follow-up",
            labs: [["HbA1c", hb2, "%", "4.0–5.6", hb2 > 5.6 ? "high" : "normal"]] });
        }
        if (chance(0.35)) {
          await visit(p, { code: "RAF-GTH", spec: /Emergency/, daysAgo: between(30, 300), type: "emergency", reason: "Brought in confused and sweating",
            notes: "Shared record shows Gliclazide from Al-Nour Polyclinic — likely sulfonylurea hypoglycaemia.",
            dx: [["E16.0", "Drug-induced hypoglycaemia", "severe", "resolved", "Gliclazide held; IV dextrose. Endocrinology informed via shared record."]],
            labs: [["Random blood glucose", between(38, 55), "mg/dL", "70–140", "critical"]] });
        }
      }

      // Hypertension: PHC → hospital ER with hypertensive urgency → cardiology at the general hospital
      if (adult && p.age >= 30 && chance(p.age >= 55 ? 0.38 : 0.14)) {
        p.conditions.add("htn");
        const start = between(400, 1050);
        await visit(p, { code: chance(0.7) ? p.phc : "RAF-CLN-ZAH", spec: /Family|General/, daysAgo: start, reason: "Headaches, raised BP on pharmacy check",
          dx: [["I10", "Essential (primary) hypertension", "mild", "chronic", "Lifestyle advice; home BP diary."]],
          meds: [["Amlodipine", "5mg", "Once daily in the morning"]] });
        if (chance(0.3)) {
          await visit(p, { code: "RAF-GTH", spec: /Emergency/, daysAgo: between(20, Math.max(25, start - 30)), type: "emergency", reason: "Severe headache, BP 190/110",
            notes: "On amlodipine per PHC record. No end-organ damage.",
            dx: [["I16.0", "Hypertensive urgency", "severe", "resolved", "BP controlled in ER. Losartan added; cardiology follow-up booked."]],
            imaging: [["X-ray", "Chest", "Chest X-ray (PA)", "Cardiothoracic ratio upper normal. Lungs clear. No pulmonary oedema.", "No acute cardiopulmonary abnormality."]],
            meds: [["Losartan", "50mg", "Once daily"]],
            labs: [["Troponin I", "<0.01", "ng/mL", "<0.04", "normal"], ["Potassium", (3.6 + rand()).toFixed(1), "mmol/L", "3.5–5.1", "normal"]] });
          await visit(p, { code: "RAF-GTH", spec: /Cardio/, daysAgo: between(5, 18), reason: "Post-ER hypertension review",
            labs: [["Echocardiogram — EF", between(52, 65), "%", "55–70", "normal"]],
            imaging: [["Echo", "Heart", "Transthoracic echocardiogram", "Mild concentric left ventricular hypertrophy. Normal wall motion. No significant valvular disease.", "Changes consistent with hypertensive heart disease; preserved systolic function."]] });
        }
      }

      // Asthma: diagnosed at the polyclinic (pulmonology), exacerbation treated at a hospital ER
      if (chance(0.07) && p.age >= 4) {
        p.conditions.add("asthma");
        const start = between(300, 900);
        await visit(p, { code: "RAF-CLN-NOR", spec: /Pulmon/, daysAgo: start, reason: "Recurrent wheeze and night cough",
          dx: [["J45.909", "Asthma, unspecified", "moderate", "chronic"]],
          imaging: [["X-ray", "Chest", "Chest X-ray (PA)", "Lungs clear. No focal consolidation. Normal heart size.", "Normal chest radiograph."]],
          meds: [["Salbutamol inhaler", "100mcg", "2 puffs as needed"], ["Budesonide/Formoterol", "160/4.5mcg", "1 puff twice daily"]] });
        await visit(p, { code: p.age < 14 ? "RAF-MCH" : "RAF-GTH", spec: p.age < 14 ? /Pediatric/ : /Emergency/, daysAgo: between(15, start - 20), type: "emergency",
          reason: "Acute shortness of breath — dust storm",
          notes: "Asthma diagnosis and inhalers visible from Al-Nour Polyclinic record.",
          dx: [["J45.901", "Asthma with acute exacerbation", "severe", "resolved", "Nebulised salbutamol + oral prednisolone."]],
          imaging: [["X-ray", "Chest", "Chest X-ray (AP, portable)", "Hyperinflated lungs with flattened diaphragms. No pneumothorax. No consolidation.", "Hyperinflation in keeping with acute asthma; no pneumothorax."]],
          meds: [["Prednisolone", "40mg", "Once daily", "5-day course", 5]] });
      }

      // Pregnancy: antenatal care at PHC → delivery at Ibn Sina → postnatal at PHC; the baby's record starts at Ibn Sina
      if (p.gender === "female" && p.age >= 20 && p.age <= 40 && chance(0.3)) {
        const delivery = between(30, 600);
        for (const wk of [12, 24, 34]) {
          await visit(p, { code: p.phc, spec: /Family|General/, daysAgo: delivery + (40 - wk) * 7, reason: `Antenatal visit — ${wk} weeks`,
            dx: wk === 12 ? [["Z34.90", "Supervision of normal pregnancy", "mild", "resolved"]] : [],
            meds: wk === 12 ? [["Folic acid", "5mg", "Once daily", "Until delivery", 200], ["Ferrous sulfate", "200mg", "Once daily", null, 180]] : [],
            labs: wk === 24 ? [["Haemoglobin", (9.8 + rand() * 2.5).toFixed(1), "g/dL", "11.0–14.0", "low"], ["OGTT 2h glucose", between(100, 170), "mg/dL", "<153", "normal"]] : [],
            imaging: wk === 24 ? [["Ultrasound", "Obstetric", "Obstetric anomaly scan (20–24 weeks)", "Single live intrauterine fetus. Biometry consistent with dates. Placenta posterior, not low-lying. Normal amniotic fluid.", "Normal anomaly scan."]]
              : wk === 34 ? [["Ultrasound", "Obstetric", "Obstetric growth scan", "Cephalic presentation. Estimated fetal weight on the 40th centile. Normal liquor.", "Appropriate fetal growth."]] : [],
            labAtCentral: true });
        }
        const cs = chance(0.35);
        await visit(p, { code: "RAF-MCH", spec: /Obstet/, daysAgo: delivery, type: "inpatient", reason: "Labour — admitted for delivery",
          notes: "Antenatal record from PHC reviewed on admission (Hb, OGTT, blood group).",
          dx: [[cs ? "O82" : "O80", cs ? "Delivery by caesarean section" : "Normal spontaneous vaginal delivery", "moderate", "resolved"]],
          meds: cs ? [["Cefazolin", "1g", "IV peri-operative", "Single dose", 1], ["Paracetamol", "1g", "Every 6 hours as needed", null, 7]] : [],
          epicrisis: { stay: cs ? 3 : 1, procedures: cs ? "Lower segment caesarean section under spinal anaesthesia" : "Spontaneous vaginal delivery, intact perineum",
            course: cs ? "Caesarean section. Healthy baby delivered, Apgar 9/10. Uneventful recovery, mobilising and breastfeeding on day 1."
                       : "Normal labour and delivery. Healthy baby, Apgar 9/10. Mother and baby well, breastfeeding established.",
            followUp: "Postnatal check at the home PHC within 10 days; baby's birth vaccinations (BCG, HepB, OPV) given before discharge.", condition: "Good" } });
        await visit(p, { code: p.phc, spec: /Family|General/, daysAgo: Math.max(1, delivery - 10), reason: "Postnatal check",
          notes: "Delivery summary received from Ibn Sina Maternity Hospital via shared record." });
      }

      // Children: acute illness at PHC, sometimes escalated to Ibn Sina for admission
      if (child) {
        for (let k = 0; k < between(1, 3); k++) {
          const ill = pick([
            ["J06.9", "Acute upper respiratory infection", [["Paracetamol syrup", "15mg/kg", "Every 6 hours as needed", null, 5]]],
            ["A09", "Gastroenteritis", [["Oral rehydration salts", "1 sachet", "After each loose stool", null, 3], ["Zinc", "20mg", "Once daily", "10 days", 10]]],
            ["H66.90", "Acute otitis media", [["Amoxicillin", "45mg/kg/day", "Twice daily", "7 days", 7]]],
          ]);
          const days = between(10, 900);
          await visit(p, { code: p.phc, spec: /Family|General|Pediatric/, daysAgo: days, reason: ill[1],
            dx: [[ill[0], ill[1], "mild", "resolved"]], meds: ill[2] });
          if (ill[0] === "A09" && chance(0.3)) {
            await visit(p, { code: "RAF-MCH", spec: /Pediatric/, daysAgo: Math.max(1, days - 2), type: "inpatient", reason: "Dehydration — referred from PHC",
              notes: "PHC diagnosis of gastroenteritis seen on the shared record.",
              dx: [["E86.0", "Dehydration", "moderate", "resolved", "IV fluids for 24h, discharged home."]],
              epicrisis: { stay: 1, course: "Moderate dehydration secondary to gastroenteritis. IV fluids for 24 hours, then tolerating oral fluids and passing urine normally.", condition: "Good" },
              labs: [["Sodium", between(131, 148), "mmol/L", "135–145", "normal"]] });
          }
        }
        if (p.age <= 3 && chance(0.25)) {
          await visit(p, { code: "RAF-MCH", spec: /Pediatric/, daysAgo: between(20, 300), type: "inpatient", reason: "Fever and fast breathing",
            dx: [["J18.9", "Pneumonia, unspecified organism", "severe", "resolved", "3-day admission, IV ceftriaxone. Follow up at PHC."]],
            imaging: [["X-ray", "Chest", "Chest X-ray (AP)", "Patchy consolidation in the right lower zone. No pleural effusion.", "Right lower lobe pneumonia."]],
            epicrisis: { stay: 3, course: "Admitted with fever and fast breathing, SpO2 92% on air. Oxygen for 24 hours and IV ceftriaxone for 3 days with good response. Afebrile for 48 hours before discharge.", condition: "Improved" },
            meds: [["Ceftriaxone", "50mg/kg", "Once daily IV", "3 days", 3], ["Amoxicillin", "90mg/kg/day", "Twice daily", "5 days after discharge", 8]] });
        }
      }

      // Road traffic injury: general hospital ER → orthopedic follow-up at Al-Shifa private hospital
      if (p.age >= 16 && p.age <= 60 && chance(0.06)) {
        const days = between(60, 700);
        await visit(p, { code: "RAF-GTH", spec: /Emergency|Orthop/, daysAgo: days, type: "emergency", reason: "Road traffic accident — wrist pain and deformity",
          dx: [["S52.501A", "Fracture of lower end of radius", "moderate", "resolved", "Closed reduction, cast applied."]],
          meds: [["Paracetamol", "1g", "Every 8 hours as needed", null, 10]],
          labs: [["X-ray wrist", "Displaced distal radius fracture", null, null, "high"]],
          imaging: [["X-ray", "Wrist", "X-ray wrist (AP + lateral)", "Transverse fracture of the distal radial metaphysis with dorsal angulation. Ulnar styloid intact.", "Displaced distal radius fracture. Post-reduction film: satisfactory alignment."]] });
        await visit(p, { code: "RAF-SHF", spec: /Orthop/, daysAgo: days - 42, reason: "Fracture follow-up (cast removal)",
          notes: "Imaging and ER notes from Al-Rafidain General Hospital accessed via national record — no repeat X-ray needed at intake." });
      }

      // Appendicitis: ER → surgery admission
      if (p.age >= 10 && p.age <= 45 && chance(0.025)) {
        const days = between(40, 900);
        await visit(p, { code: "RAF-GTH", spec: /Surgery/, daysAgo: days, type: "inpatient", reason: "Right lower abdominal pain",
          dx: [["K35.80", "Acute appendicitis", "severe", "resolved", "Laparoscopic appendectomy, uneventful recovery."]],
          meds: [["Ceftriaxone + Metronidazole", "1g / 500mg", "IV", "Peri-operative", 2]],
          labs: [["WBC", (12 + rand() * 6).toFixed(1), "10^3/µL", "4.5–11.0", "high"]],
          imaging: [["Ultrasound", "Abdomen", "Ultrasound abdomen — right iliac fossa", "Non-compressible, blind-ending tubular structure in the RIF, diameter 9 mm, with surrounding fat stranding. No collection.", "Findings consistent with acute appendicitis."]],
          pathology: [["Appendix", "Laparoscopic appendectomy", "Appendix 6.5 cm long, serosa congested with fibrinous exudate.", "Transmural neutrophilic infiltrate with mucosal ulceration. No perforation. No neoplasia.", "Acute suppurative appendicitis."]],
          epicrisis: { stay: 2, procedures: "Laparoscopic appendectomy under general anaesthesia", course: "Laparoscopic appendectomy on the day of admission. Tolerating diet on day 1, wounds clean. Histology sent to the central laboratory.", followUp: "Wound check and suture removal at the home PHC on day 7.", condition: "Good" } });
      }

      // Everyday care: a few routine visits at the home PHC or a private clinic
      if (adult) {
        for (let k = 0; k < between(0, 3); k++) {
          const c = pick([
            ["J06.9", "Acute upper respiratory infection", [["Paracetamol", "500mg", "Every 6 hours as needed", null, 5]]],
            ["N39.0", "Urinary tract infection", [["Nitrofurantoin", "100mg", "Twice daily", "5 days", 5]]],
            ["M54.5", "Low back pain", [["Diclofenac gel", "1%", "Apply three times daily", null, 10]]],
            ["L30.9", "Dermatitis", [["Hydrocortisone cream", "1%", "Twice daily", "7 days", 7]]],
            ["Z00.00", "Routine general health check", []],
          ]);
          const spec = c[0] === "L30.9" ? /Dermat/ : /Family|General/;
          const code = c[0] === "L30.9" ? "RAF-CLN-NOR" : chance(0.65) ? p.phc : "RAF-CLN-ZAH";
          await visit(p, { code, spec, daysAgo: between(5, 1000), reason: c[1],
            dx: c[0] === "Z00.00" ? [] : [[c[0], c[1], "mild", "resolved"]], meds: c[2],
            labs: c[0] === "Z00.00" ? [["Fasting blood glucose", between(78, 112), "mg/dL", "70–100", "normal"], ["Total cholesterol", between(150, 240), "mg/dL", "<200", "normal"]] : [],
            labAtCentral: c[0] === "Z00.00" });
        }
      }

      // Upcoming bookings so every doctor's schedule has real town patients
      if (p.conditions.has("dm") && chance(0.6)) await upcoming(p, { code: "RAF-CLN-NOR", spec: /Endocrin/, inDays: between(1, 21), reason: "Diabetes follow-up — HbA1c review" });
      if (p.conditions.has("htn") && chance(0.4)) await upcoming(p, { code: "RAF-GTH", spec: /Cardio/, inDays: between(1, 21), reason: "Blood pressure review" });
      if (chance(0.15)) await upcoming(p, { code: p.phc, spec: /Family|General/, inDays: between(0, 14), reason: child ? "Well-child check" : "General consultation" });
    }

    // ── 7b. National screening programmes ─────────────────────────────────────
    async function screen(p, { program, test, daysAgo, result, text, years, code, docUserId, apptId = null }) {
      const at = visitTime(daysAgo);
      const next = years ? new Date(at.getTime() + years * 365.25 * DAY) : null;
      await q(
        `INSERT INTO screenings (patient_id, doctor_id, appointment_id, facility_id, program, test_name, performed_at, result, result_text, next_due_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [p.id, docUserId, apptId, fac[code].id, program, test, at, result, text, next ? isoDate(next) : null]
      );
      counts.screenings++;
      return at;
    }
    async function mammogram(p, at, docUserId, birads) {
      await q(
        `INSERT INTO imaging_studies (patient_id, doctor_id, facility_id, accession_number, modality, body_part, study_name, performed_at, findings, impression, radiologist)
         VALUES ($1,$2,$3,$4,'Mammography','Breast','Screening mammography (bilateral)',$5,$6,$7,$8)`,
        [p.id, docUserId, fac["RAF-GTH"].id, acc("RAD", at), at,
         birads === 1 ? "Scattered fibroglandular density. No mass, architectural distortion or suspicious calcification." : "Small well-circumscribed oval mass in the left upper outer quadrant, likely benign.",
         birads === 1 ? "BI-RADS 1 — negative." : "BI-RADS 3 — probably benign; short-interval follow-up in 6 months.", pick2(RADIOLOGISTS)]
      );
      counts.imaging++;
    }
    for (const p of residents) {
      const fd = p.familyDoc.userId, female = p.gender === "female";
      if (p.age >= 18 && !p.conditions.has("htn") && chance2(0.7)) {
        const high = chance2(0.08);
        await screen(p, { program: "hypertension", test: "Blood pressure measurement", daysAgo: between2(20, 500), years: 1, code: p.phc, docUserId: fd,
          result: high ? "abnormal" : "normal", text: high ? `BP ${between2(140, 152)}/${between2(90, 96)} mmHg — repeat measurement in 4 weeks.` : `BP ${between2(108, 128)}/${between2(68, 82)} mmHg.` });
      }
      if (p.age >= 40 && !p.conditions.has("dm") && chance2(0.6)) {
        const ifg = chance2(0.08);
        await screen(p, { program: "diabetes", test: "Fasting blood glucose", daysAgo: between2(40, 1200), years: 3, code: p.phc, docUserId: fd,
          result: ifg ? "abnormal" : "normal", text: ifg ? `FBG ${between2(101, 124)} mg/dL — impaired fasting glucose; lifestyle advice, repeat in 1 year.` : `FBG ${between2(78, 99)} mg/dL.` });
      }
      if (female && p.age >= 40 && p.age <= 69 && chance2(0.5)) {
        const b3 = chance2(0.06);
        const at = await screen(p, { program: "breast", test: "Screening mammography", daysAgo: between2(40, 900), years: 2, code: "RAF-GTH", docUserId: fd,
          result: b3 ? "referred" : "normal", text: b3 ? "BI-RADS 3 — follow-up mammogram in 6 months." : "BI-RADS 1 — negative." });
        await mammogram(p, at, fd, b3 ? 3 : 1);
      }
      if (female && p.age >= 25 && p.age <= 65 && chance2(0.35)) {
        const ascus = chance2(0.08);
        const at = await screen(p, { program: "cervical", test: "Cervical cytology (Pap smear)", daysAgo: between2(60, 1300), years: 3, code: p.phc, docUserId: fd,
          result: ascus ? "abnormal" : "normal", text: ascus ? "ASC-US — HPV testing and repeat cytology in 12 months." : "Negative for intraepithelial lesion or malignancy." });
        await q(
          `INSERT INTO pathology_reports (patient_id, doctor_id, facility_id, accession_number, specimen, procedure, collected_at, reported_at, microscopic, diagnosis, pathologist)
           VALUES ($1,$2,$3,$4,'Cervical smear','Liquid-based cytology',$5,$6,$7,$8,$9)`,
          [p.id, fd, fac["RAF-LAB"].id, acc("CYT", at), at, new Date(at.getTime() + between2(5, 12) * DAY),
           ascus ? "Scattered squamous cells with nuclear enlargement, insufficient for LSIL." : "Satisfactory for evaluation. Transformation zone component present.",
           ascus ? "Atypical squamous cells of undetermined significance (ASC-US)." : "Negative for intraepithelial lesion or malignancy (NILM).", pick2(PATHOLOGISTS)]
        );
        counts.pathology++;
      }
      if (p.age >= 50 && p.age <= 75 && chance2(0.35)) {
        const pos = chance2(0.05);
        await screen(p, { program: "colorectal", test: "Faecal immunochemical test (FIT)", daysAgo: between2(30, 700), years: 1, code: p.phc, docUserId: fd,
          result: pos ? "referred" : "normal", text: pos ? "FIT positive — referred for colonoscopy at Al-Rafidain General Hospital." : "FIT negative." });
      }
      if (p.age <= 1) {
        const born = Math.max(1, Math.floor((Date.now() - p.dob.getTime()) / DAY) - 3);
        const ped = doctors.find((d) => d.facility === "RAF-MCH" && /Pediatric/.test(d.spec));
        await screen(p, { program: "newborn", test: "Newborn heel-prick (PKU, congenital hypothyroidism)", daysAgo: born, years: null, code: "RAF-MCH", docUserId: ped.userId,
          result: "normal", text: "TSH and phenylalanine within normal limits." });
        await screen(p, { program: "newborn", test: "Newborn hearing screen (OAE)", daysAgo: born, years: null, code: "RAF-MCH", docUserId: ped.userId,
          result: "normal", text: "Pass — both ears." });
      }
    }

    // ── 8. Sara joins the town; her existing records get their facility ──────
    const sara = (await q(`SELECT id, date_of_birth FROM users WHERE email = 'sara@example.com'`)).rows[0];
    if (sara) {
      await q(`UPDATE users SET district = 'Hay Al-Jamiaa', national_id = $2, phone = '+9647801110001' WHERE id = $1`, [sara.id, SARA_NATIONAL_ID]); // Iraqi mobile, for SMS sign-in
      // Stamp her seed.js records with the facility of the doctor who wrote them
      await q(`UPDATE diagnoses x SET facility_id = d.facility_id FROM doctors d WHERE x.doctor_id = d.user_id AND x.patient_id = $1 AND x.facility_id IS NULL`, [sara.id]);
      await q(`UPDATE medications x SET facility_id = d.facility_id FROM doctors d WHERE x.prescribed_by = d.user_id AND x.patient_id = $1 AND x.facility_id IS NULL`, [sara.id]);
      await q(`UPDATE prescriptions x SET facility_id = d.facility_id FROM doctors d WHERE x.doctor_id = d.user_id AND x.patient_id = $1 AND x.facility_id IS NULL`, [sara.id]);
      await q(`UPDATE appointments a SET facility_id = d.facility_id FROM doctors d WHERE a.doctor_id = d.id AND a.facility_id IS NULL`);
      await q(`UPDATE lab_results SET facility_id = $2 WHERE patient_id = $1 AND facility_id IS NULL`, [sara.id, fac["RAF-LAB"].id]);
      await q(`UPDATE vital_signs SET facility_id = $2 WHERE patient_id = $1 AND facility_id IS NULL`, [sara.id, fac["RAF-PHC-JAM"].id]);

      // A hospital ER visit where the ER doctor relies on her clinic records
      const saraP = {
        id: sara.id, age: 41, phc: "RAF-PHC-JAM", conditions: new Set(["dm", "htn"]),
        vitalsFor: () => ({ sys: 162, dia: 98, hr: 104, temp: "36.9", spo2: 97, weight: 69.1, height: 164, bmi: "25.7", glucose: 188 }),
      };
      await visit(saraP, { code: "RAF-GTH", spec: /Emergency/, daysAgo: 45, type: "emergency", reason: "Chest tightness and palpitations",
        notes: "National record checked on arrival: T2DM (Al-Nour Polyclinic), hypertension and hyperlipidaemia on Amlodipine/Atorvastatin, PENICILLIN and SULFA allergies. Avoided sulfonamide-containing drugs.",
        dx: [["R07.89", "Atypical chest pain — cardiac cause excluded", "moderate", "resolved", "Serial troponins negative, ECG sinus tachycardia. Referred to cardiology (Dr. Khalil)."]],
        labs: [["Troponin I (0h)", "<0.01", "ng/mL", "<0.04", "normal"], ["Troponin I (3h)", "<0.01", "ng/mL", "<0.04", "normal"], ["Random blood glucose", 188, "mg/dL", "70–140", "high"]],
        imaging: [["X-ray", "Chest", "Chest X-ray (PA)", "Normal heart size and mediastinal contours. Lungs clear. No pneumothorax.", "No acute cardiopulmonary abnormality."]], leave: 2 });
      await visit(saraP, { code: "RAF-PHC-JAM", spec: /Family/, daysAgo: 38, reason: "Follow-up after ER visit",
        notes: "ER discharge summary from Al-Rafidain General Hospital reviewed on the shared record. BP diary restarted." });

      // Family physician: Dr. Mansour at Hay Al-Jamiaa PHC
      const mansour = doctors.find((d) => d.demo && d.facility === "RAF-PHC-JAM");
      if (mansour) await q(`UPDATE users SET family_doctor_id = $2 WHERE id = $1`, [sara.id, mansour.doctorId]);

      // Pneumonia admission at the general hospital (→ epicrisis, chest X-rays, sick leave)
      await visit(saraP, { code: "RAF-GTH", spec: /Internal/, daysAgo: 540, type: "inpatient", reason: "Fever, productive cough and shortness of breath",
        notes: "PENICILLIN allergy seen on the national record — levofloxacin used instead of co-amoxiclav. Metformin held during admission.",
        dx: [["J18.1", "Lobar pneumonia, unspecified organism", "moderate", "resolved", "Left lower lobe. Responded to levofloxacin."]],
        meds: [["Levofloxacin", "750mg", "Once daily", "7 days in total", 7]],
        labs: [["CRP", 86, "mg/L", "<5", "high"], ["WBC", "14.2", "10^3/µL", "4.5–11.0", "high"], ["Random blood glucose", 214, "mg/dL", "70–140", "high"]],
        imaging: [["X-ray", "Chest", "Chest X-ray (PA)", "Dense consolidation of the left lower lobe with air bronchograms. Small left pleural effusion.", "Left lower lobe pneumonia with small parapneumonic effusion."]],
        epicrisis: { stay: 4,
          course: "Admitted with fever 38.9°C, cough and SpO2 93% on air. Penicillin and sulfonamide allergies confirmed from the national record; treated with IV then oral levofloxacin. Oxygen for 48 hours. Insulin sliding scale while metformin was held; glucose controlled. Afebrile for 48 hours before discharge.",
          dischargeMeds: "Levofloxacin 750mg once daily — complete 7 days in total\nMetformin 1000mg twice daily — restarted\nAmlodipine 5mg once daily — continue",
          followUp: "Family physician review (Dr. Mansour, Hay Al-Jamiaa PHC) within 1 week. Repeat chest X-ray in 6 weeks.", condition: "Improved" } });
      await visit(saraP, { code: "RAF-GTH", spec: /Internal/, daysAgo: 498, reason: "Post-pneumonia review with repeat chest X-ray", leave: 0,
        imaging: [["X-ray", "Chest", "Chest X-ray (PA) — follow-up", "Complete resolution of the left lower lobe consolidation. Costophrenic angles clear.", "Resolved pneumonia. No further imaging needed."]] });
      // Skin lesion removed at the polyclinic → pathology report
      await visit(saraP, { code: "RAF-CLN-NOR", spec: /Dermat/, daysAgo: 210, reason: "Changing pigmented lesion on the upper back", leave: 0,
        dx: [["L82.1", "Seborrhoeic keratosis", "mild", "resolved", "Excised for histology because it had changed; benign."]],
        pathology: [["Skin, upper back — excision", "Excisional biopsy", "Skin ellipse 12 × 6 mm bearing a 6 mm brown, warty papule. Margins inked.",
          "Hyperkeratosis, papillomatosis and acanthosis with horn cysts. No atypia. Lesion completely excised.", "Seborrhoeic keratosis, completely excised. No evidence of malignancy."]] });

      // Screening: mammogram up to date, cervical smear overdue (shows the reminder on the home page)
      const phcDoc = doctors.find((d) => d.facility === "RAF-PHC-JAM" && !d.demo);
      const mAt = await screen(saraP, { program: "breast", test: "Screening mammography", daysAgo: 320, years: 2, code: "RAF-GTH", docUserId: phcDoc.userId, result: "normal", text: "BI-RADS 1 — negative." });
      await mammogram(saraP, mAt, phcDoc.userId, 1);
      await screen(saraP, { program: "cervical", test: "Cervical cytology (Pap smear)", daysAgo: 1250, years: 3, code: "RAF-PHC-JAM", docUserId: phcDoc.userId, result: "normal", text: "Negative for intraepithelial lesion or malignancy." });

      // Upcoming bookings with her real doctors (removed and re-created on every run)
      const MARK = "Booked via the national appointment system.";
      await q(`DELETE FROM appointments WHERE patient_id = $1 AND notes = $2`, [sara.id, MARK]);
      const khalil = doctors.find((d) => d.demo && d.facility === "RAF-GTH");
      for (const [d, inDays, hour, reason] of [[mansour, 3, 9, "Diabetes and blood pressure review (family physician)"], [khalil, 10, 11, "Cardiology follow-up after ER visit"]]) {
        if (!d) continue;
        const when = new Date(Date.now() + inDays * DAY);
        while (when.getDay() === 5 || when.getDay() === 6) when.setDate(when.getDate() + 1);
        when.setHours(hour, 30, 0, 0);
        await q(
          `INSERT INTO appointments (patient_id, doctor_id, type, status, scheduled_at, reason, notes, facility_id, encounter_type)
           VALUES ($1,$2,'in-person','confirmed',$3,$4,$5,$6,'outpatient')`,
          [sara.id, d.doctorId, when, reason, MARK, fac[d.facility].id]
        );
      }
      // Sara's son Yusuf (7): her family account shows his vaccinations and a children's hospital visit
      const yDob = new Date(Date.now() - (7 * 365.25 + 40) * DAY);
      const y = await q(
        `INSERT INTO users (national_id, email, phone, password_hash, first_name, last_name, date_of_birth, gender, blood_type, role, is_verified, district, emergency_contact_name, emergency_contact_phone, family_doctor_id)
         VALUES ($1,$2,$3,$4,'Yusuf','Ahmed',$5,'male','O+','patient',TRUE,'Hay Al-Jamiaa','Sara Ahmed','+9647801234567',$6) RETURNING id`,
        [nationalId("male", yDob.getFullYear(), 90002), `yusuf.ahmed.child@${DOMAIN}`, "+9647809000002", hash, isoDate(yDob), mansour ? mansour.doctorId : null]
      );
      const yusuf = { id: y.rows[0].id, age: 7, phc: "RAF-PHC-JAM", conditions: new Set(["asthma"]), dob: yDob,
        vitalsFor: (t) => ({ sys: 98, dia: 62, hr: t === "emergency" ? 128 : 96, temp: t === "emergency" ? "38.4" : "36.8", spo2: t === "emergency" ? 92 : 98, weight: 23.5, height: 122, bmi: "15.8", glucose: null }) };
      for (const [months, vaccine, dose] of VAX_SCHEDULE) {
        const at = new Date(yDob.getTime() + months * 30.4 * DAY + 3 * DAY);
        if (at > new Date()) continue;
        await q(`INSERT INTO vaccinations (patient_id, vaccine_name, dose, administered_at, batch_number, administered_by, location, facility_id)
                 VALUES ($1,$2,$3,$4,$5,$6,$6,$7)`, [yusuf.id, vaccine, dose, at, `IQ-${between(10000, 99999)}`, fac["RAF-PHC-JAM"].name, fac["RAF-PHC-JAM"].id]);
      }
      await visit(yusuf, { code: "RAF-MCH", spec: /Pediatrics/, daysAgo: 60, type: "emergency", reason: "Wheezing and cough at night",
        notes: "Known mild asthma. Nebulised salbutamol x3 with good response.",
        dx: [["J45.21", "Mild intermittent asthma with acute exacerbation", "moderate", "chronic", "Responded to nebulised salbutamol."]],
        meds: [["Salbutamol inhaler with spacer", "100 mcg", "2 puffs when needed"]] });
      await visit(yusuf, { code: "RAF-PHC-JAM", spec: /Family|General/, daysAgo: 50, reason: "Asthma follow-up after children's hospital visit",
        notes: "ER note from Ibn Sina reviewed on the shared record. Inhaler technique checked." });
      await q(`INSERT INTO guardian_links (guardian_id, child_id, relationship, status, requested_at, verified_at, verified_facility_id)
               VALUES ($1,$2,'mother','active',$3,$3,$4)`, [sara.id, yusuf.id, visitTime(300), fac["RAF-PHC-JAM"].id]);

      console.log("   Sara placed in Hay Al-Jamiaa with a cross-facility ER episode, an admission, screening and upcoming visits");
    }

    // ── Access log examples (who opened the record), shown to the patient ───
    //    Sara and the sample resident get a few realistic entries, including one
    //    emergency (break-glass) access with its reason.
    await q(`DELETE FROM audit_logs WHERE metadata->>'seed' = 'town'`);
    async function seedAccess(patientId, entries) {
      for (const e of entries) {
        if (!e.doc) continue;
        await q(
          `INSERT INTO audit_logs (user_id, action, resource, resource_id, metadata, patient_id, created_at, ip_address, user_agent)
           VALUES ($1,$2,'patients',$3,$4,$3,$5,'10.20.0.15','Hospital workstation')`,
          [e.doc.userId, e.action || "VIEW_PATIENT_CHART", patientId,
           JSON.stringify({ seed: "town", facilityId: fac[e.doc.facility].id, ...(e.reason ? { reason: e.reason, emergency: true } : {}) }),
           (() => { const t = new Date(Date.now() - e.daysAgo * DAY); t.setHours(between(8, 13), between(0, 59), 0, 0); return t; })()]
        );
        if (e.reason) {
          await q(`INSERT INTO emergency_access (patient_id, user_id, facility_id, reason, created_at, expires_at)
                   VALUES ($1,$2,$3,$4,$5,$5::timestamptz + INTERVAL '4 hours')`,
            [patientId, e.doc.userId, fac[e.doc.facility].id, e.reason, new Date(Date.now() - e.daysAgo * DAY)]);
        }
      }
    }
    {
      const er = doctors.find((d) => d.facility === "RAF-GTH" && /Emergency/.test(d.spec));
      const sampleR = residents.find((r) => r.conditions.has("dm") && r.conditions.has("htn")) || residents[0];
      await seedAccess(sampleR.id, [
        { doc: sampleR.familyDoc, daysAgo: 40 }, { doc: sampleR.familyDoc, daysAgo: 12 },
        { doc: er, daysAgo: 6, action: "EMERGENCY_ACCESS", reason: "Brought in confused with very high blood sugar; needed medicines and allergies" },
        { doc: er, daysAgo: 6 },
      ]);
      const saraRow = (await q(`SELECT id FROM users WHERE email = 'sara@example.com'`)).rows[0];
      if (saraRow) {
        const mansourD = doctors.find((d) => d.demo && d.facility === "RAF-PHC-JAM");
        const khalilD = doctors.find((d) => d.demo && d.facility === "RAF-GTH");
        await seedAccess(saraRow.id, [
          { doc: er, daysAgo: 45 }, { doc: mansourD, daysAgo: 38 }, { doc: khalilD, daysAgo: 30 }, { doc: mansourD, daysAgo: 9 },
        ]);
      }
    }

    // ── 9. Public-health demo data (no random draws, so the town above stays the same) ──
    if (sara) {
      const eye = (await q(`SELECT u.id, d.facility_id FROM users u JOIN doctors d ON d.user_id = u.id WHERE d.specialization ILIKE '%ophthalm%' ORDER BY u.email LIMIT 1`)).rows[0];
      await q(`DELETE FROM optical_prescriptions WHERE patient_id = $1`, [sara.id]);
      await q(`DELETE FROM medical_devices WHERE patient_id = $1`, [sara.id]);
      await q(`INSERT INTO optical_prescriptions (patient_id, doctor_id, facility_id, prescribed_at, re_sph, re_cyl, re_axis, le_sph, le_cyl, le_axis, add_power, pd_mm)
               VALUES ($1, $2, $3, CURRENT_DATE - 200, -1.25, -0.50, 90, -1.00, -0.25, 85, 1.00, 63)`, [sara.id, eye?.id ?? null, eye?.facility_id ?? fac["RAF-CLN-NOR"].id]);
      await q(`INSERT INTO medical_devices (patient_id, device_type, body_site, implanted_at, manufacturer, mri_safety, facility_id, notes)
               VALUES ($1, 'Copper intrauterine device (IUD)', 'Uterus', CURRENT_DATE - 900, 'Generic', 'conditional', $2, 'Check position yearly.')`, [sara.id, fac["RAF-MCH"].id]);
    }
    // Some finished visits have a star rating (about one in six, picked by a hash of the visit id)
    await q(`INSERT INTO visit_ratings (appointment_id, patient_id, facility_id, stars, comment, created_at)
             SELECT a.id, a.patient_id, COALESCE(a.facility_id, d.facility_id), 3 + abs(hashtext(a.id::text)) % 3,
                    (ARRAY[NULL, 'The doctor explained everything clearly.', NULL, 'Long wait at registration, but good care.', NULL, 'Staff were kind to my mother.'])[1 + abs(hashtext(a.id::text || 'c')) % 6],
                    a.scheduled_at + INTERVAL '1 day'
             FROM appointments a JOIN doctors d ON d.id = a.doctor_id JOIN users u ON u.id = a.patient_id
             WHERE a.status = 'completed' AND u.email LIKE $1 AND abs(hashtext(a.id::text)) % 6 = 0
             ON CONFLICT DO NOTHING`, [`%@${DOMAIN}`]);

    doctors.push(...clinicDoctors); // listed with the other logins below

    // Everyone already seen at a facility gets a hospital file there (the
    // backfill at the end of schema.sql), numbered in order of first visit.
    await q(require("fs").readFileSync(require("path").join(__dirname, "..", "src", "lib", "db", "schema.sql"), "utf8"));
    const files = await q(`SELECT COUNT(*)::int AS n FROM facility_patients`);
    const coded = await require("./backfill-codes").backfillCodes(q);
    console.log(`   ${coded.labs} lab results coded with LOINC, ${coded.meds} medicines with ATC`);
    console.log(`   ${files.rows[0].n} hospital files (medical record numbers)`);

    await q("COMMIT");

    // ── Summary ──────────────────────────────────────────────────────────────
    const cross = await pool.query(
      `SELECT COUNT(*)::int AS n FROM (
         SELECT patient_id FROM appointments WHERE facility_id IS NOT NULL GROUP BY patient_id HAVING COUNT(DISTINCT facility_id) >= 2) t`
    );
    console.log("\n✅ Al-Rafidain is ready.");
    console.log(`   ${counts.visits} past visits · ${counts.upcoming} upcoming · ${counts.diagnoses} diagnoses · ${counts.medications} medications · ${counts.labs} labs · ${counts.vitals} vitals · ${counts.vaccinations} vaccinations`);
    console.log(`   ${counts.imaging} imaging studies · ${counts.pathology} pathology reports · ${counts.epicrises} discharge summaries · ${counts.reports} medical reports · ${counts.screenings} screenings`);
    console.log(`   ${cross.rows[0].n} patients have records from 2+ facilities`);
    console.log("\n   Doctor logins (password123):");
    for (const d of doctors) console.log(`   · ${(d.email || "(demo) " + d.name).padEnd(44)} ${d.spec.padEnd(24)} ${fac[d.facility].name}`);
    console.log("\n   Hospital system logins (password123) → /hospital:");
    for (const a of facilityAdmins) console.log(`   · ${a.email.padEnd(44)} ${a.facility}`);
    console.log("\n   Pharmacy logins (password123) → /pharmacy:");
    for (const a of pharmacists) console.log(`   · ${a.email.padEnd(44)} ${a.facility}`);
    const sample = residents.find((r) => r.conditions.has("dm") && r.conditions.has("htn")) || residents[0];
    const sampleEmail = (await pool.query(`SELECT email FROM users WHERE id = $1`, [sample.id])).rows[0].email;
    console.log(`\n   Sample resident with a cross-facility history: ${sampleEmail} (password123)`);
  } catch (e) {
    await q("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    db.release();
    await pool.end();
  }
}

main().catch((e) => { console.error("Town seed failed:", e); process.exit(1); });
