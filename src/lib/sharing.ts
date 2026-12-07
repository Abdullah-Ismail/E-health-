// Share part of my record (e-Nabız "Paylaşımlarım"): the patient picks categories and a
// date range and gets a link, either for a few days (temporary) or until they stop it
// (ongoing). A share can also go to one eHealth account holder, chosen by national ID;
// it then appears under their "Shared with me" and opens only when they are signed in.
// Only a SHA-256 hash of the link token is stored, so the link is shown once.
// Every opening is written to the patient's access log.
import { createHash, randomBytes } from "crypto";
import { query } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import {
  getVisits, getDiseases, getLabs, getImaging, getPathology, getEpicrises, getReports, getScreenings,
} from "@/lib/portal";

export const SHARE_CATEGORIES = [
  "visits", "diagnoses", "tests", "prescriptions", "medications", "allergies", "vaccinations",
  "reports", "radiology", "pathology", "epicrisis", "screening",
] as const;
export type ShareCategory = (typeof SHARE_CATEGORIES)[number];

export const SHARE_CATEGORY_LABELS: Record<ShareCategory, string> = {
  visits: "Visits", diagnoses: "Diagnoses", tests: "Test results", prescriptions: "Prescriptions",
  medications: "Medicines", allergies: "Allergies", vaccinations: "Vaccinations", reports: "Medical reports",
  radiology: "Radiology", pathology: "Pathology", epicrisis: "Discharge summaries", screening: "Screening",
};

export const TEMPORARY_DAYS = [1, 3, 7, 30] as const;
export const MAX_ACTIVE_SHARES = 20;

export const hashShareToken = (t: string) => createHash("sha256").update(t).digest("hex");

export interface ShareRow {
  id: string; patient_id: string; recipient_label: string | null; recipient_user_id: string | null; recipient_name: string | null;
  categories: ShareCategory[]; data_from: string | null; data_to: string | null; mode: "temporary" | "ongoing";
  expires_at: string | null; created_at: string; revoked_at: string | null; view_count: number; last_viewed_at: string | null;
  status: "active" | "expired" | "stopped"; patient_name?: string;
}

const SHARE_COLS = `s.id, s.patient_id, s.recipient_label, s.recipient_user_id, s.categories, s.data_from, s.data_to, s.mode, s.expires_at,
  s.created_at, s.revoked_at, s.view_count, s.last_viewed_at,
  CASE WHEN s.revoked_at IS NOT NULL THEN 'stopped' WHEN s.expires_at IS NOT NULL AND s.expires_at <= NOW() THEN 'expired' ELSE 'active' END AS status`;

export async function createShare(input: {
  patientId: string; createdBy: string; categories: ShareCategory[]; dataFrom: string | null; dataTo: string | null;
  mode: "temporary" | "ongoing"; days: number | null; recipientLabel: string | null; recipientUserId: string | null;
}): Promise<{ id: string; token: string }> {
  const token = randomBytes(24).toString("base64url");
  const r = await query<{ id: string }>(
    `INSERT INTO record_shares (patient_id, created_by, token_hash, recipient_label, recipient_user_id, categories, data_from, data_to, mode, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $10::int IS NULL THEN NULL ELSE NOW() + ($10::int || ' days')::interval END)
     RETURNING id`,
    [input.patientId, input.createdBy, hashShareToken(token), input.recipientLabel, input.recipientUserId, input.categories,
     input.dataFrom, input.dataTo, input.mode, input.mode === "temporary" ? input.days : null]
  );
  return { id: r.rows[0].id, token };
}

export async function countActiveShares(patientId: string) {
  const r = await query<{ n: number }>(
    "SELECT COUNT(*)::int AS n FROM record_shares WHERE patient_id = $1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > NOW())", [patientId]);
  return r.rows[0].n;
}

/** Shares I made, newest first */
export async function listMyShares(patientId: string): Promise<ShareRow[]> {
  const r = await query<ShareRow>(
    `SELECT ${SHARE_COLS}, ru.first_name || ' ' || ru.last_name AS recipient_name
     FROM record_shares s LEFT JOIN users ru ON ru.id = s.recipient_user_id
     WHERE s.patient_id = $1 ORDER BY s.created_at DESC LIMIT 100`, [patientId]);
  return r.rows;
}

/** Shares other people made with me (by my national ID), still open */
export async function listSharedWithMe(userId: string): Promise<ShareRow[]> {
  const r = await query<ShareRow>(
    `SELECT ${SHARE_COLS}, NULL AS recipient_name, p.first_name || ' ' || p.last_name AS patient_name
     FROM record_shares s JOIN users p ON p.id = s.patient_id
     WHERE s.recipient_user_id = $1 AND s.revoked_at IS NULL AND (s.expires_at IS NULL OR s.expires_at > NOW())
       AND p.account_status = 'active'
     ORDER BY s.created_at DESC LIMIT 100`, [userId]);
  return r.rows;
}

export async function stopShare(patientId: string, shareId: string): Promise<boolean> {
  const r = await query("UPDATE record_shares SET revoked_at = NOW() WHERE id = $1 AND patient_id = $2 AND revoked_at IS NULL", [shareId, patientId]);
  return (r.rowCount ?? 0) > 0;
}

export type OpenResult =
  | { ok: true; share: ShareRow; patient: { name: string; age: number; gender: string; bloodType: string | null }; record: SharedRecord }
  | { ok: false; status: number; error: string };

/**
 * Open a share by its link token, or (for a share sent to an account holder) by id while
 * signed in as that person. Checks it is still open, counts the view and logs it.
 */
export async function openShare(
  by: { token: string } | { id: string },
  viewer: { userId: string | null; name: string | null },
  req?: Request
): Promise<OpenResult> {
  const r = await query<ShareRow & { account_status: string; first_name: string; last_name: string; date_of_birth: string; gender: string; blood_type: string | null }>(
    `SELECT ${SHARE_COLS}, p.account_status, p.first_name, p.last_name, p.date_of_birth, p.gender, p.blood_type
     FROM record_shares s JOIN users p ON p.id = s.patient_id
     WHERE ${"token" in by ? "s.token_hash = $1" : "s.id = $1"}`,
    ["token" in by ? hashShareToken(by.token) : by.id]
  );
  const s = r.rows[0];
  if (!s) return { ok: false, status: 404, error: "This link is not valid." };
  if (s.status !== "active" || s.account_status !== "active") return { ok: false, status: 410, error: "This share has ended. Ask the patient for a new link." };
  if (s.recipient_user_id) {
    if (!viewer.userId) return { ok: false, status: 401, error: "This share is for one person. Sign in to open it." };
    if (viewer.userId !== s.recipient_user_id) return { ok: false, status: 403, error: "This share was sent to someone else." };
  } else if ("id" in by) {
    return { ok: false, status: 404, error: "This link is not valid." };
  }

  await query("UPDATE record_shares SET view_count = view_count + 1, last_viewed_at = NOW() WHERE id = $1", [s.id]);
  await logAudit(viewer.userId, "SHARE_VIEWED", "record_shares", s.id, req, {
    patientId: s.patient_id, shareId: s.id, ...(viewer.userId ? {} : { client: s.recipient_label ? `Link: ${s.recipient_label}` : "Someone with your link" }),
  });

  const age = Math.floor((Date.now() - new Date(s.date_of_birth).getTime()) / (365.25 * 24 * 3600 * 1000));
  return {
    ok: true, share: s,
    patient: { name: `${s.first_name} ${s.last_name}`, age, gender: s.gender, bloodType: s.blood_type },
    record: await getSharedRecord(s.patient_id, s.categories, s.data_from, s.data_to),
  };
}

export interface SharedRecord {
  visits?: Awaited<ReturnType<typeof getVisits>>;
  diagnoses?: Awaited<ReturnType<typeof getDiseases>>;
  tests?: Awaited<ReturnType<typeof getLabs>>;
  prescriptions?: { id: string; rx_code: string | null; issued_at: string; status: string; doctor_name: string | null; items: { name: string; dosage: string; frequency: string; duration: string | null }[] }[];
  medications?: { name: string; dosage: string; frequency: string; start_date: string; end_date: string | null; status: string }[];
  allergies?: { allergen: string; reaction: string | null; severity: string | null; recorded_at: string }[];
  vaccinations?: { vaccine_name: string; dose: string | null; administered_at: string; location: string | null }[];
  reports?: Awaited<ReturnType<typeof getReports>>;
  radiology?: Awaited<ReturnType<typeof getImaging>>;
  pathology?: Awaited<ReturnType<typeof getPathology>>;
  epicrisis?: Awaited<ReturnType<typeof getEpicrises>>;
  screening?: Awaited<ReturnType<typeof getScreenings>>;
}

/** The shared categories, limited to the date range (allergies are always current, so not dated) */
export async function getSharedRecord(patientId: string, categories: ShareCategory[], from: string | null, to: string | null): Promise<SharedRecord> {
  const inRange = (d: string | null | undefined) => {
    if (!d) return true;
    const day = new Date(d).toISOString().slice(0, 10);
    return (!from || day >= String(from).slice(0, 10)) && (!to || day <= String(to).slice(0, 10));
  };
  const want = new Set(categories);
  const out: SharedRecord = {};
  const jobs: Promise<void>[] = [];
  const add = <K extends keyof SharedRecord>(k: K & ShareCategory, f: () => Promise<SharedRecord[K]>) => {
    if (want.has(k)) jobs.push(f().then((v) => { out[k] = v; }));
  };

  add("visits", async () => (await getVisits(patientId)).filter((x) => inRange(x.scheduled_at)));
  add("diagnoses", async () => (await getDiseases(patientId)).filter((x) => inRange(x.diagnosed_at)));
  add("tests", async () => (await getLabs(patientId)).filter((x) => inRange(x.tested_at)));
  add("reports", async () => (await getReports(patientId)).filter((x) => inRange(x.issued_at)));
  add("radiology", async () => (await getImaging(patientId)).filter((x) => inRange(x.performed_at)));
  add("pathology", async () => (await getPathology(patientId)).filter((x) => inRange(x.collected_at)));
  add("epicrisis", async () => (await getEpicrises(patientId)).filter((x) => inRange(x.admitted_at)));
  add("screening", async () => (await getScreenings(patientId)).filter((x) => inRange(x.performed_at)));
  add("prescriptions", async () => {
    const r = await query<NonNullable<SharedRecord["prescriptions"]>[number]>(
      `SELECT p.id, p.rx_code, p.issued_at, p.status, u.first_name || ' ' || u.last_name AS doctor_name,
              COALESCE((SELECT json_agg(json_build_object('name', m.name, 'dosage', m.dosage, 'frequency', m.frequency, 'duration', m.duration))
                        FROM prescription_medications m WHERE m.prescription_id = p.id), '[]') AS items
       FROM prescriptions p LEFT JOIN users u ON u.id = p.doctor_id
       WHERE p.patient_id = $1 ORDER BY p.issued_at DESC LIMIT 200`, [patientId]);
    return r.rows.filter((x) => inRange(x.issued_at));
  });
  add("medications", async () => {
    const r = await query<NonNullable<SharedRecord["medications"]>[number]>(
      "SELECT name, dosage, frequency, start_date, end_date, status FROM medications WHERE patient_id = $1 ORDER BY start_date DESC LIMIT 200", [patientId]);
    return r.rows.filter((x) => x.status === "active" || inRange(x.start_date));
  });
  add("allergies", async () => (await query<NonNullable<SharedRecord["allergies"]>[number]>(
    "SELECT allergen, reaction, severity, recorded_at FROM allergies WHERE patient_id = $1 ORDER BY recorded_at DESC", [patientId])).rows);
  add("vaccinations", async () => (await query<NonNullable<SharedRecord["vaccinations"]>[number]>(
    "SELECT vaccine_name, dose, administered_at, location FROM vaccinations WHERE patient_id = $1 ORDER BY administered_at DESC", [patientId])).rows
    .filter((x) => inRange(x.administered_at)));
  await Promise.all(jobs);
  return out;
}
