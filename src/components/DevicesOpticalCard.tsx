"use client";
import { useState } from "react";
import { format } from "date-fns";
import { Cpu, Glasses, Plus, X } from "lucide-react";

/* eslint-disable @typescript-eslint/no-explicit-any */
const num = (v: string) => (v.trim() === "" ? null : Number(v));
const dio = (v: any) => (v == null ? "—" : `${Number(v) > 0 ? "+" : ""}${Number(v).toFixed(2)}`);

/** Doctor chart: implants and devices, glasses prescriptions, with forms to add them. */
export default function DevicesOpticalCard({ patientId, devices = [], optical = [], onSaved }: { patientId: string; devices?: any[]; optical?: any[]; onSaved: () => void }) {
  const [form, setForm] = useState<"" | "device" | "optical">("");
  const [d, setD] = useState({ deviceType: "", bodySite: "", implantedAt: "", manufacturer: "", model: "", serialNumber: "", mriSafety: "unknown", notes: "" });
  const [o, setO] = useState({ lensType: "glasses", reSph: "", reCyl: "", reAxis: "", leSph: "", leCyl: "", leAxis: "", addPower: "", pdMm: "", notes: "" });
  const [msg, setMsg] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const body = form === "device" ? d : {
      lensType: o.lensType, reSph: num(o.reSph), reCyl: num(o.reCyl), reAxis: num(o.reAxis), leSph: num(o.leSph), leCyl: num(o.leCyl), leAxis: num(o.leAxis),
      addPower: num(o.addPower), pdMm: num(o.pdMm), notes: o.notes,
    };
    const r = await fetch(`/api/doctor/patients/${patientId}/${form === "device" ? "devices" : "optical"}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json());
    if (r.success) { setForm(""); setMsg(""); onSaved(); } else setMsg(r.fields ? Object.entries(r.fields).map(([k, v]) => `${k}: ${v}`).join(" · ") : r.error);
  }
  const inp = "input text-sm";

  return (
    <div className="card" data-card="devices-optical">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Cpu className="h-5 w-5 text-violet-600" /><h2 className="font-semibold text-slate-900">Devices, implants and glasses</h2>
        <div className="ms-auto flex gap-2">
          <button onClick={() => setForm(form === "device" ? "" : "device")} className="btn-secondary px-3 py-1.5 text-xs">{form === "device" ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />} Device</button>
          <button onClick={() => setForm(form === "optical" ? "" : "optical")} className="btn-secondary px-3 py-1.5 text-xs">{form === "optical" ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />} Glasses</button>
        </div>
      </div>
      {form === "device" && (
        <form onSubmit={save} className="mb-4 grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-3">
          <input className={inp} placeholder="Device, e.g. Pacemaker" value={d.deviceType} onChange={(e) => setD({ ...d, deviceType: e.target.value })} required />
          <input className={inp} placeholder="Body site" value={d.bodySite} onChange={(e) => setD({ ...d, bodySite: e.target.value })} />
          <input className={inp} type="date" value={d.implantedAt} onChange={(e) => setD({ ...d, implantedAt: e.target.value })} aria-label="Implanted on" />
          <input className={inp} placeholder="Manufacturer" value={d.manufacturer} onChange={(e) => setD({ ...d, manufacturer: e.target.value })} />
          <input className={inp} placeholder="Model" value={d.model} onChange={(e) => setD({ ...d, model: e.target.value })} />
          <input className={inp} placeholder="Serial number" value={d.serialNumber} onChange={(e) => setD({ ...d, serialNumber: e.target.value })} />
          <select className={inp} value={d.mriSafety} onChange={(e) => setD({ ...d, mriSafety: e.target.value })} aria-label="MRI safety">
            <option value="unknown">MRI safety unknown</option><option value="safe">MRI safe</option><option value="conditional">MRI conditional</option><option value="unsafe">MRI unsafe</option>
          </select>
          <input className={`${inp} sm:col-span-2`} placeholder="Notes" value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} />
          <button className="btn-primary text-sm sm:col-span-3">Save device</button>
        </form>
      )}
      {form === "optical" && (
        <form onSubmit={save} className="mb-4 space-y-2 rounded-xl bg-slate-50 p-3 text-sm">
          <select className={inp} value={o.lensType} onChange={(e) => setO({ ...o, lensType: e.target.value })} aria-label="Lens type"><option value="glasses">Glasses</option><option value="contact">Contact lenses</option></select>
          {(["re", "le"] as const).map((eye) => (
            <div key={eye} className="flex flex-wrap items-center gap-2">
              <span className="w-10 text-slate-600">{eye === "re" ? "Right" : "Left"}</span>
              {(["Sph", "Cyl", "Axis"] as const).map((k) => (
                <input key={k} className={`${inp} w-24`} type="number" step={k === "Axis" ? 1 : 0.25} placeholder={k === "Sph" ? "Sphere" : k === "Cyl" ? "Cylinder" : "Axis"}
                  value={(o as any)[eye + k]} onChange={(e) => setO({ ...o, [eye + k]: e.target.value })} />
              ))}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <input className={`${inp} w-24`} type="number" step={0.25} placeholder="Add" value={o.addPower} onChange={(e) => setO({ ...o, addPower: e.target.value })} />
            <input className={`${inp} w-24`} type="number" step={0.5} placeholder="PD mm" value={o.pdMm} onChange={(e) => setO({ ...o, pdMm: e.target.value })} />
            <input className={`${inp} flex-1`} placeholder="Notes" value={o.notes} onChange={(e) => setO({ ...o, notes: e.target.value })} />
          </div>
          <button className="btn-primary text-sm">Save prescription</button>
        </form>
      )}
      {msg && <p className="mb-2 text-sm text-red-600">{msg}</p>}
      {devices.length === 0 && optical.length === 0 ? <p className="text-sm text-slate-400">None recorded.</p> : (
        <div className="grid gap-4 md:grid-cols-2 text-sm">
          <ul className="space-y-1.5">
            {devices.map((x) => (
              <li key={x.id} className={x.removed_at ? "text-slate-400 line-through" : "text-slate-800"}>
                {x.device_type}{x.body_site ? ` · ${x.body_site}` : ""} <span className="text-xs text-slate-500">({x.mri_safety === "unsafe" ? "NO MRI" : `MRI ${x.mri_safety}`}{x.implanted_at ? `, ${format(new Date(x.implanted_at), "MMM yyyy")}` : ""})</span>
              </li>
            ))}
          </ul>
          {optical[0] && (
            <div><Glasses className="me-1 inline h-4 w-4 text-slate-400" />{optical[0].lens_type === "contact" ? "Contacts" : "Glasses"} {format(new Date(optical[0].prescribed_at), "d MMM yyyy")}:
              <span className="ms-1 font-mono text-xs">R {dio(optical[0].re_sph)} {dio(optical[0].re_cyl)} × {optical[0].re_axis ?? "—"} · L {dio(optical[0].le_sph)} {dio(optical[0].le_cyl)} × {optical[0].le_axis ?? "—"}</span></div>
          )}
        </div>
      )}
    </div>
  );
}
