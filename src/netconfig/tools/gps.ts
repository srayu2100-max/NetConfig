// GPS for the Floor heatmap (23 Dec 2026): a survey outdoors, or of a site too big to click on by hand. The position comes
// from a USB or Bluetooth GPS receiver (NMEA 0183 on a serial port), from a phone app that sends NMEA over the Wi-Fi, or
// from a track the phone recorded (GPX), matched to the readings by time. A Mac has no GPS of its own: its Location
// Services answer from the Wi-Fi around it, tens of metres off, so they are not offered.
// Pure functions, checked by scripts/test-survey3.mjs.
import type { Floor, Point, Metric } from "./wifiscan";
import { valueAt, goodness, colour } from "./wifiscan";

export type Fix = { lat: number; lon: number; at: number; sats: number; hdop: number | null; acc: number };
export type LatLon = { lat: number; lon: number };
// NMEA's checksum: every character between $ and * XORed. A line without one is taken as it is.
export function nmeaOk(line: string) {
  const m = line.match(/^\$([^*]*)(?:\*([0-9A-Fa-f]{2}))?$/); if (!m) return false; if (!m[2]) return true;
  let x = 0; for (let i = 0; i < m[1].length; i++) x ^= m[1].charCodeAt(i); return x === parseInt(m[2], 16);
}
// ddmm.mmmm and a letter → degrees. South and west are negative.
const deg = (v: string, side: string, width: number) => { if (!v || !/^[NSEW]$/.test(side)) return NaN; const d = +v.slice(0, width) + +v.slice(width) / 60; return side === "S" || side === "W" ? -d : d; };
export const ERR_M = 5;   // metres of error for an HDOP of 1, a usual figure for a small receiver under an open sky
// One GGA sentence → a fix; null for any other sentence, a bad checksum or no satellites yet (quality 0).
export function parseGga(line: string, now: number): Fix | null {
  const l = line.trim(); if (!/^\$..GGA,/.test(l) || !nmeaOk(l)) return null; const f = l.replace(/\*.*$/, "").split(",");
  const lat = deg(f[2], f[3], 2), lon = deg(f[4], f[5], 3); if (!(+f[6] > 0) || !isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const hdop = f[8] ? +f[8] : null; return { lat, lon, at: now, sats: +f[7] || 0, hdop, acc: Math.round((hdop || 2) * ERR_M) };
}
// Reads NMEA as it arrives in pieces. feed(text) answers the newest fix in it, or null; heard and waiting say whether
// the receiver talks at all, and whether it is still looking for satellites.
export function nmeaReader() {
  let buf = ""; const s = { heard: 0, bad: 0, waiting: false,
    feed(text: string, now = Date.now()): Fix | null { buf = (buf + text).slice(-4000); const lines = buf.split(/\r?\n/); buf = lines.pop() || ""; let out: Fix | null = null;
      for (const raw of lines) { const l = raw.trim(); if (!l) continue; if (!/^\$[A-Z]{4,5},/.test(l) || !nmeaOk(l)) { s.bad++; continue; } s.heard++; if (!/^\$..GGA,/.test(l)) continue; const x = parseGga(l, now); s.waiting = !x; if (x) out = x; }
      return out; } };
  return s;
}

// Metres east and north of a first position (flat over the few kilometres of a site).
const R = 6378137, rad = Math.PI / 180;
export const toMetres = (p: LatLon, o: LatLon) => ({ e: (p.lon - o.lon) * rad * R * Math.cos(o.lat * rad), n: (p.lat - o.lat) * rad * R });
export const fromMetres = (e: number, n: number, o: LatLon): LatLon => ({ lat: o.lat + n / R / rad, lon: o.lon + e / (R * Math.cos(o.lat * rad)) / rad });
export const metresApart = (a: LatLon, b: LatLon) => { const m = toMetres(b, a); return Math.hypot(m.e, m.n); };

// A plan matched to the ground from two or more spots (the plan's pixel and its GPS position): turned, scaled and moved
// to fit best (least squares). err: how far the spots are from the fit, in metres.
export type Ref = LatLon & { x: number; y: number };
export type Geo = { o: LatLon; a: [number, number]; c: { x: number; y: number }; m: { e: number; s: number }; mPerPx: number; err: number };
export function fitGeo(refs: Ref[]): Geo | null {
  if (refs.length < 2) return null; const o = { lat: refs[0].lat, lon: refs[0].lon }, k = refs.length;
  const g = refs.map(r => { const m = toMetres(r, o); return { e: m.e, s: -m.n, x: r.x, y: r.y }; });   // south is down, as y is
  const avg = (f: (r: typeof g[0]) => number) => g.reduce((t, r) => t + f(r), 0) / k, m = { e: avg(r => r.e), s: avg(r => r.s) }, c = { x: avg(r => r.x), y: avg(r => r.y) };
  let re = 0, im = 0, den = 0; for (const r of g) { const e = r.e - m.e, s = r.s - m.s, x = r.x - c.x, y = r.y - c.y; re += e * x + s * y; im += e * y - s * x; den += e * e + s * s; }
  if (den < 1) return null; const a: [number, number] = [re / den, im / den], size = Math.hypot(a[0], a[1]); if (!(size > 1e-6)) return null;
  const geo: Geo = { o, a, c, m, mPerPx: 1 / size, err: 0 };
  geo.err = Math.round(Math.sqrt(refs.reduce((t, r) => { const p = toPlan(geo, r); return t + ((p.x - r.x) ** 2 + (p.y - r.y) ** 2); }, 0) / k) / size * 10) / 10; return geo;
}
export function toPlan(g: Geo, p: LatLon) { const q = toMetres(p, g.o), e = q.e - g.m.e, s = -q.n - g.m.s; return { x: g.c.x + g.a[0] * e - g.a[1] * s, y: g.c.y + g.a[1] * e + g.a[0] * s }; }
export function toGround(g: Geo, x: number, y: number): LatLon { const dx = x - g.c.x, dy = y - g.c.y, d = g.a[0] ** 2 + g.a[1] ** 2, e = (dx * g.a[0] + dy * g.a[1]) / d + g.m.e, s = (dy * g.a[0] - dx * g.a[1]) / d + g.m.s; return fromMetres(e, -s, g.o); }

// A map with no plan: a grid with north up and one square every 10 m (50 m on a big one), around a position.
export function openArea(centre: LatLon, sizeM: number): Partial<Floor> {
  const px = 1000, mPerPx = sizeM / px, step = sizeM > 600 ? 50 : 10, half = sizeM / 2; let lines = "";
  for (let m = step; m < sizeM; m += step) { const v = (m / mPerPx).toFixed(1); lines += `<path d="M${v} 0V${px}M0 ${v}H${px}"/>`; }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}"><rect width="${px}" height="${px}" fill="#F8FAFC"/><g stroke="#CBD5E1" stroke-width="1" fill="none">${lines}</g><path d="M965 60V22l-9 14m9-14l9 14" stroke="#334155" stroke-width="3" fill="none"/><text x="965" y="80" font-family="sans-serif" font-size="18" font-weight="bold" text-anchor="middle" fill="#334155">N</text><text x="14" y="985" font-family="sans-serif" font-size="16" fill="#475569">One square is ${step} m</text></svg>`;
  const ref = (e: number, n: number, x: number, y: number): Ref => ({ ...fromMetres(e, n, centre), x, y });
  return { image: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, w: px, h: px, mPerPx, refs: [ref(-half, half, 0, 0), ref(half, half, px, 0), ref(half, -half, px, px), ref(-half, -half, 0, px)] };
}
// The square that holds every position, with room around it: { centre, size in metres }.
export function areaOf(ps: LatLon[], room = 20) { const la = ps.map(p => p.lat), lo = ps.map(p => p.lon), min = { lat: la.reduce((a, b) => Math.min(a, b)), lon: lo.reduce((a, b) => Math.min(a, b)) }, max = { lat: la.reduce((a, b) => Math.max(a, b)), lon: lo.reduce((a, b) => Math.max(a, b)) }, m = toMetres(max, min);
  return { centre: { lat: (min.lat + max.lat) / 2, lon: (min.lon + max.lon) / 2 }, size: Math.max(50, Math.ceil((Math.max(m.e, m.n) + 2 * room) / 50) * 50) }; }

// ---------- a track recorded by a phone (GPX) ----------
export type Track = (LatLon & { t: number })[];
export function parseGpx(text: string): Track {
  const out: Track = [];
  for (const m of String(text || "").matchAll(/<(?:\w+:)?trkpt\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?trkpt>/g)) { const lat = (m[1].match(/\blat\s*=\s*["']([^"']+)/) || [])[1], lon = (m[1].match(/\blon\s*=\s*["']([^"']+)/) || [])[1], t = Date.parse((m[2].match(/<(?:\w+:)?time>\s*([^<]+?)\s*</) || [])[1] || "");
    if (lat != null && lon != null && isFinite(+lat) && isFinite(+lon) && isFinite(t)) out.push({ lat: +lat, lon: +lon, t }); }
  return out.sort((a, b) => a.t - b.t);
}
// Where the phone was at a time, between the two track points around it. null: the track has no point near that time.
export function atTime(tr: Track, t: number, maxGap = 30000): LatLon | null {
  if (!tr.length) return null; let lo = 0, hi = tr.length - 1;
  if (t <= tr[0].t) return tr[0].t - t <= 5000 ? tr[0] : null; if (t >= tr[hi].t) return t - tr[hi].t <= 5000 ? tr[hi] : null;
  while (hi - lo > 1) { const k = (lo + hi) >> 1; if (tr[k].t <= t) lo = k; else hi = k; }
  const a = tr[lo], b = tr[hi], gap = b.t - a.t; if (gap > maxGap && metresApart(a, b) > 5) return null;   // a phone standing still writes few points
  const f = gap ? (t - a.t) / gap : 0; return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f };
}

// The readings as a KML file, for Google Earth: one coloured pin each.
const esc = (s: string) => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!)).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
export function toKml(name: string, points: Point[], geo: Geo | null, metric: Metric, label: string, ssid = "", ble = "") {
  const hex = (n: number) => n.toString(16).padStart(2, "0"); let n = 0;
  const pins = points.map((p, i) => { const g = p.gps || (geo ? toGround(geo, p.x, p.y) : null); if (!g) return ""; n++; const v = valueAt(p, metric, ssid, undefined, ble), [r, gg, b] = v == null ? [148, 163, 184] : colour(goodness(v, metric));
    return `<Placemark><name>${esc(p.label || `Point ${i + 1}`)}</name><description>${esc(`${label}: ${v == null ? "none" : Math.round(v * 10) / 10}`)}</description><Style><IconStyle><color>ff${hex(b)}${hex(gg)}${hex(r)}</color><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle></Style><Point><coordinates>${g.lon.toFixed(7)},${g.lat.toFixed(7)}</coordinates></Point></Placemark>`; }).join("\n");
  return { n, text: `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(name)}</name>\n${pins}\n</Document></kml>\n` };
}
