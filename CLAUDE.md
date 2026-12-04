# CLAUDE.md: E-health (Iraqi national health passport)

Read this first, then [docs/STATUS.md](docs/STATUS.md) for where the work stands today and the **future plans / to-do list** (also tracked as GitHub issues labelled `future`; plans only, do not build them until the owner asks). The README has the detailed feature notes.

## What this project is for

An **Iraqi national health passport**: one health record per citizen, keyed by the 12-digit national ID, that follows the patient between public hospitals, primary health care (PHC) centres, private clinics, labs and pharmacies. It is modelled on Turkey's **e-Nabız** and is meant for the Iraqi **Ministry of Health (MoH)**. It has **not been presented to the government yet**: the current phase is a convincing, tested prototype plus a pitch.

Two repositories work together:

| Repo | What it is |
| --- | --- |
| **this repo** (Abdullah-Ismail/E-health-) | The app: Next.js 14 (App Router) + TypeScript + PostgreSQL, JWT auth, FHIR R4, AI symptom checker. |
| [Abdullah-Ismail/town-simulator](https://github.com/Abdullah-Ismail/town-simulator) | A generic agent-based town used as a **test bed**. Its e-health adapter makes ~100 simulated residents and doctors use this app over its API and writes a report. It needs `SIM_MODE=true` here (exposes `/api/sim/roster`; never in production). |

The demo data is a fictional town, **Al-Rafidain, Babil** (3 hospitals, 2 PHC centres, 2 private clinics, a public lab, pharmacies, 100 residents, ~3 years of history).

## Views (roles)

| View | Path | Role |
| --- | --- | --- |
| Patient portal | `/dashboard` | `patient` (also parents acting for children) |
| Doctor dashboard | `/doctor` | `doctor` |
| Hospital / facility system | `/hospital` | `facility_admin` (registration desk, results, doctors, family links, FHIR integrations) |
| Pharmacy | `/pharmacy` | `pharmacist` |
| FHIR R4 API | `/api/fhir/r4` | API key per hospital/lab system ([docs/fhir.md](docs/fhir.md)) |

## Run it locally

Node 18+, PostgreSQL 14+.

```bash
npm install
cp .env.example .env          # set DATABASE_URL and JWT_SECRET; everything else is optional
npm run db:migrate && npm run db:seed && npm run db:seed-town
npm run dev                   # http://localhost:3000
npm run test:e2e              # end-to-end checks (server running, seeds loaded)
```

Seed logins, all with password `password123`:

- Patient: `sara@example.com` (mobile `07801110001` for SMS sign-in; son Yusuf, 7, under Family)
- Doctors: `dr.hassan@example.com`, `dr.khalil@example.com`, `dr.mansour@example.com`; town doctors `dr.<first>.<last>@town.ehealth.iq` (e.g. `dr.ali.jubouri@town.ehealth.iq`)
- Hospitals: `admin.gth@town.ehealth.iq`, `admin.mch@town.ehealth.iq`, `admin.shf@town.ehealth.iq`
- Pharmacies: `pharm.jamiaa@town.ehealth.iq`, `pharm.shifa@town.ehealth.iq`

Optional services degrade gracefully: `ANTHROPIC_API_KEY` (AI), or `AI_PROVIDER=gemini` + `GEMINI_API_KEY` for the symptom checker; `SMS_PROVIDER=console` shows codes on screen in development; Twilio, Stripe and a HAPI FHIR server are optional.

## Rules for working here

- **Never commit `.env` or any API key.** Only `.env.example` with placeholders.
- `package-lock.json` should stay unchanged unless a dependency really changes (Windows line endings can make it look modified).
- Every route that touches a patient checks access (`src/lib/doctor.ts`, `src/lib/facility.ts`, `src/lib/consent.ts`) and calls `logAudit()` with `{ patientId }` so it appears in the patient's access log.
- New UI text goes through `src/lib/i18n/messages.ts` (English, Arabic, Kurdish Sorani); use logical Tailwind classes (`ms-`, `pe-`, `text-end`) so right-to-left works.
- Work on a branch and open a PR into `main`; `main` is what the cloud collaborator uses.
