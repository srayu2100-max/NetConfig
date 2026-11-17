// NetCraft opens on "What do you want to create?" (owner, 17 Nov 2026) with Network diagram, Rack diagram and Open a file;
// × shows the drawing; opening a file from the Document Suitcase goes straight to it.
import { chromium } from "playwright"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
const W = (ms = 300) => p.waitForTimeout(ms);
await p.goto("file://" + path.join(ROOT, "bundle.html")); await W(2500);
await p.evaluate(() => window.__enterSystem("secureoffice")); await W(); await p.click('#secureOffice [data-open="NetCraft"]'); await W(800);
const cards = await p.locator("#ncNewAsk [data-new]").evaluateAll(xs => xs.map(x => x.dataset.new));
if (await p.locator("#ncNewAsk").isVisible() && cards.join() === "net,racks,open") ok("NetCraft opens on “What do you want to create?”: Network diagram, Rack diagram, Open a file"); else bad("start " + cards);
await p.click('[data-new="open"]'); await W(400);
if (!await p.locator("#ncNewAsk").count() && await p.locator("#ncFiles").count()) ok("Open a file opens the file list"); else bad("open");
await p.keyboard.press("Escape"); await W(200);
// save something, close NetCraft, open it from the Suitcase: straight to the file
await p.click("#ncNew"); await p.click('[data-new="net"]'); await p.click('[data-tpl="hotel-starter"]'); await W(400); await p.fill("#ncName", "Start test"); await p.click("#ncSave"); await W(1200);
await p.click("#ncBack"); await W(400);
await p.click('[data-open="NetCraft"]'); await W(600);
if (await p.locator("#ncNewAsk").isVisible()) { await p.click("#ncGalleryClose"); await W(200); if (!await p.locator("#ncNewAsk").count() && await p.locator(".react-flow__node").count()) ok("× shows the drawing"); else bad("close"); } else bad("start again");
await p.click("#ncBack"); await W(400); await p.click('[data-open="Document Suitcase"]'); await W(500); await p.click('[data-ds-view="mine"]'); await W(300);
await p.click('[data-open-file="Start test.vsdx"]'); await W(2500);
if (await p.locator("#netCraft").count() && !await p.locator("#ncNewAsk").count() && /Start test/.test(await p.inputValue("#ncName"))) ok("opening Start test.vsdx from the Suitcase goes straight to the drawing"); else bad("from suitcase");
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nOK — NetCraft's start page"); process.exit(errors.length ? 1 : 0);
