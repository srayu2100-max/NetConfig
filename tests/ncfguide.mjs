// NetConfig › Setup guide (owner, 17 Nov 2026): the model catalogue (Cisco, HPE and the other popular vendors), and
// step-by-step help for someone who has never configured a switch, with the commands for the chosen model.
import { chromium } from "playwright"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const p = await (await b.newContext({ viewport: { width: 1500, height: 920 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto("file://" + path.join(ROOT, "bundle.html")); await p.waitForTimeout(2500);
const W = (ms = 300) => p.waitForTimeout(ms);
await p.evaluate(() => window.__enterSystem("secureoffice")); await W();
await p.click('#secureOffice [data-open="NetConfig"]'); await W(600);
await p.click('[data-rib="more"]'); await W(200); await p.click('#ncfMore [data-rib="guide"]'); await W(400);
const vendors = await p.locator("#ncfGuideVendor option").allInnerTexts();
if (vendors.some(v => /^Cisco \(\d+\)/.test(v)) && vendors.some(v => /^HPE \(\d+\)/.test(v)) && ["Fortinet", "MikroTik", "Ubiquiti", "TP-Link", "Huawei", "Juniper"].every(n => vendors.some(v => v.startsWith(n)))) ok("the vendor list has Cisco, HPE and the other popular vendors: " + vendors.slice(1).map(v => v.split(" (")[0]).join(", ")); else bad("vendors " + vendors);
const cisco = await p.locator('#ncfModelList [data-model]').evaluateAll(xs => xs.map(x => x.dataset.model));
if (cisco.some(x => /9350/.test(x)) && cisco.some(x => /Secure Router/.test(x)) && cisco.some(x => /6300M/.test(x)) && cisco.some(x => /Instant On/.test(x)) && cisco.some(x => /2930F/.test(x))) ok(`${cisco.length} model families, with the new Cisco 9350 / Secure Router and HPE CX 6300M, Instant On and 2930F`); else bad("models " + cisco.join("|"));
await p.fill("#ncfGuideQ", "2930"); await W(); await p.click('#ncfModelList [data-model^="Aruba 2930F"]'); await W(300);
const steps = await p.locator("#ncfSteps [data-step]").evaluateAll(xs => xs.map(x => x.dataset.step));
if (steps.join() === "cable,login,harden,mgmt,vlans,access,trunk,save,check") ok("an HPE 2930F gets 9 steps: cable, login, name & protect, management address, VLANs, device ports, uplink, save, check"); else bad("steps " + steps);
await p.fill('#ncfGuideForm [aria-label="Switch name"]', "LOBBY-SW1"); await p.fill('#ncfGuideForm [aria-label="Management address/prefix"]', "10.99.0.21/24"); await W();
const txt = await p.locator("#ncfSteps").innerText();
if (/hostname "LOBBY-SW1"/.test(txt) && /ip address 10\.99\.0\.21 255\.255\.255\.0/.test(txt) && /ip default-gateway 10\.99\.0\.1/.test(txt) && /vlan 10 untagged/.test(txt) && /write memory/.test(txt) && /show vlans/.test(txt)) ok("the 2930F steps use AOS-S commands with the answers typed in (hostname, management address, untagged ports, write memory, show vlans)"); else bad("aoss " + txt.slice(0, 600));
if (/9600 baud/.test(await p.locator("#ncfFacts").innerText()) && /manager/.test(await p.locator("#ncfFacts").innerText())) ok("it says the console speed (9600) and the first login (manager, no password)"); else bad("facts");
// Comware and Huawei
await p.fill("#ncfGuideQ", "5130"); await W(); await p.click('#ncfModelList [data-model^="FlexNetwork"]'); await W(300);
if (/port link-type access/.test(await p.locator("#ncfSteps").innerText()) && /save force/.test(await p.locator("#ncfSteps").innerText())) ok("HPE FlexNetwork 5130 gets Comware commands"); else bad("comware");
await p.fill("#ncfGuideQ", "S5735"); await W(); await p.click('#ncfModelList [data-model^="CloudEngine"]'); await W(300);
if (/port default vlan/.test(await p.locator("#ncfSteps").innerText()) && /Vlanif99/.test(await p.locator("#ncfSteps").innerText())) ok("Huawei S5735 gets VRP commands"); else bad("huawei");
// An app-managed one
await p.fill("#ncfGuideQ", "Instant On"); await W(); await p.click('#ncfModelList [data-model^="Aruba Instant On"]'); await W(300);
const io = await p.locator("#ncfSteps").innerText();
if (/Add it to the app/.test(io) && /Instant On app/.test(io) && !(await p.locator("#ncfSteps [data-step=cable]").count())) ok("Instant On is set up in its app: the steps say where to click, with no console cable"); else bad("instant on " + io.slice(0, 300));
// No builder yet: Ask Claude, with the model filled in
await p.fill("#ncfGuideQ", "PA-4"); await W(); await p.click('#ncfModelList [data-model^="PA-400"]'); await W(300);
if (await p.locator("#ncfGuideNone").count()) ok("a model without a builder (Palo Alto) says to ask Claude, and keeps the glossary open"); else bad("none");
await p.click("#ncfGuideAsk"); await W(400);
const v = await p.locator('#ncfAi #ncfAiDev').inputValue();
if (/^Palo Alto Networks PA-410$/.test(v)) ok("Ask Claude about this model opens the AI assistant with the model filled in"); else bad("ai preset " + v);
const opts = +((await p.locator("#ncfAi #ncfDevAll").innerText()).match(/\((\d+)\)/) || [])[1]; if (opts > 100) ok(`the AI assistant's device list has ${opts} names`); else bad("device list " + opts);
await p.keyboard.press("Escape"); await p.click('[data-rib="builder"]').catch(() => {}); await W(300);
const bv = await p.locator("#ncfVendor option").allInnerTexts();
if (bv.length >= 13 && bv.some(x => /AOS-S/.test(x)) && bv.some(x => /Comware/.test(x)) && bv.some(x => /Huawei/.test(x))) ok(`the config builder has ${bv.length} command families, including AOS-S, Comware and Huawei`); else bad("builder " + bv);
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nOK — NetConfig setup guide and model catalogue");
process.exit(errors.length ? 1 : 0);
