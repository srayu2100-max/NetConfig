// Known answers for the Wi-Fi planning model (src/netconfig/tools/wifiscan.ts): wall loss per band, antenna patterns,
// MSI Planet antenna files, and multi-floor projects (slabs, 3-D distance, old one-floor files).
// Run: node --import ./scripts/_ts-resolve.mjs scripts/test-wifiplan.mjs (Node 22.18 or newer reads the .ts file as it is).
import * as W from "../src/netconfig/tools/wifiscan.ts";
let bad = 0; const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) bad++; };
ok(W.wallLoss("concrete", "2.4 GHz") === 12 && W.wallLoss("concrete", "5 GHz") === 15 && W.wallLoss("concrete", "6 GHz") === 17, "concrete: 12 / 15 / 17 dB at 2.4 / 5 / 6 GHz");
ok(W.wallLoss("mine", "5 GHz", { mine: { name: "Mine", db: [1, 2, 3] } }) === 2 && W.wallLoss("unknown", "5 GHz") === 4, "your own material, and drywall for an unknown one");
const ap = { id: "a", x: 0, y: 0, band: "5 GHz", power: 20, channel: 36, name: "AP" };
// 10 m at 5 GHz: 20 − 47 − 30 = −57 dBm; through concrete −72
ok(W.predict(ap, 100, 0, 0.1) === -57, `10 m in the open: ${W.predict(ap, 100, 0, 0.1)} dBm`);
ok(W.predict(ap, 100, 0, 0.1, [{ id: "w", a: { x: 50, y: -10 }, b: { x: 50, y: 10 }, kind: "concrete" }]) === -72, "through one concrete wall: −72 dBm");
ok(W.predict({ ...ap, band: "2.4 GHz" }, 100, 0, 0.1, [{ id: "w", a: { x: 50, y: -10 }, b: { x: 50, y: 10 }, kind: "concrete" }]) === -62, "the same at 2.4 GHz: 20 − 40 − 30 − 12 = −62 dBm");
const patch = { ...ap, antenna: "patch", azimuth: 90 };   // points right
ok(W.predict(patch, 100, 0, 0.1) === -51 && W.predict(patch, -100, 0, 0.1) === -71, `a 60° patch pointing right: +6 dB in front (−51), −14 behind (−71): ${W.predict(patch, 100, 0, 0.1)} / ${W.predict(patch, -100, 0, 0.1)}`);
ok(Math.abs(W.antennaGain(W.ANTENNAS.patch, 30) - 3) < 0.01, "3 dB down at the beam's edge (30° off a 60° patch)");
const planet = W.parsePlanet("NAME P\nGAIN 6 dBd\nHORIZONTAL 4\n0 0\n90 10\n180 30\n270 10\n");
ok(planet && planet.gain === 5.2 && planet.fbr === 30 && planet.table[45] === 0 && planet.table[135] === 10, `MSI Planet in dBd: +${planet && planet.gain} dB over built-in, front-to-back ${planet && planet.fbr} dB`);
ok(W.parsePlanet("hello") === null, "a file with no pattern is refused");
// Two floors, 3 m apart, concrete slab: an access point straight below at 10 m across
const fl = (n, aps = []) => ({ id: `f${n}`, name: `F${n}`, image: "x", w: 800, h: 500, mPerPx: 0.1, points: [], plan: { aps, walls: [] }, height: 3, slab: "floor" });
const floors = [fl(0, [ap]), fl(1)];
const up = W.projectPoint(floors, 1, 100, 0);
const want = Math.round((20 - 47 - 30 * Math.log10(Math.hypot(10, 3)) - 20) * 10) / 10;
ok(up.aps.length === 1 && up.aps[0].dbm === want, `one floor up through the slab: ${up.aps[0] && up.aps[0].dbm} dBm (want ${want})`);
ok(W.projectPoint(floors, 1, 100, 0, { others: false }).aps.length === 0, "other floors can be left out");
ok(W.slabLoss([fl(0), fl(1), fl(2)], 0, 2, "5 GHz") === 40 && W.heightBetween([fl(0), fl(1), fl(2)], 2, 0) === 6, "two floors: 2 slabs (40 dB at 5 GHz), 6 m");
const moved = [fl(0, [ap]), { ...fl(1), dx: 5 }], at = W.onFloor(moved, 0, 1, ap);
ok(at && at.x === -50 && at.y === 0, "a floor moved 5 m right shows the access point below 50 px to its left");
const old = W.readProject({ kind: "netconfig-wifi-survey", v: 1, name: "Hotel", image: "data:x", w: 800, h: 500, mPerPx: 0.05, points: [{ id: "p" }], plan: { aps: [ap], walls: [] } });
ok(old && old.floors.length === 1 && old.name === "Hotel" && old.floors[0].name === "Floor 1" && old.floors[0].points.length === 1 && old.floors[0].height === 3, "an old one-floor survey opens as a project with one floor");
const two = W.readProject({ kind: "netconfig-wifi-survey", v: 2, name: "HQ", cur: 1, floors: [fl(0), fl(1)], mats: { m: { name: "M", db: [1, 2, 3] } } });
ok(two && two.floors.length === 2 && two.cur === 1 && two.mats.m, "a project file keeps its floors, the floor shown and its materials");
ok(W.readProject({ kind: "other" }) === null, "another file is refused");

// ---------- Should items: calibration, coverage, auto placement, channels, capacity, rogues ----------
{ // readings made by a "real" building with n = 3.5 and 2 dB more: calibration finds both, and the error drops
  const real = { calib: { n: 3.5, offset: 2, points: 0, rmse: 0, before: 0 } }, f = fl(0, [ap]);
  f.points = [20, 50, 80, 150, 250, 400].map((x, i) => ({ id: `p${i}`, x, y: 30, at: "", aps: [{ ssid: "Office", bssid: "", signal: 0, dbm: W.predict(ap, x, 30, 0.1, [], real), channel: 36, band: "5 GHz", radio: "", auth: "", enc: "" }] }));
  const c = W.calibrate([f]);
  ok(c && Math.abs(c.n - 3.5) < 0.05 && Math.abs(c.offset - 2) < 0.3 && c.rmse < 0.2 && c.before > 1 && c.points === 6, `calibration from 6 readings: n ${c && c.n}, offset ${c && c.offset} dB, error ${c && c.before} → ${c && c.rmse} dB`);
  ok(W.predict(ap, 300, 30, 0.1, [], { calib: c }) - W.predict(ap, 300, 30, 0.1, [], real) < 0.5, "the calibrated model predicts what the building measured");
  ok(W.calibrate([fl(0, [ap])]) === null, "no readings, no calibration");
}
{ const f = fl(0, [{ ...ap, x: 400, y: 250 }]);   // 80 × 50 m plan, one AP in the middle
  const c1 = W.coverage([f], 0, -67, {}, 2);
  ok(c1 && c1.pct > 0 && c1.pct < 60, `one access point covers ${c1 && c1.pct}% of an 80 × 50 m floor at −67 dBm`);
  const added = W.autoPlace([f], 0, { band: "5 GHz", power: 20, min: -67, goal: 95, candM: 6, gridM: 4 });
  f.plan.aps.push(...added); const c2 = W.coverage([f], 0, -67, {}, 2);
  ok(added.length >= 2 && added.length <= 12 && c2.pct >= 90, `auto placement adds ${added.length} access points: ${c2.pct}% covered`);
  const g = fl(0, [{ ...ap, x: 400, y: 250 }]), voice = W.autoPlace([g], 0, { band: "5 GHz", power: 20, min: -67, second: -70, goal: 95, candM: 6, gridM: 4 }); g.plan.aps.push(...voice);
  const cv = W.coverage([g], 0, -67, {}, 2, -70); ok(voice.length > added.length && cv.pct >= 90, `for voice (a second access point at −70 everywhere) it adds ${voice.length}: ${cv.pct}% covered twice`);
  const ch = W.planChannels([f]), near = f.plan.aps.slice().sort((p, q) => Math.hypot(p.x - 400, p.y - 250) - Math.hypot(q.x - 400, q.y - 250));
  ok(Object.keys(ch).length === f.plan.aps.length && new Set(Object.values(ch)).size >= Math.min(4, f.plan.aps.length) && ch[near[0].id] !== ch[near[1].id], `channel plan: ${new Set(Object.values(ch)).size} channels, the two nearest access points differ`);
  const z = { id: "z", a: { x: 300, y: 150 }, b: { x: 500, y: 350 }, name: "Ballroom", clients: 120 };
  const zc = W.zoneCheck(f, z); ok(zc.need === 5 && zc.has >= 1 && zc.ok === zc.has >= 5, `a 120-client zone needs ${zc.need} access points and has ${zc.has}`);
}
{ const A = (ssid, bssid) => ({ ssid, bssid, signal: 0, dbm: -50, channel: 1, band: "2.4 GHz", radio: "", auth: "", enc: "" });
  const r = W.rogues([A("Office", "aa:bb:cc:00:00:01"), A("Office", "de:ad:be:ef:00:01"), A("Guest", "aa:bb:cc:00:00:02"), A("Cafe", "11:22:33:44:55:66")], "AA-BB-CC\nOffice\nGuest");
  ok(r.twins.length === 1 && r.twins[0].bssid === "de:ad:be:ef:00:01" && r.unknown.length === 1 && r.unknown[0].ssid === "Cafe" && r.approved === 2, "approved list: a vendor prefix and names; an unknown BSSID with our name is an evil twin, Cafe is unknown");
  ok(W.rogues([A("X", "aa")], "").unknown.length === 0, "no list, no alarms");
}
console.log(bad ? `\n${bad} FAILED` : "\nOK Wi-Fi planning model");
process.exit(bad ? 1 : 0);
