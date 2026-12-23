// NetConfig › IP plan upgrades (roadmap Must 11, 21 Dec 2026): use bars, overlapping subnets, the next free subnet of
// a size, CSV and JSON export and import (NetConfig, phpIPAM and NetBox columns), and the plan against the last scan.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME });
const p = await (await b.newContext({ viewport: { width: 1600, height: 920 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
const W = (ms = 300) => p.waitForTimeout(ms);
await p.goto(APP); await W(2500);
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="ipam"]'); await W(400); await p.click("#ncfStarter"); await W(1500);
const txt = (sel) => p.locator(sel).innerText().catch(() => "");
// Use bars.
await p.evaluate(() => { const s = window.__store, now = new Date().toISOString(); for (let i = 1; i <= 240; i++) s.set(`netconfig/d/ips/u${i}`, { hotel: 0, ip: `10.70.0.${i}`, name: `Cam ${i}`, mac: "", updatedAt: now });
  s.set("netconfig/d/ips/gw", { hotel: 0, ip: "10.10.0.1", name: "Gateway", mac: "00:aa:bb:00:00:01", updatedAt: now }); s.set("netconfig/d/ips/pr", { hotel: 0, ip: "10.10.0.60", name: "Printer", mac: "", updatedAt: now }); });
await W(600);
const cctv = await txt('#ncfPrefixes tr[data-prefix="10.70.0.0/24"]');
if (/240 of 254\s*94%/.test(cctv) && await p.locator('#ncfPrefixes tr[data-prefix="10.70.0.0/24"] [role="meter"][aria-valuenow="94"]').count()) ok("a subnet shows how full it is as a bar: 240 of 254, 94%"); else bad("bar " + cctv);
// Overlaps.
await p.evaluate(() => window.__store.set("netconfig/d/prefixes/ov", { hotel: 0, cidr: "10.10.0.128/25", name: "Staff printers", vlan: 11, gateway: "10.10.0.129" })); await W(500);
if (/1 overlapping subnet/.test(await txt("#ncfIpamOverlap")) && /10\.10\.0\.0\/24 \(Staff\) contains 10\.10\.0\.128\/25 \(Staff printers\)/.test(await txt("#ncfIpamOverlap")) && await p.locator('#ncfPrefixes tr[data-overlap="1"]').count() === 2) ok("overlapping subnets are listed and marked in the table"); else bad("overlap " + await txt("#ncfIpamOverlap"));
// Next free subnet.
await p.fill("#ncfIpamWithin", "10.10.0.0/16"); await p.selectOption("#ncfIpamBits", "24"); await p.click("#ncfIpamFind"); await W(200);
if (/10\.10\.1\.0\/24/.test(await txt("#ncfIpamBlockOut"))) ok("next free /24 in 10.10.0.0/16 is 10.10.1.0/24"); else bad("block " + await txt("#ncfIpamBlockOut"));
await p.fill("#ncfIpamWithin", "10.20.0.0/22"); await p.click("#ncfIpamFind"); await W(200);
if (/No free \/24 is left in 10\.20\.0\.0\/22/.test(await txt("#ncfIpamBlockOut"))) ok("a full range says no free /24 is left"); else bad("full " + await txt("#ncfIpamBlockOut"));
await p.fill("#ncfIpamWithin", "10.0.0.0/8"); await p.selectOption("#ncfIpamBits", "16"); await p.click("#ncfIpamFind"); await W(200);
if (/10\.0\.0\.0\/16/.test(await txt("#ncfIpamBlockOut"))) ok("next free /16 in 10.0.0.0/8 is 10.0.0.0/16"); else bad("16 " + await txt("#ncfIpamBlockOut"));
// Export.
await p.click("#ncfIpamCsv"); await W(400);
const csv = await p.evaluate(async () => await window.__lastBlob.text());
if ((await p.evaluate(() => window.__saves)).some(n => /^IP plan .*\.csv$/.test(n)) && /^Type,Address,Name,VLAN,Gateway,MAC,Description/.test(csv) && /subnet,10\.10\.0\.0\/24,Staff,10,10\.10\.0\.1/.test(csv) && /ip,10\.10\.0\.1,Gateway,,,00:aa:bb:00:00:01/.test(csv) && /vlan,,Staff,10/.test(csv)) ok("Export CSV has the VLANs, subnets and addresses"); else bad("csv " + csv.slice(0, 300));
await p.click("#ncfIpamJson"); await W(400);
const js = JSON.parse(await p.evaluate(async () => await window.__lastBlob.text()));
if (js.format === "netconfig-ip-plan" && js.subnets.length === 10 && js.addresses.length === 242 && js.vlans.length === 9) ok("Export JSON: 9 VLANs, 10 subnets, 242 addresses"); else bad("json " + JSON.stringify(js).slice(0, 200));
// Import: a phpIPAM-style CSV with a header, one existing address, one bad line.
const imp = "IP address,Hostname,MAC address,Description\n10.10.0.1,gw,,\n10.10.0.50,nas.lan,00-11-22-33-44-55,NAS\nnot-an-ip,x,,\n";
await p.setInputFiles("#ncfIpamFile", { name: "phpipam.csv", mimeType: "text/csv", buffer: Buffer.from(imp) }); await W(500);
if (/0 VLANs, 0 subnets and 1 addresses to add/.test(await txt("#ncfIpamPreviewSum")) && /1 already in the plan/.test(await txt("#ncfIpamPreview")) && /Line 4: "not-an-ip" is not an IPv4 address/.test(await txt("#ncfIpamErrors"))) ok("import preview: 1 to add, 1 already there, the bad line named"); else bad("preview " + await txt("#ncfIpamPreview"));
await p.click("#ncfIpamDoImport"); await W(800);
const nas = await p.evaluate(() => [...window.__store.values()].find(v => v && v.ip === "10.10.0.50"));
if (nas && nas.name === "nas.lan" && nas.mac === "00:11:22:33:44:55") ok("Import adds the address with its name and MAC"); else bad("nas " + JSON.stringify(nas));
const nb = "Prefix,VLAN,Description\n172.16.5.0/24,205,Lab\n";
await p.setInputFiles("#ncfIpamFile", { name: "netbox.csv", mimeType: "text/csv", buffer: Buffer.from(nb) }); await W(500);
if (/1 VLANs, 1 subnets and 0 addresses/.test(await txt("#ncfIpamPreviewSum"))) ok("a NetBox prefix export adds the subnet and its VLAN"); else bad("netbox " + await txt("#ncfIpamPreview"));
await p.click("#ncfIpamDoImport"); await W(800);
if (await p.locator('#ncfPrefixes tr[data-prefix="172.16.5.0/24"]').count()) ok("the imported subnet is in the plan"); else bad("no 172.16.5.0/24");
// The plan against the last scan.
await p.evaluate(() => { localStorage.setItem("netconfig.scanHistory.0", JSON.stringify([{ at: new Date().toISOString(), from: "a test scan", rows: [
  { ip: "10.10.0.1", mac: "00:aa:bb:00:00:02", host: "", vendor: "" }, { ip: "10.10.0.77", mac: "", host: "phone", vendor: "" }, { ip: "192.168.50.5", mac: "", host: "", vendor: "" }, { ip: "10.70.0.1", mac: "", host: "", vendor: "" }] }])); window.dispatchEvent(new Event("netconfig:scan")); });
await W(600);
const rs = await txt("#ncfIpamRecSum");
if (/1\s*In the plan and seen/.test(rs) && /2\s*Seen, not in the plan/.test(rs) && /1\s*Different MAC/.test(rs) && /1\s*Outside every subnet/.test(rs)) ok("the plan against the last scan: seen, not in the plan, different MAC, outside every subnet"); else bad("rec " + rs);
if (/10\.10\.0\.1 Gateway: plan 00:aa:bb:00:00:01, scan 00:aa:bb:00:00:02/.test(await txt('[data-rec="macDiffers"]'))) ok("the different MAC is shown, plan and scan"); else bad("mac " + await txt('[data-rec="macDiffers"]'));
if (/seen in the last scan|answered in the last scan/.test(await txt('#ncfPrefixes tr[data-prefix="10.70.0.0/24"]'))) ok("the use bar also says how many answered in the last scan"); else bad("seen");
// DHCP range running out (report Should 34), VRFs, notes.
await p.evaluate(() => { const s = window.__store, pf = [...s.entries()].find(([k, v]) => k.startsWith("netconfig/d/prefixes/") && v.cidr === "10.70.0.0/24");
  s.set(pf[0], { ...pf[1], dhcpStart: "10.70.0.200", dhcpEnd: "10.70.0.249", note: "Cameras, by the security team" });
  s.set("netconfig/d/prefixes/vrf", { hotel: 0, cidr: "10.10.0.0/24", name: "Guest copy", vlan: 12, gateway: "10.10.0.1", vrf: "GUEST" }); }); await W(600);
if (/DHCP running out in 1 subnet/.test(await txt("#ncfIpamDhcpLow")) && /10\.70\.0\.0\/24 \(CCTV\): 41 of 50 addresses taken \(82%\), 9 left/.test(await txt("#ncfIpamDhcpLow"))) ok("a DHCP range that is 82% taken is warned about"); else bad("dhcp " + await txt("#ncfIpamDhcpLow"));
if (/Cameras, by the security team/.test(await txt('#ncfPrefixes tr[data-prefix="10.70.0.0/24"]'))) ok("a subnet's notes show under it"); else bad("note");
if (/1 overlapping subnet/.test(await txt("#ncfIpamOverlap")) && /GUEST/.test(await txt("#ncfPrefixes"))) ok("the same range in another VRF is not an overlap; the VRF column shows"); else bad("vrf " + await txt("#ncfIpamOverlap"));
// Summarize (report Should 35).
await p.click('[data-ipamtool="sum"]'); await p.fill("#ncfIpamSumIn", "10.40.0.0/24 10.40.1.0/24 10.40.2.0/24 10.40.3.0/24 10.40.5.0/24"); await p.click("#ncfIpamSumGo"); await W(200);
if (/10\.40\.0\.0\/22 10\.40\.5\.0\/24/.test(await txt("#ncfIpamSumOut")) && /10\.40\.0\.0\/21/.test(await txt("#ncfIpamSumOut"))) ok("summarize: exact 10.40.0.0/22 + 10.40.5.0/24, supernet 10.40.0.0/21"); else bad("sum " + await txt("#ncfIpamSumOut"));
// IPv6 plan, one /64 per VLAN, then given to the subnets.
await p.click('[data-ipamtool="v6"]'); await p.fill("#ncfIpamV6Base", "2001:db8:1200::/48"); await p.click("#ncfIpamV6Go"); await W(200);
if (/VLAN 10\s+2001:db8:1200:10::\/64/.test(await txt("#ncfIpamV6Out")) && /VLAN 99\s+2001:db8:1200:99::\/64/.test(await txt("#ncfIpamV6Out")) && /nibble/.test(await txt("#ncfIpamV6Out"))) ok("IPv6 plan: one /64 per VLAN with the VLAN ID in the address"); else bad("v6 " + await txt("#ncfIpamV6Out"));
await p.click("#ncfIpamV6Assign"); await W(800);
if (/2001:db8:1200:70::\/64/.test(await txt('#ncfPrefixes tr[data-prefix="10.70.0.0/24"]'))) ok("each subnet gets its VLAN's IPv6 prefix"); else bad("assign");
// DNS forward and reverse (report Nice 53), through DNS-over-HTTPS in a browser.
await p.route(/cloudflare-dns\.com\/dns-query/, r => { const u = new URL(r.request().url()), n = u.searchParams.get("name"), t = u.searchParams.get("type");
  const ans = t === "PTR" && n === "50.0.10.10.in-addr.arpa" ? [{ type: 12, data: "nas.lan." }] : t === "PTR" && n === "1.0.10.10.in-addr.arpa" ? [{ type: 12, data: "gw.lan." }] : t === "A" && n === "nas.lan" ? [{ type: 1, data: "10.10.0.51" }] : [];
  r.fulfill({ status: 200, contentType: "application/dns-json", body: JSON.stringify({ Status: 0, Answer: ans }) }); });
await p.evaluate(() => { const s = window.__store; for (const [k, v] of [...s.entries()]) if (k.startsWith("netconfig/d/ips/u")) s.delete(k); }); await W(400);
await p.click('[data-ipamtool="dns"]'); await p.click("#ncfIpamDnsGo"); await W(2500);
const dr = (ip) => p.locator(`#ncfIpamDnsTable tr[data-ip="${ip}"]`).innerText().catch(() => "");
if (/nas\.lan points to 10\.10\.0\.51/.test(await dr("10.10.0.50")) && /OK/.test(await dr("10.10.0.1")) && /No PTR record/.test(await dr("10.10.0.60"))) ok("Check DNS: PTR found, A pointing elsewhere, no PTR"); else bad("dns " + await dr("10.10.0.50") + " / " + await dr("10.10.0.1") + " / " + await dr("10.10.0.60"));
await b.close(); console.log(errors.length ? `\nFAIL ncipplan (${errors.length})` : "\nPASS ncipplan"); process.exit(errors.length ? 1 : 0);
