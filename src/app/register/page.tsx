"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Heart, Plus, X, Check } from "lucide-react";

const BLOOD_TYPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const STEPS = ["Personal info", "Contact & password", "Health profile"];

type AllergyDraft = { allergen: string; reaction: string; severity: string };

export default function RegisterPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    nationalId: "", firstName: "", lastName: "", dateOfBirth: "", gender: "",
    email: "", phone: "", password: "", confirmPassword: "",
    bloodType: "", emergencyContactName: "", emergencyContactPhone: "",
  });
  const [allergies, setAllergies] = useState<AllergyDraft[]>([]);
  const [allergyDraft, setAllergyDraft] = useState<AllergyDraft>({ allergen: "", reaction: "", severity: "moderate" });

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }));

  function validateStep(): string {
    if (step === 0) {
      if (!/^\d{12}$/.test(form.nationalId)) return "National ID must be the 12-digit number on your national card";
      if (!form.firstName.trim() || !form.lastName.trim()) return "First and last name are required";
      if (!form.dateOfBirth) return "Date of birth is required";
      if (!form.gender) return "Please select a gender";
    }
    if (step === 1) {
      if (!/^\S+@\S+\.\S+$/.test(form.email)) return "Enter a valid email address";
      if (form.phone.trim().length < 7) return "Enter a valid phone number";
      if (form.password.length < 8) return "Password must be at least 8 characters";
      if (form.password !== form.confirmPassword) return "Passwords do not match";
    }
    return "";
  }

  function next() {
    const v = validateStep();
    if (v) { setError(v); return; }
    setError("");
    setStep(s => Math.min(s + 1, 2));
  }

  function addAllergy() {
    if (!allergyDraft.allergen.trim()) return;
    setAllergies(a => [...a, allergyDraft]);
    setAllergyDraft({ allergen: "", reaction: "", severity: "moderate" });
  }

  async function handleSubmit() {
    setLoading(true); setError("");
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nationalId: form.nationalId, firstName: form.firstName, lastName: form.lastName,
          dateOfBirth: form.dateOfBirth, gender: form.gender, email: form.email,
          phone: form.phone, password: form.password,
          bloodType: form.bloodType || undefined,
          emergencyContactName: form.emergencyContactName || undefined,
          emergencyContactPhone: form.emergencyContactPhone || undefined,
          allergies: allergies.map(a => ({ allergen: a.allergen, reaction: a.reaction || undefined, severity: a.severity })),
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || Object.values(data.fields || {})[0] as string || "Registration failed");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const inputCls = "w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-health-400 focus:ring-1 focus:ring-health-400";
  const field = (label: string, key: string, type = "text", placeholder = "") => (
    <div>
      <label className="block text-sm font-medium text-slate-700 mb-1">{label}</label>
      <input type={type} placeholder={placeholder}
        value={(form as Record<string, string>)[key]} onChange={set(key)} className={inputCls} />
    </div>
  );

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-12">
      <div className="card w-full max-w-lg">
        <div className="flex items-center gap-2 mb-6">
          <Heart className="text-health-600 w-6 h-6" />
          <span className="font-semibold text-lg">eHealth</span>
        </div>
        <h1 className="text-2xl font-bold text-slate-900 mb-1">Create your account</h1>
        <p className="text-sm text-slate-500 mb-6">Step {step + 1} of 3 — {STEPS[step]}</p>

        {/* Progress bar */}
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-2">
            {STEPS.map((label, i) => (
              <div key={label} className="flex-1 flex items-center gap-2">
                <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                  i < step ? "bg-health-600 text-white" : i === step ? "bg-health-100 text-health-800 ring-2 ring-health-400" : "bg-slate-100 text-slate-400"
                }`}>
                  {i < step ? <Check className="w-3.5 h-3.5" /> : i + 1}
                </div>
                <span className={`hidden sm:block text-xs ${i === step ? "text-slate-900 font-medium" : "text-slate-400"}`}>{label}</span>
              </div>
            ))}
          </div>
          <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div className="h-full rounded-full bg-health-600 transition-all duration-300" style={{ width: `${((step + 1) / 3) * 100}%` }} />
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>
        )}

        {step === 0 && (
          <div className="space-y-4">
            {field("National ID / Health Number", "nationalId", "text", "12 digits, as on your national card")}
            <div className="grid grid-cols-2 gap-4">
              {field("First name", "firstName", "text", "Sara")}
              {field("Last name", "lastName", "text", "Ahmed")}
            </div>
            <div className="grid grid-cols-2 gap-4">
              {field("Date of birth", "dateOfBirth", "date")}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Gender</label>
                <select value={form.gender} onChange={set("gender")} className={`${inputCls} bg-white`}>
                  <option value="">Select…</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            {field("Email", "email", "email", "you@example.com")}
            {field("Phone", "phone", "tel", "+962 7xx xxx xxxx")}
            {field("Password", "password", "password", "Min. 8 characters")}
            {field("Confirm password", "confirmPassword", "password", "Repeat password")}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Blood type <span className="text-slate-400">(optional)</span></label>
              <select value={form.bloodType} onChange={set("bloodType")} className={`${inputCls} bg-white`}>
                <option value="">Unknown</option>
                {BLOOD_TYPES.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Known allergies <span className="text-slate-400">(optional)</span></label>
              {allergies.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-2">
                  {allergies.map((a, i) => (
                    <span key={i} className="inline-flex items-center gap-1 rounded-full bg-red-50 border border-red-200 px-3 py-1 text-xs text-red-800">
                      {a.allergen} ({a.severity})
                      <button type="button" onClick={() => setAllergies(list => list.filter((_, j) => j !== i))}>
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
                <input placeholder="Allergen (e.g. Penicillin)" value={allergyDraft.allergen}
                  onChange={e => setAllergyDraft(d => ({ ...d, allergen: e.target.value }))} className={inputCls} />
                <select value={allergyDraft.severity}
                  onChange={e => setAllergyDraft(d => ({ ...d, severity: e.target.value }))} className={`${inputCls} bg-white`}>
                  <option value="mild">Mild</option>
                  <option value="moderate">Moderate</option>
                  <option value="severe">Severe</option>
                  <option value="life-threatening">Life-threatening</option>
                </select>
                <button type="button" onClick={addAllergy} className="btn-secondary px-3" aria-label="Add allergy">
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <input placeholder="Reaction (e.g. rash, hives)" value={allergyDraft.reaction}
                onChange={e => setAllergyDraft(d => ({ ...d, reaction: e.target.value }))} className={`${inputCls} mt-2`} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              {field("Emergency contact name", "emergencyContactName", "text", "Full name")}
              {field("Emergency contact phone", "emergencyContactPhone", "tel", "+962 …")}
            </div>
          </div>
        )}

        <div className="mt-6 flex gap-3">
          {step > 0 && (
            <button type="button" onClick={() => { setError(""); setStep(s => s - 1); }} className="btn-secondary flex-1 justify-center py-3">
              Back
            </button>
          )}
          {step < 2 ? (
            <button type="button" onClick={next} className="btn-primary flex-1 justify-center py-3">Continue</button>
          ) : (
            <button type="button" onClick={handleSubmit} disabled={loading} className="btn-primary flex-1 justify-center py-3">
              {loading ? "Creating account…" : "Create account"}
            </button>
          )}
        </div>

        <p className="mt-6 text-center text-sm text-slate-500">
          Already registered?{" "}
          <Link href="/login" className="text-health-600 font-medium hover:underline">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
