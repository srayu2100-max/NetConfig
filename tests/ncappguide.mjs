// Ask AI about NetConfig itself (owner, 24 Dec 2026: "AI can ask everything in my app, how to use", "make it scan, advise
// how to use app and feature"): the floating button opens a chat over the page. Scan and the guide search work without an
// AI; with one, the answer is grounded in the app's own guide, and its buttons open the places.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const open = async (init = "", lang = "en") => { const p = await (await b.newContext({ viewport: { width: 1400, height: 880 } })).newPage(); p.setDefaultTimeout(5000);
  await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";localStorage.setItem("netconfig.lang","${lang}");${init}` + fs.readFileSync(DIR + "/mock.js", "utf8"));
  p.on("pageerror", e => bad("pageerror: " + e.message)); await p.goto(APP); await p.waitForTimeout(1500); await p.click("#ncfAskFloat"); return p; };
const ask = async (p, q) => { await p.fill("#ncfHelpAsk", q); await p.press("#ncfHelpAsk", "Enter"); await p.waitForTimeout(250); return p.locator("[data-helpanswer]").last(); };

console.log("\nWithout an AI");
{ const p = await open();
  await p.click("#ncfScan"); await p.waitForTimeout(200); const fixes = await p.locator("[data-fix]").evaluateAll(es => es.map(e => e.dataset.fix)), tries = await p.locator("[data-try]").count();
  if (fixes.join() === "vault,new,devices,set:ai" && tries === 3 && /How: Open Vault/.test(await p.locator('[data-fix="vault"]').innerText())) ok("Scan finds what isn't set up, says how, and shows 3 features to try"); else bad(`scan ${fixes} ${tries}`);
  if (!(await p.locator("[data-plan]").count())) ok("no AI advice button without an AI"); else bad("plan shown");
  await p.locator('[data-fix="devices"] [data-goto]').click(); await p.waitForTimeout(200);
  if (await p.locator('#ncfRail [data-rib="devices"][aria-current]').count() && await p.locator("#ncfHelper").isVisible()) ok("its button opens Devices, and the steps stay on the screen"); else bad("open devices");
  const a = await ask(p, "how to backup config every night"); if (/Scheduled backups/.test(await a.innerText()) && await a.locator('[data-goto="backups"]').count() && await a.locator('[data-goto="set:ai"]').count()) ok("a question finds the guide's steps, and the way to set up the AI"); else bad("search " + await a.innerText());
  if (/Nothing in the guide matches/.test(await (await ask(p, "zzzqq")).innerText())) ok("a question with no match says so"); else bad("no match");
  await p.click('#ncfHelper [aria-label="Close Ask AI"]'); await p.click("#ncfAskFloat"); if (await p.locator("[data-helpanswer]").count() === 3) ok("closing the window keeps the chat"); else bad("chat lost"); await p.context().close(); }

console.log("\nWith an AI");
{ const p = await open(`window.__SAMPLE=async(q,o)=>{(window.__asks=window.__asks||[]).push(q);const m=q.match(/The user asks: go (\\S+)/);const t=m?"Go.\\nOPEN: "+m[1]+", nowhere":"Use it.\\n\\n1. Open **Vault**.\\n2. Press \`Save\`.\\nOPEN: vault, t:ipscan";o&&o.onText&&o.onText({text:t});return{text:t}};`);
  const a = await ask(p, "how save password"), txt = await a.innerText(); const gos = await a.locator("[data-goto]").evaluateAll(es => es.map(e => e.dataset.goto));
  if (!/OPEN|\*\*/.test(txt) && gos.join() === "vault,t:ipscan") ok("the answer is laid out, with buttons in place of the OPEN line"); else bad(txt + gos);
  const q = await p.evaluate(() => window.__asks[0]); if (/\[t:sched\]/.test(q) && /\[t:poe\] PoE budget/.test(q) && /never invent/.test(q) && /Page open now: Home/.test(q) && /Vault: not set up/.test(q)) ok("the AI gets every place and tool, the page in front and how NetConfig is set up"); else bad("prompt");
  if (!q.includes("uid-admin") && !/password: /i.test(q)) ok("no account or password in what the AI gets"); else bad("private");
  const codes = [...new Set([...q.matchAll(/^- \[([^\]]+)\]/gm)].map(m => m[1]))], dead = [];
  for (const g of codes) { if (!(await p.locator("#ncfHelper").count())) { await p.keyboard.press("Escape"); await p.waitForTimeout(60); await p.click("#ncfAskFloat"); }
    const x = await ask(p, `go ${g}`), btn = x.locator("[data-goto]"); if (await btn.count() !== 1) { dead.push(g + " (no button)"); continue; }
    const snap = () => p.evaluate(() => document.querySelector("#netConfig").innerText.replace(/Open \d\d:\d\d:\d\d/, "") + [...document.querySelectorAll("[role=dialog]")].map(e => e.getAttribute("aria-label")).join() + (document.activeElement || {}).id);
    const was = await snap(); await btn.click(); await p.waitForTimeout(200); if (await snap() === was) dead.push(g); }
  if (!dead.length) ok(`all ${codes.length} places of the guide open`); else bad("dead: " + dead); await p.context().close(); }

console.log("\nIn the chosen language");
{ const p = await open("", "la"); await p.click("#ncfScan"); await p.waitForTimeout(300);
  const t = (await p.locator("#ncfHelper").innerText()).replace(/NetConfig|Vault|NetBox|Nautobot|SSH|Telnet|SFTP|FTP|RDP|VNC|Claude|Gemini|ChatGPT|API key|API|HashiCorp|CyberArk|Azure|1Password|ServiceNow|Jira|Ollama|Local MCP server|IP|AI|VLAN|USB|Slack|Teams|Telegram|Discord|LINE|ntfy/g, ""), left = t.match(/[A-Za-z]{3,}[A-Za-z ]*/g) || [];
  if (!left.length) ok("the window and the scan are all in Lao"); else bad("English left: " + left.join(" | "));
  const a = await ask(p, "ລະຫັດຜ່ານ"); if (await a.locator('[data-goto="vault"]').count()) ok("a Lao question finds the Vault"); else bad("lao search " + await a.innerText()); await p.context().close(); }
await b.close(); console.log(errors.length ? `\nFAIL ncappguide (${errors.length})` : "\nPASS ncappguide"); process.exit(errors.length ? 1 : 0);
