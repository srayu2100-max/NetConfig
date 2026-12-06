// Runs every browser test in this folder and reports one line each.
// Needs a built dist/index.html: `npm run build` first.
// Tests run side by side, 3 at a time by default: `node tests/run-all.mjs -j 4 [name…]`; `-j 1` runs one at a time.
import { readdirSync, existsSync } from "fs";
import { spawn } from "child_process";
import { cpus } from "os";
const DIR = import.meta.dirname, ROOT = DIR + "/..";
if (!existsSync(`${ROOT}/dist/index.html`)) { console.error("No dist/index.html. Run `npm run build` first."); process.exit(1); }
const args = process.argv.slice(2);
let jobs = Math.min(3, Math.max(1, cpus().length - 1));
const ji = args.findIndex(a => a === "-j" || a.startsWith("-j"));
if (ji >= 0) { const v = args[ji] === "-j" ? args.splice(ji, 2)[1] : args.splice(ji, 1)[0].slice(2); jobs = Math.max(1, parseInt(v, 10) || 1); }
const only = args;
const files = readdirSync(DIR).filter(f => f.endsWith(".mjs") && !f.startsWith("_") && !["run-all.mjs", "seed.mjs"].includes(f))
  .filter(f => !only.length || only.some(o => f.includes(o))).sort();
const run = (f) => new Promise((res) => {
  const p = spawn(process.execPath, [`${DIR}/${f}`], { stdio: ["ignore", "pipe", "pipe"] });
  let out = ""; p.stdout.on("data", d => out += d); p.stderr.on("data", d => out += d);
  const t = setTimeout(() => p.kill("SIGKILL"), 600000);
  p.on("close", (code) => { clearTimeout(t); res({ f, ok: code === 0 && /^(PASS|OK)\b/m.test(out), out }); });
});
const t0 = Date.now(); let bad = 0, next = 0; const failed = [], second = [];
const report = (r) => { console.log("FAIL", r.f); const ls = r.out.split("\n"), tail = ls.slice(-12), miss = ls.slice(0, -12).filter(l => /✗|pageerror/.test(l)); console.log([...miss, ...tail].join("\n")); };   // every failed check, then the last lines
const worker = async () => { while (next < files.length) { const r = await run(files[next++]); if (r.ok) console.log("PASS", r.f); else failed.push(r); } };
await Promise.all(Array.from({ length: Math.min(jobs, files.length) }, worker));
// A test that fails while others run beside it is run once more on its own, so a slow machine does not fail the run;
// it is still named below, so a test that only passes alone is not hidden.
for (const r0 of failed) { if (jobs === 1) { bad++; report(r0); continue; } if (process.env.SHOWFIRST) report(r0); const r = await run(r0.f); if (r.ok) { second.push(r.f); console.log("PASS", r.f, "(on its own, second run)"); } else { bad++; report(r); } }
if (second.length) console.log(`\nPassed only on a second run, on its own: ${second.join(", ")}`);
console.log(`\n${files.length - bad} of ${files.length} passed in ${Math.round((Date.now() - t0) / 60000)} min (${jobs} at a time).`);
process.exit(bad ? 1 : 0);
