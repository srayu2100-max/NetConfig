// VNC inside a session tab (owner, 6 Dec 2026: "I want to all is yes for every function"): noVNC talks through the
// desktop app's channel. The stand-in desktop app is a tiny VNC server (RFB 3.8, VNC password) that sends a red screen.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
// Save & Launch and quick connect now connect by themselves (6 Dec 2026); a console cable still has its Connect button.
const connectIfNeeded = async (p, sel) => { const l = p.locator(sel); if (await l.count()) await l.first().click(); };
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const W = (ms = 400) => p.waitForTimeout(ms);
const stub = `window.__vnc={opens:[],auth:null,keys:0};
window.netconfigDesktop={app:"netconfig",term:{open:async()=>({ok:false}),write:async()=>{},resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
 rdp:{open:async(o)=>{window.__rdp=o;return{ok:true,client:"Remote Desktop Connection (mstsc)"};}},
 vnc:{open:async(o,onData,onClose)=>{window.__vnc.opens.push(o);let st="ver",buf=[],fmt=null,sent=false;const out=(a)=>setTimeout(()=>onData(Uint8Array.from(a)),5);
  window.__vnc.recv=(bytes)=>{buf.push(...bytes);for(;;){
   if(st==="ver"){if(buf.length<12)return;buf.splice(0,12);st="sec";out([1,2]);continue;}
   if(st==="sec"){if(buf.length<1)return;buf.splice(0,1);st="auth";out(Array.from({length:16},(_, i)=>i));continue;}
   if(st==="auth"){if(buf.length<16)return;window.__vnc.auth=buf.splice(0,16);st="init";out([0,0,0,0]);continue;}
   if(st==="init"){if(buf.length<1)return;buf.splice(0,1);st="run";const nm=[...new TextEncoder().encode("Lab PC")];
     out([0,64,0,48, 32,24,0,1, 0,255,0,255,0,255, 16,8,0, 0,0,0, 0,0,0,nm.length,...nm]);continue;}
   if(!buf.length)return;const t=buf[0];
   if(t===0){if(buf.length<20)return;fmt=buf.slice(4,20);buf.splice(0,20);continue;}
   if(t===2){if(buf.length<4)return;const n=(buf[2]<<8)|buf[3];if(buf.length<4+4*n)return;buf.splice(0,4+4*n);continue;}
   if(t===3){if(buf.length<10)return;const inc=buf[1];buf.splice(0,10);if(!inc&&!sent){sent=true;const rs=fmt?fmt[10]:16,px=(255<<rs)>>>0,bytes=[];for(let i=0;i<64*48;i++)bytes.push(px&255,(px>>8)&255,(px>>16)&255,(px>>>24)&255);
     out([0,0,0,1, 0,0,0,0,0,64,0,48, 0,0,0,0,...bytes]);}continue;}
   if(t===4){if(buf.length<8)return;buf.splice(0,8);window.__vnc.keys++;continue;}
   if(t===5){if(buf.length<6)return;buf.splice(0,6);continue;}
   if(t===6){if(buf.length<8)return;const n=(buf[4]<<24)|(buf[5]<<16)|(buf[6]<<8)|buf[7];if(buf.length<8+n)return;buf.splice(0,8+n);continue;}
   buf.length=0;return;}};
  window.__vnc.close=onClose;out([...new TextEncoder().encode("RFB 003.008\\n")]);return{ok:true,id:"v1"};},
  send:async(id,b)=>{window.__vnc.recv(Array.from(b));},close:async()=>{window.__vnc.closed=true;setTimeout(()=>window.__vnc.close(),5);}},
 net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(APP); await W(2500);
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="vnc"]'); await W(200);
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Lab PC"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.4.4");
await p.click("#ncfSave"); await W(800);
if (await p.locator("#ncfVnc").count()) ok("a VNC session opens a screen view, not a terminal"); else bad("no VNC view");
await connectIfNeeded(p, "#ncfVnc [data-connect]"); await W(800);
const o = await p.evaluate(() => window.__vnc.opens[0]);
if (o && o.host === "10.99.4.4" && o.port === 5900) ok("Connect opens 10.99.4.4 on port 5900"); else bad("open: " + JSON.stringify(o));
if (await p.locator("#ncfVncAsk").count()) ok("the VNC password is asked"); else bad("no password ask");
await p.fill('#ncfVnc [aria-label="VNC password"]', "secret"); await p.click("#ncfVnc [data-vncpw]"); await W(1500);
const auth = await p.evaluate(() => window.__vnc.auth);
if (auth && auth.length === 16) ok("the password answers the server's challenge (16 bytes, DES)"); else bad("auth " + JSON.stringify(auth));
if (await p.getAttribute("#ncfVnc", "data-vncstate") === "on" && /Lab PC/.test(await p.locator("#ncfVnc").innerText())) ok("connected, with the remote computer's name"); else bad("state " + await p.getAttribute("#ncfVnc", "data-vncstate"));
const px = await p.evaluate(() => { const c = document.querySelector("#ncfVnc canvas"); if (!c) return null; const d = c.getContext("2d").getImageData(10, 10, 1, 1).data; return [c.width, c.height, d[0], d[1], d[2]]; });
if (px && px[0] === 64 && px[1] === 48 && px[2] > 200 && px[3] < 50 && px[4] < 50) ok("the remote screen is drawn (64×48, red)"); else bad("canvas: " + JSON.stringify(px));
await p.click("#ncfVnc canvas"); await p.keyboard.press("a"); await W(300);
if (await p.evaluate(() => window.__vnc.keys) >= 2) ok("keys typed go to the remote computer"); else bad("no key events");
await p.click("#ncfVnc [data-vncstop]"); await W(400);
if (await p.evaluate(() => window.__vnc.closed) && await p.getAttribute("#ncfVnc", "data-vncstate") === "off") ok("Disconnect closes it"); else bad("not closed");
console.log("Remote Desktop");
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="rdp"]'); await W(200);
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Jump PC"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.4.5"); await p.fill('#ncfEdit [aria-label="Username"]', "CORP\\netops");
await p.click("#ncfSave"); await W(800);
await p.click('[data-term="Jump PC"] [data-rdpopen]'); await W(400);
const rd = await p.evaluate(() => window.__rdp);
if (rd && rd.host === "10.99.4.5" && rd.port === 3389 && rd.user === "CORP\\netops" && /mstsc/.test(await p.locator('[data-term="Jump PC"]').innerText())) ok("Open Remote Desktop starts the computer's RDP client with the host and user"); else bad("rdp: " + JSON.stringify(rd));
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
