// scripts/seed.js — full development dataset (Section 13)
// Run: npm run db:seed   (idempotent: clears and repopulates all tables)
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const daysAgo = (n) => new Date(Date.now() - n * 24 * 3600 * 1000);
const daysFromNow = (n) => new Date(Date.now() + n * 24 * 3600 * 1000);
const atHour = (date, h, m = 0) => { const d = new Date(date); d.setHours(h, m, 0, 0); return d; };

async function seed() {
  console.log("🌱 Seeding development data…");

  await pool.query(`
    TRUNCATE audit_logs, notifications, notification_preferences, chat_messages, messages,
             reviews, refill_requests, insurance_claims, prescription_medications, prescriptions,
             vital_signs, allergies, vaccinations, lab_results, medications, diagnoses,
             appointments, doctor_availability, doctors, healthcare_places, users
    RESTART IDENTITY CASCADE
  `);

  const hash = await bcrypt.hash("password123", 12);

  // ─── Patient: Sara Ahmed ────────────────────────────────────────────────────
  const patient = await pool.query(
    `INSERT INTO users (national_id, email, phone, password_hash, first_name, last_name,
                        date_of_birth, gender, blood_type, role, emergency_contact_name, emergency_contact_phone)
     VALUES ('12345678901','sara@example.com','+962791234567',$1,'Sara','Ahmed','1985-04-12','female','O+','patient','Omar Ahmed','+962795550001')
     RETURNING id`, [hash]
  );
  const saraId = patient.rows[0].id;

  // ─── 3 doctors with Mon–Fri 9–5 availability ───────────────────────────────
  const doctorDefs = [
    { nid: "98765432101", email: "dr.hassan@example.com",  phone: "+962799876543", first: "Amal",  last: "Hassan",  dob: "1975-08-20", gender: "female", spec: "Endocrinology",       lic: "JO-MED-2001-4521", hosp: "King Hussein Medical Center", fee: 45, exp: 18, edu: "MD, University of Jordan · Fellowship in Endocrinology, King's College London", bio: "Specialist in diabetes and thyroid disorders with 18 years of clinical experience." },
    { nid: "98765432102", email: "dr.khalil@example.com",  phone: "+962799876544", first: "Nadia", last: "Khalil",  dob: "1980-02-11", gender: "female", spec: "Cardiology",          lic: "JO-MED-2005-7810", hosp: "Jordan University Hospital",  fee: 55, exp: 14, edu: "MD, Jordan University of Science & Technology · Cardiology Board, Amman", bio: "Interventional cardiologist focused on preventive heart care and hypertension management." },
    { nid: "98765432103", email: "dr.mansour@example.com", phone: "+962799876545", first: "Omar",  last: "Mansour", dob: "1985-06-30", gender: "male",   spec: "General Practice",    lic: "JO-MED-2010-1234", hosp: "Al-Khalidi Hospital",         fee: 25, exp: 10, edu: "MD, University of Jordan", bio: "Family physician providing whole-person primary care, telemedicine-friendly." },
  ];
  const doctors = [];
  for (const d of doctorDefs) {
    const u = await pool.query(
      `INSERT INTO users (national_id, email, phone, password_hash, first_name, last_name, date_of_birth, gender, role)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'doctor') RETURNING id`,
      [d.nid, d.email, d.phone, hash, d.first, d.last, d.dob, d.gender]
    );
    const doc = await pool.query(
      `INSERT INTO doctors (user_id, specialization, license_number, hospital, bio, fee, experience_years, education, telemedicine, in_person, rating)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,TRUE,4.8) RETURNING id`,
      [u.rows[0].id, d.spec, d.lic, d.hosp, d.bio, d.fee, d.exp, d.edu]
    );
    doctors.push({ userId: u.rows[0].id, doctorId: doc.rows[0].id, ...d });
    for (let dow = 1; dow <= 5; dow++) { // Monday–Friday, 9AM–5PM, 30-minute slots
      await pool.query(
        `INSERT INTO doctor_availability (doctor_id, day_of_week, start_time, end_time, slot_mins)
         VALUES ($1,$2,'09:00','17:00',30)`,
        [doc.rows[0].id, dow]
      );
    }
  }
  const [endo, cardio, gp] = doctors;

  // ─── 5 diagnoses ────────────────────────────────────────────────────────────
  const diagnoses = [
    ["E11.9", "Type 2 Diabetes Mellitus", "moderate", "chronic", daysAgo(1200), "Managed with Metformin. HbA1c trending down with current regimen.", endo.userId],
    ["I10", "Essential Hypertension", "mild", "active", daysAgo(700), "Well controlled on Amlodipine 5mg. Home BP monitoring advised.", cardio.userId],
    ["E78.5", "Hyperlipidemia", "mild", "active", daysAgo(400), "Lifestyle modification plus statin therapy. Recheck lipids in 6 months.", cardio.userId],
    ["M54.5", "Low back pain", "mild", "resolved", daysAgo(300), "Resolved after physiotherapy course.", gp.userId],
    ["D50.9", "Iron deficiency anemia", "mild", "resolved", daysAgo(900), "Resolved after 3 months of iron supplementation.", gp.userId],
  ];
  for (const [icd, desc, sev, status, at, notes, docId] of diagnoses) {
    await pool.query(
      `INSERT INTO diagnoses (patient_id, doctor_id, icd_code, description, severity, status, diagnosed_at, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [saraId, docId, icd, desc, sev, status, at, notes]
    );
  }

  // ─── ~10 lab results across 12 months (HbA1c repeats for the chart) ────────
  const labs = [
    ["HbA1c", "7.8", "%", "4.0–5.6", "high", daysAgo(360)],
    ["HbA1c", "7.4", "%", "4.0–5.6", "high", daysAgo(270)],
    ["HbA1c", "7.1", "%", "4.0–5.6", "high", daysAgo(180)],
    ["HbA1c", "6.9", "%", "4.0–5.6", "high", daysAgo(60)],
    ["Hemoglobin (CBC)", "13.2", "g/dL", "12.0–15.5", "normal", daysAgo(60)],
    ["WBC (CBC)", "6.8", "10^3/µL", "4.5–11.0", "normal", daysAgo(60)],
    ["Total Cholesterol", "198", "mg/dL", "<200", "normal", daysAgo(90)],
    ["LDL Cholesterol", "128", "mg/dL", "<100", "high", daysAgo(90)],
    ["HDL Cholesterol", "52", "mg/dL", ">50", "normal", daysAgo(90)],
    ["Triglycerides", "142", "mg/dL", "<150", "normal", daysAgo(90)],
    ["Creatinine", "0.9", "mg/dL", "0.6–1.2", "normal", daysAgo(60)],
    ["eGFR", "82", "mL/min/1.73m²", ">60", "normal", daysAgo(60)],
  ];
  for (const [name, value, unit, range, status, at] of labs) {
    await pool.query(
      `INSERT INTO lab_results (patient_id, test_name, value, unit, reference_range, status, tested_at, lab_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'Medlabs — Shmeisani')`,
      [saraId, name, value, unit, range, status, at]
    );
  }

  // ─── 3 active medications ───────────────────────────────────────────────────
  const meds = [
    ["Metformin HCl", "1000mg", "Twice daily with meals", daysAgo(1200), endo.userId],
    ["Amlodipine", "5mg", "Once daily in the morning", daysAgo(700), cardio.userId],
    ["Atorvastatin", "20mg", "Once daily at bedtime", daysAgo(400), cardio.userId],
  ];
  const medIds = [];
  for (const [name, dosage, freq, start, docId] of meds) {
    const m = await pool.query(
      `INSERT INTO medications (patient_id, prescribed_by, name, dosage, frequency, start_date, status)
       VALUES ($1,$2,$3,$4,$5,$6,'active') RETURNING id`,
      [saraId, docId, name, dosage, freq, start]
    );
    medIds.push(m.rows[0].id);
  }

  // ─── 8 vaccinations ─────────────────────────────────────────────────────────
  const vaccines = [
    ["COVID-19 (Pfizer-BioNTech)", "Dose 1/2", daysAgo(1560), null, "EW0553", "Ministry of Health Clinic"],
    ["COVID-19 (Pfizer-BioNTech)", "Dose 2/2", daysAgo(1539), null, "EW0791", "Ministry of Health Clinic"],
    ["COVID-19 Booster", "Booster", daysAgo(1290), null, "FF3822", "Royal Medical Services"],
    ["Influenza (Flu)", "Annual", daysAgo(630), null, "IFL2023", "Family Clinic"],
    ["Influenza (Flu)", "Annual", daysAgo(265), daysFromNow(20), "IFL2024", "Family Clinic"],
    ["Hepatitis B", "Dose 1/3", daysAgo(2200), null, "HB4401", "Work clinic"],
    ["Hepatitis B", "Dose 2/3", daysAgo(2170), null, "HB4512", "Work clinic"],
    ["Hepatitis B", "Dose 3/3", daysAgo(2020), null, "HB5103", "Work clinic"],
  ];
  for (const [name, dose, at, nextDue, batch, loc] of vaccines) {
    await pool.query(
      `INSERT INTO vaccinations (patient_id, vaccine_name, dose, administered_at, next_due_date, batch_number, administered_by, location)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$7)`,
      [saraId, name, dose, at, nextDue, batch, loc]
    );
  }

  // ─── 2 allergies ────────────────────────────────────────────────────────────
  await pool.query(
    `INSERT INTO allergies (patient_id, allergen, reaction, severity) VALUES
     ($1,'Penicillin','Rash and hives','moderate'),
     ($1,'Sulfa drugs','Anaphylaxis','life-threatening')`,
    [saraId]
  );

  // ─── 5 vital sign readings over 30 days ─────────────────────────────────────
  const vitals = [
    [30, 124, 80, 76, 36.7, 98.0, 68.9, 112],
    [22, 121, 79, 74, 36.6, 98.0, 68.5, 108],
    [15, 119, 78, 73, 36.8, 97.0, 68.2, 105],
    [7,  118, 76, 72, 36.7, 98.0, 68.0, 101],
    [1,  116, 75, 71, 36.6, 99.0, 67.8, 98],
  ];
  for (const [ago, sys, dia, hr, temp, ox, wt, glu] of vitals) {
    const bmi = Math.round((wt / Math.pow(1.65, 2)) * 10) / 10;
    await pool.query(
      `INSERT INTO vital_signs (patient_id, recorded_at, blood_pressure_systolic, blood_pressure_diastolic,
                                heart_rate, temperature, oxygen_saturation, weight, height, bmi, blood_glucose)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,165,$9,$10)`,
      [saraId, daysAgo(ago), sys, dia, hr, temp, ox, wt, bmi, glu]
    );
  }

  // ─── 3 appointments ─────────────────────────────────────────────────────────
  // Upcoming confirmed telemedicine — tomorrow 10:00 with the endocrinologist
  const apptTele = await pool.query(
    `INSERT INTO appointments (patient_id, doctor_id, type, status, scheduled_at, reason)
     VALUES ($1,$2,'telemedicine','confirmed',$3,'Diabetes follow-up and HbA1c review') RETURNING id`,
    [saraId, endo.doctorId, atHour(daysFromNow(1), 10, 0)]
  );
  // Upcoming in-person — next week 14:30 with the cardiologist
  await pool.query(
    `INSERT INTO appointments (patient_id, doctor_id, type, status, scheduled_at, reason)
     VALUES ($1,$2,'in-person','pending',$3,'Annual cardiac check-up and blood pressure review')`,
    [saraId, cardio.doctorId, atHour(daysFromNow(7), 14, 30)]
  );
  // Past completed — 30 days ago with the endocrinologist
  const apptDone = await pool.query(
    `INSERT INTO appointments (patient_id, doctor_id, type, status, scheduled_at, reason, notes, reminder_sent)
     VALUES ($1,$2,'in-person','completed',$3,'Quarterly diabetes management visit','Medication regimen unchanged. Ordered HbA1c and lipid panel.',TRUE) RETURNING id`,
    [saraId, endo.doctorId, atHour(daysAgo(30), 11, 0)]
  );

  // Review for the completed appointment
  await pool.query(
    `INSERT INTO reviews (appointment_id, patient_id, doctor_id, rating, comment)
     VALUES ($1,$2,$3,5,'Dr. Hassan always takes time to explain everything clearly. Highly recommended.')`,
    [apptDone.rows[0].id, saraId, endo.doctorId]
  );

  // ─── 2 prescriptions ────────────────────────────────────────────────────────
  const rxActive = await pool.query(
    `INSERT INTO prescriptions (patient_id, doctor_id, appointment_id, issued_at, valid_until, status)
     VALUES ($1,$2,$3,$4,$5,'active') RETURNING id`,
    [saraId, endo.userId, apptDone.rows[0].id, daysAgo(30), daysFromNow(60)]
  );
  await pool.query(
    `INSERT INTO prescription_medications (prescription_id, name, dosage, frequency, duration, quantity, instructions) VALUES
     ($1,'Metformin HCl','1000mg','Twice daily with meals','90 days',180,'Take with food to reduce stomach upset'),
     ($1,'Atorvastatin','20mg','Once daily at bedtime','90 days',90,'Avoid grapefruit juice while on this medication')`,
    [rxActive.rows[0].id]
  );
  const rxOld = await pool.query(
    `INSERT INTO prescriptions (patient_id, doctor_id, issued_at, valid_until, status)
     VALUES ($1,$2,$3,$4,'expired') RETURNING id`,
    [saraId, gp.userId, daysAgo(150), daysAgo(60)]
  );
  await pool.query(
    `INSERT INTO prescription_medications (prescription_id, name, dosage, frequency, duration, quantity, instructions)
     VALUES ($1,'Amoxicillin','500mg','Three times daily','7 days',21,'Complete the full course even if you feel better')`,
    [rxOld.rows[0].id]
  );

  // ─── 3 insurance claims ─────────────────────────────────────────────────────
  await pool.query(
    `INSERT INTO insurance_claims (patient_id, appointment_id, amount, covered_amount, copay, status, submitted_at, insurance_provider, policy_number, description, stripe_payment_id)
     VALUES ($1,$2,45.00,36.00,9.00,'paid',$3,'National Insurance Co.','POL-88231','Endocrinology consultation','pi_seed_demo_0001')`,
    [saraId, apptDone.rows[0].id, daysAgo(28)]
  );
  await pool.query(
    `INSERT INTO insurance_claims (patient_id, amount, covered_amount, copay, status, submitted_at, insurance_provider, policy_number, description)
     VALUES ($1,120.00,96.00,24.00,'processing',$2,'National Insurance Co.','POL-88231','Lab tests — HbA1c and lipid panel')`,
    [saraId, daysAgo(10)]
  );
  await pool.query(
    `INSERT INTO insurance_claims (patient_id, amount, covered_amount, copay, status, submitted_at, insurance_provider, policy_number, description)
     VALUES ($1,55.00,44.00,11.00,'approved',$2,'National Insurance Co.','POL-88231','Cardiology consultation')`,
    [saraId, daysAgo(5)]
  );

  // ─── 10 notifications ───────────────────────────────────────────────────────
  const notifications = [
    ["appointment_confirmed", "Appointment confirmed", "Your video consultation with Dr. Amal Hassan tomorrow at 10:00 is confirmed.", false, 0.5],
    ["lab_result", "Lab results ready", "Your HbA1c result (6.9%) is now available — down from 7.1%.", false, 2],
    ["prescription", "Prescription issued", "Dr. Amal Hassan issued a new prescription with 2 medications.", false, 30],
    ["message", "New message", "Dr. Amal Hassan: Please check your blood sugar logs before our call.", false, 1],
    ["appointment_booked", "Appointment booked", "Your in-person visit with Dr. Nadia Khalil is booked for next week.", true, 3],
    ["billing", "Claim approved", "Your cardiology consultation claim was approved — copay 11.00 USD.", true, 5],
    ["appointment_reminder", "Appointment tomorrow", "Reminder: video consultation with Dr. Amal Hassan tomorrow at 10:00.", true, 1],
    ["lab_result", "Lab results ready", "Your lipid panel results are available.", true, 90],
    ["system", "Welcome to eHealth", "Your patient portal account is ready. Explore your records, appointments, and more.", true, 400],
    ["billing", "Payment received", "Your copayment of 9.00 USD was processed successfully.", true, 28],
  ];
  for (const [type, title, body, read, ago] of notifications) {
    await pool.query(
      `INSERT INTO notifications (user_id, type, title, body, read, created_at)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [saraId, type, title, body, read, daysAgo(ago)]
    );
  }

  // ─── Messages (doctor–patient chat) ─────────────────────────────────────────
  const conversation = [
    [endo.userId, saraId, "Hello Sara, how are you feeling since we adjusted the Metformin timing?", true, 2.2],
    [saraId, endo.userId, "Much better, doctor. The morning readings are around 105-110 now.", true, 2.1],
    [endo.userId, saraId, "Excellent progress! Your latest HbA1c reflects that too.", true, 2.0],
    [saraId, endo.userId, "Thank you! Should I keep the same dose?", true, 1.5],
    [endo.userId, saraId, "Yes, keep the current dose. Please check your blood sugar logs before our call tomorrow.", false, 1.0],
    [cardio.userId, saraId, "Hi Sara, looking forward to your check-up next week. Please bring your home BP log.", false, 0.8],
  ];
  for (const [from, to, content, read, ago] of conversation) {
    await pool.query(
      `INSERT INTO messages (sender_id, receiver_id, content, read, created_at)
       VALUES ($1,$2,$3,$4,$5)`,
      [from, to, content, read, daysAgo(ago)]
    );
  }

  // ─── AI assistant chat history ──────────────────────────────────────────────
  await pool.query(
    `INSERT INTO chat_messages (patient_id, role, content, created_at) VALUES
     ($1,'user','What does my HbA1c of 6.9% mean?',$2),
     ($1,'assistant','Your HbA1c of 6.9% reflects your average blood sugar over the past 2–3 months. For someone managing type 2 diabetes, this is encouraging progress — it''s down from 7.1% and moving toward the common target of below 7%. Keep up your current routine, and discuss with Dr. Hassan whether your plan needs any adjustments. (General information, not medical advice.)',$2)`,
    [saraId, daysAgo(3)]
  );

  // ─── 22 healthcare places in Amman ──────────────────────────────────────────
  const places = [
    ["Jordan University Hospital", "hospital", "Queen Rania St, Jubeiha", "+962 6 535 3444", 32.0093, 35.8736, 4.3, true, null, true],
    ["King Hussein Medical Center", "hospital", "King Abdullah II St", "+962 6 580 4804", 31.9430, 35.8510, 4.5, true, null, true],
    ["Al-Khalidi Hospital", "hospital", "Ibn Khaldoun St, Jabal Amman", "+962 6 464 4281", 31.9502, 35.9042, 4.4, true, null, true],
    ["Istishari Hospital", "hospital", "44 Kindi St, Wadi Saqra", "+962 6 500 1000", 31.9660, 35.8890, 4.6, true, null, true],
    ["Jordan Hospital", "hospital", "Queen Noor St", "+962 6 560 8080", 31.9560, 35.8920, 4.2, true, null, true],
    ["Specialty Hospital", "hospital", "Jaber Ibn Hayyan St, Shmeisani", "+962 6 500 1111", 31.9800, 35.8880, 4.5, true, null, true],
    ["Abdali Hospital", "hospital", "Al-Istethmar St, Abdali", "+962 6 510 0100", 31.9630, 35.9080, 4.7, true, null, true],
    ["Ibn Al-Haytham Hospital", "hospital", "Zahran St", "+962 6 468 6151", 31.9420, 35.8900, 4.1, true, null, true],
    ["Palestine Hospital", "hospital", "Queen Alia St, Shmeisani", "+962 6 560 7071", 31.9700, 35.8850, 4.0, true, null, true],
    ["Al-Essra Hospital", "hospital", "Queen Rania St", "+962 6 530 0300", 32.0000, 35.8690, 4.3, true, null, true],
    ["Medlabs — Shmeisani", "lab", "Abdul Hamid Sharaf St, Shmeisani", "+962 6 560 7355", 31.9720, 35.8830, 4.6, false, "7:00 AM – 7:00 PM", false],
    ["Biolab — Abdoun", "lab", "Sa'd Abu Tayeh St, Abdoun", "+962 6 592 1738", 31.9440, 35.8810, 4.7, false, "7:00 AM – 8:00 PM", false],
    ["Medlabs — Sweifieh", "lab", "Ali Nasuh Al-Taher St, Sweifieh", "+962 6 586 3062", 31.9350, 35.8620, 4.5, false, "7:00 AM – 7:00 PM", false],
    ["Arab Medical Labs", "lab", "Al-Razi St, Jabal Amman", "+962 6 461 0011", 31.9510, 35.9180, 4.3, false, "8:00 AM – 6:00 PM", false],
    ["Firas Lab", "lab", "Al-Madina Al-Munawara St", "+962 6 551 2400", 31.9770, 35.8560, 4.4, false, "7:30 AM – 9:00 PM", false],
    ["Pharmacy One — Sweifieh", "pharmacy", "Wakalat St, Sweifieh", "+962 6 580 1000", 31.9330, 35.8650, 4.5, true, null, false],
    ["Dawacom Pharmacy — Khalda", "pharmacy", "Wasfi Al-Tal St, Khalda", "+962 6 533 7101", 31.9990, 35.8440, 4.4, true, null, false],
    ["Orange Pharmacy — Abdoun", "pharmacy", "Abdoun Circle", "+962 6 592 6553", 31.9450, 35.8790, 4.3, false, "8:00 AM – midnight", false],
    ["Pharmacy One — Shmeisani", "pharmacy", "Queen Alia St, Shmeisani", "+962 6 568 5001", 31.9700, 35.8800, 4.5, true, null, false],
    ["Al-Salam Pharmacy", "pharmacy", "Khalid Ibn Al-Walid St, Jabal Al-Hussein", "+962 6 463 8210", 31.9650, 35.9200, 4.1, false, "8:00 AM – 11:00 PM", false],
    ["Al-Bashir Hospital Emergency", "emergency", "Al-Ashrafiyeh", "+962 6 477 5111", 31.9280, 35.9430, 3.9, true, null, true],
    ["Civil Defense Emergency Center", "emergency", "Prince Hassan St", "+962 6 462 2090", 31.9560, 35.9300, 4.2, true, null, true],
  ];
  for (const [name, type, address, phone, lat, lng, rating, open24, hours, er] of places) {
    await pool.query(
      `INSERT INTO healthcare_places (name, type, address, phone, latitude, longitude, rating, open_24h, hours, emergency_room)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [name, type, address, phone, lat, lng, rating, open24, hours, er]
    );
  }

  await require("./backfill-codes").backfillCodes((q, p) => pool.query(q, p)); // LOINC / ATC codes

  console.log("✅ Seed complete!");
  console.log("   Patient login:  sara@example.com / password123");
  console.log("   Doctor logins:  dr.hassan@example.com, dr.khalil@example.com, dr.mansour@example.com / password123");
  console.log(`   Telemedicine appointment ${apptTele.rows[0].id} is confirmed for tomorrow 10:00.`);
  await pool.end();
}

seed().catch((e) => { console.error(e); process.exit(1); });
