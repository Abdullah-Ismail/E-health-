// Tiny helpers for the end-to-end checks in scripts/e2e. They run against a
// running dev server (npm run dev) with the town seed loaded (npm run db:seed && npm run db:seed-town).
export const BASE = process.env.E2E_BASE_URL || "http://localhost:3000";
let failures = 0;

export class Client {
  constructor() { this.cookie = ""; }
  async req(method, path, body, headers = {}) {
    const res = await fetch(BASE + path, {
      method, redirect: "manual",
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(this.cookie ? { Cookie: this.cookie } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.getSetCookie?.() || [];
    for (const c of set) {
      const [kv] = c.split(";");
      const [k] = kv.split("=");
      const rest = this.cookie.split("; ").filter((x) => x && !x.startsWith(k + "="));
      if (!/=$/.test(kv) && !/Max-Age=0/i.test(c)) rest.push(kv);
      this.cookie = rest.join("; ");
    }
    let json = null;
    const text = await res.text();
    try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { status: res.status, json };
  }
  get(p, h) { return this.req("GET", p, undefined, h); }
  post(p, b, h) { return this.req("POST", p, b ?? {}, h); }
  patch(p, b) { return this.req("PATCH", p, b ?? {}); }
  del(p) { return this.req("DELETE", p); }
  async login(email, password = "password123") {
    const r = await this.post("/api/auth/login", { email, password });
    if (r.status !== 200) throw new Error(`login ${email} failed: ${r.status} ${JSON.stringify(r.json)}`);
    return r;
  }
}

export function check(name, cond, detail) {
  if (cond) console.log(`  ✓ ${name}`);
  else { failures++; console.log(`  ✗ ${name}${detail !== undefined ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 300)}` : ""}`); }
}

export function done() {
  if (failures) { console.log(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nAll checks passed");
}

// Direct database access for finding fixtures (seeded accounts) only
import pg from "pg";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
dotenv.config({ path: path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", ".env") });
export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
export async function one(sql, params) { return (await db.query(sql, params)).rows[0]; }
