// The tools added on 20 Dec 2026 (owner: "do I have these tools?" then "ok add it", "add with good UI design" and
// "organise the tools by category also"): the Tools page by category; DNS lookup with email records and WHOIS; the
// mail server (SMTP) test and blacklist check; This computer; the uptime monitor; the certificate check. The desktop
// app's answers are stand-ins here (electron/lookups.js has its own test: scripts/test-lookups.cjs); as a web page the
// DNS questions go to DNS over HTTPS, answered here by a stand-in too.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, SHOTS = process.env.SHOTS || "";
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8");
const DNS = { "hotel.test|MX": [{ type: "MX", value: "mx1.hotel.test", priority: 10 }], "mx1.hotel.test|A": [{ type: "A", value: "203.0.113.25", ttl: 300 }],
  "hotel.test|TXT": [{ type: "TXT", value: "v=spf1 include:_spf.google.com ~all" }], "_spf.google.com|TXT": [{ type: "TXT", value: "v=spf1 include:_netblocks.google.com ~all" }],
  "_netblocks.google.com|TXT": [{ type: "TXT", value: "v=spf1 ip4:35.190.247.0/24 ~all" }], "_dmarc.hotel.test|TXT": [{ type: "TXT", value: "v=DMARC1; p=none" }],
  ["google._domainkey.hotel.test|TXT"]: [{ type: "TXT", value: "v=DKIM1; k=rsa; p=" + "A".repeat(392) }],
  "example.com|A": [{ type: "A", value: "93.184.215.14", ttl: 3600 }], "8.8.8.8|PTR": [{ type: "PTR", value: "dns.google" }],
  "8.8.8.8.origin.asn.cymru.com|TXT": [{ type: "TXT", value: "15169 | 8.8.8.0/24 | US | arin | 2023-12-28" }], "AS15169.asn.cymru.com|TXT": [{ type: "TXT", value: "15169 | US | arin | 2000-03-30 | GOOGLE - Google LLC, US" }] };
const stub = `window.__DNS=${JSON.stringify(DNS)};window.__probe={};window.netconfigDesktop={app:"netconfig",
  look:{dns:async(o)=>{window.__lastDns=o;const a=window.__DNS[o.name+"|"+o.type]||[];return{ok:true,name:o.name,type:o.type,server:o.server||"192.168.1.1",ms:12,answers:a,...(a.length?{}:{code:"ENODATA",message:"The name exists but has no record of this type."})};},
    dnsServers:async()=>({ok:true,servers:["192.168.1.1","1.1.1.1"]}),
    rdap:async(o)=>({ok:true,kind:"domain",url:"https://rdap.org/domain/"+o.q,data:{ldhName:"HOTEL.TEST",events:[{eventAction:"registration",eventDate:"2015-03-01T00:00:00Z"},{eventAction:"expiration",eventDate:"2027-03-01T00:00:00Z"}],nameservers:[{ldhName:"NS1.HOTEL.TEST"}],status:["active"],entities:[{roles:["registrar"],vcardArray:["vcard",[["fn",{},"text","Example Registrar"]]]}]}}),
    blacklist:async(o)=>({ok:true,ip:"203.0.113.25",lists:[{zone:"zen.spamhaus.org",name:"Spamhaus ZEN",state:"clean"},{zone:"bl.spamcop.net",name:"SpamCop",state:"listed",codes:["127.0.0.2"],note:"Blocked - see https://www.spamcop.net/bl.shtml?203.0.113.25"},{zone:"b.barracudacentral.org",name:"Barracuda",state:"clean"}]}),
    tls:async(o)=>({ok:true,host:o.host,port:443,ms:85,trusted:true,why:"",protocol:"TLSv1.3",cipher:"TLS_AES_256_GCM_SHA384",subject:"portal.hotel.test",issuer:"R11",issuerOrg:"Let's Encrypt",from:"Nov 30 00:00:00 2026 GMT",to:"Jan 10 00:00:00 2027 GMT",days:21,names:["portal.hotel.test","www.portal.hotel.test"],selfSigned:false,bits:2048,keyType:"RSA",serial:"04A1B2",sha256:"AB:CD:EF",chain:[{subject:"portal.hotel.test",to:"Jan 10 00:00:00 2027 GMT"},{subject:"R11",to:"Mar 12 23:59:59 2027 GMT"},{subject:"ISRG Root X1",to:"Jun 4 11:04:38 2035 GMT"}]}),
    smtp:async(o,on)=>{const L=[["info","Connecting to "+o.host+":"+o.port+"…"],["s","220 smtp.hotel.test ESMTP ready"],["c","EHLO netconfig"],["s","250-smtp.hotel.test"],["s","250 STARTTLS"],["c","STARTTLS"],["s","220 go ahead"],["info","TLS is on (TLSv1.3). Certificate is trusted."],["c","AUTH PLAIN ******** (your name and password, hidden here)"],["s","235 2.7.0 Authentication successful"],["c","QUIT"],["s","221 bye"]];
      for(const [dir,text] of L){on({at:Date.now(),dir,text});await new Promise(r=>setTimeout(r,20));}window.__smtp=o;return{ok:true,id:"m1",banner:"220 ready",tls:true,tlsVersion:"TLSv1.3",trusted:true,auth:"ok",sent:false,ext:[]};},
    smtpStop:async()=>({ok:true}),
    thisPc:async()=>({ok:true,host:"FRONTDESK-PC",platform:"win32",gateway:"192.168.1.1",dns:["192.168.1.1"],adapters:[{name:"Ethernet",mac:"a4:bb:6d:11:22:33",internal:false,v4:[{ip:"192.168.1.20",mask:"255.255.255.0",cidr:"192.168.1.20/24"}],v6:[]},{name:"Loopback",mac:"",internal:true,v4:[{ip:"127.0.0.1",mask:"255.0.0.0",cidr:"127.0.0.1/8"}],v6:[]}],
      routes:"IPv4 Route Table\\n  0.0.0.0  0.0.0.0  192.168.1.1  192.168.1.20  25",listen:[{proto:"TCP",addr:"0.0.0.0",port:135,pid:1044,proc:"svchost.exe"},{proto:"TCP",addr:"0.0.0.0",port:3389,pid:1200,proc:"svchost.exe"},{proto:"UDP",addr:"0.0.0.0",port:69,pid:3120,proc:"NetConfig.exe"}],listenRaw:"raw",arp:"Interface: 192.168.1.20\\n  192.168.1.1  a4-2b-b0-11-22-33  dynamic"}),
    probe:async(o)=>{const up=!window.__probe[o.host];return{ok:up,ms:up?3:null,detail:up?"reply":"no reply"};},snmp:async()=>({ok:true})},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},wifi:{whoami:async()=>({ok:true,ip:"203.0.113.25"})},
    services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const W = (p, ms = 400) => p.waitForTimeout(ms);
const page = async (desk) => { const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
  await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
  await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${desk ? stub : ""}` + mock);
  p.on("pageerror", e => bad("pageerror: " + e.message)); await p.goto(APP); await W(p, 2500); return p; };
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };
const tool = async (p, k) => { await p.click('#netConfig [data-rib="tools"]'); await W(p, 300); await p.click(`#ncfToolbox [data-tool="${k}"]`); await W(p, 500); };

// ---- the Tools page, by category ----
let p = await page(true);
await p.click('#netConfig [data-rib="tools"]'); await W(p, 500);
const secs = await p.locator("#ncfRestTools [data-groupsec]").evaluateAll(l => l.map(e => e.getAttribute("data-groupsec")));
if (secs.join() === "find,test,snmp,wifi,manage,dns,sec,plan,serve,ref") ok("Tools front page: the rest of the tools sit under 10 categories, in order"); else bad("sections " + secs);
for (const k of ["dnslookup", "smtp", "thispc", "monitor", "ssl"]) if (!(await p.locator(`#ncfToolbox [data-tool="${k}"]`).count())) bad("no card " + k);
ok("the 5 new tools each have a card");
if (await p.locator('#ncfRestTools [data-groupsec="dns"] [data-tool]').evaluateAll(l => l.map(e => e.getAttribute("data-tool")).join()) === "dnslookup,smtp") ok("DNS and email: DNS lookup, then Mail server test"); else bad("dns group");
await shot(p, "1-tools-by-category");
await p.click('#ncfToolbox [data-group="sec"]'); await W(p, 200);
if ((await p.locator("#ncfToolbox [data-tool]").evaluateAll(l => l.map(e => e.getAttribute("data-tool")).sort().join())) === "netwatch,password,ssl") ok("the Security chip shows Certificate check, Password generator and the rogue DHCP watch"); else bad("sec chip");
await p.click('#ncfToolbox [data-group="all"]'); await p.fill("#ncfToolSearch", "netstat"); await W(p, 200);
if ((await p.locator("#ncfToolbox [data-tool]").first().getAttribute("data-tool")) === "thispc") ok('searching "netstat" finds This computer'); else bad("search netstat");
await p.fill("#ncfToolSearch", "");

// ---- DNS lookup ----
await tool(p, "dnslookup");
if (/192\.168\.1\.1/.test(await p.locator("#ncfMyDns").innerText().catch(() => ""))) ok("DNS lookup shows the DNS servers this computer asks"); else bad("my dns");
await p.fill("#ncfDnsQ", "example.com"); await p.click('[data-go="ncfDnsQ"]'); await W(p, 400);
if (/93\.184\.215\.14/.test(await p.locator("#ncfDnsOut").innerText()) && /TTL 3600/.test(await p.locator("#ncfDnsOut").innerText())) ok("an A lookup lists the address and its TTL"); else bad("A lookup");
await p.fill("#ncfDnsQ", "8.8.8.8"); await p.click('[data-go="ncfDnsQ"]'); await W(p, 600);
const rev = await p.locator("#ncfDnsOut").innerText();
if (/dns\.google/.test(rev) && /AS15169/.test(rev) && /GOOGLE/.test(rev)) ok("an IP is looked up in reverse (PTR), with its network operator (AS15169 Google)"); else bad("reverse " + rev);
await shot(p, "2-dns-lookup");
await p.click('#ncfDns [data-sub="mail"]'); await p.fill("#ncfMailDom", "it@hotel.test"); await p.click('[data-go="ncfMailDom"]'); await W(p, 1500);
const mail = await p.locator("#ncfDns").innerText();
if (/mx1\.hotel\.test/.test(mail) && /203\.0\.113\.25/.test(mail)) ok("Email records: the MX server and its IP"); else bad("mx");
if (/~all/.test(mail) && /2 of the 10 allowed DNS lookups/.test(mail)) ok("SPF: the record, ~all explained, and its includes counted (2 of 10 lookups)"); else bad("spf " + mail);
if (/google\._domainkey/.test(mail) && /RSA 2048-bit/.test(mail)) ok("DKIM: the google selector found by the scan, a 2048-bit RSA key"); else bad("dkim");
if (/p=none only watches/.test(mail) && /rua=mailto/.test(mail)) ok("DMARC: p=none is flagged and reports (rua) are advised"); else bad("dmarc");
if ((await p.locator('[data-mailstat="dmarc"]').innerText()).includes("Needs a look") && (await p.locator('[data-mailstat="mx"]').innerText()).includes("Good")) ok("the four status tiles: MX good, DMARC needs a look"); else bad("tiles");
await shot(p, "3-email-records");
await p.click('#ncfDns [data-sub="whois"]'); await p.fill("#ncfWhoisQ", "hotel.test"); await p.click('[data-go="ncfWhoisQ"]'); await W(p, 400);
const wh = await p.locator("#ncfWhoisOut").innerText();
if (/Example Registrar/.test(wh) && /2027-03-01/.test(wh) && /ns1\.hotel\.test/.test(wh)) ok("WHOIS: registrar, expiry date and name servers of a domain"); else bad("whois " + wh);

// ---- mail server test ----
await tool(p, "smtp");
await p.selectOption('#ncfSmtp [aria-label="Provider"]', "o365"); await W(p, 100);
if (await p.inputValue("#ncfSmtpHost") === "smtp.office365.com" && await p.inputValue("#ncfSmtpPort") === "587") ok("choosing Microsoft 365 fills smtp.office365.com, port 587"); else bad("preset");
await p.fill('#ncfSmtp input[autocomplete="off"]', "frontdesk@hotel.test"); await p.fill('#ncfSmtp input[type="password"]', "s3cret"); await p.click("#ncfSmtpGo"); await W(p, 800);
const log = await p.locator("#ncfSmtpLog").innerText(), sm = await p.locator("#ncfSmtpSum").innerText();
if (/220 smtp\.hotel\.test/.test(log) && /C: EHLO/.test(log) && /S: 235/.test(log) && !/s3cret/.test(log)) ok("the SMTP conversation shows line by line (C: and S:), without the password"); else bad("log " + log);
if (/Connected/.test(sm) && /Encrypted \(TLSv1\.3\)/.test(sm) && /Login OK/.test(sm)) ok("the summary: Connected, Encrypted (TLSv1.3), Certificate trusted, Login OK"); else bad("sum " + sm);
const sent = await p.evaluate(() => window.__smtp); if (sent.user === "frontdesk@hotel.test" && sent.pass === "s3cret" && sent.port === 587) ok("the app is given the server, port and login"); else bad("sent " + JSON.stringify(sent));
await shot(p, "4-smtp-test");
await p.click('#ncfMail [data-sub="bl"]'); await p.click("#ncfBlMine"); await W(p, 600);
if (/Listed on 1 of 3 blacklists/.test(await p.locator("#ncfBlSum").innerText()) && await p.inputValue("#ncfBlQ") === "203.0.113.25") ok("Blacklist: Use my public IP fills it in, and the summary says listed on 1 of 3"); else bad("bl");
await shot(p, "5-blacklist");

// ---- certificate ----
await tool(p, "ssl"); await p.fill("#ncfCertQ", "portal.hotel.test"); await p.click('[data-go="ncfCertQ"]'); await W(p, 400);
const ce = await p.locator("#ncfCert").innerText();
if (/21\s*days left/.test(ce) && /Trusted/.test(ce) && /Let's Encrypt/.test(ce) && /ISRG Root X1/.test(ce)) ok("Certificate: 21 days left, trusted, issuer and the chain up to ISRG Root X1"); else bad("cert " + ce);
await shot(p, "6-certificate");

// ---- this computer ----
await tool(p, "thispc"); await W(p, 300);
const pc = await p.locator("#ncfThisPc").innerText();
if (/FRONTDESK-PC/.test(pc) && /192\.168\.1\.1/.test(pc) && /192\.168\.1\.20\/24/.test(pc) && !/127\.0\.0\.1/.test(pc)) ok("This computer: name, gateway, the Ethernet adapter (loopback hidden)"); else bad("pc " + pc);
if (/3389/.test(await p.locator("#ncfPcPorts").innerText()) && /Remote Desktop/.test(await p.locator("#ncfPcPorts").innerText())) ok("listening ports, with what each port usually is (3389 Remote Desktop)"); else bad("ports");
await p.fill('[aria-label="Filter ports"]', "netconfig"); await W(p, 150); if ((await p.locator("#ncfPcPorts tbody tr").count()) === 1) ok("the filter narrows the ports"); else bad("filter");
await shot(p, "7-this-computer");

// ---- uptime monitor ----
await tool(p, "monitor");
await p.click("#ncfMonAdd"); await p.fill("#ncfMonHost", "10.0.0.1"); await p.fill("#ncfMonName", "Core switch"); await p.click("#ncfMonSave"); await W(p, 400);
await p.click("#ncfMonAdd"); await p.fill("#ncfMonHost", "10.0.0.9"); await p.fill("#ncfMonName", "Lobby AP"); await p.click("#ncfMonSave"); await W(p, 400);
if (/Up/.test(await p.locator('[data-check="Core switch"]').innerText()) && /reply/.test(await p.locator('[data-check="Core switch"]').innerText())) ok("Monitor: a ping check is added and shows Up"); else bad("mon up");
const st = JSON.parse(await p.evaluate(() => localStorage.getItem("netconfig.monitor")));
if (st.checks.length === 2 && st.checks[0].every === 60) ok("the checks are kept (every 1 minute)"); else bad("saved");
// The Lobby AP stops answering: after two misses it is Down and an event is written.
await p.evaluate(async () => { window.__probe["10.0.0.9"] = true; });
const tickAll = () => p.click("#ncfMonNow");
await tickAll(); await W(p, 300); await tickAll(); await W(p, 500);
if (/Down/.test(await p.locator('[data-check="Lobby AP"]').innerText()) && /Lobby AP\s*went down/.test(await p.locator("#ncfMonEvents").innerText())) ok("after two missed checks the AP is Down, and 'went down' is in the history"); else bad("down " + await p.locator("#ncfMonitor").innerText());
await shot(p, "8-uptime-monitor");

// ---- as a web page (no desktop app): DNS over HTTPS ----
const w = await page(false);
await w.route(/cloudflare-dns\.com\/dns-query/, r => { const u = new URL(r.request().url()), n = u.searchParams.get("name"), t = u.searchParams.get("type");
  const ans = n === "example.com" && t === "A" ? [{ name: n, type: 1, TTL: 300, data: "93.184.215.14" }] : [];
  r.fulfill({ status: 200, contentType: "application/dns-json", body: JSON.stringify({ Status: n === "nope.test" ? 3 : 0, Answer: ans }) }); });
await tool(w, "dnslookup"); await w.fill("#ncfDnsQ", "example.com"); await w.click('[data-go="ncfDnsQ"]'); await W(w, 600);
if (/93\.184\.215\.14/.test(await w.locator("#ncfDnsOut").innerText()) && /Cloudflare/.test(await w.locator("#ncfDnsOut").innerText())) ok("web page: DNS lookup goes through Cloudflare DNS over HTTPS"); else bad("doh");
await w.fill("#ncfDnsQ", "nope.test"); await w.click('[data-go="ncfDnsQ"]'); await W(w, 500);
if (/NXDOMAIN/.test(await w.locator("#ncfDnsOut").innerText())) ok("web page: a name that doesn't exist says NXDOMAIN"); else bad("nx");
await tool(w, "smtp"); if (await w.locator("#ncfDesktopOnly").count()) ok("web page: the SMTP test says it runs in the desktop app"); else bad("smtp web");
await tool(w, "thispc"); if (await w.locator("#ncfDesktopOnly").count()) ok("web page: This computer says it runs in the desktop app"); else bad("pc web");

// ---- IPv6 in the Subnet calculator ----
await tool(w, "subnet"); await w.fill("#ncfCidr", "2001:0db8:0000:0000:0001:0000:0000:0001/48"); await W(w, 200);
const s6 = await w.locator("#ncfSubnet6").innerText().catch(() => "");
if (/2001:db8::1:0:0:1/.test(s6) && /2001:0db8:0000:0000:0001:0000:0000:0001/.test(s6) && /2001:db8::\/48/.test(s6) && /65,536/.test(s6) && /Documentation/.test(s6) && /8\.b\.d\.0\.1\.0\.0\.2\.ip6\.arpa/.test(s6)) ok("IPv6: short and full forms (RFC 5952), the /48 network, 65,536 /64s inside, its type and reverse zone"); else bad("ipv6 " + s6);
await w.fill("#ncfCidr", "fe80::1ff:fe23:4567:890a"); await W(w, 200);
if (/Link-local/.test(await w.locator("#ncfSubnet6").innerText()) && /fe80::\/64/.test(await w.locator("#ncfSubnet6").innerText())) ok("IPv6 with no prefix is taken as /64; fe80:: is link-local"); else bad("ll");
await w.fill("#ncfCidr", "::ffff:10.0.0.1/128"); await W(w, 200);
if (/IPv4-mapped/.test(await w.locator("#ncfSubnet6").innerText()) && /10\.0\.0\.1/.test(await w.locator("#ncfSubnet6").innerText())) ok("::ffff:10.0.0.1 is IPv4-mapped, with the IPv4 address inside"); else bad("mapped");
await w.fill("#ncfCidr", "192.168.1.10/24"); await W(w, 200);
const s46 = await w.locator("#ncfSubnet46").innerText().catch(() => "");
if (/::ffff:192\.168\.1\.10/.test(s46) && /::ffff:c0a8:10a/.test(s46) && /2002:c0a8:010a::\/48/.test(s46)) ok("an IPv4 address also shows its IPv6 forms (mapped, hex, 6to4)"); else bad("v4as6 " + s46);
await w.fill("#ncfCidr", "2001:db8:::1"); await W(w, 200); if (!(await w.locator("#ncfSubnet6").count())) ok("a wrong IPv6 address isn't accepted"); else bad("bad v6");

await b.close();
console.log(errors.length ? `FAIL ${errors.length}` : "PASS"); process.exit(errors.length ? 1 : 0);
