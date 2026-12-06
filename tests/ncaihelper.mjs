// NetConfig › Setup helper, the switch setup helper (owner, 4 Dec 2026: "not look good … not useful … help the IT with
// no work experience configure network switches of all brands"). Job buttons in plain words, the details you know, and
// the steps from NetConfig's own config builder, each step's commands with Copy and Send to console. 1.0: no AI and no
// Claude on the page (the desktop app has no sign-in and no paid service).
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME });
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1600, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
const W = (ms = 300) => p.waitForTimeout(ms);
await p.goto(APP); await W(2500);
await p.click('[data-rib="more"]'); await p.click('#ncfMore [data-rib="ai"]'); await W(400);

{ const n = await p.locator("#ncfAiQuick [data-task]").count(), on = await p.locator('#ncfAiQuick [aria-pressed="true"]').innerText();
  if (n >= 8 && /Set up a new switch/.test(on)) ok(`${n} jobs in plain words, "Set up a new switch" chosen first`); else bad(`quick ${n} ${on}`); }
await p.click('#ncfAiQuick [data-task="Trunk between two switches"]'); await W(150);
if (await p.inputValue("#ncfAiTask") === "Trunk between two switches") ok("a job button chooses the same job in the full list"); else bad("quick → select");
await p.click("#ncfAiDev"); await W(300); await p.fill("#ncfDevQ", "C9300-24P"); await W(300);
await p.locator("#ncfDevList [data-dev]").first().click(); await W(200);
await p.click("#ncfAiDetails"); await W(150);
await p.fill('[data-field="hostname"]', "SW-LOBBY-1"); await p.fill('[data-field="vlans"]', "10 Staff, 20 Guest, 30 POS");
await p.click("#ncfAiGo"); await W(400);
{ const t = await p.locator("#ncfAiOut").innerText(), steps = await p.locator('#ncfAiOut section input[type="checkbox"]').count(), boxes = await p.locator('#ncfAiOut [data-send="main"]').count();
  if (steps >= 2 && boxes === steps && /switchport mode trunk/.test(t) && /NetConfig's own builder/.test(t)) ok(`a Cisco trunk job gets ${steps} numbered steps of NetConfig's own commands, each with Send to console`); else bad(`steps ${steps} ${boxes}: ` + t.slice(0, 200));
  if (/30/.test(t) && !t.includes("##")) ok("the VLANs typed are used, and headings show as titles, not as Markdown signs"); else bad("details or markdown"); }
await p.locator('#ncfAiOut [data-send="main"]').first().click(); await W(200);
if (/Connect a console cable session first/.test(await p.locator("#ncfNote").innerText().catch(() => ""))) ok("Send to console says to connect the cable first when no console is open"); else bad("send note");
await p.locator('#ncfAiOut section input[type="checkbox"]').first().check(); await W(100);
if (await p.locator('#ncfAiOut section input[type="checkbox"]').first().isChecked()) ok("a step can be ticked as done"); else bad("tick");
if (await p.locator("#ncfAiCopyAll").count()) ok("Copy all commands is offered"); else bad("copy all");
await p.screenshot({ path: "/tmp/ncai-steps.png" });
// A device NetConfig has no commands for
await p.fill("#ncfAiDev", "Palo Alto Networks PA-410"); await p.click("#ncfAiGo"); await W(300);
if (await p.locator("#ncfAiNone").count() && !(await p.locator("#ncfAiOut section").count())) ok("a device without a builder says so and points to the Setup guide"); else bad("none");
{ const t = await p.locator("#ncfAi").innerText(), title = await p.locator('[role="dialog"]').first().innerText().catch(() => "");
  if (!/Claude|\bAI\b|hotel/i.test(t) && !/Claude|\(AI\)/.test(title)) ok("no Claude, AI or hotel words on the page"); else bad("leftover words"); }
await b.close();
console.log(errors.length ? `\nFAIL ${errors.length}` : "\nPASS"); process.exit(errors.length ? 1 : 0);
