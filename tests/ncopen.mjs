// NetCraft Open (owner, 17 Nov 2026): Open lists drawings in My Documents and in the Workspace libraries the person
// may open, and opens either. Save As can also save straight to this computer.
import { chromium } from "playwright"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const ctx = await b.newContext({ viewport: { width: 1500, height: 920 }, acceptDownloads: true }), p = await ctx.newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto("file://" + path.join(ROOT, "bundle.html")); await p.waitForTimeout(2500);
const W = (ms = 300) => p.waitForTimeout(ms);
await p.evaluate(() => window.__enterSystem("secureoffice")); await W();
await p.click('#secureOffice [data-open="NetCraft"]'); await W(700); await p.locator("#ncGalleryClose").click({ timeout: 3000 }).catch(() => {});
await p.fill("#ncName", "Lobby net"); await W(100);
// Save one to a Workspace library, one to My Documents.
await p.click("#ncSave"); await W(1200);
await p.click("#ncSaveAs"); await W(200); await p.fill("#saFile", "WS lobby"); await p.check("#saWs"); await p.selectOption("#saSite", "public"); await p.fill("#saFolder", "IT"); await p.click("#saGo"); await W(1500);
// Save now writes back where the drawing lives (the Workspace file), replacing it: no new file.
const wsCount = async () => p.evaluate(() => [...window.__store.entries()].filter(([k, v]) => /pl_docs\/workspace\/files\//.test(k) && v && v.name === "WS lobby.vsdx" && !v.deletedAt).length);
await p.click("#ncSave"); await W(1500);
if ((await wsCount()) === 1 && /WS lobby\.vsdx is saved in Workspace › Public › IT \(replaced the earlier version\)/.test(await p.locator("#ncNote").innerText())) ok("after Save As to a library, Save replaces that same file there (still one WS lobby.vsdx)"); else bad("save back " + await wsCount() + " " + await p.locator("#ncNote").innerText());
await p.click("#ncOpen"); await W(300);
const menu = await p.locator("#ncFiles").innerText();
if (/My Documents \(Document Suitcase\)/.test(menu) && /A Workspace library/.test(menu)) ok("Open shows My Documents (Document Suitcase) and A Workspace library"); else bad("menu: " + menu);
if (await p.locator('#ncFiles [data-ws="WS lobby.vsdx"]').count() && /Public › IT/.test(menu)) ok("the Workspace drawing is listed with its library and folder (Public › IT)"); else bad("ws list: " + menu);
if (await p.locator('#ncFiles [data-doc]').count()) ok("the My Documents drawing is listed"); else bad("docs list empty");
await p.click('#ncFiles [data-ws="WS lobby.vsdx"]'); await W(1500);
// The drawings are tabs of the Open documents bar (1 Dec 2026); WS lobby.vsdx is already open here, so its own tab comes up.
const note = await p.locator("#ncNote").first().innerText().catch(() => ""), tabs = await p.locator('#docTabs [role=tab][aria-selected="true"]').getAttribute("data-doctab").catch(() => "");
if (/WS lobby/.test(tabs) && await p.locator("#docTabs [data-tabid]").count() === 1) ok("opening it from the Workspace library shows it in its tab (the one it is already open in)"); else bad("open: " + note + " / " + tabs);
// Save As › This computer
await p.click("#ncSaveAs"); await W(200); await p.fill("#saFile", "PC copy"); await p.check("#saPc");
await p.click("#saGo"); await W(1200);
const n2 = await p.locator("#ncNote").first().innerText().catch(() => ""), saves = await p.evaluate(() => window.__saves || []);
if (saves.includes("PC copy.vsdx") && /saved in the downloads folder on this computer/.test(n2)) ok("Save As › This computer downloads PC copy.vsdx"); else bad("pc: " + saves + " / " + n2);
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nOK — NetCraft opens from My Documents and Workspace; Save As saves to this computer");
process.exit(errors.length ? 1 : 0);
