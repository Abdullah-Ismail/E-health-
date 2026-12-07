// Health calculators (e-Nabız "Hesaplamalar"): BMI and a 10-year cardiovascular risk estimate.
// Risk uses the Framingham 2008 office-based model with BMI instead of cholesterol
// (D'Agostino et al., Circulation 2008;117:743-753). It was built on a US population and is
// not validated for Iraq, so the page labels it an estimate to discuss with a doctor.

export function bmi(weightKg: number, heightCm: number) {
  const m = heightCm / 100;
  return weightKg / (m * m);
}

export function bmiBand(b: number): { label: string; tone: "green" | "amber" | "red" | "blue" } {
  if (b < 18.5) return { label: "Underweight", tone: "blue" };
  if (b < 25) return { label: "Healthy weight", tone: "green" };
  if (b < 30) return { label: "Overweight", tone: "amber" };
  return { label: "Obesity", tone: "red" };
}

export interface RiskInput { age: number; sex: "male" | "female"; sbp: number; treatedBp: boolean; smoker: boolean; diabetes: boolean; bmi: number }

const COEF = {
  male: { age: 3.11296, sbpU: 1.85508, sbpT: 1.92672, smoker: 0.70953, bmi: 0.79277, diabetes: 0.5316, s0: 0.88431, mean: 23.9388 },
  female: { age: 2.72107, sbpU: 2.81291, sbpT: 2.88267, smoker: 0.61868, bmi: 0.51125, diabetes: 0.77763, s0: 0.94833, mean: 26.0145 },
};

/** 10-year risk of a heart attack, stroke or other cardiovascular event, 0-100 (%). Valid for ages 30-74. */
export function framinghamBmiRisk(i: RiskInput) {
  const c = COEF[i.sex];
  const sum = c.age * Math.log(i.age) + (i.treatedBp ? c.sbpT : c.sbpU) * Math.log(i.sbp)
    + (i.smoker ? c.smoker : 0) + c.bmi * Math.log(i.bmi) + (i.diabetes ? c.diabetes : 0);
  return 100 * (1 - Math.pow(c.s0, Math.exp(sum - c.mean)));
}

export function riskBand(r: number): { label: string; tone: "green" | "amber" | "red" } {
  if (r < 10) return { label: "Low", tone: "green" };
  if (r < 20) return { label: "Moderate", tone: "amber" };
  return { label: "High", tone: "red" };
}
