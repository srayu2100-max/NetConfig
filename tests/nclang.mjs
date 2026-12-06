// NetConfig's screen language (owner, 6 Dec 2026): Settings › Select System Language turns the screens into Lao,
// Thai, French or Chinese, is remembered on this computer, and English puts every word back.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import path from "path"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1500, height: 920 } })).newPage();
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};`);
p.on("pageerror", e => bad("pageerror: " + e.message));
const W = (ms = 300) => p.waitForTimeout(ms);
await p.goto(APP); await W(1500);
const bar = async () => (await p.locator("#netConfig header").innerText()) + "\n" + (await p.locator("#ncfRail").innerText());   // the top bar and the menu on the left (redesign)
if (/New session/.test(await bar())) ok("English to start with"); else bad("start " + await bar());
await p.click('[data-rib="settings"]'); await W();
const opts = await p.locator("#ncfLang option").allInnerTexts();
if (opts.length === 5 && /English/.test(opts[0]) && opts.some(o => /Lao/.test(o)) && opts.some(o => /Thai/.test(o))) ok("Select System Language offers " + opts.join(", ")); else bad("options " + opts);
await p.selectOption("#ncfLang", "th"); await W(600);
if (/เซสชันใหม่/.test(await bar()) && /การตั้งค่า/.test(await bar())) ok("Thai: the top bar and menu are in Thai (เซสชันใหม่, การตั้งค่า)"); else bad("thai " + await bar());
if (/Select System Language/.test(await p.locator("#ncfSettings").innerText())) ok("the language heading stays in English, so it can always be found"); else bad("heading");
await p.reload(); await W(1500);
if (/เซสชันใหม่/.test(await bar())) ok("the language is remembered after the app is opened again"); else bad("not kept " + await bar());
await p.click('[data-rib="settings"]'); await W(); await p.selectOption("#ncfLang", "la"); await W(600);
if (/ເຊສຊັນໃໝ່/.test(await bar())) ok("Lao: ເຊສຊັນໃໝ່"); else bad("lao " + await bar());
await p.selectOption("#ncfLang", "en"); await W(600);
if (/New session/.test(await bar()) && /Settings/.test(await bar())) ok("English puts every word back"); else bad("back " + await bar());
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nOK — NetConfig screen language");
process.exit(errors.length ? 1 : 0);
