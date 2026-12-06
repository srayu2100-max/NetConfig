// When the window's permissions policy blocks USB serial ports, the Session window says so plainly. NetConfig is a
// desktop app, so there is no separate terminal to install (5 Dec 2026: NetConfig on its own, without Talio).
// Also: the "Open" timer starts at 00:00:00 when NetConfig opens; SSH sessions get an Open in my terminal app link.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const ctx = await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1500, height: 920 } }), p = await ctx.newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
// claude.ai's frame: serial exists but the permissions policy blocks it.
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";
  if (!navigator.serial) Object.defineProperty(navigator, "serial", { value: { requestPort: async () => { throw new DOMException("Failed to execute 'requestPort' on 'Serial': Access to the feature \\"serial\\" is disallowed by permissions policy.", "SecurityError"); } } });
  Object.defineProperty(document, "permissionsPolicy", { value: { allowsFeature: (f) => f !== "serial" } });` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(APP); await p.waitForTimeout(2500);
const W = (ms = 300) => p.waitForTimeout(ms);

const c1 = await p.locator("#ncfClock").innerText(); await W(2200); const c2 = await p.locator("#ncfClock").innerText();
// The app opens straight into NetConfig, so the timer has run for the page's load time when it is first read.
const sec = (c) => { const m = /^Open (\d\d):(\d\d):(\d\d)$/.exec(c); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : -1; };
if (sec(c1) >= 0 && sec(c1) <= 4 && sec(c2) - sec(c1) >= 1 && sec(c2) - sec(c1) <= 3) ok(`the timer starts at 00:00:00 when NetConfig opens and counts (${c1} → ${c2})`); else bad("timer " + c1 + " / " + c2);
if (/not allowed in this window/.test(await p.locator("body").innerText())) ok("the status bar says the cable isn't allowed here"); else bad("status bar");
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="serial"]'); await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Core console");
await p.selectOption('#ncfEdit [aria-label="Baud rate"]', "115200");
await p.click('#ncfEdit button:has-text("Connect Hardware USB")'); await W(300);
const msg = await p.locator('#ncfEdit [role="alert"]').innerText();
if (/This window isn't allowed to use USB serial ports/.test(msg) && !/Failed to execute/.test(msg)) ok("the blocked port is explained in plain words, not the raw browser error"); else bad("msg: " + msg);
if (!(await p.locator("#ncfTermWin, #ncfTermMac, #ncfTermInstall").count()) && !/Talio/.test(await p.locator("body").innerText())) ok("no Talio Terminal to install, and no Talio name on screen"); else bad("talio terminal");
// SSH: Open in my terminal app
await p.click('#ncfEdit button:has-text("Cancel")'); await W();
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="ssh"]'); await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "FW"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.1"); await p.fill('#ncfEdit [aria-label="Username"]', "netadmin"); await p.click("#ncfSave"); await W(800);
const href = await p.locator("[data-openapp]").first().getAttribute("href").catch(() => null);
if (href === "ssh://netadmin@10.99.0.1") ok("an SSH session has Open in my terminal app (ssh://netadmin@10.99.0.1)"); else bad("href " + href);
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nOK — NetConfig console cable when blocked, timer, terminal links");
process.exit(errors.length ? 1 : 0);
