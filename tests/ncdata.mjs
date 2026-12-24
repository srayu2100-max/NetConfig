// NetConfig › Settings › Your data (1.0): Back up all data makes one file with every record and the page's settings,
// and Restore from backup puts a backup's records back. Settings saved under the old "talio.netconfig." names move to
// "netconfig." when NetConfig opens. (The desktop app's Save and Open dialogs and its daily copies are in main.js.)
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME });
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`if (!sessionStorage.getItem("once")) { sessionStorage.setItem("once", "1"); localStorage.setItem("talio.netconfig.settings", JSON.stringify({ fontSize: 17 })); }
window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
p.on("dialog", d => d.accept());
const W = (ms = 300) => p.waitForTimeout(ms);
await p.goto(APP); await W(2500);

{ const ls = await p.evaluate(() => ({ old: localStorage.getItem("talio.netconfig.settings"), now: localStorage.getItem("netconfig.settings") }));
  if (!ls.old && /"fontSize":17/.test(ls.now || "")) ok("settings saved under the old Talio name move to netconfig.settings"); else bad("migration " + JSON.stringify(ls)); }

await p.click('[data-rib="settings"]'); await p.click('[data-setpart="data"]'); await W(300);
if (await p.locator("#ncfData #ncfBackup").count() && await p.locator("#ncfData #ncfRestore").count()) ok("Settings has Back up all data and Restore from backup"); else bad("buttons");
await p.evaluate(() => { const t = new Date().toISOString();
  window.__store.set("netconfig/d/sessions/s1", { name: "Core switch", proto: "ssh", host: "10.99.0.1", port: 22, hotel: 0, updatedAt: t });
  window.__store.set("netconfig/d/devices/d1", { name: "Core-SW1", hotel: 0, role: "Core switch", vendor: "ios", ip: "10.99.0.1", updatedAt: t });
  window.__store.set("netconfig/d/configs/c1", { device: "d1", text: "hostname Core-SW1", at: t }); }); await W(200);
const before = await p.evaluate(() => window.__store.size);
await p.click("#ncfBackup"); await W(400);
const file = await p.evaluate(async () => ({ name: (window.__saves || []).slice(-1)[0], text: window.__lastBlob ? await window.__lastBlob.text() : "" }));
let j = null; try { j = JSON.parse(file.text); } catch (e) {}
if (j && j.kind === "netconfig-backup" && Object.keys(j.data).length === before && before > 0 && /NetConfig backup \d{4}-\d{2}-\d{2}\.json/.test(file.name)) ok(`the backup file holds all ${before} records (${file.name})`); else bad("backup " + file.name + " " + (file.text || "").slice(0, 120));
if (j && j.local && /"fontSize":17/.test(j.local["netconfig.settings"] || "")) ok("and the page's settings"); else bad("local settings missing");
if (/Backed up \d+ records/.test(await p.locator("#ncfDataNote").innerText().catch(() => ""))) ok("it says how many records were backed up"); else bad("note");

// Restore: a changed copy of the backup, with one record fewer and one new one.
const keys = Object.keys(j.data), gone = keys[0];
delete j.data[gone]; j.data["netconfig/d/devices/from-backup"] = { name: "Restored-SW", hotel: 0, role: "Access switch", vendor: "ios", ip: "10.99.0.50" };
j.local["netconfig.settings"] = JSON.stringify({ fontSize: 15 });
fs.writeFileSync("/tmp/nc-backup-test.json", JSON.stringify(j));
await p.setInputFiles("#ncfRestoreFile", "/tmp/nc-backup-test.json"); await W(500);
{ const r = await p.evaluate((g) => ({ n: window.__store.size, has: window.__store.has("netconfig/d/devices/from-backup"), gone: !window.__store.has(g), set: localStorage.getItem("netconfig.settings") }), gone);
  if (r.n === Object.keys(j.data).length && r.has && r.gone && /"fontSize":15/.test(r.set || "")) ok("Restore from backup replaces every record and the settings with the backup's"); else bad("restore " + JSON.stringify(r)); }
fs.writeFileSync("/tmp/nc-not-backup.json", JSON.stringify({ hello: 1 }));
await p.setInputFiles("#ncfRestoreFile", "/tmp/nc-not-backup.json"); await W(300);
if (/isn't a NetConfig backup/.test(await p.locator("#ncfDataNote").innerText()) && await p.evaluate(() => window.__store.has("netconfig/d/devices/from-backup"))) ok("a file that isn't a backup is refused and nothing changes"); else bad("bad file");
await p.keyboard.press("Escape"); await W(200);
// Import and Export sessions moved here from the More menu (owner, 23 Dec 2026).
await p.click('[data-rib="settings"]'); await p.click('[data-setpart="data"]'); await W(300); await p.click("#ncfData #ncfExport"); await W(400);
if (/^NetConfig sessions .*\.json$/.test(await p.evaluate(() => (window.__saves || []).slice(-1)[0] || "")) && /is saved/.test(await p.locator("#ncfDataNote").innerText())) ok("Settings › Your data exports the sessions, and says so in the window"); else bad("export");
await p.click("#ncfData #ncfImport"); await W(300);
if (/Import sessions from PuTTY/.test(await p.locator("#ncfModal h3").innerText())) ok("and Import sessions opens from there"); else bad("import");
await b.close();
console.log(errors.length ? `\nFAIL ${errors.length}` : "\nPASS"); process.exit(errors.length ? 1 : 0);
