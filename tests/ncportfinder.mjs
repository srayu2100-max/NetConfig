// Switch port finder, Network jack test and Wake-on-LAN (market report, 20 Dec 2026, Must 9 and 21). The desktop app's
// answers are stand-ins here (electron/listener.js has its own test: scripts/test-listener.cjs).
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, SHOTS = process.env.SHOTS || "";
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8");
const NB = { proto: "LLDP", name: "SW-Floor2", chassisId: "00:1b:54:aa:bb:cc", chassisKind: "MAC", portId: "Gi1/0/24", portDesc: "Room 214 wall jack", vlan: 20, vlans: [{ id: 20, name: "Staff" }], voiceVlan: 110, mgmt: ["10.20.0.2"], desc: "Cisco IOS Software, C9200L", caps: ["Bridge", "Router"], enabled: ["Bridge"], poe: { watts: 15.4 }, from: "00:1b:54:aa:bb:98" };
const stub = `window.__wol=[];window.__NB=${JSON.stringify(NB)};window.netconfigDesktop={app:"netconfig",
  listen:{ifaces:async()=>({ok:true,platform:"linux",ifaces:[{name:"eth0",mac:"a4:bb:6d:11:22:33",ip:"10.20.0.55",mask:"255.255.255.0",wifi:false},{name:"wlan0",mac:"a4:bb:6d:11:22:34",ip:"",wifi:true}]}),
    neighbours:async(o,h)=>{window.__listen=o;setTimeout(()=>h.found({...window.__NB,at:Date.now(),first:true}),300);setTimeout(()=>h.end({count:1,why:"time"}),900);return{ok:true,id:"l1",live:true,seconds:o.seconds||65};},
    jack:async(o,h)=>{window.__jack=o;const S=[["link",{state:"ok",iface:"eth0",up:true,speed:"1 Gbps",duplex:"full",ip:"10.20.0.55"}],
      ["dhcp",{state:"fail",servers:[{server:"10.20.0.1",ip:"10.20.0.55",ms:18,router:"10.20.0.1",dns:["10.20.0.1"]},{server:"192.168.0.1",ip:"192.168.0.100",ms:31,router:"192.168.0.1",dns:[]}],rogue:["192.168.0.1"],firstMs:18}],
      ["gateway",{state:"ok",gw:"10.20.0.1",sent:4,got:4,avg:0.6,max:1.1}],["dns",{state:"ok",name:"www.google.com",servers:[{server:"10.20.0.1",ok:true,ms:12}]}],
      ["targets",{state:"ok",targets:[{host:"1.1.1.1",port:443,ok:true,ms:9}]}]];
      (async()=>{for(const [k,x] of S){h.step({k,state:"run"});await new Promise(r=>setTimeout(r,60));h.step({k,...x});}h.end({});})();return{ok:true,id:"j1"};},
    dhcp:async()=>({ok:true,servers:[],rogue:[]}),stop:async(id)=>{window.__stopped=id;return{ok:true};},
    capture:async(o,h)=>{window.__cap=o;setTimeout(()=>h.end({ok:true,file:"/home/u/Downloads/NetConfig quick capture 2026-12-23-03-50-00.pcapng",size:482113,seconds:30,summary:{frames:1840,bytes:482113,
      proto:[["HTTPS",1200],["DNS",210],["ARP",88],["SSDP",40]],talkers:[["10.20.0.55",300000],["203.0.113.9",150000]],convs:[["10.20.0.55 > 203.0.113.9:443 TCP",250000]],dns:[["portal.hotel.test",12],["www.google.com",4]],sni:[["portal.hotel.test",6]],
      resets:31,syns:60,synacks:42,unanswered:18,bcast:140,arp:88,arpReq:70,dhcp:0,icmp:4,lldp:2,stp:15,ipv6:20}}),300);return{ok:true,id:"c1",file:"x",seconds:o.seconds};},show:async(f)=>{window.__shown=f;return{ok:true};},
    watch:async(o,h)=>{window.__watch=o;const E=[{kind:"info",level:"info",text:"Watching eth0, gateway 10.20.0.1."},{kind:"dhcp",level:"info",server:"10.20.0.1",text:"DHCP server 10.20.0.1 answered."},
      {kind:"dhcp",level:"alarm",server:"192.168.0.1",text:"Rogue DHCP server: 192.168.0.1 (MAC c0:ff:ee:00:00:01) is handing out addresses."},{kind:"arp",level:"alarm",text:"IP conflict: 10.20.0.50 is used by both 00:11:22:33:44:55 and 00:11:22:33:44:66."}];
      E.forEach((e,i)=>setTimeout(()=>h.found({at:Date.now(),...e}),100*(i+1)));return{ok:true,id:"w1",iface:"eth0"};}},
  net:{interfaces:async()=>[],wol:async(o)=>{window.__wol.push(o);return{ok:true,sent:["10.20.0.255:"+(o.port||9),"255.255.255.255:"+(o.port||9)]};},
    tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},wifi:{whoami:async()=>({ok:true})},services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const W = (p, ms = 400) => p.waitForTimeout(ms);
const page = async (desk) => { const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
  await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
  await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${desk ? stub : ""}` + mock);
  p.on("pageerror", e => bad("pageerror: " + e.message)); await p.goto(APP); await W(p, 2500); return p; };
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };
const tool = async (p, k) => { await p.click('#netConfig [data-rib="tools"]'); await W(p, 300); await p.click(`#ncfToolbox [data-tool="${k}"]`); await W(p, 500); };

let p = await page(true);
await p.click('#netConfig [data-rib="tools"]'); await W(p, 400);
for (const k of ["switchport", "jacktest", "wol"]) if (!(await p.locator(`#ncfToolbox [data-tool="${k}"]`).count())) bad("no card " + k);
ok("the 3 new tools each have a card");
await p.fill("#ncfToolSearch", "lldp"); await W(p, 200);
if ((await p.locator("#ncfToolbox [data-tool]").first().getAttribute("data-tool")) === "switchport") ok('searching "lldp" finds Which port am I on?'); else bad("search lldp");
await p.fill("#ncfToolSearch", "rogue dhcp"); await W(p, 200);
if ((await p.locator("#ncfToolbox [data-tool]").first().getAttribute("data-tool")) === "jacktest") ok('searching "rogue dhcp" finds Network jack test'); else bad("search rogue");
await p.fill("#ncfToolSearch", "magic packet"); await W(p, 200);
if ((await p.locator("#ncfToolbox [data-tool]").first().getAttribute("data-tool")) === "wol") ok('searching "magic packet" finds Wake-on-LAN'); else bad("search wol");
await p.fill("#ncfToolSearch", "");

// ---- Switch port finder ----
await tool(p, "switchport");
if ((await p.locator("#ncfPfIface").inputValue()) === "eth0") ok("the wired adapter is chosen first"); else bad("iface");
await p.click("#ncfPfGo"); await W(p, 150);
if (await p.locator("#ncfPfWait").count()) ok("it shows it is listening, with the time left"); else bad("no wait");
await W(p, 1100);
const card = await p.locator('[data-neighbour="LLDP"]').innerText().catch(() => "");
if (/SW-Floor2/.test(card) && /Gi1\/0\/24/.test(card) && /VLAN\s*20/.test(card) && /Room 214 wall jack/.test(card) && /110/.test(card) && /10\.20\.0\.2/.test(card) && /15\.4 W/.test(card)) ok("the switch, port, VLAN, voice VLAN, description, address and PoE are shown"); else bad("card " + card);
if ((await p.evaluate(() => window.__listen)).iface === "eth0") ok("it listens on the chosen adapter"); else bad("listen opts");
await shot(p, "1-switch-port-finder");

// ---- Network jack test ----
await tool(p, "jacktest");
await p.fill("#ncfJtExpect", "10.20.0.1"); await p.click("#ncfJtGo"); await W(p, 1600);
const st = await p.locator("#ncfJtSteps [data-step]").evaluateAll(l => l.map(e => `${e.getAttribute("data-step")}=${e.getAttribute("data-state")}`).join());
if (st === "link=ok,dhcp=fail,gateway=ok,dns=ok,targets=ok,switch=ok") ok("every step reports: link, DHCP, gateway, DNS, targets, switch port"); else bad("steps " + st);
const dh = await p.locator('#ncfJtSteps [data-step="dhcp"]').innerText();
if (/192\.168\.0\.1/.test(dh) && /ROGUE/.test(dh) && /2 DHCP servers answered/.test(dh)) ok("a second DHCP server is flagged as rogue, with what to do"); else bad("dhcp " + dh);
if ((await p.locator("#ncfJtVerdict").getAttribute("data-verdict")) === "fail") ok("the verdict says the jack has a problem"); else bad("verdict");
if (/Gi1\/0\/24/.test(await p.locator('#ncfJtSteps [data-step="switch"]').innerText())) ok("the switch port comes from the switch's LLDP"); else bad("switch step");
if ((await p.evaluate(() => window.__jack)).expectDhcp === "10.20.0.1") ok("the right DHCP server is passed to the test"); else bad("expect");
await shot(p, "2-network-jack-test");

// ---- Wake-on-LAN ----
await tool(p, "wol");
await p.fill("#ncfWolMac", "0011.2233.4455"); await p.fill("#ncfWolIp", "10.20.0.80"); await p.fill("#ncfWolName", "Front desk PC");
await p.click("#ncfWolGo"); await W(p, 300);
const w0 = (await p.evaluate(() => window.__wol))[0] || {};
if (w0.mac === "0011.2233.4455" && w0.ip === "10.20.0.80" && w0.port === 9) ok("Wake it sends the MAC and last IP to the app, port 9"); else bad("wol " + JSON.stringify(w0));
if (/sent to 10\.20\.0\.255:9/.test(await p.locator("#ncfWolLog").innerText())) ok("it says where the magic packet went"); else bad("log");
await p.click("#ncfWolSave"); await W(p, 200);
if (/Front desk PC[\s\S]*00:11:22:33:44:55/.test(await p.locator("#ncfWolList").innerText())) ok("a computer is saved to the list, MAC written with colons"); else bad("list");
await p.click('#ncfWolList [data-waker] button:has-text("Wake")'); await W(p, 300);
if ((await p.evaluate(() => window.__wol.length)) === 2) ok("Wake on a saved computer sends again"); else bad("wake saved");
await p.fill("#ncfWolMac", "12:34"); await p.click("#ncfWolGo"); await W(p, 200);
if (/MAC address, like/.test(await p.locator("#ncfWolLog").innerText()) && (await p.evaluate(() => window.__wol.length)) === 2) ok("a wrong MAC is refused before sending"); else bad("bad mac");
await shot(p, "3-wake-on-lan");
const kept = await p.evaluate(() => localStorage.getItem("netconfig.wol"));
if (/Front desk PC/.test(kept || "")) ok("the list is kept for next time"); else bad("kept");

// ---- Rogue DHCP and IP conflict watch ----
await tool(p, "netwatch");
await p.fill("#ncfNwAllowed", "10.20.0.1"); await p.click("#ncfNwGo"); await W(p, 700);
const wl = await p.locator("#ncfNwLog").innerText().catch(() => "");
if (/Rogue DHCP server: 192\.168\.0\.1/.test(wl) && /IP conflict/.test(wl)) ok("the watch lists a rogue DHCP server and an IP conflict as they come"); else bad("watch log " + wl);
if (/2 alarms/.test(await p.locator('[data-nw="alarms"]').innerText()) && /10\.20\.0\.1, 192\.168\.0\.1/.test(await p.locator('[data-nw="servers"]').innerText())) ok("it counts the alarms and the DHCP servers heard"); else bad("watch stats");
if ((await p.evaluate(() => window.__watch)).allowed === "10.20.0.1") ok("the allowed DHCP servers are passed to the watch"); else bad("allowed");
await shot(p, "4-network-watch");
await p.click("#ncfNwStop"); await W(p, 200); if ((await p.evaluate(() => window.__stopped)) === "w1") ok("Stop watching ends it"); else bad("stop watch");

// ---- Quick capture ----
await p.evaluate(() => { window.__SAMPLE = async (prompt, o) => { window.__aiPrompt = prompt; const t = "Most traffic is HTTPS to portal.hotel.test. 31 TCP resets and 18 unanswered connections are worth a look."; o.onText({ text: t }); return { text: t }; }; });
await tool(p, "qcapture");
await p.fill("#ncfQcFilter", "host 10.20.0.55"); await p.click("#ncfQcGo"); await W(p, 700);
if ((await p.evaluate(() => window.__cap)).filter === "host 10.20.0.55") ok("the capture filter and adapter go to the app"); else bad("cap opts");
const qs = await p.locator("#ncfQcStats").innerText().catch(() => "");
if (/1840/.test(qs) && /31/.test(qs) && /18/.test(qs)) ok("the summary shows frames, TCP resets and unanswered connections"); else bad("qc stats " + qs);
if (/portal\.hotel\.test/.test(await p.locator('[data-qc="sni"]').innerText()) && /HTTPS/.test(await p.locator('[data-qc="proto"]').innerText())) ok("protocols and sites opened are listed"); else bad("qc tables");
await p.click("#ncfQcAsk"); await W(p, 400);
const pr = await p.evaluate(() => window.__aiPrompt || "");
if (/31 resets/.test(pr) && /portal\.hotel\.test/.test(pr) && /host 10\.20\.0\.55/.test(pr) && /worth a look/.test(await p.locator("#ncfQcAns").innerText())) ok("Explain sends the summary (not the packets) to the AI and shows its answer"); else bad("ai " + pr.slice(0, 200));
await shot(p, "5-quick-capture");

// ---- Topology map ----
const CDP = "CORE1#show cdp neighbors detail\n-------------------------\nDevice ID: SW-Floor2.hotel.local\nEntry address(es):\n  IP address: 10.20.0.2\nPlatform: cisco C9200L-24P-4G,  Capabilities: Switch IGMP\nInterface: TenGigabitEthernet1/1/1,  Port ID (outgoing port): TenGigabitEthernet1/1/1\n-------------------------\nDevice ID: AP-Lobby\nEntry address(es):\n  IP address: 10.10.0.40\nPlatform: cisco AIR-AP2802I,  Capabilities: Trans-Bridge\nInterface: GigabitEthernet1/0/10,  Port ID (outgoing port): GigabitEthernet0\nCORE1#";
await tool(p, "topology");
await p.click("#ncfTopoPaste"); await p.fill("#ncfTopoText", CDP); await p.click("#ncfTopoAdd"); await W(p, 300);
const nodes = await p.locator("#ncfTopoSvg [data-node]").evaluateAll(l => l.map(e => e.getAttribute("data-node")).sort().join());
if (nodes === "AP-Lobby,CORE1,SW-Floor2") ok("pasted CDP output draws the device and its 2 neighbours (domain names shortened)"); else bad("nodes " + nodes);
if (/Te1\/1\/1/.test(await p.locator("#ncfTopoSvg").innerHTML())) ok("ports are written at each end of a link, in short form"); else bad("ports");
await p.click("#ncfTopoMe"); await W(p, 300);
if (await p.locator('#ncfTopoSvg [data-link="This computer|SW-Floor2"]').count()) ok("Add this computer joins the laptop to the switch Which port am I on? heard"); else bad("me link");
await p.click('#ncfTopoSvg [data-node="CORE1"]'); await W(p, 200);
if (/Te1\/1\/1 to SW-Floor2/.test(await p.locator("#ncfTopoSel").innerText())) ok("clicking a device lists its ports and what is on each"); else bad("sel " + await p.locator("#ncfTopoSel").innerText().catch(() => ""));
await shot(p, "6-topology-map");
if (/CORE1/.test(await p.evaluate(() => localStorage.getItem("netconfig.topology")) || "")) ok("the map is kept for next time"); else bad("topo kept");

// ---- as a web page: it says these need the desktop app ----
const w = await page(false);
await tool(w, "switchport"); if (await w.locator("#ncfPfDesktop").count()) ok("as a web page, Which port am I on? says it needs the desktop app"); else bad("web sp");
await tool(w, "wol"); if (await w.locator("#ncfPfDesktop").count()) ok("as a web page, Wake-on-LAN says it needs the desktop app"); else bad("web wol");

await b.close();
console.log(errors.length ? `FAIL ${errors.length}` : "PASS"); process.exit(errors.length ? 1 : 0);
