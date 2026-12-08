-- E-Health App Database Schema
-- Run: psql $DATABASE_URL -f src/lib/db/schema.sql  (or: npm run db:migrate)

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ─── Users ────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id                      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  national_id             VARCHAR(30) UNIQUE NOT NULL,
  email                   VARCHAR(255) UNIQUE NOT NULL,
  phone                   VARCHAR(20) UNIQUE NOT NULL,
  password_hash           TEXT NOT NULL,
  first_name              VARCHAR(100) NOT NULL,
  last_name               VARCHAR(100) NOT NULL,
  date_of_birth           DATE NOT NULL,
  gender                  VARCHAR(10) NOT NULL CHECK (gender IN ('male','female','other')),
  blood_type              VARCHAR(5),
  role                    VARCHAR(20) NOT NULL DEFAULT 'patient' CHECK (role IN ('patient','doctor','nurse','admin')),
  is_verified             BOOLEAN DEFAULT FALSE,
  fhir_patient_id         TEXT,
  stripe_customer_id      TEXT,
  avatar_url              TEXT,
  emergency_contact_name  VARCHAR(200),
  emergency_contact_phone VARCHAR(30),
  created_at              TIMESTAMPTZ DEFAULT NOW(),
  updated_at              TIMESTAMPTZ DEFAULT NOW()
);

-- ─── Doctors ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS doctors (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id          UUID REFERENCES users(id) ON DELETE CASCADE,
  specialization   VARCHAR(100) NOT NULL,
  license_number   VARCHAR(50) UNIQUE NOT NULL,
  hospital         VARCHAR(200),
  bio              TEXT,
  rating           NUMERIC(3,2) DEFAULT 5.0,
  telemedicine     BOOLEAN DEFAULT TRUE,
  in_person        BOOLEAN DEFAULT TRUE,
  fee              NUMERIC(8,2) DEFAULT 25.00,
  languages        TEXT[] DEFAULT ARRAY['English','Arabic'],
  education        TEXT,
  experience_years SMALLINT DEFAULT 5,
  is_active        BOOLEAN DEFAULT TRUE
);

-- ─── Doctor availability ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS doctor_availability (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  doctor_id   UUID REFERENCES doctors(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time  TIME NOT NULL,
  end_time    TIME NOT NULL,
  slot_mins   SMALLINT DEFAULT 30
);

-- ─── Appointments ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS appointments (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id      UUID REFERENCES users(id) ON DELETE CASCADE,
  doctor_id       UUID REFERENCES doctors(id),
  type            VARCHAR(20) NOT NULL CHECK (type IN ('in-person','telemedicine')),
  status          VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','cancelled','completed')),
  scheduled_at    TIMESTAMPTZ NOT NULL,
  duration_mins   SMALLINT DEFAULT 30,
  reason          TEXT NOT NULL,
  notes           TEXT,
  video_call_url  TEXT,
  reminder_sent   BOOLEAN DEFAULT FALSE,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─── Health Records ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS diagnoses (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id      UUID REFERENCES users(id) ON DELETE CASCADE,
  doctor_id       UUID REFERENCES users(id),
  icd_code        VARCHAR(20) NOT NULL,
  description     TEXT NOT NULL,
  severity        VARCHAR(20) CHECK (severity IN ('mild','moderate','severe')),
  status          VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active','resolved','chronic')),
  diagnosed_at    TIMESTAMPTZ DEFAULT NOW(),
  notes           TEXT
);

CREATE TABLE IF NOT EXISTS medications (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id      UUID REFERENCES users(id) ON DELETE CASCADE,
  prescribed_by   UUID REFERENCES users(id),
  name            VARCHAR(200) NOT NULL,
  dosage          VARCHAR(100) NOT NULL,
  frequency       VARCHAR(100) NOT NULL,
  start_date      DATE NOT NULL,
  end_date        DATE,
  status          VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active','completed','stopped')),
  notes           TEXT
);

CREATE TABLE IF NOT EXISTS refill_requests (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  medication_id UUID REFERENCES medications(id) ON DELETE CASCADE,
  patient_id    UUID REFERENCES users(id) ON DELETE CASCADE,
  doctor_id     UUID REFERENCES users(id),
  status        VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  requested_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lab_results (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id      UUID REFERENCES users(id) ON DELETE CASCADE,
  test_name       VARCHAR(200) NOT NULL,
  value           VARCHAR(100) NOT NULL,
  unit            VARCHAR(50),
  reference_range VARCHAR(100),
  status          VARCHAR(20) CHECK (status IN ('normal','low','high','critical')),
  tested_at       TIMESTAMPTZ NOT NULL,
  lab_name        VARCHAR(200),
  report_url      TEXT
);

CREATE TABLE IF NOT EXISTS vaccinations (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id      UUID REFERENCES users(id) ON DELETE CASCADE,
  vaccine_name    VARCHAR(200) NOT NULL,
  dose            VARCHAR(50),
  administered_at TIMESTAMPTZ NOT NULL,
  next_due_date   DATE,
  batch_number    VARCHAR(100),
  administered_by VARCHAR(200),
  location        VARCHAR(200)
);

CREATE TABLE IF NOT EXISTS allergies (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id  UUID REFERENCES users(id) ON DELETE CASCADE,
  allergen    VARCHAR(200) NOT NULL,
  reaction    TEXT,
  severity    VARCHAR(30) CHECK (severity IN ('mild','moderate','severe','life-threatening')),
  recorded_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vital_signs (
  id                        UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id                UUID REFERENCES users(id) ON DELETE CASCADE,
  recorded_at               TIMESTAMPTZ DEFAULT NOW(),
  blood_pressure_systolic   SMALLINT,
  blood_pressure_diastolic  SMALLINT,
  heart_rate                SMALLINT,
  temperature               NUMERIC(4,1),
  oxygen_saturation         NUMERIC(4,1),
  weight                    NUMERIC(5,1),
  height                    NUMERIC(5,1),
  bmi                       NUMERIC(4,1),
  blood_glucose             NUMERIC(5,1)
);

-- ─── Prescriptions ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS prescriptions (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id      UUID REFERENCES users(id),
  doctor_id       UUID REFERENCES users(id),
  appointment_id  UUID REFERENCES appointments(id),
  issued_at       TIMESTAMPTZ DEFAULT NOW(),
  valid_until     DATE NOT NULL,
  status          VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active','dispensed','expired','cancelled')),
  pharmacy_id     UUID,
  pharmacy_name   VARCHAR(200),
  qr_code         TEXT
);

CREATE TABLE IF NOT EXISTS prescription_medications (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  prescription_id   UUID REFERENCES prescriptions(id) ON DELETE CASCADE,
  name              VARCHAR(200) NOT NULL,
  dosage            VARCHAR(100) NOT NULL,
  frequency         VARCHAR(100) NOT NULL,
  duration          VARCHAR(100),
  quantity          SMALLINT,
  instructions      TEXT
);

-- ─── Reviews ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS reviews (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  appointment_id  UUID REFERENCES appointments(id) ON DELETE CASCADE UNIQUE,
  patient_id      UUID REFERENCES users(id) ON DELETE CASCADE,
  doctor_id       UUID REFERENCES doctors(id) ON DELETE CASCADE,
  rating          SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment         TEXT,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─── Insurance ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS insurance_claims (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id          UUID REFERENCES users(id),
  appointment_id      UUID REFERENCES appointments(id),
  amount              NUMERIC(10,2) NOT NULL,
  covered_amount      NUMERIC(10,2) DEFAULT 0,
  copay               NUMERIC(10,2) DEFAULT 0,
  currency            VARCHAR(3) DEFAULT 'USD',
  status              VARCHAR(20) DEFAULT 'submitted' CHECK (status IN ('submitted','processing','approved','rejected','paid')),
  stripe_payment_id   TEXT,
  submitted_at        TIMESTAMPTZ DEFAULT NOW(),
  insurance_provider  VARCHAR(200),
  policy_number       VARCHAR(100),
  description         TEXT
);

-- ─── AI assistant chat history ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS chat_messages (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id  UUID REFERENCES users(id) ON DELETE CASCADE,
  role        VARCHAR(20) NOT NULL CHECK (role IN ('user','assistant')),
  content     TEXT NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ─── Doctor–patient messaging ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS messages (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  sender_id      UUID REFERENCES users(id) ON DELETE CASCADE,
  receiver_id    UUID REFERENCES users(id) ON DELETE CASCADE,
  content        TEXT NOT NULL DEFAULT '',
  attachment_url TEXT,
  read           BOOLEAN DEFAULT FALSE,
  created_at     TIMESTAMPTZ DEFAULT NOW()
);

-- ─── Notifications ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID REFERENCES users(id) ON DELETE CASCADE,
  type        VARCHAR(50) NOT NULL,
  title       VARCHAR(200) NOT NULL,
  body        TEXT,
  read        BOOLEAN DEFAULT FALSE,
  metadata    JSONB DEFAULT '{}',
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id  UUID REFERENCES users(id) ON DELETE CASCADE,
  type     VARCHAR(50) NOT NULL,
  enabled  BOOLEAN DEFAULT TRUE,
  PRIMARY KEY (user_id, type)
);

-- ─── Healthcare places (map) ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS healthcare_places (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name           VARCHAR(200) NOT NULL,
  type           VARCHAR(20) NOT NULL CHECK (type IN ('hospital','lab','pharmacy','emergency')),
  address        VARCHAR(300),
  phone          VARCHAR(30),
  latitude       NUMERIC(10,6) NOT NULL,
  longitude      NUMERIC(10,6) NOT NULL,
  rating         NUMERIC(3,2) DEFAULT 4.0,
  open_24h       BOOLEAN DEFAULT FALSE,
  hours          VARCHAR(100),
  emergency_room BOOLEAN DEFAULT FALSE
);

-- ─── Audit log (HIPAA / KVKK compliance) ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS audit_logs (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID REFERENCES users(id),
  action      VARCHAR(100) NOT NULL,
  resource    VARCHAR(100) NOT NULL,
  resource_id UUID,
  ip_address  INET,
  user_agent  TEXT,
  metadata    JSONB,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_appointments_patient    ON appointments(patient_id);
CREATE INDEX IF NOT EXISTS idx_appointments_doctor     ON appointments(doctor_id);
CREATE INDEX IF NOT EXISTS idx_appointments_scheduled  ON appointments(scheduled_at);
CREATE INDEX IF NOT EXISTS idx_diagnoses_patient       ON diagnoses(patient_id);
CREATE INDEX IF NOT EXISTS idx_medications_patient     ON medications(patient_id);
CREATE INDEX IF NOT EXISTS idx_lab_results_patient     ON lab_results(patient_id);
CREATE INDEX IF NOT EXISTS idx_vaccinations_patient    ON vaccinations(patient_id);
CREATE INDEX IF NOT EXISTS idx_vital_signs_patient     ON vital_signs(patient_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user         ON audit_logs(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_chat_messages_patient   ON chat_messages(patient_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_receiver       ON messages(receiver_id, read);
CREATE INDEX IF NOT EXISTS idx_messages_pair           ON messages(sender_id, receiver_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user      ON notifications(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_reviews_doctor          ON reviews(doctor_id);
CREATE INDEX IF NOT EXISTS idx_healthcare_places_type  ON healthcare_places(type);
CREATE INDEX IF NOT EXISTS idx_prescriptions_patient   ON prescriptions(patient_id);
CREATE INDEX IF NOT EXISTS idx_claims_patient          ON insurance_claims(patient_id);

-- ─── Facilities (shared national record across clinics & hospitals) ─────────
-- Every clinical record carries the facility it was created at, so a record
-- written at a primary-care clinic shows up — with its source — when the same
-- patient is seen at a hospital, and vice versa.
CREATE TABLE IF NOT EXISTS facilities (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code           VARCHAR(30) UNIQUE NOT NULL,
  name           VARCHAR(200) NOT NULL,
  name_ar        VARCHAR(200),
  type           VARCHAR(20) NOT NULL CHECK (type IN ('hospital','clinic','primary_care','lab')),
  ownership      VARCHAR(20) DEFAULT 'public' CHECK (ownership IN ('public','private')),
  district       VARCHAR(100),
  city           VARCHAR(100),
  governorate    VARCHAR(100),
  address        VARCHAR(300),
  phone          VARCHAR(30),
  latitude       NUMERIC(10,6),
  longitude      NUMERIC(10,6),
  beds           SMALLINT,
  emergency_room BOOLEAN DEFAULT FALSE,
  created_at     TIMESTAMPTZ DEFAULT NOW()
);

-- Users: home district (residents) — used for the town view
ALTER TABLE users          ADD COLUMN IF NOT EXISTS district VARCHAR(100);
-- Doctors work at a facility
ALTER TABLE doctors        ADD COLUMN IF NOT EXISTS facility_id UUID REFERENCES facilities(id) ON DELETE SET NULL;
-- Appointments happen at a facility; encounter_type distinguishes clinic visits, ER and admissions
ALTER TABLE appointments   ADD COLUMN IF NOT EXISTS facility_id UUID REFERENCES facilities(id) ON DELETE SET NULL;
ALTER TABLE appointments   ADD COLUMN IF NOT EXISTS encounter_type VARCHAR(20) DEFAULT 'outpatient';
-- Clinical records remember where (and in which visit) they were created
ALTER TABLE diagnoses      ADD COLUMN IF NOT EXISTS facility_id UUID REFERENCES facilities(id) ON DELETE SET NULL;
ALTER TABLE diagnoses      ADD COLUMN IF NOT EXISTS appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL;
ALTER TABLE medications    ADD COLUMN IF NOT EXISTS facility_id UUID REFERENCES facilities(id) ON DELETE SET NULL;
ALTER TABLE medications    ADD COLUMN IF NOT EXISTS appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL;
ALTER TABLE lab_results    ADD COLUMN IF NOT EXISTS facility_id UUID REFERENCES facilities(id) ON DELETE SET NULL;
ALTER TABLE lab_results    ADD COLUMN IF NOT EXISTS appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL;
ALTER TABLE vital_signs    ADD COLUMN IF NOT EXISTS facility_id UUID REFERENCES facilities(id) ON DELETE SET NULL;
ALTER TABLE vital_signs    ADD COLUMN IF NOT EXISTS appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL;
ALTER TABLE vaccinations   ADD COLUMN IF NOT EXISTS facility_id UUID REFERENCES facilities(id) ON DELETE SET NULL;
ALTER TABLE prescriptions  ADD COLUMN IF NOT EXISTS facility_id UUID REFERENCES facilities(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_doctors_facility        ON doctors(facility_id);
CREATE INDEX IF NOT EXISTS idx_appointments_facility   ON appointments(facility_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_diagnoses_facility      ON diagnoses(facility_id);

-- ─── Patient portal sections (national record) ───────────────────────────────
-- Family physician: every resident is registered with a doctor at their
-- primary health care center. That doctor may always open their chart.
ALTER TABLE users ADD COLUMN IF NOT EXISTS family_doctor_id UUID REFERENCES doctors(id) ON DELETE SET NULL;

-- Radiology: X-ray, ultrasound, CT, MRI, mammography, echo — report text only
CREATE TABLE IF NOT EXISTS imaging_studies (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id       UUID REFERENCES users(id) ON DELETE CASCADE,
  doctor_id        UUID REFERENCES users(id) ON DELETE SET NULL,   -- ordering clinician
  appointment_id   UUID REFERENCES appointments(id) ON DELETE SET NULL,
  facility_id      UUID REFERENCES facilities(id) ON DELETE SET NULL,
  accession_number VARCHAR(40),
  modality         VARCHAR(20) NOT NULL CHECK (modality IN ('X-ray','Ultrasound','CT','MRI','Mammography','Echo')),
  body_part        VARCHAR(100),
  study_name       VARCHAR(200) NOT NULL,
  performed_at     TIMESTAMPTZ NOT NULL,
  findings         TEXT,
  impression       TEXT,
  radiologist      VARCHAR(200),
  status           VARCHAR(20) DEFAULT 'final' CHECK (status IN ('preliminary','final'))
);

-- Pathology: histopathology and cytology reports
CREATE TABLE IF NOT EXISTS pathology_reports (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id       UUID REFERENCES users(id) ON DELETE CASCADE,
  doctor_id        UUID REFERENCES users(id) ON DELETE SET NULL,
  appointment_id   UUID REFERENCES appointments(id) ON DELETE SET NULL,
  facility_id      UUID REFERENCES facilities(id) ON DELETE SET NULL,
  accession_number VARCHAR(40),
  specimen         VARCHAR(200) NOT NULL,
  procedure        VARCHAR(200),
  collected_at     TIMESTAMPTZ NOT NULL,
  reported_at      TIMESTAMPTZ,
  gross            TEXT,
  microscopic      TEXT,
  diagnosis        TEXT NOT NULL,
  pathologist      VARCHAR(200),
  status           VARCHAR(20) DEFAULT 'final' CHECK (status IN ('pending','final'))
);

-- Epicrisis: the discharge summary written at the end of a hospital admission
CREATE TABLE IF NOT EXISTS discharge_summaries (
  id                     UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id             UUID REFERENCES users(id) ON DELETE CASCADE,
  doctor_id              UUID REFERENCES users(id) ON DELETE SET NULL,
  appointment_id         UUID UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
  facility_id            UUID REFERENCES facilities(id) ON DELETE SET NULL,
  department             VARCHAR(100),
  admitted_at            TIMESTAMPTZ NOT NULL,
  discharged_at          TIMESTAMPTZ NOT NULL,
  admission_reason       TEXT NOT NULL,
  final_diagnosis        TEXT NOT NULL,
  hospital_course        TEXT,
  procedures             TEXT,
  discharge_medications  TEXT,
  follow_up              TEXT,
  condition_at_discharge VARCHAR(50)
);

-- Medical reports: sick leave, fitness certificates, disability reports
CREATE TABLE IF NOT EXISTS medical_reports (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id     UUID REFERENCES users(id) ON DELETE CASCADE,
  doctor_id      UUID REFERENCES users(id) ON DELETE SET NULL,
  appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL,
  facility_id    UUID REFERENCES facilities(id) ON DELETE SET NULL,
  report_number  VARCHAR(40),
  report_type    VARCHAR(30) NOT NULL CHECK (report_type IN ('sick_leave','fitness','driving_licence','disability')),
  title          VARCHAR(200) NOT NULL,
  issued_at      TIMESTAMPTZ NOT NULL,
  start_date     DATE,
  end_date       DATE,
  days           SMALLINT,
  details        TEXT
);

-- National screening programmes (breast, cervical, colorectal, diabetes, BP, newborn)
CREATE TABLE IF NOT EXISTS screenings (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id     UUID REFERENCES users(id) ON DELETE CASCADE,
  doctor_id      UUID REFERENCES users(id) ON DELETE SET NULL,
  appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL,
  facility_id    UUID REFERENCES facilities(id) ON DELETE SET NULL,
  program        VARCHAR(30) NOT NULL CHECK (program IN ('breast','cervical','colorectal','diabetes','hypertension','newborn')),
  test_name      VARCHAR(200) NOT NULL,
  performed_at   TIMESTAMPTZ NOT NULL,
  result         VARCHAR(20) NOT NULL CHECK (result IN ('normal','abnormal','referred')),
  result_text    TEXT,
  next_due_date  DATE
);

CREATE INDEX IF NOT EXISTS idx_users_family_doctor     ON users(family_doctor_id);
CREATE INDEX IF NOT EXISTS idx_imaging_patient         ON imaging_studies(patient_id, performed_at);
CREATE INDEX IF NOT EXISTS idx_pathology_patient       ON pathology_reports(patient_id, collected_at);
CREATE INDEX IF NOT EXISTS idx_discharge_patient       ON discharge_summaries(patient_id, discharged_at);
CREATE INDEX IF NOT EXISTS idx_medical_reports_patient ON medical_reports(patient_id, issued_at);
CREATE INDEX IF NOT EXISTS idx_screenings_patient      ON screenings(patient_id, program, performed_at);

-- ─── Front-desk check-in by national ID ─────────────────────────────────────
-- Staff look a patient up by national ID and check them in; the check-in is a
-- visit (appointment row) at the checking facility, stamped with who and when.
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS checked_in_at TIMESTAMPTZ;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS checked_in_by UUID REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_appointments_checkin ON appointments(facility_id, checked_in_at) WHERE checked_in_at IS NOT NULL;

-- Refill requests: the doctor's decision (approve / reject) and why.
-- doctor_id is the doctor the request is routed to (prescriber, else the
-- patient's family physician at their PHC). decided_by is who acted on it.
ALTER TABLE refill_requests ADD COLUMN IF NOT EXISTS decided_at    TIMESTAMPTZ;
ALTER TABLE refill_requests ADD COLUMN IF NOT EXISTS decided_by    UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE refill_requests ADD COLUMN IF NOT EXISTS decision_note TEXT;
ALTER TABLE refill_requests ADD COLUMN IF NOT EXISTS extended_days SMALLINT;
CREATE INDEX IF NOT EXISTS idx_refill_requests_doctor  ON refill_requests(doctor_id, status, requested_at);
CREATE INDEX IF NOT EXISTS idx_refill_requests_patient ON refill_requests(patient_id, requested_at);

-- ─── Hospital (facility) staff accounts ─────────────────────────────────────
-- A facility_admin account belongs to one facility (hospital, PHC, clinic or
-- lab). It runs the facility's side of the national record: front-desk
-- check-in, visit lists, recording test results (labs, imaging) that every
-- other facility and the patient then see, and managing the facility's doctors.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('patient','doctor','nurse','admin','facility_admin','pharmacist')); -- pharmacist: see Pharmacies below

CREATE TABLE IF NOT EXISTS facility_staff (
  user_id     UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  facility_id UUID NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
  job_title   VARCHAR(100),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_facility_staff_facility ON facility_staff(facility_id);

-- Who entered a result into the record (a doctor or facility staff member)
ALTER TABLE lab_results     ADD COLUMN IF NOT EXISTS recorded_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE imaging_studies ADD COLUMN IF NOT EXISTS recorded_by UUID REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_lab_results_facility ON lab_results(facility_id, tested_at);

-- ─── Hospital files (medical record numbers) and the check-in ticket ─────────
-- The first time a patient registers at a facility, the registration desk
-- opens a file for them and gives them a medical record number (MRN) that is
-- unique within that facility (e.g. RAF-GTH-000123). Staff can find the
-- patient by that number on later visits. The national ID stays the key that
-- links the patient across every facility.
ALTER TABLE facilities ADD COLUMN IF NOT EXISTS mrn_seq INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS facility_patients (
  facility_id   UUID NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
  patient_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mrn           VARCHAR(30) NOT NULL,
  registered_at TIMESTAMPTZ DEFAULT NOW(),
  registered_by UUID REFERENCES users(id) ON DELETE SET NULL,
  PRIMARY KEY (facility_id, patient_id),
  UNIQUE (facility_id, mrn)
);
CREATE INDEX IF NOT EXISTS idx_facility_patients_patient ON facility_patients(patient_id);

-- Visit ticket: queue number for the doctor that day, and ER triage colour
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS queue_number SMALLINT;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS triage_level VARCHAR(10);
ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_triage_level_check;
ALTER TABLE appointments ADD CONSTRAINT appointments_triage_level_check CHECK (triage_level IN ('red','yellow','green'));

-- Backfill: everyone who has already been seen at a facility has a file there,
-- numbered in order of their first visit. Safe to re-run (only adds missing files).
INSERT INTO facility_patients (facility_id, patient_id, mrn, registered_at)
SELECT fv.facility_id, fv.patient_id,
       f.code || '-' || lpad((f.mrn_seq + row_number() OVER (PARTITION BY fv.facility_id ORDER BY fv.first_at, u.national_id))::text, 6, '0'),
       fv.first_at
FROM (
  SELECT COALESCE(a.facility_id, d.facility_id) AS facility_id, a.patient_id,
         MIN(COALESCE(a.checked_in_at, a.scheduled_at)) AS first_at
  FROM appointments a JOIN doctors d ON d.id = a.doctor_id
  WHERE COALESCE(a.facility_id, d.facility_id) IS NOT NULL AND a.status != 'cancelled'
    AND COALESCE(a.checked_in_at, a.scheduled_at) <= NOW()
  GROUP BY 1, 2
) fv
JOIN facilities f ON f.id = fv.facility_id
JOIN users u ON u.id = fv.patient_id AND u.role = 'patient'
WHERE NOT EXISTS (SELECT 1 FROM facility_patients fp WHERE fp.facility_id = fv.facility_id AND fp.patient_id = fv.patient_id);

UPDATE facilities f SET mrn_seq = GREATEST(f.mrn_seq, COALESCE(
  (SELECT MAX(substring(fp.mrn from '(\d+)$')::int) FROM facility_patients fp WHERE fp.facility_id = f.id), 0));

-- ─── Patient control over the record (e-Nabız style privacy) ────────────────
-- record_sharing: who may open the patient's record.
--   all_care  : family doctor, any doctor who has treated them, and the care
--               team at facilities where they have a visit (the default; the
--               rule the app has always used)
--   treating  : family doctor and doctors who have examined them; hospital
--               staff only while the patient has a visit there today
--   family    : family doctor only
--   none      : nobody; only emergency (break-glass) access
ALTER TABLE users ADD COLUMN IF NOT EXISTS record_sharing VARCHAR(20) NOT NULL DEFAULT 'all_care';
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_record_sharing_check;
ALTER TABLE users ADD CONSTRAINT users_record_sharing_check CHECK (record_sharing IN ('all_care','treating','family','none'));

-- Doctors the patient has blocked from their record (wins over every rule except emergency access)
CREATE TABLE IF NOT EXISTS record_blocks (
  patient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  doctor_id  UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (patient_id, doctor_id)
);

-- Emergency (break-glass) access: a clinician opens a record the patient has
-- restricted, gives a reason, and the patient is told. Lasts a few hours.
CREATE TABLE IF NOT EXISTS emergency_access (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  facility_id UUID REFERENCES facilities(id) ON DELETE SET NULL,
  reason      TEXT NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  expires_at  TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_emergency_access_patient ON emergency_access(patient_id, created_at);
CREATE INDEX IF NOT EXISTS idx_emergency_access_user    ON emergency_access(user_id, patient_id, expires_at);

-- Access log the patient can see: which patient a log entry is about
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS patient_id UUID REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_audit_logs_patient ON audit_logs(patient_id, created_at);
UPDATE audit_logs SET patient_id = resource_id
 WHERE patient_id IS NULL AND resource = 'patients' AND resource_id IN (SELECT id FROM users);
UPDATE audit_logs SET patient_id = (metadata->>'patientId')::uuid
 WHERE patient_id IS NULL AND metadata ? 'patientId' AND (metadata->>'patientId') ~ '^[0-9a-f-]{36}$'
   AND (metadata->>'patientId')::uuid IN (SELECT id FROM users);

-- "This wasn't me / I don't know this person": the patient reports an access
CREATE TABLE IF NOT EXISTS access_reports (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  audit_log_id UUID NOT NULL REFERENCES audit_logs(id) ON DELETE CASCADE,
  reason       TEXT NOT NULL,
  status       VARCHAR(20) NOT NULL DEFAULT 'received' CHECK (status IN ('received','reviewing','closed')),
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (audit_log_id)
);

-- ─── Family accounts: parents and guardians manage children's records ───────
-- A parent asks to link a child (national ID + date of birth). The link stays
-- pending until a registration desk checks the family documents (unified
-- national card / civil status ID) and verifies it. Access ends automatically
-- when the child turns 18.
CREATE TABLE IF NOT EXISTS guardian_links (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  guardian_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  child_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  relationship  VARCHAR(20) NOT NULL CHECK (relationship IN ('father','mother','legal_guardian')),
  status        VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','rejected','revoked')),
  requested_at  TIMESTAMPTZ DEFAULT NOW(),
  verified_at   TIMESTAMPTZ,
  verified_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_facility_id UUID REFERENCES facilities(id) ON DELETE SET NULL,
  note          TEXT,
  UNIQUE (guardian_id, child_id)
);
CREATE INDEX IF NOT EXISTS idx_guardian_links_child ON guardian_links(child_id);
CREATE INDEX IF NOT EXISTS idx_guardian_links_status ON guardian_links(status, requested_at);

-- ─── SMS one-time codes (sign-in by phone, and two-step sign-in) ─────────────
ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE IF NOT EXISTS otp_codes (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose     VARCHAR(20) NOT NULL CHECK (purpose IN ('login','two_factor')),
  code_hash   TEXT NOT NULL,
  attempts    SMALLINT NOT NULL DEFAULT 0,
  remember_me BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_otp_codes_user ON otp_codes(user_id, created_at);

-- ─── Standard codes: LOINC for lab tests, WHO ATC for medicines ─────────────
-- Filled automatically from the name when it matches the catalogue in
-- src/lib/codes (scripts/backfill-codes.js does existing rows).
ALTER TABLE lab_results              ADD COLUMN IF NOT EXISTS loinc_code VARCHAR(20);
ALTER TABLE medications              ADD COLUMN IF NOT EXISTS atc_code   VARCHAR(10);
ALTER TABLE prescription_medications ADD COLUMN IF NOT EXISTS atc_code   VARCHAR(10);
CREATE INDEX IF NOT EXISTS idx_lab_results_loinc ON lab_results(patient_id, loinc_code);

-- Vaccinations recorded by a clinician: who entered them, and the appointment
ALTER TABLE vaccinations ADD COLUMN IF NOT EXISTS recorded_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE vaccinations ADD COLUMN IF NOT EXISTS appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL;
-- Pathology reports entered from a facility's system
ALTER TABLE pathology_reports ADD COLUMN IF NOT EXISTS recorded_by UUID REFERENCES users(id) ON DELETE SET NULL;
-- Who wrote a discharge summary / medical report is doctor_id (already there)

-- ─── Pharmacies: dispensing e-prescriptions against the national record ─────
ALTER TABLE facilities DROP CONSTRAINT IF EXISTS facilities_type_check;
ALTER TABLE facilities ADD CONSTRAINT facilities_type_check CHECK (type IN ('hospital','clinic','primary_care','lab','pharmacy'));
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('patient','doctor','nurse','admin','facility_admin','pharmacist'));
-- Pharmacists are attached to their pharmacy through facility_staff, like hospital accounts.

-- Short prescription code printed on the prescription next to the QR (e-Nabız "reçete kodu")
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS rx_code VARCHAR(12);
UPDATE prescriptions SET rx_code = upper(substr(md5(id::text), 1, 8)) WHERE rx_code IS NULL;
ALTER TABLE prescriptions ALTER COLUMN rx_code SET DEFAULT upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
CREATE UNIQUE INDEX IF NOT EXISTS idx_prescriptions_rx_code ON prescriptions(rx_code);
ALTER TABLE prescriptions DROP CONSTRAINT IF EXISTS prescriptions_status_check;
ALTER TABLE prescriptions ADD CONSTRAINT prescriptions_status_check CHECK (status IN ('active','partially_dispensed','dispensed','expired','cancelled'));
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS dispensed_at TIMESTAMPTZ;

-- One row per medicine handed over (a line can be dispensed in parts)
CREATE TABLE IF NOT EXISTS dispensations (
  id                          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  prescription_id             UUID NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
  prescription_medication_id  UUID NOT NULL REFERENCES prescription_medications(id) ON DELETE CASCADE,
  facility_id                 UUID REFERENCES facilities(id) ON DELETE SET NULL,
  pharmacist_id               UUID REFERENCES users(id) ON DELETE SET NULL,
  quantity                    SMALLINT NOT NULL CHECK (quantity > 0),
  product                     VARCHAR(200),   -- brand / generic actually given
  batch_number                VARCHAR(100),
  note                        TEXT,
  dispensed_at                TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_dispensations_rx       ON dispensations(prescription_id);
CREATE INDEX IF NOT EXISTS idx_dispensations_facility ON dispensations(facility_id, dispensed_at);

-- ─── FHIR API clients: hospital information systems that send records in ────
-- Each facility creates API keys in the hospital view (Integrations). Only a
-- SHA-256 hash of the key is stored; the key is shown once.
CREATE TABLE IF NOT EXISTS fhir_clients (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  facility_id  UUID NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
  name         VARCHAR(120) NOT NULL,
  key_prefix   VARCHAR(16) NOT NULL,
  key_hash     TEXT NOT NULL UNIQUE,
  scopes       TEXT[] NOT NULL DEFAULT ARRAY['read','write'],
  created_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  last_used_at TIMESTAMPTZ,
  revoked_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_fhir_clients_facility ON fhir_clients(facility_id);
-- Records that arrived through the API remember the client (for audit and de-duplication)
ALTER TABLE lab_results  ADD COLUMN IF NOT EXISTS source_client_id UUID REFERENCES fhir_clients(id) ON DELETE SET NULL;
ALTER TABLE diagnoses    ADD COLUMN IF NOT EXISTS source_client_id UUID REFERENCES fhir_clients(id) ON DELETE SET NULL;
ALTER TABLE vaccinations ADD COLUMN IF NOT EXISTS source_client_id UUID REFERENCES fhir_clients(id) ON DELETE SET NULL;
ALTER TABLE allergies    ADD COLUMN IF NOT EXISTS source_client_id UUID REFERENCES fhir_clients(id) ON DELETE SET NULL;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS source_client_id UUID REFERENCES fhir_clients(id) ON DELETE SET NULL;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS external_id VARCHAR(100);

-- ─── Patient control (modelled on e-Nabız "Paylaşımlarım" and "Güvenlik Ayarları") ───
-- Share part of my record by link: chosen categories and date range, for a few days
-- (temporary) or until I stop it (ongoing). Only a SHA-256 hash of the link token is kept.
CREATE TABLE IF NOT EXISTS record_shares (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_by        UUID REFERENCES users(id) ON DELETE SET NULL,   -- a parent sharing a child's record
  token_hash        TEXT NOT NULL UNIQUE,
  recipient_label   VARCHAR(120),
  recipient_user_id UUID REFERENCES users(id) ON DELETE CASCADE,   -- shared with one eHealth account holder
  categories        TEXT[] NOT NULL,
  data_from         DATE,
  data_to           DATE,
  mode              VARCHAR(12) NOT NULL CHECK (mode IN ('temporary','ongoing')),
  expires_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  revoked_at        TIMESTAMPTZ,
  view_count        INTEGER NOT NULL DEFAULT 0,
  last_viewed_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_record_shares_patient   ON record_shares(patient_id, created_at);
CREATE INDEX IF NOT EXISTS idx_record_shares_recipient ON record_shares(recipient_user_id);

-- Sections that need an SMS code before they open (e-Nabız asks for one before visits)
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_sections TEXT[] NOT NULL DEFAULT '{}';
-- Show my name as initials with asterisks on waiting-room screens
ALTER TABLE users ADD COLUMN IF NOT EXISTS hide_name_on_screens BOOLEAN NOT NULL DEFAULT FALSE;
-- active | deactivated (sign in again with an SMS code to come back) | closed (reopened only at a registration desk)
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_status VARCHAR(12) NOT NULL DEFAULT 'active';
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_account_status_check;
ALTER TABLE users ADD CONSTRAINT users_account_status_check CHECK (account_status IN ('active','deactivated','closed'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_status_changed_at TIMESTAMPTZ;

ALTER TABLE otp_codes DROP CONSTRAINT IF EXISTS otp_codes_purpose_check;
ALTER TABLE otp_codes ADD CONSTRAINT otp_codes_purpose_check CHECK (purpose IN ('login','two_factor','unlock','account'));
-- "Log out from all devices": sessions signed before this time stop working
ALTER TABLE users ADD COLUMN IF NOT EXISTS sessions_valid_after TIMESTAMPTZ;

-- ─── Records and self-care (modelled on e-Nabız) ─────────────────────────────
-- Things the patient adds themselves. Clinicians see them marked "added by the patient".
CREATE TABLE IF NOT EXISTS emergency_notes (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject     VARCHAR(120) NOT NULL,
  body        TEXT NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_emergency_notes_patient ON emergency_notes(patient_id);

CREATE TABLE IF NOT EXISTS patient_documents (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  uploaded_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  title        VARCHAR(160) NOT NULL,
  kind         VARCHAR(30) NOT NULL DEFAULT 'other' CHECK (kind IN ('lab','imaging','report','prescription','letter','other')),
  document_date DATE,
  file_url     TEXT NOT NULL,
  file_type    VARCHAR(60) NOT NULL,
  note         TEXT,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_patient_documents_patient ON patient_documents(patient_id, created_at);

-- Medicines the patient takes that no doctor prescribed in the system (pharmacy, herbal, abroad)
ALTER TABLE medications ADD COLUMN IF NOT EXISTS self_reported BOOLEAN NOT NULL DEFAULT FALSE;

-- Medication reminders and the doses the patient marks as taken
CREATE TABLE IF NOT EXISTS medication_reminders (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  medication_id UUID REFERENCES medications(id) ON DELETE SET NULL,
  medicine      VARCHAR(200) NOT NULL,
  dose          VARCHAR(100),
  times         TEXT[] NOT NULL,             -- 'HH:MM' local times
  start_date    DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date      DATE,
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_med_reminders_patient ON medication_reminders(patient_id, active);
CREATE TABLE IF NOT EXISTS medication_doses (
  reminder_id UUID NOT NULL REFERENCES medication_reminders(id) ON DELETE CASCADE,
  dose_date   DATE NOT NULL,
  dose_time   VARCHAR(5) NOT NULL,
  taken_at    TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (reminder_id, dose_date, dose_time)
);

-- Side-effect diary: what the patient noticed with a medicine
CREATE TABLE IF NOT EXISTS medication_side_effects (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  medicine    VARCHAR(200) NOT NULL,
  effect      VARCHAR(200) NOT NULL,
  severity    VARCHAR(12) NOT NULL DEFAULT 'mild' CHECK (severity IN ('mild','moderate','severe')),
  started_on  DATE NOT NULL,
  ended_on    DATE,
  note        TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_med_side_effects_patient ON medication_side_effects(patient_id, started_on);

-- Appointments booked outside eHealth (a private doctor, another city), and my notes for a visit
CREATE TABLE IF NOT EXISTS personal_appointments (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scheduled_at  TIMESTAMPTZ NOT NULL,
  place         VARCHAR(160) NOT NULL,
  clinic        VARCHAR(120),
  doctor_name   VARCHAR(120),
  note          TEXT,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_personal_appts_patient ON personal_appointments(patient_id, scheduled_at);
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS patient_note TEXT;

-- Pages the patient pinned (e-Nabız "Favorilerim")
ALTER TABLE users ADD COLUMN IF NOT EXISTS favorite_pages TEXT[] NOT NULL DEFAULT '{}';
-- Allergies the patient added themselves (not confirmed by a clinician)
ALTER TABLE allergies ADD COLUMN IF NOT EXISTS self_reported BOOLEAN NOT NULL DEFAULT FALSE;

-- Home measurements a parent records for a child (weight and height), shown on the growth chart
CREATE TABLE IF NOT EXISTS growth_measurements (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  measured_on DATE NOT NULL,
  weight_kg   NUMERIC(5,2) CHECK (weight_kg IS NULL OR (weight_kg > 0 AND weight_kg < 200)),
  height_cm   NUMERIC(5,1) CHECK (height_cm IS NULL OR (height_cm > 20 AND height_cm < 250)),
  note        TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  CHECK (weight_kg IS NOT NULL OR height_cm IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_growth_measurements_patient ON growth_measurements(patient_id, measured_on);

-- ═══ Public health and hospitals (from e-Nabız) ═══════════════════════════════
-- Organ, bone marrow and blood donation declarations (one row per kind; withdrawing keeps the history)
CREATE TABLE IF NOT EXISTS donation_declarations (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind            VARCHAR(12) NOT NULL CHECK (kind IN ('organ','bone_marrow','blood')),
  organs          TEXT[] NOT NULL DEFAULT '{}',   -- organ donation: which organs and tissues
  family_informed BOOLEAN NOT NULL DEFAULT FALSE,
  note            TEXT,
  declared_at     TIMESTAMPTZ DEFAULT NOW(),
  withdrawn_at    TIMESTAMPTZ,
  UNIQUE (patient_id, kind)
);

-- Adverse drug reaction reports sent to the national pharmacovigilance centre
CREATE TABLE IF NOT EXISTS adr_reports (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  reference      VARCHAR(20) UNIQUE NOT NULL,
  patient_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reporter_id    UUID REFERENCES users(id) ON DELETE SET NULL,
  side_effect_id UUID REFERENCES medication_side_effects(id) ON DELETE SET NULL,
  medicine       VARCHAR(200) NOT NULL,
  reaction       VARCHAR(300) NOT NULL,
  severity       VARCHAR(12) NOT NULL CHECK (severity IN ('mild','moderate','severe')),
  serious        BOOLEAN NOT NULL DEFAULT FALSE,   -- hospital stay, disability, life-threatening
  started_on     DATE NOT NULL,
  outcome        VARCHAR(16) NOT NULL DEFAULT 'unknown' CHECK (outcome IN ('recovered','recovering','not_recovered','unknown')),
  details        TEXT,
  status         VARCHAR(16) NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','under_review','closed')),
  created_at     TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_adr_reports_patient ON adr_reports(patient_id, created_at);

-- Relatives who get condition updates while the patient is in hospital (ICU and wards)
CREATE TABLE IF NOT EXISTS relative_contacts (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contact_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  relationship    VARCHAR(40) NOT NULL,
  added_by        UUID REFERENCES users(id) ON DELETE SET NULL,
  facility_id     UUID REFERENCES facilities(id) ON DELETE SET NULL,  -- set when a hospital added the contact
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (patient_id, contact_user_id)
);
CREATE INDEX IF NOT EXISTS idx_relative_contacts_contact ON relative_contacts(contact_user_id);
CREATE TABLE IF NOT EXISTS relative_updates (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  facility_id UUID REFERENCES facilities(id) ON DELETE SET NULL,
  author_id   UUID REFERENCES users(id) ON DELETE SET NULL,
  condition   VARCHAR(12) NOT NULL CHECK (condition IN ('stable','improving','serious','critical','discharged')),
  unit        VARCHAR(80),
  message     TEXT NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_relative_updates_patient ON relative_updates(patient_id, created_at);

-- Star rating for a finished visit (one per visit)
CREATE TABLE IF NOT EXISTS visit_ratings (
  appointment_id UUID PRIMARY KEY REFERENCES appointments(id) ON DELETE CASCADE,
  patient_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  facility_id    UUID REFERENCES facilities(id) ON DELETE SET NULL,
  stars          SMALLINT NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment        TEXT,
  created_at     TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_visit_ratings_facility ON visit_ratings(facility_id, created_at);

-- Complaints, suggestions and thanks to the Ministry of Health
CREATE TABLE IF NOT EXISTS ministry_feedback (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  reference   VARCHAR(20) UNIQUE NOT NULL,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        VARCHAR(12) NOT NULL CHECK (kind IN ('complaint','suggestion','thanks')),
  facility_id UUID REFERENCES facilities(id) ON DELETE SET NULL,
  subject     VARCHAR(160) NOT NULL,
  body        TEXT NOT NULL,
  status      VARCHAR(12) NOT NULL DEFAULT 'received' CHECK (status IN ('received','in_review','answered')),
  answer      TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ministry_feedback_user ON ministry_feedback(user_id, created_at);

-- Medical devices and implants (pacemaker, stent, joint, insulin pump …)
CREATE TABLE IF NOT EXISTS medical_devices (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_type   VARCHAR(120) NOT NULL,
  body_site     VARCHAR(120),
  implanted_at  DATE,
  removed_at    DATE,
  manufacturer  VARCHAR(120),
  model         VARCHAR(120),
  serial_number VARCHAR(80),
  mri_safety    VARCHAR(12) NOT NULL DEFAULT 'unknown' CHECK (mri_safety IN ('safe','conditional','unsafe','unknown')),
  facility_id   UUID REFERENCES facilities(id) ON DELETE SET NULL,
  doctor_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  notes         TEXT,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_medical_devices_patient ON medical_devices(patient_id);

-- Glasses and contact lens prescriptions
CREATE TABLE IF NOT EXISTS optical_prescriptions (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  doctor_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  facility_id   UUID REFERENCES facilities(id) ON DELETE SET NULL,
  prescribed_at DATE NOT NULL DEFAULT CURRENT_DATE,
  lens_type     VARCHAR(10) NOT NULL DEFAULT 'glasses' CHECK (lens_type IN ('glasses','contact')),
  re_sph NUMERIC(4,2), re_cyl NUMERIC(4,2), re_axis SMALLINT CHECK (re_axis IS NULL OR re_axis BETWEEN 0 AND 180),
  le_sph NUMERIC(4,2), le_cyl NUMERIC(4,2), le_axis SMALLINT CHECK (le_axis IS NULL OR le_axis BETWEEN 0 AND 180),
  add_power     NUMERIC(3,2),
  pd_mm         NUMERIC(4,1),
  notes         TEXT
);
CREATE INDEX IF NOT EXISTS idx_optical_prescriptions_patient ON optical_prescriptions(patient_id, prescribed_at);

-- Hajj and Umrah fitness certificates are medical reports too
ALTER TABLE medical_reports DROP CONSTRAINT IF EXISTS medical_reports_report_type_check;
ALTER TABLE medical_reports ADD CONSTRAINT medical_reports_report_type_check CHECK (report_type IN ('sick_leave','fitness','driving_licence','disability','hajj'));

-- A patient applies for a medical report (driving licence, Hajj, disability, fitness) at a facility
CREATE TABLE IF NOT EXISTS report_requests (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  patient_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  facility_id  UUID NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
  report_type  VARCHAR(30) NOT NULL CHECK (report_type IN ('fitness','driving_licence','disability','hajj')),
  reason       TEXT,
  status       VARCHAR(12) NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','scheduled','issued','declined','cancelled')),
  scheduled_at TIMESTAMPTZ,
  staff_note   TEXT,
  report_id    UUID REFERENCES medical_reports(id) ON DELETE SET NULL,
  handled_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_report_requests_facility ON report_requests(facility_id, status);
CREATE INDEX IF NOT EXISTS idx_report_requests_patient ON report_requests(patient_id);

-- Pharmacies on night and holiday duty
CREATE TABLE IF NOT EXISTS pharmacy_duty (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  facility_id UUID NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
  duty_date   DATE NOT NULL,
  starts_at   TIME NOT NULL DEFAULT '18:00',
  ends_at     TIME NOT NULL DEFAULT '08:00',   -- next morning when earlier than starts_at
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (facility_id, duty_date)
);
CREATE INDEX IF NOT EXISTS idx_pharmacy_duty_date ON pharmacy_duty(duty_date);
