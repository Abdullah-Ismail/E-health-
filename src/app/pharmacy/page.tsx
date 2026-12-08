"use client";
import DutyRota from "@/components/DutyRota";
import { useEffect, useState } from "react";
import { format } from "date-fns";
import { Search, AlertTriangle, CheckCircle2, Pill, ScanLine, Clock } from "lucide-react";

interface Line { id: string; name: string; dosage: string; frequency: string; duration: string | null; quantity: number | null; instructions: string | null; atc_code: string | null; dispensed: number }
interface Rx { id: string; rx_code: string; status: string; issued_at: string; valid_until: string; expired: boolean; doctor_name: string | null; specialization: string | null; facility_name: string | null;
  medications: Line[]; history: { at: string; pharmacy: string | null; name: string; quantity: number; product: string | null }[] }
interface Result { patient: { first_name: string; last_name: string; national_id: string; age: number; gender: string }; allergies: { allergen: string; severity: string | null; reaction: string | null }[];
  activeMedications: { name: string; dosage: string }[]; prescriptions: Rx[] }

export default function PharmacyPage() {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<Result | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [qty, setQty] = useState<Record<string, number>>({});
  const [product, setProduct] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [today, setToday] = useState<any[]>([]);

  const loadToday = () => fetch("/api/pharmacy/today").then((r) => r.json()).then((d) => d.success && setToday(d.data.items));
  useEffect(() => { loadToday(); }, []);

  async function lookup(e?: React.FormEvent, again = false) {
    e?.preventDefault();
    setBusy("lookup"); setErr(""); if (!again) setMsg("");
    const d = await fetch("/api/pharmacy/lookup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q }) }).then((r) => r.json());
    setBusy("");
    if (!d.success) { setErr(d.error); setRes(null); return; }
    setRes(d.data);
    const init: Record<string, number> = {};
    for (const rx of d.data.prescriptions as Rx[]) for (const m of rx.medications) init[m.id] = Math.max(0, (m.quantity ?? 1) - m.dispensed);
    setQty(init);
  }

  async function dispense(rx: Rx) {
    const lines = rx.medications.filter((m) => (qty[m.id] ?? 0) > 0).map((m) => ({ medicationId: m.id, quantity: qty[m.id], product: product[m.id] || "" }));
    if (!lines.length) { setErr("Set a quantity for at least one medicine"); return; }
    setBusy(rx.id); setErr("");
    const d = await fetch(`/api/pharmacy/prescriptions/${rx.id}/dispense`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lines }) }).then((r) => r.json());
    setBusy("");
    if (!d.success) { setErr(d.error); return; }
    setMsg(`${d.message}: prescription ${rx.rx_code}. The patient has been notified.`);
    loadToday();
    lookup(undefined, true);
  }

  return (
    <div className="mx-auto max-w-6xl gap-6 p-4 sm:p-6 lg:grid lg:grid-cols-[1fr_300px]">
      <div className="space-y-4">
        <form onSubmit={lookup} className="card flex flex-wrap items-end gap-3 p-4">
          <div className="min-w-[260px] flex-1">
            <label className="label" htmlFor="q">National ID, prescription code, or scan the patient&apos;s QR</label>
            <div className="relative">
              <ScanLine className="absolute start-3 top-2.5 w-4 h-4 text-slate-400" />
              <input id="q" autoFocus className="input ps-9 font-mono" value={q} onChange={(e) => setQ(e.target.value)} placeholder="219850790001 or 7F3A9C21" />
            </div>
          </div>
          <button className="btn-primary bg-amber-600 hover:bg-amber-700 focus:ring-amber-400" disabled={busy === "lookup"}><Search className="w-4 h-4" /> {busy === "lookup" ? "Searching…" : "Find prescriptions"}</button>
        </form>

        {err && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        {msg && <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{msg}</div>}

        {res && (
          <>
            <div className="card p-5">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h2 className="text-lg font-semibold text-slate-900">{res.patient.first_name} {res.patient.last_name}</h2>
                <span className="text-sm text-slate-500">{res.patient.age} years · {res.patient.gender} · ID {res.patient.national_id}</span>
              </div>
              {res.allergies.length > 0 ? (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  <AlertTriangle className="mt-0.5 w-4 h-4 shrink-0" />
                  <div><b>Allergies:</b> {res.allergies.map((a) => `${a.allergen}${a.severity ? ` (${a.severity})` : ""}`).join(", ")}</div>
                </div>
              ) : <div className="mt-3 text-sm text-slate-500">No known allergies on record.</div>}
              {res.activeMedications.length > 0 && <div className="mt-2 text-xs text-slate-500"><b>Already taking:</b> {res.activeMedications.map((m) => `${m.name} ${m.dosage}`).join(" · ")}</div>}
            </div>

            {res.prescriptions.length === 0 && <div className="card text-sm text-slate-500">No valid prescriptions to dispense.</div>}
            {res.prescriptions.map((rx) => {
              const open = !rx.expired && (rx.status === "active" || rx.status === "partially_dispensed");
              return (
                <div key={rx.id} className="card p-0">
                  <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3">
                    <span className="rounded-lg bg-amber-50 px-2 py-1 font-mono text-sm font-semibold text-amber-800">{rx.rx_code}</span>
                    <div className="min-w-0 flex-1 text-sm text-slate-600">
                      Dr. {rx.doctor_name}{rx.specialization ? ` · ${rx.specialization}` : ""}{rx.facility_name ? ` · ${rx.facility_name}` : ""}
                      <div className="text-xs text-slate-400">Issued {format(new Date(rx.issued_at), "d MMM yyyy")} · valid until {format(new Date(rx.valid_until), "d MMM yyyy")}</div>
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${rx.expired ? "bg-slate-100 text-slate-600" : rx.status === "dispensed" ? "bg-emerald-100 text-emerald-800" : rx.status === "partially_dispensed" ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-800"}`}>
                      {rx.expired ? "Expired" : rx.status.replace("_", " ")}
                    </span>
                  </div>
                  <table className="w-full text-sm">
                    <thead className="text-xs text-slate-400"><tr><th className="px-5 py-2 text-start font-medium">Medicine</th><th className="px-3 py-2 text-start font-medium">Prescribed</th><th className="px-3 py-2 text-start font-medium">Given</th>{open && <th className="px-3 py-2 text-start font-medium">Give now</th>}{open && <th className="px-5 py-2 text-start font-medium">Product given (optional)</th>}</tr></thead>
                    <tbody className="divide-y divide-slate-50">
                      {rx.medications.map((m) => {
                        const max = m.quantity ?? 1, left = Math.max(0, max - m.dispensed);
                        return (
                          <tr key={m.id}>
                            <td className="px-5 py-2.5">
                              <div className="font-medium text-slate-900">{m.name} <span className="font-normal text-slate-500">{m.dosage}</span>{m.atc_code && <span className="ms-1.5 font-mono text-[10px] text-slate-400">ATC {m.atc_code}</span>}</div>
                              <div className="text-xs text-slate-500">{m.frequency}{m.duration ? ` · ${m.duration}` : ""}{m.instructions ? ` · ${m.instructions}` : ""}</div>
                            </td>
                            <td className="px-3 py-2.5 text-slate-600">{m.quantity ?? "1 pack"}</td>
                            <td className="px-3 py-2.5">{m.dispensed > 0 ? <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="w-3.5 h-3.5" />{m.dispensed}</span> : <span className="text-slate-400">0</span>}</td>
                            {open && <td className="px-3 py-2.5"><input type="number" min={0} max={left} disabled={left === 0} value={qty[m.id] ?? 0} onChange={(e) => setQty({ ...qty, [m.id]: Math.min(left, Math.max(0, Number(e.target.value))) })} className="input w-20 py-1" aria-label={`Quantity of ${m.name}`} /></td>}
                            {open && <td className="px-5 py-2.5"><input disabled={left === 0} value={product[m.id] ?? ""} onChange={(e) => setProduct({ ...product, [m.id]: e.target.value })} className="input py-1" placeholder="Brand / generic" /></td>}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {rx.history.length > 0 && (
                    <div className="border-t border-slate-100 px-5 py-2 text-xs text-slate-500">
                      {rx.history.map((h, i) => <div key={i}>{format(new Date(h.at), "d MMM HH:mm")} · {h.pharmacy} · {h.name} × {h.quantity}{h.product ? ` (${h.product})` : ""}</div>)}
                    </div>
                  )}
                  {open && (
                    <div className="flex justify-end border-t border-slate-100 px-5 py-3">
                      <button onClick={() => dispense(rx)} disabled={busy === rx.id} className="btn-primary bg-amber-600 hover:bg-amber-700 focus:ring-amber-400"><Pill className="w-4 h-4" /> {busy === rx.id ? "Saving…" : "Dispense"}</button>
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>

      <div className="h-fit">
      <aside className="card mt-4 p-4 lg:mt-0">
        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900"><Clock className="w-4 h-4 text-amber-600" /> Dispensed today</h2>
        {today.length === 0 ? <p className="text-xs text-slate-400">Nothing yet today.</p> : (
          <ul className="space-y-2 text-xs">
            {today.map((t) => <li key={t.id} className="border-b border-slate-50 pb-1.5"><div className="font-medium text-slate-800">{t.name} {t.dosage} × {t.quantity}</div><div className="text-slate-400">{format(new Date(t.dispensed_at), "HH:mm")} · {t.patient} · {t.rx_code}</div></li>)}
          </ul>
        )}
      </aside>
      <DutyRota />
      </div>
    </div>
  );
}
