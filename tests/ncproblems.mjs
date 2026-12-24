// The problem log on the page (23 Dec 2026): clicks, pages and errors reach the desktop app's log without what was typed;
// the Problem log page lists, copies and saves; one page that fails leaves the others working.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import { SEED } from "./seed.mjs";
const errors = [], is = (c, m, got) => { if (c) console.log("  ✓ " + m); else { errors.push(m); console.log("  ✗ " + m + (got === undefined ? "" : ": " + JSON.stringify(got))); } };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1400, height: 900 } })).newPage(), W = (ms = 400) => p.waitForTimeout(ms);
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__s=[];window.__p=[];window.__on=true;window.netconfigDesktop={app:"netconfig",
  trouble:{add:(o)=>window.__p.push(o),step:(t,k,m)=>window.__s.push([k,t,m||""].join("|")),openFolder:async()=>{window.__f=1;return{ok:true}},text:async(v)=>({ok:true,on:window.__on=v}),clear:async()=>{window.__c=1;return{ok:true}},
    report:async()=>({ok:true,text:"THE REPORT"}),save:async()=>({ok:true,path:"~/r.txt"}),
    list:async(q)=>({ok:true,text:{on:window.__on,folder:"~/NetConfig Log"},rows:window.__c?[]:[{at:new Date().toISOString(),level:"warning",area:"Session",text:"The device refused the connection",fix:"Check the port number.",before:["10:00:00 Button Connect"],detail:"Call: term:open"},{at:new Date().toISOString(),level:"error",area:"SNMP",text:"boom",again:3}].filter(r=>!q.level||r.level===q.level)})}};`);
await p.goto(APP); await W(1500);
const steps = () => p.evaluate(() => window.__s), probs = () => p.evaluate(() => window.__p);
await p.click('[data-rib="session"]'); await W(); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "secret-host-1"); await p.keyboard.press("Tab"); await W();
let s = await steps();
is(s.some(x => /^OPEN\|Page "Home"/.test(x)) && s.some(x => /^CLICK\|Button "New session"\|<button data-rib=session>.* at \d+,\d+ of 1400x900/.test(x)), "opening a page and a click are recorded, with the element and where it is", s);
is(s.some(x => /^CHANGE\|Typed in "Remote Host \/ IP Address \*" \(13 characters, not kept\)/.test(x)) && !s.join().includes("secret-host-1"), "typing is recorded as the box and its length, not the words", s);
await p.keyboard.press("Escape"); await W(); is((await steps()).some(x => /^KEY\|Escape/.test(x)), "keys like Escape are recorded");
await p.evaluate(() => { setTimeout(() => { throw new Error("page broke"); }, 0); Promise.reject(new Error("promise broke")); }); await W();
is((await probs()).filter(x => /broke/.test(x.text) && x.detail).length === 2, "an error in the page and a failed promise reach the log", await probs());
await p.click('[data-rib="settings"]'); await p.click('[data-setpart="help"]'); await W(); await p.click("#ncfHelpProblems"); await W(600);
is(await p.locator('[data-toolhead="problems"]').isVisible() && await p.locator("[data-problem]").count() === 2 && /What to try: Check the port/.test(await p.locator("#ncfProbRows").innerText()), "Help opens the Problem log page, with what to try");
await p.click('[data-problem="warning"] button'); is(/Button Connect/.test(await p.locator("#ncfProbRows").innerText()), "Details shows what was done just before");
if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
await p.click("#ncfProbCopy"); await W(); is(await p.evaluate(() => navigator.clipboard.readText()) === "THE REPORT", "Copy report puts it on the clipboard");
await p.click("#ncfProbText"); await W(); is(!(await p.isChecked("#ncfProbText")) && await p.evaluate(() => window.__on === false), "the daily text file can be turned off");
await p.click("#ncfProbFolder"); is(await p.evaluate(() => window.__f === 1), "the NetConfig Log folder opens from the page");
await p.selectOption('[aria-label="Which problems"]', "error"); await W(); is(await p.locator("[data-problem]").count() === 1, "only errors can be shown");
await p.click("#ncfProbClear"); await W(200); const kept = await p.evaluate(() => !window.__c); await p.click("#ncfProbClear"); await W(); is(kept && await p.locator("[data-problem]").count() === 0, "Empty the log asks for a second press");
await p.evaluate(() => { window.__f = 0; }); await p.click('[data-rib="settings"]'); await p.click('[data-setpart="data"]'); await W(); await p.click("#ncfLogDir"); is(await p.evaluate(() => window.__f === 1), "and from Settings, Your data"); await p.keyboard.press("Escape"); await W();
await p.evaluate(() => { window.__f = 0; }); await p.fill("#ncfQuick", "log folder"); await W(200); await p.keyboard.press("Enter"); await W(200); is(await p.evaluate(() => window.__f === 1), "and from the box at the top");
// One page fails while it is drawn: only its tab says so.
await p.evaluate(() => { window.netconfigDesktop.audit = { get list() { throw new Error("audit page broke"); }, verify: async () => { throw new Error("x"); } }; Object.defineProperty(window.netconfigDesktop, "audit", { get() { throw new Error("audit page broke"); } }); });
await p.click('[data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-tool="audit"]'); await W();
is(/This page ran into a problem/.test(await p.locator("[data-broken]").innerText().catch(() => "")) && await p.locator("#ncfRail").isVisible(), "a page that fails says so in its own tab, and NetConfig stays open");
await p.click('[data-tabk="problems"]'); await W(); is(await p.locator("#ncfProblems").isVisible() && (await probs()).some(x => /Audit log/.test(x.area) && /audit page broke/.test(x.text)), "the other tabs go on, and the failure is in the log");
await b.close(); console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
