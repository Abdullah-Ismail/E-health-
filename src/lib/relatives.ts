// Condition updates for relatives while a patient is in hospital. The patient (or the hospital,
// when the patient cannot) chooses up to 5 eHealth account holders; ward staff post short
// updates (condition + a message), and each relative is notified. Relatives see only these
// updates, never the medical record.
import { query } from "@/lib/db";
import { createNotification } from "@/lib/notifications";
import { CONDITION_LABELS } from "@/lib/public-health";

export async function listRelatives(userId: string) {
  const [aboutMe, myRelatives] = await Promise.all([
    query(`SELECT c.id, c.relationship, c.created_at, u.first_name || ' ' || u.last_name AS name, f.name AS added_by_facility
           FROM relative_contacts c JOIN users u ON u.id = c.contact_user_id LEFT JOIN facilities f ON f.id = c.facility_id
           WHERE c.patient_id = $1 ORDER BY c.created_at`, [userId]),
    query(`SELECT c.id, c.relationship, u.first_name || ' ' || u.last_name AS name,
              COALESCE((SELECT json_agg(json_build_object('id', x.id, 'condition', x.condition, 'unit', x.unit, 'message', x.message,
                         'created_at', x.created_at, 'facility', f.name) ORDER BY x.created_at DESC)
                        FROM relative_updates x LEFT JOIN facilities f ON f.id = x.facility_id
                        WHERE x.patient_id = c.patient_id AND x.created_at >= c.created_at - INTERVAL '1 day'), '[]') AS updates
           FROM relative_contacts c JOIN users u ON u.id = c.patient_id
           WHERE c.contact_user_id = $1 ORDER BY u.first_name`, [userId]),
  ]);
  return { aboutMe: aboutMe.rows, myRelatives: myRelatives.rows };
}

/** Notify every chosen relative about a new update. Returns how many were told. */
export async function notifyRelatives(patientId: string, patientName: string, condition: string, facilityName: string) {
  const r = await query<{ contact_user_id: string }>("SELECT contact_user_id FROM relative_contacts WHERE patient_id = $1", [patientId]);
  for (const c of r.rows) {
    await createNotification(c.contact_user_id, "system", `Update about ${patientName}`,
      `${facilityName}: condition ${CONDITION_LABELS[condition]?.toLowerCase() ?? condition}. Open eHealth to read the message.`, { relativeOf: patientId });
  }
  return r.rows.length;
}
