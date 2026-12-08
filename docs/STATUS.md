# Status (updated 7 December 2026)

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
| #25 | Patient control from e-Nabız: share parts of the record by link or with one account (temporary or ongoing), SMS code before protected sections, hidden name on a new waiting-room screen, log out from all devices, IP in the access log, deactivate / close account (reopened at a registration desk) |
| #26 | Records and self-care from e-Nabız: follow-up plan for chronic diseases, medication reminders and a side-effect diary, self-reported medicines, own documents, emergency notes, appointments booked elsewhere and visit notes, child growth percentiles (WHO), BMI and heart-risk calculators, tests by test, favorites and page search; doctors see what the patient wrote |
| (this PR) | Public health and hospitals from e-Nabız: organ, bone marrow and blood donation declarations, side-effect reports to the Ministry, condition updates for relatives in hospital, visit star ratings, feedback to the Ministry, medical report applications (with a new Hajj report), devices and glasses, pharmacies on night duty |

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
- No **mobile app** yet (web only), so medication reminders show in the portal and are not pushed to the phone. SMS reminders could reuse the SMS provider.
- Side-effect reports and feedback are stored for the Ministry, but **nobody at the Ministry can read them yet** (needs the /admin module, issue #20).
- Donation declarations are a record of the patient's wish; how they link to Iraq's legal consent process **needs MoH guidance**.
- The follow-up plan and heart-risk estimate use international guideline defaults; they **need review by MoH clinicians** before real use.
- LOINC/ATC catalogues are a starting subset, to be checked against official releases and MoH lists.
- Production hardening: Redis for rate limiting and SSE, object storage for uploads, CSP, encryption at rest, pen-testing.

## Future plans / to-do

Plans only, not started. Each has a GitHub issue with the [`future`](https://github.com/Abdullah-Ismail/E-health-/issues?q=is%3Aissue+label%3Afuture) label.

**National scale and staff**

- [ ] One national system for all Iraqi hospitals: each hospital is a facility in the same system, not a separate system per hospital ([#13](https://github.com/Abdullah-Ismail/E-health-/issues/13))
- [ ] Personal login for every doctor and hospital staff member, replacing the shared hospital account, so the access log shows *who* opened a record ([#14](https://github.com/Abdullah-Ismail/E-health-/issues/14))
- [ ] Create staff accounts at scale: bulk import from MoH staff lists and the Iraqi Medical Association register, hospital admins manage their own staff, doctor self-signup verified by national ID + licence, hospitals with their own systems send data via FHIR ([#15](https://github.com/Abdullah-Ismail/E-health-/issues/15))
- [ ] Show which doctors are on shift now at each hospital (open question: a doctor who works at two hospitals) ([#16](https://github.com/Abdullah-Ismail/E-health-/issues/16))
- [ ] Clinic front-desk view (low priority, "not for now") ([#17](https://github.com/Abdullah-Ismail/E-health-/issues/17))

**Carried over from the skipped list**

- [ ] Native-speaker review of Arabic and Kurdish, translate remaining screens ([#18](https://github.com/Abdullah-Ismail/E-health-/issues/18))
- [ ] Ministry review screen for reported accesses ([#19](https://github.com/Abdullah-Ismail/E-health-/issues/19))
- [ ] Ministry dashboards ([#20](https://github.com/Abdullah-Ismail/E-health-/issues/20))
- [ ] PDF export of the whole health record ([#21](https://github.com/Abdullah-Ismail/E-health-/issues/21))
- [ ] Mobile app ([#22](https://github.com/Abdullah-Ismail/E-health-/issues/22))
- [ ] OAuth (SMART on FHIR) and mTLS for the FHIR API ([#23](https://github.com/Abdullah-Ismail/E-health-/issues/23))

## Next steps

1. Native-speaker review of the Arabic and Kurdish translations.
2. Ministry dashboards.
3. Full-record PDF export for patients.
4. OAuth for the FHIR API.
5. Mobile app.
6. **Presentation / pitch report for the MoH**, using the town simulator results as evidence.
