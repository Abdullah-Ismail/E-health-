import { redirect } from "next/navigation";
import { Siren, Phone, Ambulance, ShieldAlert, Flame, Building2, UserRound, Droplet, AlertTriangle, HeartPulse, Cpu, HandHeart } from "lucide-react";
import { activeDonations, DONATION_LABELS } from "@/lib/public-health";
import { getSession } from "@/lib/auth";
import { query } from "@/lib/db";
import { PageHeader } from "@/components/portal-ui";
import EmergencyNotes from "@/components/EmergencyNotes";

export const dynamic = "force-dynamic";

// National emergency numbers (Iraq). Kept in one place so they can be checked and updated.
const NATIONAL = [
  { label: "Ambulance", number: "122", icon: Ambulance, tone: "bg-red-600" },
  { label: "Police", number: "104", icon: ShieldAlert, tone: "bg-blue-600" },
  { label: "Civil defence (fire)", number: "115", icon: Flame, tone: "bg-amber-600" },
];

export default async function EmergencyPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const u = session.user;

  const [ers, allergies, conditions, me, devices, donations] = await Promise.all([
    query<{ id: string; name: string; phone: string | null; district: string | null; ownership: string }>(
      `SELECT f.id, f.name, f.phone, f.district, f.ownership FROM facilities f
       WHERE f.emergency_room = TRUE
       ORDER BY (f.city = (SELECT f2.city FROM users p JOIN doctors d ON d.id = p.family_doctor_id JOIN facilities f2 ON f2.id = d.facility_id WHERE p.id = $1)) DESC NULLS LAST,
                f.ownership, f.name`, [u.id]),
    query<{ allergen: string; severity: string | null }>("SELECT allergen, severity FROM allergies WHERE patient_id = $1", [u.id]),
    query<{ description: string }>("SELECT DISTINCT description FROM diagnoses WHERE patient_id = $1 AND status = 'chronic'", [u.id]),
    query<{ emergency_contact_name: string | null; emergency_contact_phone: string | null }>(
      "SELECT emergency_contact_name, emergency_contact_phone FROM users WHERE id = $1", [u.id]),
    query<{ device_type: string; mri_safety: string }>("SELECT device_type, mri_safety FROM medical_devices WHERE patient_id = $1 AND removed_at IS NULL", [u.id]),
    activeDonations(u.id),
  ]);
  const contact = me.rows[0];

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={Siren} title="Emergency contacts" subtitle="In a life-threatening emergency call the ambulance first" />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {NATIONAL.map((n) => (
          <a key={n.number} href={`tel:${n.number}`} className={`flex items-center gap-4 rounded-2xl ${n.tone} p-5 text-white shadow-sm transition hover:opacity-90`}>
            <n.icon className="w-8 h-8 shrink-0" />
            <span>
              <span className="block text-3xl font-bold leading-none">{n.number}</span>
              <span className="mt-1 block text-sm opacity-90">{n.label}</span>
            </span>
          </a>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-5">
        <section className="card lg:col-span-3">
          <h2 className="mb-3 font-semibold text-slate-900">Hospitals with an emergency department</h2>
          <ul className="divide-y divide-slate-100">
            {ers.rows.map((f) => (
              <li key={f.id} className="flex items-center gap-3 py-3">
                <Building2 className="w-5 h-5 shrink-0 text-slate-400" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-900">{f.name}</div>
                  <div className="text-xs text-slate-500">{f.district} · {f.ownership === "public" ? "Public" : "Private"} · open 24 hours</div>
                </div>
                {f.phone && (
                  <a href={`tel:${f.phone.replace(/\s/g, "")}`} className="btn-secondary shrink-0 px-3 py-1.5 text-xs"><Phone className="w-3.5 h-3.5" /> {f.phone}</a>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="card lg:col-span-2">
          <h2 className="mb-1 font-semibold text-slate-900">My emergency information</h2>
          <p className="mb-4 text-xs text-slate-500">Emergency staff at any hospital can see this on your national record.</p>
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-3">
              <UserRound className="mt-0.5 w-4 h-4 shrink-0 text-slate-400" />
              <div>
                <div className="text-xs text-slate-400">Emergency contact</div>
                {contact?.emergency_contact_name ? (
                  <div className="text-slate-800">{contact.emergency_contact_name}
                    {contact.emergency_contact_phone && <a href={`tel:${contact.emergency_contact_phone}`} className="block text-health-700 hover:underline">{contact.emergency_contact_phone}</a>}
                  </div>
                ) : <div className="text-slate-500">Not set — add one in Settings</div>}
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Droplet className="mt-0.5 w-4 h-4 shrink-0 text-red-400" />
              <div><div className="text-xs text-slate-400">Blood type</div><div className="text-slate-800">{u.bloodType ?? "Unknown"}</div></div>
            </div>
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 w-4 h-4 shrink-0 text-amber-500" />
              <div>
                <div className="text-xs text-slate-400">Allergies</div>
                {allergies.rows.length ? allergies.rows.map((a) => (
                  <div key={a.allergen} className="text-slate-800">{a.allergen}{a.severity ? <span className="text-slate-500"> · {a.severity}</span> : null}</div>
                )) : <div className="text-slate-500">None recorded</div>}
              </div>
            </div>
            <div className="flex items-start gap-3">
              <HeartPulse className="mt-0.5 w-4 h-4 shrink-0 text-slate-400" />
              <div>
                <div className="text-xs text-slate-400">Chronic conditions</div>
                {conditions.rows.length ? conditions.rows.map((c) => <div key={c.description} className="text-slate-800">{c.description}</div>)
                  : <div className="text-slate-500">None recorded</div>}
              </div>
            </div>
            {devices.rows.length > 0 && (
              <div className="flex items-start gap-3">
                <Cpu className="mt-0.5 w-4 h-4 shrink-0 text-violet-500" />
                <div><div className="text-xs text-slate-400">Implants</div>
                  {devices.rows.map((d) => <div key={d.device_type} className="text-slate-800">{d.device_type}{d.mri_safety === "unsafe" ? <span className="font-medium text-red-600"> · no MRI</span> : null}</div>)}</div>
              </div>
            )}
            {donations.length > 0 && (
              <div className="flex items-start gap-3">
                <HandHeart className="mt-0.5 w-4 h-4 shrink-0 text-health-600" />
                <div><div className="text-xs text-slate-400">Donor</div><div className="text-slate-800">{donations.map((d) => DONATION_LABELS[d.kind]).join(", ")}</div></div>
              </div>
            )}
          </div>
        </section>
      </div>
      <div className="mt-6"><EmergencyNotes /></div>
    </div>
  );
}
