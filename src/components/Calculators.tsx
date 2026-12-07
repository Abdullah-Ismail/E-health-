"use client";
import { useState } from "react";
import { bmi, bmiBand, framinghamBmiRisk, riskBand } from "@/lib/risk";
import { Pill } from "@/components/portal-ui";

export interface CalcPrefill { age: number; sex: "male" | "female"; weight: string; height: string; sbp: string; diabetes: boolean; treatedBp: boolean; from: string | null }

const num = (s: string) => (s.trim() === "" ? NaN : Number(s));

export default function Calculators({ p }: { p: CalcPrefill }) {
  const [w, setW] = useState(p.weight), [h, setH] = useState(p.height);
  const [r, setR] = useState({ age: String(p.age), sex: p.sex, sbp: p.sbp, treatedBp: p.treatedBp, smoker: false, diabetes: p.diabetes });
  const b = num(w) > 0 && num(h) > 0 ? bmi(num(w), num(h)) : null;
  const age = num(r.age), sbp = num(r.sbp);
  const ageOk = age >= 30 && age <= 74, sbpOk = sbp >= 80 && sbp <= 250;
  const risk = b && ageOk && sbpOk ? framinghamBmiRisk({ age, sex: r.sex, sbp, treatedBp: r.treatedBp, smoker: r.smoker, diabetes: r.diabetes, bmi: b }) : null;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="card" data-calc="bmi">
        <h2 className="font-semibold text-slate-900">Body mass index (BMI)</h2>
        <p className="mt-0.5 text-sm text-slate-500">Weight compared with height, for adults.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <label className="text-sm text-slate-600">Weight (kg)<input aria-label="Weight (kg)" type="number" step="0.1" className="input mt-1 block w-28" value={w} onChange={(e) => setW(e.target.value)} /></label>
          <label className="text-sm text-slate-600">Height (cm)<input aria-label="Height (cm)" type="number" step="0.1" className="input mt-1 block w-28" value={h} onChange={(e) => setH(e.target.value)} /></label>
        </div>
        {b ? (
          <div className="mt-4 flex items-center gap-3">
            <span className="text-3xl font-bold text-slate-900" data-result={b.toFixed(1)}>{b.toFixed(1)}</span>
            <Pill tone={bmiBand(b).tone}>{bmiBand(b).label}</Pill>
          </div>
        ) : <p className="mt-4 text-sm text-slate-500">Enter your weight and height.</p>}
        <p className="mt-3 text-xs text-slate-500">Healthy range 18.5 to 24.9. BMI does not tell muscle from fat, and it is not used in pregnancy or for children (see the growth chart).</p>
      </section>

      <section className="card" data-calc="risk">
        <h2 className="font-semibold text-slate-900">Heart and stroke risk</h2>
        <p className="mt-0.5 text-sm text-slate-500">Chance of a heart attack, stroke or similar event in the next 10 years. For ages 30 to 74.</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <label className="text-sm text-slate-600">Age<input type="number" className="input mt-1 block w-full" value={r.age} onChange={(e) => setR({ ...r, age: e.target.value })} /></label>
          <label className="text-sm text-slate-600">Sex
            <select className="input mt-1 block w-full" value={r.sex} onChange={(e) => setR({ ...r, sex: e.target.value as "male" | "female" })}>
              <option value="male">Male</option><option value="female">Female</option>
            </select>
          </label>
          <label className="text-sm text-slate-600">Systolic blood pressure<input type="number" className="input mt-1 block w-full" value={r.sbp} onChange={(e) => setR({ ...r, sbp: e.target.value })} /></label>
          <div className="text-sm text-slate-600">BMI<div className="mt-1 py-2 font-medium text-slate-800">{b ? b.toFixed(1) : "Fill in BMI first"}</div></div>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-700">
          {([["treatedBp", "On blood pressure medicine"], ["smoker", "Smoke (cigarettes, shisha)"], ["diabetes", "Have diabetes"]] as const).map(([k, l]) => (
            <label key={k} className="inline-flex items-center gap-2"><input type="checkbox" checked={r[k]} onChange={(e) => setR({ ...r, [k]: e.target.checked })} /> {l}</label>
          ))}
        </div>
        {risk != null ? (
          <div className="mt-4 flex items-center gap-3">
            <span className="text-3xl font-bold text-slate-900" data-result={risk.toFixed(1)}>{risk < 1 ? "<1" : risk.toFixed(0)}%</span>
            <Pill tone={riskBand(risk).tone}>{riskBand(risk).label} risk</Pill>
          </div>
        ) : <p className="mt-4 text-sm text-slate-500">{!ageOk ? "This estimate is for ages 30 to 74." : !sbpOk ? "Enter a systolic blood pressure (the top number)." : "Fill in BMI first."}</p>}
        <p className="mt-3 text-xs text-slate-500">
          An estimate from the Framingham 2008 model (with BMI instead of cholesterol). It was built on people outside Iraq and does not replace
          your doctor&apos;s assessment. Stopping smoking, a healthy weight and controlled blood pressure lower it.
        </p>
      </section>
      {p.from && <p className="text-xs text-slate-500 lg:col-span-2">Filled in from your record ({p.from}). Change any value to try it out; nothing is saved.</p>}
    </div>
  );
}
