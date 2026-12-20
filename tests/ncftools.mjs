// NetConfig toolbox additions and config builder tasks (owner, 17 Nov 2026): the network scanner (from the switch's ARP
// and MAC tables over the console, or pasted output), PoE budget, transfer time, password, MAC formats, ports, and
// the new builder tasks for every command family.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
// Save & Launch and quick connect now connect by themselves (6 Dec 2026); a console cable still has its Connect button.
const connectIfNeeded = async (p, sel) => { const l = p.locator(sel); if (await l.count()) await l.first().click(); };
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1500, height: 920 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
// A switch on the cable that answers show ip arp / show mac address-table.
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";window.__sent=[];
  const ANS={"show ip arp\\r":"\\r\\nInternet  10.10.0.1  -  00aa.bb00.0001  ARPA  Vlan10\\r\\nInternet  10.10.0.25  3  0011.2233.4455  ARPA  Vlan10\\r\\nSW1#","show mac address-table\\r":"\\r\\n  10    0011.2233.4455    DYNAMIC     Gi1/0/5\\r\\n  20    001b.2100.0001    DYNAMIC     Gi1/0/12\\r\\nSW1#"};
  Object.defineProperty(navigator,"serial",{configurable:true,value:{requestPort:async()=>{let push;const rs=new ReadableStream({start(c){push=c;}});
  return{readable:rs,getInfo:()=>({}),writable:new WritableStream({write(ch){const s=new TextDecoder().decode(ch);window.__sent.push(s);if(ANS[s])push.enqueue(new TextEncoder().encode(ANS[s]));}}),open:async()=>{},close:async()=>{}};}}});` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
const srvFetch = fs.readFileSync(path.join(ROOT, "public/netconfig/oui.json"));
await p.route(/netconfig\/oui\.json$/, r => r.fulfill({ status: 200, contentType: "application/json", body: srvFetch }));
await p.goto(APP); await p.waitForTimeout(2500);
const W = (ms = 300) => p.waitForTimeout(ms);

await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="serial"]'); await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Core"); await p.click("#ncfSave"); await W(700);
await connectIfNeeded(p, '[data-term="Core"] [data-connect]'); await W(400);
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="find"]'); await W(200);
// Clean-up (20 Dec 2026): Find a device asks no "which switch is it" (the make comes from the prompt, as in the IP
// Scanner), and its "whole switch table" is the IP Scanner itself instead of an older copy of it.
if (await p.locator("#ncfFindFam").count() === 0) ok("Find a device asks no \"which switch is it\""); else bad("switch picker still there");
await p.click("#ncfFindWhole"); await W(400);
if ((await p.locator('[data-tabk="ipscan"]').getAttribute("aria-selected")) === "true") ok("See every device on the switch opens the IP Scanner"); else bad("whole table didn't open the IP Scanner");
await p.click("#ncfIpScanGo"); await W(11000);
const sent = (await p.evaluate(() => window.__sent)).join("|");
const tbl = await p.locator("#ncfIpScanTable").innerText().catch(() => "");
if (/terminal length 0/.test(sent) && /show ip arp/.test(sent) && /show mac address-table/.test(sent)) ok("Scan from switch sends terminal length 0, show ip arp and show mac address-table to the console"); else bad("sent " + sent);
if (/^3 found/.test(await p.locator("#ncfIpScanSum").innerText().catch(() => "")) && /10\.10\.0\.25\s+00:11:22:33:44:55/.test(tbl) && /Gi1\/0\/5/.test(tbl) && /Gi1\/0\/12/.test(tbl)) ok("it lists 3 devices with IP, MAC, VLAN and port"); else bad("table " + tbl);
if (/Intel Corporate/.test(tbl) && /CIMSYS/.test(tbl)) ok("makers come from the IEEE registry"); else bad("maker " + tbl);
await p.click("#ncfIpScanCsv"); await W(400); if ((await p.evaluate(() => window.__saves || [])).some(n => /^IP scan .*\.csv$/.test(n))) ok("the list downloads as CSV"); else bad("csv");
await p.click("#ncfIpScanAdd"); await W(800);
const ipRecs = await p.evaluate(() => [...window.__store.entries()].filter(([k, v]) => /netconfig\/d\/ips\//.test(k) && v).map(([, v]) => `${v.ip}|${v.mac}`));
if (ipRecs.includes("10.10.0.25|00:11:22:33:44:55") && ipRecs.includes("10.10.0.1|00:aa:bb:00:00:01") && ipRecs.length === 2) ok("Add new ones to the IP plan adds the 2 devices that have an address, with their MAC"); else bad("ips " + ipRecs);
if (await p.locator("#ncfIpScanAdd").isDisabled()) ok("adding again has nothing new to add, so no duplicates"); else bad("add still on");
await p.click('#ncfIpScanTable [aria-label="Tick 10.10.0.25"]'); await p.click("#ncfIpScanDev"); await W(800);
const devs = await p.evaluate(() => [...window.__store.entries()].filter(([k, v]) => /netconfig\/d\/devices\//.test(k) && v).map(([, v]) => `${v.ip}|${v.mac}|${v.location}`));
if (devs.some(d => /^10\.10\.0\.25\|00:11:22:33:44:55\|Port Gi1\/0\/5, VLAN 10$/.test(d))) ok("Add ticked to Devices adds the ticked one with its port and VLAN as the location"); else bad("devs " + devs);
// paste
await p.click("#ncfIpScanPaste"); await p.fill("#ncfIpScanText", "  Interface: 192.168.1.10 --- 0x6\n  192.168.1.40          3c-22-fb-00-11-22     dynamic\n  192.168.1.41          00-1b-21-00-00-09     dynamic"); await p.click("#ncfIpScanRead"); await W(1500);
if (/^2 found/.test(await p.locator("#ncfIpScanSum").innerText())) ok("pasted arp -a output from a Windows computer is read too"); else bad("paste " + await p.locator("#ncfIpScanSum").innerText());
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="find"]'); await W(200);
// Find a device (owner, 6 Dec 2026, tools redesign): an IP or a MAC → the maker, the switch port and VLAN, and the records.
await p.fill("#ncfFindQ", "10.10.0.25"); await p.click("#ncfFindSwitch"); await W(11000);
{ const fp = await p.locator("#ncfFindPort").innerText().catch(() => "");
  if (/Port Gi1\/0\/5 · VLAN 10 · MAC 00:11:22:33:44:55/.test(fp)) ok("Find a device: 10.10.0.25 is on port Gi1/0/5, VLAN 10 (ARP gives the MAC, the MAC table the port)"); else bad("find port " + fp);
  if (/CIMSYS/.test(await p.locator("#ncfFindMaker").innerText().catch(() => ""))) ok("…with the maker of that MAC"); else bad("find maker");
  if (/IP plan: .*10\.10\.0\.25/.test(await p.locator("#ncfFindRec").innerText().catch(() => ""))) ok("…and it is in the IP plan"); else bad("find rec " + await p.locator("#ncfFindRec").innerText().catch(() => "")); }
await p.fill("#ncfFindQ", "00-1B-21-00-00-01"); await p.click("#ncfFindGo"); await W(800);
if (/Intel/.test(await p.locator("#ncfFindMaker").innerText().catch(() => "")) && /001b\.2100\.0001/.test(await p.locator("#ncfFindFmt").innerText().catch(() => "")) && /001b-2100-0001/.test(await p.locator("#ncfFindFmt").innerText().catch(() => "")) && /001b21-000001/.test(await p.locator("#ncfFindFmt").innerText().catch(() => ""))) ok("a MAC in any format gives its maker and its formats (Cisco 001b.2100.0001)"); else bad("find mac");
// more tools
// Floor heatmap is its own tool (owner, 20 Dec 2026): search finds it, and its card opens its own tab.
await p.click('[data-rib="tools"]'); await W(300); await p.fill("#ncfToolSearch", "heatmap"); await W(200);
{ const names = await p.locator("#ncfToolbox [data-tool]").evaluateAll(es => es.map(e => e.getAttribute("data-tool")));
  if (names[0] === "heatmap") ok("searching heatmap finds the Floor heatmap tool"); else bad("heatmap search " + names); }
await p.click('#ncfToolbox [data-tool="heatmap"]'); await W(300);
if ((await p.locator('[data-tabk="heatmap"]').getAttribute("aria-selected")) === "true" && await p.locator("#ncfHeatmap #ncfSurveyImg").count()) ok("the Floor heatmap card opens its own tab, ready for a floor plan"); else bad("heatmap tab");
await p.click('[data-rib="tools"]'); await W(300); await p.fill("#ncfToolSearch", ""); await W(100);
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="poe"]'); await W(200);
await p.fill('[aria-label="How many: Wi-Fi 7 access point"]', "6"); await p.fill('[aria-label="How many: IP phone"]', "20"); await W(100);
if (/400\.0 W of 370 W \(108%\): over budget/.test(await p.locator("#ncfPoeOut").innerText())) ok("PoE budget: 6 Wi-Fi 7 APs and 20 phones is 400 W, over a 370 W switch"); else bad("poe " + await p.locator("#ncfPoeOut").innerText());
if (await p.locator('[data-toolhead="poe"]').isVisible() && !(await p.locator("#ncfXfer").isVisible()) && !(await p.locator("#ncfPorts").isVisible())) ok("PoE budget is its own tab, without transfer time or the ports list"); else bad("poe tab not alone");
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="transfer"]'); await W(200);
if (await p.locator('[data-toolhead="transfer"]').isVisible() && /About 3\.0 minutes/.test(await p.locator("#ncfXfer").innerText())) ok("Transfer time is its own tab: 2 GB at 100 Mbit/s is about 3 minutes"); else bad("xfer " + await p.locator("#ncfXfer").innerText().catch(() => ""));
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="password"]'); await W(200);
if (await p.locator('[data-toolhead="password"]').isVisible() && await p.locator("#ncfPw").isVisible()) ok("the Password generator card opens its own tab, with a password ready"); else bad("password tab");
await p.click("#ncfPwGo"); const pw = await p.locator("#ncfPw").innerText(); if (pw.length === 20 && /[A-Z]/.test(pw) && /[a-z]/.test(pw) && /\d/.test(pw)) ok("makes a 20-character password"); else bad("pw " + pw);
if (await p.locator("#ncfMacFmt").count() === 0) ok("MAC formats are not repeated in the references (they are in Find a device)"); else bad("mac fmt still in references");
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="ports"]'); await W(200);
await p.fill('#ncfPortsTool [aria-label="Find a port"]', "radius"); if (await p.locator('[data-toolhead="ports"]').isVisible() && (await p.locator("#ncfPorts tr").count()) === 3) ok("Common ports is its own tab and finds RADIUS (1645, 1812, 1813)"); else bad("ports");
await p.keyboard.press("Escape"); await p.click('#ncfModal button:has-text("Close")').catch(() => {}); await W(200);
// builder tasks
await p.click('[data-rib="more"]'); await p.click('#ncfMore [data-rib="builder"]'); await W(300);
const tasks = await p.locator("#ncfTask option").allInnerTexts();
if (["Voice VLAN for IP phones", "Link aggregation (LACP) uplink", "Spanning tree: make this the root", "Time (NTP) and time zone", "Logging (syslog) and SNMP", "DHCP snooping (stop rogue DHCP)", "Port security (MAC limit)", "Static route", "Back up the config (TFTP)"].every(t => tasks.includes(t))) ok(`the builder has ${tasks.length} tasks, including the 9 new ones`); else bad("tasks " + tasks);
const check = async (v, t, re, what) => { await p.selectOption("#ncfVendor", v); await p.selectOption("#ncfTask", { label: t }); await W(150); const o = await p.locator("#ncfOut").innerText(); if (re.test(o)) ok(what); else bad(`${v} ${t}: ${o.slice(0, 200)}`); };
await check("ios", "Voice VLAN for IP phones", /switchport voice vlan 40/, "Cisco voice VLAN: switchport voice vlan 40");
await check("aruba", "Link aggregation (LACP) uplink", /interface lag 1[\s\S]*lacp mode active/, "Aruba CX LACP: interface lag 1 … lacp mode active");
await check("huawei", "DHCP snooping (stop rogue DHCP)", /dhcp snooping trusted/, "Huawei DHCP snooping with a trusted uplink");
await check("junos", "Time (NTP) and time zone", /set system time-zone Asia\/Vientiane[\s\S]*commit and-quit/, "Junos NTP with the Laos time zone and commit");
await check("aoss", "Port security (MAC limit)", /port-security 1-24 learn-mode continuous address-limit 2/, "AOS-S port security limit 2");
await check("mikrotik", "Spanning tree: make this the root", /protocol-mode=rstp priority=0x1000/, "MikroTik root bridge priority 0x1000");
await check("meraki", "Static route", /Static routes: 10\.50\.0\.0\/24 via 10\.99\.0\.1/, "Meraki static route steps");
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nOK — NetConfig scanner, tools and builder tasks");
process.exit(errors.length ? 1 : 0);
