// NetConfig › WiFi analyzer (owner, 6 Dec 2026: NetSpot's features in our own tool, "I choose all"): Networks (a pasted
// netsh scan in a browser, the desktop app's own scan), the floor heatmap from a walk survey, and the iperf3 speed test.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import path from "path"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const NETSH = `
Interface name : Wi-Fi
There are 4 networks currently visible.

SSID 1 : Talio-Guest
    Network type            : Infrastructure
    Authentication          : WPA2-Personal
    Encryption              : CCMP
    BSSID 1                 : a4:6c:2a:10:01:a2
         Signal             : 98%
         Radio type         : 802.11ax
         Band               : 5 GHz
         Channel            : 36
    BSSID 2                 : a4:6c:2a:10:01:a0
         Signal             : 86%
         Radio type         : 802.11ax
         Band               : 2.4 GHz
         Channel            : 6

SSID 2 : CafeNet-2G
    Network type            : Infrastructure
    Authentication          : WPA2-Personal
    Encryption              : CCMP
    BSSID 1                 : 30:b5:c2:aa:10:20
         Signal             : 58%
         Radio type         : 802.11n
         Channel            : 3

SSID 3 : Lobby-Free
    Network type            : Infrastructure
    Authentication          : Open
    Encryption              : None
    BSSID 1                 : f0:9f:c2:33:44:55
         Signal             : 52%
         Radio type         : 802.11n
         Band               : 2.4 GHz
         Channel            : 6
`;
const weaker = NETSH.replace("98%", "40%").replace("86%", "30%");
const HIDDEN = `
SSID 4 : 
    Network type            : Infrastructure
    Authentication          : WPA3-Personal
    Encryption              : CCMP
    BSSID 1                 : 9e:ce:88:d4:58:f6
         Signal             : 100%
         Radio type         : 802.11ax
         Band               : 5 GHz
         Channel            : 100
`;
const IPERF_TXT = `Connecting to host 10.99.0.5, port 5201
[  5] local 10.10.0.40 port 51234 connected to 10.99.0.5 port 5201
[ ID] Interval           Transfer     Bitrate         Retr
[  5]   0.00-5.00   sec  56.2 MBytes  94.3 Mbits/sec    0             sender
[  5]   0.00-5.00   sec  56.0 MBytes  93.9 Mbits/sec                  receiver

iperf Done.`;
const SVG = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="800" height="500" fill="#fff"/><rect x="20" y="20" width="760" height="460" fill="none" stroke="#333" stroke-width="4"/></svg>`);
const oui = fs.readFileSync(path.join(ROOT, "public/netconfig/oui.json"));
const open = async (desk) => {
  const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1600, height: 1000 } })).newPage();
  await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)|a573\.net|cesnet\.cz|e-caps\.net|fs-it\.systems|garr\.it|kamilszczepanski\.com|librespeed\.fi|rackgenius\.com|sharktech\.net|skoultsos\.eu|sox\.rs|clouvider\.net|turris\.cz/, r => r.abort());
  await p.route(/netconfig\/oui\.json$/, r => r.fulfill({ status: 200, contentType: "application/json", body: oui }));
  // Cloudflare's speed test, answered here: 200 KB each download, the trace page with the IP and the city reached.
  await p.route(/speed\.cloudflare\.com/, r => { const u = new URL(r.request().url()), h = { "access-control-allow-origin": "*" };
    if (u.pathname === "/cdn-cgi/trace") return r.fulfill({ status: 200, headers: h, contentType: "text/plain", body: "ip=103.240.243.57\ncolo=BKK\nloc=LA\n" });
    if (u.pathname === "/__down") return r.fulfill({ status: 200, headers: h, contentType: "application/octet-stream", body: Buffer.alloc(Math.min(200000, +u.searchParams.get("bytes") || 0)) });
    return r.fulfill({ status: 200, headers: h, body: "" }); });
  await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";` + (desk ? `window.netconfigDesktop={net:{interfaces:async()=>[],wifi:{
      scan:async()=>{window.__scans=(window.__scans||0)+1;return{ok:true,os:"windows",text:${JSON.stringify(NETSH)},connected:"Talio-Guest"};},
      speed:async(o)=>{window.__speed=o;return{ok:true,down:JSON.stringify({end:{sum_received:{bits_per_second:412e6},sum_sent:{bits_per_second:415e6}}}),up:JSON.stringify({end:{sum_received:{bits_per_second:288e6},sum_sent:{bits_per_second:290e6,retransmits:3}}}),pings:[3,4,3,5]};},
      pickIperf:async()=>({ok:true,path:"C:/iperf3/iperf3.exe"}),
      whoami:async()=>({ok:true,ip:"103.240.243.57",isp:"Lao Telecom",city:"Vientiane",country:"LA",colo:"Bangkok"}),
      link:async()=>{const L=window.__links||[];const i=Math.min(window.__li=(window.__li||0)+1,L.length)-1;const v=L[i];return v==null?{ok:true,os:"windows",text:"    State : disconnected"}:{ok:true,os:"windows",text:"    State : connected\\n    SSID : Hotel\\n    AP BSSID : "+v[0]+"\\n    Channel : "+v[1]+"\\n    Signal : 80%\\n    Rssi : "+v[2]+"\\n"};},
      capture:{start:async(o)=>{window.__cap=o;return{ok:true,file:"/Users/me/Downloads/NetConfig capture.pcapng"};},stop:async()=>({ok:true,file:"/Users/me/Downloads/NetConfig capture.pcapng",size:40960,seconds:3}),show:async(f)=>{window.__shown=f;}}}}};` : "") + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
  p.on("pageerror", e => bad("pageerror: " + e.message));
  await p.goto(APP); await p.waitForTimeout(2500);
  
  await p.click('#netConfig [data-rib="tools"]'); await p.waitForTimeout(300); await p.click('#ncfToolbox [data-tool="wifi"]'); await p.waitForTimeout(600); await p.click('[data-wview="networks"]'); await p.waitForTimeout(300);
  return p;
};

console.log("Browser: pasted scans");
{ const p = await open(false), W = (ms = 300) => p.waitForTimeout(ms);
  if (await p.locator("#ncfWifiAn").isVisible() && /Browser: paste a scan/.test(await p.locator("#ncfWifiMode").innerText()) && await p.locator("#ncfWifiBox").isVisible()) ok("Tools › WiFi analyzer opens in a tab; in a browser it asks for a pasted scan"); else bad("wifi tab");
  // A copy button says it copied (test pass, 5 Dec 2026: the command buttons copied without a word).
  await p.click('#ncfWifiBox button:has-text("Windows")'); await W(200);
  if (/Copied: netsh wlan show networks mode=bssid/.test(await p.locator("#ncfNote").innerText().catch(() => ""))) ok("the Windows button copies the scan command and says so"); else bad("copy note");
  await p.fill("#ncfWifiBoxText", NETSH); await p.click("#ncfWifiBoxRead"); await W(1500);
  const rows = await p.locator("#ncfWifiTable tbody tr").evaluateAll(es => es.map(e => e.innerText.replace(/\s+/g, " ").trim()));
  if (rows.length === 4 && /^Talio-Guest A4:6C:2A:10:01:A2 36 5 WPA2 Cisco Systems, Inc ax -51 -51 -51 -51 - now$/.test(rows[0])) ok("Networks around you: SSID, BSSID, channel, band, security, vendor, mode, signal, avg, max, min, noise, last seen; 98% is −51 dBm"); else bad("rows " + JSON.stringify(rows));
  if (rows.some(r => /^CafeNet-2G 30:B5:C2:AA:10:20 3 2\.4 WPA2 TP-LINK .* n -71/.test(r))) ok("a network with no Band line gets it from its channel (3 → 2.4 GHz); its maker from the BSSID"); else bad("band");
  if (rows.some(r => /^Lobby-Free .* 6 2\.4 Open Ubiquiti/.test(r))) ok("an open network says Open"); else bad("open");
  if (/5 of 4|4 of 4/.test(await p.locator("#ncfNearPicked").innerText()) && (await p.locator("#ncfNearChart [data-line]").count()) === 4) ok("the first scan ticks the strongest (all 4 here) and draws them on the chart: 4 of 4 networks selected"); else bad("picked " + await p.locator("#ncfNearPicked").innerText());
  await p.locator("#ncfWifiTable tbody tr").nth(3).click(); await W(200);
  if (/^3 of 4 networks selected$/.test(await p.locator("#ncfNearPicked").innerText()) && (await p.locator("#ncfNearChart [data-line]").count()) === 3) ok("clicking a row unticks it: 3 of 4 networks selected, 3 lines"); else bad("untick " + await p.locator("#ncfNearPicked").innerText());
  // A second scan: weaker, and a hidden network on top. Each access point now has an average, strongest and weakest.
  await p.click("#ncfWifiPaste"); await p.fill("#ncfWifiBoxText", weaker + HIDDEN); await p.click("#ncfWifiBoxRead"); await W(800);
  const rows2 = await p.locator("#ncfWifiTable tbody tr").evaluateAll(es => es.map(e => e.innerText.replace(/\s+/g, " ").trim()));
  if (rows2.some(r => /^Talio-Guest A4:6C:2A:10:01:A2 .* -80 -65 -51 -80 - now$/.test(r))) ok("a second scan adds up: signal −80 now, average −65, strongest −51, weakest −80"); else bad("merge " + JSON.stringify(rows2));
  if (rows2.some(r => /^\[Hidden SSID\] 9E:CE:88:D4:58:F6 100 5 WPA3 - ax/.test(r))) ok("a network with no name is [Hidden SSID]; its randomised BSSID has no vendor (-); WPA3"); else bad("hidden " + JSON.stringify(rows2));
  if (/of 5 networks selected/.test(await p.locator("#ncfNearPicked").innerText())) ok("the hidden network is added to the count"); else bad("count5");
  await p.click('[data-sort="ssid"]'); await W(200);
  if (/^CafeNet-2G/.test((await p.locator("#ncfWifiTable tbody tr").first().innerText()).trim())) ok("clicking SSID sorts by name"); else bad("sort");
  await p.click('[data-sort="signal"]'); await W(200);
  if (/^\[Hidden SSID\]/.test((await p.locator("#ncfWifiTable tbody tr").first().innerText()).trim())) ok("clicking Signal sorts strongest first"); else bad("sort sig " + await p.locator("#ncfWifiTable tbody tr").first().innerText());
  // Back to the first scan for the checks that follow.
  await p.click("#ncfNearClear"); await p.click("#ncfWifiPaste"); await p.fill("#ncfWifiBoxText", NETSH); await p.click("#ncfWifiBoxRead"); await W(800);
  if (/4 access points · 3 networks/.test(await p.locator("#ncfWifiSum").innerText())) ok("summary: 4 access points · 3 networks"); else bad("sum " + await p.locator("#ncfWifiSum").innerText());
  const fix = await p.locator("#ncfWifiFix").innerText();
  if (/Channel 3 overlaps channels 1 and 6\. Move CafeNet-2G to 1, 6 or 11\./.test(fix) && /Lobby-Free is open, with no password\./.test(fix)) ok("What to fix: channel 3 overlaps 1 and 6; Lobby-Free has no password"); else bad("fix " + fix);
  if ((await p.locator('[data-chart="2.4 GHz"] [data-ch="6"]').getAttribute("data-n")) === "2" && (await p.locator('[data-chart="2.4 GHz"] [data-ch="3"]').getAttribute("data-n")) === "1") ok("2.4 GHz chart: two access points on channel 6, one on 3"); else bad("chart");
  await p.click('[data-band="5 GHz"]'); await W(200); if ((await p.locator("#ncfWifiTable tbody tr").count()) === 1) ok("the 5 GHz filter leaves one"); else bad("filter"); await p.click('[data-band="All"]');
  await p.click("#ncfWifiCsv"); await W(400); if ((await p.evaluate(() => window.__saves || [])).some(n => /^Wi-Fi scan .*\.csv$/.test(n))) ok("Save as CSV"); else bad("csv");
  await p.click("#ncfApprovedBtn"); await p.fill("#ncfApproved", "Lobby-Free"); await W(300);
  if (/not on your approved list/.test(await p.locator("#ncfWifiFix").innerText()) && !/Evil twin/.test(await p.locator("#ncfWifiFix").innerText())) ok("an approved list of names: the other networks are called out"); else bad("approved " + await p.locator("#ncfWifiFix").innerText());
  await p.fill("#ncfApproved", "Lobby-Free\n00:00:00"); await W(300);
  if (/Evil twin\? Lobby-Free is on/.test(await p.locator("#ncfWifiFix").innerText())) ok("with your BSSIDs listed, Lobby-Free on another BSSID is a possible evil twin"); else bad("twin " + await p.locator("#ncfWifiFix").innerText());
  await p.fill("#ncfApproved", ""); await p.click("#ncfApprovedBtn");

  console.log("\nFloor heatmap, its own tool");
  // The Wi-Fi tool has no Floor heatmap view any more (clean-up, 20 Dec 2026): it is one tool, opened from Tools.
  if (await p.locator('[data-wview="survey"]').count() === 0) ok("the Wi-Fi tool has no second way into the Floor heatmap"); else bad("survey view still there");
  await p.click('#netConfig [data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="heatmap"]'); await W(300);
  if ((await p.locator('[data-tabk="heatmap"]').getAttribute("aria-selected")) === "true" && await p.locator("#ncfHeatmap").isVisible()) ok("Tools › Floor heatmap opens in its own tab"); else bad("heatmap tab");
  await p.setInputFiles("#ncfSurveyImg", { name: "floor3.svg", mimeType: "image/svg+xml", buffer: SVG }); await W(800);
  if (await p.locator("#ncfSurveyMap").isVisible()) ok("a floor plan image loads"); else bad("no map");
  // scale: two points 400 px apart are 20 m
  await p.click("#ncfSurveyScale"); const at = async (x, y) => { await p.evaluate(() => document.querySelector("#ncfSurveyMap").scrollIntoView({ block: "center" })); const box = await p.locator("#ncfSurveyMap").boundingBox(); await p.mouse.click(box.x + box.width * x / 800, box.y + box.height * y / 500); };   // measured at each click: the page can scroll
  await at(100, 250); await at(500, 250); await p.fill("#ncfSurveyMetres", "20"); await p.click("#ncfSurveyScaleOk"); await W(300);
  if (/Scale set: 20 m is 400 pixels/.test(await p.locator("#ncfNote").innerText())) ok("scale: two points and a distance (20 m = 400 px)"); else bad("scale " + await p.locator("#ncfNote").innerText().catch(() => ""));
  for (const [x, y, t, l] of [[150, 120, NETSH, "Lobby"], [650, 380, weaker, "Room 305"], [400, 250, NETSH, ""]]) {
    if (l) await p.fill("#ncfSurveyLabel", l); await at(x, y); await W(300);
    if (!(await p.locator("#ncfSurveyPending").count())) { bad("no paste box for the point"); break; }
    await p.fill("#ncfSurveyBoxText", t); await p.click("#ncfSurveyBoxRead"); await W(400); }
  const list = await p.locator("#ncfSurveyList [data-point]").evaluateAll(es => es.map(e => e.innerText.replace(/\s+/g, " ").trim()));
  if (list.length === 3 && /^1 Lobby -51 dBm$/.test(list[0]) && /^2 Room 305 -71 dBm$/.test(list[1]) && /^3 Point 3 -51 dBm$/.test(list[2])) ok("3 readings: named Lobby, Room 305 (its strongest network, −71 dBm), and Point 3 when no name was typed"); else bad("list " + JSON.stringify(list));
  if ((await p.locator("#ncfSurveyMap [data-dot]").count()) === 3) ok("each reading is a numbered dot on the plan"); else bad("dots");
  // the canvas is the plan at 1 cell per 5 px: (150,120) is the strong Lobby reading, (650,380) the weaker Room 305
  const heat = () => p.evaluate(() => { const c = document.querySelector("#ncfSurveyMap canvas"), g = c.getContext("2d"), px = (x, y) => [...g.getImageData(Math.floor(x / 5), Math.floor(y / 5), 1, 1).data], d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return { n, all: d.length / 4, lobby: px(150, 120), room: px(650, 380), corner: px(795, 5) }; });
  const h1 = await heat(); if (h1.lobby[1] > h1.lobby[0] && h1.room[0] > h1.room[1] && h1.lobby[3] && !h1.corner[3]) ok(`the heatmap is green at the strong reading, orange at the weaker one, and blank beyond 15 m (${h1.n} of ${h1.all} cells coloured)`); else bad("heat " + JSON.stringify(h1));
  await p.selectOption("#ncfSurveySsid", "CafeNet-2G"); await p.click('[data-metric="count"]'); await W(300);
  if (/0 access points/.test(await p.locator("#ncfSurveyLegendL").innerText())) ok("the map can show one network, and other measures (access points heard)"); else bad("metric");
  await p.click('[data-metric="signal"]'); await p.selectOption("#ncfSurveySsid", "");
  await p.click("#ncfSurveyUndo"); await W(200); if ((await p.locator("#ncfSurveyList [data-point]").count()) === 2) ok("Undo last point"); else bad("undo");
  await p.click("#ncfSurveyCsv"); await p.click("#ncfSurveySave"); await p.click("#ncfSurveyPdf"); await W(2500);
  const saves = await p.evaluate(() => window.__saves || []);
  if (saves.some(n => /^Floor survey .*\.csv$/.test(n)) && saves.some(n => /^Floor survey .*\.wifisurvey\.json$/.test(n))) ok("the survey saves as a file to open again, and as CSV"); else bad("saves " + saves);
  if (saves.some(n => /^Floor survey report .*\.pdf$/.test(n))) ok("Save report (PDF)"); else bad("pdf " + saves + " " + await p.locator("#ncfNote").innerText().catch(() => ""));

  console.log("\nPass / fail and more map types");
  await p.selectOption("#ncfSurveyReq", "voice"); await W(300);
  const gtxt = await p.locator("#ncfSurveyGrade").innerText(), marks = await p.locator("#ncfSurveyList [data-grade]").evaluateAll(es => es.map(e => e.getAttribute("data-grade")));
  if (/of 2 points pass/.test(gtxt) && marks.length === 2 && marks[1] === "fail") ok(`graded against voice: "${gtxt}", Room 305 (−71 dBm) fails`); else bad("grade " + gtxt + " " + marks);
  await p.click('[data-metric="pass"]'); await W(300);
  if (/Fails the requirement/.test(await p.locator("#ncfSurveyLegendL").innerText())) ok("the map can show pass / fail"); else bad("pass map");
  for (const m of ["second", "snr", "fast", "ping", "jitter"]) if (!(await p.locator(`[data-metric="${m}"]`).count())) bad("no metric " + m);
  ok("second AP, SNR, 5/6 GHz, ping and jitter maps are offered");
  await p.click("#ncfSurveyPdf"); await W(2000);
  console.log("\nPlanning");
  await p.click('[data-smode="plan"]'); await W(200);
  await p.click('[data-metric="signal"]'); await p.click("#ncfPlanAp"); await at(200, 250); await W(200);
  await p.click("#ncfPlanWall"); await p.selectOption('[aria-label="Wall material"]', "concrete"); await at(400, 50); await at(400, 450); await W(600);
  if ((await p.locator("[data-planmark]").count()) === 1 && (await p.locator('[data-wall="concrete"]').count()) === 1 && /AP 1 · 5 GHz ch 36 · 20 dBm/.test(await p.locator("#ncfPlanList").innerText())) ok("an access point (5 GHz, channel 36, 20 dBm) and a concrete wall are placed"); else bad("plan " + await p.locator("#ncfPlanList").innerText() + " walls " + JSON.stringify(await p.locator("[data-wall]").evaluateAll(es => es.map(e => [e.getAttribute("data-wall"), e.getAttribute("x1"), e.getAttribute("y1"), e.getAttribute("x2"), e.getAttribute("y2")]))) + " marks " + await p.locator("[data-planmark]").count());
  const ph = await p.evaluate(() => { const c = document.querySelector("#ncfSurveyMap canvas"), g = c.getContext("2d"), px = (x, y) => [...g.getImageData(Math.floor(x / 5), Math.floor(y / 5), 1, 1).data]; return { near: px(260, 250), behind: px(480, 250), same: px(320, 250) }; });
  // 5 m (near), 6 m (same side) and 14 m behind 15 dB of concrete: green near, red behind the wall
  if (ph.near[3] && ph.near[1] > ph.near[0] && ph.behind[0] > ph.behind[1]) ok("the predicted map is green near the access point and red behind the concrete wall"); else bad("plan heat " + JSON.stringify(ph));
  await p.click("#ncfSurveyPdf"); await W(2000);
  if ((await p.evaluate(() => window.__saves || [])).some(n => / plan .*\.pdf$/.test(n))) ok("the plan is saved as a PDF report"); else bad("plan pdf");
  console.log("\nWall materials, antennas and floors");
  const px = (x, y) => p.evaluate(([x, y]) => { const c = document.querySelector("#ncfSurveyMap canvas"); return [...c.getContext("2d").getImageData(Math.floor(x / 5), Math.floor(y / 5), 1, 1).data]; }, [x, y]);
  // the wall tool is still chosen from the step before
  const wallOpts = await p.locator('[aria-label="Wall material"] option').allInnerTexts();
  if (wallOpts.some(o => /^Glass \(3\/5\/6 dB\)$/.test(o)) && wallOpts.some(o => /Low-E/.test(o)) && wallOpts.length >= 12) ok(`the wall library has ${wallOpts.length} materials, each with its loss at 2.4/5/6 GHz (Glass 3/5/6 dB)`); else bad("materials " + wallOpts);
  await p.click("#ncfMaterials summary"); await p.fill('[aria-label="New material name"]', "Server room door"); await p.fill('[aria-label="New material 5 GHz dB"]', "18"); await p.click("#ncfMatAdd button"); await W(200);
  if ((await p.locator('[aria-label="Wall material"] option').allInnerTexts()).some(o => /^Server room door \(13\/18\/21 dB\)$/.test(o))) ok("your own material is added (5 GHz typed, 2.4 and 6 GHz filled in: 13/18/21 dB) and chosen for the next wall"); else bad("own material");
  if (await p.evaluate(() => /Server room door/.test(localStorage.getItem("netconfig.wifi.library") || ""))) ok("the library is kept on this computer for the next project"); else bad("library not kept");
  await p.click("#ncfPlanWall");
  const before = await px(260, 250);
  await p.selectOption('[aria-label="AP 1 antenna"]', "patch"); await W(200); await p.selectOption('[aria-label="AP 1 points"]', "270"); await W(500);
  const after = await px(260, 250), aimed = await px(140, 250);
  if (after[0] > before[0] + 40 && aimed[1] > aimed[0] && (await p.locator('[data-aim="AP 1"]').count()) === 1) ok("a 60° patch pointing left: behind it (right) gets weaker, in front stays green, and an arrow shows where it points"); else bad(`antenna ${before} ${after} ${aimed}`);
  await p.selectOption('[aria-label="AP 1 antenna"]', "omni"); await W(300);
  const PLANET = "NAME Test patch\nGAIN 9 dBi\nHORIZONTAL 360\n" + Array.from({ length: 360 }, (_, d) => `${d} ${(Math.min(d, 360 - d) <= 30 ? 0 : 25).toFixed(1)}`).join("\n") + "\nVERTICAL 360\n0 0\n";
  await p.click("#ncfPlanAp"); await p.setInputFiles("#ncfPlanAntFile", { name: "test-patch.msi", mimeType: "text/plain", buffer: Buffer.from(PLANET) }); await W(400);
  if (/Test patch is added: 60° beam, \+6 dB/.test(await p.locator("#ncfNote").innerText()) && (await p.locator("#ncfPlanAnt option").allInnerTexts()).some(o => /Test patch/.test(o))) ok("a vendor antenna file (MSI Planet) is read: 60° beam, +6 dB over a built-in antenna"); else bad("planet " + await p.locator("#ncfNote").innerText());
  await p.click("#ncfPlanAp");
  // A second floor above, with its own plan: AP 1 (floor below) reaches it through the concrete slab, shown faintly.
  await p.click("#ncfFloorAdd"); await W(300);
  if ((await p.locator('#ncfFloors [data-floor]').count()) === 2 && (await p.locator('[data-floor="1"]').getAttribute("aria-selected")) === "true" && /No floor plan yet/.test(await p.locator("#ncfSurvey").innerText())) ok("Add floor: Floor 2, empty, is shown"); else bad("add floor");
  await p.setInputFiles("#ncfSurveyImg", { name: "floor4.svg", mimeType: "image/svg+xml", buffer: SVG }); await W(800);
  await p.click("#ncfSurveyScale"); const at2 = at;
  await at2(100, 250); await at2(500, 250); await p.fill("#ncfSurveyMetres", "20"); await p.click("#ncfSurveyScaleOk"); await W(300);
  await p.click('[data-smode="plan"]'); await W(500);
  const up = await px(200, 250), down = before;
  if ((await p.locator('[data-ghost="AP 1"]').count()) === 1 && up[3] && up[0] > down[0] + 40) ok("on Floor 2, AP 1 of Floor 1 shows faintly and its signal comes through the floor, weaker than below"); else bad(`floor 2 ${up} ${down}`);
  await p.click("#ncfPlanOthers"); await W(400);
  if (!(await px(200, 250))[3]) ok("Include access points on the other floors can be turned off"); else bad("others off");
  await p.click("#ncfPlanOthers"); await W(200);
  await p.click("#ncfSurveySave"); await W(400);
  if ((await p.evaluate(() => window.__saves || [])).filter(n => /^Floor survey .*\.wifisurvey\.json$/.test(n)).length >= 2) ok("the project (both floors) saves as one file"); else bad("project save");
  await p.click('[data-floor="0"]'); await W(300);
  if ((await p.locator("[data-planmark]").count()) === 1 && (await p.locator('[data-ghost]').count()) === 0) ok("back on Floor 1: its own access point, nothing from the empty floor above"); else bad("floor 1 again");
  console.log("\nCoverage, auto placement, channels, capacity, calibration");
  const covTxt = async () => (await p.locator("#ncfPlanCoverage").innerText().catch(() => ""));
  const c0 = await covTxt(), pct = (t) => +((t.match(/(\d+)%/) || [])[1] || -1);
  if (/Coverage: \d+% of Floor 1 at -67 dBm or better \(second AP -70 dBm\)/.test(c0.replace(/−/g, "-"))) ok(`coverage of the floor against the voice requirement: "${c0}"`); else bad("coverage " + c0);
  const n0 = await p.locator("[data-planmark]").count();
  await p.click("#ncfPlanAuto"); await W(1500);
  const n1 = await p.locator("[data-planmark]").count(), c1 = await covTxt();
  if (n1 > n0 && pct(c1) > pct(c0) && /access points? added on 5 GHz for -67 dBm/.test((await p.locator("#ncfNote").innerText()).replace(/−/g, "-"))) ok(`Auto-place adds ${n1 - n0} access points: ${c0} → ${c1}`); else bad(`auto ${n0} ${n1} ${c0} ${c1} ` + await p.locator("#ncfNote").innerText());
  await p.click("#ncfPlanChannels"); await W(400);
  const chans = await p.locator("[data-planmark]").allInnerTexts();
  if (new Set(chans.map(t => (t.match(/ch(\d+)/) || [])[1])).size >= Math.min(3, chans.length)) ok(`Plan channels spreads them: ${chans.join(", ")}`); else bad("channels " + chans);
  await p.click("#ncfPlanZone"); await p.fill('[aria-label="Zone name"]', "Ballroom"); await p.fill('[aria-label="Clients in the zone"]', "200"); await at(450, 100); await at(750, 450); await W(400);
  if ((await p.locator('[data-zone="Ballroom"][data-zoneok="no"]').count()) === 1 && /Ballroom: 200 clients, needs 8/.test(await p.locator("#ncfZoneList").innerText())) ok("a capacity zone for 200 clients needs 8 access points and shows red until it has them"); else bad("zone " + await p.locator("#ncfZoneList").innerText().catch(() => ""));
  await p.click("#ncfPlanZone");
  await p.click("#ncfCalibrate"); await W(300);
  if (/needs 3 or more walk-survey readings|Calibrated from/.test(await p.locator("#ncfNote").innerText())) ok("Calibrate from walk survey answers in words: " + (await p.locator("#ncfNote").innerText()).slice(0, 90)); else bad("calibrate " + await p.locator("#ncfNote").innerText());
  await p.click("#ncfSurveyPdf"); await W(2000);
  if ((await p.evaluate(() => window.__saves || [])).filter(n => / plan .*\.pdf$/.test(n)).length >= 2) ok("the plan PDF with its install sheet is saved"); else bad("install sheet pdf");
  await p.click('[data-smode="survey"]'); await p.click('[data-tabk="wifi"]'); await W(200);

  console.log("\nSpeed test, over the internet with nothing to type");
  await p.click('[data-wview="test"]'); await W(200);
  if ((await p.locator('#ncfWifiAn [role="tablist"] [data-wview]').allInnerTexts()).join(",") === "Location test,Networks around you,Beacon details,Roaming and capture") ok("the Wi-Fi tool has four views; Speed test is a mode of the Room test"); else bad("views " + await p.locator('#ncfWifiAn [role="tablist"] [data-wview]').allInnerTexts());
  console.log("\nBeacon details");
  await p.click('[data-wview="beacons"]'); await W(200);
  await p.setInputFiles("#ncfBeaconFile", path.join(ROOT, "tests/fixtures/wifi7-beacon.pcap")); await W(400);
  const brow = await p.locator('#ncfBeaconTable [data-beacon="aa:bb:cc:00:00:21"]').innerText().catch(() => "");
  if (/Office-7/.test(brow) && /-48 dBm/.test(brow) && /6 GHz ch 37/.test(brow) && /320 MHz/.test(brow) && /Wi-Fi 7/.test(brow) && /WPA2\/WPA3/.test(brow) && /3 links/.test(brow)) ok("a capture file opens: Office-7, −48 dBm, 6 GHz ch 37, 320 MHz, Wi-Fi 7, WPA2/WPA3, 3 links"); else bad("beacon row " + brow);
  if ((await p.locator('#ncfBeaconTable [data-roam="k v r"]').count()) === 1) ok("802.11k, v and r are shown"); else bad("kvr");
  await p.click('#ncfBeaconTable [data-beacon="aa:bb:cc:00:00:21"]'); await W(200);
  const mlo = await p.locator("#ncfBeaconMlo [data-mlolink]").allInnerTexts();
  if (mlo.length === 3 && /5 GHz\s+36/.test(mlo[0]) && /this one/.test(mlo[1]) && /2\.4 GHz\s+6/.test(mlo[2]) && /mobility domain 3412/.test(await p.locator("#ncfBeaconRoam").innerText())) ok("the details show each MLO link (5 GHz 36, 6 GHz 37 this one, 2.4 GHz 6) and the 802.11r mobility domain"); else bad("mlo " + mlo);
  await p.click("#ncfBeaconCsv"); await W(300);
  if ((await p.evaluate(() => window.__saves || [])).some(n => /^Wi-Fi beacons .*\.csv$/.test(n))) ok("beacons save as CSV"); else bad("beacon csv");
  await p.click('[data-wview="test"]'); await W(200);
  // One test, no overlap (owner, 20 Dec 2026: "I don't want to see overlap"): no Speed only mode; its iperf3 servers are in
  // the Room test's Test server list.
  if (!(await p.locator('[data-wview="speed"], [data-wmode]').count())) ok("there is no separate Speed only mode"); else bad("speed only mode still shown");
  await p.click('#ncfWifiServer [role="combobox"]'); await W(300);
  const kinds = await p.locator("#ncfWifiServerList [data-sv]").allInnerTexts();
  if (kinds.some(x => /\biperf3$/.test(x.trim())) && kinds.some(x => /\bWeb$/.test(x.trim()))) ok(`the Test server list has web and iperf3 servers, each marked (${kinds.filter(x => /iperf3$/.test(x.trim())).length} iperf3)`); else bad("kinds " + kinds.slice(0, 5).join(" | "));
  await p.click("#ncfWifiServerAdd"); await W(200);
  await p.fill('#ncfWifiAdd [aria-label="Server name"]', "Server room"); await p.fill('#ncfWifiAdd [aria-label="Server address"]', "10.99.0.5"); await W(100);
  if ((await p.inputValue('#ncfWifiAdd [aria-label="Server port"]')) === "5201") ok("an address with no https:// is an iperf3 server, port 5201"); else bad("port box");
  await p.click("#ncfWifiAddSave"); await W(300);
  if (/Server room/.test(await p.inputValue('#ncfWifiServer [role="combobox"]'))) ok("a server of your own is added and chosen"); else bad("add " + await p.inputValue('#ncfWifiServer [role="combobox"]'));
  await p.click('[data-wrun="speed"]'); await W(800);
  if (/needs the NetConfig desktop app/.test(await p.locator("#ncfWifi [role=alert]").innerText().catch(() => ""))) ok("in a browser an iperf3 server says it needs the desktop app"); else bad("browser iperf3");
  await p.context().close(); }

console.log("\nDesktop app: its own scan and iperf3");
{ const p = await open(true), W = (ms = 300) => p.waitForTimeout(ms); await W(1200);
  if (/Desktop app/.test(await p.locator("#ncfWifiMode").innerText()) && (await p.locator("#ncfWifiTable tbody tr").count()) === 4 && await p.evaluate(() => window.__scans) >= 1) ok("in the desktop app the WiFi is scanned straight away, with no paste"); else bad("desk scan");
  await p.click('[data-wview="test"]'); await W(400);
  if ((await p.inputValue('[aria-label="Network name"]')) === "Talio-Guest" && (await p.locator('[data-kind="wifi"]').getAttribute("aria-checked")) === "true" && await p.locator("#ncfWifiDetected").isVisible()) ok("Room test finds the Wi-Fi this computer is on (Talio-Guest) by itself"); else bad("detect " + await p.inputValue('[aria-label="Network name"]'));
  await p.click('#ncfWifiServer [role="combobox"]'); await W(200); await p.click("#ncfWifiServerAdd"); await W(200);
  await p.fill('#ncfWifiAdd [aria-label="Server address"]', "10.99.0.5"); await p.click("#ncfWifiAddSave"); await W(200);
  await p.click('[data-wrun="speed"]'); await p.waitForSelector("#ncfWifiAll", { timeout: 20000 }); await W(300);
  const tiles = await p.locator("#ncfWifiSpeed").innerText();
  if (/Download\s*412/i.test(tiles) && /Upload\s*288/i.test(tiles) && /Latency\s*4(\.0)?\s*ms/i.test(tiles) && /Jitter\s*1\.5\s*ms/i.test(tiles)) ok("Room test with an iperf3 server: 412 down, 288 up (iperf3 -J), latency 4 ms (median) and jitter 1.5 ms from the pings after the first"); else bad("desk tiles " + tiles);
  if (JSON.stringify(await p.evaluate(() => window.__speed)) === '{"host":"10.99.0.5","port":5201,"seconds":8,"streams":4}') ok("it asks the app for 10.99.0.5, port 5201, 8 seconds, 4 connections at once"); else bad("asked " + JSON.stringify(await p.evaluate(() => window.__speed)));
  await p.click('#netConfig [data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="heatmap"]'); await W(300); await p.setInputFiles("#ncfSurveyImg", { name: "floor3.svg", mimeType: "image/svg+xml", buffer: SVG }); await W(600); await p.check("#ncfSurveySpeed");
  const box = await p.locator("#ncfSurveyMap").boundingBox(); await p.mouse.click(box.x + 200, box.y + 100); await W(1200);
  const li = await p.locator("#ncfSurveyList [data-point]").first().innerText().catch(() => "");
  if (/-51 dBm · 412 Mbit\/s/.test(li.replace(/\s+/g, " "))) ok("a click on the plan scans there and runs the speed test, with no paste"); else bad("desk point " + li);
  await p.click('[data-tabk="wifi"]'); await W(200);
  console.log("\nRoaming history and capture");
  await p.evaluate(() => { window.__links = [["aa:aa:aa:aa:aa:01", 36, -58], ["aa:aa:aa:aa:aa:01", 36, -74], null, ["aa:aa:aa:aa:aa:02", 149, -55], ["aa:aa:aa:aa:aa:02", 149, -56]]; window.__li = 0; });
  await p.click('[data-wview="roaming"]'); await W(200); await p.click("#ncfRoamStart"); await W(9500); await p.click("#ncfRoamStop");
  const rows = await p.locator("#ncfRoamTable tbody tr").evaluateAll(es => es.map(e => e.innerText.replace(/\s+/g, " ")));
  if (rows.length === 1 && /Roamed aa:aa:aa:aa:aa:01 · ch 36 · -74 dBm aa:aa:aa:aa:aa:02 · ch 149 · -55 dBm \d+\.\d s/.test(rows[0])) ok(`a roam from one access point to another is listed, with the gap: ${rows[0]}`); else bad("roam rows " + JSON.stringify(rows));
  if (await p.locator("#ncfRoamChart").count()) ok("the signal over time is drawn, with the roam marked"); else bad("no chart");
  await p.fill('#ncfCapture [aria-label="Network card"]', "en0"); await p.check('#ncfCapture [aria-label="Monitor mode"]'); await p.click("#ncfCapStart"); await W(300);
  await p.click("#ncfCapStop"); await W(300);
  if (JSON.stringify(await p.evaluate(() => window.__cap)) === '{"iface":"en0","monitor":true}' && /Saved .*NetConfig capture\.pcapng \(40 KB\), 3 s/.test(await p.locator("#ncfCapDone").innerText())) ok("a capture starts on the card chosen, in monitor mode, and is saved for Wireshark"); else bad("capture");
  await p.context().close(); }

await b.close(); console.log(errors.length ? `\nFAIL ncfwifi (${errors.length})` : "\nPASS ncfwifi"); process.exit(errors.length ? 1 : 0);
