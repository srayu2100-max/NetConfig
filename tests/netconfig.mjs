// NetConfig (owner, 16 Nov 2026): Secure Office › NetConfig (src/netconfig). Checks the sessions tree and a
// console session's terminal, devices, the IP plan with the hotel starter plan and next free address, config
// backups (a version only on change, and the differences), the config builder, the tools (subnet, VLSM, MAC
// vendor), the encrypted vault and the AI assistant with a stand-in for Claude.
import { chromium } from "playwright";
import fs from "fs";
import http from "http";
import path from "path";
import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const CHROME = process.env.CHROME || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8");
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": f.endsWith(".json") ? "application/json" : f.endsWith(".html") ? "text/html" : "application/octet-stream" }); fs.createReadStream(f).pipe(r); }).listen(0);
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: CHROME });
const p = await (await b.newContext({ viewport: { width: 1500, height: 920 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";window.__SAMPLE=async (input, o) => { window.__asked = input; const t = "1. Steps\\n\`\`\`\\nvlan 10\\n name STAFF\\n\`\`\`"; o && o.onText && o.onText({ text: t }); return { text: t }; };` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(`http://127.0.0.1:${srv.address().port}/bundle.html`); await p.waitForTimeout(2500);
await p.evaluate(() => window.__enterSystem("secureoffice")); await p.waitForTimeout(300);
if (await p.locator('#secureOffice [data-open="NetConfig"]').count()) ok("Secure Office lists NetConfig (in IT, beside NetCraft)"); else bad("no tile");
await p.click('#secureOffice [data-open="NetConfig"]'); await p.waitForTimeout(600);
if (await p.locator("#ncfHome").count()) ok("it opens on Home, with the sessions tree and the ribbon"); else bad("no home");
const W = (ms = 300) => p.waitForTimeout(ms);

console.log("\nVault");
await p.click('[data-rib="vault"]'); await W();
await p.fill("#ncfPass", "short"); await p.fill("#ncfPass2", "short"); await p.click("#ncfCreate"); await W(400);
if (/at least 10 characters/.test(await p.locator("#ncfVault").innerText())) ok("a short master password is refused"); else bad("short pass");
await p.fill("#ncfPass", "correct horse battery"); await p.fill("#ncfPass2", "correct horse battery"); await p.click("#ncfCreate"); await W(3000);
await p.fill('#ncfVault [aria-label="Name"]', "Core switches"); await p.fill('#ncfVault [aria-label="User"]', "netadmin"); await p.fill('#ncfVault [aria-label="Password"]', "S3cret!pass"); await p.click("#ncfAddCred"); await W(600);
const vault = await p.evaluate(() => [...window.__store.entries()].find(([k]) => k.endsWith("/ncvault")));
const raw = JSON.stringify(vault || "");
if (vault && !raw.includes("S3cret!pass") && !raw.includes("correct horse") && /"ct":/.test(raw)) ok("the vault keeps the password encrypted (no password or master password in the record)"); else bad("vault: " + raw.slice(0, 200));
await p.click('#ncfVault button:has-text("Lock")'); await W(); await p.fill("#ncfPass", "wrong password!!"); await p.click("#ncfUnlock"); await W(3000);
if (/isn't right/.test(await p.locator("#ncfVault").innerText())) ok("a wrong master password doesn't unlock it"); else bad("wrong pass");
await p.fill("#ncfPass", "correct horse battery"); await p.click("#ncfUnlock"); await W(3000);
if (await p.locator('#ncfCreds td:has-text("Core switches")').count()) ok("the right one unlocks it"); else bad("unlock");

console.log("\nSessions");
await p.click('[data-rib="s"]'); await W();
await p.fill('#ncfEdit [aria-label="Session name"]', "Core console"); await p.fill('#ncfEdit [aria-label="Folder"]', "Core"); await p.selectOption('#ncfEdit [aria-label="Password from the vault"]', { label: "Core switches (netadmin)" }); await p.click("#ncfSave"); await W(500);
await p.click('[data-rib="s"]'); await W(); await p.click('#ncfEdit label:has-text("SSH")'); await p.fill('#ncfEdit [aria-label="Session name"]', "Firewall SSH"); await p.fill('#ncfEdit [aria-label="Host or IP"]', "10.99.0.1"); await p.fill('#ncfEdit [aria-label="User"]', "admin"); await p.click("#ncfSave"); await W(500);
if (await p.locator('#ncfTree [data-session="Core console"]').count() && await p.locator('#ncfTree [data-session="Firewall SSH"]').count()) ok("sessions appear in the tree, by hotel and folder"); else bad("tree");
await p.click('#ncfTree [data-session="Core console"]'); await W(800);
const term = await p.locator('[data-term="Core console"] .xterm-rows').innerText().catch(() => "");
if (/console cable/.test(term) && await p.locator('[data-term="Core console"] [data-connect]').count()) ok("a console session opens a terminal with Connect and the baud rate"); else bad("terminal: " + term.slice(0, 120));
// A stand-in console cable: the switch prints a prompt and echoes what is typed.
await p.evaluate(() => { const sent = window.__serialSent = []; let push;
  const port = { open: async (o) => { window.__baud = o.baudRate; }, close: async () => {}, readable: new ReadableStream({ start(c) { push = c; c.enqueue(new TextEncoder().encode("\r\nCore-SW-01>")); } }),
    writable: new WritableStream({ write(chunk) { const t = new TextDecoder().decode(chunk); sent.push(t); push.enqueue(new TextEncoder().encode(t)); } }) };
  Object.defineProperty(navigator, "serial", { value: { requestPort: async () => port }, configurable: true }); });
await p.click('[data-term="Core console"] [data-connect]'); await W(800);
const scr = await p.locator('[data-term="Core console"] .xterm-rows').innerText().catch(() => "");
if (/connected at 9600 baud/.test(scr) && /Core-SW-01>/.test(scr) && await p.evaluate(() => window.__baud) === 9600) ok("Connect opens the cable at 9600 baud and shows the switch's prompt"); else bad("serial: " + scr.slice(-200));
await p.click('[data-term="Core console"] button:has-text("Type password")'); await W(500);
if ((await p.evaluate(() => window.__serialSent.join(""))).includes("S3cret!pass\r")) ok("Type password sends the vault password to the switch"); else bad("type password: " + await p.evaluate(() => JSON.stringify(window.__serialSent)));
await p.click('#ncfTree [data-session="Firewall SSH"]'); await W(800);
if (/ssh admin@10\.99\.0\.1/.test(await p.locator('[data-term="Firewall SSH"] .xterm-rows').innerText().catch(() => ""))) ok("an SSH session gives the command to run (ssh admin@10.99.0.1)"); else bad("ssh tab");

console.log("\nDevices and IP plan");
await p.click('[data-rib="devices"]'); await W(); await p.click("#ncfAddDevice"); await W();
await p.fill('#ncfEdit [aria-label="Name"]', "Core-SW-01"); await p.fill('#ncfEdit [aria-label="Management IP"]', "10.99.0.11"); await p.fill('#ncfEdit [aria-label="Model"]', "C9300-24P"); await p.click("#ncfSave"); await W(500);
if (await p.locator('#ncfDevices [data-device="Core-SW-01"]').innerText().then(t => /never/.test(t))) ok("a device is listed, with its last backup: never"); else bad("device");
await p.click('[data-rib="ipam"]'); await W(); await p.click("#ncfStarter"); await W(1500);
const pf = await p.locator("#ncfPrefixes tbody tr").count();
if (pf === 9) ok("Start from the hotel plan adds 9 VLANs with their subnets"); else bad("prefixes: " + pf);
await p.locator('#ncfPrefixes tr[data-prefix="10.10.0.0/24"] button:has-text("Find")').click(); await W();
if ((await p.locator('#ncfPrefixes tr[data-prefix="10.10.0.0/24"]').innerText()).includes("10.10.0.2")) ok("Next free in 10.10.0.0/24 is 10.10.0.2 (the gateway has .1)"); else bad("next free");

console.log("\nBackups");
await p.click('[data-rib="backups"]'); await W();
await p.selectOption('#ncfBackups [aria-label="Device"]', { index: 1 }); await W();
const cfg1 = "hostname Core-SW-01\n! Last configuration change at 10:00\nvlan 10\n name STAFF\ninterface Gi1/0/1\n switchport access vlan 10\n";
await p.fill("#ncfConfig", cfg1); await p.click("#ncfKeep"); await W(500);
await p.fill("#ncfConfig", cfg1.replace("10:00", "11:00")); await p.click("#ncfKeep"); await W(500);
if (/No change since/.test(await p.locator("#ncfNote").innerText())) ok("the same config again (only the clock line differs) keeps no new version"); else bad("dedupe: " + await p.locator("#ncfNote").innerText());
await p.fill("#ncfConfig", cfg1.replace("access vlan 10", "access vlan 20")); await p.click("#ncfKeep"); await W(800);
const df = await p.locator("#ncfDiff").innerText().catch(() => "");
if (/- +switchport access vlan 10/.test(df) && /\+ +switchport access vlan 20/.test(df)) ok("a changed config is kept, and What changed shows the line taken out and the line put in"); else bad("diff: " + df);

console.log("\nConfig builder, tools, AI");
await p.click('[data-rib="builder"]'); await W(); await p.selectOption("#ncfTask", "trunk"); await p.fill('#ncfBuilder [aria-label="Port"]', "Gi1/0/48"); await W();
const out = await p.locator("#ncfOut").innerText();
if (/interface Gi1\/0\/48/.test(out) && /switchport trunk allowed vlan 10,20,30,40,50,60,70,80,99/.test(out)) ok("Cisco trunk: allowed VLANs come from the hotel's IP plan"); else bad("builder: " + out);
await p.selectOption("#ncfVendor", "mikrotik"); await p.selectOption("#ncfTask", "dhcp"); await W();
if (/\/ip dhcp-server network add address=10\.10\.0\.0\/24 gateway=10\.10\.0\.1/.test(await p.locator("#ncfOut").innerText())) ok("MikroTik DHCP pool uses the VLAN's subnet and gateway"); else bad("mikrotik: " + await p.locator("#ncfOut").innerText());
await p.click('[data-rib="tools"]'); await W(); await p.fill("#ncfCidr", "192.168.10.77 255.255.255.192"); await W();
const sub = await p.locator("#ncfSubnet").innerText();
if (/192\.168\.10\.64\/26/.test(sub) && /192\.168\.10\.127/.test(sub) && /62/.test(sub)) ok("subnet calculator: 192.168.10.77/26 → network .64, broadcast .127, 62 hosts"); else bad("subnet: " + sub);
if (/Guest Wi-Fi.*10\.0\.0\.0\/22/s.test(await p.locator("#ncfVlsm").innerText())) ok("VLSM puts the largest network first (Guest Wi-Fi, 600 hosts → /22)"); else bad("vlsm");
await p.fill("#ncfMac", "00:00:0C:12:34:56"); await p.click("#ncfMacGo"); await W(1500);
if (/cisco/i.test(await p.locator("#ncfMacOut").innerText())) ok("MAC vendor: 00:00:0C is Cisco"); else bad("mac: " + await p.locator("#ncfMacOut").innerText().catch(() => ""));
await p.click('[data-rib="builder"]'); await W(); await p.selectOption("#ncfVendor", "ios"); await p.selectOption("#ncfTask", "vlans"); await p.click('#ncfBuilder button:has-text("Send to console")'); await W(500);
if ((await p.evaluate(() => window.__serialSent.join(""))).includes("vlan 10\r name STAFF")) ok("Send to console types the built config into the connected switch"); else bad("send to console: " + await p.locator("#ncfNote").innerText().catch(() => ""));
await p.click('[data-rib="ai"]'); await W(); await p.click("#ncfAiGo"); await W(600);
if (/vlan 10/.test(await p.locator("#ncfAiOut").innerText()) && /Cisco Catalyst 9300/.test(await p.evaluate(() => window.__asked || ""))) ok("AI assistant asks Claude for the device and task, and shows the guide with commands to copy"); else bad("ai");
if (process.env.SHOTS) { await p.click('[data-tabk="s:' + (await p.evaluate(() => [...window.__store.entries()].find(([k, v]) => /netconfig\/d\/sessions/.test(k) && v.name === "Core console")[0].split("/").pop())) + '"]'); await W(400); await p.screenshot({ path: `${process.env.SHOTS}/netconfig.png` }); }
await p.click("#ncfBack"); await W();
if (await p.locator("#secureOffice").count()) ok("back returns to Secure Office"); else bad("back");
await b.close(); srv.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nOK — NetConfig works");
process.exit(errors.length ? 1 : 0);
