"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircle, Send, Trash2, Stethoscope, X, AlertTriangle } from "lucide-react";
import type { SymptomCheckResult } from "@/types";

interface Msg { id?: string; role: "user" | "assistant"; content: string; }

const SYMPTOM_STEPS = ["Location", "Duration", "Severity", "Symptoms", "History"] as const;
const COMMON_SYMPTOMS = ["Fever", "Fatigue", "Nausea", "Vomiting", "Headache", "Dizziness", "Shortness of breath", "Chest pain", "Cough", "Loss of appetite", "Sweating", "Palpitations"];

const urgencyStyle = (u: string) => ({
  low: "border-green-200 bg-green-50 text-green-800",
  medium: "border-amber-200 bg-amber-50 text-amber-800",
  high: "border-orange-300 bg-orange-50 text-orange-800",
  emergency: "border-red-300 bg-red-50 text-red-800",
}[u] || "border-slate-200 bg-slate-50 text-slate-700");

export default function AssistantPage() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [loading, setLoading] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);

  // symptom checker state
  const [showChecker, setShowChecker] = useState(false);
  const [checkStep, setCheckStep] = useState(0);
  const [checkBusy, setCheckBusy] = useState(false);
  const [checkError, setCheckError] = useState("");
  const [checkForm, setCheckForm] = useState({ location: "", duration: "", severity: 5, associatedSymptoms: [] as string[], history: "" });
  const [checkResult, setCheckResult] = useState<SymptomCheckResult | null>(null);

  useEffect(() => {
    fetch("/api/assistant/history").then(r => r.json()).then(d => {
      if (d.success) setMessages(d.data.map((m: { role: Msg["role"]; content: string; id: string }) => ({ id: m.id, role: m.role, content: m.content })));
      setLoading(false);
    });
  }, []);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const send = useCallback(async (text: string) => {
    if (!text.trim() || streaming) return;
    setInput("");
    setMessages(m => [...m, { role: "user", content: text }, { role: "assistant", content: "" }]);
    setStreaming(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        setMessages(m => {
          const copy = [...m];
          copy[copy.length - 1] = { role: "assistant", content: data?.error || "Sorry, the assistant is unavailable right now." };
          return copy;
        });
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        const current = acc;
        setMessages(m => {
          const copy = [...m];
          copy[copy.length - 1] = { role: "assistant", content: current };
          return copy;
        });
      }
    } catch {
      setMessages(m => {
        const copy = [...m];
        copy[copy.length - 1] = { role: "assistant", content: "Network error — please try again." };
        return copy;
      });
    } finally {
      setStreaming(false);
    }
  }, [streaming]);

  async function clearHistory() {
    if (!confirm("Delete your entire conversation history with the assistant?")) return;
    const res = await fetch("/api/assistant/history", { method: "DELETE" });
    const data = await res.json();
    if (data.success) setMessages([]);
  }

  async function runSymptomCheck() {
    setCheckBusy(true); setCheckError("");
    try {
      const res = await fetch("/api/assistant/symptom-check", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(checkForm),
      });
      const data = await res.json();
      if (data.success) setCheckResult(data.data);
      else setCheckError(data.error || "Symptom check failed");
    } catch {
      setCheckError("Network error — please try again.");
    } finally {
      setCheckBusy(false);
    }
  }

  const inputCls = "w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-health-400 focus:ring-1 focus:ring-health-400";

  return (
    <div className="flex h-screen flex-col">
      <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-8 py-5">
        <div className="rounded-xl bg-health-50 p-2.5"><MessageCircle className="w-5 h-5 text-health-600" /></div>
        <div className="flex-1">
          <h1 className="font-bold text-slate-900">Health assistant</h1>
          <p className="text-xs text-slate-500">Personalised to your health record · educational only, not medical advice</p>
        </div>
        <button onClick={() => { setShowChecker(true); setCheckStep(0); setCheckResult(null); setCheckError(""); setCheckForm({ location: "", duration: "", severity: 5, associatedSymptoms: [], history: "" }); }}
          className="btn-primary text-xs">
          <Stethoscope className="w-4 h-4" /> Check symptoms
        </button>
        <button onClick={clearHistory} title="Clear history" className="btn-secondary text-xs">
          <Trash2 className="w-4 h-4" /> Clear
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-8 py-6 space-y-4">
        {loading && <p className="text-sm text-slate-400">Loading conversation…</p>}
        {!loading && messages.length === 0 && (
          <div className="mx-auto max-w-md text-center mt-16">
            <MessageCircle className="w-10 h-10 text-health-200 mx-auto mb-3" />
            <h2 className="font-semibold text-slate-700">Ask me anything about your health</h2>
            <p className="text-sm text-slate-500 mt-1 mb-4">I can see your diagnoses, medications, allergies, and latest results — so answers are personalised to you.</p>
            <div className="flex flex-col gap-2">
              {["What do my latest lab results mean?", "Are there foods I should avoid with my medications?", "How can I lower my HbA1c?"].map(q => (
                <button key={q} onClick={() => send(q)} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-600 hover:border-health-300 hover:bg-health-50 transition">
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={m.id ?? i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[75%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap ${
              m.role === "user" ? "bg-health-600 text-white rounded-br-md" : "bg-white border border-slate-200 text-slate-700 rounded-bl-md"}`}>
              {m.content || <span className="inline-flex gap-1 items-center text-slate-400"><span className="animate-pulse">Thinking…</span></span>}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-slate-200 bg-white px-8 py-4">
        <form onSubmit={e => { e.preventDefault(); send(input); }} className="flex gap-3">
          <input value={input} onChange={e => setInput(e.target.value)} disabled={streaming}
            placeholder="Ask about your health, medications, results…" className={inputCls} />
          <button type="submit" disabled={streaming || !input.trim()} className="btn-primary px-4" aria-label="Send">
            <Send className="w-4 h-4" />
          </button>
        </form>
        <p className="mt-2 text-[11px] text-slate-400">The assistant provides general health information only. In an emergency, call your local emergency number.</p>
      </div>

      {/* ── Symptom checker modal ── */}
      {showChecker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="card max-w-lg w-full max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-slate-900 flex items-center gap-2"><Stethoscope className="w-5 h-5 text-health-600" /> Symptom checker</h3>
              <button onClick={() => setShowChecker(false)} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>

            {checkResult ? (
              <div className="space-y-4">
                <div className={`rounded-xl border p-4 ${urgencyStyle(checkResult.urgencyLevel)}`}>
                  <div className="flex items-center gap-2 font-semibold text-sm mb-1">
                    <AlertTriangle className="w-4 h-4" />
                    Urgency: {checkResult.urgencyLevel.toUpperCase()}
                    {checkResult.shouldSeekCare && <span className="ml-auto text-xs font-medium">Seek care now</span>}
                  </div>
                  <p className="text-sm">{checkResult.recommendation}</p>
                  {checkResult.suggestedSpecialist && (
                    <p className="text-xs mt-2 font-medium">Suggested specialist: {checkResult.suggestedSpecialist}</p>
                  )}
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-slate-700 mb-2">Possible explanations <span className="font-normal text-slate-400">(educational, not a diagnosis)</span></h4>
                  <div className="space-y-2">
                    {checkResult.possibleConditions.map((c, i) => (
                      <div key={i} className="rounded-xl bg-slate-50 p-3">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium text-slate-900">{c.name}</span>
                          <span className="text-xs text-slate-500">{Math.round(c.probability * 100)}% likelihood</span>
                        </div>
                        <div className="mt-1 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div className="h-full rounded-full bg-health-400" style={{ width: `${Math.round(c.probability * 100)}%` }} />
                        </div>
                        <p className="text-xs text-slate-600 mt-1.5">{c.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
                <button onClick={() => setShowChecker(false)} className="btn-primary w-full justify-center">Done</button>
              </div>
            ) : (
              <>
                <div className="mb-4 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full rounded-full bg-health-600 transition-all" style={{ width: `${((checkStep + 1) / SYMPTOM_STEPS.length) * 100}%` }} />
                </div>
                {checkError && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{checkError}</div>}

                {checkStep === 0 && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Where is the symptom located?</label>
                    <input autoFocus value={checkForm.location} onChange={e => setCheckForm(f => ({ ...f, location: e.target.value }))}
                      placeholder="e.g. lower back, left side of head, stomach" className={inputCls} />
                  </div>
                )}
                {checkStep === 1 && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">How long have you had it?</label>
                    <div className="grid grid-cols-2 gap-2">
                      {["A few hours", "1–2 days", "3–7 days", "1–4 weeks", "Over a month", "Comes and goes"].map(d => (
                        <button key={d} onClick={() => setCheckForm(f => ({ ...f, duration: d }))}
                          className={`rounded-xl border px-3 py-2.5 text-sm transition ${checkForm.duration === d ? "border-health-600 bg-health-50 text-health-800 font-medium" : "border-slate-200 text-slate-600 hover:border-health-300"}`}>
                          {d}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {checkStep === 2 && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">How severe is it? <span className="text-health-700 font-bold">{checkForm.severity}/10</span></label>
                    <input type="range" min={1} max={10} value={checkForm.severity}
                      onChange={e => setCheckForm(f => ({ ...f, severity: parseInt(e.target.value) }))}
                      className="w-full accent-health-600" />
                    <div className="flex justify-between text-xs text-slate-400 mt-1"><span>Mild</span><span>Unbearable</span></div>
                  </div>
                )}
                {checkStep === 3 && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Any of these as well?</label>
                    <div className="flex flex-wrap gap-2">
                      {COMMON_SYMPTOMS.map(s => {
                        const on = checkForm.associatedSymptoms.includes(s);
                        return (
                          <button key={s} onClick={() => setCheckForm(f => ({ ...f, associatedSymptoms: on ? f.associatedSymptoms.filter(x => x !== s) : [...f.associatedSymptoms, s] }))}
                            className={`rounded-full border px-3 py-1.5 text-xs transition ${on ? "border-health-600 bg-health-600 text-white" : "border-slate-200 text-slate-600 hover:border-health-300"}`}>
                            {s}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {checkStep === 4 && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Anything else relevant? <span className="text-slate-400">(optional)</span></label>
                    <textarea rows={3} value={checkForm.history} onChange={e => setCheckForm(f => ({ ...f, history: e.target.value }))}
                      placeholder="e.g. started after exercise, similar episode last year, recent travel…" className={inputCls} />
                  </div>
                )}

                <div className="mt-5 flex gap-2">
                  {checkStep > 0 && <button onClick={() => setCheckStep(s => s - 1)} className="btn-secondary flex-1 justify-center">Back</button>}
                  {checkStep < 4 ? (
                    <button
                      onClick={() => {
                        if (checkStep === 0 && !checkForm.location.trim()) { setCheckError("Please describe where the symptom is"); return; }
                        if (checkStep === 1 && !checkForm.duration) { setCheckError("Please pick a duration"); return; }
                        setCheckError(""); setCheckStep(s => s + 1);
                      }}
                      className="btn-primary flex-1 justify-center">Next</button>
                  ) : (
                    <button onClick={runSymptomCheck} disabled={checkBusy} className="btn-primary flex-1 justify-center">
                      {checkBusy ? "Analysing…" : "Get assessment"}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
