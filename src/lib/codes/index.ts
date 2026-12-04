// Standard codes for interoperability: LOINC for lab tests, WHO ATC for medicines.
// Every new lab result and medication is coded automatically from its name when
// it matches the catalogue (loinc.json / atc.json); the code then travels with
// the record (patient portal, doctor chart, FHIR API). scripts/backfill-codes.js
// uses the same matching rules for existing rows.
import loinc from "./loinc.json";
import atc from "./atc.json";

export interface LabTest { code: string; name: string; aliases: string[]; unit: string; range: string; panel?: string }
export interface Drug { code: string; name: string; aliases: string[] }

export const LAB_TESTS: LabTest[] = loinc.tests;
export const DRUGS: Drug[] = atc.drugs;

/** lower-case, drop "(…)" qualifiers, unify dashes and spaces */
export function normaliseName(s: string): string {
  return s.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
}

const labIndex = new Map<string, LabTest>();
for (const t of LAB_TESTS) for (const n of [t.name, ...t.aliases]) labIndex.set(normaliseName(n), t);
const drugIndex = new Map<string, Drug>();
for (const d of DRUGS) for (const n of [d.name, ...d.aliases]) drugIndex.set(normaliseName(n), d);
const drugNamesLongestFirst = Array.from(drugIndex.keys()).sort((a, b) => b.length - a.length);

export function findLabTest(name: string): LabTest | null {
  return labIndex.get(normaliseName(name)) ?? null;
}

/**
 * Exact name or alias, else the name starts with a known medicine followed by a
 * space (e.g. "Gliclazide MR"). Combinations written with "+" or "/" only
 * match an exact catalogue entry, never a single ingredient.
 */
export function findDrug(name: string): Drug | null {
  const n = normaliseName(name);
  const exact = drugIndex.get(n);
  if (exact) return exact;
  if (/[+/]/.test(n)) return null;
  const hit = drugNamesLongestFirst.find((k) => n.startsWith(k + " "));
  return hit ? drugIndex.get(hit)! : null;
}

export const loincCode = (name: string) => findLabTest(name)?.code ?? null;
export const atcCode = (name: string) => findDrug(name)?.code ?? null;
