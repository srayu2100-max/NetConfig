// The printout (owner, 18 Nov 2026): cable labels in the same font as the rest and the drawing no bigger than its real
// size; What to show (cable labels, IP addresses, schedule pages and columns); move and resize the drawing and move a
// device on the page; the Open list closes by itself.
import { chromium } from "playwright"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME });
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";try{localStorage.removeItem("talio.export.layout")}catch(e){}` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
const W = (ms = 300) => p.waitForTimeout(ms);
await p.goto("file://" + path.join(ROOT, "bundle.html")); await W(2500);
await p.evaluate(() => window.__enterSystem("secureoffice")); await W(); await p.click('#secureOffice [data-open="NetCraft"]'); await W(700);
await p.click('#ncNewAsk [data-new="net"]'); await W(400); await p.click('[data-tpl="hotel-starter"]'); await W(900);
// Open list
await p.click("#ncOpen"); await W(200); const o1 = await p.locator("#ncFiles").count(); await p.mouse.click(700, 600); await W(200);
if (o1 && !await p.locator("#ncFiles").count()) ok("Open: a click anywhere else closes the list"); else bad("open click-away");
await p.click("#ncOpen"); await W(200); await p.hover("#ncBrowse"); await W(100); await p.mouse.move(700, 650); await W(700);
if (!await p.locator("#ncFiles").count()) ok("… and moving the mouse away from it closes it"); else bad("open leave");
await p.click("#ncOpen"); await W(200); await p.keyboard.press("Escape"); await W(200);
if (!await p.locator("#ncFiles").count() && await p.locator("#netCraft").count()) ok("… and Escape closes only the list"); else bad("open esc");
// Preview
await p.click("#ncPreviewBtn"); await W(1000);
const svg0 = await p.locator('figure[data-page="Network"] img').getAttribute("src").then(decodeURIComponent);
if (/font-family="Arial, Helvetica, sans-serif" font-size="11"[^>]*paint-order="stroke">C1/.test(svg0)) ok("cable labels are in Arial like the rest, with a white edge so the line doesn't cross them"); else bad("label font");
const nested = svg0.match(/<svg x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="([\d.]+)"[^>]*viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/);
if (nested && +nested[1] <= +nested[3] + 0.5) ok(`the drawing is not blown up: ${Math.round(nested[1])} px wide on the page for ${Math.round(nested[3])} px real size`); else bad("scale " + (nested && nested.slice(1)));
if (/Cables and lines/.test(svg0) && /Cat6 copper \(solid\)/.test(svg0)) ok("the page has a cable key: each cable type's line"); else bad("no key");
if (/VLAN list/.test(svg0) && /GUEST WI-FI: VLAN 20/.test(svg0) && /10\.20\.0\.1\/24 – 255\.255\.255\.0/.test(svg0)) ok("… and a VLAN list with each VLAN's gateway and mask"); else bad("no vlan list");
{ const labs = [...svg0.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)" font-family="Arial, Helvetica, sans-serif" font-size="11" text-anchor="middle"[^>]*>(C\d+[^<]*)</g)].map(m => { const w = m[3].length * 6; return { x: +m[1] - w / 2, y: +m[2] - 10, w, h: 13, t: m[3] }; });
  const hit = []; for (let i = 0; i < labs.length; i++) for (let j = i + 1; j < labs.length; j++) { const a = labs[i], b = labs[j]; if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) hit.push(a.t + " / " + b.t); }
  if (labs.length >= 8 && !hit.length) ok(`no two cable labels overlap (${labs.length} labels)`); else bad("labels overlap: " + hit.join("; ") + " of " + labs.length); }
await p.click("#ncPvShowBtn"); await W(300);
await p.selectOption("#ncPvCab", "num"); await W(700);
let s1 = await p.locator('figure[data-page="Network"] img').getAttribute("src").then(decodeURIComponent);
if (/>C1<\/text>/.test(s1) && !/C1 · /.test(s1)) ok("What to show › cable labels: numbers only"); else bad("cab num");
await p.selectOption("#ncPvCab", "none"); await p.click("#ncPvIp"); await W(700);
s1 = await p.locator('figure[data-page="Network"] img').getAttribute("src").then(decodeURIComponent);
if (!/>C1/.test(s1) && !/192\.168\./.test(s1)) ok("… no cable labels and no IP addresses"); else bad("none/ip");
await p.click('[data-col-show="vlan"]'); await p.click('[data-col-show="port"]'); await W(700);
const sch = await p.locator('figure[data-page="Network cables"] img').getAttribute("src").then(decodeURIComponent);
if (!/>VLAN</.test(sch) && !/>Port</.test(sch) && />Cable</.test(sch)) ok("… the schedule drops the VLAN and Port columns"); else bad("cols");
const n0 = await p.locator("figure").count(); await p.click("#ncPvNetSched"); await W(700);
if (await p.locator("figure").count() === n0 - 1 && !await p.locator('figure[data-page="Network cables"]').count()) ok("… and the cable schedule page can be left out"); else bad("sched page");
await p.click("#ncPvKey"); await p.click("#ncPvVlans"); await W(700);
const s2 = await p.locator('figure[data-page="Network"] img').getAttribute("src").then(decodeURIComponent);
if (!/Cables and lines/.test(s2) && !/VLAN list/.test(s2)) ok("… both can be left out"); else bad("key/vlan off");
await p.click("#ncPvKey"); await p.click("#ncPvVlans");
await p.click("#ncPvNetSched"); await p.selectOption("#ncPvCab", "full"); await p.click("#ncPvIp"); await W(600);
// Move the drawing
const area = p.locator('[data-drawarea="net"]'), a0 = await area.boundingBox();
// find an empty spot inside the drawing area: a corner
await p.mouse.move(a0.x + 4, a0.y + a0.height - 4); await p.mouse.down(); await p.mouse.move(a0.x + 60, a0.y + a0.height + 20, { steps: 5 }); await p.mouse.up(); await W(900);
const a1 = await area.boundingBox();
if (Math.abs(a1.x - a0.x - 56) < 6 && Math.abs(a1.y - a0.y - 24) < 6) ok(`dragging the drawing moves it on the page (${Math.round(a1.x - a0.x)}, ${Math.round(a1.y - a0.y)} px)`); else bad("move " + JSON.stringify([a0, a1]));
// Resize from the corner
const h = await p.locator('[data-drawarea="net"] [data-resize]').boundingBox();
await p.mouse.move(h.x + 8, h.y + 8); await p.mouse.down(); await p.mouse.move(h.x - 60, h.y - 30, { steps: 5 }); await p.mouse.up(); await W(900);
const a2 = await area.boundingBox(), sz = await p.locator('[data-pv-size="net"]').inputValue();
if (a2.width < a1.width - 40 && Math.abs(a2.x - a1.x) < 4 && sz === "pct") ok(`dragging the corner makes it smaller (${Math.round(a1.width)} → ${Math.round(a2.width)} px), the top-left stays put`); else bad("resize " + JSON.stringify([a1, a2, sz]));
await p.selectOption('[data-pv-size="net"]', "auto"); await W(700);
const a3 = await area.boundingBox(); if (Math.abs((a3.x + a3.width / 2) - (a0.x + a0.width / 2)) < 4) ok("Real size puts it back in the middle"); else bad("reset");
// Move a device
const pos0 = await p.evaluate(() => JSON.parse(localStorage.getItem("talio.netcraft.draft") || "null"));
const before = await p.evaluate(() => { const ids = []; return ids; });
const ab = await area.boundingBox(); await W(200);
const dev = await p.evaluate(() => { const img = document.querySelector('figure[data-page="Network"] img'); return !!img; });
// press in the middle of the area: in the hotel starter there's a device near the centre-ish; try a grid of points until a device moves
let moved = false;
for (const [fx, fy] of [[0.5, 0.1], [0.5, 0.3], [0.3, 0.5], [0.5, 0.5], [0.7, 0.5], [0.1, 0.1]]) {
  await p.mouse.move(ab.x + ab.width * fx, ab.y + ab.height * fy); await p.mouse.down(); await p.mouse.move(ab.x + ab.width * fx + 40, ab.y + ab.height * fy + 40, { steps: 4 }); await p.mouse.up(); await W(700);
  const note = await p.locator("#netCraft").innerText(); if (/is moved\. Undo brings it back\./.test(note)) { moved = true; break; } }
if (moved) ok("dragging a device on the page moves that device"); else bad("device not moved");
// The cable key, the VLAN list and the cable table move and resize too
for (const key of ["netvlans", "netkey", "netsched"]) { const bx = p.locator(`[data-drawarea="${key}"]`); if (!await bx.count()) { bad("no box " + key); continue; }
  await bx.scrollIntoViewIfNeeded(); await W(200); const b0 = await bx.boundingBox();
  await p.mouse.move(b0.x + 10, b0.y + 10); await p.mouse.down(); await p.mouse.move(b0.x + (key === "netkey" ? -70 : 90), b0.y - 60, { steps: 5 }); await p.mouse.up(); await W(900);
  const b1 = await bx.boundingBox(); const h = await p.locator(`[data-drawarea="${key}"] [data-resize]`).boundingBox();
  await p.mouse.move(h.x + 8, h.y + 8); await p.mouse.down(); await p.mouse.move(h.x + 50, h.y + 30, { steps: 5 }); await p.mouse.up(); await W(900);
  const b2 = await bx.boundingBox();
  if (Math.abs(b1.x - b0.x - (key === "netkey" ? -80 : 80)) < 6 && Math.abs(b1.y - b0.y + 70) < 6 && b2.width > b1.width + 30 && Math.abs(b2.x - b1.x) < 4 && Math.abs(b2.y - b1.y) < 4) ok(`${key}: moves across the page and grows from its corner (${Math.round(b1.width)} → ${Math.round(b2.width)} px)`);
  else bad(key + " " + JSON.stringify([b0, b1, b2])); }
await p.click('[data-pv-reset="net"]'); await W(800);
// Your own text
await p.click("#ncPvAddText"); await W(700);
await p.fill("#ncPvTextBody", "Server room: Level 1\nKey at the front desk"); await p.selectOption("#ncPvTextSize", "24"); await p.click("#ncPvTextBold"); await p.click("#ncPvTextBox"); await W(800);
let sv = await p.locator('figure[data-page="Network"] img').getAttribute("src").then(decodeURIComponent);
if (/font-size="24" font-weight="bold"[^>]*>Server room: Level 1</.test(sv) && />Key at the front desk</.test(sv)) ok("Add text: two lines, size 24, bold, in a box, on the page"); else bad("text not on page");
await p.click('#ncPvText button[aria-label="Done"]'); await W(300);
const tb = p.locator('[data-drawarea^="text:"]'); await tb.scrollIntoViewIfNeeded(); await W(300); const t0 = await tb.boundingBox();
await p.mouse.move(t0.x + 10, t0.y + 10); await p.mouse.down(); await p.mouse.move(t0.x + 210, t0.y + 110, { steps: 5 }); await p.mouse.up(); await W(800);
const t1 = await tb.boundingBox(); if (Math.abs(t1.x - t0.x - 200) < 6 && Math.abs(t1.y - t0.y - 100) < 6) ok("… it drags anywhere on the page"); else bad("text move " + JSON.stringify([t0, t1]));
await p.mouse.click(t1.x + 10, t1.y + 10); await W(400);
if (await p.locator("#ncPvText").count()) ok("… a click on it opens it again"); else bad("reopen");
await p.click("#ncPvTextDelete"); await W(700);
sv = await p.locator('figure[data-page="Network"] img').getAttribute("src").then(decodeURIComponent);
if (!/Server room: Level 1/.test(sv)) ok("… and Delete takes it off"); else bad("delete");
// Snap, arrow keys, undo, approval stamp, saved layout
const vb = p.locator('[data-drawarea="netvlans"]'); await vb.scrollIntoViewIfNeeded(); await W(200); const v0 = await vb.boundingBox();
await p.mouse.click(v0.x + 10, v0.y + 10); await W(300); await p.keyboard.press("ArrowRight"); await W(600); await p.keyboard.press("Shift+ArrowUp"); await W(700);
const v1 = await vb.boundingBox(); if (v1.x > v0.x + 0.5 && v1.x < v0.x + 4 && v1.y < v0.y - 5) ok(`arrow keys nudge the box (→ ${(v1.x - v0.x).toFixed(1)} px, Shift+↑ ${(v0.y - v1.y).toFixed(1)} px)`); else bad("nudge " + JSON.stringify([v0, v1]));
await p.click("#ncPvUndo"); await W(600); await p.click("#ncPvUndo"); await W(700); const v2 = await vb.boundingBox();
if (Math.abs(v2.x - v0.x) < 1 && Math.abs(v2.y - v0.y) < 1) ok("Undo in the preview puts it back"); else bad("undo " + JSON.stringify([v0, v2]));
const fr = await p.locator('[data-drawarea="net"]').boundingBox(); // drag the VLAN list near the drawing's left edge: it snaps to it
await p.mouse.move(v2.x + 10, v2.y + 10); await p.mouse.down(); await p.mouse.move(v2.x + 10 + (fr.x - v2.x) + 2, v2.y - 40, { steps: 6 }); await p.mouse.up(); await W(800);
const v3 = await vb.boundingBox(); if (Math.abs(v3.x - fr.x) < 1.5) ok("moving a box near another's edge snaps it into line"); else bad("snap " + v3.x + " vs " + fr.x);
await p.click("#ncPvStamp"); await W(700);
let sv2 = await p.locator('figure[data-page="Network"] img').getAttribute("src").then(decodeURIComponent);
if (/>Approval</.test(sv2) && />Approved by:</.test(sv2) && await p.locator('[data-drawarea="stamp"]').count()) ok("the approval stamp goes on the page and can be moved like the rest"); else bad("stamp");
await p.click("#ncPvSaveLayout"); await W(300);
const saved = await p.evaluate(() => JSON.parse(localStorage.getItem("talio.netcraft.printDefault") || "null"));
if (saved && saved.netvlans) ok("Save this layout keeps the box positions for new drawings"); else bad("save layout " + JSON.stringify(saved));
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nOK — the printout can be laid out and trimmed"); process.exit(errors.length ? 1 : 0);
