// Tunnels that run inside the app (the plan's Phase 1, 6 Dec 2026): Start passes the tunnel to the desktop app, the
// running tunnel is listed with its connections, and Stop ends it. window.netconfigDesktop stands in for the app.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 400) => p.waitForTimeout(ms);
const stub = `window.__tun=[];window.__runs=[];window.netconfigDesktop={app:"netconfig",
  term:{open:async()=>({ok:true,id:"t1"}),write:async()=>{},resize:async()=>{},close:async()=>{},forgetHost:async()=>{},pickKey:async()=>({ok:true,path:"/k/id_ed25519"})},
  tunnels:{start:async(o)=>{window.__tun.push(o);if(o.lport===80)return{ok:false,message:"Port 80 on this computer is already in use."};
      const r={id:"u"+window.__tun.length,type:o.type,lport:o.lport,target:o.target,tport:o.tport,via:o.user+"@"+o.host+":"+o.port,conns:2,bytes:4096};window.__runs.push(r);return{ok:true,...r};},
    stop:async(id)=>{window.__runs=window.__runs.filter(r=>r.id!==id);},list:async()=>window.__runs,onEvent:()=>()=>{}},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},
    services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(APP); await W(2500);
await p.click('[data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-tool="tunnel"]'); await W();
if (await p.locator("#ncfTunnelRun").count()) ok("in the desktop app, Tunneling can run the tunnel itself"); else bad("no Run it in NetConfig");
const F = (l, v) => p.fill(`#ncfTunnelTool [aria-label="${l}"]`, v);
await F("Through SSH server", "10.99.0.1:2222"); await F("Target host (as seen from the server)", "192.168.1.1"); await F("Target port", "443"); await F("Local port", "8443"); await F("Tunnel password", "pw");
if (/ssh -N -L 8443:192\.168\.1\.1:443 admin@10\.99\.0\.1 -p 2222/.test(await p.locator("#ncfTunnel").innerText())) ok("the command shows the target host and the server's port"); else bad("cmd: " + await p.locator("#ncfTunnel").innerText());
await p.click("#ncfTunnelStart"); await W(600);
const o = await p.evaluate(() => window.__tun.at(-1));
if (o && o.type === "L" && o.lport === 8443 && o.target === "192.168.1.1" && o.tport === 443 && o.host === "10.99.0.1" && o.port === 2222 && o.password === "pw" && o.auth === "password") ok("Start sends the tunnel and the password to the app"); else bad("start: " + JSON.stringify(o));
if (await p.locator("#ncfTunnels tbody tr").count() === 1 && /192\.168\.1\.1:443/.test(await p.locator("#ncfTunnels").innerText())) ok("the running tunnel is listed"); else bad("no list");
if (await p.inputValue('#ncfTunnelTool [aria-label="Tunnel password"]') === "") ok("the typed password is cleared after starting"); else bad("password kept");
await F("Local port", "80"); await F("Tunnel password", "pw"); await p.click("#ncfTunnelStart"); await W(500);
if (/already in use/.test(await p.locator("#ncfTunnelRun").innerText())) ok("a port in use is said under the button"); else bad("no error shown");
await p.selectOption('#ncfTunnelTool [aria-label="Tunnel type"]', "D"); await p.selectOption('#ncfTunnelTool [aria-label="Tunnel sign in"]', "agent"); await F("Local port", "1080"); await p.click("#ncfTunnelStart"); await W(500);
const d = await p.evaluate(() => window.__tun.at(-1));
if (d.type === "D" && d.auth === "agent" && d.lport === 1080) ok("a SOCKS proxy with the SSH agent starts"); else bad("socks: " + JSON.stringify(d));
await p.click('[data-tunstop="u1"]'); await W(500);
if (await p.locator("#ncfTunnels tbody tr").count() === 1) ok("Stop removes the tunnel from the list"); else bad("stop failed");
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
