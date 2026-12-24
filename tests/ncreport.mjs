// The DISA STIG pack in Compliance and the audit report from Overview (24 Dec 2026).
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, SHOTS = process.env.SHOTS || "", errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined }), mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 400) => p.waitForTimeout(ms);
const stub = `window.netconfigDesktop={app:"netconfig",term:{open:async()=>({ok:false}),write:async()=>{},resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
  audit:{add:async()=>({ok:true}),list:async()=>[{at:new Date().toISOString(),user:"ray",session:"Safe change",host:"10.99.0.11",kind:"change",via:"safe change",text:"ntp server 10.0.0.1 · CHG-104"}],verify:async()=>({ok:true,count:12})},
  report:{pdf:async(n,h)=>{window.__name=n;window.__html=h;return{ok:true,path:"/Users/me/Documents/"+n+".pdf"};}},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const now = Date.now(), iso = (d) => new Date(now - d * 864e5).toISOString(), cfg = (n, x) => `version 17.9\nhostname ${n}\n${x}\ninterface GigabitEthernet1/0/1\n switchport access vlan 10\n switchport mode access\ninterface GigabitEthernet1/0/24\n switchport mode trunk\nline vty 0 4\n transport input ssh\n`;
const good = "service password-encryption\nenable secret 9 $9$a\nlogin block-for 900 attempts 3 within 120\nlogging host 10.0.0.5\nlogging host 10.0.0.6\nntp server 10.0.0.1\nntp server 10.0.0.2\nspanning-tree mode rapid-pvst\narchive\n log config\n  logging enable";
const seed = { ...SEED, "netconfig/d/devices": { d1: { name: "Core-SW-01", vendor: "ios", model: "C9300-24P", ip: "10.99.0.11", firmware: "17.09.04" }, d2: { name: "Access-SW-02", vendor: "ios", model: "C9200L-48P", ip: "10.99.0.12", firmware: "17.09.04" }, d3: { name: "Edge-MX", vendor: "junos", model: "MX204", ip: "10.99.0.1" } },
  "netconfig/d/configs": { c0: { device: "d1", deviceName: "Core-SW-01", at: iso(6), text: cfg("Core-SW-01", good) }, c1: { device: "d1", deviceName: "Core-SW-01", at: iso(1), by: "Scheduler", text: cfg("Core-SW-01", good + "\nsnmp-server community topsecret RO") }, c2: { device: "d2", deviceName: "Access-SW-02", at: iso(2), text: cfg("Access-SW-02", "ip http server\nenable password cisco") }, c3: { device: "d3", deviceName: "Edge-MX", at: iso(2), text: "set system host-name Edge-MX" } } };
const flat = Object.fromEntries(Object.entries(seed).flatMap(([c, docs]) => Object.entries(docs).map(([id, v]) => [`${c}/${id}`, { id, hotel: 0, updatedAt: iso(1), ...v }])));
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage(); p.setDefaultTimeout(8000);
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(flat)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock); p.on("pageerror", e => bad("pageerror: " + e.message));
const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png` }); }, txt = (s) => p.locator(s).innerText().catch(() => "");
await p.goto(APP); await W(2500); await p.click('[data-rib="backups"]'); await W(); await p.click('[data-nccm-tab="compliance"]'); await W(200); await p.click('[data-fw="stig"]'); await W(300);
if (await p.locator("#ncfMatrix [data-control]").count() === 64 && /Edge-MX/.test(await txt("#ncfStigSkipped"))) ok("the STIG pack lists its 64 requirements and names the device it doesn't fit"); else bad("matrix " + await txt("#ncfStigSkipped"));
await p.click('[data-control="CISC-ND-000620"]'); await W(150);
if (/Access-SW-02/.test(await txt("#ncfControl")) && /enable password is used/.test(await txt("#ncfControl")) && !/Core-SW-01/.test(await txt("#ncfControl"))) ok("a requirement shows which switch fails and why"); else bad(await txt("#ncfControl"));
await shot("1-stig");
await p.selectOption('[aria-label="Show"]', "manual"); await W(150); await p.click('[data-control="CISC-ND-001470"]'); await W(150);
if (/End of support tab/.test(await txt("#ncfManual")) && await p.locator("#ncfMatrix [data-control]").count() < 64) ok("what needs a person is listed on its own"); else bad("manual " + await txt("#ncfControl"));
await shot("2-by-hand");
await p.click('[data-fw="nis2"]'); await W(200); if (/don't make you compliant/.test(await txt("#ncfComplianceTab")) && await p.locator("#ncfMatrix [data-control]").count() === 9) ok("NIS2 says that it is evidence only"); else bad("nis2");
await p.click('[data-fw="stig"]'); await p.click('[data-nccm-tab="overview"]'); await W(200); await p.click("#ncfReportOpen"); await p.fill('[aria-label="Organisation"]', "Riverside Hotel"); await p.click("#ncfReportSave"); await W(500);
const html = await p.evaluate(() => window.__html || "");
if (/Saved: .*Network audit report .*\.pdf/.test(await txt("#ncfReportMsg")) && /Riverside Hotel/.test(html) && /CHG-104/.test(html) && /12 entries/.test(html) && /by hand/i.test(html)) ok("the report has the name, the logged change, the checked log and the by-hand list"); else bad("report " + await txt("#ncfReportMsg"));
if (!/topsecret|enable password cisco/.test(html) && /snmp-server community &lt;hidden&gt;/.test(html)) ok("secrets are hidden in it"); else bad("secret in the report");
await shot("3-report");
if (SHOTS) { fs.writeFileSync(`${SHOTS}/report.html`, html); const q = await (await b.newContext()).newPage(); await q.setContent(html); await q.pdf({ path: `${SHOTS}/audit-report-example.pdf`, format: "A4", printBackground: true, margin: { top: "14mm", bottom: "16mm", left: "14mm", right: "14mm" } }); }
await b.close(); console.log(errors.length ? `FAIL ${errors.length}` : "PASS"); process.exit(errors.length ? 1 : 0);
