// Run on many (the plan's Phase 2, 6 Dec 2026): a template with a value per device, a dry run, a confirmation naming the
// devices, checks before and after with their output kept, a refused command stops the run, and Save keeps the output.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
// Save & Launch and quick connect now connect by themselves (6 Dec 2026); a console cable still has its Connect button.
const connectIfNeeded = async (p, sel) => { const l = p.locator(sel); if (await l.count()) await l.first().click(); };
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 400) => p.waitForTimeout(ms);
// Each "device" echoes the line and a prompt; "vlan 999" is refused on the device at 10.99.0.72.
const stub = `window.__w={};window.__d={};let __n=0;window.netconfigDesktop={app:"netconfig",
  term:{open:async(o,onData)=>{const id="t"+(++__n);window.__d[id]={onData,host:o.host};window.__w[o.host]=[];return{ok:true,id};},
    write:async(id,t)=>{const d=window.__d[id];window.__w[d.host].push(t);const l=t.replace(/\\r$/,"");setTimeout(()=>d.onData(l+"\\r\\n"+(d.host==="10.99.0.72"&&/vlan 999/.test(l)?"% Invalid input detected at '^' marker.\\r\\n":/show/.test(l)?"VLAN Name Status\\r\\n10 STAFF active\\r\\n":"")+"SW#"),50);},
    resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
  files:{save:async(n,b)=>{window.__saved={n,text:new TextDecoder().decode(b)};return{ok:true,path:"/tmp/"+n};}},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},
    services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(APP); await W(2500);
for (const [n, h] of [["Floor 1", "10.99.0.71"], ["Floor 2", "10.99.0.72"]]) {
  await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="telnet"]'); await W(200);
  await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', n); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', h);
  await p.click("#ncfSave"); await W(800); await connectIfNeeded(p, `[data-term="${n}"] [data-connect]`); await W(500); }
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="bulk"]'); await W(600);
await p.fill("#ncfBulkTpl", "conf t\nvlan {vlan}\n name {vlan_name}\nend");
await p.fill('#ncfBulk [aria-label="Checks after (output kept)"]', "show vlan brief"); await p.fill('#ncfBulk [aria-label="Save the config at the end"]', "write memory"); await W(200);
const heads = await p.locator("#ncfBulkTargets thead").innerText();
if (/\{vlan\}/.test(heads) && /\{vlan_name\}/.test(heads)) ok("each {value} of the template gets a column per device"); else bad("heads: " + heads);
await p.check('[aria-label="Run on Floor 1"]'); await p.check('[aria-label="Run on Floor 2"]');
await p.fill('[aria-label="vlan for Floor 1"]', "30"); await p.fill('[aria-label="vlan_name for Floor 1"]', "CAMERAS");
await p.fill('[aria-label="vlan for Floor 2"]', "999");
await p.click("#ncfBulkDry"); await W(300);
const dry = await p.locator("#ncfBulkDryOut").innerText();
if (/vlan 30\n name CAMERAS/.test(dry) && /Floor 2 · no value for vlan_name/.test(dry) && /\[save\] write memory/.test(dry)) ok("the dry run shows each device's commands and which values are missing"); else bad("dry: " + dry);
let sent = await p.evaluate(() => window.__w); if (!sent["10.99.0.71"].length) ok("the dry run sends nothing"); else bad("dry run sent");
await p.fill('[aria-label="vlan_name for Floor 2"]', "TEST");
await p.click("#ncfBulkRun"); await W(200);
if (/Send to 2 devices\?.*Floor 1, Floor 2/s.test(await p.locator("#ncfBulkConfirm").innerText())) ok("Run asks first, naming the devices"); else bad("no confirm");
await p.click("#ncfBulkGo"); await p.waitForFunction(() => /FAILED|done/.test(document.querySelector('#ncfBulkRes [data-res="Floor 2"]')?.textContent || ""), null, { timeout: 60000 }).catch(() => {});
await W(500);
sent = await p.evaluate(() => window.__w);
const r1 = await p.locator('#ncfBulkRes [data-res="Floor 1"]').innerText(), r2 = await p.locator('#ncfBulkRes [data-res="Floor 2"]').innerText();
if (/done/.test(r1) && sent["10.99.0.71"].join("").includes("vlan 30") && sent["10.99.0.71"].join("").includes("write memory")) ok("the first device gets its commands, the after check and write memory"); else bad("r1: " + r1 + JSON.stringify(sent["10.99.0.71"]));
if (/FAILED: the device refused: vlan 999/.test(r2) && !sent["10.99.0.72"].join("").includes("write memory")) ok("a refused command stops the run, and that device's config is not saved"); else bad("r2: " + r2 + JSON.stringify(sent["10.99.0.72"]));
await p.click("#ncfBulkSave"); await W(400);
const sv = await p.evaluate(() => window.__saved);
if (sv && /===== Floor 1 · done/.test(sv.text) && /### show vlan brief/.test(sv.text) && /10 STAFF active/.test(sv.text)) ok("Save all output keeps each device's output with the checks"); else bad("saved: " + JSON.stringify(sv));
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
