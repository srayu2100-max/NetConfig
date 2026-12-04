// NetCraft (owner, 17 Nov 2026): New asks Network diagram or Rack diagram and shows only that kind's templates; a file
// opens in the view it was made in (racks only → Racks).
import { chromium } from "playwright"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto("file://" + path.join(ROOT, "bundle.html")); await p.waitForTimeout(2500);
const W = (ms = 300) => p.waitForTimeout(ms), view = async () => (await p.locator("#ncRacks:visible").count()) ? "racks" : "net";   // the drawing on screen (other tabs stay in the page, hidden)
await p.evaluate(() => window.__enterSystem("secureoffice")); await W(); await p.click('#secureOffice [data-open="NetCraft"]'); await W(700); await p.locator("#ncGalleryClose").click({ timeout: 3000 }).catch(() => {});
await p.click("#ncNew"); await W(300);
if (/What do you want to create\?/.test(await p.locator("#ncNewAsk").innerText()) && await p.locator('[data-new="net"]').count() && await p.locator('[data-new="racks"]').count()) ok("New asks: Network diagram or Rack diagram"); else bad("ask");
await p.click('[data-new="racks"]'); await W(300);
const rk = await p.locator("#ncGallery [data-tpl]").evaluateAll(xs => xs.map(x => x.dataset.tpl));
if (rk.length > 3 && rk.every(k => /^rack-|^racks-empty$/.test(k))) ok(`Rack diagram shows only racks (${rk.length - 1} rack sizes and an empty rack project)`); else bad("racks " + rk.slice(0, 5));
await p.click("#ncNewBack"); await W(200); await p.click('[data-new="net"]'); await W(300);
const nt = await p.locator("#ncGallery [data-tpl]").evaluateAll(xs => xs.map(x => x.dataset.tpl));
if (nt.length > 20 && !nt.some(k => /^rack-/.test(k))) ok(`Network diagram shows only network templates (${nt.length})`); else bad("net " + nt.length);
await p.click("#ncNewBack"); await W(200); await p.click('[data-new="racks"]'); await W(200); await p.click('[data-tpl="racks-empty"]'); await W(400);
if (await view() === "racks" && /No racks yet|Add rack/.test(await p.locator("#ncRacks").innerText())) ok("Empty rack project opens on Racks"); else bad("empty racks " + await view());
// A racks-only file opens on Racks
await p.selectOption("#ncAddRack", "floor42"); await W(200); await p.fill("#ncName", "Server room"); await p.click("#ncSave"); await W(1200);
// A file that is already open goes back to its own tab (Open documents bar, 1 Dec 2026): it is closed first and opened
// again from a new NetCraft, so the view it opens in is the file's.
const reopen = async (n) => { await p.click(`#docTabs [data-tabclose="${n}"]`); await W(600);
  await p.evaluate(() => window.__enterSystem("secureoffice")); await W(); await p.locator('#secureOffice [data-open="NetCraft"]:visible').first().click(); await W(900); await p.locator("#ncGalleryClose").click({ timeout: 3000 }).catch(() => {});
  await p.evaluate(() => window.__ncSetView("net")); await W(200); await p.click("#ncOpen"); await W(300); await p.click(`#ncFiles [data-doc="${n}"]`); await W(1500); };
await reopen("Server room.vsdx");
if (await view() === "racks") ok("opening Server room.vsdx (racks only) shows the Racks view"); else bad("open view " + await view());
await p.click("#ncNew"); await p.click('[data-new="net"]'); await W(200); await p.click('[data-tpl="hotel-starter"]'); await W(400); await p.evaluate(() => window.__ncSetView("racks")); await W(200);
await p.fill("#ncName", "Lobby net"); await p.click("#ncSave"); await W(1200); await reopen("Lobby net.vsdx");
if (await view() === "net") ok("opening a network file shows the Network view"); else bad("net view " + await view());
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nOK — New asks; files open in their view"); process.exit(errors.length ? 1 : 0);
