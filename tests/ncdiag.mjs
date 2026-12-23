// Diagnostics and built-in servers, part two (market report items 13 to 18): MTR in Check a host, the TLS grade in
// Certificate check, the SFTP / SCP / HTTP file server, syslog rules, DHCP provisioning presets, and the uptime
// monitor's dependencies, alerts through the hub and status page. The desktop app's answers are stand-ins here;
// electron/diag.js has its own test (scripts/test-diag.cjs) with real servers and clients.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, SHOTS = process.env.SHOTS || "";
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8");
const stub = `window.__probe={};window.__calls=[];window.__notes=[];window.netconfigDesktop={app:"netconfig",
  look:{tls:async(o)=>({ok:true,host:o.host,port:443,ms:40,trusted:true,why:"",protocol:"TLSv1.3",cipher:"TLS_AES_256_GCM_SHA384",subject:"portal.hotel.test",issuer:"R11",issuerOrg:"Let's Encrypt",from:"Nov 30 00:00:00 2026 GMT",to:"Jan 10 00:00:00 2027 GMT",days:window.__days??21,names:["portal.hotel.test"],selfSigned:false,bits:2048,keyType:"RSA",serial:"1",sha256:"AA",chain:[{subject:"portal.hotel.test",to:"Jan 10 2027"}]}),
    probe:async(o)=>{const up=!window.__probe[o.host];return{ok:up,ms:up?3:null,detail:up?"reply":"no reply"};},dns:async()=>({ok:true,answers:[]}),dnsServers:async()=>({ok:true,servers:[]})},
  diag:{
    mtr:async(o,on)=>{window.__mtr=o;const hops=[{n:1,ip:"192.168.1.1",name:"gw.hotel.lan"},{n:2,ip:"",name:""},{n:3,ip:"100.64.0.1",name:""},{n:4,ip:"1.1.1.1",name:"one.one.one.one"}];
      setTimeout(()=>{on({kind:"route",dest:"1.1.1.1",hops});let r=0;window.__mtrT=setInterval(()=>{r++;on({kind:"round",round:r,at:Date.now(),hops:hops.map(h=>({n:h.n,ip:h.ip,ms:!h.ip?null:h.n===3&&r%4===0?null:h.n===4&&r%4===0?null:h.n*5+(r%3)}))});},30);},20);
      return{ok:true,id:"d1",dest:"1.1.1.1"};},
    stop:async()=>{clearInterval(window.__mtrT);return{ok:true};},
    tlsGrade:async(o,step)=>{step({text:"Trying each cipher suite…"});await new Promise(r=>setTimeout(r,50));return{ok:true,host:o.host,port:443,grade:"B",caps:[{to:"B",why:"Old protocols are on: TLS 1.0."},{to:"A-",why:"HSTS (Strict-Transport-Security) isn't sent."}],warnings:["OCSP stapling is off: browsers must ask the CA if the certificate is revoked."],
      protocols:{TLSv1:true,"TLSv1.1":false,"TLSv1.2":true,"TLSv1.3":true},ciphers:["TLS_AES_128_GCM_SHA256","ECDHE-RSA-AES128-GCM-SHA256","AES128-SHA"],notTested:[],localLimits:[],hsts:{on:false},ocspStapled:false,ct:true,chain:[{subject:"a"},{subject:"b"}],keyType:"RSA",keyBits:2048,protocol:"TLSv1.3",cipher:"TLS_AES_128_GCM_SHA256"};},
    files:{start:async(o)=>{window.__fs=o;window.__fsOn=true;return{ok:true,errors:[]};},stop:async()=>{window.__fsOn=false;return{ok:true};},
      status:async()=>window.__fsOn?{ok:true,running:true,ssh:+window.__fs.sshPort,http:+window.__fs.httpPort,https:0,files:[{name:"cat9k_iosxe.17.12.bin",size:1300000000}],addresses:["192.168.1.20"],active:0,sent:0,recv:0,sshFingerprint:"SHA256:abc",certSha256:""}:{ok:true,running:false,files:[],addresses:["192.168.1.20"]},onEvent:()=>()=>{}},
    syslogConfig:async(o)=>{window.__sysCfg=o;return{ok:true};},
    status:{start:async(o)=>{window.__page=o;return{ok:true,port:o.port,urls:["http://192.168.1.20:"+o.port+"/"]};},stop:async()=>({ok:true}),update:async(s)=>{window.__snap=s;return{ok:true};},state:async()=>({ok:true,running:false})},
    notify:async(o)=>{window.__notes.push(o);return{ok:true,sent:["slack"]};}},
  net:{interfaces:async()=>[{name:"Ethernet",ip:"192.168.1.20",cidr:"192.168.1.0/24"}],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{},pickFolder:async()=>({ok:true,path:"/home/it/firmware"})},wifi:{whoami:async()=>({ok:true})},
    services:{status:async()=>({ok:true,dhcp:false,leases:[]}),onEvent:()=>()=>{},dhcpStart:async(o)=>{window.__dhcp=o;return{ok:true,pool:"192.168.1.100 – 192.168.1.149"};},dhcpStop:async()=>({ok:true})},
    syslog:{status:async()=>({}),onEvent:(f)=>{window.__sys=f;return()=>{};},start:async(o)=>{window.__sysStart=o;return{ok:true,port:514,addresses:["192.168.1.20"],tcp:o.tcp?o.tcpPort:0,tls:0,errors:[]};},stop:async()=>({ok:true})}}};`;
const W = (p, ms = 400) => p.waitForTimeout(ms);
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message)); await p.goto(APP); await W(p, 2500);
const shot = async (name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };
const tool = async (k) => { await p.click('#netConfig [data-rib="tools"]'); await W(p, 300); await p.click(`#ncfToolbox [data-tool="${k}"]`); await W(p, 500); };

// ---- MTR ----
await tool("check"); await p.click('#ncfCheck [data-tool="mtr"]'); await W(p, 200);
await p.fill("#ncfMtrHost", "1.1.1.1"); await p.click("#ncfMtrStart"); await W(p, 1500);
const mt = await p.locator("#ncfMtrTable").innerText();
if (/gw\.hotel\.lan/.test(mt) && /no answer/.test(mt) && /one\.one\.one\.one/.test(mt)) ok("MTR: every hop, names, and the silent hop as * no answer"); else bad("mtr table " + mt);
if (/^\s*25%/m.test((await p.locator('[data-hop="4"] td').nth(2).innerText())) || /2[0-9]\.?\d?%/.test(await p.locator('[data-hop="4"]').innerText())) ok("loss to the target is counted (1 round in 4 lost)"); else bad("loss " + (await p.locator('[data-hop="4"]').innerText()));
if (/MOS/.test(await p.locator("#ncfMtr").innerText()) && /Jitter/.test(await p.locator("#ncfMtr").innerText())) ok("loss, latency, jitter and MOS tiles"); else bad("tiles");
if ((await p.locator("#ncfMtrVerdict").getAttribute("data-level")) !== "ok" && /hop 3/.test(await p.locator("#ncfMtrVerdict").innerText())) ok("the verdict: loss starts at hop 3 and carries on to the target"); else bad("verdict " + (await p.locator("#ncfMtrVerdict").innerText()));
if (await p.locator("#ncfMtrTimeline svg path").count()) ok("the timeline is drawn"); else bad("timeline");
await shot("1-mtr");
await p.click("#ncfMtrStop"); await W(p, 200);
if (await p.locator("#ncfMtrStart").count()) ok("Stop ends the run"); else bad("stop");

// ---- TLS grade ----
await tool("ssl"); await p.fill("#ncfCertQ", "portal.hotel.test"); await p.click('[data-go="ncfCertQ"]'); await W(p, 800);
if ((await p.locator("#ncfTlsLetter").innerText()) === "B") ok("Certificate check grades TLS: B"); else bad("grade");
const tg = await p.locator("#ncfTlsGrade").innerText();
if (/Old protocols are on: TLS 1\.0/.test(tg) && /HSTS/.test(tg) && /OCSP stapling/.test(tg)) ok("why not A+: TLS 1.0, no HSTS; OCSP stapling as a warning"); else bad("caps " + tg);
if (/Yes: turn it off/.test(await p.locator('[data-proto="TLSv1"]').innerText()) && /No forward secrecy/.test(await p.locator("#ncfTlsCiphers").innerText())) ok("TLS 1.0 shows 'turn it off'; AES128-SHA is flagged as no forward secrecy"); else bad("proto/cipher");
await shot("2-tls-grade");

// ---- File server ----
await tool("files"); await W(p, 400);
if (await p.locator("#ncfFileServer").isVisible()) ok("the SFTP / SCP / HTTP tool opens the file server tab"); else bad("fs tab");
await p.click('#ncfFileServer button:has(svg.lucide-folder-open)'); await p.fill('#ncfFileServer [aria-label="Password"]', "Fw2026!"); await p.click("#ncfFsStart"); await W(p, 3500);
const fsx = await p.evaluate(() => window.__fs);
if (fsx && fsx.root === "/home/it/firmware" && fsx.sftp && fsx.scp && fsx.http && fsx.sshPort === 2222) ok("Start: the folder, SFTP and SCP on 2222 and HTTP on 8080"); else bad("fs start " + JSON.stringify(fsx));
const cm = await p.locator("#ncfFsCmds").innerText().catch(() => "");
if (/copy scp:\/\/netconfig@192\.168\.1\.20:2222\/cat9k_iosxe\.17\.12\.bin flash:/.test(cm) && /copy http:\/\//.test(cm)) ok("the copy commands for the switch use this computer's address and the newest file"); else bad("cmds " + cm);
if (!JSON.parse(await p.evaluate(() => localStorage.getItem("netconfig.fileserver"))).password) ok("the password isn't kept in the browser storage"); else bad("password kept");
await shot("3-file-server");

// ---- Syslog rules ----
await p.click('#ncfTftpd [data-svc="syslog"]'); await W(p, 200); await p.click("#ncfSyslogRulesBtn"); await W(p, 200);
if (await p.locator('#ncfSyslogRules [data-rule="Link or port down"]').count()) ok("syslog: starter rules (link down, STP, failed login, config, power)"); else bad("rules");
await p.fill('#ncfSyslogRules [aria-label="Try a message"]', "%LINK-3-UPDOWN: Interface Gi1/0/12, changed state to down"); await W(p, 100);
if (/Link or port down \(alert\)/.test(await p.locator("#ncfSyslogRules").innerText())) ok("a test message shows which rule matches"); else bad("try");
await p.check('#ncfSyslogRules label:has-text("Also TCP") input[type=checkbox]'); await p.click("#ncfSyslogStart"); await W(p, 300);
const ss = await p.evaluate(() => window.__sysStart);
if (ss && ss.tcp && ss.rules.length >= 6 && ss.rules[0].pattern) ok("Start sends the rules and TCP input to the server"); else bad("sys start " + JSON.stringify(ss));
await p.evaluate(() => window.__sys({ at: Date.now(), from: "10.0.0.2", severity: "err", text: "%LINK-3-UPDOWN: down", color: "#F87171", rules: ["Link or port down"] }));
await p.evaluate(() => window.__sys({ at: Date.now(), from: "10.0.0.2", severity: "info", text: "plain message" })); await W(p, 200);
if (await p.locator('#ncfSyslogList div[title="Rules: Link or port down"]').count()) ok("a matched message is highlighted in its rule's colour"); else bad("highlight");
await p.check('label:has-text("Only rule matches") input'); await W(p, 100);
if (!/plain message/.test(await p.locator("#ncfSyslogList").innerText())) ok("'Only rule matches' hides the rest"); else bad("only");
await shot("4-syslog-rules");

// ---- DHCP provisioning ----
await p.click('#ncfTftpd [data-svc="dhcp"]'); await W(p, 300);
await p.selectOption("#ncfProvPreset", "cisco-wlc"); await p.fill('#ncfDhcpProv [data-field="ips"]', "10.10.0.10, 10.10.0.11"); await p.click("#ncfProvAdd"); await W(p, 100);
if (/f1 08 0a 0a 00 0a 0a 0a 00 0b/.test(await p.locator('#ncfProvList [data-opt="43"]').innerText())) ok("Cisco WLC preset: option 43 = f1 08 0a0a000a 0a0a000b, only for Cisco AP"); else bad("43 " + (await p.locator("#ncfProvList").innerText().catch(() => "")));
await p.selectOption("#ncfProvPreset", "cisco-phone"); await p.fill('#ncfDhcpProv [data-field="ips"]', "192.168.1.5"); await p.click("#ncfProvAdd");
await p.click('#ncfDhcpProv [data-prov="pxe"]'); await p.click('#ncfDhcpProv button:has-text("Fill in iPXE defaults")');
await p.click('#ncfDhcpProv [data-prov="res"]'); await p.fill('#ncfDhcpProv [aria-label="MAC address"]', "00-11-22-AA-BB-CC"); await p.fill('#ncfDhcpProv [aria-label="Reserved address"]', "192.168.1.30"); await p.fill('#ncfDhcpProv [aria-label="Its own boot file"]', "sw3.cfg"); await p.click('#ncfDhcpProv button:has-text("Reserve")');
await p.click("#ncfDhcpStart"); await W(p, 300);
const dh = await p.evaluate(() => window.__dhcp);
if (dh && dh.extra.some(e => e.code === 43 && e.vc === "Cisco AP") && dh.extra.some(e => e.code === 150 && e.hex === "c0a80105") && dh.archBoot["7"] === "ipxe.efi" && dh.reservations[0].mac === "00:11:22:aa:bb:cc" && dh.reservations[0].bootfile === "sw3.cfg")
  ok("Start sends option 43 and 150, the PXE boot files by architecture and the reservation"); else bad("dhcp " + JSON.stringify(dh));
await shot("5-dhcp-provisioning");

// ---- Uptime monitor: dependencies, the hub, the status page ----
await tool("monitor");
await p.click("#ncfMonAdd"); await p.fill("#ncfMonHost", "10.0.0.1"); await p.fill("#ncfMonName", "Core switch"); await p.click("#ncfMonSave"); await W(p, 300);
await p.click("#ncfMonAdd"); await p.fill("#ncfMonHost", "10.0.0.9"); await p.fill("#ncfMonName", "Lobby AP"); await p.selectOption("#ncfMonParent", { label: "Core switch" }); await p.click("#ncfMonSave"); await W(p, 300);
await p.click("#ncfMonAdd"); await p.fill("#ncfMonHost", "10.0.0.7"); await p.fill("#ncfMonName", "Printer"); await p.click("#ncfMonSave"); await W(p, 300);
await p.evaluate(() => { window.__probe["10.0.0.1"] = 1; window.__probe["10.0.0.9"] = 1; window.__probe["10.0.0.7"] = 1; });
await p.click("#ncfMonNow"); await W(p, 300); await p.click("#ncfMonNow"); await W(p, 500);
if (/Unreachable: Core switch is down/.test(await p.locator('[data-check="Lobby AP"]').innerText())) ok("the AP behind the down core switch is 'unreachable', not down"); else bad("blocked " + (await p.locator('[data-check="Lobby AP"]').innerText()));
const notes = await p.evaluate(() => window.__notes);
if (notes.some(n => n.source === "uptime" && /Core switch is DOWN/.test(n.title) && n.severity === "critical") && notes.some(n => /Printer is DOWN/.test(n.title)) && !notes.some(n => /Lobby AP/.test(n.title))) ok("alerts go through the hub for the switch and the printer, none for the AP behind the switch"); else bad("notes " + JSON.stringify(notes));
await p.click("#ncfMonPageStart"); await W(p, 800);
const snap = await p.evaluate(() => window.__snap);
if (/http:\/\/192\.168\.1\.20:8099\//.test(await p.locator("#ncfMonPage").innerText()) && snap && snap.checks.find(c => c.name === "Lobby AP").state === "blocked" && snap.checks.find(c => c.name === "Lobby AP").parent === "Core switch") ok("Publish: the status page address, and the page gets each check with its parent"); else bad("page " + JSON.stringify(snap));
await shot("6-uptime-dependencies");
// certificate expiry check
await p.evaluate(() => { window.__days = 5; }); await p.click("#ncfMonAdd"); await p.selectOption('#ncfMonForm [aria-label="Check type"]', "cert"); await p.fill("#ncfMonHost", "portal.hotel.test"); await p.fill("#ncfMonName", "Portal cert"); await p.click("#ncfMonSave"); await W(p, 500);
if (/5 days left \(under 14\)/.test(await p.locator('[data-check="Portal cert"]').innerText())) ok("a certificate expiry check fails under 14 days left"); else bad("cert check " + (await p.locator('[data-check="Portal cert"]').innerText()));

await b.close();
console.log(errors.length ? `FAIL ${errors.length}` : "PASS diagnostics and servers part two"); process.exit(errors.length ? 1 : 0);
