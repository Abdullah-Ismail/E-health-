# FHIR R4 API for hospital and laboratory systems

Hospitals and labs that already run their own system (HIS / LIS) can send records into the
national record, and read the record of patients they treat, over HL7 FHIR R4.

Base URL: `https://<server>/api/fhir/r4` (locally `http://localhost:3000/api/fhir/r4`).
Code: `src/app/api/fhir/r4/[...path]/route.ts` and `src/lib/fhir/server.ts`.

> This is the **inbound** API. The older `FHIR_BASE_URL` settings are for pushing records out
> to an external FHIR server (HAPI) and are unrelated.

## Getting a key

In the hospital view, open **Integrations**, name the system and choose *Read records* and/or
*Send records*. The key (`ehk_…`) is shown once; only its SHA-256 fingerprint is stored. Revoke
it there at any time. Each key belongs to one facility, and everything it sends is stamped with
that facility.

```
Authorization: Bearer ehk_1a2b3c4d_...
```

## Rules

| What | Rule |
|---|---|
| Find a patient by national ID | Always allowed. Returns identity only, like the registration desk. Logged. |
| Send an `Encounter` | Allowed for any patient. It registers the visit at your facility (and opens a hospital file number), which is the care relationship. |
| Send anything else | Only for patients with a visit at your facility. |
| Read the record | Only for patients with a visit at your facility, **and** the patient's privacy choice allows your facility. No emergency access for systems. |
| Logging | Every read and write appears in the patient's access log under the system's name. Patients are notified of new test results. |
| Rate limit | 600 requests a minute per key. |

## Resources

| Resource | Read / search | Create | Codes |
|---|---|---|---|
| Patient | `GET /Patient?identifier=<system>\|<national ID>`, `GET /Patient/{id}` | – | national ID, hospital file numbers `urn:ehealth-iq:mrn:<facility code>` |
| Encounter | `?patient=` | ✓ | class `AMB` / `EMER` / `IMP`; doctor by licence number in `participant[].individual.identifier.value`; `identifier[0].value` = your visit ID (re-sending it does not duplicate) |
| Observation (lab) | `?patient=`, `&code=http://loinc.org\|718-7` | ✓ | LOINC |
| Condition | `?patient=` | ✓ | ICD-10 (`http://hl7.org/fhir/sid/icd-10`) required |
| Immunization | `?patient=` | ✓ | |
| AllergyIntolerance | `?patient=` | ✓ | |
| MedicationRequest | `?patient=` | – | ATC |
| DiagnosticReport (radiology, pathology) | `?patient=` | – | |

`subject` / `patient` can be `{"reference": "Patient/<id>"}` or
`{"identifier": {"system": "urn:ehealth-iq:national-id", "value": "<12 digits>"}}`.

`POST /Bundle` takes `batch` (each entry on its own) or `transaction` (all or nothing). Inside a
bundle, an entry can point at an Encounter created earlier in the same bundle through its
`fullUrl` (`urn:uuid:…`). Errors come back as `OperationOutcome`. `GET /metadata` (no key) returns
the CapabilityStatement.

## Example: a lab sends a blood count

```bash
KEY=ehk_...
BASE=http://localhost:3000/api/fhir/r4

curl -s "$BASE/Patient?identifier=urn:ehealth-iq:national-id|199001010001" -H "Authorization: Bearer $KEY"

curl -s -X POST "$BASE/Bundle" -H "Authorization: Bearer $KEY" -H "Content-Type: application/fhir+json" -d '{
  "resourceType": "Bundle", "type": "transaction",
  "entry": [
    { "fullUrl": "urn:uuid:visit-1", "request": { "method": "POST", "url": "Encounter" },
      "resource": { "resourceType": "Encounter", "status": "finished", "class": { "code": "AMB" },
        "identifier": [{ "value": "LIS-2026-000123" }],
        "subject": { "identifier": { "system": "urn:ehealth-iq:national-id", "value": "199001010001" } },
        "participant": [{ "individual": { "identifier": { "value": "IQ-MOH-2011-10371" } } }],
        "period": { "start": "2026-12-04T09:30:00+03:00" } } },
    { "request": { "method": "POST", "url": "Observation" },
      "resource": { "resourceType": "Observation", "status": "final",
        "subject": { "identifier": { "system": "urn:ehealth-iq:national-id", "value": "199001010001" } },
        "encounter": { "reference": "urn:uuid:visit-1" },
        "code": { "coding": [{ "system": "http://loinc.org", "code": "718-7", "display": "Hemoglobin" }] },
        "valueQuantity": { "value": 13.2, "unit": "g/dL" },
        "referenceRange": [{ "low": { "value": 12 }, "high": { "value": 16 } }],
        "effectiveDateTime": "2026-12-04T10:15:00+03:00" } }
  ] }'
```

## Before production

- The ministry should assign official identifier URIs (`FHIR_NATIONAL_ID_SYSTEM`,
  `FHIR_LICENSE_SYSTEM`) and, ideally, adopt a national FHIR profile.
- Keys are fine for a pilot. A national rollout would add mutual TLS or OAuth2 client
  credentials (SMART Backend Services) and a ministry approval step before a key goes live.
- Updates and deletes (`PUT`, `DELETE`) and `MedicationRequest` / `DiagnosticReport` creation are
  not supported yet.
