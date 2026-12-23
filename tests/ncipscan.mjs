// NetConfig › IP Scanner (owner, 28 Nov 2026: "ok add IP Scanner", both ways): (A) scan from the switch over the
// console cable, (B) paste a scan from your own computer. The result is checked against the IP plan: NEW and NO ANSWER.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
// Save & Launch and quick connect now connect by themselves (6 Dec 2026); a console cable still has its Connect button.
const connectIfNeeded = async (p, sel) => { const l = p.locator(sel); if (await l.count()) await l.first().click(); };
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME });
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1600, height: 920 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";window.__sent=[];
  const ANS={"show ip arp\\r":"\\r\\nInternet  10.10.0.1  -  00aa.bb00.0001  ARPA  Vlan10\\r\\nInternet  10.10.0.25  3  0011.2233.4455  ARPA  Vlan10\\r\\nInternet  10.20.0.7  3  001b.2100.0001  ARPA  Vlan20\\r\\nSW1#","show mac address-table\\r":"\\r\\n  10    0011.2233.4455    DYNAMIC     Gi1/0/5\\r\\nSW1#"};
  Object.defineProperty(navigator,"serial",{configurable:true,value:{requestPort:async()=>{let push;const rs=new ReadableStream({start(c){push=c;}});
  return{readable:rs,getInfo:()=>({}),writable:new WritableStream({write(ch){const s=new TextDecoder().decode(ch);window.__sent.push(s);if(ANS[s])push.enqueue(new TextEncoder().encode(ANS[s]));}}),open:async()=>{},close:async()=>{}};}}});` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
const oui = fs.readFileSync(path.join(ROOT, "public/netconfig/oui.json"));
await p.route(/netconfig\/oui\.json$/, r => r.fulfill({ status: 200, contentType: "application/json", body: oui }));
const W = (ms = 300) => p.waitForTimeout(ms);
await p.goto(APP); await W(2500);
await p.evaluate(() => { const s = window.__store, now = new Date().toISOString();
  s.set("netconfig/d/ips/t-gw", { hotel: 0, ip: "10.10.0.1", name: "Core gateway", mac: "", updatedAt: now });
  s.set("netconfig/d/ips/t-pr", { hotel: 0, ip: "10.10.0.60", name: "Front desk printer", mac: "", updatedAt: now }); });

// An IP plan to check against: the hotel plan, with one known device that will answer and one that will not.
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="ipam"]'); await W(400); await p.click("#ncfStarter"); await W(1500);
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="ipscan"]'); await W(500);
if (await p.locator("#ncfIpScan").count() && /IP Scanner/.test(await p.locator("[data-toolhead=ipscan] h2").innerText())) ok("Tools › IP Scanner opens it in a tab"); else bad("no IP Scanner tab");
const ranges = await p.locator("#ncfIpScanRange option").allInnerTexts();
if (/Everything found/.test(ranges[0]) && ranges.some(r => /10\.10\.0\.0\/24\s+Staff/.test(r)) && ranges.length === 10) ok("Range lists the subnets of the IP plan (9) and Everything found"); else bad("ranges " + ranges.join(" | "));
// A: with no cable it says so; then from the switch.
await p.click("#ncfIpScanGo"); await W(300);
if (/Connect a console cable session first/.test(await p.locator("#netConfig").innerText())) ok("with no console connected, Scan from switch says to connect one or paste a scan"); else bad("no note without a cable");
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="serial"]'); await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Core"); await p.click("#ncfSave"); await W(700);
await connectIfNeeded(p, '[data-term="Core"] [data-connect]'); await W(500);
await p.locator('[role="tab"]', { hasText: "IP Scanner" }).first().click().catch(async () => { await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="ipscan"]'); }); await W(400);
await p.selectOption("#ncfIpScanRange", "10.10.0.0/24"); await p.click("#ncfIpScanGo"); await W(13500);
const sent = (await p.evaluate(() => window.__sent)).join("|");
if (/terminal length 0/.test(sent) && /show ip arp/.test(sent) && /show mac address-table/.test(sent)) ok("A: Scan from switch sends the read-only show commands over the console"); else bad("sent " + sent);
if (!(await p.locator("#ncfIpScanFam").count())) ok("A: there is no switch to choose; the scan works without it"); else bad("the switch choice is still shown");
const row = (ip) => p.locator(`#ncfIpScanTable tr[data-ip="${ip}"]`).innerText().catch(() => "");
const sum = () => p.locator("#ncfIpScanSum").innerText().catch(() => "");
if (/^2 found · 1 new · 1 in the plan did not answer$/.test((await sum()).trim())) ok("A: summary for 10.10.0.0/24 reads '2 found · 1 new · 1 in the plan did not answer'"); else bad("summary " + await sum());
if (/00:11:22:33:44:55\s+CIMSYS Inc\s+10\s+Gi1\/0\/5\s+–\s+No\s+NEW/.test(await row("10.10.0.25"))) ok("a device that answered but is not in the plan is marked NEW, with MAC and maker"); else bad("new row: " + await row("10.10.0.25"));
if (/Core gateway\s+Yes\s*$/.test((await row("10.10.0.1")).trim())) ok("a device in the plan shows its name from the plan and 'Yes', with no flag"); else bad("known row: " + await row("10.10.0.1"));
if (/Front desk printer\s+Yes\s+NO ANSWER/.test(await row("10.10.0.60"))) ok("an address in the plan that did not answer is marked NO ANSWER"); else bad("quiet row: " + await row("10.10.0.60"));
if (!(await p.locator('#ncfIpScanTable tr[data-ip="10.20.0.7"]').count())) ok("devices outside the chosen range are left out"); else bad("out-of-range device shown");
await p.selectOption("#ncfIpScanRange", ""); await W(300);
if (/^3 found · 2 new · 1 in the plan did not answer$/.test((await sum()).trim()) && await p.locator('#ncfIpScanTable tr[data-ip="10.20.0.7"]').count()) ok("Everything found shows all 3 that answered"); else bad("all: " + await sum());
await p.selectOption("#ncfIpScanRange", "10.10.0.0/24"); await W(300);
if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT }); await p.click("#ncfIpScanCsv"); await W(500);
if ((await p.evaluate(() => window.__saves || [])).some(n => /^IP scan 10\.10\.0\.0-24 .*\.csv$/.test(n))) ok("Save as CSV saves 'IP scan <range> <time>.csv'"); else bad("csv " + JSON.stringify(await p.evaluate(() => window.__saves || [])));
await p.click("#ncfIpScanAdd"); await W(1200);
const ipsNow = await p.evaluate(() => [...window.__store.entries()].filter(([k]) => k.startsWith("netconfig/d/ips/")).map(([, v]) => v.ip));
if (ipsNow.includes("10.10.0.25") && !ipsNow.includes("10.20.0.7") && ipsNow.length === 3) ok("Add new ones to the IP plan adds only the NEW device in the range (plan now has 3 addresses)"); else bad("ips " + JSON.stringify(ipsNow));
if (/^2 found · 0 new · 1 in the plan did not answer$/.test((await sum()).trim()) && await p.locator("#ncfIpScanAdd").isDisabled()) ok("after adding, nothing is NEW and the button is off"); else bad("after add: " + await sum());
// B: paste a scan from the computer (nmap prints the address and the MAC on two lines; arp -a on one).
await p.click("#ncfIpScanPaste"); await W(200);
const box = await p.locator("#ncfIpScanBox").innerText();
if (/arp -a/.test(box) && /nmap -sn 10\.10\.0\.0\/24/.test(box)) ok("B: Paste a scan shows the commands to run, with the chosen range in the nmap command"); else bad("box " + box);
await p.fill("#ncfIpScanText", "Starting Nmap 7.94\nNmap scan report for 10.10.0.1\nHost is up (0.0010s latency).\nMAC Address: 00:AA:BB:00:00:01 (Unknown)\nNmap scan report for printer.lan (10.10.0.60)\nHost is up (0.0020s latency).\nMAC Address: 00:1B:21:00:00:09 (Intel Corporate)\nNmap scan report for 10.10.0.77\nHost is up.\nNmap done: 256 IP addresses (3 hosts up)\n");
await p.click("#ncfIpScanRead"); await W(900);
if (/^3 found · 1 new · 1 in the plan did not answer$/.test((await sum()).trim())) ok("B: nmap output is read: 3 found, 1 new, and the device added before is now the one with no answer"); else bad("B summary " + await sum());
if (/00:1b:21:00:00:09[\s\S]*Front desk printer\s+Yes\s*(JOINED)?$/.test((await row("10.10.0.60")).trim()) && /–\s+–\s+–\s+No\s+NEW/.test(await row("10.10.0.77")) && /NO ANSWER/.test(await row("10.10.0.25"))) ok("B: address and MAC on two lines are joined; a host with no MAC shown still counts as found"); else bad("B rows: " + await row("10.10.0.60") + " / " + await row("10.10.0.77") + " / " + await row("10.10.0.25"));
await p.fill("#ncfIpScanText", "Interface: 10.10.0.10 --- 0x6\n  Internet Address      Physical Address      Type\n  10.10.0.1             00-aa-bb-00-00-01     dynamic\n  10.10.0.88            00-11-22-33-44-66     dynamic\n  10.10.0.255           ff-ff-ff-ff-ff-ff     static\n");
await p.click("#ncfIpScanRead"); await W(900);
if (/^2 found · 1 new · 2 in the plan did not answer$/.test((await sum()).trim()) && /NEW/.test(await row("10.10.0.88"))) ok("B: Windows arp -a output is read too (broadcast left out)"); else bad("arp: " + await sum());
// Known and unknown devices, and last seen (report Should 33).
{ if (/NO ANSWER\s*last seen (just now|\d+ min ago)/.test(await row("10.10.0.25"))) ok("a device that did not answer says when it was last seen"); else bad("last seen " + await row("10.10.0.25"));
  if (await p.locator('#ncfIpScanTable tr[data-ip="10.10.0.88"] [data-unknown]').count() && !(await p.locator('#ncfIpScanTable tr[data-ip="10.10.0.1"] [data-unknown]').count())) ok("a MAC not in the plan or Devices is UNKNOWN; a known one is not"); else bad("unknown " + await row("10.10.0.88") + " / " + await row("10.10.0.1"));
  await p.click('#ncfIpScanTable tr[data-ip="10.10.0.88"] input[type=checkbox]'); await p.click("#ncfIpScanKnown"); await W(300);
  if (!(await p.locator('#ncfIpScanTable tr[data-ip="10.10.0.88"] [data-unknown]').count())) ok("Mark ticked as known clears UNKNOWN"); else bad("still unknown");
}
// Scan history and what changed (roadmap Must 10): every finished scan is kept; the table compares with the one before.
{ const sum = await p.locator("#ncfIpScanDiffSum").innerText().catch(() => "");
  if (/^1 joined · 2 left · 0 MAC changed$/.test(sum.trim()) && /JOINED/.test(await row("10.10.0.88"))) ok("compared with the scan before: 1 joined (marked JOINED), 2 left"); else bad("diff " + sum + " / " + await row("10.10.0.88"));
  if (/Left since then: 10\.10\.0\.60, 10\.10\.0\.77/.test(await p.locator("#ncfIpScanLeft").innerText().catch(() => ""))) ok("the devices that left are listed"); else bad("left " + await p.locator("#ncfIpScanLeft").innerText().catch(() => ""));
  const opts = await p.locator("#ncfIpScanCmp option").count(); if (opts >= 3) ok(`earlier scans can be chosen to compare with (${opts - 1})`); else bad("cmp options " + opts);
  const hist = await p.evaluate(() => JSON.parse(localStorage.getItem("netconfig.scanHistory.0") || "[]").length); if (hist >= 3) ok(`scan history kept on this computer (${hist} scans)`); else bad("hist " + hist);
  // A MAC change and a duplicate address.
  await p.fill("#ncfIpScanText", "  10.10.0.1             00-aa-bb-00-00-99     dynamic\n  10.10.0.88            00-11-22-33-44-66     dynamic\n  10.10.0.88            00-11-22-33-44-77     dynamic\n");
  await p.click("#ncfIpScanRead"); await W(900);
  if (/MAC CHANGED/.test(await row("10.10.0.1")) && /0 joined · 0 left · 1 MAC changed/.test(await p.locator("#ncfIpScanDiffSum").innerText().catch(() => ""))) ok("a new MAC on the same address is marked MAC CHANGED"); else bad("mac changed " + await row("10.10.0.1"));
  if (/Duplicate IP: 10\.10\.0\.88 answered from 00:11:22:33:44:66 and 00:11:22:33:44:77/.test(await p.locator("#ncfIpScanDup").innerText().catch(() => ""))) ok("one address answered by two MACs is reported as a duplicate IP"); else bad("dup " + await p.locator("#ncfIpScanDiff").innerText().catch(() => ""));
  // Row actions: copy is there for every found device; SSH and RDP open through the connect box.
  const acts = await p.locator('#ncfIpScanTable tr[data-ip="10.10.0.1"] [data-act]').evaluateAll(xs => xs.map(x => x.getAttribute("data-act")));
  if (acts.includes("copy") && acts.includes("ping") && acts.includes("ssh")) ok("row actions: " + acts.join(", ")); else bad("acts " + acts);
  await p.click('#ncfIpScanTable tr[data-ip="10.10.0.1"] [data-act="copy"]'); await W(200);
  if ((await p.evaluate(() => navigator.clipboard.readText())) === "10.10.0.1") ok("Copy puts the address on the clipboard"); else bad("copy");
  await p.click('#ncfIpScanTable tr[data-ip="10.10.0.1"] [data-act="ssh"]'); await W(600);
  if (await p.locator('[role="tab"]', { hasText: "10.10.0.1" }).count()) ok("SSH opens a session tab to the address"); else bad("ssh tab");
}
await b.close(); console.log(errors.length ? `\nFAIL ncipscan (${errors.length})` : "\nPASS ncipscan"); process.exit(errors.length ? 1 : 0);
