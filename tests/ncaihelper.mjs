// NetConfig › AI Config, the switch setup helper (owner, 4 Dec 2026: "not look good … not useful … help the IT with
// no work experience configure network switches of all brands"). Job buttons in plain words, the details you know,
// the answer laid out as numbered steps with Copy and Send to console on each step's commands, a follow-up for an
// error the switch printed, and, without AI, Talio's own commands for a device it knows.
import { chromium } from "playwright"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME });
const ANSWER = "## Before you start\n- Plug in the **console cable** and log in.\n```\nshow running-config\n```\n## Step 1: Name the switch\nGives it a name you can recognise.\n```\nconfigure terminal\nhostname SW-LOBBY-1\n```\n## Step 2: Make the VLANs\n```\nvlan 10\n name STAFF\n```\n## Check it worked\n```\nshow vlan brief\n```\n## If something goes wrong\n- Type `no vlan 10` to undo.";
const open = async (withAi) => {
  const p = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
  await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
  await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";` + (withAi ? `window.__SAMPLE=async (input, o) => { (window.__asks = window.__asks || []).push(input); (window.__tiers = window.__tiers || []).push(o && o.modelTier); const t = /They now say/.test(input) ? "## What it means\\nThe VLAN name has a space.\\n\`\`\`\\nvlan 20\\n name GUEST\\n\`\`\`" : ${JSON.stringify(ANSWER)}; o && o.onText && o.onText({ text: t }); return { text: t }; };` : "") + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
  p.on("pageerror", e => bad("pageerror: " + e.message));
  await p.goto("file://" + path.join(ROOT, "bundle.html")); await p.waitForTimeout(2500);
  await p.evaluate(() => window.__enterSystem("secureoffice")); await p.waitForTimeout(300);
  await p.click('#secureOffice [data-open="NetConfig"]'); await p.waitForTimeout(800);
  await p.click('[data-rib="ai"]'); await p.waitForTimeout(400);
  return p; };
const W = (p, ms = 300) => p.waitForTimeout(ms);

console.log("\nWith Claude");
const p = await open(true);
{ const n = await p.locator("#ncfAiQuick [data-task]").count(), on = await p.locator('#ncfAiQuick [aria-pressed="true"]').innerText();
  if (n >= 8 && /Set up a new switch/.test(on)) ok(`${n} jobs in plain words, "Set up a new switch" chosen first`); else bad(`quick ${n} ${on}`); }
await p.click('#ncfAiQuick [data-task="Trunk between two switches"]'); await W(p, 150);
if (await p.inputValue("#ncfAiTask") === "Trunk between two switches") ok("a job button chooses the same job in the full list"); else bad("quick → select");
await p.click("#ncfAiDetails"); await W(p, 150);
await p.fill('[data-field="hostname"]', "SW-LOBBY-1"); await p.fill('[data-field="vlans"]', "10 Staff, 20 Guest");
await p.click("#ncfAiGo"); await W(p, 600);
{ const q = (await p.evaluate(() => window.__asks || []))[0] || "";
  if (/Task: Trunk between two switches\./.test(q) && /Switch name: SW-LOBBY-1/.test(q) && /VLANs: 10 Staff, 20 Guest/.test(q) && /no experience/.test(q) && /## Step 1/.test(q)) ok("Claude gets the job, the details typed, the beginner level and the step layout to answer in"); else bad("prompt: " + q.slice(0, 300)); }
// 5 Dec 2026, "not accurate": Claude gets the device's facts and Talio's own commands for the job even when the
// device name was typed, the rules to keep every detail and finish the whole job, and the most careful model.
{ const q = (await p.evaluate(() => window.__asks || []))[0] || "", tier = (await p.evaluate(() => window.__tiers || []))[0];
  if (/Command family: Cisco IOS/.test(q) && /Talio's own command builder/.test(q) && /switchport mode trunk/.test(q) && /Never leave one out/.test(q) && /whole task/.test(q) && tier === "complex") ok("Claude gets the device facts, Talio's trunk commands as a reference, the accuracy rules and the complex model"); else bad(`grounding ${tier} ` + q.slice(0, 400)); }
{ const secs = await p.locator("#ncfAiOut section").count(), steps = await p.locator('#ncfAiOut section input[type="checkbox"]').count(), boxes = await p.locator('#ncfAiOut [data-send="main"]').count();
  if (secs === 5 && steps === 2 && boxes === 4) ok("the answer is laid out: 5 sections, 2 numbered steps to tick, each command box with Send to console"); else bad(`layout ${secs} ${steps} ${boxes}`); }
if (/Name the switch/.test(await p.locator("#ncfAiOut").innerText()) && !(await p.locator("#ncfAiOut").innerText()).includes("##")) ok("headings show as titles, not as Markdown signs"); else bad("markdown shown raw");
await p.evaluate(() => { window.__sentTo = []; });
await p.locator('#ncfAiOut [data-send="main"]').nth(1).click(); await W(p, 200);
if (/Connect a console cable session first/.test(await p.locator("#ncfNote").innerText().catch(() => ""))) ok("Send to console on one step says to connect the cable first when no console is open"); else bad("send note");
await p.locator('#ncfAiOut section input[type="checkbox"]').first().check(); await W(p, 100);
if (await p.locator('#ncfAiOut section input[type="checkbox"]').first().isChecked()) ok("a step can be ticked as done"); else bad("tick");
if (await p.locator("#ncfAiCopyAll").count()) ok("Copy all commands is offered"); else bad("copy all");
await p.screenshot({ path: "/tmp/ncai-answer.png" });
await p.fill("#ncfAiFollow", "% Invalid input detected at '^' marker."); await p.click("#ncfAiAsk"); await W(p, 600);
{ const q = (await p.evaluate(() => window.__asks || []))[1] || "", t = await p.locator('[data-follow="0"]').innerText().catch(() => "");
  if (/Invalid input detected/.test(q) && /hostname SW-LOBBY-1/.test(q) && /The VLAN name has a space/.test(t) && await p.locator('[data-send="f0"]').count() === 1) ok("pasting an error asks Claude with the earlier answer, and the reply has its own command box"); else bad("follow-up " + t.slice(0, 120)); }

console.log("\nWithout AI");
const q = await open(false);
await q.click("#ncfAiDev"); await W(q, 300); await q.fill("#ncfDevQ", "C9300-24P"); await W(q, 300);
await q.locator("#ncfDevList [data-dev]").first().click(); await W(q, 200);
await q.click("#ncfAiGo"); await W(q, 400);
{ const t = await q.locator("#ncfAiOut").innerText(), steps = await q.locator('#ncfAiOut section input[type="checkbox"]').count();
  if (steps >= 4 && /vlan 10/i.test(t) && /Talio's own builder/.test(t)) ok(`a Cisco device without AI still gets ${steps} steps of Talio's own commands`); else bad("offline: " + t.slice(0, 200)); }
await q.screenshot({ path: "/tmp/ncai-offline.png" });
await b.close();
console.log(errors.length ? `\nFAIL ${errors.length}` : "\nPASS"); process.exit(errors.length ? 1 : 0);
