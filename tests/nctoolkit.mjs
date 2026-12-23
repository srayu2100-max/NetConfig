// The report's Should and Nice items for diagnostics and servers: packet sender and listener, HTTP / REST tester,
// flow collector (NetFlow, IPFIX, sFlow) and the iperf3 server. The desktop app's answers are stand-ins here;
// electron/toolkit.js has its own test (scripts/test-toolkit.cjs) with real sockets.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, SHOTS = process.env.SHOTS || "";
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8");
const stub = `window.netconfigDesktop={app:"netconfig",
  tk:{send:async(o)=>{window.__send=o;return{ok:true,sent:o.data.length,connectMs:2,ms:9,closedByPeer:false,replies:[{from:o.host+":"+o.port,size:20,text:"SSH-2.0-Cisco-1.25\\r\\n",hex:"53 53 48"}]};},
    listen:async(o,on)=>{window.__listen=o;setTimeout(()=>{on({kind:"connect",at:Date.now(),from:"10.0.0.7:5100"});on({kind:"data",at:Date.now(),from:"10.0.0.7:5100",size:5,text:"HELLO",hex:"48 45 4c 4c 4f"});},50);return{ok:true,id:"l1",port:o.port};},
    unlisten:async()=>({ok:true}),
    http:async(o)=>{window.__http=o;return{ok:true,status:201,statusText:"Created",httpVersion:"1.1",headers:[["content-type","application/json"]],body:'{"id":7}',pretty:'{\\n  "id": 7\\n}',size:8,timings:{dns:1,connect:3,tls:9,firstByte:20,total:22},cert:{subject:"sw1",issuer:"sw1"}};},
    iperf:{start:async(o)=>{window.__iperf=o;setTimeout(()=>window.__ion&&window.__ion({text:"Server listening on "+o.port}),30);return{ok:true,port:o.port};},stop:async()=>({ok:true}),status:async()=>({ok:true,running:false}),onEvent:(f)=>{window.__ion=f;return()=>{};}},
    flow:{start:async(o)=>{window.__flowOn=true;return{ok:true,port:o.port};},stop:async()=>{window.__flowOn=false;return{ok:true};},
      summary:async()=>window.__flowOn?{ok:true,running:true,since:Date.now(),bps:4200000,bytes:52000000,flows:12,rate:[{bps:1e6},{bps:4e6}],exporters:[{ip:"10.0.0.1",version:9,waiting:false}],
        conversations:[{src:"10.1.1.20",sport:51515,dst:"142.250.1.1",dport:443,app:"HTTPS",bytes:40000000,packets:30000,proto:6}],talkers:[{host:"10.1.1.20",out:2000000,in:40000000,total:42000000}],apps:[{app:"HTTPS",bytes:40000000},{app:"DNS",bytes:12000}]}:{ok:true,running:false},onEvent:()=>()=>{}}},
  net:{interfaces:async()=>[{name:"Ethernet",ip:"192.168.1.20",cidr:"192.168.1.0/24"}],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{},pickFolder:async()=>({ok:false})},wifi:{whoami:async()=>({ok:true})},
    services:{status:async()=>({ok:true,dhcp:false,leases:[]}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}},
  diag:{files:{status:async()=>({ok:true,running:false,files:[],addresses:[]}),onEvent:()=>()=>{}}}};`;
const W = (p, ms = 400) => p.waitForTimeout(ms);
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message)); await p.goto(APP); await W(p, 2500);
const shot = async (name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };
const tool = async (k) => { await p.click('#netConfig [data-rib="tools"]'); await W(p, 300); await p.click(`#ncfToolbox [data-tool="${k}"]`); await W(p, 500); };

// ---- Packet sender ----
await tool("packet");
await p.selectOption('#ncfPacket [aria-label="Examples"]', "1"); await p.fill("#ncfPkHost", "10.0.0.1"); await p.click("#ncfPkSend"); await W(p, 300);
const s = await p.evaluate(() => window.__send);
if (s && s.proto === "tcp" && s.port === 80 && /GET \//.test(s.data)) ok("an example fills protocol, port and data; Send passes them on"); else bad("send " + JSON.stringify(s));
if (/SSH-2\.0-Cisco/.test(await p.locator("#ncfPkResults").innerText())) ok("the answer is shown with its size and time"); else bad("answer");
await shot("1-packet");
await p.click('#ncfPacketMode button:has-text("Listen")'); await p.fill("#ncfPkLPort", "9100"); await p.click("#ncfPkListen"); await W(p, 300);
const ev = await p.locator("#ncfPkEvents").innerText();
if (/Listening on TCP 9100/.test(ev) && /HELLO/.test(ev) && /10\.0\.0\.7/.test(ev)) ok("Listen shows who connected and what they sent"); else bad("listen " + ev);
await p.click("#ncfPkStop"); await W(p, 200);
if (await p.locator("#ncfPkListen").count()) ok("Stop closes the port"); else bad("unlisten");

// ---- HTTP tester ----
await tool("http");
await p.selectOption("#ncfHttpMethod", "POST"); await p.fill("#ncfHttpUrl", "https://10.0.0.2/restconf/data"); await p.fill("#ncfHttpBody", '{"a":1}');
await p.click('#ncfHttp button:has-text("Basic")'); await p.fill('#ncfHttp [aria-label="User"]', "admin"); await p.fill('#ncfHttp [aria-label="Password"]', "s3cret");
await p.click("#ncfHttpSend"); await W(p, 300);
const h = await p.evaluate(() => window.__http);
if (h && h.method === "POST" && h.user === "admin" && h.password === "s3cret" && h.body === '{"a":1}') ok("method, body and sign-in reach the request"); else bad("http " + JSON.stringify(h));
if ((await p.locator("#ncfHttpStatus").innerText()) === "201" && /"id": 7/.test(await p.locator("#ncfHttpBodyOut").innerText())) ok("status 201 and the JSON answer, laid out"); else bad("http result");
if (/First byte/.test(await p.locator("#ncfHttpRes").innerText())) ok("DNS, connect, TLS and first-byte times"); else bad("timings");
const saved = await p.evaluate(() => localStorage.getItem("netconfig.httpTester") || "");
if (!/s3cret/.test(saved) && /restconf/.test(saved)) ok("history is kept, the password is not"); else bad("saved " + saved);
await shot("2-http");

// ---- Flow collector ----
await tool("flow"); await p.click("#ncfFlowStart"); await W(p, 400);
const fl = await p.locator("#ncfFlow").innerText();
if (/10\.1\.1\.20/.test(fl) && /HTTPS/.test(fl) && /10\.0\.0\.1 v9/.test(fl)) ok("flows: conversations, the exporter and its version"); else bad("flow " + fl.slice(0, 300));
await p.click('#ncfFlow button:has-text("Top talkers")'); await W(p, 150);
if (await p.locator("#ncfFlowTalk").count()) ok("top talkers tab"); else bad("talkers");
await shot("3-flow");

// ---- iperf3 server ----
await tool("iperf"); await W(p, 300);
if (await p.locator("#ncfIperfSrv").isVisible()) ok("the iperf3 card opens Servers on the iperf3 tab"); else bad("iperf tab");
await p.click("#ncfIperfStart"); await W(p, 300);
if (/RUNNING/.test(await p.locator("#ncfIperfState").innerText()) && /Server listening on 5201/.test(await p.locator("#ncfIperfLog").innerText())) ok("iperf3 starts on 5201 and shows its output"); else bad("iperf");
await shot("4-iperf");

await b.close();
if (errors.length) { console.log(`\n${errors.length} failed`); process.exit(1); } else console.log("\nPASS all passed");
