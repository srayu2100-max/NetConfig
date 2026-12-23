// Sending to chosen sessions (the market report's Nice 31): all, none, on screen, a workspace, a saved group; in the
// broadcast bar, Snippets and Scripts.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs";
const errors = [], ok = (c, m, x) => { if (!c) errors.push(m); console.log((c ? "  ✓ " : "  ✗ ") + m + (c || x === undefined ? "" : ": " + JSON.stringify(x))); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined }), mock = fs.readFileSync(`${import.meta.dirname}/mock.js`, "utf8"), W = (ms = 300) => p.waitForTimeout(ms);
const stub = `window.__sent={};window.netconfigDesktop={app:"netconfig",
  term:{open:async(o,onData)=>{const id="t-"+o.host;setTimeout(()=>onData("SW#"),30);window.__sent[o.host]="";return{ok:true,id};},write:async(id,t)=>{window.__sent[id.slice(2)]+=t;},resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
  audit:{add:async()=>({ok:true}),list:async()=>[],verify:async()=>({ok:true,count:0})},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const S = (name, n, folder) => ({ name, proto: "telnet", host: `10.0.0.${n}`, port: 23, folder, hotel: 0 });
const SEED = { "netconfig/d/sessions/a1": S("Core", 1, "Site A"), "netconfig/d/sessions/a2": S("Floor", 2, "Site A"), "netconfig/d/sessions/b1": S("Edge", 3, "Site B"), "netconfig/d/snippets/x1": { name: "Clock", cmd: "show clock" } };
const p = await (await b.newContext({ viewport: { width: 1600, height: 950 }, deviceScaleFactor: 2 })).newPage(); await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock); p.on("pageerror", e => ok(false, "pageerror: " + e.message));
await p.goto(APP); await W(1800);
for (const n of ["Core", "Floor", "Edge"]) { await p.click(`#ncfTree [data-session="${n}"]`); await W(400); const c = p.locator(`[data-term="${n}"] [data-connect]`); if (await c.count()) await c.click(); await W(400); }
// Who got something since the last look: 1 Core, 2 Floor, 3 Edge.
const got = async () => p.evaluate(() => { const r = Object.entries(window.__sent).filter(([, t]) => t).map(([h]) => h.split(".")[3]).sort().join(""); for (const k in window.__sent) window.__sent[k] = ""; return r; });
const bar = '#ncfMulti', cmd = async () => { await got(); await p.fill(`${bar} [aria-label="Command for the chosen sessions"]`, "show clock"); await p.press(`${bar} [aria-label="Command for the chosen sessions"]`, "Enter"); await W(150); return got(); };
const choose = async (label) => { const v = await p.locator(`${bar} select option`, { hasText: label }).getAttribute("value"); await p.selectOption(`${bar} select`, v); await W(150); };
console.log("Broadcast bar");
await p.click('[data-rib="multi"]'); await W(); let g = await cmd(); ok(g === "123", "starts with every connected session", g);
await p.click(`${bar} [data-pick="none"]`); await W(150); g = await cmd(); ok(g === "" && /Choose at least one/.test(await p.locator("#ncfNote").innerText()), "None sends nothing and says so", g);
await p.click(`${bar} [data-pick="screen"]`); await W(150); g = await cmd(); ok(g === "3", "On screen: only the open tab", g);
await p.click('[data-rib="split"]'); await W(300); await p.click(`${bar} [data-pick="screen"]`); await W(150); g = await cmd(); ok(g === "23", "On screen in a split view: both", g);
await choose("Site A"); g = await cmd(); ok(g === "12", "a workspace: its sessions", g);
await p.click(`${bar} [data-pick="none"]`); for (const n of ["Core", "Edge"]) await p.check(`${bar} [data-bc="${n}"]`);
await p.click(`${bar} [data-groupnew]`); await p.fill(`${bar} [aria-label="Group name"]`, "Routers"); await p.click(`${bar} [data-groupsave]`); await W(300);
await p.click(`${bar} [data-pick="all"]`); await W(150); await choose("Routers"); g = await cmd(); ok(g === "13", "a saved group: its sessions", g); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/5-groups.png` });
await got(); await p.click('[data-term="Edge"] .xterm'); await p.keyboard.type("x"); await W(150); g = await got(); ok(g === "13", "typing in one of the group goes to the group", g);
console.log("Snippets and scripts");
await p.click("#ncfBcOff"); await p.click('[data-rib="snippets"]'); await W(300);
const snip = async (label) => { const v = await p.locator("#ncfSnipTo option", { hasText: label }).getAttribute("value"); await p.selectOption("#ncfSnipTo", v); await got(); await p.click('[data-snip="Clock"] button >> nth=0'); await W(150); return got(); };
g = [await snip("This session"), await snip("Sessions on screen"), await snip("Every connected"), await snip("Site B"), await snip("Routers")].join(); ok(g === "3,23,123,3,13", "a snippet goes to this session, the screen, all, a workspace, a group", g);
await p.click('[data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-tool="scripts"]'); await W(300); await p.click("[data-scriptnew]"); await W(150);
const v = await p.locator("#ncfScripts [data-quickpick] option", { hasText: "Routers" }).getAttribute("value"); await p.selectOption("#ncfScripts [data-quickpick] select", v); await p.fill('#ncfScripts [aria-label="Script"]', 'await nc.send("show clock")'); await got(); await p.click("[data-scriptrun]"); await W(600); g = await got(); ok(g === "13", "a script runs on a group", g);
await p.click('[data-rib="multi"]'); await W(); await choose("Routers"); await p.click(`${bar} [data-groupdel]`); await p.click(`${bar} [data-groupdel]`); await W(300); ok(!(await p.locator(`${bar} select option`, { hasText: "Routers" }).count()) && await p.locator('#ncfTree [data-session="Edge"]').count() === 1, "Delete asks again, then removes the group and keeps its sessions");
await b.close(); console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
