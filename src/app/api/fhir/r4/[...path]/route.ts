import { NextRequest } from "next/server";
import { query, withTransaction } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import {
  FHIR_RESOURCES, WRITABLE, NATIONAL_ID_SYSTEM, fhirJson, outcome, searchBundle, authenticate, clientCanRead,
  toPatient, readResources, patientOf, createResource, afterWrites, FhirError, type FhirClient, type WriteResult,
} from "@/lib/fhir/server";

export const dynamic = "force-dynamic";

type Ctx = { params: { path: string[] } };
const baseUrl = (req: NextRequest) => `${req.nextUrl.origin}/api/fhir/r4`;
const UUID = /^[0-9a-f-]{36}$/i;

function capability(req: NextRequest) {
  return {
    resourceType: "CapabilityStatement", status: "draft", date: new Date().toISOString().slice(0, 10), kind: "instance",
    software: { name: "E-Health Iraq national record", version: "0.1" },
    implementation: { description: "Inbound FHIR R4 API for hospital and laboratory systems", url: baseUrl(req) },
    fhirVersion: "4.0.1", format: ["application/fhir+json"],
    rest: [{
      mode: "server",
      security: { description: "Bearer API key per facility, created in the hospital view under Integrations. Reads follow the patient's privacy choices." },
      resource: FHIR_RESOURCES.map((type) => ({
        type,
        interaction: [{ code: "read" }, { code: "search-type" }, ...((WRITABLE as readonly string[]).includes(type) ? [{ code: "create" }] : [])],
        searchParam: type === "Patient" ? [{ name: "identifier", type: "token", documentation: `${NATIONAL_ID_SYSTEM}|<12-digit national ID>` }] : [{ name: "patient", type: "reference" }],
      })),
      interaction: [{ code: "batch" }, { code: "transaction" }],
    }],
  };
}

async function guard(req: NextRequest): Promise<[FhirClient, null] | [null, Response]> {
  const client = await authenticate(req);
  if (!client) return [null, outcome(401, "login", "Missing or invalid API key (Authorization: Bearer ehk_...)")];
  const rl = rateLimit(`fhir:${client.id}`, 600, 60_000);
  if (!rl.ok) return [null, outcome(429, "throttled", "Too many requests, slow down")];
  return [client, null];
}

const noAccess = () => outcome(403, "forbidden", "No care relationship with this patient at your facility, or the patient has not shared their record with it");

async function patientResource(id: string) {
  const u = await query(`SELECT id, national_id, first_name, last_name, gender, date_of_birth, phone, email, blood_type FROM users WHERE id = $1 AND role = 'patient'`, [id]);
  if (!u.rows[0]) return null;
  const mrns = await query<{ code: string; mrn: string }>(`SELECT f.code, fp.mrn FROM facility_patients fp JOIN facilities f ON f.id = fp.facility_id WHERE fp.patient_id = $1`, [id]);
  return toPatient(u.rows[0], mrns.rows);
}

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const [type, id, ...rest] = params.path;
    if (type === "metadata" && !id) return fhirJson(capability(req));
    const [client, deny] = await guard(req);
    if (deny) return deny;
    if (!client.scopes.includes("read")) return outcome(403, "forbidden", "This key cannot read");
    if (!(FHIR_RESOURCES as readonly string[]).includes(type) || rest.length) return outcome(404, "not-supported", `Unknown resource ${params.path.join("/")}`);
    const sp = req.nextUrl.searchParams;

    if (type === "Patient") {
      // Search by national ID: identity only (like the registration desk), no record access needed.
      if (!id) {
        const ident = sp.get("identifier") || "";
        const nid = ident.includes("|") ? ident.split("|").pop()! : ident;
        if (!/^\d{12}$/.test(nid)) return outcome(400, "required", `Search Patient by identifier=${NATIONAL_ID_SYSTEM}|<12-digit national ID>`);
        const u = await query<{ id: string }>("SELECT id FROM users WHERE national_id = $1 AND role = 'patient'", [nid]);
        if (!u.rows[0]) return fhirJson(searchBundle(baseUrl(req), []));
        const p = (await patientResource(u.rows[0].id))!;
        await logAudit(null, "LOOKUP_NATIONAL_ID", "fhir", u.rows[0].id, req, { patientId: u.rows[0].id, facilityId: client.facilityId, client: client.name, clientId: client.id });
        return fhirJson(searchBundle(baseUrl(req), [p]));
      }
      if (!UUID.test(id)) return outcome(404, "not-found", "Patient not found");
      const p = await patientResource(id);
      if (!p) return outcome(404, "not-found", "Patient not found");
      if (!(await clientCanRead(client, id))) return noAccess();
      await logAudit(null, "FHIR_READ", "fhir", id, req, { patientId: id, facilityId: client.facilityId, client: client.name, clientId: client.id, resource: "Patient" });
      return fhirJson(p);
    }

    // Read one resource by id
    if (id) {
      const patientId = await patientOf(type, id);
      if (!patientId) return outcome(404, "not-found", `${type}/${id} not found`);
      if (!(await clientCanRead(client, patientId))) return noAccess();
      const [res] = await readResources(type, patientId, id);
      if (!res) return outcome(404, "not-found", `${type}/${id} not found`);
      await logAudit(null, "FHIR_READ", "fhir", id, req, { patientId, facilityId: client.facilityId, client: client.name, clientId: client.id, resource: type });
      return fhirJson(res);
    }

    // Search by patient
    const pRef = (sp.get("patient") || sp.get("subject") || "").replace(/^Patient\//, "");
    if (!UUID.test(pRef)) return outcome(400, "required", `Search ${type} with patient=<Patient id>`);
    if (!(await clientCanRead(client, pRef))) return noAccess();
    let rows = await readResources(type, pRef);
    const code = sp.get("code");
    if (code) {
      const c = code.includes("|") ? code.split("|").pop()! : code;
      rows = rows.filter((r: any) => (r.code?.coding || r.medicationCodeableConcept?.coding || r.vaccineCode?.coding || []).some((x: any) => x.code === c));
    }
    await logAudit(null, "FHIR_READ", "fhir", pRef, req, { patientId: pRef, facilityId: client.facilityId, client: client.name, clientId: client.id, resource: type, count: rows.length });
    return fhirJson(searchBundle(baseUrl(req), rows));
  } catch (e) {
    console.error("FHIR GET error:", e);
    return outcome(500, "exception", "Server error");
  }
}

const created = (base: string, w: WriteResult) => ({ status: "201 Created", location: `${base}/${w.resourceType}/${w.id}` });

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const [client, deny] = await guard(req);
    if (deny) return deny;
    if (!client.scopes.includes("write")) return outcome(403, "forbidden", "This key cannot write");
    if (params.path.length !== 1) return outcome(404, "not-supported", "POST to [base]/<Type> or [base] with a Bundle");
    const type = params.path[0];
    let body: any;
    try { body = await req.json(); } catch { return outcome(400, "structure", "Body must be JSON"); }
    const base = baseUrl(req);

    if (type === "Bundle") {
      if (body?.resourceType !== "Bundle" || !["batch", "transaction"].includes(body.type)) return outcome(400, "structure", "Send a Bundle of type batch or transaction");
      const entries: any[] = Array.isArray(body.entry) ? body.entry : [];
      if (!entries.length || entries.length > 200) return outcome(400, "structure", "A Bundle needs 1 to 200 entries");
      // Resolve urn:uuid references to encounters created earlier in the same bundle
      const urnMap = new Map<string, string>();
      const swap = (r: any) => {
        const e = r?.encounter?.reference;
        if (typeof e === "string" && urnMap.has(e)) r.encounter.reference = `Encounter/${urnMap.get(e)}`;
        return r;
      };
      const ok: WriteResult[] = [];
      const response: any[] = [];
      if (body.type === "transaction") {
        // All or nothing
        try {
          await withTransaction(async () => {
            for (const e of entries) {
              if (e.request?.method && e.request.method !== "POST") throw new FhirError(405, "not-supported", "Only POST entries are supported");
              const w = await createResource(client, swap(e.resource));
              if (e.fullUrl) urnMap.set(e.fullUrl, w.id);
              ok.push(w); response.push({ response: created(base, w) });
            }
          });
        } catch (err) {
          if (err instanceof FhirError) return outcome(err.status, err.code, `Transaction rolled back: ${err.message}`);
          throw err;
        }
      } else {
        for (const e of entries) {
          try {
            if (e.request?.method && e.request.method !== "POST") throw new FhirError(405, "not-supported", "Only POST entries are supported");
            const w = await createResource(client, swap(e.resource));
            if (e.fullUrl) urnMap.set(e.fullUrl, w.id);
            ok.push(w); response.push({ response: created(base, w) });
          } catch (err) {
            if (!(err instanceof FhirError)) throw err;
            response.push({ response: { status: String(err.status), outcome: { resourceType: "OperationOutcome", issue: [{ severity: "error", code: err.code, diagnostics: err.message }] } } });
          }
        }
      }
      await afterWrites(client, ok, req);
      return fhirJson({ resourceType: "Bundle", type: `${body.type}-response`, entry: response });
    }

    if (body?.resourceType !== type) return outcome(400, "structure", `Body resourceType must be ${type}`);
    try {
      const w = await createResource(client, body);
      await afterWrites(client, [w], req);
      const [res] = await readResources(w.resourceType, w.patientId, w.id);
      return fhirJson(res ?? { resourceType: w.resourceType, id: w.id }, 201, { Location: `${base}/${w.resourceType}/${w.id}` });
    } catch (err) {
      if (err instanceof FhirError) return outcome(err.status, err.code, err.message);
      throw err;
    }
  } catch (e) {
    console.error("FHIR POST error:", e);
    return outcome(500, "exception", "Server error");
  }
}
