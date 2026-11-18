// The network and the racks use one catalogue (owner, 18 Nov 2026): a server or phone system added on the network by
// model goes into a rack as that same model and size, linked; linking a rack model to a device gives it the model.
import { chromium } from "playwright"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME });
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
const W = (ms = 300) => p.waitForTimeout(ms);
const draft = () => p.evaluate(() => JSON.parse(localStorage.getItem("talio.netcraft.draft") || "{}"));
await p.goto("file://" + path.join(ROOT, "bundle.html")); await W(2500);
await p.evaluate(() => window.__enterSystem("secureoffice")); await W(); await p.click('#secureOffice [data-open="NetCraft"]'); await W(700);
await p.click('#ncNewAsk [data-new="racks"]'); await W(400); await p.click('[data-tpl="rack-hotel"]'); await W(900);
for (const [q, kind] of [["PowerEdge R760", "server"], ["P570", "pbx"], ["9800-80", "server"], ["DS923+", "server"]]) { await p.evaluate(() => window.__ncSetView && window.__ncSetView("net")); await W(300);
  await p.fill("#ncModelFind", q); await W(300); const t = await p.locator("#ncModel [data-model]").first().innerText().catch(() => ""); await p.locator("#ncModel [data-model]").first().click().catch(() => {}); await W(400);
  const d = (await draft()).devices.find(x => (x.model || "").includes(q)); if (d && d.kind === kind) ok(`network: ${q} is in Add a device by model (${d.model}, a ${kind})`); else bad(`${q}: ${t.slice(0, 60)} → ${JSON.stringify(d && [d.kind, d.model])}`); }
for (const [q, want] of [["CCR1036", "CCR1036-12G-4S"], ["CCR2004-16-2s+", "CCR2004-16G-2S+"], ["RB4011", "RB4011iGS+RM"]]) { await p.fill("#ncModelFind", q); await W(300); const t = await p.locator("#ncModel [data-model]").first().innerText().catch(() => ""); if (t.includes(want)) ok(`MikroTik: "${q}" finds ${want}`); else bad(`${q}: ${t.slice(0, 60)}`); }
await p.fill("#ncModelFind", ""); await W(200);
await p.evaluate(() => window.__ncSetView("racks")); await W(600);
if (await p.locator("#ncFromNet").count()) ok("racks: From your network lists the devices not in a rack yet"); else bad("no From your network");
await p.locator("#ncFromNet summary").click(); await W(200);
const nm = (await draft()).devices.find(x => /PowerEdge R760$/.test(x.model || "")).name;
await p.locator(`[data-from-net="${nm}"]`).click(); await W(500);
const d = await draft(), it = d.racks.flatMap(r => r.items).find(i => i.name === nm), dev = d.devices.find(x => x.name === nm);
if (it && it.h === 2 && it.dev === dev.id && /R760/.test((d.customLib[it.kind] || {}).model || "")) ok(`${nm} goes in the rack as the same PowerEdge R760 (2U), linked to the network device`); else bad("rack " + JSON.stringify(it && [it.h, it.kind]));
await b.close(); console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nOK — same data on the network and in the racks"); process.exit(errors.length ? 1 : 0);
