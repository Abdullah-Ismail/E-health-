# eHealth Platform

A full-stack e-health patient portal inspired by Turkey's e-Nabız, built with Next.js 14, TypeScript, PostgreSQL, FHIR R4, and Claude AI. **Every feature is wired end-to-end** — real database, real APIs, real-time messaging, PDFs, charts, and maps.

---

## Features

- **Auth & onboarding** — 3-step registration (personal → contact → health profile), login with rate limiting (5 attempts / 15 min / IP) and "remember me" (30-day JWT), role-aware middleware with `?redirect=` return, FHIR Patient auto-creation, welcome SMS
- **Health records** — diagnoses (status filters, expandable notes), lab results (color-coded, trend charts for recurring tests, AI explainer), medications (refill requests → doctor notification), allergies (banner + add form), vitals (trend arrows, per-metric charts, auto-BMI)
- **Appointments** — 5-step booking wizard (specialty → doctor → live 30-min slots → details → confirm), cancellation with 2-hour rule, 24-hour SMS/in-app reminders, post-visit doctor reviews with rating recalc
- **Doctor search** — filter by specialty / name / visit type, live next-available-slot, full profiles with schedule and patient reviews
- **Prescriptions** — auto-expiry, QR codes, PDF download (pdfmake), send-to-pharmacy with simulated webhook, AI drug-interaction checker
- **Vaccinations** — immunization history, due-soon banner, official PDF certificate
- **AI Health Assistant** — Claude (`claude-opus-4-8`) with the patient's real health context in the system prompt, token-streamed responses, persistent chat history, structured symptom-checker (JSON schema outputs), lab explainer, interaction checker — all rate-limited (20/hr/user) and gracefully degraded without an API key
- **Messaging** — doctor–patient chat with Server-Sent Events real-time delivery, image/PDF attachments (5MB), unread badges (30s poll)
- **Billing** — insurance claims (submit + validation), Stripe copay payments (PaymentIntents + Elements), saved cards with primary selection, PDF invoices, webhook + client-side confirmation
- **Notifications** — full CRUD, per-type preferences honored by the `createNotification` trigger, bell badge (60s poll)
- **Nearby care** — Leaflet + OpenStreetMap, 22 seeded Amman locations, Haversine radius queries, geolocation, colored markers by type, directions links
- **Video consults** — Twilio Video rooms per appointment (30-min join window, ownership checks), local preview, PiP, mic/cam toggles, screen share
- **Security** — zod validation on every body, per-patient data ownership checks, doctor access only via appointment relationship, audit logging on every sensitive route

---

## Tech stack

| Layer     | Technology                            |
|-----------|---------------------------------------|
| Frontend  | Next.js 14 (App Router), TypeScript   |
| Styling   | Tailwind CSS                          |
| Charts    | Recharts                              |
| Maps      | Leaflet + react-leaflet (OSM tiles)   |
| Backend   | Next.js API Routes                    |
| Database  | PostgreSQL (`pg`)                     |
| Auth      | JWT (httpOnly cookie) + bcrypt        |
| AI        | Anthropic Claude (`claude-opus-4-8`)  |
| FHIR      | HAPI FHIR R4 (optional)               |
| SMS/Video | Twilio (optional, graceful fallback)  |
| Payments  | Stripe (optional, graceful fallback)  |
| PDFs      | pdfmake (server-side)                 |

---

## Getting started

### 1. Prerequisites

- Node.js 18+
- PostgreSQL 14+

### 2. Install

```bash
cd ehealth-app
npm install
```

### 3. Configure environment

```bash
cp .env.example .env
```

Required to run:
- `DATABASE_URL` — PostgreSQL connection string
- `JWT_SECRET` — long random string (`openssl rand -base64 32`)

Optional (features degrade gracefully without them):
- `ANTHROPIC_API_KEY` — enables the AI assistant (console.anthropic.com)
- `TWILIO_*` — enables SMS + video calls (API key SID/secret from twilio.com/console/video/api-keys)
- `STRIPE_*` — enables card payments
- `FHIR_BASE_URL` — enables FHIR Patient creation on registration

### 4. Set up the database

```bash
createdb ehealth        # or: psql -U postgres -c "CREATE DATABASE ehealth;"
npm run db:migrate      # applies src/lib/db/schema.sql
npm run db:seed         # full demo dataset (idempotent — truncates first)
```

Demo accounts after seeding (password `password123` for all):
- **Patient:** `sara@example.com` — full records, appointments, prescriptions, claims, messages
- **Doctors:** `dr.hassan@example.com`, `dr.khalil@example.com`, `dr.mansour@example.com`

### 5. Start

```bash
npm run dev     # http://localhost:3000
```

`npm run build && npm start` for production mode.

### (Optional) HAPI FHIR server

```bash
docker run -p 8080:8080 hapiproject/hapi:latest
```

---

## Project structure

```
src/
├── app/
│   ├── login/ · register/            # Auth pages (register = 3-step wizard)
│   ├── dashboard/
│   │   ├── page.tsx                  # Overview (live stats, next appointment)
│   │   ├── records/ · vaccinations/  # Health records + charts, immunizations
│   │   ├── appointments/ · doctors/  # Booking wizard, doctor search
│   │   ├── prescriptions/ · billing/ # e-Rx w/ QR + PDFs, claims + Stripe
│   │   ├── chat/ · assistant/        # SSE messaging, streaming AI chat
│   │   ├── notifications/ · map/     # Notification center, Leaflet map
│   │   ├── video/                    # Twilio Video room
│   │   └── settings/                 # Profile, password, avatar
│   └── api/
│       ├── auth/ · user/             # login/register/logout, profile/password/avatar
│       ├── health-records/           # diagnoses, labs, medications(+refill), allergies, vitals, vaccinations(+certificate)
│       ├── appointments/ · doctors/  # booking, cancel, slots, search, reviews
│       ├── prescriptions/            # list, detail, pdf, send-to-pharmacy
│       ├── assistant/                # streaming chat, history, symptom-check, explain-lab, interactions
│       ├── messages/ · upload/       # conversations, thread, SSE stream, unread, file upload
│       ├── billing/                  # claims, pay, webhook, cards, invoice
│       ├── notifications/ · map/     # CRUD + preferences, Haversine places
│       └── video/token/              # Twilio Video access tokens
├── components/                       # Sidebar (badges), CareMap (Leaflet)
├── lib/
│   ├── auth/ · db/ · fhir/           # Sessions, pool + schema.sql, FHIR client
│   ├── validation.ts                 # zod schemas for every API body
│   ├── audit.ts · rate-limit.ts      # logAudit(), in-memory limiter
│   ├── notifications.ts · sse.ts     # createNotification() + SSE hub
│   ├── sms.ts · stripe.ts · pdf.ts   # Twilio, Stripe, pdfmake helpers
│   ├── appointments.ts               # slot calculation
│   └── patient-context.ts            # AI system-prompt builder
├── types/index.ts
└── middleware.ts                     # JWT verify (jose), redirects, role gates
```

---

## Production notes

- **Rate limiting & SSE** use in-memory stores — swap for Redis/Upstash when running more than one instance.
- **Stripe webhook** (`/api/billing/webhook`) needs `STRIPE_WEBHOOK_SECRET`; locally the client-side `/api/billing/pay/confirm` fallback marks claims paid after verifying the PaymentIntent with Stripe.
- **File uploads** land in `public/uploads` and `public/avatars` — use object storage (S3 etc.) in production.
- Remaining hardening: CSP headers, encryption at rest, pen-testing.

## License

MIT — build freely, contribute back.

## Simulated town: shared records across facilities

`npm run db:seed-town` (after `db:migrate` and `db:seed`) builds the fictional town of
**Al-Rafidain, Babil**: 3 hospitals, 2 primary health care centers, 2 private clinics and a
public lab, 16 town doctors, 100 residents in households, and about three years of visits.
Every visit, diagnosis, medication, lab, vital and vaccination records the facility it came
from, so a patient's history follows them from clinic to hospital and back.

- Re-runnable: it deletes only what a previous run created (`@town.ehealth.iq` accounts).
- Demo doctors are placed in the town: Dr. Mansour (Hay Al-Jamiaa PHC), Dr. Hassan
  (Al-Nour Polyclinic), Dr. Khalil (Al-Rafidain General Hospital). Sara gets an ER visit.
- Town doctor logins: `dr.<first>.<last>@town.ehealth.iq` / `password123`
  (e.g. `dr.ali.jubouri@town.ehealth.iq`, ER at the general hospital). The script prints all of them.
- Doctor portal: patient charts show a cross-facility visit timeline and a facility tag on
  every record; **Town health network** (`/doctor/town`) shows the map, facility activity
  and patient journeys between facilities.
- Access rule (`src/lib/doctor.ts`): a doctor can open a chart if they share an appointment
  with the patient **or** the patient has a visit at the doctor's facility. Once open, the
  chart shows the whole record from every facility.

## Hospital view (facility system accounts)

A third portal next to the patient portal and the doctor dashboard: the hospital's own
system view at `/hospital`, for accounts with role `facility_admin` (table `facility_staff`
ties each account to one facility).

- **Overview**: today's visits, check-ins and emergencies; visits, patients, admissions and
  results recorded over 30 days / 90 days / 12 months; visits chart by encounter type;
  departments; top diagnoses; how many patients arrived with records from other facilities.
- **Registration desk** (`/hospital/check-in`), modelled on a public hospital's
  registration counter (and Turkey's e-Nabız / hospital "patient admission" desk):
  1. *Find patient* by national ID, hospital file number (MRN) or first + family name.
     Name results show only the last 4 digits of the ID.
  2. *Check the card*: the clerk types the national ID from the card (or the file number
     from the hospital card). Nothing opens without it.
  3. *Hospital file*: on the first visit a file number is opened (`RAF-GTH-000123`);
     later visits reuse it.
  4. *Clinic or ER*: the clerk types what the patient asks for ("eye doctor", "ear pain",
     "عيني") and the app suggests the clinic (`src/lib/departments.ts`); the least busy
     doctor there is preselected. Emergencies get a triage colour (red / yellow / green).
  5. *Ticket*: printable visit ticket with the queue number for that doctor today. The
     patient appears in the doctor's "Today" list with their number.
- **Visits**: everyone booked or checked in on any day.
- **Patients & results**: the patient's whole national record (every facility, tagged), and
  forms to **record lab results and imaging reports**. Saved results carry the hospital as
  their source, show up in the patient's portal (with a notification) and at every other
  facility that treats the patient.
- **Doctors**: workload per doctor, add a doctor (creates their login with a one-time
  temporary password), activate / deactivate.
- Access rule (`src/lib/facility.ts`): the same care-relationship rule as for doctors. The
  patient must have a visit at the facility (or a family physician there); a national-ID
  lookup alone shows identity only. Every lookup, chart view and recorded result is audited.
- Seeded logins (`npm run db:seed-town`, password `password123`):
  `admin.gth@town.ehealth.iq` (Al-Rafidain General Teaching Hospital),
  `admin.mch@town.ehealth.iq` (Ibn Sina Maternity & Children),
  `admin.shf@town.ehealth.iq` (Al-Shifa Private Hospital). The hospitals also have
  Eye, ENT, Dermatology, Urology, Neurology and Cardiology clinic doctors.
- Everyone already seen at a facility gets a file number there when the schema is applied
  (numbered in order of first visit), so existing databases work after `npm run db:migrate`.
- Run `npm run db:migrate` (or `db:seed-town`, which applies the schema) once to add the
  new role, table and columns to an existing database.

## Patient privacy: who can see my record, and who opened it

Modelled on e-Nabız's privacy settings and access details log.

- **Who can see my record** (`/dashboard/privacy`): the patient picks one of four levels
  (`users.record_sharing`, rules in `src/lib/consent.ts`):
  *My care team* (default, the rule above), *Only doctors who examined me* (hospital staff
  only on the day of a visit), *Only my family doctor*, or *Nobody*. They can also **block a
  specific doctor** (not their family doctor). Results are still saved to the record whatever
  they choose; the setting only controls who can read it.
- **Emergency access (break-glass)**: when a record is restricted, a doctor with a care
  relationship (or a hospital with an emergency room) can still open it for 4 hours by giving
  a reason. It goes into the access log with the reason and the patient is notified at once.
- **Who opened my record** (`/dashboard/access-log`): every chart view, lookup, check-in and
  record written by someone else, with who, role, facility and time, filterable by date.
  Each entry has a **Report** button (stored in `access_reports` for the ministry's data
  protection team; a review screen for them is a next step).
- `logAudit()` stores the patient each entry is about (`audit_logs.patient_id`); pass
  `{ patientId }` in the metadata for any new route that touches a patient.

### Sharing, protected sections and account control

Modelled on e-Nabız's *Paylaşımlarım* (sharing) and *Güvenlik Ayarları* (security settings). Checked by `scripts/e2e/patient-control.mjs`.

- **Sharing** (`/dashboard/sharing`, `src/lib/sharing.ts`): the patient picks categories (visits,
  tests, prescriptions, allergies …), an optional date range, and *temporary* (1, 3, 7 or 30 days)
  or *ongoing* (until stopped). Either a link anyone can open (`/share/<token>`, only a SHA-256
  hash is stored, so it is shown once) or a share with one eHealth account holder by national ID
  (appears under their *Shared with me*, opens only when they are signed in). Each opening is
  counted and written to the patient's access log; the patient can stop a share at any time.
- **Protected sections** (`src/lib/section-lock.ts`): the patient can ask for an SMS code before
  visits, diseases, tests, reports, radiology, pathology, discharge summaries or screening open.
  One code opens them for 15 minutes in that browser (`ehealth_unlock` cookie); the pages and
  their APIs (HTTP 423) both check. For a parent viewing a child, the code goes to the parent.
- **Hide my name on waiting-room screens**: the new hospital page `/hospital/screen` (for a TV in
  the hall) shows ticket, clinic and "Sara A.", or "S*** A***" for patients who chose to hide it.
- **Log out from all devices** (Settings): ends every other session (`users.sessions_valid_after`).
  The access log also shows the IP address of each entry.
- **Deactivate / close the account** (Settings, needs an SMS code): both make the record count as
  sharing level *Nobody* (emergency access only) and sign the patient out. A deactivated account
  comes back when the patient signs in with an SMS code; a closed one ends all shares and can only
  be reopened at a registration desk after the clerk types the number from the ID card. Hospitals
  keep adding results either way, because the national record is kept.

### Looking after myself: records and self-care

Modelled on e-Nabız's self-care pages, adapted for Iraq. Checked by `scripts/e2e/self-care.mjs`.
Everything a patient (or a parent for a child) writes is shown to doctors under *Written by the
patient* and labelled as not checked by a clinician (`src/lib/self-records.ts`, `/api/self/<kind>`).

- **Follow-up plan** (`/dashboard/follow-up`, `src/lib/follow-up.ts`): for diabetes, high blood
  pressure, high cholesterol, chronic kidney disease and asthma, the usual checks (HbA1c, blood
  pressure, LDL, kidney function, weight, doctor's review), when each was last done and whether it
  is due, worked out from labs, vitals and visits. Intervals are common guideline defaults; the
  page says the doctor's plan wins.
- **My medicines** (`/dashboard/medicines`): reminders with times of day and today's doses to tick
  off (also on Home), a side-effect diary, and medicines nobody prescribed in the system (flagged
  `self_reported`).
- **My documents** (`/dashboard/documents`): upload outside results, letters and images (PNG, JPG,
  GIF, WebP, PDF). Uploads are saved under `public/uploads` with random names, as before; use
  object storage with signed links in production.
- **Emergency notes** (on the Emergency page): short notes for emergency staff, e.g. "has a pacemaker".
- **Appointments booked elsewhere** and **a note for an upcoming visit** (Appointments page).
- **Child growth** (`/dashboard/growth`, `src/lib/growth.ts`): weight- and length/height-for-age
  percentiles against the WHO Child Growth Standards (0 to 5 years, LMS method; tables in
  `src/lib/growth-data.ts` from the WHO standards via the open pygrowup tables). Uses clinic
  vitals and measurements a parent adds at home. The town seed now grows children over their
  3 years of history.
- **Health calculators** (`/dashboard/calculators`, `src/lib/risk.ts`): BMI, and a 10-year heart and
  stroke risk from the Framingham 2008 model that uses BMI instead of cholesterol, filled in from
  the latest vitals. Labelled as an estimate, not validated for Iraq.
- **Tests by test**: `/dashboard/tests?view=by-test` groups every result of the same test with a
  small trend line (the full trend charts are still under *Vitals & allergies*).
- **Favorites and page search**: a star in the header pins the current page to the top of the menu
  (`users.favorite_pages`, up to 12); *Find a page* in the header jumps to any portal page by name.

### Public health and hospital services

Also from e-Nabız, adapted for Iraq. Checked by `scripts/e2e/public-health.mjs`; shared code in
`src/lib/public-health.ts` (labels for the browser in `public-health-shared.ts`) and `src/lib/relatives.ts`.

- **Donation** (`/dashboard/donation`): organ and tissue (choose organs), bone marrow and blood donor
  declarations, adults only and never by a parent for a child. Shown on the emergency card and the
  doctor and hospital charts. Withdrawing keeps the history.
- **Report a side effect to the Ministry**: from the side-effect diary, one click sends it to the
  national pharmacovigilance centre (`adr_reports`, reference `ADR-YYYY-XXXXXX`).
- **Relatives in hospital** (`/dashboard/relatives`): the patient (or the hospital, at
  `/hospital/patients/<id>`) chooses up to 5 account holders. Ward or ICU staff post a condition and
  a short message; relatives get a notification and see only those updates, never the record.
- **Visit ratings**: 1 to 5 stars with a comment on each finished visit (changeable for 30 days);
  the hospital overview shows the average and the latest comments.
- **Tell the Ministry** (`/dashboard/feedback`): complaints, ideas and thanks with a reference number.
  Answers will come from the Ministry module (issue #20).
- **Apply for a medical report** (`/dashboard/report-requests`): driving licence, Hajj and Umrah
  fitness (new report type), disability or fitness. The facility books the examination at
  `/hospital/report-requests` and marks it issued once a doctor has written the report.
- **Devices & glasses** (`/dashboard/devices`): implants with MRI safety, and glasses and contact lens
  prescriptions, written by doctors from the chart. Implants also show on the emergency card.
- **Pharmacies on duty** (`/pharmacies-on-duty`, public, no sign-in): who is open tonight and the
  week's rota. Pharmacists set their duty nights on `/pharmacy`. Times are Iraq time (UTC+3).
  The town seed adds two pharmacies and a nightly rota.

## End-to-end checks

With the dev server running and the seeds loaded (`npm run db:seed && npm run db:seed-town`):

```bash
npm run test:e2e            # every check in scripts/e2e
npm run test:e2e privacy    # only files whose name contains "privacy"
```

## Family accounts

Parents and legal guardians see and manage their children's records until the child turns 18
(e-Nabız "family" accounts). `src/lib/family.ts`, table `guardian_links`.

- **Patient portal → Family** (`/dashboard/family`): *Add a child* with the child's national ID
  and date of birth (both must match). The request waits until a registration desk confirms it.
- **Hospital view → Family links** (`/hospital/family`): the desk finds the request by the
  parent's or child's national ID, ticks "I checked both national cards (or the guardianship
  order)" and confirms or declines. The parent is notified.
- **Open record** switches the whole patient portal to the child (cookie `ehealth_profile`,
  resolved in `getSession()`, which then returns the child as `user` plus `actingAs`). A banner
  says whose record it is, with *Back to my record*. Each switch goes into the child's access log.
  Password and two-step settings can't be changed while viewing a child.
- Seed: household children are linked to their parents (one mother's request left waiting for the
  desk). Sara has a son, **Yusuf (7)**, with vaccinations and an asthma ER visit at the children's hospital.

## Sign in with an SMS code, two-step sign-in, national ID

- Login page tabs: **Password** (email *or* 12-digit national ID) and **SMS code** (national ID
  or Iraqi mobile `07…`). A 6-digit code, 5 minutes, 5 tries, one new code a minute; only an
  HMAC of the code is stored (`otp_codes`, `src/lib/otp.ts`).
- **Two-step sign-in** (Settings): password, then a code to the phone on file.
- SMS provider (`src/lib/sms.ts`, `SMS_PROVIDER`): `console` for development (the code is shown on
  the login screen in a yellow box and printed in the server log; never in production),
  `twilio`, or `http` for any SMS gateway such as an Iraqi operator or aggregator.
- Sara's mobile in the town seed is `07801110001`.

## Writing clinical documents, and standard codes (LOINC, ATC)

- **Doctor chart → Write a clinical document** (`src/components/ClinicalDocForms.tsx`):
  - *Discharge summary (epicrisis)* for a visit at the doctor's hospital; the visit becomes an
    admission. The patient and their family doctor are notified.
  - *Medical report*: sick leave (dates, day count), fitness certificate, driving licence,
    disability. Numbered per facility and year (`MR-RAF-GTH-2026-000001`).
  - *Vaccination*: goes onto the patient's vaccine card and certificate.
- **Hospital view → Add pathology report** (specimen, gross, microscopic, diagnosis), numbered
  `PATH-…`. A public laboratory account can enter reports for specimens from any facility.
- Doctor and hospital charts now list **clinical documents** (discharge summaries, pathology,
  medical reports) from every facility.
- **LOINC for lab tests, WHO ATC for medicines** (`src/lib/codes`): new lab results,
  medications and prescription lines are coded from their name when it matches the catalogue
  (about 50 common tests, 75 common medicines). The lab form suggests catalogue tests and fills
  unit and reference range. Codes show in the patient's tests and prescriptions and on the doctor
  chart. `npm run db:migrate` (and both seeds) code existing rows (`scripts/backfill-codes.js`).
  The catalogues are a starting point: check them against the official LOINC and WHO ATC releases
  and the ministry's lists before production.

## Pharmacies: dispensing e-prescriptions

A fourth view for pharmacists at `/pharmacy` (role `pharmacist`, attached to a facility of type
`pharmacy` through `facility_staff`). `src/lib/pharmacy.ts`.

- **Find prescriptions** by the patient's national ID (all valid ones), the 8-character
  **prescription code** now shown next to the QR in the patient's app, or by scanning that QR
  (its national ID must match the prescription).
- The patient's **allergies and current medicines** are shown before dispensing.
- **Dispense** per medicine, in parts if needed (up to the prescribed quantity), with the product
  actually given. The prescription becomes *partially dispensed* or *dispensed*; the rest can be
  collected at any pharmacy while it is valid. The patient is notified and it shows in their
  prescriptions and access log. *Dispensed today* lists the pharmacy's day.
- Seeded logins (password `password123`): `pharm.jamiaa@town.ehealth.iq` (Al-Jamiaa Pharmacy),
  `pharm.shifa@town.ehealth.iq` (Al-Shifa Pharmacy).

## FHIR API for hospital and laboratory systems

Hospitals that run their own system can plug into the national record over HL7 FHIR R4 at
`/api/fhir/r4`. In the hospital view, **Integrations** creates an API key per system (shown once,
revocable). With it a system can find a patient by national ID, register a visit (`Encounter`),
send lab results (LOINC), diagnoses (ICD-10), vaccinations and allergies one by one or in a
Bundle, and read the record of patients it treats. The patient's privacy choice applies, every
read and write is in their access log, and they are notified of new results. Details and curl
examples: [docs/fhir.md](docs/fhir.md). Check: `node scripts/e2e/fhir.mjs`.

## Languages: Arabic and Kurdish (right to left)

The app speaks **English, Arabic and Kurdish (Sorani)**. The language switcher is on the landing
page, the sign-in page, the patient portal header, and the doctor, hospital and pharmacy views.
The choice is saved in the `ehealth_lang` cookie; without it the browser's language is used.
Arabic and Kurdish switch the whole layout to right to left (`<html dir="rtl">`), with the
Noto Sans Arabic font.

- Translations: `src/lib/i18n/messages.ts` (`getT()` in server components, `useT()` in client
  components). A key missing in a language falls back to English.
- Translated so far: landing, sign-in (password and SMS), the patient menu, header and home page,
  and the doctor, hospital and pharmacy menus. Deeper pages and record content (diagnoses, names
  of tests) are still English. Arabic and Kurdish texts are first drafts and **need review by
  native speakers** before anything public.
- Layout uses logical Tailwind classes (`ms-`, `pe-`, `start-`, `text-end`, …) everywhere, so
  every page mirrors correctly, including the ones not translated yet.
- Check: `node scripts/e2e/i18n.mjs`.
