// NetConfig inside claude.ai (owner, 17 Nov 2026): when the page's permissions policy blocks USB serial ports, the
// Session window says so plainly and offers Download console; the downloaded Talio Console page works on its own.
// Also: the "Open" timer starts at 00:00:00 when NetConfig opens; SSH sessions get an Open in my terminal app link.
import { chromium } from "playwright"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const ctx = await b.newContext({ viewport: { width: 1500, height: 920 } }), p = await ctx.newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
// claude.ai's frame: serial exists but the permissions policy blocks it.
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";
  if (!navigator.serial) Object.defineProperty(navigator, "serial", { value: { requestPort: async () => { throw new DOMException("Failed to execute 'requestPort' on 'Serial': Access to the feature \\"serial\\" is disallowed by permissions policy.", "SecurityError"); } } });
  Object.defineProperty(document, "permissionsPolicy", { value: { allowsFeature: (f) => f !== "serial" } });` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto("file://" + path.join(ROOT, "bundle.html")); await p.waitForTimeout(2500);
const W = (ms = 300) => p.waitForTimeout(ms);
await p.evaluate(() => window.__enterSystem("secureoffice")); await W();
await p.click('#secureOffice [data-open="NetConfig"]'); await W(600);
const c1 = await p.locator("#ncfClock").innerText(); await W(2200); const c2 = await p.locator("#ncfClock").innerText();
if (/^Open 00:00:0[0-1]$/.test(c1) && /^Open 00:00:0[2-4]$/.test(c2)) ok(`the timer starts at 00:00:00 when NetConfig opens and counts (${c1} → ${c2})`); else bad("timer " + c1 + " / " + c2);
if (/use Terminal app/.test(await p.locator("body").innerText())) ok("the status bar says the cable needs the Terminal app here"); else bad("status bar");
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="serial"]'); await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Core console");
await p.selectOption('#ncfEdit [aria-label="Baud rate"]', "115200");
await p.click('#ncfEdit button:has-text("Connect Hardware USB")'); await W(300);
const msg = await p.locator('#ncfEdit [role="alert"]').innerText();
if (/claude\.ai doesn't let pages inside it use USB serial ports/.test(msg) && !/Failed to execute/.test(msg)) ok("the blocked port is explained in plain words, not the raw browser error"); else bad("msg: " + msg);
await p.click("#ncfGetConsole"); await W(500);
const saved = await p.evaluate(() => (window.__saves || []).slice(-1)[0]), html = await p.evaluate(async () => window.__lastBlob ? await window.__lastBlob.text() : "");
if (saved === "Core console - Talio Console.html" && /<option selected>115200<\/option>/.test(html) && /navigator\.serial\.requestPort/.test(html) && !/https?:\/\//.test(html)) ok("Download console gives Core console - Talio Console.html at 115200 baud, with nothing loaded from the internet"); else bad("console " + saved + " " + html.length);
// The console page on its own (a stand-in serial port that echoes).
fs.writeFileSync("/tmp/talio-console.html", html);
const q = await ctx.newPage(); q.on("pageerror", e => bad("console pageerror: " + e.message));
await q.addInitScript(`Object.defineProperty(navigator, "serial", { value: { addEventListener(){}, requestPort: async () => { let push; const rs = new ReadableStream({ start(c) { push = c; } });
  return { readable: rs, writable: new WritableStream({ write(ch) { window.__sent = (window.__sent || "") + new TextDecoder().decode(ch); push.enqueue(ch); } }), open: async (o) => { window.__opened = o; push && push.enqueue(new TextEncoder().encode("Switch>")); }, close: async () => {}, setSignals: async (s) => { window.__brk = (window.__brk || 0) + 1; } }; } } });`);
await q.goto("file:///tmp/talio-console.html"); await q.waitForTimeout(300);
await q.click("#go"); await q.waitForTimeout(300); await q.click("#out"); await q.keyboard.type("en"); await q.keyboard.press("Enter"); await q.waitForTimeout(300);
const opened = await q.evaluate(() => window.__opened), sent = await q.evaluate(() => window.__sent), out = await q.locator("#out").innerText();
if (opened && opened.baudRate === 115200 && sent === "en\r" && /Switch>en/.test(out) && /Connected at 115200/.test(await q.locator("#state").innerText())) ok("the console opens the port at 115200, sends what you type and shows what comes back"); else bad("console: " + JSON.stringify({ opened, sent, out }));
await q.click("#brk"); await q.waitForTimeout(500); if (await q.evaluate(() => window.__brk) === 2) ok("Send break works"); else bad("break");
// SSH: Open in my terminal app
await p.click('#ncfEdit button:has-text("Cancel")'); await W();
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="ssh"]'); await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "FW"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.1"); await p.fill('#ncfEdit [aria-label="Username"]', "netadmin"); await p.click("#ncfSave"); await W(800);
const href = await p.locator("[data-openapp]").first().getAttribute("href").catch(() => null);
if (href === "ssh://netadmin@10.99.0.1") ok("an SSH session has Open in my terminal app (ssh://netadmin@10.99.0.1)"); else bad("href " + href);
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nOK — NetConfig console cable from inside claude.ai, timer, terminal links");
process.exit(errors.length ? 1 : 0);
