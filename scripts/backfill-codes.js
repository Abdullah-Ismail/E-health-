// scripts/backfill-codes.js: give existing lab results a LOINC code and existing
// medications an ATC code when their name matches the catalogue in
// src/lib/codes (same rules as src/lib/codes/index.ts). Only fills empty codes.
// Called by migrate.js and seed-town.js; run alone with: node scripts/backfill-codes.js
const path = require("path");
const loinc = require(path.join(__dirname, "..", "src", "lib", "codes", "loinc.json"));
const atc = require(path.join(__dirname, "..", "src", "lib", "codes", "atc.json"));

const norm = (s) => s.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
const lab = new Map(); for (const t of loinc.tests) for (const n of [t.name, ...t.aliases]) lab.set(norm(n), t.code);
const drug = new Map(); for (const d of atc.drugs) for (const n of [d.name, ...d.aliases]) drug.set(norm(n), d.code);
const drugKeys = [...drug.keys()].sort((a, b) => b.length - a.length);
const findDrug = (name) => {
  const n = norm(name);
  if (drug.has(n)) return drug.get(n);
  if (/[+/]/.test(n)) return null;
  const k = drugKeys.find((k) => n.startsWith(k + " "));
  return k ? drug.get(k) : null;
};

async function backfillCodes(q) {
  let labs = 0, meds = 0;
  const names = (await q(`SELECT DISTINCT test_name FROM lab_results WHERE loinc_code IS NULL`)).rows;
  for (const { test_name } of names) {
    const code = lab.get(norm(test_name));
    if (code) labs += (await q(`UPDATE lab_results SET loinc_code = $1 WHERE loinc_code IS NULL AND test_name = $2`, [code, test_name])).rowCount;
  }
  for (const table of ["medications", "prescription_medications"]) {
    const rows = (await q(`SELECT DISTINCT name FROM ${table} WHERE atc_code IS NULL`)).rows;
    for (const { name } of rows) {
      const code = findDrug(name);
      if (code) meds += (await q(`UPDATE ${table} SET atc_code = $1 WHERE atc_code IS NULL AND name = $2`, [code, name])).rowCount;
    }
  }
  return { labs, meds };
}
module.exports = { backfillCodes };

if (require.main === module) {
  require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  backfillCodes((s, p) => pool.query(s, p))
    .then((r) => console.log(`Coded ${r.labs} lab results (LOINC) and ${r.meds} medicines (ATC)`))
    .catch((e) => { console.error(e.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
