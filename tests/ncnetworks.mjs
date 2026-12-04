// Networks in one drawing (owner, 18 Nov 2026): a guest side and a back-of-house (PMS) side behind one firewall, each with
// its own old VLANs; Find the networks splits them at the firewall; a duplicate old address in two networks is fine; a
// switch-to-switch cable between them that carries VLAN 10 meaning different things is reported.
import { chromium } from "playwright"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME });
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
const W = (ms = 300) => p.waitForTimeout(ms);
const draft = () => p.evaluate(() => JSON.parse(localStorage.getItem("talio.netcraft.draft") || "{}"));
// The draft is read before opening: a NetCraft tab of the Open documents bar writes the drawing on screen as the draft (1 Dec 2026).
let kept = null;
const open = async () => { await p.evaluate(() => window.__enterSystem("secureoffice")); await W(); await p.click('#secureOffice [data-open="NetCraft"]'); await W(900); };
await p.goto("file://" + path.join(ROOT, "bundle.html")); await W(2500); await open();
await p.click('#ncNewAsk [data-new="net"]'); await W(400); await p.click('[data-tpl="hotel-starter"]'); await W(900);
// a PMS side: a switch on a free firewall port, and a PMS server whose old address is the same as the front desk PC's
await p.evaluate(() => { const d = JSON.parse(localStorage.getItem("talio.netcraft.draft")), fw = d.devices.find(x => x.kind === "firewall"), sw0 = d.devices.find(x => x.kind === "switch"), pc0 = d.devices.find(x => x.name === "Front desk PC");
  const used = new Set(d.links.flatMap(l => [l.a + "/" + l.ap, l.b + "/" + l.bp])), free = (dv) => dv.ports.find(q => !used.has(dv.id + "/" + q.id));
  const sw = JSON.parse(JSON.stringify(sw0)); sw.id = "pmssw"; sw.name = "PMS switch"; sw.x = 900; sw.y = 300; sw.ifaces = []; sw.ports.forEach(q => { q.mode = "access"; q.vlan = 10; q.allowed = [10]; q.native = 1; });
  const pc = JSON.parse(JSON.stringify(pc0)); pc.id = "pmssrv"; pc.name = "PMS server"; pc.x = 900; pc.y = 450; for (const h of [pc, pc0]) { h.dhcpClient = false; if (h.ifaces[0]) { h.ifaces[0].ip = "192.168.55.21"; h.ifaces[0].dhcp = null; } } d.devices.push(sw, pc);
  const fp = free(fw); d.links.push({ id: "lf", a: fw.id, ap: fp.id, b: sw.id, bp: sw.ports[0].id }); d.links.push({ id: "ls", a: sw.id, ap: sw.ports[1].id, b: pc.id, bp: pc.ports[0].id });
  localStorage.setItem("talio.netcraft.draft", JSON.stringify(d)); });
await p.reload(); await W(2500); kept = await p.evaluate(() => localStorage.getItem("talio.netcraft.draft")); await open(); await p.evaluate((k) => window.__ncLoad(JSON.parse(k)), kept); await W(400); if (await p.locator("#ncNewAsk").isVisible().catch(() => false)) { await p.locator("[role=dialog] [aria-label=\"Close\"]").first().click(); await W(400); }
await p.click('[data-tab="vlans"]'); await W(300); await p.click("#ncFindZones"); await W(600);
const boxes = await p.locator("[data-zone-box]").evaluateAll(xs => xs.map(x => x.getAttribute("data-zone-box")));
if (boxes.length === 2) ok(`Find the networks splits at the firewall: ${boxes.join(" and ")}`); else bad("zones " + boxes);
let d = await draft(); const fw = d.devices.find(x => x.kind === "firewall"), pms = d.devices.find(x => x.name === "PMS server"), fd = d.devices.find(x => x.name === "Front desk PC");
if (!fw.zone && pms.zone && fd.zone && pms.zone !== fd.zone) ok("the firewall stays between them; the PMS server and the front desk PC are in different networks"); else bad("zones of devices");
const dup = await p.evaluate(() => JSON.parse(localStorage.getItem("talio.netcraft.draft")).devices.filter(x => /PMS server|Front desk PC/.test(x.name)).map(x => (x.ifaces[0] || {}).ip));
await p.click('[data-tab="checks"]'); await W(300);
let ch = await p.locator("#ncChecks").innerText();
if (!/Duplicate IP/.test(ch)) ok(`the same old address in both networks (${dup.join(" / ")}) is not reported as a duplicate`); else bad("dup reported");
// own VLAN names: 10 is Staff on the guest side, CCTV on the PMS side
await p.click('[data-tab="vlans"]'); await W(300);
const names = { [fd.zone]: "Staff", [pms.zone]: "CCTV" };
for (const z of d.zones) { const f = p.locator(`[data-zone-add="${z.name}"]`); await f.locator('input[name="vid"]').fill("10"); await f.locator('input[name="vnm"]').fill(names[z.id]); await f.locator("button[type=submit]").click(); await W(300); }
d = await draft(); if (d.zones.every(z => (z.vlans || []).some(v => v.id === 10))) ok("each network has its own VLAN 10 (Staff / CCTV)"); else bad("zone vlans");
// a cable straight between the two sides' switches, VLAN 10 on both
await p.evaluate(() => { const d = JSON.parse(localStorage.getItem("talio.netcraft.draft")), a = d.devices.find(x => x.name === "Floor 2 switch"), b = d.devices.find(x => x.name === "PMS switch");
  const used = new Set(d.links.flatMap(l => [l.a + "/" + l.ap, l.b + "/" + l.bp])), pa = a.ports.find(q => !used.has(a.id + "/" + q.id)), pb = b.ports.find(q => !used.has(b.id + "/" + q.id)); pa.mode = "access"; pa.vlan = 10; pb.vlan = 10;
  d.links.push({ id: "lx", a: a.id, ap: pa.id, b: b.id, bp: pb.id }); localStorage.setItem("talio.netcraft.draft", JSON.stringify(d)); });
await p.reload(); await W(2500); kept = await p.evaluate(() => localStorage.getItem("talio.netcraft.draft")); await open(); await p.evaluate((k) => window.__ncLoad(JSON.parse(k)), kept); await W(400); if (await p.locator("#ncNewAsk").isVisible().catch(() => false)) { await p.locator("[role=dialog] [aria-label=\"Close\"]").first().click(); await W(400); }
await p.click('[data-tab="checks"]'); await W(300); ch = await p.locator("#ncChecks").innerText();
if (/joins .* and .*VLAN 10 \(Staff \/ CCTV\)|VLAN 10 \(CCTV \/ Staff\)/.test(ch)) ok("the crossing cable is reported: VLAN 10 means Staff on one side and CCTV on the other"); else bad("crossing " + ch.slice(0, 300));
// show one network
await p.selectOption("#ncZoneShow", { index: 2 }); await W(400);
const dim = await p.locator(".nc-node").evaluateAll(xs => xs.filter(x => x.style.opacity === "0.18").length);
if (dim > 3) ok(`Show one network: the other ${dim} devices fade`); else bad("dim " + dim);
await b.close(); console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nOK — networks"); process.exit(errors.length ? 1 : 0);
