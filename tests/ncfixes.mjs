// The fixes after the click-through test (owner, 6 Dec 2026: "Please help me fix"): the box at the top runs ping and
// subnet and doesn't open an SSH tab for a plain word, the speed test has no "This app" server, a /31 has no broadcast,
// Help describes the desktop app, and the Common ports list has each port once.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1500, height: 920 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)|cloudflare\.com/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(APP); await p.waitForTimeout(2500);
const W = (ms = 300) => p.waitForTimeout(ms);
const tabs = () => p.locator("#ncfTabs [role=tab], [role=tablist] [role=tab]").allInnerTexts().catch(() => []);
const box = async (v) => { await p.fill("#ncfQuick", v); await p.press("#ncfQuick", "Enter"); await W(600); };

await box("ping 10.99.0.1");
if (await p.locator("#ncfCheck").isVisible() && /10\.99\.0\.1/.test(await p.locator("#ncfCheck").innerText() + await p.locator('#ncfCheck [aria-label="Target"]').inputValue())) ok("ping 10.99.0.1 in the box opens Check a host with that target");
else bad("ping: " + (await p.locator("#ncfCheck").innerText().catch(() => "no Check a host")).slice(0, 200));
await box("subnet 192.168.1.130/26");
if (/192\.168\.1\.128\/26/.test(await p.locator("#ncfSubnet").innerText().catch(() => ""))) ok("subnet 192.168.1.130/26 opens the Subnet calculator with it worked out"); else bad("subnet: " + await p.locator("#ncfSubnet").innerText().catch(() => "none"));
await box("10.0.0.1/31");
if (/none \(\/31/.test(await p.locator("#ncfSubnet").innerText())) ok("a bare 10.0.0.1/31 opens the calculator, and a /31 has no broadcast address"); else bad("/31: " + await p.locator("#ncfSubnet").innerText());
const before = (await p.locator("[data-term]").count());
await box("zzzz");
if ((await p.locator("[data-term]").count()) === before && /Nothing matches "zzzz"/.test(await p.locator("#netConfig").innerText())) ok("a plain word that matches nothing doesn't open an SSH tab, and says what to type");
else bad("zzzz opened a session or said nothing");
await box("telnet 10.99.0.9 2323");
if (await p.locator('[data-term="10.99.0.9"]').count() && /10\.99\.0\.9:2323/.test(await p.locator('[data-term="10.99.0.9"]').innerText())) ok("telnet 10.99.0.9 2323 (port after a space) opens Telnet on that port"); else bad("telnet with a port: " + await tabs());

await p.click('[data-rib="settings"]'); await p.click('[data-setpart="help"]'); await W(300);
const help = await p.locator("#ncfHelp").innerText();
if (!/web page can't|Chrome or Edge/.test(help) && /What NetConfig does/.test(help) && /ping 10\.0\.0\.1/.test(help)) ok("Help describes the desktop app and the box at the top, not a web page"); else bad("help: " + help.slice(0, 300));
// About is on the same page as Help (owner, 23 and 24 Dec 2026).
{ await p.click('[data-setpart="about"]'); await W(150); const about = await p.locator("#ncfSettingsPage #ncfAbout").innerText();
  if (/Version \d/.test(about) && /Founder/.test(about) && !(await p.locator("[data-about]").count())) ok("the same page has About: the version and the founder, with no About button of its own"); else bad("about: " + about);
  await p.click("#aboutCredits summary"); await W(150); if (await p.locator("#aboutCreditList").isVisible()) ok("and the credits"); else bad("credits");
  await p.click('[data-about-text="THIRD-PARTY-NOTICES.txt"]'); await W(400); const n = await p.locator("#aboutText").innerText(); await p.click('[data-about-text="LICENSE.txt"]'); await W(400); const l = await p.locator("#aboutText").innerText();
  if (/^ssh2 \d/m.test(n) && /@novnc\/novnc/.test(n) && /All rights reserved/.test(l)) ok("About opens NetConfig's licence and the open-source licence texts"); else bad("licence texts: " + n.slice(0, 80) + " | " + l.slice(0, 80)); }

await p.click('[data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-tool="wifi"]'); await W(500);
const opts = await p.locator("#ncfWifiServer option").allInnerTexts();
if (!opts.some(o => /This app/.test(o)) && !/This device reports/.test(await p.locator("#ncfWifi").innerText())) ok("the speed test has no \"This app\" server (it measured the disk) and no \"This device reports 4G\" guess"); else bad("speed servers: " + opts.join(" | "));

await p.click('[data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-group="ref"]'); await p.click('#ncfToolbox [data-tool="ports"]'); await W(400);
const ports = await p.locator("body").innerText();
if ((ports.match(/^8080\t/gm) || []).length === 1) ok("Common ports lists 8080 once"); else bad("8080 listed " + (ports.match(/^8080\t/gm) || []).length + " times");

await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nOK — the fixes from the click-through test");
process.exit(errors.length ? 1 : 0);
