// NetConfig's own serial terminal (owner, 17 Nov 2026): the Talio Terminal features inside a NetConfig session —
// port settings, Enter as CR / CR+LF, local echo, break, save log, text size, and the status line.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
// Save & Launch and quick connect now connect by themselves (6 Dec 2026); a console cable still has its Connect button.
const connectIfNeeded = async (p, sel) => { const l = p.locator(sel); if (await l.count()) await l.first().click(); };
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1500, height: 920 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";window.__sent=[];
  Object.defineProperty(navigator,"serial",{configurable:true,value:{requestPort:async()=>{let push;const rs=new ReadableStream({start(c){push=c;}});
  return{readable:rs,getInfo:()=>({usbVendorId:0x067b,usbProductId:0x2303}),writable:new WritableStream({write(ch){const s=new TextDecoder().decode(ch);window.__sent.push(s);if(s==="\\r"||s==="\\r\\n")push.enqueue(new TextEncoder().encode("\\r\\nSW2# "));}}),
  open:async(o)=>{window.__opened=o;setTimeout(()=>push.enqueue(new TextEncoder().encode("\\x1b[1;32mUser Access Verification\\x1b[0m\\r\\nSW2> ")),50);},close:async()=>{},setSignals:async(s)=>{window.__sig=(window.__sig||[]).concat([s]);}};}}});` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(APP); await p.waitForTimeout(2500);
const W = (ms = 300) => p.waitForTimeout(ms);

await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="serial"]'); await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Lobby SW2"); await p.click("#ncfSave"); await W(800);
const T = '[data-term="Lobby SW2"]';
await p.selectOption(`${T} [aria-label="Baud rate"]`, "115200"); await p.selectOption(`${T} [aria-label="Parity"]`, "even"); await p.selectOption(`${T} [aria-label="Stop bits"]`, "2");
await connectIfNeeded(p, `${T} [data-connect]`); await W(500);
const o = await p.evaluate(() => window.__opened);
if (o && o.baudRate === 115200 && o.parity === "even" && o.stopBits === 2 && o.dataBits === 8 && o.flowControl === "none") ok("Connect uses the port settings chosen in the session (115200, even parity, 2 stop bits)"); else bad("open " + JSON.stringify(o));
if (await p.locator(`${T} [aria-label="Parity"]`).isDisabled()) ok("the port settings lock while connected"); else bad("not locked");
await p.locator(`${T} .xterm`).click(); await p.keyboard.type("en"); await p.keyboard.press("Enter"); await W(400);
let sent = (await p.evaluate(() => window.__sent)).join(""), scr = await p.locator(`${T} .xterm-rows`).innerText();
if (sent === "en\r" && /User Access Verification/.test(scr) && /SW2#/.test(scr)) ok("typing goes to the switch; Enter sends CR; the reply is shown"); else bad("io " + JSON.stringify(sent) + " " + scr.slice(-120));
await p.selectOption(`${T} [aria-label="Enter sends"]`, "crlf"); await p.check(`${T} [aria-label="Local echo"]`); await p.locator(`${T} .xterm`).click(); await p.keyboard.type("x"); await p.keyboard.press("Enter"); await W(300);
sent = await p.evaluate(() => window.__sent.slice(-2)); scr = await p.locator(`${T} .xterm-rows`).innerText();
if (sent[0] === "x" && sent[1] === "\r\n" && /SW2# x/.test(scr)) ok("Enter can send CR+LF, and Echo shows what you type"); else bad("eol/echo " + JSON.stringify(sent));
const st = await p.locator(`${T} [data-tstatus]`).innerText();
if (/Connected · 115200 8E2/.test(st) && /USB 067b:2303/.test(st) && /\d+ B in · \d+ B out/.test(st)) ok("the status line shows the settings, time connected, bytes in and out, and the USB adapter"); else bad("status " + st);
await p.click(`${T} [data-brk]`); await W(700); const sig = await p.evaluate(() => window.__sig || []);
if (sig.length === 2 && sig[0].break && !sig[1].break) ok("Break sends a break signal"); else bad("break " + JSON.stringify(sig));
await p.click(`${T} [data-log]`); await W(500); const saves = await p.evaluate(() => window.__saves || []), logTxt = await p.evaluate(async () => await window.__lastBlob.text());
if (saves.some(n => /^Lobby SW2 .*\.log$/.test(n)) && /User Access Verification/.test(logTxt)) ok("Save log downloads what the switch sent"); else bad("log " + saves);
await p.click(`${T} button:has-text("Disconnect")`); await W(300);
if (/Not connected/.test(await p.locator(`${T} [data-tstatus]`).innerText()) && /\[disconnected\]/.test(await p.locator(`${T} .xterm-rows`).innerText())) ok("Disconnect closes the port"); else bad("disconnect");
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nOK — the serial terminal inside NetConfig");
process.exit(errors.length ? 1 : 0);
