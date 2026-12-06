// Saved workspaces: keep the open tabs under a name and open them again, connecting the sessions (owner, 6 Dec 2026:
// "I want to all is yes for every function"). window.netconfigDesktop stands in for the desktop app.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 400) => p.waitForTimeout(ms);
const stub = `window.__sent=[];window.__h={};let __n=0;window.netconfigDesktop={app:"netconfig",
  term:{open:async(o,onData,onEnd)=>{(window.__opens=window.__opens||[]).push(o);const id="t"+(++__n);window.__h={id,onData,onEnd};return{ok:true,id};},
    write:async(id,t)=>{window.__sent.push(t);},resize:async()=>{},close:async()=>{},forgetHost:async()=>{},
    pickKey:async()=>({ok:false}),agent:async()=>({ok:false})},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},
    services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(APP); await W(2500);
const mk = async (name, host) => { await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="ssh"]'); await W(200);
  await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', name); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', host); await p.fill('#ncfEdit [aria-label="Username"]', "admin");
  await p.click("#ncfSave"); await W(800); };
await mk("Core A", "10.99.1.1"); await mk("Core B", "10.99.1.2");
const more = async (k) => { await p.click('[data-rib="more"]'); await W(200); await p.click(`#ncfMore [data-rib="${k}"]`); await W(400); };
await more("audit");
const tabsNow = () => p.$$eval("[data-tabk]", els => els.map(e => e.getAttribute("data-tabk")));
const before = await tabsNow();
console.log("Save");
await more("workspaces");
await p.fill('#ncfWs [aria-label="Workspace name"]', "Core switches"); await p.click("#ncfWsSave"); await W(300);
const ws = await p.evaluate(() => JSON.parse(localStorage.getItem("netconfig.workspaces") || "[]"));
if (ws.length === 1 && ws[0].name === "Core switches" && ws[0].tabs.length === before.length && ws[0].cur === "audit") ok(`the open tabs (${before.length}) and the one in front are saved`); else bad("saved: " + JSON.stringify(ws));
console.log("Open again");
await p.keyboard.press("Escape"); await W(200);
for (const k of before.filter(k => k !== "home")) { await p.click(`[data-tabk="${k}"] [aria-label^="Close"]`); await W(150); }
if ((await tabsNow()).length === 1) ok("all tabs closed but Home"); else bad("tabs left: " + await tabsNow());
await p.evaluate(() => { window.__opens = []; });
await more("workspaces"); await p.click('[data-ws="Core switches"] [data-wsopen]'); await W(1500);
const after = await tabsNow();
if (before.every(k => after.includes(k))) ok("Open brings back every tab"); else bad(`before ${before} after ${after}`);
if (await p.getAttribute('[data-tabk="audit"]', "aria-selected") === "true") ok("the tab that was in front is in front again"); else bad("wrong tab in front");
for (const h of ["10.99.1.1", "10.99.1.2"]) { const n = await p.locator(`[data-term="${h === "10.99.1.1" ? "Core A" : "Core B"}"]`).count(); if (!n) bad("no session tab for " + h); }
await W(400);
await p.click(`[data-tabk="${after.find(k => k.startsWith("s:"))}"]`); await W(600);
const term = await p.locator('[data-term="Core A"]').innerText().catch(() => "");
if (/password/i.test(term)) ok("the sessions start connecting (asks for the password)"); else bad("Core A did not start connecting: " + term.slice(-200));
console.log("Delete");
await more("workspaces"); await p.click('[data-ws="Core switches"] [data-wsdel]'); await W(200);
if ((await p.evaluate(() => JSON.parse(localStorage.getItem("netconfig.workspaces")))).length === 0) ok("Delete removes it"); else bad("not deleted");
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
