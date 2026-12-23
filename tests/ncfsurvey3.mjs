// NetConfig › Floor heatmap: the 3D view, GPS (a serial receiver, a phone, a GPX track) and Bluetooth. The desktop app, the
// receiver and the phone are stand-ins here. SHOTS=folder saves pictures of each.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, SHOTS = process.env.SHOTS || "", errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); }, is = (c, m, x = "") => c ? ok(m) : bad(`${m} ${x}`);
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
// Rooms along a corridor, so a picture of it reads as a building.
const rooms = Array.from({ length: 5 }, (_, i) => `<path d="M${20 + i * 152} 20v170M${20 + i * 152} 300v180"/><text x="${96 + i * 152}" y="100">${301 + i}</text><text x="${96 + i * 152}" y="400">${311 + i}</text>`).join("");
const SVG = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="800" height="500" fill="#fff"/><g fill="none" stroke="#334155" stroke-width="4" font-family="sans-serif" font-size="18"><rect x="20" y="20" width="760" height="460"/><path d="M20 190h760M20 300h760"/><g fill="#64748B" stroke="none">${rooms.replace(/<path[^>]*>/g, "")}</g>${rooms.replace(/<text.*?<\/text>/g, "")}</g></svg>`);
const O = { lat: 17.9631, lon: 102.6133 }, pos = (e, n) => ({ lat: O.lat + n / 111319.49, lon: O.lon + e / (111319.49 * Math.cos(O.lat * Math.PI / 180)) });
const p = await (await b.newContext({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage(), W = (ms = 300) => p.waitForTimeout(ms);
await p.route(/^https?:\/\/(?!netconfig|localhost|127\.)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";window.__dbm=-50;window.__ble=[];window.__slow=0;
  window.netconfigDesktop={net:{interfaces:async()=>[],wifi:{
    scan:async()=>{await new Promise(r=>setTimeout(r,window.__slow));return{ok:true,os:"mac",connected:"Hotel",text:JSON.stringify({corewlan:[{ssid:"Hotel",bssid:"a4:6c:2a:10:01:a2",rssi:window.__dbm,noise:-92,ch:36,band:2,sec:[4],phy:[5]}]})};},
    ble:async()=>window.__bleNo?{ok:false,message:"Bluetooth is off. Turn it on."}:{ok:true,list:window.__ble},
    gps:{start:async(o)=>{window.__phone=o;return o.host==="10.0.0.9"?{ok:false,message:"10.0.0.9 port 1 can't be reached."}:{ok:true};},stop:async()=>{window.__phoneStop=1;},onEvent:(f)=>{window.__nmea=f;return()=>{window.__nmea=null;};}},
    link:async()=>({ok:false})}}};
  window.__say=(lat,lon,hdop=0.8)=>{const f=(v,w,a,c)=>{const x=Math.abs(v),d=Math.floor(x);return String(d).padStart(w,"0")+((x-d)*60).toFixed(5).padStart(8,"0")+","+(v<0?c:a);};
    const s="GPGGA,120000,"+f(lat,2,"N","S")+","+f(lon,3,"E","W")+",1,11,"+hdop+",170,M,,M,,";let x=0;for(const c of s)x^=c.charCodeAt(0);const t="$"+s+"*"+x.toString(16).toUpperCase().padStart(2,"0")+"\\r\\n";
    if(window.__ser)window.__ser.enqueue(new TextEncoder().encode(t));if(window.__nmea)window.__nmea({text:t});};
  Object.defineProperty(navigator,"serial",{configurable:true,value:{addEventListener(){},requestPort:async()=>({open:async(o)=>{window.__baud=o.baudRate;},close:async()=>{window.__closed=1;window.__ser=null;},readable:new ReadableStream({start(c){window.__ser=c;}})})}});` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message)); p.on("dialog", d => d.accept());
const say = (e, n, h) => p.evaluate(([a, h]) => window.__say(a.lat, a.lon, h), [pos(e, n), h]), set = (o) => p.evaluate(o => Object.assign(window, o), o);
const note = () => p.locator("#ncfNote").innerText().catch(() => ""), shot = async (n) => { if (!SHOTS) return; await p.evaluate(() => document.querySelector("#ncfFloors").scrollIntoView({ block: "start" })); await W(500); await p.screenshot({ path: `${SHOTS}/${n}.png` }); };
const at = async (x, y) => { await p.evaluate(() => document.querySelector("#ncfSurveyMap").scrollIntoView({ block: "center" })); const q = await p.locator("#ncfSurveyMap").boundingBox(); await p.mouse.click(q.x + q.width * x / 800, q.y + q.height * y / 500); await W(250); };
const dots = () => p.locator("#ncfSurveyMap [data-dot]").count();
await p.goto(APP); await W(2500); await p.click('#netConfig [data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-tool="heatmap"]'); await W(400);
const load = async (n) => { await p.setInputFiles("#ncfSurveyImg", { name: n, mimeType: "image/svg+xml", buffer: SVG }); await W(600); await p.click("#ncfSurveyScale"); await at(100, 250); await at(500, 250); await p.fill("#ncfSurveyMetres", "20"); await p.click("#ncfSurveyScaleOk"); await W(200); };

console.log("Bluetooth");
await load("a.svg"); is(!(await p.locator('[data-metric="ble"]').count()), "Bluetooth maps are not offered until Bluetooth is used");
await p.check("#ncfSurveyBleOn"); const ib = (r) => ({ id: "B1", rssi: r, mfr: "4c000215f7826da64fa24e988024bc5b71e0893e00010203c5" }), lock = (r) => ({ id: "L-77A1", rssi: r, name: "Door lock 305" });
for (const [x, y, d, l] of [[90, 100, -48, [ib(-58), lock(-90)]], [400, 245, -58, [ib(-74), lock(-76)]], [700, 400, -71, [lock(-55)]], [700, 100, -66, [ib(-93), lock(-70)]], [120, 400, -55, [ib(-70)]]]) { await set({ __dbm: d, __ble: l }); await at(x, y); await W(200); }
is(await dots() === 5 && /-48 dBm · 2 BT/.test(await p.locator('#ncfSurveyList [data-point="1"]').innerText()), "each click scans the Wi-Fi and Bluetooth: 5 readings, the first with 2 devices", await dots());
await p.click('[data-metric="ble"]'); await W(200); const opts = await p.locator("#ncfSurveyBle option").allInnerTexts();
is(/Door lock 305 · 4 of 5/.test(opts.join("|")) && /iBeacon 1 \/ 515 · 4 of 5/.test(opts.join("|")), "the device list names the door lock and the iBeacon, with how many readings heard each", opts);
const cell = (x, y) => p.evaluate(([x, y]) => { const c = document.querySelector("#ncfSurveyMap canvas"); return [...c.getContext("2d").getImageData(Math.floor(x / 5), Math.floor(y / 5), 1, 1).data]; }, [x, y]);
await p.selectOption("#ncfSurveyBle", "L-77A1"); await W(300); const far = await cell(90, 100), close = await cell(700, 400); is(far[0] > far[1] && close[1] > close[0], "the map of one device: green beside the lock, red at the other end", `${far} ${close}`); await shot("bluetooth");
await set({ __bleNo: 1 }); await at(250, 100); is(await dots() === 6 && /Bluetooth is off.*Wi-Fi reading was kept/.test(await note()), "Bluetooth switched off: says so and keeps the Wi-Fi reading", await note()); await set({ __bleNo: 0 }); await p.click("#ncfSurveyUndo"); await p.click('[data-metric="signal"]');

console.log("\n3D view");
await p.click("#ncfFloorAdd"); await W(); await load("b.svg"); for (const [x, y, d] of [[100, 120, -62], [400, 240, -52], [700, 380, -57]]) { await set({ __dbm: d }); await at(x, y); }
await p.click('[data-mapview="3d"]'); await W(500); const pix = () => p.evaluate(() => { const c = document.querySelector("#ncf3dCanvas"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let light = 0, sum = 0; for (let i = 0; i < d.length; i += 64) { if (d[i] + d[i + 1] + d[i + 2] > 300) light++; sum = (sum * 31 + d[i] + d[i + 1]) % 1000003; } return { part: light / (d.length / 64), sum }; });
const v0 = await pix(); is(v0.part > 0.15 && !(await p.locator("#ncfSurveyMap").isVisible()) && /3D view of 2 floors/.test(await p.getAttribute("#ncf3dCanvas", "aria-label")), "3D shows both floors, in place of the map", JSON.stringify(v0)); await shot("3d-survey");
const bx = await p.locator("#ncf3dCanvas").boundingBox(); await p.mouse.move(bx.x + 300, bx.y + 200); await p.mouse.down(); await p.mouse.move(bx.x + 400, bx.y + 230, { steps: 3 }); await p.mouse.up(); await W(200);
const v1 = await pix(); is((await p.getAttribute("#ncf3dCanvas", "data-yaw")) === "-70" && (await p.getAttribute("#ncf3dCanvas", "data-pitch")) === "44" && v1.sum !== v0.sum, "dragging turns it"); await p.focus("#ncf3dCanvas"); await p.keyboard.press("ArrowRight"); is((await p.getAttribute("#ncf3dCanvas", "data-yaw")) === "-60", "the arrow keys turn it too");
await p.check("#ncf3dOnly"); await W(200); is(/of 1 floor\./.test(await p.getAttribute("#ncf3dCanvas", "aria-label")), "one floor on its own"); await p.uncheck("#ncf3dOnly");
await p.click("#ncf3dSave"); await W(500); is((await p.evaluate(() => window.__saves || [])).some(n => /^Floor survey 3D .*\.png$/.test(n)), "Save picture");
await p.click('[data-mapview="map"]'); await p.click('[data-smode="plan"]'); await p.click("#ncfPlanAp"); await at(250, 245); await at(600, 245); await p.click("#ncfPlanWall"); await p.selectOption('[aria-label="Wall material"]', "concrete"); for (const w of [[20, 190, 780, 190], [20, 300, 780, 300]]) { await at(w[0], w[1]); await at(w[2], w[3]); } await p.selectOption('[aria-label="Wall material"]', "drywall"); for (const x of [172, 324, 476, 628]) for (const [y0, y1] of [[20, 190], [300, 480]]) { await at(x, y0); await at(x, y1); }
await p.click('[data-mapview="3d"]'); await p.click('[data-cam="corner"]'); await W(700); is((await pix()).part > 0.1, "a plan in 3D, with its walls and access points"); await shot("3d-plan"); await p.click('[data-mapview="map"]'); await p.click('[data-smode="survey"]');

console.log("\nGPS from a USB receiver, on a map of its own");
await p.click("#ncfFloorAdd"); await W(); await p.click("#ncfGps summary"); await p.click("#ncfGpsStart"); await W(200); is(await p.evaluate(() => window.__baud) === 9600 && await p.isDisabled("#ncfGpsArea"), "the receiver opens at 9600; no map without a position");
await say(0, 0); await W(200); is(/17\.96310, 102\.61330 · 11 satellites · ±4 m/.test(await p.locator("#ncfGpsFix").innerText()), "the position shows, with its satellites and accuracy", await p.locator("#ncfGpsFix").innerText().catch(() => ""));
await p.click("#ncfGpsArea"); await W(500); const me = await p.locator("#ncfGpsMe").getAttribute("style"); is(/left: (50|49\.9\d*|50\.0\d*)%; top: (50|49\.9\d*|50\.0\d*)%/.test(me) && /Matched/.test(await p.locator("#ncfGpsGeo").innerText()), "Make a map around me: a 200 m map with you in the middle", me);
await set({ __dbm: -55, __ble: [] }); await p.click("#ncfGpsRead"); await W(300); is(await dots() === 1, "Take a reading where I am"); await p.check("#ncfGpsAuto"); await say(1, 0); await W(300); const n1 = await dots(); await say(3, 0); await W(300); const n2 = await dots();
for (const [i, [e, n]] of [[12, 0], [24, 3], [36, 6], [44, 18], [40, 32], [26, 38], [10, 36], [-6, 33], [-20, 24], [-28, 10], [-22, -6], [-8, -14], [8, -16], [24, -18]].entries()) { await set({ __dbm: Math.round(-52 - Math.hypot(e - 8, n - 4) * 0.7) }); await say(e, n); await W(220); }
is(n2 === n1 && await dots() === n1 + 14, "by itself: one reading for each 5 m walked, none for standing about", `${n1} ${n2} ${await dots()}`); await shot("gps-outdoors");
await say(70, 0, 6); await W(300); is(await dots() === n1 + 14, "a poor position (±30 m) takes no reading"); await say(500, 0); await W(300); is(await dots() === n1 + 14 && /outside the map/.test(await note()), "outside the map takes none either, and says so");
await p.uncheck("#ncfGpsAuto"); await set({ __slow: 400 }); await say(-40, -40); await W(150); await p.click("#ncfGpsRead"); await W(100); await say(-30, -40); await W(900); await set({ __slow: 0 });
const last = await p.locator("#ncfSurveyMap [data-dot]").last().getAttribute("style"); is(/left: 32\.5\d*%; top: 70\.?\d*%/.test(last), "walking during a scan: the reading goes halfway between start and end", last);
await p.click("#ncfGpsKml"); await W(300); is((await p.evaluate(() => window.__saves || [])).some(n => /\.kml$/.test(n)), "a file for Google Earth"); await p.click("#ncfGpsStop"); await W(200); is(await p.evaluate(() => window.__closed) === 1 && !(await p.locator("#ncfGpsMe").count()), "Disconnect closes the port");

console.log("\nA plan matched to the ground, with a phone");
await p.click("#ncfFloorAdd"); await W(); await p.setInputFiles("#ncfSurveyImg", { name: "c.svg", mimeType: "image/svg+xml", buffer: SVG }); await W(600);
await p.selectOption("#ncfGpsSrc", "net"); await p.fill("#ncfGpsHost", "10.0.0.9"); await p.fill("#ncfGpsPort", "1"); await p.click("#ncfGpsStart"); await W(200); is(/can't be reached/.test(await p.locator("#ncfGpsSay").innerText()), "a phone that isn't there is said in words");
await p.fill("#ncfGpsHost", "10.0.0.5"); await p.fill("#ncfGpsPort", "11123"); await p.click("#ncfGpsStart"); await W(200); await say(0, 0); await W(200); await p.click("#ncfGpsRef"); await at(100, 400); is(/First spot matched/.test(await note()), "Match this spot, then a click on the plan"); await say(1, 0); await W(150); await p.click("#ncfGpsRef"); await at(110, 400); is(/too close/.test(await note()), "a second spot beside the first is refused");
await say(60, 0); await W(150); await p.click("#ncfGpsRef"); await at(700, 400); is(/matched to the ground from 2 spots/.test(await note()) && /1 m = 10\.0 pixels/.test(await p.locator("#ncfGpsGeo").innerText()), "two spots 60 m apart match it and give the scale: 1 m = 10 pixels", await note());
await say(30, 20); await W(200); const m2 = await p.locator("#ncfGpsMe").getAttribute("style"); is(/left: (50|49\.[89]\d*|50\.[01]\d*)%; top: (40|39\.[89]\d*|40\.[012]\d*)%/.test(m2), "you are shown where you stand on it", m2); await p.click("#ncfGpsStop"); await W(200); is(await p.evaluate(() => window.__phoneStop) === 1, "Disconnect lets the phone go");

console.log("\nA track recorded by a phone");
await p.click("#ncfFloorAdd"); await W(); await p.selectOption("#ncfGpsSrc", "gpx"); const t0 = Date.now(); await p.click("#ncfGpsRec"); await W(4600); await p.click("#ncfGpsRec"); await W(300); const lt = await p.locator("#ncfGpsLoose").innerText(); is(/^2 readings waiting/.test(lt), "readings are taken every 4 seconds with no place yet", lt);
const pt = (e, n, t) => { const q = pos(e, n); return `<trkpt lat="${q.lat}" lon="${q.lon}"><time>${new Date(t).toISOString()}</time></trkpt>`; };
await p.setInputFiles("#ncfGpsGpx", { name: "old.gpx", mimeType: "application/gpx+xml", buffer: Buffer.from(`<gpx><trk><trkseg>${pt(0, 0, t0 - 9e6)}</trkseg></trk></gpx>`) }); await W(300); is(/None of the 2 readings/.test(await note()), "a track from another time places nothing and says so");
await p.setInputFiles("#ncfGpsGpx", { name: "walk.gpx", mimeType: "application/gpx+xml", buffer: Buffer.from(`<gpx><trk><trkseg>${pt(0, 0, t0 - 2000)}${pt(30, 10, t0 + 9000)}</trkseg></trk></gpx>`) }); await W(600); is(await dots() === 2 && /^0 readings/.test(await p.locator("#ncfGpsLoose").innerText()) && /2 readings placed/.test(await note()), "the track makes the map and places both", await note());
await b.close(); console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nOK — Floor heatmap: 3D, GPS and Bluetooth"); process.exit(errors.length ? 1 : 0);
