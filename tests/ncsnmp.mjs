// SNMP tools (market report, Dec 2026, Must #8): the four SNMP cards on Tools, the MIB browser (tree, search, a MIB file
// loaded, Get and Set), SNMP walk (presets, table view, filter, CSV), the trap receiver (traps named and coloured, v3
// users, filter, CSV) and the live graphs (interface rates from counters, CPU and memory). The desktop app's engine is a
// stand-in here, a small agent in the page; electron/snmp.js has its own test against a real agent: scripts/test-snmp.cjs.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, SHOTS = process.env.SHOTS || "";
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8");
// A switch with 8 ports whose counters grow by a fixed amount each reading, a Cisco CPU and memory pool.
const stub = `(()=>{const S=window.__snmpLog=[];const TL=new Set();let polls=0;
const str=(oid,v)=>({oid,type:"OctetString",value:v,text:true,hex:""}),int=(oid,v)=>({oid,type:"Integer",value:v}),g=(oid,v)=>({oid,type:"Gauge32",value:v});
const M={};const put=(r)=>{M[r.oid]=r};
put(str("1.3.6.1.2.1.1.1.0","Cisco IOS Software, C2960X Software, Version 15.2(7)E8"));put({oid:"1.3.6.1.2.1.1.2.0",type:"OID",value:"1.3.6.1.4.1.9.1.1208"});put({oid:"1.3.6.1.2.1.1.3.0",type:"TimeTicks",value:93784500});
put(str("1.3.6.1.2.1.1.5.0","SW-Lobby"));put(str("1.3.6.1.2.1.1.6.0","Lobby rack"));
for(let i=1;i<=8;i++){put(str("1.3.6.1.2.1.2.2.1.2."+i,"GigabitEthernet1/0/"+i));put(int("1.3.6.1.2.1.2.2.1.3."+i,6));put(g("1.3.6.1.2.1.2.2.1.5."+i,1e9));put(int("1.3.6.1.2.1.2.2.1.7."+i,i==8?2:1));put(int("1.3.6.1.2.1.2.2.1.8."+i,i<=6?1:2));
  put({oid:"1.3.6.1.2.1.2.2.1.6."+i,type:"OctetString",value:"00:1a:2b:3c:4d:0"+i,hex:"00:1a:2b:3c:4d:0"+i,text:false});put(str("1.3.6.1.2.1.31.1.1.1.1."+i,"Gi1/0/"+i));put(str("1.3.6.1.2.1.31.1.1.1.18."+i,i==1?"Uplink to core":""));put(g("1.3.6.1.2.1.31.1.1.1.15."+i,1000));
  put({oid:"1.3.6.1.2.1.2.2.1.14."+i,type:"Counter32",value:0});put({oid:"1.3.6.1.2.1.2.2.1.20."+i,type:"Counter32",value:0})}
put(g("1.3.6.1.4.1.9.9.109.1.1.1.1.6.1",23));put(str("1.3.6.1.4.1.9.9.48.1.1.1.2.1","Processor"));put(g("1.3.6.1.4.1.9.9.48.1.1.1.5.1",30e6));put(g("1.3.6.1.4.1.9.9.48.1.1.1.6.1",70e6));
for(let i=1;i<=8;i++)put(int("1.3.6.1.2.1.17.1.4.1.2."+i,i));
const QP="1.3.6.1.2.1.17.7.1.2.2.1.2",QS="1.3.6.1.2.1.17.7.1.2.2.1.3",ARP="1.3.6.1.2.1.4.22.1.2";
window.__fdb=(l)=>{for(const k of Object.keys(M))if(k.startsWith(QP+".")||k.startsWith(QS+".")||k.startsWith(ARP+"."))delete M[k];
 for(const [vlan,mac,bport,ip] of l){const d=mac.split(":").map(h=>parseInt(h,16)).join(".");put(int(QP+"."+vlan+"."+d,bport));put(int(QS+"."+vlan+"."+d,3));
  if(ip)put({oid:ARP+".5."+ip,type:"OctetString",value:mac,hex:mac,text:false})}};
const cmp=(a,b)=>{const x=a.split(".").map(Number),y=b.split(".").map(Number);for(let i=0;i<Math.min(x.length,y.length);i++)if(x[i]!==y[i])return x[i]-y[i];return x.length-y.length};
const counters=(root)=>{const out=[];for(let i=1;i<=8;i++){const up=i<=6?1:0;out.push({oid:root+"."+i,type:"Counter64",value:String(BigInt(polls)*BigInt(up*i)*12500000n)})}return out};
const under=(r)=>Object.keys(M).filter(o=>o===r||o.startsWith(r+".")).sort(cmp).map(o=>M[o]);
const rowsOf=(r)=>r==="1.3.6.1.2.1.31.1.1.1.6"||r==="1.3.6.1.2.1.31.1.1.1.10"?counters(r):under(r);
const auth=(t)=>t.version==="3"?(t.v3.user==="ops"&&t.v3.authPass==="authpass123"):t.community==="hotel";
const no={ok:false,message:"No answer from the device. Check the address, the community, that SNMP is on, and that UDP 161 isn't blocked."};
window.netconfigDesktop={app:"netconfig",snmp:{
 get:async(t,oids)=>{S.push(["get",t,oids]);if(!auth(t))return no;return{ok:true,rows:oids.map(o=>M[o]||{oid:o,type:"NoSuchObject",value:null})}},
 next:async(t,oids)=>{if(!auth(t))return no;return{ok:true,rows:oids.map(o=>{const k=Object.keys(M).sort(cmp).find(x=>cmp(x,o)>0);return k?M[k]:{oid:o,type:"EndOfMibView",value:null}})}},
 set:async(t,items)=>{S.push(["set",t,items]);if(t.community!=="hotel")return{ok:false,message:"noAccess: this community or user can't do that (1.3.6.1.2.1.1.6.0)"};for(const i of items)M[i.oid]=str(i.oid,i.value);return{ok:true,rows:items.map(i=>M[i.oid])}},
 table:async(t,roots)=>{if(!auth(t))return no;if(roots.includes("1.3.6.1.2.1.31.1.1.1.6")&&roots.includes("1.3.6.1.2.1.31.1.1.1.10")&&!roots.includes("1.3.6.1.2.1.2.2.1.2"))polls++;const tables={};for(const r of roots)tables[r]=rowsOf(r);return{ok:true,tables}},
 walk:async(t,root,h)=>{S.push(["walk",t,root]);if(!auth(t))return no;const rows=under(root);setTimeout(()=>{h.rows(rows.slice(0,Math.ceil(rows.length/2)));setTimeout(()=>{h.rows(rows.slice(Math.ceil(rows.length/2)));h.end({ok:true,count:rows.length,ms:42})},30)},30);return{ok:true,id:"w1"}},
 stop:async()=>({ok:true}),
 traps:{start:async(o)=>{window.__trapOpts=o;return o.port===162?{ok:false,code:"EACCES",message:"UDP port 162 can't be opened. On Mac and Linux, ports under 1024 need the administrator, or another program is using it. Try port 1162 and send the traps there."}:{ok:true,port:o.port}},
  stop:async()=>({ok:true}),status:async()=>({ok:true,running:false,port:162}),send:async(o)=>{window.__sentTrap=o;setTimeout(()=>{for(const f of TL)f({at:Date.now(),from:"127.0.0.1",version:"2c",community:"public",kind:"trap",trapOid:o.trapOid,uptime:5,binds:o.binds.map(b=>({oid:b.oid,type:"Integer",value:b.value}))})},20);return{ok:true}},
  onTrap:(f)=>{TL.add(f);window.__trap=(e)=>{for(const g of TL)g(e)};return()=>TL.delete(f)}}},
 look:{probe:async()=>({ok:true}),snmp:async()=>({ok:true})},
 net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},wifi:{whoami:async()=>({ok:true})},services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};})();`;
const W = (p, ms = 400) => p.waitForTimeout(ms);
const page = async (desk) => { const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: SHOTS ? 2 : 1, permissions: ["clipboard-read", "clipboard-write"] })).newPage();
  await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
  await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${desk ? stub : ""}` + mock);
  p.on("pageerror", e => bad("pageerror: " + e.message)); await p.goto(APP); await W(p, 2500); return p; };
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };
const txt = (p, s) => p.locator(s).innerText().catch(() => "");

// ---- Tools: the SNMP category ----
let p = await page(true);
await p.click('#netConfig [data-rib="tools"]'); await W(p, 400);
const secs = await p.locator("#ncfRestTools [data-groupsec]").evaluateAll(l => l.map(e => e.getAttribute("data-groupsec")));
if (secs.includes("snmp") && secs.indexOf("snmp") === secs.indexOf("test") + 1) ok("Tools: an SNMP category, after Test & monitor"); else bad("sections " + secs);
const cards = await p.locator('#ncfRestTools [data-groupsec="snmp"] [data-tool]').evaluateAll(l => l.map(e => e.getAttribute("data-tool")).join());
if (cards === "snmpgraph,snmpmib,snmpwalk,snmptrap,snmpports") ok("its five cards: graphs, MIB browser, SNMP walk, trap receiver, switch port map"); else bad("snmp cards " + cards);
await p.fill("#ncfToolSearch", "mrtg"); await W(p, 200);
if ((await p.locator("#ncfToolbox [data-tool]").first().getAttribute("data-tool")) === "snmpgraph") ok('searching "mrtg" finds the interface graphs'); else bad("search mrtg");
await p.fill("#ncfToolSearch", "snmptrapd"); await W(p, 200);
if ((await p.locator("#ncfToolbox [data-tool]").first().getAttribute("data-tool")) === "snmptrap") ok('searching "snmptrapd" finds the trap receiver'); else bad("search trapd");
await p.fill("#ncfToolSearch", "");

// ---- MIB browser ----
await p.click('#ncfToolbox [data-tool="snmpmib"]'); await W(p, 500);
if (await p.locator('#ncfSnmp [data-sub="snmpmib"][aria-selected="true"]').count() && /SNMP tools/.test(await txt(p, '[data-toolhead]'))) ok("the MIB browser card opens SNMP tools on the MIB browser"); else bad("open mib");
if ((await txt(p, "#ncfMibName")) === "sysName" && /1\.3\.6\.1\.2\.1\.1\.5/.test(await txt(p, "#ncfMibOid"))) ok("it starts on sysName, with its OID, syntax and what it is"); else bad("mib start");
await p.fill("#ncfSnmpHost", "10.0.0.2"); await p.fill("#ncfSnmpCommunity", "wrong"); await p.click("#ncfSnmpTest"); await W(p, 300);
if (/No answer/.test(await txt(p, "#ncfSnmpInfo"))) ok("Test with a wrong community says what to check"); else bad("test wrong");
await p.fill("#ncfSnmpCommunity", "hotel"); await p.click("#ncfSnmpTest"); await W(p, 300);
const info = await txt(p, "#ncfSnmpInfo");
if (/SW-Lobby/.test(info) && /Cisco/.test(info) && /10d 20h/.test(info) && /Lobby rack/.test(info)) ok("Test names the device: name, maker from sysObjectID, uptime and location"); else bad("test info " + info);
if (!(await p.evaluate(() => localStorage.getItem("netconfig.snmp") || "")).includes("hotel")) ok("the community isn't saved on disk (kept until NetConfig closes)"); else bad("community saved");
await p.click("#ncfMibGet"); await W(p, 300);
if (/sysName\.0\s+SW-Lobby/.test(await txt(p, "#ncfMibOut"))) ok("Get reads sysName.0"); else bad("get");
await p.fill("#ncfMibSetValue", "Lobby rack 2"); await p.click("#ncfMibSet"); await W(p, 300);
const lastSet = await p.evaluate(() => window.__snmpLog.filter(x => x[0] === "set").pop());
if (lastSet && lastSet[2][0].oid === "1.3.6.1.2.1.1.5.0" && lastSet[2][0].type === "OctetString" && lastSet[2][0].value === "Lobby rack 2") ok("Set sends the new value as an OctetString, on instance .0"); else bad("set " + JSON.stringify(lastSet));
await p.fill("#ncfMibSearch", "ifOperStatus"); await W(p, 200);
if (await p.locator('#ncfMibHits [data-hit="ifOperStatus"]').count()) ok("search finds ifOperStatus"); else bad("search hit");
await p.press("#ncfMibSearch", "Enter"); await W(p, 300);
if ((await txt(p, "#ncfMibName")) === "ifOperStatus" && /up\(1\)/.test(await txt(p, "#ncfMibNode")) && await p.locator('#ncfMibTree [aria-selected="true"][data-node="ifOperStatus"]').count()) ok("Enter opens it in the tree, with its values up(1), down(2)…"); else bad("go ifOper");
await p.click("#ncfMibWalk"); await W(p, 300);
const mo = await txt(p, "#ncfMibOut");
if (/ifOperStatus\.1\s+up\(1\)/.test(mo) && /ifOperStatus\.7\s+down\(2\)/.test(mo)) ok("Walk from here lists each port's status in words"); else bad("walk here " + mo.slice(0, 200));
await shot(p, "1-mib-browser");
// a MIB file loaded from this computer names a maker's own objects
const mibText = `HOTEL-MIB DEFINITIONS ::= BEGIN
IMPORTS MODULE-IDENTITY, OBJECT-TYPE, Integer32, enterprises FROM SNMPv2-SMI;
hotelMIB MODULE-IDENTITY LAST-UPDATED "202612200000Z" ORGANIZATION "Hotel IT" CONTACT-INFO "it" DESCRIPTION "Test MIB." ::= { enterprises 99999 }
hotelRooms OBJECT IDENTIFIER ::= { hotelMIB 1 }
hotelRoomsOnline OBJECT-TYPE SYNTAX Integer32 (0..5000) MAX-ACCESS read-only STATUS current DESCRIPTION "Guest rooms with a device online." ::= { hotelRooms 1 }
hotelPortalState OBJECT-TYPE SYNTAX INTEGER { up(1), degraded(2), down(3) } MAX-ACCESS read-write STATUS current DESCRIPTION "-- not a comment --The guest portal." ::= { hotelRooms 2 }
END`;
await p.setInputFiles("#ncfMibFile", { name: "HOTEL-MIB.my", mimeType: "text/plain", buffer: Buffer.from(mibText) }); await W(p, 300);
if (/HOTEL-MIB \(4\)/.test(await txt(p, "#ncfMibMsg")) && /HOTEL-MIB/.test(await txt(p, "#ncfMibMods"))) ok("a MIB file loads: HOTEL-MIB with its 4 objects"); else bad("load " + await txt(p, "#ncfMibMsg"));
await p.fill("#ncfMibSearch", "hotelPortalState"); await p.press("#ncfMibSearch", "Enter"); await W(p, 300);
const nd = await txt(p, "#ncfMibNode");
if (/1\.3\.6\.1\.4\.1\.99999\.1\.2/.test(nd) && /degraded\(2\)/.test(nd) && /read-write/.test(nd) && /The guest portal/.test(nd)) ok("its objects get their OID, values, access and description"); else bad("loaded node " + nd.slice(0, 300));
await p.reload(); await W(p, 2500);
if ((await p.evaluate(() => localStorage.getItem("netconfig.mibs") || "")).includes("hotelPortalState")) ok("loaded MIBs are kept on this computer"); else bad("mib kept");

// ---- SNMP walk ----
p.on("dialog", d => d.accept());
await p.click('#netConfig [data-rib="tools"]'); await W(p, 300); await p.click('#ncfToolbox [data-tool="snmpwalk"]'); await W(p, 500);
if ((await p.inputValue("#ncfSnmpHost")) === "10.0.0.2") ok("the device is remembered (without its community)"); else bad("host kept");
await p.fill("#ncfSnmpCommunity", "hotel");
await p.click('#ncfWalkPresets [data-preset="ifTable"]'); await W(p, 400);
const grid = await txt(p, "#ncfWalkOut");
if (/ifDescr/.test(grid) && /ifOperStatus/.test(grid) && /GigabitEthernet1\/0\/8/.test(grid) && /ethernetCsmacd\(6\)/.test(grid) && /^\d+ objects?/.test(await txt(p, "#ncfWalkCount"))) ok("the Interfaces preset walks ifTable and shows it as a table, one row per port"); else bad("walk grid " + grid.slice(0, 200));
await shot(p, "2-walk-table");
await p.click('[data-view="list"]'); await p.fill("#ncfWalkFilter", "lobby"); await W(p, 200);
await p.fill("#ncfWalkQ", "system"); await p.click("#ncfWalkGo"); await W(p, 300); await p.fill("#ncfWalkFilter", "lobby"); await W(p, 200);
const lst = await txt(p, "#ncfWalkOut");
if (/sysName\.0/.test(lst) && /sysLocation\.0/.test(lst) && !/sysDescr/.test(lst)) ok("List view with a filter: only the objects that match"); else bad("filter " + lst);
await p.click("#ncfWalkCsv"); await W(p, 200);
const csv = await p.evaluate(async () => window.__lastBlob ? await window.__lastBlob.text() : "");
if (/^OID,Name,Type,Value/.test(csv) && /1\.3\.6\.1\.2\.1\.1\.5\.0,sysName\.0,OctetString,SW-Lobby/.test(csv)) ok("CSV export of the shown rows"); else bad("csv " + csv.slice(0, 200));
await p.fill("#ncfWalkQ", "notAThing"); await p.click("#ncfWalkGo"); await W(p, 200);
if (/isn't an OID or a name/.test(await txt(p, "#ncfWalkErr"))) ok("a name the MIB doesn't know is said plainly"); else bad("bad name");

// ---- trap receiver ----
await p.click('#ncfSnmp [data-sub="snmptrap"]'); await W(p, 300);
await p.fill("#ncfTrapPort", "162"); await p.click("#ncfTrapStart"); await W(p, 300);
if (/port 162 can't be opened/.test(await txt(p, "#ncfTrapErr")) && /1162/.test(await txt(p, "#ncfTrapErr"))) ok("port 162 refused: the message says why and offers 1162"); else bad("162 err");
await p.fill("#ncfTrapPort", "1162"); await p.fill("#ncfTrapComm", "public, traps");
await p.click('button:has-text("v3 users")'); await p.click("#ncfTrapAddUser"); await W(p, 100);
await p.locator('#ncfTrapUsers [aria-label="Trap user"]').fill("ops"); await p.locator('#ncfTrapUsers input[type="password"]').first().fill("authpass123");
await p.click("#ncfTrapStart"); await W(p, 300);
const topts = await p.evaluate(() => window.__trapOpts);
if (/Receiving on UDP 1162/.test(await txt(p, "#ncfTrapState")) && topts.communities.join() === "public,traps" && topts.users[0].user === "ops" && topts.users[0].authPass === "authpass123") ok("receiving on 1162 with two communities and a v3 user"); else bad("trap start " + JSON.stringify(topts));
if (!(await p.evaluate(() => localStorage.getItem("netconfig.snmpTraps") || "")).includes("authpass123")) ok("the v3 password isn't saved on disk"); else bad("trap pass saved");
await p.click("#ncfTrapTest"); await W(p, 300);
await p.evaluate(() => { const t = Date.now();
  window.__trap({ at: t, from: "10.0.0.2", version: "2c", community: "public", kind: "trap", trapOid: "1.3.6.1.6.3.1.1.5.4", uptime: 99, binds: [{ oid: "1.3.6.1.2.1.2.2.1.1.3", type: "Integer", value: 3 }, { oid: "1.3.6.1.2.1.2.2.1.8.3", type: "Integer", value: 1 }] });
  window.__trap({ at: t, from: "10.0.0.9", version: "1", community: "public", kind: "trap", trapOid: "1.3.6.1.6.3.1.1.5.1", generic: "coldStart", enterprise: "1.3.6.1.4.1.9", agent: "10.0.0.9", uptime: 5, binds: [] });
  window.__trap({ at: t, from: "10.0.0.5", version: "3", user: "nobody", error: 'A v3 message from user "nobody", who isn\'t in the receiver\'s v3 users.' });
  window.__trap({ at: t, from: "10.0.0.7", version: "2c", community: "public", kind: "inform", trapOid: "1.3.6.1.4.1.99999.0.1", uptime: 5, binds: [{ oid: "1.3.6.1.4.1.99999.1.2.0", type: "Integer", value: 3 }] }); }); await W(p, 200);
const tl = await txt(p, "#ncfTrapList");
if (/linkDown/.test(tl) && /ifOperStatus\.1 = down\(2\)/.test(tl) && /linkUp/.test(tl) && /coldStart/.test(tl) && /Couldn't read this message/.test(tl) && /inform, answered/.test(tl) && /hotelPortalState\.0 = down\(3\)/.test(tl)) ok("traps are named: the test linkDown, linkUp, coldStart, an unknown v3 user, and an inform named by the loaded MIB"); else bad("trap list " + tl);
const stats = await p.locator("[data-traps]").evaluateAll(l => l.map(e => e.innerText.split("\n").pop()).join());
if (stats === "5,2,1,1") ok("the counts: 5 traps, 2 down or failed, 1 up, 1 restart"); else bad("stats " + stats);
await p.locator('#ncfTrapList [data-trap="linkUp"] button').first().click(); await W(p, 200);
if (/Trap OID 1\.3\.6\.1\.6\.3\.1\.1\.5\.4/.test(tl + await txt(p, "#ncfTrapList")) && /A port came up/.test(await txt(p, "#ncfTrapList"))) ok("a trap opens to show every value and what the trap means"); else bad("trap open");
await shot(p, "3-traps");
await p.fill("#ncfTrapFilter", "10.0.0.9"); await W(p, 200);
if ((await p.locator("#ncfTrapList [data-trap]").count()) === 1) ok("the filter finds the traps of one device"); else bad("trap filter");
await p.fill("#ncfTrapFilter", ""); await p.click("#ncfTrapCsv"); await W(p, 200);
const tcsv = await p.evaluate(async () => await window.__lastBlob.text());
if (/^Time,From,Version/.test(tcsv) && /10\.0\.0\.2,2c,public,linkUp,1\.3\.6\.1\.6\.3\.1\.1\.5\.4/.test(tcsv)) ok("traps export as CSV"); else bad("trap csv " + tcsv.slice(0, 300));

// ---- live graphs ----
await p.click('#ncfSnmp [data-sub="snmpgraph"]'); await W(p, 300);
await p.selectOption('[aria-label="Read every"]', "5"); await p.click("#ncfGraphStart"); await W(p, 1500);
if (/8 interfaces · 64-bit counters/.test(await txt(p, "#ncfGraphState"))) ok("graphs start: 8 interfaces, read with 64-bit counters"); else bad("graph state " + await txt(p, "#ncfGraphState"));
await W(p, 11000);
const it = await txt(p, "#ncfIfTable");
// port 3 grows 3 × 12.5 MB per reading = 37.5 MB in 5 s = 60 Mb/s each way
if (/Gi1\/0\/1[\s\S]*Uplink to core/.test(it) && /Gi1\/0\/3[\s\S]*?60\.0 Mb\/s/.test(it) && /Shut down/.test(it) && /6\.0%/.test(it)) ok("each port's rate from its counters (Gi1/0/3: 60 Mb/s, 6% of 1G), alias, and shut down ports"); else bad("if table " + it.slice(0, 600));
const graphs = await p.locator("#ncfIfGraphs [data-graph]").evaluateAll(l => l.map(e => e.getAttribute("data-graph")).join());
if (graphs === "Gi1/0/4,Gi1/0/5,Gi1/0/6") ok("the three busiest ports that are up are graphed"); else bad("graphed " + graphs);
if (/23%/.test(await txt(p, "#ncfCpuNow")) && /Cisco/.test(await txt(p, "#ncfCpu")) && /30%/.test(await txt(p, "#ncfMemNow")) && /Processor pool/.test(await txt(p, "#ncfMem"))) ok("CPU (Cisco, 23%) and memory (Processor pool, 30%) are found and graphed"); else bad("cpu/mem " + await txt(p, "#ncfGraphSys"));
await p.locator('#ncfIfTable [aria-label="Graph Gi1/0/1"]').check(); await W(p, 200);
if (await p.locator('#ncfIfGraphs [data-graph="Gi1/0/1"]').count()) ok("ticking a port graphs it"); else bad("tick graph");
const svg = p.locator('#ncfIfGraphs [data-graph="Gi1/0/6"] svg[role=img]'); const bb = await svg.boundingBox(); await p.mouse.move(bb.x + bb.width - 20, bb.y + 40); await W(p, 200);
if (/In[\s\S]*Out/.test(await txt(p, '#ncfIfGraphs [data-graph="Gi1/0/6"] .absolute'))) ok("hovering a graph shows the time and the In and Out values"); else bad("hover");
await shot(p, "4-graphs");
await p.click("#ncfGraphStop"); await W(p, 200);
if (/Stopped/.test(await txt(p, "#ncfGraphState"))) ok("graphs stop"); else bad("stop");

// ---- switch port map (Should #33): where each device is plugged in, MAC history, moves, unknown devices ----
const up = Array.from({ length: 10 }, (_, i) => [10, "aa:bb:cc:00:00:" + String(i).padStart(2, "0"), 1]);   // 10 MACs behind the uplink, Gi1/0/1
await p.evaluate((l) => window.__fdb(l), [...up, [10, "00:50:56:11:22:33", 3, "10.0.10.33"], [20, "00:1b:21:aa:bb:cc", 4, "10.0.20.44"], [20, "00:1a:2b:3c:4d:04", 4]]);
await p.click('#ncfSnmp [data-sub="snmpports"]'); await W(p, 300);
await p.fill("#ncfSnmpHost", "10.0.0.2"); await p.fill("#ncfSnmpCommunity", "hotel"); await p.fill("#ncfPmName", "Lobby"); await p.click("#ncfPmAdd"); await W(p, 800);
const swt = await txt(p, "#ncfPmSwitches");
if (/Lobby[\s\S]*13 MAC addresses/.test(swt)) ok("a switch is added from the top bar and its MAC table read (13 MAC addresses, Q-BRIDGE-MIB)"); else bad("pm switch " + swt);
const row = await txt(p, '#ncfPmTable [data-mac="00:50:56:11:22:33"]');
if (/10\.0\.10\.33/.test(row) && /Lobby\s+Gi1\/0\/3/.test(row) && /\b10\b/.test(row)) ok("each device's IP (from ARP), switch port by name and VLAN"); else bad("pm row " + row);
if (/behind an uplink/.test(await txt(p, '#ncfPmTable [data-mac="aa:bb:cc:00:00:03"]'))) ok("devices only seen on a port with many MACs are marked behind an uplink"); else bad("uplink");
if (!(await p.locator("#ncfPmEvents").count())) ok("the first scan learns what is there without raising alerts"); else bad("first scan events");
// next scan: one device moves from Gi1/0/3 to Gi1/0/5, a new one appears on Gi1/0/6, an uplink MAC shows on the uplink only
await p.evaluate((l) => window.__fdb(l), [...up, [10, "00:50:56:11:22:33", 5, "10.0.10.33"], [20, "00:1b:21:aa:bb:cc", 4, "10.0.20.44"], [20, "00:1a:2b:3c:4d:04", 4], [10, "de:ad:be:ef:00:01", 6, "10.0.10.66"]]);
await p.click("#ncfPmScan"); await W(p, 800);
const ev = await txt(p, "#ncfPmEvents");
if (/00:50:56:11:22:33 moved from Lobby Gi1\/0\/3 to Lobby Gi1\/0\/5/.test(ev) && /New device de:ad:be:ef:00:01 \(10\.0\.10\.66\) on Lobby Gi1\/0\/6, VLAN 10/.test(ev) && (ev.match(/moved/g) || []).length === 1) ok("a move and a new device show under What changed, and nothing else"); else bad("pm events " + ev);
await p.click('[data-pm="unknown"]'); await W(p, 200);
if (/^\s*14\s*$/.test((await txt(p, '[data-pm="unknown"]')).split("\n").pop()) || /14/.test(await txt(p, '[data-pm="unknown"]'))) ok("14 devices are not in known devices yet"); else bad("unknown " + await txt(p, '[data-pm="unknown"]'));
await p.evaluate(() => { window.prompt = () => "Reception PC"; }); await p.click('[aria-label="Mark 00:50:56:11:22:33 as known"]'); await W(p, 200);
await p.click('[data-pm="known"]'); await W(p, 200);
const kn = await p.locator("#ncfPmTable [data-mac]").evaluateAll((l) => l.map((e) => e.getAttribute("data-mac")).join());
if (kn === "00:50:56:11:22:33" && /Reception PC/.test(await txt(p, "#ncfPmTable"))) ok("a device marked known gets its name and leaves the unknown list"); else bad("known " + kn);
await p.click('[data-pm="moved"]'); await W(p, 200);
if (/1 · last from Lobby Gi1\/0\/3/.test(await txt(p, "#ncfPmTable"))) ok("its move is kept in its history"); else bad("moved row");
await p.click('[data-pm="all"]'); await p.fill("#ncfPmSearch", "deadbeef"); await W(p, 200);
if ((await p.locator("#ncfPmTable [data-mac]").count()) === 1) ok("search finds a MAC typed without colons"); else bad("pm search");
const kept = await p.evaluate(() => localStorage.getItem("netconfig.portmap") || "");
if (/Reception PC/.test(kept) && /00:50:56:11:22:33/.test(kept) && !/hotel/.test(kept)) ok("history and known devices are saved, the community is not"); else bad("pm saved " + kept.slice(0, 200));
await shot(p, "5-port-map");

// ---- as a web page: the MIB tree works, asking a device needs the app ----
const w = await page(false);
await w.click('#netConfig [data-rib="tools"]'); await W(w, 300); await w.click('#ncfToolbox [data-tool="snmpmib"]'); await W(w, 500);
if (await w.locator("#ncfSnmpNoApp").count() && await w.locator("#ncfMibTree").count() && await w.locator("#ncfMibGet:disabled").count()) ok("web page: the MIB browser works, Get needs the desktop app, and says so"); else bad("web");
await w.click('#ncfSnmp [data-sub="snmptrap"]'); await W(w, 200);
if (await w.locator("#ncfSnmpNoApp").count()) ok("web page: the trap receiver says it needs the desktop app"); else bad("web traps");

await b.close();
console.log(errors.length ? `FAIL ${errors.length}` : "PASS"); process.exit(errors.length ? 1 : 0);
