// Read models for the patient's privacy pages: who can open my record, and
// who has opened it (the access log).
import { query } from "@/lib/db";
import { getSharingLevel, ACCESS_ACTION_LABELS, type SharingLevel } from "@/lib/consent";

export interface CareDoctor {
  doctor_id: string; name: string; specialization: string; facility_name: string | null;
  is_family: boolean; last_visit: string | null; blocked: boolean;
}

export async function getPrivacyOverview(patientId: string) {
  const [level, doctors, facilities, emergencies] = await Promise.all([
    getSharingLevel(patientId),
    query<CareDoctor>(
      `WITH rel AS (
         SELECT a.doctor_id, MAX(a.scheduled_at) AS last_visit FROM appointments a
         WHERE a.patient_id = $1 AND a.status != 'cancelled' GROUP BY a.doctor_id
         UNION
         SELECT u.family_doctor_id, NULL FROM users u WHERE u.id = $1 AND u.family_doctor_id IS NOT NULL
         UNION
         SELECT b.doctor_id, NULL FROM record_blocks b WHERE b.patient_id = $1
       )
       SELECT d.id AS doctor_id, du.first_name || ' ' || du.last_name AS name, d.specialization, f.name AS facility_name,
              COALESCE(p.family_doctor_id = d.id, FALSE) AS is_family, MAX(rel.last_visit) AS last_visit,
              EXISTS (SELECT 1 FROM record_blocks b WHERE b.patient_id = $1 AND b.doctor_id = d.id) AS blocked
       FROM rel JOIN doctors d ON d.id = rel.doctor_id JOIN users du ON du.id = d.user_id
       LEFT JOIN facilities f ON f.id = d.facility_id
       JOIN users p ON p.id = $1
       GROUP BY d.id, du.first_name, du.last_name, d.specialization, f.name, p.family_doctor_id
       ORDER BY COALESCE(p.family_doctor_id = d.id, FALSE) DESC, MAX(rel.last_visit) DESC NULLS LAST`,
      [patientId]
    ),
    query<{ id: string; name: string; type: string; last_visit: string }>(
      `SELECT f.id, f.name, f.type, MAX(a.scheduled_at) AS last_visit
       FROM appointments a JOIN doctors d ON d.id = a.doctor_id
       JOIN facilities f ON f.id = COALESCE(a.facility_id, d.facility_id)
       WHERE a.patient_id = $1 AND a.status != 'cancelled'
       GROUP BY f.id, f.name, f.type ORDER BY MAX(a.scheduled_at) DESC`,
      [patientId]
    ),
    query<{ id: string; reason: string; created_at: string; expires_at: string; name: string; facility_name: string | null }>(
      `SELECT e.id, e.reason, e.created_at, e.expires_at, u.first_name || ' ' || u.last_name AS name, f.name AS facility_name
       FROM emergency_access e JOIN users u ON u.id = e.user_id LEFT JOIN facilities f ON f.id = e.facility_id
       WHERE e.patient_id = $1 ORDER BY e.created_at DESC LIMIT 20`,
      [patientId]
    ),
  ]);
  return { level: level as SharingLevel, doctors: doctors.rows, facilities: facilities.rows, emergencies: emergencies.rows };
}

export interface AccessLogRow {
  id: string; action: string; label: string; created_at: string;
  actor_name: string | null; actor_role: string | null; actor_detail: string | null; facility_name: string | null;
  emergency: boolean; reason: string | null; report_status: string | null; ip_address: string | null;
}

/**
 * Everything someone other than the patient did with the patient's record.
 * The patient's own actions are left out, and so are desk searches by name
 * (they only list identities, not the record).
 */
export async function getAccessLog(patientId: string, opts: { from?: string; to?: string; limit?: number } = {}): Promise<AccessLogRow[]> {
  const params: unknown[] = [patientId];
  let filter = "";
  if (opts.from) { params.push(opts.from); filter += ` AND l.created_at >= $${params.length}::date`; }
  if (opts.to) { params.push(opts.to); filter += ` AND l.created_at < ($${params.length}::date + 1)`; }
  params.push(Math.min(opts.limit ?? 300, 1000));
  const r = await query<Omit<AccessLogRow, "label">>(
    `SELECT l.id, l.action, l.created_at, host(l.ip_address::inet) AS ip_address,
            COALESCE(u.first_name || ' ' || u.last_name, l.metadata->>'client') AS actor_name, COALESCE(u.role, CASE WHEN l.metadata ? 'clientId' THEN 'hospital_system' END) AS actor_role,
            COALESCE(d.specialization, fs.job_title) AS actor_detail,
            COALESCE(fm.name, fd.name, ff.name, l.metadata->>'client') AS facility_name,
            (l.action = 'EMERGENCY_ACCESS' OR COALESCE(l.metadata->>'emergency', '') = 'true') AS emergency,
            l.metadata->>'reason' AS reason,
            ar.status AS report_status
     FROM audit_logs l
     LEFT JOIN users u ON u.id = l.user_id
     LEFT JOIN doctors d ON d.user_id = u.id
     LEFT JOIN facilities fd ON fd.id = d.facility_id
     LEFT JOIN facility_staff fs ON fs.user_id = u.id
     LEFT JOIN facilities ff ON ff.id = fs.facility_id
     LEFT JOIN facilities fm ON (l.metadata->>'facilityId') ~ '^[0-9a-f-]{36}$' AND fm.id = (l.metadata->>'facilityId')::uuid
     LEFT JOIN access_reports ar ON ar.audit_log_id = l.id
     WHERE l.patient_id = $1 AND (l.user_id IS NULL OR l.user_id != $1) ${filter}
       AND l.action != 'DESK_SEARCH'
     ORDER BY l.created_at DESC
     LIMIT $${params.length}`,
    params
  );
  return r.rows.map((x) => ({ ...x, label: ACCESS_ACTION_LABELS[x.action] ?? x.action.replace(/_/g, " ").toLowerCase() }));
}
