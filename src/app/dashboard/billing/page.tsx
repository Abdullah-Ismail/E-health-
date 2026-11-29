"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CreditCard, Download, Plus, Shield, X, Star } from "lucide-react";
import { format } from "date-fns";
import { loadStripe, type Stripe as StripeJs } from "@stripe/stripe-js";
import { Elements, CardElement, useStripe, useElements } from "@stripe/react-stripe-js";

interface ClaimRow {
  id: string; amount: string; covered_amount: string; copay: string; currency: string;
  status: string; submitted_at: string; insurance_provider: string | null; description: string | null;
  appointment_id: string | null; appointment_reason: string | null; appointment_date: string | null;
  doctor_first_name: string | null; doctor_last_name: string | null;
}
interface Totals { copay_paid: string; covered: string; pending: number; }
interface CardRow { id: string; brand: string; last4: string; expMonth: number; expYear: number; isPrimary: boolean; }
interface ApptOption { id: string; scheduled_at: string; reason: string; doctor_first_name: string; doctor_last_name: string; status: string; }

const STRIPE_KEY = process.env.NEXT_PUBLIC_STRIPE_PUBLIC_KEY || "";
const stripeEnabled = STRIPE_KEY.startsWith("pk_") && !STRIPE_KEY.includes("your");
const stripePromise: Promise<StripeJs | null> | null = stripeEnabled ? loadStripe(STRIPE_KEY) : null;

const badge = (s: string) => ({
  paid: "bg-green-100 text-green-800",
  approved: "bg-blue-100 text-blue-800",
  processing: "bg-amber-100 text-amber-800",
  submitted: "bg-slate-100 text-slate-600",
  rejected: "bg-red-100 text-red-700",
}[s] || "bg-slate-100 text-slate-600");

const money = (v: string | number, c = "USD") => `${parseFloat(String(v)).toFixed(2)} ${c}`;

function PayForm({ claim, onDone, onToast }: { claim: ClaimRow; onDone: () => void; onToast: (m: string) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const copay = parseFloat(claim.copay) || Math.max(0, parseFloat(claim.amount) - parseFloat(claim.covered_amount));

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/billing/pay", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ claimId: claim.id }),
      });
      const data = await res.json();
      if (!data.success) { setError(data.error || "Could not start payment"); return; }

      const card = elements.getElement(CardElement);
      const result = await stripe.confirmCardPayment(data.data.clientSecret, {
        payment_method: { card: card! },
      });
      if (result.error) { setError(result.error.message || "Payment failed"); return; }

      // Mark paid immediately (webhook also does this in production)
      await fetch("/api/billing/pay/confirm", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ claimId: claim.id, paymentIntentId: result.paymentIntent.id }),
      });
      onToast("Payment successful ✓");
      onDone();
    } catch {
      setError("Payment failed — please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={pay} className="space-y-4">
      <div className="rounded-xl bg-slate-50 p-4 text-sm flex justify-between">
        <span className="text-slate-500">Copay due</span>
        <span className="font-bold text-slate-900">{money(copay, claim.currency)}</span>
      </div>
      <div className="rounded-xl border border-slate-200 p-4">
        <CardElement options={{ hidePostalCode: true, style: { base: { fontSize: "14px", color: "#0f172a" } } }} />
      </div>
      {error && <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>}
      <button type="submit" disabled={busy || !stripe} className="btn-primary w-full justify-center">
        {busy ? "Processing…" : `Pay ${money(copay, claim.currency)}`}
      </button>
      <p className="text-[11px] text-slate-400 text-center">Payments are processed securely by Stripe.</p>
    </form>
  );
}

function AddCardForm({ onDone, onToast }: { onDone: () => void; onToast: (m: string) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true); setError("");
    try {
      const card = elements.getElement(CardElement);
      const result = await stripe.createPaymentMethod({ type: "card", card: card! });
      if (result.error) { setError(result.error.message || "Invalid card"); return; }
      const res = await fetch("/api/billing/cards", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentMethodId: result.paymentMethod.id }),
      });
      const data = await res.json();
      if (!data.success) { setError(data.error || "Could not save card"); return; }
      onToast("Card added ✓");
      onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={add} className="space-y-4">
      <div className="rounded-xl border border-slate-200 p-4">
        <CardElement options={{ hidePostalCode: true, style: { base: { fontSize: "14px", color: "#0f172a" } } }} />
      </div>
      {error && <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>}
      <button type="submit" disabled={busy || !stripe} className="btn-primary w-full justify-center">{busy ? "Saving…" : "Save card"}</button>
    </form>
  );
}

export default function BillingPage() {
  const [claims, setClaims] = useState<ClaimRow[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [cards, setCards] = useState<CardRow[]>([]);
  const [cardsError, setCardsError] = useState("");
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState("");
  const [payFor, setPayFor] = useState<ClaimRow | null>(null);
  const [showAddCard, setShowAddCard] = useState(false);
  const [showNewClaim, setShowNewClaim] = useState(false);
  const [appts, setAppts] = useState<ApptOption[]>([]);
  const [claimForm, setClaimForm] = useState({ appointmentId: "", amount: "", insuranceProvider: "", policyNumber: "", description: "" });
  const [claimError, setClaimError] = useState("");
  const [busy, setBusy] = useState(false);

  const showToast = (m: string) => { setToast(m); setTimeout(() => setToast(""), 3500); };

  const load = useCallback(async () => {
    const res = await fetch("/api/billing/claims");
    const data = await res.json();
    if (data.success) { setClaims(data.data.claims); setTotals(data.data.totals); }
    setLoading(false);
    if (stripeEnabled) {
      const cRes = await fetch("/api/billing/cards");
      const cData = await cRes.json();
      if (cData.success) { setCards(cData.data); setCardsError(""); }
      else setCardsError(cData.error || "Could not load cards");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const payable = (c: ClaimRow) =>
    ["approved", "processing", "submitted"].includes(c.status) &&
    (parseFloat(c.copay) > 0 || parseFloat(c.amount) - parseFloat(c.covered_amount) > 0);

  async function openNewClaim() {
    setShowNewClaim(true); setClaimError("");
    const res = await fetch("/api/appointments");
    const data = await res.json();
    if (data.success) setAppts(data.data.filter((a: ApptOption) => a.status === "completed"));
  }

  async function submitClaim(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setClaimError("");
    const res = await fetch("/api/billing/claims", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        appointmentId: claimForm.appointmentId,
        amount: parseFloat(claimForm.amount),
        insuranceProvider: claimForm.insuranceProvider,
        policyNumber: claimForm.policyNumber,
        description: claimForm.description || undefined,
      }),
    });
    const data = await res.json();
    setBusy(false);
    if (data.success) {
      setShowNewClaim(false);
      setClaimForm({ appointmentId: "", amount: "", insuranceProvider: "", policyNumber: "", description: "" });
      showToast("Claim submitted ✓");
      load();
    } else setClaimError(data.error || Object.values(data.fields || {})[0] as string || "Submission failed");
  }

  const summary = useMemo(() => ([
    { label: "Copays paid", value: totals ? money(totals.copay_paid) : "—" },
    { label: "Covered by insurance", value: totals ? money(totals.covered) : "—" },
    { label: "Pending claims", value: totals ? String(totals.pending) : "—" },
  ]), [totals]);

  const inputCls = "w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-health-400 focus:ring-1 focus:ring-health-400";

  if (loading) return <div className="p-8 text-slate-500 text-sm">Loading billing…</div>;

  return (
    <div className="p-8 max-w-5xl">
      {toast && <div className="fixed top-4 right-4 z-[60] rounded-xl bg-slate-900 text-white text-sm px-4 py-3 shadow-lg">{toast}</div>}

      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Billing & insurance</h1>
          <p className="text-slate-500 text-sm mt-1">Claims, copayments, and payment methods</p>
        </div>
        <button onClick={openNewClaim} className="btn-primary"><Plus className="w-4 h-4" /> Submit claim</button>
      </div>

      {!stripeEnabled && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Card payments are disabled — add Stripe keys (STRIPE_SECRET_KEY and NEXT_PUBLIC_STRIPE_PUBLIC_KEY) to .env to enable them.
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        {summary.map(s => (
          <div key={s.label} className="card">
            <div className="text-xs text-slate-500">{s.label}</div>
            <div className="text-xl font-bold text-slate-900 mt-1">{s.value}</div>
          </div>
        ))}
      </div>

      {/* Claims */}
      <div className="card mb-6">
        <div className="flex items-center gap-2 mb-4">
          <Shield className="w-5 h-5 text-health-600" />
          <h2 className="font-semibold text-slate-900">Insurance claims</h2>
        </div>
        {claims.length === 0 ? <p className="text-sm text-slate-500">No claims yet.</p> : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="text-left py-2 text-slate-500 font-medium">Claim</th>
                <th className="text-left py-2 text-slate-500 font-medium">Description</th>
                <th className="text-right py-2 text-slate-500 font-medium">Total</th>
                <th className="text-right py-2 text-slate-500 font-medium">Covered</th>
                <th className="text-right py-2 text-slate-500 font-medium">Copay</th>
                <th className="text-left py-2 pl-4 text-slate-500 font-medium">Status</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {claims.map(c => (
                <tr key={c.id} className="border-b border-slate-50 hover:bg-slate-50">
                  <td className="py-3">
                    <div className="font-mono text-xs text-slate-500">CLM-{c.id.slice(0, 8).toUpperCase()}</div>
                    <div className="text-xs text-slate-400">{format(new Date(c.submitted_at), "d MMM yyyy")}</div>
                  </td>
                  <td className="py-3 text-slate-700">
                    {c.description || c.appointment_reason || "Medical service"}
                    {c.doctor_first_name && <div className="text-xs text-slate-400">Dr. {c.doctor_first_name} {c.doctor_last_name}</div>}
                  </td>
                  <td className="py-3 text-right text-slate-700">{money(c.amount, c.currency)}</td>
                  <td className="py-3 text-right text-slate-500">{money(c.covered_amount, c.currency)}</td>
                  <td className="py-3 text-right font-medium text-slate-900">{money(parseFloat(c.copay) || Math.max(0, parseFloat(c.amount) - parseFloat(c.covered_amount)), c.currency)}</td>
                  <td className="py-3 pl-4"><span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${badge(c.status)}`}>{c.status}</span></td>
                  <td className="py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      {stripeEnabled && payable(c) && (
                        <button onClick={() => setPayFor(c)} className="btn-primary text-xs px-3 py-1.5">Pay copay</button>
                      )}
                      <a href={`/api/billing/claims/${c.id}/invoice`} title="Download invoice"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-health-50 hover:text-health-700">
                        <Download className="w-4 h-4" />
                      </a>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Payment methods */}
      {stripeEnabled && (
        <div className="card">
          <div className="flex items-center gap-2 mb-4">
            <CreditCard className="w-5 h-5 text-health-600" />
            <h2 className="font-semibold text-slate-900">Payment methods</h2>
            <button onClick={() => setShowAddCard(true)} className="ml-auto btn-secondary text-xs py-1.5"><Plus className="w-3.5 h-3.5" /> Add card</button>
          </div>
          {cardsError && <p className="text-sm text-amber-600">{cardsError}</p>}
          {!cardsError && cards.length === 0 && <p className="text-sm text-slate-500">No cards saved yet.</p>}
          <div className="space-y-2">
            {cards.map(c => (
              <div key={c.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
                <div className="flex items-center gap-3">
                  <CreditCard className="w-4 h-4 text-slate-400" />
                  <span className="text-sm font-medium text-slate-900 capitalize">{c.brand} •••• {c.last4}</span>
                  <span className="text-xs text-slate-400">exp {String(c.expMonth).padStart(2, "0")}/{String(c.expYear).slice(-2)}</span>
                  {c.isPrimary && <span className="rounded-full bg-health-100 px-2 py-0.5 text-[10px] font-semibold text-health-800">PRIMARY</span>}
                </div>
                <div className="flex items-center gap-2">
                  {!c.isPrimary && (
                    <button onClick={async () => { await fetch(`/api/billing/cards/${c.id}`, { method: "PATCH" }); showToast("Primary card updated"); load(); }}
                      className="text-xs text-slate-500 hover:text-health-700 flex items-center gap-1"><Star className="w-3 h-3" /> Make primary</button>
                  )}
                  <button onClick={async () => { if (confirm("Remove this card?")) { await fetch(`/api/billing/cards/${c.id}`, { method: "DELETE" }); showToast("Card removed"); load(); } }}
                    className="text-xs text-red-500 hover:underline">Remove</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Pay modal */}
      {payFor && stripePromise && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={() => setPayFor(null)}>
          <div className="card max-w-md w-full" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-slate-900">Pay copay — CLM-{payFor.id.slice(0, 8).toUpperCase()}</h3>
              <button onClick={() => setPayFor(null)} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            <Elements stripe={stripePromise}>
              <PayForm claim={payFor} onDone={() => { setPayFor(null); load(); }} onToast={showToast} />
            </Elements>
          </div>
        </div>
      )}

      {/* Add card modal */}
      {showAddCard && stripePromise && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={() => setShowAddCard(false)}>
          <div className="card max-w-md w-full" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-slate-900">Add payment method</h3>
              <button onClick={() => setShowAddCard(false)} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            <Elements stripe={stripePromise}>
              <AddCardForm onDone={() => { setShowAddCard(false); load(); }} onToast={showToast} />
            </Elements>
          </div>
        </div>
      )}

      {/* New claim modal */}
      {showNewClaim && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={() => setShowNewClaim(false)}>
          <form onSubmit={submitClaim} className="card max-w-md w-full space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-slate-900">Submit insurance claim</h3>
              <button type="button" onClick={() => setShowNewClaim(false)} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            {claimError && <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{claimError}</div>}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Completed appointment</label>
              <select required value={claimForm.appointmentId} onChange={e => setClaimForm(f => ({ ...f, appointmentId: e.target.value }))} className={`${inputCls} bg-white`}>
                <option value="">Select…</option>
                {appts.map(a => (
                  <option key={a.id} value={a.id}>
                    {format(new Date(a.scheduled_at), "d MMM yyyy")} — Dr. {a.doctor_first_name} {a.doctor_last_name}
                  </option>
                ))}
              </select>
              {appts.length === 0 && <p className="text-xs text-slate-400 mt-1">No completed appointments available for claims.</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Total amount (USD)</label>
              <input required type="number" min="1" step="0.01" value={claimForm.amount} onChange={e => setClaimForm(f => ({ ...f, amount: e.target.value }))} className={inputCls} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Insurance provider</label>
                <input required value={claimForm.insuranceProvider} onChange={e => setClaimForm(f => ({ ...f, insuranceProvider: e.target.value }))} className={inputCls} placeholder="e.g. National Insurance Co." />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Policy number</label>
                <input required value={claimForm.policyNumber} onChange={e => setClaimForm(f => ({ ...f, policyNumber: e.target.value }))} className={inputCls} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Description <span className="text-slate-400">(optional)</span></label>
              <input value={claimForm.description} onChange={e => setClaimForm(f => ({ ...f, description: e.target.value }))} className={inputCls} />
            </div>
            <button type="submit" disabled={busy} className="btn-primary w-full justify-center">{busy ? "Submitting…" : "Submit claim"}</button>
          </form>
        </div>
      )}
    </div>
  );
}
