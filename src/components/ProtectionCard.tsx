"use client";
import { useEffect, useState } from "react";
import { LockKeyhole, EyeOff } from "lucide-react";

/** Privacy page: sections that need an SMS code, and hiding my name on waiting-room screens. */
export default function ProtectionCard() {
  const [d, setD] = useState<{ lockedSections: string[]; hideNameOnScreens: boolean; sections: { id: string; label: string }[] } | null>(null);
  const [saved, setSaved] = useState("");
  useEffect(() => { fetch("/api/privacy/protection").then((r) => r.json()).then((x) => x.success && setD(x.data)); }, []);

  async function save(patch: object) {
    const x = await fetch("/api/privacy/protection", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) }).then((r) => r.json());
    if (x.success) { setD(x.data); setSaved("Saved"); setTimeout(() => setSaved(""), 2000); } else setSaved(x.error);
  }
  if (!d) return null;
  const toggle = (id: string) => save({ lockedSections: d.lockedSections.includes(id) ? d.lockedSections.filter((s) => s !== id) : [...d.lockedSections, id] });

  return (
    <section id="protection" className="card">
      <h2 className="flex items-center gap-2 font-semibold text-slate-900"><LockKeyhole className="w-4 h-4 text-health-600" /> Extra protection {saved && <span className="text-xs font-normal text-slate-400">{saved}</span>}</h2>
      <p className="mt-1 text-sm text-slate-500">Ask for a code sent to my phone before these sections open, even when I am signed in. One code opens them for 15 minutes.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-4">
        {d.sections.map((s) => (
          <label key={s.id} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm ${d.lockedSections.includes(s.id) ? "border-health-500 bg-health-50" : "border-slate-200"}`}>
            <input type="checkbox" checked={d.lockedSections.includes(s.id)} onChange={() => toggle(s.id)} /> {s.label}
          </label>
        ))}
      </div>
      <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm">
        <input type="checkbox" className="mt-1" checked={d.hideNameOnScreens} onChange={(e) => save({ hideNameOnScreens: e.target.checked })} />
        <span><span className="flex items-center gap-1.5 font-medium text-slate-900"><EyeOff className="w-4 h-4" /> Hide my name on waiting-room screens</span>
          <span className="text-slate-600">Hospital and clinic screens that call patients show only my ticket number and initials with stars, like A*** J***.</span></span>
      </label>
    </section>
  );
}
