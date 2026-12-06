// File transfers and the hex view (owner, 6 Dec 2026: "I want to all is yes for every function"): Xmodem send over the
// console cable, hex view and Send bytes, Xmodem receive over SSH, and a Zmodem start noticed in an SSH session.
// navigator.serial and window.netconfigDesktop are stand-ins that record the bytes NetConfig writes.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
// Save & Launch and quick connect now connect by themselves (6 Dec 2026); a console cable still has its Connect button.
const connectIfNeeded = async (p, sel) => { const l = p.locator(sel); if (await l.count()) await l.first().click(); };
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const p = await (await b.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
const serial = `window.__wb=[];Object.defineProperty(navigator,"serial",{configurable:true,value:{requestPort:async()=>{let push;const rs=new ReadableStream({start(c){push=c;}});window.__push=(a)=>push.enqueue(Uint8Array.from(a));
  return{readable:rs,getInfo:()=>({}),writable:new WritableStream({write(ch){window.__wb.push(...ch);}}),open:async()=>{},close:async()=>{},setSignals:async()=>{}};}}});`;
const desk = `window.__bin=[];window.__wbin=[];window.__h={};let __n=0;window.netconfigDesktop={app:"netconfig",
  term:{open:async(o,onData,onEnd)=>{const id="t"+(++__n);window.__h={id,onData,onEnd};return{ok:true,id};},write:async(id,t)=>{(window.__tw=window.__tw||[]).push(t);},
    binary:async(id,on)=>{window.__bin.push(on);},writeBin:async(id,b)=>{window.__wbin.push(...b);},resize:async()=>{},close:async()=>{},forgetHost:async()=>{},pickKey:async()=>({ok:false}),agent:async()=>({ok:false})},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${serial}${desk}` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(APP); await p.waitForTimeout(2500);
const W = (ms = 300) => p.waitForTimeout(ms);
const crc16 = (a) => { let c = 0; for (const x of a) { c ^= x << 8; for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; } return c; };

console.log("Xmodem send over the console cable");
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="serial"]'); await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "ROMMON"); await p.click("#ncfSave"); await W(800);
const T = '[data-term="ROMMON"]';
await connectIfNeeded(p, `${T} [data-connect]`); await W(500);
const img = Buffer.from(Array.from({ length: 300 }, (_, i) => i & 0xff)); fs.writeFileSync("/tmp/ncx-image.bin", img);
const chooser = p.waitForEvent("filechooser"); await p.selectOption(`${T} [aria-label="Transfer a file"]`, "x"); await (await chooser).setFiles("/tmp/ncx-image.bin"); await W(300);
if (/waiting for the device/i.test(await p.locator(T).innerText())) ok("it waits for the device to ask for the file"); else bad("no waiting note");
await p.evaluate(() => { window.__wb = []; window.__push([0x43]); }); await W(300);
let wb = await p.evaluate(() => window.__wb);
if (wb.length === 133 && wb[0] === 1 && wb[1] === 1 && wb[2] === 254 && wb[3] === 0 && wb[130] === 127) ok("on C it sends block 1 (128 bytes with CRC)"); else bad("block 1: " + wb.slice(0, 5) + " len " + wb.length);
await p.evaluate(() => { window.__wb = []; window.__push([0x06]); }); await W(200);
await p.evaluate(() => { window.__wb = []; window.__push([0x15]); }); await W(200);
wb = await p.evaluate(() => window.__wb);
if (wb[1] === 2 && wb.length === 133) ok("a NAK has block 2 sent again"); else bad("resend: " + wb.slice(0, 3));
await p.evaluate(() => { window.__push([0x06]); }); await W(200); await p.evaluate(() => { window.__wb = []; window.__push([0x06]); }); await W(200);
wb = await p.evaluate(() => window.__wb);
if (wb.length === 1 && wb[0] === 4) ok("after the last block it sends EOT"); else bad("eot: " + wb);
await p.evaluate(() => window.__push([0x06])); await W(400);
if (/Sent ncx-image.bin \(300 bytes\) with Xmodem/.test(await p.locator(T).innerText())) ok("the end is said in the terminal"); else bad("no end note");
if (await p.locator(`${T} [data-xfer]`).count() === 0) ok("the transfer line goes away"); else bad("transfer line still shown");

console.log("Hex view");
await p.check(`${T} [aria-label="Hex view"]`); await W(200);
await p.evaluate(() => window.__push([0x52, 0x4f, 0x4d, 0x0d, 0x0a, 0xff])); await W(300);
if (/52 4f 4d 0d 0a ff\s+ROM\.\.\./.test(await p.locator(T).innerText())) ok("bytes from the cable are shown as hex and characters"); else bad("hex text: " + (await p.locator(T).innerText()).slice(-300));
await p.evaluate(() => { window.__wb = []; }); await p.fill(`${T} [aria-label="Send hex bytes"]`, "1b 5b 41"); await p.click(`${T} [data-sendhex]`); await W(200);
wb = await p.evaluate(() => window.__wb);
if (wb.join(",") === "27,91,65") ok("Send bytes sends the hex typed"); else bad("hex send: " + wb);
await p.uncheck(`${T} [aria-label="Hex view"]`);

console.log("Xmodem receive over SSH");
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="ssh"]'); await W(200);
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Box"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.41"); await p.fill('#ncfEdit [aria-label="Username"]', "admin");
await p.click("#ncfSave"); await W(800);
const B = '[data-term="Box"]';
await connectIfNeeded(p, `${B} [data-connect]`); await W(400); await p.keyboard.type("pw\r"); await W(600);
await p.evaluate(() => { window.__wbin = []; window.__bin = []; });
await p.selectOption(`${B} [aria-label="Transfer a file"]`, "rx"); await W(300);
if ((await p.evaluate(() => window.__bin)).at(-1) === true && (await p.evaluate(() => window.__wbin))[0] === 0x43) ok("receive turns on binary mode and asks with C"); else bad("rx start: " + JSON.stringify(await p.evaluate(() => [window.__bin, window.__wbin])));
const data = Array.from({ length: 128 }, (_, i) => (i * 3) & 0xff); data.fill(0x1a, 100);
const blk = [1, 1, 254, ...data], c = crc16(data); blk.push(c >> 8, c & 0xff);
await p.evaluate((a) => { window.__wbin = []; window.__h.onData(Uint8Array.from(a)); }, blk); await W(200);
if ((await p.evaluate(() => window.__wbin)).includes(0x06)) ok("a good block is answered with ACK"); else bad("no ACK");
await p.evaluate(() => window.__h.onData(Uint8Array.from([4]))); await W(400);
const sv = await p.evaluate(async () => [window.__saves || [], Array.from(new Uint8Array(await window.__lastBlob.arrayBuffer()))]);
if (sv[0].some(n => /^Box xmodem .*\.bin$/.test(n)) && sv[1].length === 100 && sv[1][99] === ((99 * 3) & 0xff)) ok("EOT ends it and the file (padding taken off) is in the downloads"); else bad("saved " + sv[0] + " len " + sv[1].length);
if ((await p.evaluate(() => window.__bin)).at(-1) === false) ok("binary mode is turned off after"); else bad("binary still on");

console.log("Zmodem");
await p.evaluate(() => { window.__wbin = []; window.__bin = []; window.__h.onData("$ sz notes.txt\r\n**\x18B00000000000000\r\ufffd\x11"); }); await W(500);
const zw = await p.evaluate(() => window.__wbin), zs = Buffer.from(zw).toString("latin1");
if ((await p.evaluate(() => window.__bin))[0] === true && /\*\*\x18B01/.test(zs)) ok("sz on the device is noticed: binary mode on and NetConfig answers ZRINIT"); else bad("zmodem: " + JSON.stringify([await p.evaluate(() => window.__bin), zs]));
if (/Zmodem/.test(await p.locator(`${B} [data-xfer]`).innerText().catch(() => ""))) ok("the transfer line shows the Zmodem transfer"); else bad("no zmodem line");
await p.click(`${B} [data-xferstop]`); await W(300);
if ((await p.evaluate(() => window.__bin)).at(-1) === false && await p.locator(`${B} [data-xfer]`).count() === 0) ok("Stop ends it and turns binary mode off"); else bad("zmodem stop");
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
