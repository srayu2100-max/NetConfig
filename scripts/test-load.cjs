// Every file of the desktop app parses, and preload.js gives the page the whole bridge: node scripts/test-load.cjs.
// A merge once dropped a bracket from preload.js (23 Dec 2026). The page tests use a stand-in for the desktop app, so they
// all passed, while the real app opened without its data, terminal and network tools.
const fs = require("fs"), path = require("path"), vm = require("vm"), { spawnSync } = require("child_process");
const DIR = path.join(__dirname, "..", "electron"), files = fs.readdirSync(DIR).filter((f) => f.endsWith(".js"));
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const bad = files.map((f) => [f, spawnSync(process.execPath, ["--check", path.join(DIR, f)], { encoding: "utf8" })]).filter(([, r]) => r.status !== 0);
ok(!bad.length, `all ${files.length} files in electron/ parse${bad.map(([f, r]) => `\n    ${f}: ${r.stderr.split("\n").find((l) => /Error/.test(l))}`).join("")}`);

let given = null, name = ""; const asked = new Set(), heard = new Set();
const fake = { contextBridge: { exposeInMainWorld: (n, o) => { name = n; given = o; } }, webUtils: {}, ipcRenderer: { on: (c) => heard.add(c), send: (c) => asked.add(c), sendSync: () => "", invoke: async (c) => { asked.add(c); return null; } } };
try { vm.runInNewContext(`(function(require){${fs.readFileSync(path.join(DIR, "preload.js"), "utf8")}\n})`, { console, setTimeout, clearTimeout, setInterval, clearInterval, Buffer, Uint8Array, Map, Set, Date, Math, process, window: { addEventListener() {} }, addEventListener() {}, navigator: {}, document: { addEventListener() {} } })((m) => { if (m !== "electron") throw new Error(`preload.js asks for ${m}`); return fake; }); } catch (e) { ok(false, `preload.js runs: ${e.message}`); }
ok(name === "netconfigDesktop" && !!given, "preload.js gives the page window.netconfigDesktop");
// What src/ reads from the bridge as desktop().x or DT.x must be at the top level, not swallowed by its neighbour.
const src = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.tsx?$/.test(e.name)) src.push(fs.readFileSync(p, "utf8")); } })(path.join(__dirname, "..", "src"));
const used = new Set(); for (const t of src) for (const m of t.matchAll(/\bdesktop\(\)!?\??\.(\w+)/g)) used.add(m[1]);
const gone = [...used].filter((k) => !given || !(k in given));
ok(used.size > 8 && !gone.length, `the ${used.size} parts of it the page uses are all there${gone.length ? `; missing: ${gone.join(", ")}` : ""}`);
console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
