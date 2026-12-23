// Remote Desktop inside the app, end to end: node scripts/test-rdp.mjs (after vite build). FreeRDP's shadow server shares a
// virtual screen (Xvfb) holding a green terminal; the built page signs in with IronRDP through the real electron/rdp.js.
// Needs xvfb, xterm and freerdp3-shadow-x11.
import { createRequire } from "module"; import { spawn, execFileSync } from "child_process"; import net from "net"; import tls from "tls"; import fs from "fs"; import os from "os"; import path from "path";
import { chromium } from "playwright"; import { APP } from "../tests/_serve.mjs"; import { SEED } from "../tests/seed.mjs";
const require = createRequire(import.meta.url), Module = require("module"), DIR = path.resolve(import.meta.dirname, "../tests");
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "rdp-")), handlers = {};
const fake = { ipcMain: { handle: (ch, f) => { handlers[ch] = f; }, on: (ch, f) => { handlers[ch] = f; } }, app: { getPath: () => DATA, isPackaged: false }, shell: {}, safeStorage: { isEncryptionAvailable: () => false } };
const load = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : load.call(this, r, ...a); };
const rdp = require("../electron/rdp.js"); rdp.register(() => true);
let fail = 0; const ok = (c, m, x) => { console.log((c ? "  ✓ " : "  ✗ ") + m + (c || x === undefined ? "" : `: ${typeof x === "string" ? x : JSON.stringify(x)}`)); if (!c) fail++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 15000) => { const t = Date.now(); for (;;) { const v = await f(); if (v || Date.now() - t > ms) return v; await wait(100); } };
const free = () => new Promise((r) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const kids = [], start = (cmd, args, env) => { const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...env } }); p.log = ""; p.stdout.on("data", (d) => { p.log += d; }); p.stderr.on("data", (d) => { p.log += d; }); kids.push(p); return p; };
process.on("exit", () => { for (const k of kids) try { k.kill("SIGKILL"); } catch (e) {} fs.rmSync(DATA, { recursive: true, force: true }); });
const open = (port) => until(() => new Promise((r) => { const s = net.connect(port, "127.0.0.1", () => { s.destroy(); r(true); }); s.on("error", () => r(false)); }), 10000);

console.log("The relay on its own");
{
  const { request, answer, picked, el } = rdp._test, x224 = Buffer.from("030000130ee000000000000100080003000000", "hex");
  const f = (n, b) => Buffer.concat([Buffer.from([0xa0 | n, b.length]), b]), body = Buffer.concat([f(0, Buffer.from([2, 2, 0x0d, 0x3e])), f(2, Buffer.from([12, 3, 0x61, 0x3a, 0x31])), f(6, Buffer.concat([Buffer.from([4, x224.length]), x224]))]);
  const req = Buffer.concat([Buffer.from([0x30, body.length]), body]);
  ok(request(req.subarray(0, 20)) === null && request(Buffer.concat([req, Buffer.from("zz")])).x224.equals(x224) && request(Buffer.concat([req, Buffer.from("zz")])).rest.toString() === "zz", "a request is read, also when it comes in pieces");
  let bad = 0; for (const b of ["GET / HTTP/1.1", Buffer.from([0x30, 3, 0xa0, 9, 9]), Buffer.from([0x30, 0x85, 1, 1, 1, 1, 1]), Buffer.from([0x30, 0x84, 0xff, 0xff, 0xff, 0xff])]) try { if (request(Buffer.from(b)) === null) bad++; } catch (e) {} ok(!bad, "anything else is refused");
  const a = el(answer(x224, [Buffer.alloc(300, 7), Buffer.alloc(70000, 8)], "192.0.2.1:3389")); ok(a.tag === 0x30 && a.end === answer(x224, [Buffer.alloc(300, 7), Buffer.alloc(70000, 8)], "192.0.2.1:3389").length, "the answer holds long certificates");
  let m = ""; try { picked(Buffer.concat([Buffer.from("030000130ed00000000000", "hex"), Buffer.from([3, 0, 8, 0, 5, 0, 0, 0])])); } catch (e) { m = e.message; } ok(/NLA/.test(m), "a refusal is said in words", m);
  const said = (port, w) => new Promise((r) => { const c = rdp.relay({ host: "127.0.0.1", port, known: "", wait: w }, { data: () => {}, cert: () => {}, end: r }); c.send(req); });
  ok(/refused the connection/.test(await said(await free())), "a closed port says so");
  const web = net.createServer((s) => { s.on("error", () => {}); s.on("data", () => s.write("HTTP/1.1 400 Bad Request\r\n\r\n")); }).listen(0, "127.0.0.1"); await wait(50); ok(/didn't answer as a Remote Desktop/.test(await said(web.address().port)), "another service on the port says so"); web.close();
  const mute = net.createServer((s) => s.on("error", () => {})).listen(0, "127.0.0.1"); await wait(50); ok(/did not answer/.test(await said(mute.address().port, 300)), "a silent address is given up on"); mute.close();
  const old = net.createServer((s) => { s.on("error", () => {}); s.on("data", () => s.write(Buffer.from("0300000b06d00000000000", "hex"))); }).listen(0, "127.0.0.1"); await wait(50); ok(/old RDP encryption/.test(await said(old.address().port)), "the old RDP encryption isn't used"); old.close();
}

console.log("A real server");
const DISP = `:${90 + (process.pid % 900)}`, typed = path.join(DATA, "typed.txt"), sam = path.join(DATA, "SAM");
fs.writeFileSync(sam, "tester:::8846f7eaee8fb117ad06bdd830b7586c:::\n");   // the password is "password"
start("Xvfb", [DISP, "-screen", "0", "1024x768x24"]); await wait(700);
start("xterm", ["-geometry", "200x70+0+0", "-bg", "#00a000", "-fg", "white", "-e", `cat > ${typed}`], { DISPLAY: DISP });
const serve = async (port, ...a) => { const p = start("freerdp-shadow-cli3", [`/port:${port}`, "/bind-address:127.0.0.1", `/sam-file:${sam}`, ...a], { DISPLAY: DISP, HOME: DATA, XDG_CONFIG_HOME: path.join(DATA, `c${port}`) }); await open(port); return p; };
const P1 = await free(); const srv = await serve(P1, "/sec:nla");

const b = await chromium.launch({ executablePath: process.env.CHROME || undefined }), cx = await b.newContext({ viewport: { width: 1300, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] }), p = await cx.newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, (r) => r.abort());
await p.route("**/rdp-engine.js", (r) => r.fulfill({ path: path.resolve(DIR, "../node_modules/@devolutions/iron-remote-desktop-rdp/iron-remote-desktop-rdp.js"), contentType: "text/javascript" }));
const wc = { isDestroyed: () => false, send: (ch, id, d) => { p.evaluate(([c, i, x]) => window.__rdpIn(c, i, x), [ch, id, d instanceof Uint8Array ? Buffer.from(d).toString("base64") : d]).catch(() => {}); } }, ev = { sender: wc, senderFrame: { url: "x" } };
await p.exposeFunction("__rdpCall", (ch, ...a) => handlers[ch](ev, ...a.map((x) => x && x.b64 !== undefined ? Buffer.from(x.b64, "base64") : x)));
const stub = `(()=>{const H=new Map();let n=0;const b64=(u)=>{let s="";for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s);};
window.__rdpIn=(c,i,d)=>{const h=H.get(i);if(!h)return;if(c==="rdp:data")h.onData(Uint8Array.from(atob(d),x=>x.charCodeAt(0)));else if(c==="rdp:cert")h.onCert(d);else{H.delete(i);h.onEnd(d);}};
window.netconfigDesktop={app:"netconfig",term:{open:async()=>({ok:false}),write:async()=>{},resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
 rdp:{open:async()=>({ok:true,client:"x"}),connect:async(o,h)=>{const id="r"+(n++);H.set(id,h);window.__opts=o;return __rdpCall("rdp:connect",id,o);},send:(id,b)=>{__rdpCall("rdp:send",id,{b64:b64(b)});},took:(id,k)=>{__rdpCall("rdp:took",id,k);},close:(id)=>{__rdpCall("rdp:close",id);},forget:(o)=>__rdpCall("rdp:forget",o)},
 net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};})();`;
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", (e) => ok(false, "pageerror", e.message)); const logs = []; p.on("console", (m) => { if (/error|warn/.test(m.type())) logs.push(m.text().slice(0, 300)); });
await p.goto(APP); await p.waitForSelector('[data-rib="session"]'); await wait(800);
await p.click('[data-rib="session"]'); await p.click('#ncfEdit [data-proto="rdp"]');
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Lab server"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "127.0.0.1"); await p.fill('#ncfEdit [aria-label="Username"]', "tester");
const portBox = p.locator('#ncfEdit input[aria-label*="ort"]').first(); await portBox.fill(String(P1)); await p.click("#ncfSave"); await p.waitForSelector("#ncfRdp");
const V = "#ncfRdp", st = () => p.getAttribute(V, "data-rdpstate"), text = () => p.locator(V).innerText();
const go = async (pw) => { await p.click(`${V} [data-connect]`); await p.waitForSelector("#ncfRdpAsk"); await p.fill('[aria-label="Remote Desktop password"]', pw); await p.click("[data-rdppw]"); return until(async () => { const s = await st(); return s !== "connecting" && s; }, 25000); };
ok(await go("wrong") === "off" && /not accepted/.test(await text()), "a wrong password says so", (await text()) + JSON.stringify(logs.slice(-3)) + srv.log.slice(-600));
ok(await go("password") === "on", "signs in with NLA", (await text()) + JSON.stringify(logs.slice(-3)) + srv.log.slice(-900));
const px = () => p.evaluate(() => { const c = document.querySelector("#ncfRdp canvas"), d = c.getContext("2d").getImageData(500, 400, 1, 1).data; return [c.width, c.height, d[0], d[1], d[2]]; });
const green = await until(async () => { const q = await px(); return q[3] > 140 && q[2] < 40 && q[4] < 40 && q; }); ok(!!green, "the remote screen is drawn, in its own colours", await px());
if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
const box = await p.locator(`${V} canvas`).boundingBox(); await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await wait(400);
await p.keyboard.press("Shift+KeyH"); await p.keyboard.type("ello-42 "); await p.keyboard.press("Shift+Minus"); await p.keyboard.type("ok/"); await p.keyboard.press("Enter"); await wait(300); const got = await until(() => fs.readFileSync(typed, "utf8"), 5000); ok(got === "Hello-42 _ok/\n", "keys and capitals arrive as typed", got);
await p.evaluate(() => navigator.clipboard.writeText("from this computer")); await p.click(`${V} [aria-label="Fit to the window"]`); await p.click(`${V} canvas`); await wait(500); await p.keyboard.press("Control+KeyV"); await wait(200);
await p.setViewportSize({ width: 1100, height: 760 }); await wait(1200); ok(await st() === "on" && !!(await px())[3], "stays connected when the tab changes size");
const known = () => JSON.parse(fs.readFileSync(path.join(DATA, "known-hosts.json"), "utf8")); ok(/^SHA256:/.test(known()[`rdp 127.0.0.1:${P1}`]), "the computer's certificate is remembered");
await p.click(`${V} [data-rdpstop]`); await wait(500); ok(await st() === "off", "Disconnect ends it");
fs.writeFileSync(path.join(DATA, "known-hosts.json"), JSON.stringify({ [`rdp 127.0.0.1:${P1}`]: "SHA256:other" }));
ok(await go("password") === "off" && /not the one saved before/.test(await text()), "a different certificate is refused", await text());
await p.click("[data-rdptrust]"); await wait(300); ok(await go("password") === "on", "and accepted once the person trusts it", await text());
srv.kill("SIGKILL"); ok(await until(async () => await st() === "off", 8000) === true, "a server that goes away ends the session"); console.log("     " + (await p.locator(`${V} [role=alert]`).innerText().catch(() => "")));
await b.close(); console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
