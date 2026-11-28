// NetConfig › the device list in AI Config and in the Config builder (owner, 28 Nov 2026: "list all devices and make
// it useful, you have device data from NetCraft", "this one also"). Every model of the shared catalogue plus the
// hotel's own devices; choosing one shows how it is set up, tells Claude, and sets the builder's vendor.
import { chromium } from "playwright"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME });
const p = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";window.__SAMPLE=async (input, o) => { window.__asked = input; const t = "Guide"; o && o.onText && o.onText({ text: t }); return { text: t }; };` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
const W = (ms = 300) => p.waitForTimeout(ms);
await p.goto("file://" + path.join(ROOT, "bundle.html")); await W(2500);
await p.evaluate(() => window.__enterSystem("secureoffice")); await W();
await p.evaluate(() => window.__store.set("netconfig/d/devices/t-core", { name: "Core-SW1", hotel: 0, role: "Core switch", vendor: "aruba", model: "6300M", ip: "10.99.0.2", mac: "", location: "", updatedAt: new Date().toISOString() }));
await p.click('#secureOffice [data-open="NetConfig"]'); await W(800);

console.log("\nAI Config");
await p.click('[data-rib="ai"]'); await W(400);
const label = await p.locator("#ncfAi #ncfDevAll").innerText();
const total = +(label.match(/\((\d+)\)/) || [])[1];
if (/List all devices/.test(label) && total > 300) ok(`"List all devices" shows how many there are (${total})`); else bad("label " + label);
// Task (owner: "task it have only 1 item"): a full list, by group, and "Something else" to type your own.
{ const n = await p.locator("#ncfAiTask option").count(), g = await p.locator("#ncfAiTask optgroup").count(), cur = await p.inputValue("#ncfAiTask");
  if (n > 40 && g === 8 && cur === "Initial setup and VLAN trunking") ok(`Task is a full list: ${n - 1} tasks in ${g} groups, with the first one chosen`); else bad(`tasks ${n} ${g} ${cur}`);
  await p.selectOption("#ncfAiTask", "Site-to-site VPN between two hotels"); await W(150); if (!(await p.locator("#ncfAiTaskOwn").count())) ok("choosing a task from the list needs no typing"); else bad("own box shown");
  await p.selectOption("#ncfAiTask", "__own"); await W(200); await p.fill("#ncfAiTaskOwn", "Rate limit the gym Wi-Fi"); await W(150);
  await p.click("#ncfAiGo"); await W(500); if (/Task: Rate limit the gym Wi-Fi\./.test(await p.evaluate(() => window.__asked || ""))) ok("Something else lets you type your own task, and Claude gets it"); else bad("own task not sent");
  await p.selectOption("#ncfAiTask", "Initial setup and VLAN trunking"); await W(150); }
if (!(await p.locator("#ncfDevList").count())) { await p.click("#ncfAi #ncfDevAll"); await W(300); }
if (/Your devices \(1\)/.test(await p.locator("#ncfDevMine").innerText()) && await p.locator('#ncfDevList [data-dev^="Core-SW1"]').count()) ok("the hotel's own devices come first (Core-SW1, with its address)"); else bad("own devices missing");
const types = await p.locator("#ncfDevType option").count(), makers = await p.locator("#ncfDevVendor option").count();
if (types > 8 && makers > 15) ok(`it can be narrowed by type (${types - 1}) and by maker (${makers - 1})`); else bad(`filters ${types} ${makers}`);
await p.fill("#ncfDevQ", "fortigate"); await W(300);
const n1 = +((await p.locator("#ncfDevCount").innerText()).match(/\((\d+)\)/) || [])[1], rows = await p.locator("#ncfDevList [data-dev]").allInnerTexts();
if (n1 > 0 && n1 < 60 && rows.every(r => /fortigate|fortinet/i.test(r))) ok(`searching "fortigate" leaves ${n1} models, all Fortinet`); else bad(`search ${n1}: ${rows.slice(0, 3).join(" | ")}`);
await p.locator("#ncfDevList [data-dev]").first().click(); await W(300);
const v = await p.locator('#ncfAi #ncfAiDev').inputValue(), info = await p.locator("#ncfAi #ncfDevInfo").innerText().catch(() => "");
if (/Fortinet/.test(v) && !(await p.locator("#ncfDevList").count())) ok(`choosing one fills the box (${v}) and closes the list`); else bad("pick: " + v);
if (/Type\s+Firewall/.test(info) && /Commands\s+.*Forti/i.test(info) && /First login/.test(info)) ok("a card shows its type, its command family and the first login"); else bad("info: " + info);
await p.click("#ncfAiGo"); await W(600);
const asked = await p.evaluate(() => window.__asked || "");
if (asked.includes(`Device: ${v}.`) && /Type: Firewall/.test(asked) && /Command family: .*Forti/i.test(asked)) ok("Claude is told the model, its type and its command family"); else bad("asked: " + asked.slice(0, 260));
await p.click("#ncfAi #ncfAiDev"); await W(300); if (await p.locator("#ncfDevList").count()) ok("clicking the device box opens the whole list"); else { bad("box click did not open the list"); await p.click("#ncfAi #ncfDevAll"); await W(200); }
await p.fill("#ncfDevQ", "core-sw1"); await W(200); await p.locator('#ncfDevList [data-dev^="Core-SW1"]').click(); await W(300);
const info2 = await p.locator("#ncfAi #ncfDevInfo").innerText();
if (/Address\s+10\.99\.0\.2/.test(info2) && /Commands\s+.*Aruba CX/i.test(info2)) ok("one of the hotel's devices shows its own address and command family"); else bad("own info: " + info2);
await p.keyboard.press("Escape"); await W(200); await p.locator('[role="dialog"] button[aria-label="Close"]').first().click().catch(() => {}); await W(300);

console.log("\nConfig builder");
await p.click('[data-rib="builder"]'); await W(500);
await p.click("#ncfBuilder #ncfDevAll"); await W(300); await p.fill("#ncfBuilder #ncfDevQ", "CRS326"); await W(300);
await p.locator("#ncfBuilder #ncfDevList [data-dev]").first().click(); await W(300);
const dev = await p.inputValue("#ncfBuildDev"), ven = await p.inputValue("#ncfVendor"), out = await p.locator("#ncfBuilder pre").first().innerText().catch(() => "");
if (/MikroTik/.test(dev) && ven === "mikrotik") ok(`choosing ${dev} sets the vendor to MikroTik by itself`); else bad(`builder pick: ${dev} / ${ven}`);
if (/\/interface|bridge/.test(out)) ok("and the commands are MikroTik's"); else bad("out: " + out.slice(0, 120));
await p.click("#ncfBuilder #ncfDevAll"); await W(200); await p.fill("#ncfBuilder #ncfDevQ", "hikvision"); await W(300); await p.locator("#ncfBuilder #ncfDevList [data-dev]").first().click(); await W(300);
if (await p.locator("#ncfBuildNoCli").count() && await p.inputValue("#ncfVendor") === "mikrotik") ok("a device the builder has no commands for says so, and leaves the vendor as it was"); else bad("no-cli note missing");
await b.close(); console.log(errors.length ? `\nFAIL ncdevpick (${errors.length})` : "\nPASS ncdevpick"); process.exit(errors.length ? 1 : 0);
