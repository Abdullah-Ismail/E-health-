// Runs every end-to-end check in this folder. Needs `npm run dev` running and the town seed loaded.
import { readdirSync } from "fs";
import { spawnSync } from "child_process";
import path from "path";
import { fileURLToPath } from "url";
const dir = path.dirname(fileURLToPath(import.meta.url));
const only = process.argv[2];
let failed = 0;
for (const f of readdirSync(dir).filter((f) => f.endsWith(".mjs") && !["lib.mjs", "run.mjs"].includes(f)).sort()) {
  if (only && !f.includes(only)) continue;
  const r = spawnSync(process.execPath, [path.join(dir, f)], { stdio: "inherit" });
  if (r.status !== 0) failed++;
  console.log("");
}
if (failed) { console.log(`${failed} file(s) failed`); process.exit(1); }
