// Autocomplete in the terminal (the market report's Nice 31): from your own commands, common ones, and the AI only when
// turned on; nothing at a password prompt, and no password kept.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs";
const errors = [], ok = (c, m, x) => { if (!c) errors.push(m); console.log((c ? "  ✓ " : "  ✗ ") + m + (c || x === undefined ? "" : ": " + JSON.stringify(x))); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined }), mock = fs.readFileSync(`${import.meta.dirname}/mock.js`, "utf8"), W = (ms = 300) => p.waitForTimeout(ms);
const stub = `window.__sent=[];window.__raw="";window.__q=[];window.__SAMPLE=async(q)=>{window.__q.push(q);const l=q.match(/Typed: (.*)$/)[1];return{text:window.__ans===undefined?l+"-the-rest":window.__ans};};window.netconfigDesktop={app:"netconfig",
  term:{open:async(o,onData)=>{let l="",pw=false,pr="SW1#";setTimeout(()=>onData(pr),30);window.__dev=(t)=>{window.__raw+=t;for(const c of t){
      if(c==="\\t"){if(l==="sh"){l="show ";onData("\\r"+pr+"show ");}continue;}
      if(c==="\\x7f"){if(l){l=l.slice(0,-1);onData("\\b \\b");}continue;}
      if(c!=="\\r"){l+=c;if(!pw)onData(c);continue;} const x=l;l="";window.__sent.push(x);onData("\\r\\n");
      if(pw)pw=false;else if(x==="enable"){pw=true;onData("Password: ");continue;}else if(x==="conf t")pr="SW1(config)#";else if(x==="end")pr="SW1#";onData(pr);}};return{ok:true,id:"t1"};},
    write:async(id,t)=>{setTimeout(()=>window.__dev(t),3);},resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
  audit:{add:async()=>({ok:true}),list:async()=>[],verify:async()=>({ok:true,count:0})},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const SEED = { "netconfig/d/sessions/a1": { name: "Core", proto: "telnet", host: "10.0.0.1", port: 23, hotel: 0 } };
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: 2 })).newPage(); await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock); p.on("pageerror", e => ok(false, "pageerror: " + e.message));
const T = '[data-term="Core"]', open = async () => { await p.click('#ncfTree [data-session="Core"]'); await W(400); const c = p.locator(`${T} [data-connect]`); if (await c.count()) await c.click(); await W(400); await p.click(`${T} .xterm`); };
const type = async (t) => { for (const c of t) { await p.keyboard.type(c); await W(15); } await W(120); };
const ghost = async () => { const g = p.locator(`${T} [data-ghost]`); return await g.count() && await g.isVisible() ? g.textContent() : ""; }, enter = async () => { await p.keyboard.press("Enter"); await W(120); }, sent = () => p.evaluate(() => window.__sent);
await p.goto(APP); await W(1800); await open();
console.log("Common commands and your own");
await type("show ru"); let g = await ghost(); ok(g === "nning-config", "a common command in grey", g);
const at = await p.evaluate((T) => { const g = document.querySelector(`${T} [data-ghost]`).getBoundingClientRect(), c = document.querySelector(`${T} .xterm-cursor`).getBoundingClientRect(); return [g.left - c.left, g.top - c.top]; }, T); ok(Math.abs(at[0]) < 2 && Math.abs(at[1]) < 3, "it starts at the cursor", at); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/6-suggest.png` });
ok(!(await p.evaluate(() => window.__raw)).includes("nning"), "nothing of it is sent before it is taken");
await p.keyboard.press("ArrowRight"); await W(120); await enter(); ok((await sent()).at(-1) === "show running-config", "Right arrow takes it, Enter sends it", await sent());
await p.evaluate(() => { window.__raw = ""; }); await type("xyz"); await p.keyboard.press("ArrowRight"); await W(80); ok((await p.evaluate(() => window.__raw)).endsWith("\x1b[C") && await ghost() === "", "without a suggestion Right arrow goes to the device"); await enter();
await type("show interfaces Gi1/0/7"); await enter(); await type("show int"); g = await ghost(); ok(g === "erfaces Gi1/0/7", "your own command comes first", g);
await p.keyboard.press("Alt+ArrowRight"); await W(120); ok(await ghost() === " Gi1/0/7", "Alt+Right takes one word", await ghost()); await enter();
await type("sh"); await p.keyboard.press("Tab"); await W(120); g = await ghost(); ok(g !== "" && "show " + g === "show interfaces", "after the device's own Tab it goes on from what the screen shows", g); await enter();
console.log("Modes and passwords");
await type("conf t"); await enter(); await type("sw"); g = await ghost(); ok(g === "itchport mode access", "in config mode, config commands", g); await enter();
await type("username bob secret Hunter22"); await enter(); await type("end"); await enter();
await type("enable"); await enter(); await type("sho"); ok(await ghost() === "", "nothing at a password prompt"); await type("Pass99"); await enter();
const kept = await p.evaluate(() => localStorage.getItem("netconfig.commands")); ok(!/Hunter22|Pass99/.test(kept) && /show interfaces Gi1\/0\/7/.test(kept), "commands are kept, passwords and secrets aren't", kept);
console.log("AI");
await type("ping 10.0"); await W(700); ok((await p.evaluate(() => window.__q.length)) === 0 && await ghost() === "", "the AI isn't asked until it is turned on"); await enter();
const set = async (f) => { await p.click('[data-rib="settings"]'); await p.click('[data-setpart="terminal"]'); await W(300); await f(); await p.keyboard.press("Escape"); await W(200); await p.click('[data-tabk="s:a1"]').catch(() => {}); await p.click(`${T} .xterm`); };
await set(() => p.check('[aria-label="Suggest with AI"]'));
await type("tftp-x"); await W(700); g = await ghost(); const q = await p.evaluate(() => window.__q.at(-1)); ok(g === "-the-rest", "turned on: the AI's answer in grey", g); ok(!!q && !/Hunter22|Pass99/.test(q) && /secret <hidden>/.test(q), "the screen goes to it with secrets taken out", q); await enter();
await p.evaluate(() => { window.__ans = "write erase"; }); await type("write e"); await W(700); ok(await ghost() === "", "a risky command from the AI isn't suggested", await ghost()); await enter();
await p.evaluate(() => { window.__q = []; window.__ans = undefined; }); await type("snmp-server community Abc123"); await W(700); ok(!(await p.evaluate(() => window.__q)).some(x => /Typed: .*Abc/.test(x)), "a line with a secret isn't sent to the AI"); await enter();
await set(async () => { await p.click("[data-cmdforget]"); ok(await p.evaluate(() => localStorage.getItem("netconfig.commands")) === null, "Forget them clears the kept commands"); await p.uncheck('[aria-label="Suggest commands"]'); });
await type("show ru"); ok(await ghost() === "", "turned off, nothing is suggested"); await enter(); ok(await p.evaluate(() => localStorage.getItem("netconfig.commands")) === null, "…or kept");
await b.close(); console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
