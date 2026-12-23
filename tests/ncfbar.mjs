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
const PLACES = ["home", "sessions", "devices", "backups", "tools", "wifian", "servers", "ai", "guide", "settings", "help", "exit"];
for (const [w, h, label] of [[1600, 900, "wide"], [1100, 800, "narrow"], [820, 700, "small"]]) { await p.setViewportSize({ width: w, height: h }); await W(500);
  const s = await state();
  if (!s.page && !s.toolbar && s.exit && PLACES.join() === s.inRail.join()) ok(`${label} (${w}×${h}): the whole menu and Exit are on screen, no sideways scroll`); else bad(`${label}: ${JSON.stringify(s)}`); }
await p.setViewportSize({ width: 1600, height: 900 }); await W(400);
{ await p.click('#ncfRail [data-rib="guide"]'); await W(400); const g = await p.locator("#ncfGuide").isVisible(); await p.click('#ncfRail [data-rib="ai"]'); await W(400); const a = await p.locator("#ncfAi").isVisible(); await p.keyboard.press("Escape"); await W(200);
  if (g && a) ok("Setup guide and AI Config open from the menu"); else bad(`guide ${g} ai ${a}`); }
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
  const rest = await p.locator("#ncfRestTools [data-tool]").evaluateAll(es => es.map(e => e.dataset.tool)), all = [...top, ...rest];
  // The count comes from the All tools chip, so a new tool doesn't break this check (33 with the packet listener tools).
  const count = +((await p.locator('#ncfToolbox [data-group="all"]').innerText()).match(/\d+/) || [0])[0];
  if (count >= 33 && all.length === count && new Set(all).size === count && !rest.some(k => top.includes(k)) && !all.includes("wifian")) ok(`the front page lists all ${count} tools once: the six most used, then the rest (one Wi-Fi and LAN card, not two)`); else bad("front " + count + " " + all);
  if (await p.locator("#ncfToolbox [data-tool] svg").count() >= count) ok("every tool card has an icon"); else bad("icons");
  const chips = await p.locator("#ncfToolbox [data-group]").evaluateAll(es => es.map(e => e.dataset.group));
  if (chips.join() === "all,find,test,snmp,wifi,manage,dns,sec,plan,serve,ref") ok("category chips: All tools, Find devices, Test & monitor, SNMP, Wi-Fi, Manage devices, DNS & email, Security, Plan addresses, Servers, References"); else bad("chips " + chips);
  await p.fill("#ncfToolSearch", "heatmap"); await W(200); const hits = await p.locator("#ncfToolbox [data-tool]").evaluateAll(es => es.map(e => e.dataset.tool));
  if (hits.length === 1 && hits[0] === "heatmap") ok("search 'heatmap' leaves the Floor heatmap tool"); else bad("search " + hits);
  await p.press("#ncfToolSearch", "Enter"); await W(400);
  if (await p.locator("#ncfHeatmap").isVisible()) ok("Enter opens the first match in its own tab"); else bad("enter did not open");
  await p.click('#netConfig [data-rib="tools"]'); await W(300); await p.fill("#ncfToolSearch", ""); await p.click('#ncfToolbox [data-group="serve"]'); await W(200);
  const srv = await p.locator("#ncfToolbox [data-tool]").evaluateAll(es => es.map(e => e.dataset.tool));
  if (srv.join() === "tftp,files,syslog,dhcp,sntp,iperf,dns") ok("the Servers group lists TFTP, SFTP / SCP / HTTP, Syslog, DHCP, SNTP, iperf3 and DNS, by rank"); else bad("servers " + srv);
  await p.click('#ncfToolbox [data-tool="syslog"]'); await W(300);
  if (/run in the NetConfig desktop app/.test(await p.locator("#ncfNote").innerText().catch(() => ""))) ok("in a browser, a desktop-only server says it runs in the desktop app"); else bad("syslog note");
  await p.click('#ncfToolbox [data-group="all"]'); }
await b.close(); console.log(errors.length ? `\nFAIL ncfbar (${errors.length})` : "\nPASS ncfbar"); process.exit(errors.length ? 1 : 0);
