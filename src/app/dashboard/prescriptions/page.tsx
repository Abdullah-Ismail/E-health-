"use client";
import { useCallback, useEffect, useState } from "react";
import { Pill, Download, CheckCircle, XCircle, Send, ShieldAlert, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { format } from "date-fns";

interface RxMed { atc_code?: string | null; id: string; name: string; dosage: string; frequency: string; duration: string | null; quantity: number | null; instructions: string | null; }
interface RxRow {
  id: string; issued_at: string; valid_until: string; status: string; rx_code?: string | null;
  pharmacy_name: string | null;
  doctor_first_name: string | null; doctor_last_name: string | null;
  medications: RxMed[];
}
interface Pharmacy { id: string; name: string; address: string | null; }
interface Interaction { medications: string[]; severity: string; description: string; watchFor: string; }

const statusBadge = (s: string) => ({
  active: "bg-green-100 text-green-800",
  expired: "bg-red-100 text-red-700",
  dispensed: "bg-blue-100 text-blue-800",
  partially_dispensed: "bg-amber-100 text-amber-800",
  cancelled: "bg-slate-100 text-slate-600",
}[s] || "bg-slate-100 text-slate-600");

const severityColor = (s: string) => ({
  high: "border-red-200 bg-red-50 text-red-800",
  severe: "border-red-200 bg-red-50 text-red-800",
  moderate: "border-amber-200 bg-amber-50 text-amber-800",
  low: "border-blue-200 bg-blue-50 text-blue-800",
  mild: "border-blue-200 bg-blue-50 text-blue-800",
}[s.toLowerCase()] || "border-slate-200 bg-slate-50 text-slate-700");

export default function PrescriptionsPage() {
  const [rows, setRows] = useState<RxRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<RxRow | null>(null);
  const [nationalId, setNationalId] = useState("");
  const [toast, setToast] = useState("");
  const [pharmacies, setPharmacies] = useState<Pharmacy[]>([]);
  const [sendFor, setSendFor] = useState<RxRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [interactions, setInteractions] = useState<{ loading: boolean; items: Interaction[]; summary: string } | null>(null);

  const showToast = (m: string) => { setToast(m); setTimeout(() => setToast(""), 4000); };

  const load = useCallback(async () => {
    const [rxRes, meRes] = await Promise.all([
      fetch("/api/prescriptions").then(r => r.json()),
      fetch("/api/user/profile").then(r => r.json()),
    ]);
    if (rxRes.success) setRows(rxRes.data);
    if (meRes.success) setNationalId(meRes.data.nationalId || "");
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function openSendModal(rx: RxRow) {
    setSendFor(rx);
    if (pharmacies.length === 0) {
      const res = await fetch("/api/map/places?type=pharmacy");
      const data = await res.json();
      if (data.success) setPharmacies(data.data);
    }
  }

  async function sendToPharmacy(pharmacyId: string) {
    if (!sendFor) return;
    setBusy(true);
    const res = await fetch(`/api/prescriptions/${sendFor.id}/send`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pharmacyId }),
    });
    const data = await res.json();
    setBusy(false);
    setSendFor(null);
    if (data.success) { showToast(data.message || `Prescription sent to ${data.data.pharmacyName}`); load(); }
    else showToast(data.error || "Failed to send prescription");
  }

  async function checkInteractions() {
    setInteractions({ loading: true, items: [], summary: "" });
    const res = await fetch("/api/assistant/interactions", { method: "POST" });
    const data = await res.json();
    if (data.success) setInteractions({ loading: false, items: data.data.interactions || [], summary: data.data.summary || "" });
    else setInteractions({ loading: false, items: [], summary: data.error || "Interaction check unavailable right now." });
  }

  if (loading) return <div className="p-8 text-slate-500 text-sm">Loading prescriptions…</div>;

  return (
    <div className="p-8">
      {toast && <div className="fixed top-4 right-4 z-[60] rounded-xl bg-slate-900 text-white text-sm px-4 py-3 shadow-lg">{toast}</div>}

      <div className="flex items-center justify-between mb-8 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Prescriptions</h1>
          <p className="text-slate-500 text-sm mt-1">Your digital prescriptions and medication history</p>
        </div>
        <button onClick={checkInteractions} className="btn-secondary text-sm">
          <ShieldAlert className="w-4 h-4" /> Check interactions
        </button>
      </div>

      {rows.length === 0 && <p className="text-sm text-slate-500">No prescriptions on file.</p>}

      <div className="space-y-4">
        {rows.map(rx => (
          <div key={rx.id} className="card">
            <div className="flex items-center gap-4 flex-wrap">
              <div className="rounded-xl bg-health-50 p-3"><Pill className="w-5 h-5 text-health-600" /></div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-slate-900">RX-{rx.id.slice(0, 8).toUpperCase()}</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadge(rx.status)}`}>{rx.status.replace("_", " ")}</span>
                  {rx.pharmacy_name && <span className="text-xs text-slate-400 flex items-center gap-1"><CheckCircle className="w-3 h-3 text-green-500" /> Sent to {rx.pharmacy_name}</span>}
                </div>
                <div className="text-sm text-slate-500 mt-0.5">
                  {rx.doctor_first_name ? `Dr. ${rx.doctor_first_name} ${rx.doctor_last_name}` : "Unknown prescriber"} ·
                  issued {format(new Date(rx.issued_at), "d MMM yyyy")} · valid until {format(new Date(rx.valid_until), "d MMM yyyy")}
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  {rx.medications.map(m => `${m.name} ${m.dosage}`).join(" · ")}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button onClick={() => setSelected(rx)} className="btn-secondary text-xs px-3 py-1.5">Details & QR</button>
                <a href={`/api/prescriptions/${rx.id}/pdf`} className="btn-secondary text-xs px-3 py-1.5">
                  <Download className="w-3.5 h-3.5" /> PDF
                </a>
                {rx.status === "active" && (
                  <button onClick={() => openSendModal(rx)} className="btn-primary text-xs px-3 py-1.5">
                    <Send className="w-3.5 h-3.5" /> Send to pharmacy
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Detail + QR modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={() => setSelected(null)}>
          <div className="card max-w-lg w-full max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-slate-900">Prescription <span className="font-mono">{selected.rx_code ?? selected.id.slice(0, 8).toUpperCase()}</span></h3>
              <button onClick={() => setSelected(null)} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            <div className="flex justify-center mb-4">
              <div className="rounded-xl border border-slate-200 p-4 bg-white">
                <QRCodeSVG value={JSON.stringify({ prescriptionId: selected.id, nationalId })} size={160} />
              </div>
            </div>
            <p className="text-center text-xs text-slate-400 mb-5">Show this QR at any pharmacy, or give them your national ID and the code <b className="font-mono text-slate-600">{selected.rx_code}</b></p>
            <div className="space-y-3">
              {selected.medications.map(m => (
                <div key={m.id} className="rounded-xl bg-slate-50 p-3">
                  <div className="font-medium text-slate-900 text-sm">{m.name} <span className="text-slate-400">{m.dosage}</span>{m.atc_code && <span className="ms-2 font-mono text-[10px] font-normal text-slate-400" title="WHO ATC code">ATC {m.atc_code}</span>}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{m.frequency}{m.duration ? ` · ${m.duration}` : ""}{m.quantity != null ? ` · qty ${m.quantity}` : ""}</div>
                  {m.instructions && <div className="text-xs text-slate-400 mt-1">{m.instructions}</div>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Send-to-pharmacy modal */}
      {sendFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={() => setSendFor(null)}>
          <div className="card max-w-md w-full max-h-[75vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-slate-900">Choose a pharmacy</h3>
              <button onClick={() => setSendFor(null)} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            {pharmacies.length === 0 && <p className="text-sm text-slate-400">Loading pharmacies…</p>}
            <div className="space-y-2">
              {pharmacies.map(p => (
                <button key={p.id} disabled={busy} onClick={() => sendToPharmacy(p.id)}
                  className="w-full rounded-xl border border-slate-200 p-3 text-left hover:border-health-400 hover:bg-health-50 transition">
                  <div className="font-medium text-slate-900 text-sm">{p.name}</div>
                  {p.address && <div className="text-xs text-slate-500">{p.address}</div>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Interactions modal */}
      {interactions && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={() => setInteractions(null)}>
          <div className="card max-w-lg w-full max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-slate-900 flex items-center gap-2"><ShieldAlert className="w-5 h-5 text-health-600" /> Medication interactions</h3>
              <button onClick={() => setInteractions(null)} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            {interactions.loading ? (
              <p className="text-sm text-slate-500 animate-pulse">Checking your active medications for interactions…</p>
            ) : (
              <>
                {interactions.summary && <p className="text-sm text-slate-600 mb-4">{interactions.summary}</p>}
                {interactions.items.length === 0 && !interactions.summary && (
                  <p className="text-sm text-slate-600">No known interactions found between your active medications.</p>
                )}
                <div className="space-y-3">
                  {interactions.items.map((it, i) => (
                    <div key={i} className={`rounded-xl border p-3 ${severityColor(it.severity)}`}>
                      <div className="text-sm font-semibold">{it.medications.join(" + ")} <span className="font-normal">({it.severity})</span></div>
                      <p className="text-xs mt-1">{it.description}</p>
                      {it.watchFor && <p className="text-xs mt-1"><span className="font-medium">Watch for:</span> {it.watchFor}</p>}
                    </div>
                  ))}
                </div>
                <p className="mt-4 text-xs text-slate-400">AI-generated check for education only — confirm with your doctor or pharmacist.</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
