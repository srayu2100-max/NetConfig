// Mosh in a session: the setting, what is asked of the desktop app, and the line shown when the device doesn't answer.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs";
const errors = [], ok = (c, m, x) => { if (!c) errors.push(m); console.log((c ? "  ✓ " : "  ✗ ") + m + (c || x === undefined ? "" : ": " + JSON.stringify(x))); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined }), mock = fs.readFileSync(`${import.meta.dirname}/mock.js`, "utf8"), W = (ms = 300) => p.waitForTimeout(ms);
const stub = `window.netconfigDesktop={app:"netconfig",term:{open:async(o,onData,onEnd,onPrompt,onNote)=>{window.__o=o;window.__note=onNote;setTimeout(()=>onData("$ "),30);return{ok:true,id:"t1"};},write:async()=>{},resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
  audit:{add:async()=>({ok:true}),list:async()=>[],verify:async()=>({ok:true,count:0})},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify({ "netconfig/d/sessions/a1": { name: "Server", proto: "ssh", host: "10.0.0.9", port: 22, user: "me", auth: "agent", hotel: 0, mosh: true } })};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock); p.on("pageerror", e => ok(false, "pageerror: " + e.message));
await p.goto(APP); await W(1800); await p.click('#ncfTree [data-session="Server"]'); await W(400); const T = '[data-term="Server"]'; if (await p.locator(`${T} [data-connect]`).count()) await p.click(`${T} [data-connect]`); await W(400);
ok(await p.evaluate(() => window.__o && window.__o.mosh === true), "a session with Mosh on asks for it");
ok(!(await p.locator(`${T} [data-sessbar] select option`, { hasText: "Zmodem" }).count()), "file transfers inside the terminal aren't offered: Mosh can't carry them");
await p.evaluate(() => window.__note("No answer from the device for 9 seconds. Mosh goes on by itself when the network is back.")); await W(100); ok(/No answer from the device for 9 seconds/.test(await p.locator(`${T} [data-quiet]`).innerText().catch(() => "")), "a silence is told above the terminal");
await p.evaluate(() => window.__note("")); await W(100); ok(!(await p.locator(`${T} [data-quiet]`).count()), "…and goes when the device answers");
await b.close(); console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
