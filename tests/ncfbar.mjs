// NetConfig's toolbar has no scroll bar (owner, 28 Nov 2026: "I don't like the move bar"): the tools that don't fit
// the window go into More, and come back when the window is wide again.
import { chromium } from "playwright"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME });
const p = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
const W = (ms = 300) => p.waitForTimeout(ms);
await p.goto("file://" + path.join(ROOT, "bundle.html")); await W(2500);
await p.evaluate(() => window.__enterSystem("secureoffice")); await W();
await p.click('#secureOffice [data-open="NetConfig"]'); await W(900);
const state = () => p.evaluate(() => { const bar = document.querySelector('#netConfig [role="toolbar"]'), mid = bar.children[2], vw = window.innerWidth;
  const inBar = [...bar.querySelectorAll("[data-rib]")].map(e => e.dataset.rib), rect = (k) => { const e = bar.querySelector(`[data-rib="${k}"]`); return e ? e.getBoundingClientRect() : null; };
  return { inBar, scroll: mid.scrollWidth > mid.clientWidth + 1, overflow: getComputedStyle(mid).overflowX, page: document.documentElement.scrollWidth > vw + 1, exit: rect("exit") && rect("exit").right <= vw, more: rect("more") && rect("more").right <= vw && rect("more").width > 10 }; });
// After the tools redesign (owner, 6 Dec 2026), with Broadcast and Snippets: 10 tools in the bar; TFTP/FTP and Tunneling are in Tools, Setup guide and Vault in More.
const TOOLS = ["session", "sessions", "split", "multi", "snippets", "devices", "backups", "builder", "ai", "tools"];
for (const [w, label] of [[1600, "wide"], [1100, "narrow"], [820, "small"]]) { await p.setViewportSize({ width: w, height: 900 }); await W(500);
  const s = await state(), shown = s.inBar.filter(k => !["more", "settings", "help", "exit", "about"].includes(k));
  if (!s.scroll && s.overflow === "hidden" && !s.page && s.exit && s.more) ok(`${label} (${w} px): no scroll bar, and More, Settings and Exit are all on screen (${shown.length} tools in the bar)`); else bad(`${label}: ${JSON.stringify(s)}`);
  await p.click('#netConfig [data-rib="more"]'); await W(250); const menu = await p.locator("#ncfMore [data-rib]").evaluateAll(es => es.map(e => e.dataset.rib)); await p.keyboard.press("Escape"); await W(150);
  if (await p.locator("#ncfMore").count()) { await p.mouse.click(5, 400); await W(150); }
  const all = [...shown, ...menu];
  if (TOOLS.every(k => shown.includes(k) || menu.includes(k)) && ["guide", "vault", "export"].every(k => menu.includes(k)) && !["tftp", "tunnel", "x"].some(k => shown.includes(k) || menu.includes(k))) ok(`${label}: every tool is either in the bar or in More (${menu.length} in More)`); else bad(`${label}: bar ${shown.join(",")} / more ${menu.join(",")} / ${all.length}`);
  if (w === 1600 && shown.length < 10) bad("wide: not all 10 tools in the bar: " + shown.length);
  if (w === 820) { if (shown.length < 10 && menu.length > 4) ok("small: the tools that don't fit are in More"); else bad("small: nothing moved to More");
    const k = menu[0]; await p.click('#netConfig [data-rib="more"]'); await W(200); await p.click(`#ncfMore [data-rib="${k}"]`); await W(400);
    if (!(await p.locator("#ncfMore").count())) ok(`small: a tool chosen from More (${k}) opens, and the menu closes`); else bad("menu stayed open"); await p.keyboard.press("Escape"); } }
await p.setViewportSize({ width: 1600, height: 900 }); await W(600);
{ const s = await state(); if (s.inBar.filter(k => !["more", "settings", "help", "exit", "about"].includes(k)).length === 10) ok("wide again: all 10 tools are back in the bar"); else bad("did not come back: " + s.inBar.join(",")); }
// Games are gone, and IP plan and IP Scanner are in Tools (owner, 28 Nov 2026: "Remove Game", "IP Plan IPScanner move it into Tools").
{ await p.click('#netConfig [data-rib="more"]'); await W(250); const menu = await p.locator("#ncfMore [data-rib]").evaluateAll(es => es.map(e => e.dataset.rib)); await p.keyboard.press("Escape"); await W(150); if (await p.locator("#ncfMore").count()) { await p.mouse.click(5, 400); await W(150); }
  if (!menu.includes("games") && !/Games/.test(await p.locator("#netConfig").innerText())) ok("there are no Games in NetConfig"); else bad("Games still there");
  const bar = (await state()).inBar; if (!bar.includes("ipam") && !bar.includes("ipscan")) ok("IP plan and IP Scanner are not in the toolbar"); else bad("still in the toolbar");
  for (const [k, id, name] of [["ipam", "#ncfIpam", "IP plan"], ["ipscan", "#ncfIpScan", "IP Scanner"]]) { await p.click('#netConfig [data-rib="tools"]'); await W(300); await p.click(`#ncfToolbox [data-tool="${k}"]`); await W(400);
    if (await p.locator(id).isVisible() && !(await p.locator("#ncfToolbox").isVisible())) ok(`Tools › ${name} opens ${name} in a tab`); else bad(`Tools › ${name} did not open`); } }
// The Tools page (owner, 6 Dec 2026, "do it all"): a tab with search, the six most used, and five groups.
{ await p.click('#netConfig [data-rib="tools"]'); await W(400);
  const top = await p.locator("#ncfTopTools [data-tool]").evaluateAll(es => es.map(e => e.dataset.tool));
  if (top.join() === "ipscan,check,find,subnet,tftp,ipam") ok("Tools › Most used: IP Scanner, Check a host, Find a device, Subnet calculator, TFTP server, IP plan"); else bad("most used " + top);
  const groups = await p.locator("#ncfToolbox [data-groupsec]").evaluateAll(es => es.map(e => e.dataset.groupsec));
  if (groups.join() === "find,test,plan,serve,ref") ok("five groups: Find devices, Test a connection, Plan addresses, Servers, Handy references"); else bad("groups " + groups);
  await p.fill("#ncfToolSearch", "heatmap"); await W(200); const hits = await p.locator("#ncfToolbox [data-tool]").evaluateAll(es => es.map(e => e.dataset.tool));
  if (hits.length === 1 && hits[0] === "wifian") ok("search 'heatmap' leaves the WiFi analyzer"); else bad("search " + hits);
  await p.press("#ncfToolSearch", "Enter"); await W(400);
  if (await p.locator("#ncfWifiAn").isVisible()) ok("Enter opens the first match in its own tab"); else bad("enter did not open");
  await p.click('#netConfig [data-rib="tools"]'); await W(300); await p.fill("#ncfToolSearch", ""); await p.click('#ncfToolbox [data-group="serve"]'); await W(200);
  const srv = await p.locator("#ncfToolbox [data-tool]").evaluateAll(es => es.map(e => e.dataset.tool));
  if (srv.join() === "tftp,syslog,dhcp,sntp,dns") ok("the Servers group lists TFTP, Syslog, DHCP, SNTP and DNS, by rank"); else bad("servers " + srv);
  await p.click('#ncfToolbox [data-tool="syslog"]'); await W(300);
  if (/run in the Talio Secure Office desktop app/.test(await p.locator("#ncfNote").innerText().catch(() => ""))) ok("in a browser, a desktop-only server says it runs in the desktop app"); else bad("syslog note");
  await p.click('#ncfToolbox [data-group="all"]'); }
await b.close(); console.log(errors.length ? `\nFAIL ncfbar (${errors.length})` : "\nPASS ncfbar"); process.exit(errors.length ? 1 : 0);
