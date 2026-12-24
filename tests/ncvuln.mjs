// Known holes and End of support in Config backups (24 Dec 2026): the check asks once for each software version, the
// config decides whether the feature is on, a decision is kept and logged, and the support dates and own dates show.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs"; import { createRequire } from "module";
const DIR = import.meta.dirname, SHOTS = process.env.SHOTS || "", require = createRequire(import.meta.url);
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
// The records as electron/vuln.js hands them over.
const M = require("module"), load = M._load; M._load = function (n, ...a) { return n === "electron" ? {} : load.call(this, n, ...a); };
const { slim } = require("../electron/vuln.js"), items = JSON.parse(fs.readFileSync(`${DIR}/fixtures/nvd-iosxe-17.9.4.json`, "utf8")).vulnerabilities.map(v => slim(v.cve));
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 400) => p.waitForTimeout(ms);
const stub = `window.__asked=[];window.netconfigDesktop={app:"netconfig",
  vuln:{status:async()=>({ok:true,keyHint:"",cves:{},eol:{},kevAt:""}),check:async(c,f)=>{window.__asked.push(c);return window.__fail?{ok:false,message:"NVD is limiting questions right now. Wait a minute, then check again."}:{ok:true,at:new Date().toISOString(),items:${JSON.stringify(items)},note:""};},
    eol:async()=>({ok:true,message:"",eol:{"cisco-ios-xe":{at:new Date().toISOString(),releases:[{name:"17.9",fixesEnd:"2025-03-30",end:"2026-09-30",ended:true,latest:""}]}}}),setKey:async(k)=>/^\\w{8}-/.test(k)?{ok:true,keyHint:"…"+k.slice(-4)}:{ok:false,message:"That doesn't look like an NVD API key."}},
  term:{open:async()=>({ok:false}),write:async()=>{},resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
  audit:{add:async(e)=>{(window.__audit=window.__audit||[]).push(e);return{ok:true};},list:async()=>window.__audit||[]},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const at = "2026-12-24T01:00:00.000Z", cfg = (n, x) => `version 17.9\nhostname ${n}\n${x}\ninterface GigabitEthernet1/0/1\n switchport mode access\n`;
const seed = { ...SEED, "netconfig/d/devices": { d1: { name: "Core-SW-01", vendor: "ios", model: "C9300-24P", ip: "10.99.0.11", firmware: "17.09.04" }, d2: { name: "Access-SW-02", vendor: "ios", model: "C9200L-48P", ip: "10.99.0.12", firmware: "17.9.4" }, d3: { name: "Old-SW-03", vendor: "ios", model: "", ip: "10.99.0.13" }, d4: { name: "Branch-HW", vendor: "huawei", ip: "10.99.0.14", firmware: "V200R021" } },
  "netconfig/d/configs": { c1: { device: "d1", deviceName: "Core-SW-01", at, text: cfg("Core-SW-01", "ip http server\nip http secure-server\nsnmp-server community x RO") }, c2: { device: "d2", deviceName: "Access-SW-02", at, text: cfg("Access-SW-02", "no ip http server\nno ip http secure-server") } } };
const flat = Object.fromEntries(Object.entries(seed).flatMap(([c, docs]) => Object.entries(docs).map(([id, v]) => [`${c}/${id}`, { id, hotel: 0, updatedAt: at, ...v }])));
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
p.setDefaultTimeout(8000);
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(flat)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png` }); }, txt = (s) => p.locator(s).innerText().catch(() => "");
await p.goto(APP); await W(2500); await p.click('[data-rib="backups"]'); await W();
if (/not checked yet/.test(await txt("#ncfTileHoles")) && !(await p.evaluate(() => window.__asked.length))) ok("nothing is asked before the person presses Check now"); else bad("tile: " + await txt("#ncfTileHoles"));
await p.click('[data-nccm-tab="vuln"]'); await W(300);
const nc = await txt("#ncfNotCovered");
if (/Old-SW-03.*facts/s.test(nc) && /Branch-HW.*don't cover/s.test(nc)) ok("devices that can't be checked are listed with the reason"); else bad("not covered: " + nc);
await p.click("#ncfHolesCheck"); await W(700);
const asked = await p.evaluate(() => window.__asked);
if (asked.length === 1 && asked[0] === "cpe:2.3:o:cisco:ios_xe:17.9.4:*:*:*:*:*:*:*") ok("two devices on the same version are one question, with only the version in it"); else bad("asked " + JSON.stringify(asked));
const t1 = await txt("#ncfHolesTable");
if (/CVE-2023-20198/.test(t1) && /CVE-2025-20352/.test(t1) && !/Access-SW-02/.test(t1)) ok("Fix first lists the attacked holes on the switch with the web server and SNMP on, not on the one with both off"); else bad("first: " + t1.slice(0, 600));
await shot("1-known-holes");
await p.click('[data-holes="off"]'); await W(200);
if (/Access-SW-02/.test(await txt("#ncfHolesTable")) && await p.locator('#ncfHolesTable [data-seen="off"]').count() > 0) ok("the other switch's holes are under Feature not in the config, not hidden"); else bad("off");
await p.click('[data-holes="open"]'); await W(200);
const cli = await txt('#ncfHolesTable [data-cve="CVE-2025-20197"][data-dev="Core-SW-01"]');
if (/read the maker's advice/.test(cli)) ok("a hole whose feature can't be judged says to read the maker's advice"); else bad("cli: " + cli);
// a decision
await p.click('[data-holes="first"]'); await p.locator('[data-dev="Core-SW-01"] [data-decide="CVE-2023-20198"]').click(); await W(200);
await p.click("#ncfDecideSave"); await W(200);
if (/Write why/.test(await txt("#ncfDecide"))) ok("Not relevant needs a reason"); else bad("no reason asked");
await shot("2-decide");
await p.fill('#ncfDecide [aria-label="Reason or plan"]', "ACL 10 blocks the web page from every VLAN"); await p.click("#ncfDecideSave"); await W(300);
const t2 = await txt("#ncfHolesTable"), aud = await p.evaluate(() => (window.__audit || []).filter(e => e.via === "known holes"));
if (!/CVE-2023-20198/.test(t2) && aud.length === 1 && /not relevant · ACL 10/.test(aud[0].text)) ok("the decision takes it off Fix first and goes to the audit log"); else bad("mark: " + t2.slice(0, 200) + JSON.stringify(aud));
await p.reload(); await W(2000); await p.click('[data-rib="backups"]'); await W(); await p.click('[data-nccm-tab="vuln"]'); await p.click("#ncfHolesCheck"); await W(600); await p.click('[data-holes="na"]'); await W(200);
if (/CVE-2023-20198[\s\S]*ACL 10/.test(await txt("#ncfHolesTable"))) ok("it is remembered after a restart"); else bad("not kept");
await p.evaluate(() => { window.__fail = true; }); await p.click("#ncfHolesCheck"); await W(400);
if (/limiting questions/.test(await txt("#ncfVulnMsg")) && /CVE-2023-20198/.test(await txt("#ncfHolesTable"))) ok("a failed check says why and keeps the last answer"); else bad("fail: " + await txt("#ncfVulnMsg"));
// support
await p.click('[data-nccm-tab="support"]'); await W(200); await p.click("#ncfSupportCheck"); await W(400);
await p.fill("#ncfOwnDates", "C9200L-*, 2027-04-30, from the maker's notice\nC9300 2031"); await W(300);
const sup = await txt("#ncfSupportTable"), core = await txt('[data-sup="Core-SW-01"]'), acc = await txt('[data-sup="Access-SW-02"]');
if (/ended 2026-09-30/.test(core) && /normal fixes ended 2025-03-30/.test(core) && /date not known/.test(core)) ok("software support: ended, with where normal fixes ended; hardware without a date says so"); else bad("sup: " + sup);
if (/ends 2027-04-30/.test(acc) && /your list/.test(acc) && /Line 2/.test(await txt("#ncfOwnErrs"))) ok("own hardware dates match by model, and a bad line is named"); else bad("own: " + acc + await txt("#ncfOwnErrs"));
await shot("3-end-of-support");
await p.click('[data-nccm-tab="overview"]'); await W(300);
if (/2/.test(await txt("#ncfTileSupport"))) ok("the Overview counts both"); else bad("tile " + await txt("#ncfTileSupport"));
await shot("4-overview");
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
