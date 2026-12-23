// The audit log (the plan's Phase 2, 6 Dec 2026): what a session sends reaches the log line by line, with where it came
// from; a line typed at a password prompt and the vault password are logged hidden; the Audit log page lists and checks.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
// Save & Launch and quick connect now connect by themselves (6 Dec 2026); a console cable still has its Connect button.
const connectIfNeeded = async (p, sel) => { const l = p.locator(sel); if (await l.count()) await l.first().click(); };
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 400) => p.waitForTimeout(ms);
const stub = `window.__a=[];window.__h={};window.netconfigDesktop={app:"netconfig",
  term:{open:async(o,onData,onEnd)=>{window.__h={onData,onEnd};return{ok:true,id:"t1"};},write:async()=>{},resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
  audit:{add:async(o)=>{window.__a.push(o);return{ok:true};},list:async(q)=>window.__a.map((x,i)=>({...x,seq:i+1,at:new Date().toISOString(),user:"max"})).reverse().filter(x=>!q.q||JSON.stringify(x).includes(q.q)),
    verify:async()=>({ok:true,count:window.__a.length}),export:async()=>({ok:true,path:"/x.csv",count:1}),openFolder:async()=>{}},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},
    services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(APP); await W(2500);
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="telnet"]'); await W(200);
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Dist sw"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.50");
await p.click("#ncfSave"); await W(800); await connectIfNeeded(p, '[data-term="Dist sw"] [data-connect]'); await W(600);
const A = () => p.evaluate(() => window.__a);
let a = await A(); if (a.some(x => x.kind === "connect" && x.session === "Dist sw" && x.host === "10.99.0.50")) ok("connecting is logged"); else bad("no connect: " + JSON.stringify(a));
await p.click('[data-term="Dist sw"] .xterm'); await p.keyboard.type("show ip int brf"); await p.keyboard.press("Backspace"); await p.keyboard.press("Backspace"); await p.keyboard.type("rief\r"); await W(300);
await p.evaluate(() => window.__h.onData("\r\nSwitch>enable\r\nPassword: ")); await W(200);
await p.keyboard.type("s3cret!\r"); await W(300);
a = await A(); const cmds = a.filter(x => x.kind === "command").map(x => x.text);
if (cmds.includes("show ip int brief")) ok("a typed line is logged as the device got it (with Backspace applied)"); else bad("cmds: " + JSON.stringify(cmds));
if (!JSON.stringify(a).includes("s3cret") && cmds.includes("[hidden: typed at a password prompt]")) ok("a line typed at a Password: prompt is logged hidden"); else bad("password leaked: " + JSON.stringify(cmds));
await p.click('[data-term="Dist sw"] button:has-text("Disconnect")'); await W(400);
a = await A(); if (a.at(-1).kind === "disconnect") ok("Disconnect is logged"); else bad("no disconnect");
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="audit"]'); await W(800);
if (await p.locator("#ncfAuditRows tbody tr").count() >= 4 && /unchanged/.test(await p.locator("#ncfAuditChain").innerText())) ok("the Audit log page lists the entries and says the chain is unchanged"); else bad("page: " + await p.locator("#ncfAudit").innerText());
await p.fill('#ncfAudit [aria-label="Search the audit log"]', "brief"); await W(700);
if (await p.locator("#ncfAuditRows tbody tr").count() === 1) ok("search narrows the list"); else bad("search: " + await p.locator("#ncfAuditRows tbody tr").count());
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
