// Clearer screens and Encrypt saved data (owner, 24 Dec 2026: "unclear", "not useful", "make it better"): Config backups
// before the first device, its three groups of tabs after, the switch with its recovery code, and the locked page.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); }, is = (c, m) => (c ? ok(m) : bad(m));
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined }), W = (p, ms = 250) => p.waitForTimeout(ms), SHOT = process.env.SHOT;
const mock = fs.readFileSync(import.meta.dirname + "/mock.js", "utf8"), CODE = "ABCDE-FGHJK-MNPQR-STVWX-YZ012";
const page = async (seed, extra = "") => { const p = await (await b.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: SHOT ? 2 : 1 })).newPage(); p.setDefaultTimeout(4000); p.on("pageerror", e => bad("pageerror: " + e.message));
  await p.addInitScript(`${seed ? `window.__SEED=${JSON.stringify(SEED)};` : ""}window.__EDIT=true;window.__UID="uid-admin";${extra}` + mock); await p.goto(APP); await W(p, 1500); return p; };
const LOCK = `window.__calls=[];window.__on=false;window.netconfigDesktop={app:"netconfig",store:{load:async()=>LOADED,save:async()=>({ok:true}),lock:async(w,v)=>{window.__calls.push([w,v]);
  if(w==="begin")return{ok:true,code:"${CODE}"};if(w==="on"){window.__on=v==="YZ012";return window.__on?{ok:true,left:0}:{ok:false,message:"That isn't the last part of the code."};}if(w==="off"){window.__on=false;return{ok:true,left:0};}
  if(w==="unlock")return{ok:false,message:"That recovery code doesn't open this file."};return{ok:true,on:window.__on,can:true};}}};`;
let p = await page(true, LOCK.replace("LOADED", "({})"));
await p.click('#ncfRail [data-rib="backups"]'); await W(p);
is(await p.locator("#ncfBackupStart").isVisible() && !(await p.locator("[data-nccm-tab]").count()), "Config backups with no device: how to start, and no tabs"); if (SHOT) await p.screenshot({ path: `${SHOT}/backups-start.png` });
await p.click("#ncfBackupAdd"); await W(p); is(await p.locator('#ncfEdit [aria-label="Management IP"]').isVisible(), "Add device opens its window right there"); await p.keyboard.press("Escape"); await W(p);
await p.evaluate(() => { const t = new Date().toISOString(); window.__store.set("netconfig/d/devices/d1", { name: "Core-SW1", hotel: 0, role: "Core switch", vendor: "ios", ip: "10.99.0.1", updatedAt: t }); window.__store.set("netconfig/d/configs/c1", { device: "d1", text: "hostname Core-SW1", at: t }); });
await p.click('#ncfRail [data-rib="backups"]'); await W(p); const g = await p.locator("[data-nccm-group]").evaluateAll(l => l.map(e => `${e.dataset.nccmGroup}:${e.querySelectorAll("[data-nccm-tab]").length}`).join());
is(g === "Backups:2,Check:5,Change:3", "with a device: its ten tabs in three groups (" + g + ")"); if (SHOT) await p.screenshot({ path: `${SHOT}/backups-groups.png` });
if (SHOT) { await p.click('#ncfRail [data-rib="tools"]'); await W(p); await p.locator("#ncfMoreTools").scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOT}/more-tools.png` }); }

await p.click('#ncfRail [data-rib="settings"]'); await p.click('[data-setpart="data"]'); await W(p); is(/^Off/.test(await p.locator("#ncfLockState").innerText()), "Encrypt saved data is off at first");
await p.click("#ncfLockOn"); await W(p); is((await p.locator("#ncfLockCode").innerText()) === CODE && await p.locator("#ncfLockGo").isDisabled(), "it shows the recovery code, and Turn on waits for its last part"); if (SHOT) await p.locator("#ncfLock").scrollIntoViewIfNeeded().then(() => p.screenshot({ path: `${SHOT}/encrypt.png` }));
await p.fill("#ncfLockLast", "AAAAA"); await p.click("#ncfLockGo"); await W(p); is(/isn't the last part/.test(await p.locator("#ncfLockNote").innerText()), "a wrong last part is refused");
await p.fill("#ncfLockLast", "YZ012"); await p.click("#ncfLockGo"); await W(p); is(/^On/.test(await p.locator("#ncfLockState").innerText()) && !(await p.locator("#ncfLockCode").count()), "the right one turns it on, and the code is gone from the screen");
await p.click("#ncfLockOff"); await p.click("#ncfLockOffYes"); await W(p); is(/^Off/.test(await p.locator("#ncfLockState").innerText()), "Turn off asks first, then turns it off");

p = await page(false, LOCK.replace("LOADED", '({"locked!":true})')); is(await p.locator("#ncfUnlock").isVisible() && !(await p.locator("#netConfig").count()), "locked data: the page asks, and NetConfig doesn't open empty"); if (SHOT) await p.screenshot({ path: `${SHOT}/locked.png` });
await p.fill("#ncfUnlockCode", "x"); await p.click("#ncfUnlockGo"); await W(p); is(/doesn't open/.test(await p.locator("#ncfUnlockNote").innerText()), "a wrong code says so");
await b.close(); console.log(errors.length ? `\nFAIL ncsimple (${errors.length})` : "\nPASS ncsimple"); process.exit(errors.length ? 1 : 0);
