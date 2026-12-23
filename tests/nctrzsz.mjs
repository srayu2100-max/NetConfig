// trzsz and Kermit in a session (23 Dec 2026), with the real programs on a terminal: the page's SSH stand-in is wired to a
// shell here. Needs trz/tsz (pip install trzsz) and gkermit; without them that part says so and is left out.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import os from "os"; import path from "path"; import crypto from "crypto"; import { spawn, spawnSync } from "child_process"; import { SEED } from "./seed.mjs";
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); }, say = (c, m, x) => c ? ok(m) : bad(m + ": " + JSON.stringify(x));
const have = (c) => !spawnSync("sh", ["-c", `command -v ${c}`]).status, T = fs.mkdtempSync(path.join(os.tmpdir(), "trz-")); process.on("exit", () => fs.rmSync(T, { recursive: true, force: true }));
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined }), p = await (await b.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
const sh = spawn("script", ["-qfc", "stty -echo; PS1='box$ ' sh", "/dev/null"], { cwd: T, env: { ...process.env, TERM: "xterm", ENV: "" } }); process.on("exit", () => sh.kill()); sh.stdin.on("error", () => {});
await p.exposeFunction("__toShell", (a) => { sh.stdin.write(Buffer.from(a)); });
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";window.netconfigDesktop={app:"netconfig",term:{open:async(o,onData,onEnd)=>{let bin=false;const d=new TextDecoder();window.__bin=(v)=>{bin=v;};window.__data=(a)=>onData(bin?Uint8Array.from(a):d.decode(Uint8Array.from(a),{stream:true}));return{ok:true,id:"t1"};},
  write:async(id,t)=>{window.__toShell([...(typeof t==="string"?new TextEncoder().encode(t):t)]);},binary:async(id,on)=>{window.__bin(on);window.__isBin=on;},writeBin:async(id,b)=>{window.__toShell([...b]);},resize:async()=>{},close:async()=>{},forgetHost:async()=>{},pickKey:async()=>({ok:false}),agent:async()=>({ok:false})},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};` + fs.readFileSync(`${import.meta.dirname}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message)); await p.goto(APP); await p.waitForTimeout(2500); const W = (ms = 300) => p.waitForTimeout(ms);
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="ssh"]'); await W(200);
for (const [k, v] of [["Session Name / Label *", "Box"], ["Remote Host / IP Address *", "10.99.0.41"], ["Username", "admin"]]) await p.fill(`#ncfEdit [aria-label="${k}"]`, v);
await p.click("#ncfSave"); await W(800); const B = '[data-term="Box"]'; if (await p.locator(`${B} [data-connect]`).count()) await p.locator(`${B} [data-connect]`).first().click(); await W(400); await p.keyboard.type("pw\r"); await W(500);
sh.stdout.on("data", (d) => p.evaluate((a) => window.__data && window.__data(a), [...d]).catch(() => {}));
const text = () => p.locator(B).innerText(), type = async (x) => { await p.locator(`${B} .xterm-helper-textarea`).focus(); await p.keyboard.type(x + "\r"); }, until = async (f, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await W(150); } return false; };
const idle = async () => (await p.locator(`${B} [data-xfer]`).count()) === 0, rnd = crypto.randomBytes(150000), hash = (x) => crypto.createHash("sha256").update(x).digest("hex"); fs.writeFileSync(path.join(T, "big.bin"), rnd);
await type("echo READY"); say(await until(async () => /READY/.test(await text())), "the session is a real shell", (await text()).slice(-200));

if (have("tsz") && have("trz")) { console.log("trzsz");
  // The file windows are the browser's; the test answers them with files of the page's own.
  await p.evaluate(() => { window.showDirectoryPicker = async () => { window.__click = navigator.userActivation.isActive; return navigator.storage.getDirectory(); }; window.showOpenFilePicker = async () => { const d = await navigator.storage.getDirectory(), h = await d.getFileHandle("up.bin", { create: true }), w = await h.createWritable(); await w.write(Uint8Array.from({ length: 70000 }, (_, i) => (i * 31) & 255)); await w.close(); return [h]; }; });
  await type("tsz big.bin"); say(await until(() => p.locator(`${B} [data-xfergo]`).count()), "tsz on the device is noticed and a button asks where to save"); say(!/TRZSZ:TRANSFER/.test(await text()), "the start line isn't shown");
  await p.click(`${B} [data-xfergo]`); say(await until(idle), "the transfer ends by itself", (await text()).slice(-400));
  const h = await p.evaluate(async () => { try { const f = await (await (await navigator.storage.getDirectory()).getFileHandle("big.bin")).getFile(), x = await crypto.subtle.digest("SHA-256", await f.arrayBuffer()); return Array.from(new Uint8Array(x), (c) => c.toString(16).padStart(2, "0")).join(""); } catch (e) { return String(e); } });
  say(h === hash(rnd), "150,000 random bytes arrive whole", h); say(await p.evaluate(() => window.__click), "the window opens from a click, as the browser wants"); say((await p.evaluate(() => window.__isBin)) === false, "binary mode is off again");
  await W(1000);   // trzsz ignores what is typed for half a second after a transfer
  say(/Saved 1 file/.test(await text()), "what the device says about it is shown", (await text()).slice(-300));
  await type("trz"); await until(() => p.locator(`${B} [data-xfergo]`).count()); await p.click(`${B} [data-xfergo]`); await until(idle); await W(1000);
  const up = fs.existsSync(path.join(T, "up.bin")) && fs.readFileSync(path.join(T, "up.bin")); say(up && up.length === 70000 && up.every((x, i) => x === ((i * 31) & 255)), "trz takes a file from here", up && up.length);
  await type("tsz big.bin"); await until(() => p.locator(`${B} [data-xfergo]`).count()); await p.click(`${B} [data-xferstop]`); await W(1500); await type("echo AFTER$((1+1))"); say(await until(async () => /AFTER2/.test(await text())) && await idle(), "Stop before the start gives the shell back", (await text()).slice(-300));
} else console.log("  - trz and tsz aren't installed: not checked");

if (have("gkermit")) { console.log("Kermit");
  await type("gkermit -iqs big.bin"); await p.selectOption(`${B} [aria-label="Transfer a file"]`, "rk"); say(await until(idle, 30000), "Receive with Kermit ends by itself", (await text()).slice(-300));
  say(await p.evaluate(async () => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await window.__lastBlob.arrayBuffer())), (c) => c.toString(16).padStart(2, "0")).join("")) === hash(rnd), "the file arrives whole in the downloads");
  await type("gkermit -iqr"); const ch = p.waitForEvent("filechooser"); await p.selectOption(`${B} [aria-label="Transfer a file"]`, "k"); await (await ch).setFiles([{ name: "k1.bin", mimeType: "application/octet-stream", buffer: rnd }, { name: "k2.txt", mimeType: "text/plain", buffer: Buffer.from("two\n") }]);
  await W(500); await until(idle, 30000); await W(300); const f = (n) => fs.existsSync(path.join(T, n)) ? fs.readFileSync(path.join(T, n)) : Buffer.alloc(0);
  say(hash(f("k1.bin")) === hash(rnd) && f("k2.txt").toString() === "two\n", "Send with Kermit sends two files", [f("k1.bin").length, f("k2.txt").length, (await text()).slice(-300)]);
} else console.log("  - gkermit isn't installed: not checked");
await b.close(); console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
