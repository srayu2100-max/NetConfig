// Known answers for the Floor heatmap's GPS, Bluetooth and 3D parts (gps.ts, ble.ts, view3d.ts, electron/survey.js).
// Run: node --import ./scripts/_ts-resolve.mjs scripts/test-survey3.mjs
import net from "node:net"; import { createRequire } from "node:module";
import * as G from "../src/netconfig/tools/gps.ts"; import * as B from "../src/netconfig/tools/ble.ts"; import * as V from "../src/netconfig/tools/view3d.ts"; import * as W from "../src/netconfig/tools/wifiscan.ts";
const S = createRequire(import.meta.url)("../electron/survey.js");
let bad = 0; const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) bad++; }, near = (a, b, d) => Math.abs(a - b) <= d;

// GPS: the example sentence of the NMEA standard's own descriptions, 48°07.038' N 11°31.000' E
const GGA = "$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47";
const f = G.parseGga(GGA, 5); ok(f && near(f.lat, 48.1173, 1e-6) && near(f.lon, 11.516667, 1e-6) && f.sats === 8 && f.acc === 5, "a GGA sentence gives 48.11730, 11.51667, 8 satellites");
ok(!G.parseGga(GGA.replace("*47", "*48"), 0) && !G.parseGga(GGA.replace("4807", "4808"), 0), "a sentence whose checksum is wrong is not used");
const sum = (b) => { let x = 0; for (const c of b) x ^= c.charCodeAt(0); return `$${b}*${x.toString(16).toUpperCase().padStart(2, "0")}`; };
const s = G.parseGga(sum("GNGGA,1,3351.000,S,15112.000,W,1,10,1.2,,M,,M,,"), 0); ok(s && near(s.lat, -33.85, 1e-9) && near(s.lon, -151.2, 1e-9), "south and west are negative");
const rd = G.nmeaReader(); ok(rd.feed(GGA.slice(0, 30)) === null && rd.feed(GGA.slice(30) + "\r\n") !== null, "a sentence that arrives in two pieces is read once whole");
const r2 = G.nmeaReader(); r2.feed(sum("GPGGA,1,,,,,0,00,99.9,,M,,M,,") + "\n"); ok(r2.waiting && r2.heard === 1, "a receiver with no satellites yet is waiting, not wrong"); r2.feed("\u0000x9\n~~\n"); ok(r2.bad === 2, "noise from a wrong speed is counted");

const o = { lat: 17.9631, lon: 102.6133 }, e = G.fromMetres(30, 40, o); ok(near(G.metresApart(o, e), 50, 0.01), "30 m east and 40 m north is 50 m away");
// A plan of 0.1 m per pixel turned 30° against north, matched from three corners
const turn = Math.PI / 6, at = (x, y) => { const mx = x * 0.1, my = y * 0.1, E = mx * Math.cos(turn) - my * Math.sin(turn), So = mx * Math.sin(turn) + my * Math.cos(turn); return { ...G.fromMetres(E, -So, o), x, y }; };
const geo = G.fitGeo([at(0, 0), at(800, 0), at(800, 500)]), q = G.toPlan(geo, at(300, 400)), bk = G.toGround(geo, 300, 400);
ok(near(geo.mPerPx, 0.1, 1e-4) && near(q.x, 300, 0.1) && near(q.y, 400, 0.1) && geo.err < 0.1, `a turned plan is matched from three corners: scale ${geo.mPerPx.toFixed(3)}, (300, 400) comes back as (${q.x.toFixed(1)}, ${q.y.toFixed(1)})`);
ok(G.metresApart(bk, at(300, 400)) < 0.02, "and a spot on the plan gives its position"); ok(G.fitGeo([at(0, 0)]) === null && G.fitGeo([at(0, 0), { ...at(0, 0), x: 9 }]) === null, "one spot, or the same spot twice, is not enough");
const area = G.openArea(o, 200), ag = G.fitGeo(area.refs), c = G.toPlan(ag, o), n = G.toPlan(ag, G.fromMetres(0, 50, o)); ok(near(c.x, 500, 0.5) && near(c.y, 500, 0.5) && near(n.y, 250, 0.5) && near(n.x, 500, 0.5) && near(ag.mPerPx, 0.2, 1e-3), "a map made around you: you in the middle, 50 m north is 250 pixels up");

const gpx = `<gpx xmlns="x"><trk><trkseg><trkpt lat="17.9631" lon="102.6133"><ele>1</ele><time>2026-12-23T03:00:00Z</time></trkpt><trkpt lon="102.6135" lat="17.9633"><time>2026-12-23T03:00:10Z</time></trkpt><trkpt lat="17.9700" lon="102.6200"><time>2026-12-23T03:10:00Z</time></trkpt></trkseg></trk></gpx>`;
const tr = G.parseGpx(gpx), T = Date.parse("2026-12-23T03:00:05Z"), mid = G.atTime(tr, T); ok(tr.length === 3 && near(mid.lat, 17.9632, 1e-9) && near(mid.lon, 102.6134, 1e-9), "a GPX track: 5 s after the start is halfway to the point at 10 s");
ok(G.atTime(tr, T + 200000) === null && G.atTime(tr, T - 60000) === null && G.atTime(tr, T + 9e6) === null, "no position in a long gap, or before and after the track");

// Bluetooth
const ib = B.readBle({ id: "A1", rssi: -61, mfr: "4c000215" + "f7826da64fa24e988024bc5b71e0893e" + "0001" + "0203" + "c5" });
ok(ib.kind === "iBeacon" && ib.key === "ib:F7826DA6-4FA2-4E98-8024-BC5B71E0893E:1:515" && ib.name === "iBeacon 1 / 515", "an iBeacon is read: its UUID, major 1, minor 515");
const list = B.readBleList([{ id: "x-9f21", rssi: -80, mfr: "9904ff" }, { id: "y", rssi: -55, name: "Door lock 3" }, { id: "z", rssi: 127 }, { id: "y", rssi: -70, name: "Door lock 3" }]);
ok(list.length === 2 && list[0].name === "Door lock 3" && list[0].dbm === -55 && list[1].maker === "Ruuvi" && /9F21$/.test(list[1].name), "strongest first, each once; 127 (no reading) is left out; a maker from its number");
const p1 = { id: "1", x: 0, y: 0, at: "t", label: 'Gate "A"', aps: [], ble: list, gps: o }, p2 = { id: "2", x: 9, y: 9, at: "t", aps: [], ble: [list[1]] };
ok(W.valueAt(p1, "ble") === -55 && W.valueAt(p1, "ble", "", undefined, "x-9f21") === -80 && W.valueAt(p2, "ble", "", undefined, "y") === null && W.valueAt(p1, "blecount") === 2 && W.valueAt({ ...p1, ble: undefined }, "blecount") === null, "the map's value: the strongest, one device, or how many; none where Bluetooth wasn't scanned");
ok(B.bleSeen([p1, p2])[0].b.key === "x-9f21", "the device heard at the most readings is first in the list");
const csv = W.surveyCsv([p1, p2]).split("\r\n"); ok(/"Latitude","Longitude"$/.test(csv[0]) && csv.some(l => /"Door lock 3","y","Bluetooth","","-55".*"17.9631000","102.6133000"$/.test(l)) && csv.every(l => l.split('","').length === 14), "the CSV has the Bluetooth devices and the position");
ok(!/Latitude/.test(W.surveyCsv([p2])), "a survey without GPS keeps the CSV's columns as they were");
const kml = G.toKml("Car park & pool", [p1, { ...p2, x: 500, y: 250 }], ag, "ble", "Bluetooth"); ok(kml.n === 2 && /102\.6133000,17\.9631000/.test(kml.text) && /Car park &amp; pool/.test(kml.text) && /Gate &quot;A&quot;/.test(kml.text), "the Google Earth file has a pin for each reading");
const back = W.readProject(JSON.parse(JSON.stringify({ kind: "netconfig-wifi-survey", v: 2, name: "S", floors: [{ id: "f", name: "G", ...area, points: [p1], loose: [p2] }] }))); ok(back.floors[0].refs.length === 4 && back.floors[0].points[0].ble.length === 2 && back.floors[0].loose.length === 1, "a saved survey keeps its GPS match, Bluetooth and waiting readings");

// 3D
const fl = (i, x = {}) => ({ id: `f${i}`, name: `F${i}`, image: "x", w: 800, h: 400, mPerPx: 0.1, points: [], height: 3 + i, ...x }), sl = V.slabs([fl(0), fl(1, { image: "" }), fl(2, { dx: 5, mPerPx: null })], 2);
ok(sl.length === 2 && sl[1].z === 14 && sl[1].x0 === 5 && sl[1].w === 30 && !sl[1].scaled, "floors stack by their heights (3 + 4 m, twice as far apart), also past one with no plan; no scale means 30 m wide");
const one = V.slabs([fl(0)]), top = V.view(one, { yaw: 0, pitch: 90, zoom: 1 }, 900, 500), a0 = top.pt(0, 0, 0), a1 = top.pt(80, 40, 0); ok(near((a1[0] - a0[0]) / (a1[1] - a0[1]), 2, 1e-6) && near(top.pt(5, 5, 0)[1], top.pt(5, 5, 3)[1], 1e-6), "from above it is the plan itself, and height doesn't show");
const cor = V.view(one, { yaw: -30, pitch: 35, zoom: 1 }, 900, 500), m = cor.plane(one[0], 1), via = [m[0] * 70 + m[2] * 20 + m[4], m[1] * 70 + m[3] * 20 + m[5]], dir = cor.pt(70, 20, 0); ok(near(via[0], dir[0], 1e-6) && near(via[1], dir[1], 1e-6), "the picture on the floor and the things standing on it line up");
ok(cor.pt(9, 9, 3)[1] < cor.pt(9, 9, 0)[1] && [0, 45, 90, 200].every(yaw => [[0, 0], [80, 0], [80, 40], [0, 40]].every(([x, y]) => [0, 3].every(z => { const t = V.view(one, { yaw, pitch: 35, zoom: 1 }, 900, 500).pt(x, y, z); return t[0] >= 0 && t[0] <= 900 && t[1] >= 0 && t[1] <= 500; }))), "up is up, and the whole floor fits the picture whichever way it is turned");

// The desktop app's side
const yes = S.bleAnswer(JSON.stringify({ state: 5, list: [{ id: "A", rssi: -60, mfr64: Buffer.from("4c000215", "hex").toString("base64") }] })); ok(yes.ok && yes.list[0].mfr === "4c000215", "the Bluetooth script's answer is read");
ok(/turn it on in System Settings/.test(S.bleAnswer('{"state":3,"list":[]}').message) && /Bluetooth is off/.test(S.bleAnswer('{"state":4,"list":[]}').message) && /didn't run/.test(S.bleAnswer("", "boom").message), "not allowed, switched off and a failure each say what to do");
const heard = [], wc = { isDestroyed: () => false, send: (_c, x) => heard.push(x) }, wait = (f) => new Promise(r => { const t0 = Date.now(), t = setInterval(() => { if (f() || Date.now() - t0 > 3000) { clearInterval(t); r(); } }, 10); });
let phone; const srv = net.createServer(k => { phone = k; k.on("error", () => {}); k.write(GGA + "\r\n"); }); await new Promise(r => srv.listen(0, "127.0.0.1", r)); const port = srv.address().port;
const st = await S.gpsStart(wc, { host: "127.0.0.1", port }); await wait(() => heard.length); ok(st.ok && G.nmeaReader().feed(heard.map(x => x.text).join("")) !== null, "a phone's position arrives over the network");
phone.end(); await wait(() => heard.some(x => x.end)); ok(heard.filter(x => x.end).length === 1, "when the phone stops, the page is told once");
await S.gpsStart(wc, { host: "127.0.0.1", port }); const k0 = heard.length; S.closeFor(wc); await new Promise(r => setTimeout(r, 100)); ok(!heard.slice(k0).some(x => x.end), "closing the window ends it quietly"); srv.close();
const no = await S.gpsStart(wc, { host: "127.0.0.1", port }); ok(!no.ok && /can't be reached/.test(no.message), "a phone that isn't there is said in words"); ok(!(await S.gpsStart(wc, { host: "a b", port: 1 })).ok && !(await S.gpsStart(wc, { host: "a", port: 0 })).ok, "a wrong address or port is refused");
console.log(bad ? `FAIL: ${bad}` : "OK"); process.exit(bad ? 1 : 0);
