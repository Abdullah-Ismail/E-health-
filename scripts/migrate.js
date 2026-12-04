// scripts/migrate.js — creates all tables from src/lib/db/schema.sql
// Run: node scripts/migrate.js
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const { Pool } = require("pg");
const fs = require("fs");
const path = require("path");

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function migrate() {
  const sql = fs.readFileSync(path.join(__dirname, "..", "src", "lib", "db", "schema.sql"), "utf8");
  console.log("🛠  Running schema.sql…");
  await pool.query(sql);
  console.log("✅ Schema applied.");
  const { backfillCodes } = require("./backfill-codes");
  const coded = await backfillCodes((q, p) => pool.query(q, p));
  if (coded.labs || coded.meds) console.log(`🏷  Coded ${coded.labs} lab results (LOINC) and ${coded.meds} medicines (ATC)`);
  await pool.end();
}

migrate().catch((e) => {
  console.error("Migration failed:", e.message);
  process.exit(1);
});
