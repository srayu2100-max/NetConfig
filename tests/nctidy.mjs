// Dead buttons and the tidy pages (owner, 24 Dec 2026: "check the dead button and fix, also unclear features", "make it
// organized and clean"): a button never does nothing, nothing sticks out of its page, and the menu's pages share one title.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined }), p = await (await b.newContext({ viewport: { width: 1280, height: 860 } })).newPage(); p.setDefaultTimeout(4000);
const stub = `window.__picks=0;window.netconfigDesktop={app:"netconfig",look:{dnsServers:async()=>({ok:true,servers:[]}),dns:async()=>({ok:true,records:[]}),smtp:async()=>({ok:true})},net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],pickFolder:async()=>{window.__picks++;return "";},onEvent:()=>()=>{}},
  services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + fs.readFileSync(import.meta.dirname + "/mock.js", "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message)); const W = (ms = 250) => p.waitForTimeout(ms);
await p.goto(APP); await W(1500);
const out = () => p.evaluate(() => { const r = document.querySelector("#ncfPanes").getBoundingClientRect(); return [...document.querySelectorAll("#ncfPanes button, #ncfPanes input, #ncfPanes select")].filter(e => { const x = e.getBoundingClientRect(); return x.width && x.right > r.right + 1; }).map(e => e.id || e.innerText); });
for (const [k, t] of [["devices", "Devices"], ["backups", "Config backups"], ["ai", "Set up with AI"], ["settings", "Settings & Help"]]) { await p.click(`#ncfRail [data-rib="${k}"]`); await W();
  const h = await p.locator("[data-pagehead] h1:visible").allInnerTexts(), o = await out(); if (h.join() === t && !o.length) ok(`${t}: the shared title, and nothing sticks out`); else bad(`${k}: ${h} / ${o}`); }
await p.click('#ncfRail [data-rib="servers"]'); await W(600); await p.click("#ncfTftpPick"); await p.click("#ncfTftpRecvPick"); await W();
if (await p.evaluate(() => window.__picks) === 2 && !(await out()).length) ok("both Browse buttons of the TFTP server can be pressed, and stay inside the page"); else bad("browse " + await out());
if (/folder first/.test(await p.getAttribute("#ncfTftpStart", "title") || "")) ok("the greyed-out Start says what it needs"); else bad("start title");
const tool = async (k) => { await p.click('#ncfRail [data-rib="tools"]'); await W(); await p.click(`#ncfToolbox [data-tool="${k}"]`); await W(); };
await tool("dnslookup"); await p.click('[data-go="ncfDnsQ"]'); await W();
if (await p.locator("[data-need]").isVisible() && await p.evaluate(() => document.activeElement.id) === "ncfDnsQ") ok("DNS Look up with nothing typed says to fill in the box, and goes to it"); else bad("dns need");
await p.fill("#ncfDnsQ", "example.com"); await W(); if (!(await p.locator("[data-need]").count())) ok("…and the message goes once something is typed"); else bad("need stays");
await tool("smtp"); await p.click("#ncfSmtpGo"); await W(); if (await p.locator("[data-need]:visible").count() === 1) ok("Test SMTP connection does the same"); else bad("smtp need");
await b.close(); console.log(errors.length ? `\nFAIL nctidy (${errors.length})` : "\nPASS nctidy"); process.exit(errors.length ? 1 : 0);
