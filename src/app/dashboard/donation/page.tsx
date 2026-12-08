"use client";
import { useEffect, useState } from "react";
import { HandHeart, Check } from "lucide-react";
import { PageHeader, Pill, fmtDate } from "@/components/portal-ui";
import { DONATION_KINDS, DONATION_LABELS, ORGANS, ORGAN_LABELS, type DonationKind } from "@/lib/public-health-shared";

interface Decl { kind: DonationKind; organs: string[]; family_informed: boolean; note: string | null; declared_at: string; withdrawn_at: string | null }

const ABOUT: Record<DonationKind, string> = {
  organ: "After death, your organs and tissues may save several lives. In Iraq the family is always asked too, so tell them your wish.",
  bone_marrow: "You may be called if your tissue type matches a patient with leukaemia or another blood disease. Ages 18 to 50.",
  blood: "We will tell you when your blood group is needed at a blood bank near you. One donation helps up to three people.",
};

/** Organ, bone marrow and blood donation declarations (e-Nabız "Organ bağışı", "Kemik iliği", "Kan bağışı"). */
export default function DonationPage() {
  const [items, setItems] = useState<Decl[]>([]);
  const [msg, setMsg] = useState("");
  useEffect(() => { fetch("/api/donation").then((r) => r.json()).then((d) => d.success && setItems(d.data)); }, []);
  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={HandHeart} title="Donation" subtitle="Declare that you want to be an organ, bone marrow or blood donor. You can change your mind at any time." />
      {msg && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</p>}
      <div className="space-y-4">
        {DONATION_KINDS.map((k) => <DonationCard key={k} kind={k} decl={items.find((i) => i.kind === k)} onChange={setItems} onError={setMsg} />)}
      </div>
      <p className="mt-6 text-xs text-slate-500">
        A declaration shows on your emergency card and to doctors treating you. It does not replace the legal consent steps of the Iraqi Ministry of Health; staff will still talk with your family.
      </p>
    </div>
  );
}

function DonationCard({ kind, decl, onChange, onError }: { kind: DonationKind; decl?: Decl; onChange: (d: Decl[]) => void; onError: (m: string) => void }) {
  const active = decl && !decl.withdrawn_at;
  const [open, setOpen] = useState(false);
  const [organs, setOrgans] = useState<string[]>(decl?.organs.length ? decl.organs : [...ORGANS]);
  const [family, setFamily] = useState(decl?.family_informed ?? false);
  const [confirm, setConfirm] = useState(false);

  async function save() {
    const d = await fetch("/api/donation", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, organs, family_informed: family, confirm }) }).then((r) => r.json());
    if (d.success) { onChange(d.data); setOpen(false); onError(""); } else onError(d.fields ? Object.values(d.fields).join(" · ") : d.error);
  }
  async function withdraw() {
    const d = await fetch(`/api/donation?kind=${kind}`, { method: "DELETE" }).then((r) => r.json());
    if (d.success) onChange(d.data); else onError(d.error);
  }

  return (
    <section className="card" data-donation={kind}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold text-slate-900">{DONATION_LABELS[kind]}</h2>
            {active && <Pill tone="green"><Check className="me-1 h-3.5 w-3.5" />Declared {fmtDate(decl!.declared_at)}</Pill>}
          </div>
          <p className="mt-1 text-sm text-slate-500">{ABOUT[kind]}</p>
          {active && kind === "organ" && <p className="mt-2 text-sm text-slate-700">{decl!.organs.map((o) => ORGAN_LABELS[o as keyof typeof ORGAN_LABELS] ?? o).join(", ")}</p>}
        </div>
        <div className="flex gap-2">
          {active ? (<>
            <button onClick={() => setOpen((o) => !o)} className="btn-secondary text-sm">Change</button>
            <button onClick={withdraw} className="btn-secondary text-sm text-red-600">Withdraw</button>
          </>) : <button onClick={() => setOpen((o) => !o)} className="btn-primary text-sm">Become a donor</button>}
        </div>
      </div>
      {open && (
        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-sm">
          {kind === "organ" && (
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {ORGANS.map((o) => (
                <label key={o} className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={organs.includes(o)} onChange={(e) => setOrgans(e.target.checked ? [...organs, o] : organs.filter((x) => x !== o))} /> {ORGAN_LABELS[o]}
                </label>
              ))}
            </div>
          )}
          <label className="flex items-center gap-2"><input type="checkbox" checked={family} onChange={(e) => setFamily(e.target.checked)} /> I have told my family about my wish</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> I make this declaration of my own free will</label>
          <button onClick={save} disabled={!confirm} className="btn-primary text-sm disabled:opacity-50">Save declaration</button>
        </div>
      )}
    </section>
  );
}
