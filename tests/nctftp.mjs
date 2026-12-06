// The TFTP window's added controls (the plan's Phase 1, 6 Dec 2026): network card, a folder for received files, the
// rule for a name already there, stop after 15 idle minutes, and the device commands with Send to console.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
// Save & Launch and quick connect now connect by themselves (6 Dec 2026); a console cable still has its Connect button.
const connectIfNeeded = async (p, sel) => { const l = p.locator(sel); if (await l.count()) await l.first().click(); };
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 400) => p.waitForTimeout(ms);
const stub = `window.__tftp=[];window.__w=[];localStorage.setItem("netconfig.tftpdir","/srv/tftp");let __on=false;window.netconfigDesktop={app:"netconfig",
  term:{open:async()=>({ok:true,id:"t1"}),write:async(id,t)=>{window.__w.push(t);},resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
  net:{interfaces:async()=>[{name:"Ethernet",ip:"10.99.0.5"},{name:"Wi-Fi",ip:"192.168.1.20"}],
    tftp:{status:async()=>({ok:true,running:__on,port:69,files:[{name:"c9300-17.09.bin",size:900000000}],addresses:__on?["10.99.0.5"]:[]}),files:async()=>[],
      pickFolder:async(t)=>{window.__pickTitle=t;return t&&/received/.test(t)?"/srv/backups":"/srv/tftp";},onEvent:()=>()=>{},stop:async()=>{__on=false;return{ok:true};},
      start:async(o)=>{window.__tftp.push(o);__on=true;return{ok:true,port:69,root:o.root,addresses:[o.address||"10.99.0.5"]};}},
    services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(APP); await W(2500);
// A connected session to send to.
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="telnet"]'); await W(200);
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Access sw"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.40");
await p.click("#ncfSave"); await W(800); await connectIfNeeded(p, '[data-term="Access sw"] [data-connect]'); await W(600);
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="tftp"]'); await W(800);
if (await p.locator("#ncfTftpNic option").count() === 3) ok("the network cards of this computer are offered"); else bad("nics: " + await p.locator("#ncfTftpNic option").count());
await p.selectOption("#ncfTftpNic", "10.99.0.5"); await p.click("#ncfTftpRecvPick"); await W(300);
if (await p.inputValue("#ncfTftpRecv") === "/srv/backups" && /received/.test(await p.evaluate(() => window.__pickTitle))) ok("a separate folder for received files can be chosen"); else bad("recv folder");
await p.selectOption("#ncfTftpExists", "refuse");
if (await p.isChecked("#ncfTftpIdle")) ok("stop after 15 idle minutes is on by default"); else bad("idle off");
await p.click("#ncfTftpStart"); await W(600);
const t = await p.evaluate(() => window.__tftp.at(-1));
if (t && t.address === "10.99.0.5" && t.recv === "/srv/backups" && t.exists === "refuse" && t.idleMin === 15 && t.root === "/srv/tftp") ok("Start passes the network card, received folder, name rule and idle stop"); else bad("start: " + JSON.stringify(t));
const c0 = await p.locator('[data-tftpcmd="0"]').innerText(), c1 = await p.locator('[data-tftpcmd="1"]').innerText();
if (c0 === "copy tftp://10.99.0.5/c9300-17.09.bin flash:c9300-17.09.bin" && c1 === "copy running-config tftp://10.99.0.5/switch-config.cfg") ok("the device commands use this server's address and the folder's file"); else bad(`cmds: ${c0} | ${c1}`);
await p.selectOption('#ncfTftpCmds [aria-label="Device type"]', "aruba"); await p.fill('#ncfTftpCmds [aria-label="Name for the device\'s config"]', "core-backup.cfg"); await W(200);
if (await p.locator('[data-tftpcmd="1"]').innerText() === "copy running-config tftp://10.99.0.5/core-backup.cfg cli") ok("the commands change with the device type and the name"); else bad("aruba: " + await p.locator('[data-tftpcmd="1"]').innerText());
await p.click('[data-sendcmd="1"]'); await W(400);
if ((await p.evaluate(() => window.__w.join(""))).includes("copy running-config tftp://10.99.0.5/core-backup.cfg cli")) ok("Send to console types the command in the connected session"); else bad("not sent: " + await p.evaluate(() => JSON.stringify(window.__w)));
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
