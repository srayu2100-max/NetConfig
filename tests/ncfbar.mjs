// NetConfig's menu and top bar (redesign, 6 Dec 2026), and the Tools page.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME });
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1600, height: 900 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
const W = (ms = 300) => p.waitForTimeout(ms);
await p.goto(APP); await W(2500);

// The redesign (owner, 6 Dec 2026): the toolbar became a menu on the left. At every width the whole menu and Exit
// stay on screen and the page never scrolls sideways. There is no More menu (owner, 23 Dec 2026).
const state = () => p.evaluate(() => { const rail = document.querySelector("#ncfRail"), vw = window.innerWidth, vh = window.innerHeight;
  const rect = (k) => { const e = rail.querySelector(`[data-rib="${k}"]`); return e ? e.getBoundingClientRect() : null; };
  return { inRail: [...rail.querySelectorAll("[data-rib]")].map(e => e.dataset.rib), page: document.documentElement.scrollWidth > vw + 1,
    exit: !!rect("exit") && rect("exit").bottom <= vh, toolbar: !!document.querySelector('#netConfig [role="toolbar"]') }; });
const PLACES = ["home", "sessions", "devices", "backups", "tools", "wifian", "servers", "ai", "settings", "exit"];
for (const [w, h, label] of [[1600, 900, "wide"], [1100, 800, "narrow"], [820, 700, "small"]]) { await p.setViewportSize({ width: w, height: h }); await W(500);
  const s = await state();
  if (!s.page && !s.toolbar && s.exit && PLACES.join() === s.inRail.join()) ok(`${label} (${w}×${h}): the whole menu and Exit are on screen, no sideways scroll`); else bad(`${label}: ${JSON.stringify(s)}`); }
await p.setViewportSize({ width: 1600, height: 900 }); await W(400);
// The menu always answers (owner, 24 Dec 2026: "side menu button not working"): the Settings, Help and AI Config windows
// covered it. They are pages now; the Import window leaves the menu free. Pressed with the mouse where each button is drawn.
{ const at = async (k) => { const r = await p.locator(`#ncfRail [data-rib="${k}"]`).boundingBox(); await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await W(250); };
  const now = () => p.evaluate(() => [...document.querySelectorAll('#ncfRail [aria-pressed="true"]')].map(e => e.dataset.rib).join());
  const go = ["home", "devices", "backups", "tools", "wifian", "servers", "ai", "settings"], wrong = [], imp = async () => { await p.click('[data-setpart="data"]'); await p.click("#ncfImport"); await W(250); };
  for (const k of go) { await at(k); if (await now() !== k) wrong.push(`${k}: ${await now()}`); }
  for (const k of go) { await at("settings"); await imp(); if (!(await p.locator("#ncfModal").count())) wrong.push("import did not open"); await at(k); if (await now() !== k || await p.locator("#ncfModal").count()) wrong.push(`${k} from import: ${await now()}`); }
  if (!wrong.length) ok("every place in the menu opens, also while the Import window is open, and only that place is marked"); else bad("menu: " + wrong.join(" | "));
  await p.setViewportSize({ width: 900, height: 600 }); await at("settings"); await imp(); const clear = await p.evaluate(() => document.querySelector("#ncfModal > div").getBoundingClientRect().left >= document.querySelector("#ncfRail").getBoundingClientRect().right);
  if (clear) ok("in the smallest window the Import window keeps clear of the menu"); else bad("import over the menu"); await p.keyboard.press("Escape"); await p.setViewportSize({ width: 1600, height: 900 }); await W(200); }
// Settings and Help on one page (owner, 24 Dec 2026: "merge Help & setting together").
{ await p.click('#ncfRail [data-rib="settings"]'); const seen = {}; for (const [k, id] of [["general", "#ncfLang"], ["terminal", "#ncfSetTimes"], ["ai", "#ncfAiKey"], ["data", "#ncfData"], ["help", "#ncfHelp"], ["about", "#ncfAbout"]]) { await p.click(`[data-setpart="${k}"]`); await W(120); seen[k] = await p.locator(id).isVisible(); }
  if (Object.values(seen).every(Boolean) && await p.locator('#ncfRail [data-rib="help"]').count() === 0) ok("Settings & Help is one page: General, Terminal, AI, Your data, Help and About"); else bad("settings page " + JSON.stringify(seen)); }
{ await p.click('#ncfRail [data-rib="ai"]'); await W(300); const a = await p.locator("#ncfAi").isVisible(); await p.click('[data-aiview="guide"]'); await W(200); const g = await p.locator("#ncfGuide").isVisible();
  if (g && a && !(await p.locator("#ncfModal").count())) ok("Set up with AI is one page with the jobs and the Setup guide"); else bad(`guide ${g} ai ${a}`); }
{ const find = async (w) => { await p.fill("#ncfQuick", w); await W(200); const t = (await p.locator("#ncfFind [role=option]").allInnerTexts()).join("|"); await p.fill("#ncfQuick", ""); return t; };
  if (!/builder/i.test(await find("config")) && /Run on many/.test(await find("run on many")) && /Export sessions/.test(await find("export")) && /Vault/.test(await find("vault")) && /New workspace/.test(await find("workspaces"))) ok("the box at the top still finds Run on many, Export sessions, Vault and New workspace, and no Config builder"); else bad("find " + await find("config")); }
// Games are gone, and IP plan and IP Scanner are in Tools (owner, 28 Nov 2026: "Remove Game", "IP Plan IPScanner move it into Tools").
{ if (!/Games/.test(await p.locator("#netConfig").innerText())) ok("there are no Games in NetConfig"); else bad("Games still there");
  const r = (await state()).inRail; if (!r.includes("ipam") && !r.includes("ipscan")) ok("IP plan and IP Scanner are not in the menu"); else bad("still in the menu");
  for (const [k, id, name] of [["ipam", "#ncfIpam", "IP plan"], ["ipscan", "#ncfIpScan", "IP Scanner"]]) { await p.click('#netConfig [data-rib="tools"]'); await W(300); await p.click(`#ncfToolbox [data-tool="${k}"]`); await W(400);
    if (await p.locator(id).isVisible() && !(await p.locator("#ncfToolbox").isVisible())) ok(`Tools › ${name} opens ${name} in a tab`); else bad(`Tools › ${name} did not open`); } }
// The box at the top (redesign): a word finds a tool, Enter opens it; Ctrl+K puts the cursor there.
{ await p.click("#ncfHome").catch(() => {}); await p.keyboard.press("Control+k"); await W(150);
  if (await p.evaluate(() => document.activeElement && document.activeElement.id === "ncfQuick")) ok("Ctrl+K puts the cursor in the connect/search box"); else bad("ctrl k");
  await p.keyboard.type("subnet"); await W(200); const hits = await p.locator("#ncfFind [role=option]").allInnerTexts();
  await p.keyboard.press("Enter"); await W(400);
  if (hits.some(h => /Subnet calculator/.test(h)) && await p.locator('[data-tabk="subnet"]').count()) ok("typing 'subnet' lists the Subnet calculator, and Enter opens it"); else bad("find " + hits); }
// The Tools page (owner, 6 Dec 2026, "do it all"): a tab with search, the six most used, and five groups.
{ await p.click('#netConfig [data-rib="tools"]'); await W(400);
  const top = await p.locator("#ncfTopTools [data-tool]").evaluateAll(es => es.map(e => e.dataset.tool));
  if (top.join() === "ipscan,check,find,subnet,tftp,ipam") ok("Tools › Most used: IP Scanner, Check a host, Find a device, Subnet calculator, TFTP server, IP plan"); else bad("most used " + top);
  // Tools redesign (owner, 20 Dec 2026): every tool once on the front page, each card with its icon, and five group chips.
  // More tools (24 Dec 2026): the seldom used ones are folded until asked for.
  if (!(await p.locator('#ncfRestTools [data-tool="ports"]').count()) && /Show 6 more tools/.test(await p.locator("#ncfMoreTools").innerText())) ok("More tools is folded: Show 6 more tools"); else bad("more tools"); await p.click("#ncfMoreTools"); await W(200);
  if (await p.locator("#ncfToolbox").getByText("New", { exact: true }).count() <= 3) ok("New marks only what is new"); else bad("New badges");
  const rest = await p.locator("#ncfRestTools [data-tool]").evaluateAll(es => es.map(e => e.dataset.tool)), all = [...top, ...rest];
  // The count comes from the All tools chip, so a new tool doesn't break this check (33 with the packet listener tools).
  const count = +((await p.locator('#ncfToolbox [data-group="all"]').innerText()).match(/\d+/) || [0])[0];
  if (count >= 33 && all.length === count && new Set(all).size === count && !rest.some(k => top.includes(k)) && !all.includes("wifian")) ok(`the front page lists all ${count} tools once: the six most used, then the rest (one Wi-Fi and LAN card, not two)`); else bad("front " + count + " " + all);
  if (await p.locator("#ncfToolbox [data-tool] svg").count() >= count) ok("every tool card has an icon"); else bad("icons");
  const chips = await p.locator("#ncfToolbox [data-group]").evaluateAll(es => es.map(e => e.dataset.group));
  if (chips.join() === "all,find,test,snmp,wifi,manage,dns,sec,plan,serve,ref") ok("category chips: All tools, Find devices, Test & monitor, SNMP, Wi-Fi, Manage devices, DNS & email, Security, Plan addresses, Servers, More tools"); else bad("chips " + chips);
  await p.fill("#ncfToolSearch", "heatmap"); await W(200); const hits = await p.locator("#ncfToolbox [data-tool]").evaluateAll(es => es.map(e => e.dataset.tool));
  if (hits.length === 1 && hits[0] === "heatmap") ok("search 'heatmap' leaves the Floor heatmap tool"); else bad("search " + hits);
  await p.press("#ncfToolSearch", "Enter"); await W(400);
  if (await p.locator("#ncfHeatmap").isVisible()) ok("Enter opens the first match in its own tab"); else bad("enter did not open");
  await p.click('#netConfig [data-rib="tools"]'); await W(300); await p.fill("#ncfToolSearch", ""); await p.click('#ncfToolbox [data-group="serve"]'); await W(200);
  const srv = await p.locator("#ncfToolbox [data-tool]").evaluateAll(es => es.map(e => e.dataset.tool));
  if (srv.join() === "tftp,files,syslog,dhcp,iperf") ok("the Servers group lists TFTP, SFTP / SCP / HTTP, Syslog, DHCP and iperf3, by rank"); else bad("servers " + srv);
  await p.click('#ncfToolbox [data-tool="syslog"]'); await W(300);
  if (/run in the NetConfig desktop app/.test(await p.locator("#ncfNote").innerText().catch(() => ""))) ok("in a browser, a desktop-only server says it runs in the desktop app"); else bad("syslog note");
  await p.click('#ncfToolbox [data-group="all"]'); }
// The floating Ask AI button (owner, 24 Dec 2026: "make it floating and can move location").
{ const C = "#ncfAskFloat", box = () => p.locator(C).boundingBox(); await p.click('#ncfRail [data-rib="home"]'); await W(200); const a = await box();
  await p.mouse.move(a.x + 30, a.y + 15); await p.mouse.down(); await p.mouse.move(a.x - 200, a.y - 200, { steps: 4 }); await p.mouse.move(a.x - 370, a.y - 385, { steps: 4 }); await p.mouse.up(); await p.mouse.move(5, 5); await W(300); const c = await box();
  if (Math.abs(a.x - c.x - 400) < 2 && Math.abs(a.y - c.y - 400) < 2 && await p.locator(C).count()) ok("the Ask AI button moves where it is dragged, and dragging doesn't open anything"); else bad("drag " + JSON.stringify([a, c]));
  await p.setViewportSize({ width: 900, height: 600 }); await W(200); const s = await box(); if (s.x >= 0 && s.y >= 0 && s.x + s.width <= 900 && s.y + s.height <= 600) ok("it stays on screen in the smallest window"); else bad("off screen " + JSON.stringify(s)); await p.setViewportSize({ width: 1600, height: 900 }); await W(200);
  await p.reload(); await W(2500); const r = await box(), kept = await p.evaluate(() => JSON.parse(localStorage.getItem("netconfig.askfloat"))); if (Math.abs(r.x + r.width + kept.right - 1600) < 2 && Math.abs(r.x - c.x) < 2) ok("its place is kept after the app is opened again"); else bad("kept " + JSON.stringify([c, r, kept]));
  await p.click(C); await W(300); if (await p.locator("#ncfHelper").isVisible() && !(await p.locator(C).count())) ok("a click opens the Ask AI chat, in place of the button"); else bad("ask ai click"); }
await b.close(); console.log(errors.length ? `\nFAIL ncfbar (${errors.length})` : "\nPASS ncfbar"); process.exit(errors.length ? 1 : 0);
