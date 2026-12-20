// NetConfig (owner, 16 Nov 2026): Secure Office › NetConfig (src/netconfig). Checks the sessions tree and a
// console session's terminal, devices, the IP plan with the hotel starter plan and next free address, config
// backups (a version only on change, and the differences), the config builder, the tools (subnet, VLSM, MAC
// vendor), the encrypted vault and the AI Config.
import { chromium } from "playwright";
import fs from "fs";
import http from "http";
import path from "path";
import { SEED } from "./seed.mjs";
// Save & Launch and quick connect now connect by themselves (6 Dec 2026); a console cable still has its Connect button.
const connectIfNeeded = async (p, sel) => { const l = p.locator(sel); if (await l.count()) await l.first().click(); };
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const CHROME = process.env.CHROME || undefined;
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8");
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": f.endsWith(".json") ? "application/json" : f.endsWith(".html") ? "text/html" : "application/octet-stream" }); fs.createReadStream(f).pipe(r); }).listen(0);
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: CHROME });
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1500, height: 920 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";window.__SAMPLE=async (input, o) => { window.__asked = input; const t = "1. Steps\\n\`\`\`\\nvlan 10\\n name STAFF\\n\`\`\`"; o && o.onText && o.onText({ text: t }); return { text: t }; };` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(`http://127.0.0.1:${srv.address().port}/dist/index.html`); await p.waitForTimeout(2500);
if (await p.locator("#netConfig").count() && !/Talio|Secure Office/.test(await p.locator("#netConfig").innerText())) ok("NetConfig opens on its own, with no Talio or Secure Office name"); else bad("opens");

// The redesign (owner, 6 Dec 2026, draft approved): no toolbar. A top bar with one connect/search box, the Vault and New session;
// a menu on the left with every place once; Split, Broadcast and Snippets beside the tabs.
{ const top = await p.locator('#netConfig header button').evaluateAll(xs => xs.map(x => x.innerText.trim()).filter(Boolean));
  const rail = await p.locator('#ncfRail button').evaluateAll(xs => xs.map(x => x.innerText.trim()).filter(Boolean));
  const acts = await p.locator('#netConfig [aria-label="Session actions"] button').evaluateAll(xs => xs.map(x => x.innerText.trim()));
  const wantRail = ["Home", "Sessions", "Devices", "Config backups", "Tools", "Wi-Fi", "Servers", "More", "Settings", "Help", "About", "Exit"];   // About is the AboutButton
  if (top.length === 2 && /Vault/.test(top[0]) && top[1] === "New session" && rail.join("|") === wantRail.join("|") && acts.join("|") === "Split|Broadcast|Snippets" && !(await p.locator('#netConfig [role="toolbar"]').count()))
    ok("top bar: Vault, New session; menu: " + rail.join(", ") + "; beside the tabs: " + acts.join(", ")); else bad("layout: " + top.join("|") + " / " + rail.join("|") + " / " + acts.join("|")); }
await p.click('[data-rib="more"]'); await p.waitForTimeout(200);
{ const m = await p.locator("#ncfMore").innerText().catch(() => ""); if (/Config builder[\s\S]*AI Config[\s\S]*Setup guide[\s\S]*Vault[\s\S]*Import sessions[\s\S]*Export sessions/.test(m) && !/X server|Install terminal/.test(m)) ok("More: Config builder, AI Config, Setup guide, Vault, Import sessions, Export sessions"); else bad("more " + m); }
await p.keyboard.press("Escape"); await p.mouse.click(5, 880); await p.waitForTimeout(200);
if (await p.locator("#ncfHome").count()) ok("it opens on Home, with the sessions list and the menu"); else bad("no home");
const W = (ms = 300) => p.waitForTimeout(ms);

console.log("\nVault");
await p.click('[data-rib="more"]'); await W(200); await p.click('#ncfMore [data-rib="vault"]'); await W();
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
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="serial"]');
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Core console"); await p.fill('#ncfEdit [aria-label="Folder"]', "Core"); await p.selectOption('#ncfEdit [aria-label="Password from the vault"]', { label: "Core switches (netadmin)" }); await p.click("#ncfSave"); await W(500);
await p.click('[data-rib="session"]'); await W();
const protos = await p.locator("#ncfEdit [data-proto]").evaluateAll(xs => xs.map(x => x.textContent).join());
if (protos === "SSH,Serial,SFTP,RDP,Telnet,FTP,VNC,Terminal") ok("Session window: the seven protocols (SSH, Serial, SFTP, RDP, Telnet, FTP, VNC) and a terminal on this computer"); else bad("protocols: " + protos);
await p.click('#ncfEdit [data-proto="ssh"]'); await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Firewall SSH"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.1"); await p.fill('#ncfEdit [aria-label="Username"]', "admin"); await p.click("#ncfSave"); await W(500);
if (await p.locator('#ncfTree [data-session="Core console"]').count() && await p.locator('#ncfTree [data-session="Firewall SSH"]').count()) ok("sessions appear in the tree, by hotel and folder"); else bad("tree");
await p.click('#ncfTree [data-session="Core console"]'); await W(800);
const term = await p.locator('[data-term="Core console"] .xterm-rows').innerText().catch(() => "");
if (/console cable/.test(term) && await p.locator('[data-term="Core console"] [data-connect]').count()) ok("a console session opens a terminal with Connect and the baud rate"); else bad("terminal: " + term.slice(0, 120));
// A stand-in console cable: the switch prints a prompt and echoes what is typed.
await p.evaluate(() => { const sent = window.__serialSent = []; let push;
  const port = { open: async (o) => { window.__baud = o.baudRate; }, close: async () => {}, readable: new ReadableStream({ start(c) { push = c; c.enqueue(new TextEncoder().encode("\r\nCore-SW-01>")); } }),
    writable: new WritableStream({ write(chunk) { const t = new TextDecoder().decode(chunk); sent.push(t); push.enqueue(new TextEncoder().encode(t)); } }) };
  Object.defineProperty(navigator, "serial", { value: { requestPort: async () => port }, configurable: true }); });
await connectIfNeeded(p, '[data-term="Core console"] [data-connect]'); await W(800);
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
await p.click('[data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-tool="ipam"]'); await W(); await p.click("#ncfStarter"); await W(1500);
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
await p.click('[data-rib="more"]'); await p.click('#ncfMore [data-rib="builder"]'); await W(); await p.selectOption("#ncfTask", "trunk"); await p.fill('#ncfBuilder [aria-label="Port"]', "Gi1/0/48"); await W();
const out = await p.locator("#ncfOut").innerText();
if (/interface Gi1\/0\/48/.test(out) && /switchport trunk allowed vlan 10,20,30,40,50,60,70,80,99/.test(out)) ok("Cisco trunk: allowed VLANs come from the hotel's IP plan"); else bad("builder: " + out);
await p.selectOption("#ncfVendor", "mikrotik"); await p.selectOption("#ncfTask", "dhcp"); await W();
if (/\/ip dhcp-server network add address=10\.10\.0\.0\/24 gateway=10\.10\.0\.1/.test(await p.locator("#ncfOut").innerText())) ok("MikroTik DHCP pool uses the VLAN's subnet and gateway"); else bad("mikrotik: " + await p.locator("#ncfOut").innerText());
await p.click('[data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-tool="subnet"]'); await W(); await p.fill("#ncfCidr", "192.168.10.77 255.255.255.192"); await W();
const sub = await p.locator("#ncfSubnet").innerText();
if (/192\.168\.10\.64\/26/.test(sub) && /192\.168\.10\.127/.test(sub) && /62/.test(sub)) ok("subnet calculator: 192.168.10.77/26 → network .64, broadcast .127, 62 hosts"); else bad("subnet: " + sub);
if (/Class C \(192\.0\.0\.0 to 223\.255\.255\.255, default mask \/24 255\.255\.255\.0\)/.test(sub) && /Private \(RFC 1918\)/.test(sub) && /Class C/.test(await p.locator("#ncfTools .nct-stat").nth(3).innerText())) ok("subnet calculator shows the IP class: 192.168.10.77 is Class C, private"); else bad("class: " + sub);
for (const [ip, cls, kind] of [["10.1.2.3/8", "Class A", "Private"], ["172.20.0.1/16", "Class B", "Private"], ["8.8.8.8/24", "Class A", "Public"], ["150.1.1.1/16", "Class B", "Public"], ["224.0.0.5/32", "Class D", "Multicast"], ["240.0.0.1/8", "Class E", "Reserved"], ["100.64.1.1/10", "Class A", "CGNAT"]]) {
  await p.fill("#ncfCidr", ip); await W(); const t = await p.locator("#ncfSubnet").innerText();
  if (t.includes(cls) && t.includes(kind)) ok(`${ip} is ${cls}, ${kind}`); else bad(`class ${ip}: ${t}`); }
// VLSM planner is its own tool and tab (owner, 20 Dec 2026: "VLSM Planner need to separate"), no longer under the calculator.
if (await p.locator("#ncfVlsm").count() === 0 && /Subnet calculator/.test(await p.locator('[data-toolhead="subnet"]').innerText())) ok("the Subnet calculator tab holds only the calculator"); else bad("vlsm still in the subnet tab");
await p.click('[data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-tool="vlsm"]'); await W();
if (/VLSM planner/.test(await p.locator('[data-toolhead="vlsm"]').innerText().catch(() => ""))) ok("VLSM planner opens in its own tab"); else bad("vlsm tab");
if (/Guest Wi-Fi.*10\.0\.0\.0\/22/s.test(await p.locator("#ncfVlsm").innerText())) ok("VLSM puts the largest network first (Guest Wi-Fi, 600 hosts → /22)"); else bad("vlsm");
await p.fill("#ncfVlsmNeeds", "Big 70000"); await W();
if (/doesn't fit/.test(await p.locator("#ncfVlsmTool").innerText())) ok("VLSM says when a network doesn't fit"); else bad("vlsm fit");
// MAC vendor lookup is only in Find a device now (clean-up, 20 Dec 2026), not repeated in the Subnet calculator.
if (await p.locator("#ncfMac").count() === 0) ok("Subnet calculator no longer repeats the MAC vendor lookup"); else bad("mac lookup still in Subnet tools");
await p.click('[data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-tool="find"]'); await W(); await p.fill("#ncfFindQ", "00:00:0C:12:34:56"); await p.click("#ncfFindGo"); await W(1500);
if (/cisco/i.test(await p.locator("#ncfFindMaker").innerText())) ok("MAC vendor (Find a device): 00:00:0C is Cisco"); else bad("mac: " + await p.locator("#ncfFindMaker").innerText().catch(() => ""));
await p.click('[data-rib="more"]'); await p.click('#ncfMore [data-rib="builder"]'); await W(); await p.selectOption("#ncfVendor", "ios"); await p.selectOption("#ncfTask", "vlans"); await p.click('#ncfBuilder button:has-text("Send to console")'); await W(500);
if ((await p.evaluate(() => window.__serialSent.join(""))).includes("vlan 10\r name STAFF")) ok("Send to console types the built config into the connected switch"); else bad("send to console: " + await p.locator("#ncfNote").innerText().catch(() => ""));
await p.click('[data-rib="more"]'); await p.click('#ncfMore [data-rib="ai"]'); await W(); await p.click("#ncfAiGo"); await W(600);
if (/vlan 10/.test(await p.locator("#ncfAiOut").innerText()) && await p.locator("#ncfAiMore").count() === 1 && /Task: Initial setup/.test(await p.evaluate(() => window.__asked || ""))) ok("AI Config asks Claude for the device and task, shows the steps with commands, and offers a box for errors"); else bad("ai config");
await p.keyboard.press("Escape"); await W();

console.log("\nMock-up layout and its tools");
const tb = await p.locator("#netConfig [data-rib]").evaluateAll(xs => xs.map(x => x.dataset.rib).join());
if (tb === "vaultbar,session,home,sessions,devices,backups,tools,wifian,servers,more,settings,help,exit,split,multi,snippets") ok("redesign: Vault and New session at the top; Home, Sessions, Devices, Backups, Tools, Wi-Fi, Servers, More, Settings, Help, About, Exit on the left; Split, Broadcast, Snippets beside the tabs"); else bad("layout: " + tb);
if (/^Open \d{2}:\d{2}:\d{2}$/.test(await p.locator("#ncfClock").innerText()) && /Console cable: connected/.test(await p.locator("#ncfStatus").innerText())) ok("time open in the status bar, and a status bar that says what is true (console cable ready)"); else bad("status: " + await p.locator("#ncfStatus").innerText());
await p.fill("#ncfQuick", "netops@10.99.0.20:2222"); await p.press("#ncfQuick", "Enter"); await W(700);
if (/ssh netops@10\.99\.0\.20 -p 2222/.test(await p.locator('[data-term="10.99.0.20"] .xterm-rows').innerText().catch(() => ""))) ok("Quick connect netops@10.99.0.20:2222 opens a tab with ssh netops@10.99.0.20 -p 2222"); else bad("quick connect");
await p.click('[data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-tool="tftp"]'); await W(); await p.fill("#ncfTftpIp", "10.99.0.5");
const [fw] = await Promise.all([p.waitForEvent("filechooser"), p.click('#ncfServers label:has-text("Add Firmware File")')]); await fw.setFiles({ name: "cat9k_iosxe.17.12.04.SPA.bin", mimeType: "application/octet-stream", buffer: Buffer.alloc(2048) }); await W(600);
if (await p.locator('#ncfFirmware td:has-text("cat9k_iosxe.17.12.04.SPA.bin")').count() && /Cisco Catalyst 9000/.test(await p.locator("#ncfFirmware").innerText())) ok("TFTP/FTP: Add Firmware File lists it with the switch model"); else bad("firmware");
await p.click("#ncfUpGo"); await W();
if (/copy tftp:\/\/10\.99\.0\.5\/cat9k_iosxe\.17\.12\.04\.SPA\.bin flash:/.test(await p.locator("#ncfUpOut").innerText())) ok("…and Generate Upgrade Script uses your TFTP server and that file"); else bad("upgrade: " + await p.locator("#ncfUpOut").innerText());
if (/NOT SET|SET/.test(await p.locator("#ncfTftpServer").innerText()) && /can't run a TFTP server/.test(await p.locator("#ncfTftpServer").innerText())) ok("…and says plainly that a web page can't run the TFTP server itself"); else bad("tftp honesty");
await p.keyboard.press("Escape"); await W();
await p.click('[data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-tool="check"]'); await W(); await p.fill('#ncfCheck [aria-label="Target"]', "10.10.0.1"); await p.click('#ncfCheck [data-run="ping"]'); await W(500);
if ((await p.evaluate(() => window.__serialSent.join(""))).includes("ping 10.10.0.1\r") && /Sent to the connected console/.test(await p.locator("#ncfToolOut").innerText())) ok("Tools › Check a host › Ping runs on the connected switch over the console cable"); else bad("ping: " + await p.locator("#ncfToolOut").innerText());
await p.click('#ncfCheck [data-tool="portscanner"]'); await p.click('#ncfCheck [data-run="portscanner"]'); await W();
if (/nmap -Pn -p 22,23,80,443,161,3389,8291 10\.10\.0\.1/.test(await p.locator("#ncfToolOut").innerText())) ok("Port check gives the nmap command to run on your computer, for the same target"); else bad("scan");
await p.click('[data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-tool="tunnel"]'); await W();
if (/ssh -N -L 8080:10\.99\.0\.11:443 admin@10\.99\.0\.11/.test(await p.locator("#ncfTunnel").innerText())) ok("Tunneling builds the ssh -L command"); else bad("tunnel: " + await p.locator("#ncfTunnel").innerText());
await p.click('#ncfTunnelTool button:has-text("Copy command")'); await W(200);
if (/tunnel command is copied/.test(await p.locator("#ncfNote").innerText().catch(() => ""))) ok("Copy command says it copied"); else bad("tunnel copy note");
await p.keyboard.press("Escape"); await W();
await p.click('[data-rib="multi"]'); await W(); await p.fill('#ncfMulti input[aria-label="Command for the chosen sessions"]', "show clock"); await p.press('#ncfMulti input[aria-label="Command for the chosen sessions"]', "Enter"); await W(400);
if ((await p.evaluate(() => window.__serialSent.join(""))).includes("show clock\r") && /Sent to 1 session/.test(await p.locator("#ncfNote").innerText()) && /BROADCAST ON/.test(await p.locator("#ncfMulti").innerText()) && await p.locator("[data-bcmark]").count()) ok("Broadcast: BROADCAST ON bar, the connected session is chosen and marked ◆, and a command goes to it"); else bad("broadcast: " + await p.locator("#ncfMulti").innerText().catch(() => ""));
await p.click('#ncfBcOff'); await W();
if (!(await p.locator("#ncfMulti").count())) ok("…and Turn off closes it"); else bad("broadcast off");
// Snippets with a value to fill in, sent to this session; a snippet on the button bar.
await p.click('[data-rib="snippets"]'); await W(); await p.click("#ncfSnipNew"); await p.fill('[aria-label="Snippet name"]', "Who is on a port"); await p.fill('[aria-label="Snippet command"]', "show mac address-table interface {port}");
await p.fill('[aria-label="Snippet group"]', "Daily checks"); await p.click("#ncfSnipSave"); await W(400);
await p.click("#ncfSnipNew"); await p.fill('[aria-label="Snippet name"]', "Clock"); await p.fill('[aria-label="Snippet command"]', "show clock detail"); await p.check('[aria-label="Show on the button bar"]'); await p.click("#ncfSnipSave"); await W(400);
await p.click('[data-tabk^="s:"] >> nth=0'); await W();
await p.click('#ncfSnippets [data-snip="Who is on a port"] button >> nth=0'); await W(); await p.fill('[data-fill="port"]', "Gi1/0/7"); await p.click("#ncfSnipSend"); await W(400);
if ((await p.evaluate(() => window.__serialSent.join(""))).includes("show mac address-table interface Gi1/0/7\r")) ok("Snippets: {port} is filled in and the command goes to this session"); else bad("snippet: " + await p.locator("#ncfNote").innerText().catch(() => ""));
await p.click('#ncfButtons [data-btn="Clock"]'); await W(400);
if ((await p.evaluate(() => window.__serialSent.join(""))).includes("show clock detail\r")) ok("…and a snippet marked for the button bar is one click under the terminal"); else bad("button bar");
await p.click('[data-rib="snippets"]'); await W();
await p.click('[data-rib="split"]'); await W(300);
const vis = await p.locator("#netConfig main [data-tabk]").count(), panes = await p.evaluate(() => [...document.querySelectorAll("#ncfPanes > div")].filter(d => d.style.display !== "none").length);
if (panes === 2) ok("Split shows two tabs side by side"); else bad("split: " + panes + "/" + vis);
await p.click('[data-rib="split"]');
await p.click('[data-rib="more"]'); await W(200); await p.click('#ncfExport'); await W(600);
if (await p.evaluate(async () => (window.__saves || []).some(n => /^NetConfig sessions .*\.json$/.test(n)) && !/"cred"|password/i.test(await window.__lastBlob.text()))) ok("Export saves the sessions as a file (without passwords)"); else bad("export: " + await p.locator("#ncfNote").innerText().catch(() => ""));
if (!(await p.locator('[data-rib="x"], [data-rib="tftp"], [data-rib="tunnel"]').count())) ok("X server, TFTP/FTP and Tunneling are no longer toolbar buttons (they are in Tools)"); else bad("x");
await p.keyboard.press("Escape"); await W();
if (!/MobaXterm|UNREGISTERED/i.test(await p.locator("#netConfig").innerText())) ok("branded NetConfig: no other product's name on screen"); else bad("branding");
if (process.env.SHOTS) { await p.click('[data-tabk="s:' + (await p.evaluate(() => [...window.__store.entries()].find(([k, v]) => /netconfig\/d\/sessions/.test(k) && v.name === "Core console")[0].split("/").pop())) + '"]'); await W(400); await p.screenshot({ path: `${process.env.SHOTS}/netconfig.png` }); }
console.log("\nVault reset (forgot the master password)");
await p.click('[data-rib="vaultbar"]'); await W();
if (await p.locator('#ncfVault button:has-text("Lock")').count()) { await p.click('#ncfVault button:has-text("Lock")'); await W(); }
if (!(await p.locator("#ncfResetOpen").count()) ) bad("no reset link on the locked vault"); else {
  await p.click("#ncfResetOpen"); await W();
  if (/can't be recovered/.test(await p.locator("#ncfReset").innerText()) && await p.locator("#ncfResetGo").isDisabled()) ok("Reset warns the passwords can't be recovered and waits for DELETE to be typed"); else bad("reset warning");
  await p.fill("#ncfResetWord", "delete"); await p.click("#ncfResetGo"); await W(500);
  const gone = await p.evaluate(() => ![...window.__store.keys()].some(k => k.endsWith("/ncvault")));
  if (gone && await p.locator("#ncfCreate").count() && /Vault: set up/.test(await p.locator('[data-rib="vaultbar"]').innerText())) ok("Delete the vault removes it and offers a new one"); else bad("reset: gone=" + gone);
  await p.fill("#ncfPass", "a brand new master"); await p.fill("#ncfPass2", "a brand new master"); await p.click("#ncfCreate"); await W(3000);
  if (/Vault unlocked/.test(await p.locator('[data-rib="vaultbar"]').innerText()) && !(await p.locator('#ncfCreds td').count())) ok("a new, empty vault is made with the new master password"); else bad("recreate");
}
await p.evaluate(() => { window.__closed = false; window.close = () => { window.__closed = true; }; });
await p.click("#ncfBack"); await W();
if (await p.evaluate(() => window.__closed)) ok("Exit closes the NetConfig window"); else bad("exit");
await b.close(); srv.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nOK — NetConfig works");
process.exit(errors.length ? 1 : 0);
