// NetConfig inside claude.ai (owner, 17 Nov 2026): when the page's permissions policy blocks USB serial ports, the
// Session window says so plainly and offers the Terminal app (5 Dec 2026: Install terminal, with the Windows and Mac installers).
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
// Talio Terminal is an app for Windows and Mac (owner, 5 Dec 2026): the button opens Install terminal with its installers.
if (/Talio-Terminal-Setup\.exe$/.test(await p.locator("#ncfTermWin").getAttribute("href").catch(() => "")) && /Talio-Terminal\.dmg$/.test(await p.locator("#ncfTermMac").getAttribute("href").catch(() => ""))) ok("the button opens Install terminal, with the Windows and Mac installers"); else bad("install window");
await p.click('[aria-label="Install Talio Terminal on this computer"] button[aria-label="Close"]'); await W(300);
// SSH: Open in my terminal app
await p.click('#ncfEdit button:has-text("Cancel")'); await W();
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="ssh"]'); await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "FW"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.1"); await p.fill('#ncfEdit [aria-label="Username"]', "netadmin"); await p.click("#ncfSave"); await W(800);
const href = await p.locator("[data-openapp]").first().getAttribute("href").catch(() => null);
if (href === "ssh://netadmin@10.99.0.1") ok("an SSH session has Open in my terminal app (ssh://netadmin@10.99.0.1)"); else bad("href " + href);
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nOK — NetConfig console cable from inside claude.ai, timer, terminal links");
process.exit(errors.length ? 1 : 0);
