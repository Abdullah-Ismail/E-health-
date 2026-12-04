# Status (updated 4 December 2026)

See [CLAUDE.md](../CLAUDE.md) for the vision, views and how to run it.

## Done (on `main`)

| PR | Feature |
| --- | --- |
| base | Patient portal (records, appointments, e-prescriptions with QR/PDF, vaccinations, AI assistant, messaging, billing, notifications, map, video), doctor dashboard |
| #1 | `SIM_MODE` roster endpoint for the town simulator |
| #2 | Doctors approve or reject medication refill requests |
| #4 | Symptom checker can run on Google Gemini (`AI_PROVIDER=gemini`) |
| #3 | Hospital view: facility system accounts at `/hospital` |
| #5 | Hospital registration desk: find by national ID, name or file number, clinic routing, triage colour, queue tickets |
| #6 | Patient privacy: four sharing levels, block a doctor, emergency (break-glass) access, access log with reporting |
| #7 | Family accounts (parents manage children under 18, confirmed at a registration desk) and SMS one-time code sign-in, two-step sign-in, sign in by national ID |
| #8 | Clinical documents: discharge summaries, medical reports (sick leave etc.), vaccinations, pathology; LOINC codes for labs, WHO ATC for medicines |
| #9 | Pharmacy view: find e-prescriptions by national ID, code or QR; partial dispensing |
| #10 | FHIR R4 API for hospital and lab systems (API keys, Encounter, Observation, Condition, Immunization, AllergyIntolerance, Bundles) |
| #11 | Arabic and Kurdish (Sorani) with right-to-left layout |

## Test results so far (town simulator, 14-day runs)

| Check | Result |
| --- | --- |
| Symptom checker advice matches what the illness needed | **Gemini: 76%** vs rule-based stand-in: 60% |
| Refill requests handled by doctors | **10 / 10** correct |

## Skipped or not finished yet

- Arabic and Kurdish texts are first drafts: **need review by native speakers**; deeper pages and record content are still English.
- No **ministry dashboards** yet (national statistics, data-protection review screen for reported access-log entries).
- No **PDF export** of the whole health record (individual prescriptions, invoices and certificates already have PDFs).
- FHIR API uses API keys; **OAuth (SMART on FHIR) for FHIR** is still to do. Identifier systems are placeholders until the ministry gives official URIs.
- No **mobile app** yet (web only).
- LOINC/ATC catalogues are a starting subset, to be checked against official releases and MoH lists.
- Production hardening: Redis for rate limiting and SSE, object storage for uploads, CSP, encryption at rest, pen-testing.

## Next steps

1. Native-speaker review of the Arabic and Kurdish translations.
2. Ministry dashboards.
3. Full-record PDF export for patients.
4. OAuth for the FHIR API.
5. Mobile app.
6. **Presentation / pitch report for the MoH**, using the town simulator results as evidence.
