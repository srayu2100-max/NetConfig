// Session recording and replay (the market report's Should 29): Record in a session, the list, the player, the audit
// log's Replay, and recording by itself. window.netconfigDesktop stands in for the app (electron/recording.js has its own test).
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs";
const DIR = import.meta.dirname, errors = [], ok = (c, m, x) => { if (!c) errors.push(m); console.log((c ? "  ✓ " : "  ✗ ") + m + (c || x === undefined ? "" : ": " + JSON.stringify(x))); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 400) => p.waitForTimeout(ms);
const T0 = Date.parse("2026-12-20T10:00:00Z");
const EV = [[0, "o", "SW1#"], [500, "c", "show clock", ""], [600, "o", "show clock\r\n12:00:01 UTC\r\nSW1#"], [61000, "c", "show version", ""], [61200, "o", "show version\r\nCisco IOS XE 17.12\r\nSW1#"]];
const stub = `window.__r=[];window.__a=[];let __n=0;window.netconfigDesktop={app:"netconfig",
  term:{open:async(o,onData,onEnd)=>{const id="t"+(++__n);window.__h={id,onData,onEnd};return{ok:true,id};},write:async()=>{},resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
  rec:{start:async(o,end)=>{window.__r.push(["start",o]);window.__end=end;return{ok:true,id:"r"+window.__r.length};},stop:async(id)=>{window.__r.push(["stop",id]);return{ok:true};},data:(id,t)=>window.__r.push(["data",t]),size:()=>{},
    mark:(id,t,v)=>window.__r.push(["mark",t,v]),hide:(id,s)=>window.__r.push(["hide",s]),list:async()=>({ok:true,canLock:true,days:0,rows:[{id:"rabcdefgh1",session:"Core",host:"10.0.0.1",proto:"ssh",start:"${new Date(T0).toISOString()}",end:"x",ms:61200,cmds:2,size:4000}]}),
    read:async(id)=>({ok:true,meta:{id,session:"Core",host:"10.0.0.1",start:"${new Date(T0).toISOString()}",cols:80,rows:24},events:${JSON.stringify(EV)},check:{ok:true,state:"ok",message:"Unchanged since it was recorded (audit log entry 9)."}}),
    remove:async(id)=>{window.__r.push(["remove",id]);return{ok:true};},days:async(n)=>{window.__r.push(["days",n]);return{ok:true,days:n,removed:0};},export:async(id,k)=>{window.__r.push(["export",k]);return{ok:true,path:"/x"};}},
  audit:{add:async(o)=>{window.__a.push(o);return{ok:true};},list:async()=>[{seq:5,at:"${new Date(T0 + 61000).toISOString()}",user:"max",kind:"command",session:"Core",host:"10.0.0.1",text:"show version",rec:"rabcdefgh1"}],verify:async()=>({ok:true,count:5}),export:async()=>({ok:true}),openFolder:async()=>{}},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const p = await (await b.newContext({ viewport: { width: 1600, height: 950 }, deviceScaleFactor: 2 })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED={};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => ok(false, "pageerror: " + e.message));
await p.goto(APP); await W(2000);
const rec = (k) => p.evaluate((k) => window.__r.filter(x => x[0] === k), k), shot = async (n) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); };

console.log("Record in a session");
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="ssh"]'); await W(200);
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Edge"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.31"); await p.fill('#ncfEdit [aria-label="Username"]', "admin");
await p.click("#ncfSave"); await W(800); const T = '[data-term="Edge"]';
if (await p.locator(`${T} [data-connect]`).count()) await p.click(`${T} [data-connect]`); await W(300); await p.keyboard.type("Sup3rPw\r"); await W(600);
ok((await rec("start")).length === 0, "nothing is recorded until asked");
await p.evaluate(() => window.__h.onData("Edge#")); await W(150); await p.click(`${T} [data-sessrec]`); await W(300);
const st = await rec("start"); ok(st.length === 1 && st[0][1].session === "Edge" && st[0][1].hide.includes("Sup3rPw") && st[0][1].cols > 20, "Record starts, and gives the sign-in password to be taken out", st);
ok((await rec("data"))[0]?.[1].includes("Edge#"), "what is already on the screen comes first");
await p.click(`${T} .xterm`); await p.keyboard.type("show ip route\r"); await p.evaluate(() => window.__h.onData("show ip route\r\nup\r\nEdge#")); await W(200);
ok((await rec("data")).some(x => x[1] === "show ip route\r\nup\r\nEdge#"), "the device's text is kept as it came, without NetConfig's colours");
ok((await rec("mark"))[0]?.[1] === "show ip route" && (await p.evaluate(() => window.__a)).some(x => x.text === "show ip route" && x.rec), "each command is marked, and its audit entry names the recording");
await p.evaluate(() => window.__h.onData("enable\r\nPassword: ")); await W(100); await p.keyboard.type("hunter2\r"); await W(200);
ok(!JSON.stringify(await p.evaluate(() => window.__r)).includes("hunter2"), "a password typed at a prompt isn't given to the recording");
await shot("1-recording"); await p.click(`${T} [data-sessrecstop]`); await W(200); ok((await rec("stop")).length === 1 && await p.locator(`${T} [data-sessrec]`).count() === 1, "pressing Recording stops it");
await p.click(`${T} [data-sessrec]`); await W(200); await p.evaluate(() => window.__end({ why: "it reached the largest size" })); await W(200);
ok(/largest size/.test(await p.locator(`${T} [role="alert"]`).innerText()), "a recording that ends by itself says so");

console.log("Record every time");
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="recordings"]'); await W(500); await p.check('#ncfRecs [aria-label="Record every session"]'); await shot("2-list");
await p.click('[data-tabk^="s:"]'); await W(200); await p.click(`${T} button:has-text("Disconnect")`); await W(300); const n0 = (await rec("start")).length;
await p.click(`${T} [data-connect]`); await W(300); await p.keyboard.type("Sup3rPw\r"); await W(600); ok((await rec("start")).length === n0 + 1, "with Record every session on, connecting starts one");
await p.evaluate(() => window.__h.onEnd({ id: window.__h.id, message: "gone" })); await W(300); ok((await rec("stop")).length === 2, "and it ends with the connection");

console.log("Play");
await p.click('[data-tabk="recordings"]'); await W(200); await p.click("#ncfRecs [data-recplay]"); await W(1200);
const scr = () => p.locator("#ncfPlayer .xterm-rows").innerText(), pos = async () => +(await p.getAttribute("#ncfPlayer", "data-pos"));
ok(/12:00:01/.test(await scr()) && !/17\.12/.test(await scr()), "it plays with its own timing: the first command shows, the later one not yet");
ok(/Unchanged/.test(await p.locator("[data-reccheck]").innerText()), "it says the recording matches the audit log");
await W(2500); ok(/17\.12/.test(await scr()), "a minute's wait is cut to 2 seconds"); await shot("3-player");
await p.click('#ncfPlayer [data-reccmd="show clock"]'); await W(100); ok(!/17\.12/.test(await scr()) && await pos() < 1500, "a command in the list goes back to it");
if (await p.locator('#ncfPlayer [data-recgo]:has-text("Pause")').count()) await p.click("#ncfPlayer [data-recgo]"); const x0 = await pos(); await W(400); ok(await pos() === x0, "Pause holds it");
await p.uncheck('#ncfPlayer [aria-label="Shorten pauses"]'); await W(100); ok(/1:01$/.test((await p.locator("#ncfPlayer").innerText()).match(/\/ (\d+:\d+)/)?.[0] || ""), "with waits as recorded, it is 1:01 long");
await p.click("#ncfPlayer [data-recexport]"); await W(100); ok(/not encrypted/.test(await p.locator('#ncfPlayer [role="alertdialog"]').innerText()), "Export warns that the file isn't encrypted");
await p.click('#ncfPlayer [data-exp="cast"]'); await W(200); ok((await rec("export"))[0]?.[1] === "cast", "and exports an asciinema file");
await p.click("#ncfPlayer [data-recback]"); await W(200); await p.click("#ncfRecs [data-recdel]"); ok((await rec("remove")).length === 0, "Delete asks first"); await p.click("#ncfRecs [data-recdel]"); await W(200); ok((await rec("remove")).length === 1, "then deletes");
console.log("From the audit log");
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="audit"]'); await W(600); await p.click("[data-replay]"); await W(700);
ok(/12:00:01/.test(await scr()) && await pos() > 1500, "Replay opens the recording at that entry's moment", await pos());
await b.close(); console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
