// Macros: record what is typed in a session, keep it under a name, and play it again (owner, 6 Dec 2026:
// "I want to all is yes for every function"). window.netconfigDesktop stands in for the desktop app.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
// Save & Launch and quick connect now connect by themselves (6 Dec 2026); a console cable still has its Connect button.
const connectIfNeeded = async (p, sel) => { const l = p.locator(sel); if (await l.count()) await l.first().click(); };
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 400) => p.waitForTimeout(ms);
const stub = `window.__sent=[];window.__h={};let __n=0;window.netconfigDesktop={app:"netconfig",
  term:{open:async(o,onData,onEnd)=>{const id="t"+(++__n);window.__h={id,onData,onEnd};return{ok:true,id};},
    write:async(id,t)=>{window.__sent.push(t);},resize:async()=>{},close:async()=>{},forgetHost:async()=>{},
    pickKey:async()=>({ok:false}),agent:async()=>({ok:false})},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},
    services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(APP); await W(2500);
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="ssh"]'); await W(200);
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Edge"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.31"); await p.fill('#ncfEdit [aria-label="Username"]', "admin");
await p.click("#ncfSave"); await W(800);
const T = '[data-term="Edge"]';
await connectIfNeeded(p, `${T} [data-connect]`); await W(400); await p.keyboard.type("pw\r"); await W(600);

console.log("Record");
await p.click(`${T} [data-rec]`); await W(200);
await p.click(`${T} .xterm`); await p.keyboard.type("show version\r"); await p.keyboard.type("show ip int brief\r"); await W(300);
await p.click(`${T} [data-recstop]`); await W(200);
await p.fill(`${T} [aria-label="Macro name"]`, "Health check"); await p.click(`${T} [data-reckeep]`); await W(300);
const saved = await p.evaluate(() => JSON.parse(localStorage.getItem("netconfig.macros") || "[]"));
if (saved.length === 1 && saved[0].name === "Health check" && /show version\r/.test(saved[0].text) && /show ip int brief\r/.test(saved[0].text)) ok("Stop recording, a name and Keep save what was typed");
else bad("saved: " + JSON.stringify(saved));

console.log("Play");
await p.evaluate(() => { window.__sent = []; });
await p.selectOption(`${T} [aria-label="Play a macro"]`, "Health check"); await W(1200);
const sent = await p.evaluate(() => window.__sent.join(""));
if (sent === "show version\rshow ip int brief\r") ok("playing the macro sends the same lines again"); else bad("played: " + JSON.stringify(sent));
await p.click(`${T} [data-recstop]`, { timeout: 500 }).then(() => bad("still recording"), () => ok("recording has stopped"));

console.log("Empty recording");
await p.click(`${T} [data-rec]`); await W(100); await p.click(`${T} [data-recstop]`); await W(200);
if (await p.locator(`${T} [aria-label="Macro name"]`).count() === 0) ok("stopping with nothing typed keeps no macro"); else bad("asked for a name for an empty macro");
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
