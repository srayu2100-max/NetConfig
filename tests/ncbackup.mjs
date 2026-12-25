// Config drift and compliance (the plan's Phase 2, 6 Dec 2026): Read the config from a connected session, keep it,
// an alert when the config changed since the last backup, the rule check with fixes, and Back up and check connected devices.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
// Save & Launch and quick connect now connect by themselves (6 Dec 2026); a console cable still has its Connect button.
const connectIfNeeded = async (p, sel) => { const l = p.locator(sel); if (await l.count()) await l.first().click(); };
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 400) => p.waitForTimeout(ms);
// The "device": answers show running-config with window.__cfg, then a prompt.
const stub = `window.__w=[];window.__cfg="";window.netconfigDesktop={app:"netconfig",
  term:{open:async(o,onData)=>{window.__d=onData;return{ok:true,id:"t1"};},write:async(id,t)=>{window.__w.push(t);if(/show running-config/.test(t))setTimeout(()=>{window.__d("show running-config\\r\\nBuilding configuration...\\r\\n"+window.__cfg.replace(/\\n/g,"\\r\\n")+"\\r\\nCore-SW-01#");},100);},
    resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},
    services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(APP); await W(2500);
await p.click('[data-rib="devices"]'); await W(); await p.click("#ncfAddDevice"); await W();
await p.fill('#ncfEdit [aria-label="Name"]', "Core-SW-01"); await p.fill('#ncfEdit [aria-label="Management IP"]', "10.99.0.11"); await p.click("#ncfSave"); await W(500);
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="telnet"]'); await W(200);
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Core telnet"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.11");
await p.click("#ncfSave"); await W(800); await connectIfNeeded(p, '[data-term="Core telnet"] [data-connect]'); await W(600);
const cfg1 = "hostname Core-SW-01\nenable password cisco\nline vty 0 4\n transport input telnet ssh\nip http server\nsnmp-server community public RO\n";
await p.evaluate((c) => { window.__cfg = c; }, cfg1);
await p.click('[data-rib="backups"]'); await W(); await p.click('[data-nccm-tab="history"]'); await W(300); await p.selectOption('#ncfBackups [aria-label="Device"]', { index: 1 }); await W();
await p.click("#ncfByHand > summary"); await p.selectOption('#ncfBackups [aria-label="Connected session"]', { index: 1 }); await p.click("#ncfGetCfg"); await W(3500);
const got = await p.inputValue("#ncfConfig"), w = await p.evaluate(() => window.__w.join("|"));
if (/^hostname Core-SW-01/m.test(got) && /snmp-server community public/.test(got) && !/Core-SW-01#\s*$/.test(got) && /terminal length 0/.test(w)) ok("Read the config turns paging off, sends show running-config and fills in the reply without the prompt"); else bad("got: " + JSON.stringify(got) + " w: " + w);
await p.click("#ncfKeep"); await W(600);
const rules = await p.locator("#ncfRules").innerText();
if (/✗\s*No Telnet/.test(rules) && /✗\s*Enable secret/.test(rules) && /✗\s*No default SNMP/.test(rules) && /✗\s*No plain HTTP/.test(rules)) ok("the rules find Telnet, enable password, SNMP public and HTTP"); else bad("rules: " + rules);
if (/\d+ of \d+/.test(await p.locator('#ncfCompliance [data-comp="Core-SW-01"]').innerText())) ok("the device table shows how many rules passed"); else bad("summary");
await p.evaluate(() => { window.__cfg = "hostname Core-SW-01\nservice password-encryption\nenable secret 9 $9$abc\nline vty 0 4\n transport input ssh\nsnmp-server community N3tw0rk RO\nip ssh version 2\n"; });
await p.click("#ncfGetCfg"); await W(3500); await p.click("#ncfKeep"); await W(600);
if (/config changed/.test(await p.locator("#ncfDrift").innerText())) ok("a changed config raises the drift alert with lines added and removed"); else bad("no drift alert");
if (/\+\d+ −\d+/.test(await p.locator("#ncfVersions").innerText())) ok("each version shows its change against the one before"); else bad("no change col");
const r2 = await p.locator("#ncfRules").innerText();
if (/✓\s*No Telnet/.test(r2) && /✓\s*Enable secret/.test(r2) && /✓\s*SSH version 2/.test(r2)) ok("after the fixes, those rules pass"); else bad("rules2: " + r2);
await p.locator('#ncfRules details summary').click(); await p.fill('#ncfRules [aria-label="Your own rules"]', "must: ^ip domain[- ]name\nnever: community N3tw0rk"); await W(300);
const r3 = await p.locator("#ncfRules").innerText();
if (/✗\s*Must have: \^ip domain/.test(r3) && /✗\s*Must not have: community N3tw0rk/.test(r3)) ok("your own must / never rules are checked"); else bad("custom: " + r3);
await p.evaluate(() => { window.__w = []; window.__cfg += "ntp server 10.0.0.1\n"; });
await p.click("#ncfCheckAll"); await W(4500);
if (/Core-SW-01: CHANGED/.test(await p.locator("#ncfSweep").innerText())) ok("Back up and check connected devices finds the device by its IP, reads and keeps the change"); else bad("sweep: " + await p.locator("#ncfSweep").innerText().catch(() => "none"));
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
