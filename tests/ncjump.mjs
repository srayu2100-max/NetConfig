// NetConfig in the desktop app (owner, 6 Dec 2026: "Yes, change that repo"): an SSH session can go through a jump
// host, can turn old SSH methods off for that device, and the TFTP server can be limited to an allow-list.
// The desktop app is stood in for by window.netconfigDesktop, which records what NetConfig asks it to do.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
// Save & Launch and quick connect now connect by themselves (6 Dec 2026); a console cable still has its Connect button.
const connectIfNeeded = async (p, sel) => { const l = p.locator(sel); if (await l.count()) await l.first().click(); };
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 400) => p.waitForTimeout(ms);
const stub = `window.__opens=[];window.__tftp=[];localStorage.setItem("talio.netconfig.tftpdir","/srv/tftp");window.netconfigDesktop={app:"secure-office",
  term:{open:async(o,onData)=>{window.__opens.push(o);return o.oldSsh===false?{ok:false,message:"The device's SSH methods couldn't be agreed"}:{ok:true,id:"t1"};},write:async()=>{},resize:async()=>{},close:async()=>{},forgetHost:async(h,pt)=>{window.__forgot=h+":"+pt;}},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],pickFolder:async()=>"/srv/tftp",onEvent:()=>()=>{},stop:async()=>({ok:true}),
    start:async(o)=>{window.__tftp.push(o);return{ok:true,port:69,root:o.root,addresses:["10.0.0.2"]};}},
    services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(APP); await W(2500);
console.log("Jump host and old SSH");
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="ssh"]'); await W(200);
if (await p.locator("#ncfSshMore").count() && await p.locator('#ncfEdit [aria-label="Allow old SSH methods"]').isChecked()) ok("an SSH session has Jump host and Allow old SSH methods (on by default)"); else bad("no SSH extras");
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Core via bastion"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.11");
await p.fill('#ncfEdit [aria-label="Username"]', "admin"); await p.fill('#ncfEdit [aria-label="Jump host (optional)"]', "ops@bastion.example:2222");
await p.click("#ncfSave"); await W(800);
await connectIfNeeded(p, '[data-term="Core via bastion"] [data-connect]'); await W(400);
await p.keyboard.type("jumppw\r"); await W(200); await p.keyboard.type("devpw\r"); await W(600);
let o = await p.evaluate(() => window.__opens.at(-1));
if (o && o.jump && o.jump.host === "bastion.example" && o.jump.port === 2222 && o.jump.user === "ops" && o.jump.password === "jumppw" && o.password === "devpw" && o.host === "10.99.0.11" && o.oldSsh === true) ok("Connect asks for the jump host's password, then the device's, and goes through bastion.example:2222");
else bad("open: " + JSON.stringify(o));
// The session's own setting: old SSH methods off
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="ssh"]'); await W(200);
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "New firewall"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.1"); await p.fill('#ncfEdit [aria-label="Username"]', "admin");
await p.uncheck('#ncfEdit [aria-label="Allow old SSH methods"]'); await p.click("#ncfSave"); await W(800);
await connectIfNeeded(p, '[data-term="New firewall"] [data-connect]'); await W(400); await p.keyboard.type("pw\r"); await W(600);
o = await p.evaluate(() => window.__opens.at(-1));
if (o && o.host === "10.99.0.1" && o.oldSsh === false && !o.jump) ok("a session with old SSH methods off asks the app for modern methods only"); else bad("oldSsh: " + JSON.stringify(o));
console.log("TFTP allow-list");
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="tftp"]'); await W(600);   // TFTP/FTP is in Tools since the tools redesign
await p.fill("#ncfTftpAllow", "10.10.3.0/24, 192.168.1.1"); await p.click("#ncfTftpStart"); await W(500);
const t = await p.evaluate(() => window.__tftp.at(-1));
if (t && t.allow === "10.10.3.0/24, 192.168.1.1" && t.root === "/srv/tftp") ok("Start passes the allow-list to the TFTP server"); else bad("tftp: " + JSON.stringify(t));
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
