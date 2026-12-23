// Scripts (the market report's Should 28): run, wait, --More--, ask, errors, Stop, no network, the recorder and the
// button bar. A small stand-in device answers what is typed.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs";
const errors = [], ok = (c, m, x) => { if (!c) errors.push(m); console.log((c ? "  ✓ " : "  ✗ ") + m + (c || x === undefined ? "" : ": " + JSON.stringify(x))); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined }), mock = fs.readFileSync(`${import.meta.dirname}/mock.js`, "utf8"), W = (ms = 300) => p.waitForTimeout(ms);
const stub = `window.__sent=[];window.__a=[];window.netconfigDesktop={app:"netconfig",
  term:{open:async(o,onData,onEnd)=>{const id="t"+Math.random();let l="",pw=false,more=false;window.__h={id,onEnd};setTimeout(()=>onData("SW1#"),50);window.__dev=(t)=>{for(const c of t){
      if(more){more=false;onData("\\r        \\rline two\\r\\nSW1#");continue;}
      if(c!=="\\r"){l+=c;if(!pw)onData(c);continue;} const x=l;l="";window.__sent.push(x);onData("\\r\\n");
      if(pw){pw=false;onData("SW1#");}else if(x==="show long"){more=true;onData("line one\\r\\n --More-- ");}else if(x==="show version")setTimeout(()=>onData("Cisco IOS, Version 17.12.4, RELEASE\\r\\nup 3 days\\r\\nSW1#"),400);
      else if(x==="enable"){pw=true;onData("Password: ");}else if(x==="reload")onData("Proceed? [confirm]");else if(x==="hang")onData("...");else onData("SW1#");}};return{ok:true,id};},
    write:async(id,t)=>window.__dev(t),resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
  audit:{add:async(o)=>{window.__a.push(o);return{ok:true};},list:async()=>[],verify:async()=>({ok:true,count:0})},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const SEED = { "netconfig/d/sessions/a1": { name: "Core", proto: "telnet", host: "10.0.0.1", port: 23, folder: "Site A", hotel: 0 }, "netconfig/d/snippets/x1": { name: "Clock", cmd: "show clock", button: true, on: "f:Site A" }, "netconfig/d/snippets/x2": { name: "Other", cmd: "show other", button: true, on: "s:zzz" } };
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: 2 })).newPage(); await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock); p.on("pageerror", e => ok(false, "pageerror: " + e.message));
await p.goto(APP); await W(1800); await p.click('[data-session="Core"]'); await W(400); const T = '[data-term="Core"]'; if (await p.locator(`${T} [data-connect]`).count()) await p.click(`${T} [data-connect]`); await W(500);
ok(await p.locator('[data-btn="Clock"]').count() === 1 && await p.locator('[data-btn="Other"]').count() === 0, "a button made for a workspace shows in its sessions, one for another session doesn't");
await p.click('[data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-tool="scripts"]'); await W(400); await p.click("[data-scriptnew]"); await p.check('[data-scripton="Core"]');
const run = async (code, done = true) => { await p.fill('#ncfScripts [aria-label="Script"]', code); await p.click("[data-scriptrun]"); if (done) await p.waitForFunction(() => document.querySelector("[data-run]")?.dataset.run !== "running", null, { timeout: 8000 }).catch(() => {}); await W(100); return (await p.locator("[data-run]").first().innerText()); };
let o = await run('const v = await nc.run("show version"); nc.print(v.match(/Version ([\\d.]+)/)[1], v.split("\\n").length);'); ok(/done/.test(o) && /17\.12\.4 2/.test(o), "run() waits for the prompt and gives the answer without the command or prompt", o);
o = await run('nc.print(JSON.stringify(await nc.run("show long")));'); ok(/"line one\\n\s*line two"/.test(o), "--More-- is answered", o);
o = await run('await nc.send("reload"); await nc.waitFor(/\\[confirm\\]/); await nc.send("n"); nc.print("safe")'); ok(/safe/.test(o), "waitFor() a question", o);
o = await run('await nc.run("hang", 1)'); ok(/failed/.test(o) && /Waited 1 s for the prompt/.test(o), "a prompt that never comes is an error that says so", o);
o = await run('nc.print(typeof fetch, typeof XMLHttpRequest, typeof WebSocket, typeof indexedDB, typeof importScripts, typeof document, Object.getOwnPropertyNames(nc).includes("vault"))'); ok(/undefined undefined undefined undefined undefined undefined false/.test(o), "a script has no network, storage or page", o);
o = await run('let x = ;'); ok(/failed/.test(o) && /on line 1/.test(o), "a mistake in the script names its line", o);
o = await run('await nc.sendPassword()'); ok(/no vault password/.test(o), "sendPassword() without one says so", o);
await run('const v = await nc.ask("Which VLAN?"); await nc.run("vlan " + v);', false); await p.fill('[aria-label="Answer"]', "30"); await p.click("[data-scriptanswer]"); await W(600); ok((await p.evaluate(() => window.__sent)).includes("vlan 30"), "ask() asks in a window");
ok((await p.evaluate(() => window.__a)).some(x => x.text === "vlan 30" && /^script /.test(x.via)), "the audit log says a script sent it");
await run('for(;;);', false); await W(300); await p.click("[data-runstop]"); await W(100); ok(await p.locator("[data-run]").first().getAttribute("data-run") === "stopped", "Stop ends even a script that never pauses");
await run('await nc.sleep(30)', false); await p.evaluate(() => window.__h.onEnd({ id: window.__h.id, message: "gone" })); await W(200); await p.click("[data-runstop]");
await p.fill('[aria-label="Script name"]', "Ver"); await p.fill('#ncfScripts [aria-label="Script"]', 'nc.print(await nc.run("show version"))'); await p.check('[aria-label="Script on the button bar"]'); await p.click("[data-scriptsave]"); await W(300); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/4-scripts.png` });
console.log("Button and recorder");
await p.click('[data-tabk="s:a1"]'); await W(200); await p.click(`${T} [data-connect]`); await W(400); await p.evaluate(() => { window.__sent = []; }); await p.click('[data-btnscript="Ver"]'); await W(1200); ok((await p.evaluate(() => window.__sent)).join() === "show version", "the script's button runs it in the session shown");
await p.click('[data-tabk="scripts"]'); await p.click("[data-scriptrec]"); await p.click('[data-tabk="s:a1"]'); await W(200); await p.click(`${T} .xterm`);
for (const x of ["show clock", "enable", "hunter2", "reload", "n"]) { await p.keyboard.type(x + "\r", { delay: 5 }); await W(150); }
await p.click('[data-tabk="scripts"]'); await p.click("[data-scriptrec]"); await W(300); const code = await p.inputValue('#ncfScripts [aria-label="Script"]');
ok(/run\("show clock"\)/.test(code) && /waitFor\(\/password\/i\);\nawait nc.sendPassword\(\)/.test(code) && /send\("enable"\)/.test(code) && /send\("reload"\);\nawait nc.waitFor\(".*\[confirm\]"\);\nawait nc.send\("n"\)/.test(code) && !code.includes("hunter2"), "Record writes a script, with the password left out", code);
await b.close(); console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
