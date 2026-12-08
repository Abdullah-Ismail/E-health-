"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Lock, ShieldCheck, UserX, UserCheck, Building2, Siren, History, Check } from "lucide-react";
import { PageHeader, Pill, fmtDate } from "@/components/portal-ui";
import ProtectionCard from "@/components/ProtectionCard";

type Level = "all_care" | "treating" | "family" | "none";

const LEVELS: { id: Level; title: string; body: string }[] = [
  { id: "all_care", title: "My care team", body: "My family doctor, every doctor who has treated me, and the staff of hospitals and clinics where I have a visit." },
  { id: "treating", title: "Only doctors who examined me", body: "My family doctor and doctors I have had a visit with. Hospital staff only on the day I am there." },
  { id: "family", title: "Only my family doctor", body: "Only the family doctor at my primary health care centre." },
  { id: "none", title: "Nobody", body: "No one can open my record. In an emergency a doctor can still open it, must give a reason, and I am told." },
];

interface Overview {
  level: Level;
  doctors: { doctor_id: string; name: string; specialization: string; facility_name: string | null; is_family: boolean; last_visit: string | null; blocked: boolean }[];
  facilities: { id: string; name: string; type: string; last_visit: string }[];
  emergencies: { id: string; reason: string; created_at: string; expires_at: string; name: string; facility_name: string | null }[];
}

export default function PrivacyPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [toast, setToast] = useState("");

  const load = () => fetch("/api/privacy/settings").then((r) => r.json()).then((d) => d.success && setData(d.data));
  useEffect(() => { load(); }, []);
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(""), 3000); };

  async function setLevel(level: Level) {
    setSaving(level);
    const r = await fetch("/api/privacy/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ level }) });
    const d = await r.json();
    setSaving(null);
    if (d.success) { setData(d.data); say("Saved"); } else say(d.error || "Could not save");
  }

  async function toggleBlock(doctorId: string, blocked: boolean) {
    setSaving(doctorId);
    const r = blocked
      ? await fetch(`/api/privacy/blocks/${doctorId}`, { method: "DELETE" })
      : await fetch("/api/privacy/blocks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ doctorId }) });
    const d = await r.json();
    setSaving(null);
    if (d.success) { await load(); say(blocked ? "Doctor unblocked" : "Doctor blocked"); } else say(d.error || "Could not save");
  }

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={Lock} title="Who can see my record" subtitle="You decide which doctors and facilities can open your health record">
        <Link href="/dashboard/access-log" className="btn-secondary"><History className="w-4 h-4" /> Who opened my record</Link>
      </PageHeader>

      {!data ? <div className="card text-sm text-slate-500">Loading…</div> : (
        <div className="space-y-6">
          <section className="card">
            <h2 className="font-semibold text-slate-900">Who can open my record</h2>
            <p className="mt-1 text-sm text-slate-500">Results and reports are still saved to your record whatever you choose. This only controls who can read it.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Who can open my record">
              {LEVELS.map((l) => {
                const on = data.level === l.id;
                return (
                  <button key={l.id} type="button" role="radio" aria-checked={on} disabled={!!saving} onClick={() => !on && setLevel(l.id)}
                    className={`rounded-2xl border p-4 text-start transition ${on ? "border-health-500 bg-health-50 ring-1 ring-health-400" : "border-slate-200 hover:bg-slate-50"}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900">{l.title}</span>
                      {on ? <Check className="w-4 h-4 text-health-600" /> : saving === l.id ? <span className="text-xs text-slate-400">Saving…</span> : null}
                    </div>
                    <p className="mt-1 text-sm text-slate-600">{l.body}</p>
                    {l.id === "all_care" && <span className="mt-2 inline-block text-xs text-slate-400">Default</span>}
                  </button>
                );
              })}
            </div>
            {data.level === "none" && (
              <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
                Doctors who treat you will not see your allergies, medicines or past results unless they use emergency access. Think about choosing &ldquo;Only doctors who examined me&rdquo; instead.
              </p>
            )}
          </section>

          <ProtectionCard />

          <section className="card">
            <h2 className="font-semibold text-slate-900">Doctors linked to my care</h2>
            <p className="mt-1 text-sm text-slate-500">Block a doctor to stop them opening your record, whatever you chose above.</p>
            <ul className="mt-4 divide-y divide-slate-100">
              {data.doctors.length === 0 && <li className="py-3 text-sm text-slate-500">No doctors yet.</li>}
              {data.doctors.map((d) => (
                <li key={d.doctor_id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-900">Dr. {d.name}</span>
                      {d.is_family && <Pill tone="green">Family doctor</Pill>}
                      {d.blocked && <Pill tone="red">Blocked</Pill>}
                    </div>
                    <div className="text-xs text-slate-500">{d.specialization}{d.facility_name ? ` · ${d.facility_name}` : ""}{d.last_visit ? ` · last visit ${fmtDate(d.last_visit)}` : ""}</div>
                  </div>
                  {!d.is_family && (
                    <button onClick={() => toggleBlock(d.doctor_id, d.blocked)} disabled={saving === d.doctor_id}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${d.blocked ? "border-slate-200 text-slate-700 hover:bg-slate-50" : "border-red-200 text-red-700 hover:bg-red-50"}`}>
                      {d.blocked ? <><UserCheck className="w-3.5 h-3.5" /> Unblock</> : <><UserX className="w-3.5 h-3.5" /> Block</>}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className="card">
            <h2 className="font-semibold text-slate-900">Facilities where I have been seen</h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {data.facilities.length === 0 && <li className="text-sm text-slate-500">None yet.</li>}
              {data.facilities.map((f) => (
                <li key={f.id} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  <Building2 className="w-4 h-4 shrink-0 text-slate-400" />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <span className="text-xs text-slate-400">{fmtDate(f.last_visit)}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="card">
            <h2 className="flex items-center gap-2 font-semibold text-slate-900"><Siren className="w-4 h-4 text-red-600" /> Emergency access</h2>
            <p className="mt-1 text-sm text-slate-500">When a doctor opens your record in an emergency, it shows here with the reason they gave.</p>
            <ul className="mt-3 divide-y divide-slate-100">
              {data.emergencies.length === 0 && <li className="py-2 text-sm text-slate-500 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-health-600" /> No emergency access to your record.</li>}
              {data.emergencies.map((e) => (
                <li key={e.id} className="py-2 text-sm">
                  <div className="font-medium text-slate-900">{e.name}{e.facility_name ? ` · ${e.facility_name}` : ""}</div>
                  <div className="text-slate-600">&ldquo;{e.reason}&rdquo;</div>
                  <div className="text-xs text-slate-400">{fmtDate(e.created_at, "d MMM yyyy, HH:mm")} · open until {fmtDate(e.expires_at, "HH:mm")}</div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
      {toast && <div className="fixed bottom-6 end-6 rounded-xl bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">{toast}</div>}
    </div>
  );
}
