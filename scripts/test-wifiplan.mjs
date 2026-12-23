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
console.log(bad ? `\n${bad} FAILED` : "\nOK Wi-Fi planning model");
process.exit(bad ? 1 : 0);
