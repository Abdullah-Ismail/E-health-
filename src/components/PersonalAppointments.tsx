"use client";
import { useEffect, useState } from "react";
import { format } from "date-fns";
import { CalendarPlus, Trash2, MapPin } from "lucide-react";

interface P { id: string; scheduled_at: string; place: string; clinic: string | null; doctor_name: string | null; note: string | null }

/** Appointments booked outside eHealth (e-Nabız "Manually add an appointment"), so all visits are in one list. */
export default function PersonalAppointments() {
  const [items, setItems] = useState<P[]>([]);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ date: "", time: "09:00", place: "", clinic: "", doctor_name: "", note: "" });
  const [msg, setMsg] = useState("");
  useEffect(() => { fetch("/api/self/appointments").then((r) => r.json()).then((d) => d.success && setItems(d.data)); }, []);
  const upcoming = items.filter((x) => new Date(x.scheduled_at) >= new Date(Date.now() - 2 * 3600_000)).reverse();

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const d = await fetch("/api/self/appointments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      scheduled_at: new Date(`${f.date}T${f.time}`).toISOString(), place: f.place, clinic: f.clinic || null, doctor_name: f.doctor_name || null, note: f.note || null }) }).then((r) => r.json());
    if (d.success) { setItems(d.data.items); setOpen(false); setF({ date: "", time: "09:00", place: "", clinic: "", doctor_name: "", note: "" }); setMsg(""); } else setMsg(d.error);
  }
  async function remove(id: string) { const d = await fetch(`/api/self/appointments/${id}`, { method: "DELETE" }).then((r) => r.json()); if (d.success) setItems(d.data.items); }

  return (
    <div className="mb-8">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold text-slate-700">Booked elsewhere</h2>
        <button className="btn-secondary text-xs" onClick={() => setOpen((o) => !o)}><CalendarPlus className="w-4 h-4" /> Add an appointment booked elsewhere</button>
      </div>
      {open && (
        <form onSubmit={add} className="card mb-3 grid gap-3 sm:grid-cols-3">
          <div><label className="label" htmlFor="pa-date">Date</label><input id="pa-date" type="date" required className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
          <div><label className="label" htmlFor="pa-time">Time</label><input id="pa-time" type="time" required className="input" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></div>
          <div><label className="label" htmlFor="pa-place">Hospital or clinic</label><input id="pa-place" required maxLength={160} className="input" value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} /></div>
          <div><label className="label" htmlFor="pa-clinic">Department (optional)</label><input id="pa-clinic" maxLength={120} className="input" value={f.clinic} onChange={(e) => setF({ ...f, clinic: e.target.value })} /></div>
          <div><label className="label" htmlFor="pa-doc">Doctor (optional)</label><input id="pa-doc" maxLength={120} className="input" value={f.doctor_name} onChange={(e) => setF({ ...f, doctor_name: e.target.value })} /></div>
          <div><label className="label" htmlFor="pa-note">Note (optional)</label><input id="pa-note" maxLength={1000} className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
          {msg && <p className="text-sm text-red-600 sm:col-span-3">{msg}</p>}
          <div className="sm:col-span-3"><button className="btn-primary">Save</button></div>
        </form>
      )}
      {upcoming.length === 0 ? <p className="text-sm text-slate-500">None. Add private or out-of-town appointments to keep everything in one place.</p> : (
        <div className="space-y-2">{upcoming.map((x) => (
          <div key={x.id} className="card flex items-center gap-4 py-3">
            <MapPin className="w-5 h-5 text-slate-400" />
            <div className="min-w-0 flex-1">
              <div className="font-medium text-slate-900">{x.place}{x.clinic ? ` · ${x.clinic}` : ""}</div>
              <div className="text-xs text-slate-500">{format(new Date(x.scheduled_at), "EEE d MMM yyyy, HH:mm")}{x.doctor_name ? ` · ${x.doctor_name}` : ""}{x.note ? ` · ${x.note}` : ""}</div>
            </div>
            <button className="text-slate-400 hover:text-red-600" aria-label="Delete" onClick={() => remove(x.id)}><Trash2 className="w-4 h-4" /></button>
          </div>))}</div>
      )}
    </div>
  );
}
