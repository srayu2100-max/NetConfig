// The NCCM tabs in Config backups (23 Dec 2026): Overview, History with hidden secrets, Security with a workaround,
// Compliance against CIS / NIST, Golden config with its fix lines, and Safe change (back up first, send, check, confirm,
// or go back by itself when the device refuses a line).
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, SHOTS = process.env.SHOTS || "";
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 400) => p.waitForTimeout(ms);
// The "device" answers show running-config with window.__cfg, "% Invalid input" to a line with "bogus", and a prompt to the rest.
const stub = `window.__w=[];window.__cfg="";window.netconfigDesktop={app:"netconfig",tickets:{get:async()=>({ok:true,on:true,kind:"servicenow"}),create:async(o)=>{window.__tick=o;return{ok:true,kind:"servicenow",table:"change_request",id:"a".repeat(32),key:"CHG0030001",url:"https://sn.example.com/x"};},comment:async(t,x)=>{window.__note=[t.key,x];return{ok:true};}},
  term:{open:async(o,onData)=>{window.__d=onData;return{ok:true,id:"t1"};},write:async(id,t)=>{window.__w.push(t);const l=t.replace(/[\\r\\n]+$/,"");
    if(/show running-config/.test(t))setTimeout(()=>{window.__d("show running-config\\r\\nBuilding configuration...\\r\\n"+window.__cfg.replace(/\\n/g,"\\r\\n")+"\\r\\nCore-SW-01#");},100);
    else if(l&&!/^terminal/.test(l))setTimeout(()=>{window.__d(l+"\\r\\n"+(/bogus/.test(l)?"% Invalid input detected at '^' marker.\\r\\n":/show ip interface brief/.test(l)?"Vlan1 10.99.0.11 YES up up\\r\\n":"")+"Core-SW-01(config)#");},60);},
    resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
  audit:{add:async(e)=>{(window.__audit=window.__audit||[]).push(e);return{ok:true};},list:async()=>window.__audit||[]},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},
    services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png` }); };
await p.goto(APP); await W(2500);
await p.click('[data-rib="devices"]'); await W(); await p.click("#ncfAddDevice"); await W();
await p.fill('#ncfEdit [aria-label="Name"]', "Core-SW-01"); await p.fill('#ncfEdit [aria-label="Management IP"]', "10.99.0.11"); await p.click("#ncfSave"); await W(500);
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="telnet"]'); await W(200);
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Core telnet"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.11");
await p.click("#ncfSave"); await W(800); const cb = p.locator('[data-term="Core telnet"] [data-connect]'); if (await cb.count()) await cb.first().click(); await W(600);
const cfg = "hostname Core-SW-01\nenable password cisco\nusername admin password 7 0822455D0A16\nline vty 0 15\n transport input telnet ssh\nsnmp-server community public RO\nntp clock-period 17179870\n";
await p.evaluate((c) => { window.__cfg = c; }, cfg);
await p.click('[data-rib="backups"]'); await W();
if (await p.locator('[data-nccm-tab]').count() === 10) ok("Config backups has the ten tabs"); else bad("tabs: " + await p.locator('[data-nccm-tab]').count());
await p.click('[data-nccm-tab="history"]'); await W(300);
await p.selectOption('#ncfBackups [aria-label="Device"]', { index: 1 }); await W();
await p.click("#ncfByHand > summary"); await p.selectOption('#ncfBackups [aria-label="Connected session"]', { index: 1 }); await p.click("#ncfGetCfg"); await W(3500); await p.click("#ncfKeep"); await W(600);
await p.evaluate(() => { window.__cfg = window.__cfg.replace("enable password cisco", "enable password Sup3rS3cret").replace("17179870", "17179999") + "logging host 10.0.0.5\n"; });
await p.click("#ncfGetCfg"); await W(3500); await p.click("#ncfKeep"); await W(800);
const diff = await p.locator("#ncfDiff").innerText().catch(() => "");
if (/logging host 10\.0\.0\.5/.test(diff) && !/Sup3rS3cret/.test(diff) && !/clock-period/.test(diff)) ok("What changed hides the secret and leaves out the NTP drift line"); else bad("diff: " + diff.slice(0, 400));
await shot("2-history");
await p.click("#ncfReveal"); await W(300);
if (/Sup3rS3cret/.test(await p.locator("#ncfDiff").innerText()) && await p.evaluate(() => (window.__audit || []).some(e => e.via === "show secrets"))) ok("Show secrets shows them and writes it to the audit log"); else bad("reveal");
await p.click("#ncfReveal");
// Overview
await p.click('[data-nccm-tab="overview"]'); await W(400);
const ov = await p.locator('[data-ov="Core-SW-01"]').innerText();
if (/high/.test(ov) && /\+\d+ −\d+/.test(ov)) ok("Overview lists the device with its change, compliance and findings"); else bad("overview: " + ov);
await shot("1-overview");
// Security
await p.click('[data-nccm-tab="security"]'); await W(400);
const sec = await p.locator("#ncfFindings").innerText();
if (/Telnet/i.test(sec) && /type 7|Type 7/i.test(sec) && !/Sup3rS3cret|0822455D0A16/.test(sec)) ok("Security finds Telnet and the type 7 password, with the secret hidden"); else bad("security: " + sec.slice(0, 500));
await p.locator('[data-finding="telnet-vty"] [data-waive]').click(); await W(200);
await p.fill('#ncfWaiver [aria-label="Workaround"]', "VTY ACL 10 allows only the NOC subnet"); await p.fill('#ncfWaiver [aria-label="Fix by"]', "2027-03-31"); await p.click("#ncfWaiverSave"); await W(300);
if (/workaround/.test(await p.locator('[data-finding="telnet-vty"]').innerText())) ok("a workaround with a fix-by date marks the finding as accepted"); else bad("waiver");
await shot("3-security");
// Compliance
await p.click('[data-nccm-tab="compliance"]'); await W(400); await p.click('[data-fw="nist"]'); await W(300);
const mx = await p.locator("#ncfMatrix").innerText();
if (/AC-17/.test(mx) && /IA-5/.test(mx) && await p.locator('#ncfMatrix [data-cell="fail"]').count() > 0) ok("Compliance maps the checks to NIST controls and marks the failing ones"); else bad("matrix: " + mx.slice(0, 300));
await p.click('[data-control="secure-mgmt"]'); await W(200);
if (/Fails on/.test(await p.locator("#ncfControl").innerText())) ok("a control shows the failing lines and the fix"); else bad("control");
await shot("4-compliance");
// Golden config
await p.click('[data-nccm-tab="golden"]'); await W(400);
await p.locator('[data-gdev="Core-SW-01"] input[type="checkbox"]').check(); await W(200);
await p.fill('[aria-label="Core-SW-01 syslog"]', "10.0.0.5"); await p.fill('[aria-label="Core-SW-01 ntp"]', "10.0.0.1"); await W(500);
const miss = await p.locator("#ncfMissing").innerText(), fix = await p.locator("#ncfGoldenFix").innerText();
if (/ntp server 10\.0\.0\.1/.test(miss) && /service password-encryption/.test(miss) && /no transport input telnet ssh|transport input ssh/.test(fix)) ok("Golden config lists the missing and extra lines and the fix"); else bad("golden: " + miss + " / " + fix);
await shot("5-golden");
// Safe change from the golden fix
await p.click("#ncfGoldenSafe"); await W(400);
if (/ntp server 10\.0\.0\.1/.test(await p.inputValue("#ncfSafeLines")) && /revert timer 5/.test(await p.locator("#ncfSafeDry").innerText())) ok("Send the fix opens Safe change with the lines and a 5-minute revert timer"); else bad("safe preset");
await p.click("#ncfSafeStart"); await p.click("#ncfSafeGo"); await W(300);
if (/reason/.test(await p.locator("#ncfSafeErr").innerText())) ok("a reason or ticket is required"); else bad("no reason check");
await p.click("#ncfSafeTicket"); await p.click("#ncfSafeTicketSend"); await W(300);
{ const o = await p.evaluate(() => window.__tick), r = await p.inputValue("#ncfSafeReason"); if (/ntp server 10\.0\.0\.1/.test(o.text) && /^CHG0030001/.test(r)) ok("Make a ticket sends the devices and lines, and its number becomes the reason"); else bad("ticket " + JSON.stringify(o) + r); }
 await p.click("#ncfSafeGo"); await p.waitForSelector('#ncfSafeStart', { timeout: 60000 }); await W(300);
{ const n = await p.evaluate(() => window.__note); if (n && n[0] === "CHG0030001" && /Confirm and save: done/.test(n[1])) ok("the result is written on the ticket"); else bad("ticket note " + JSON.stringify(n)); }
const st = await p.locator("#ncfSafeSteps").innerText(), w = await p.evaluate(() => window.__w.join("|"));
if (/Confirm and save/.test(st) && /configure terminal revert timer 5/.test(w) && /configure confirm/.test(w) && /show running-config/.test(w)) ok("Safe change backs up, sends with the revert timer, checks and confirms"); else bad("safe run: " + st + " :: " + w.slice(-300));
if (await p.evaluate(() => (window.__audit || []).some(e => e.via === "safe change" && /CHG0030001/.test(e.text)))) ok("the change and its reason go to the audit log"); else bad("audit");
await shot("6-safe-change");
await p.evaluate(() => { window.__w = []; }); await p.fill("#ncfSafeLines", "bogus command"); await p.click("#ncfSafeStart"); await p.click("#ncfSafeGo"); await W(500); await p.waitForSelector('#ncfSafeStart', { timeout: 60000 }); await W(300);
const w2 = await p.evaluate(() => window.__w.join("|"));
if (/configure revert now/.test(w2) && !/configure confirm/.test(w2)) ok("a refused line makes it go back at once, without confirming"); else bad("revert: " + w2.slice(-300));
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
