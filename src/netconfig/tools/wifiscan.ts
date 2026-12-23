import { latencyOf } from "./measure";
// NetConfig › WiFi analyzer (owner, 6 Dec 2026: NetSpot-style "WiFi scan + floor heatmap" and speed test, "I choose all").
// The pure parts, shared by the screens and the tests: reading a WiFi scan (Windows `netsh wlan show networks
// mode=bssid`, Linux `nmcli`, macOS `system_profiler SPAirPortDataType -json`), channel use and what to fix, iperf3
// results, and the heatmap's colours and interpolation. A web page cannot read WiFi itself; the desktop app runs the
// command (Talio-Secure-Office-APP nettools.js › net.wifi) and a browser can paste its output.

import type { Ble } from "./ble";
import type { Ref } from "./gps";
export type Ap = { ssid: string; bssid: string; signal: number; dbm: number; channel: number; band: string; radio: string; auth: string; enc: string; noise?: number };

// Windows gives the signal as a percentage: 0 % ≈ −100 dBm and 100 % ≈ −50 dBm (the scale Windows itself uses).
export const pctToDbm = (p: number) => Math.round(Math.min(100, Math.max(0, p)) / 2 - 100);
export const dbmToPct = (d: number) => Math.round(Math.min(100, Math.max(0, (d + 100) * 2)));
export const bandOf = (ch: number, freqMHz = 0) => freqMHz >= 5925 ? "6 GHz" : freqMHz >= 4900 ? "5 GHz" : freqMHz > 0 ? "2.4 GHz" : ch > 0 && ch <= 14 ? "2.4 GHz" : ch > 14 ? "5 GHz" : "";
const normMac = (m: string) => { const h = String(m || "").toLowerCase().replace(/[^0-9a-f]/g, ""); return h.length === 12 ? h.match(/../g)!.join(":") : ""; };

// netsh wlan show networks mode=bssid (English Windows). One row per access point (BSSID).
export function parseNetsh(text: string): Ap[] {
  const out: Ap[] = []; let ssid = "", auth = "", enc = "", cur: Ap | null = null;
  for (const raw of String(text || "").split(/\r?\n/)) {
    const m = raw.match(/^\s*([^:]+?)\s*:\s?(.*)$/); if (!m) continue;
    const key = m[1].trim().toLowerCase(), val = m[2].trim();
    if (/^ssid \d+$/.test(key)) { ssid = val; auth = ""; enc = ""; cur = null; continue; }
    if (key === "authentication") { auth = val; continue; }
    if (key === "encryption") { enc = val; continue; }
    if (/^bssid \d+$/.test(key)) { const b = normMac(val); if (!b) { cur = null; continue; } cur = { ssid, bssid: b, signal: 0, dbm: -100, channel: 0, band: "", radio: "", auth, enc }; out.push(cur); continue; }
    if (!cur) continue;
    if (key === "signal") { const p = parseInt(val, 10) || 0; cur.signal = p; cur.dbm = pctToDbm(p); }
    else if (key === "radio type") cur.radio = val;
    else if (key === "band") cur.band = /6/.test(val) && !/2\.4/.test(val) ? "6 GHz" : /5/.test(val) && !/2\.4/.test(val) ? "5 GHz" : "2.4 GHz";
    else if (key === "channel") cur.channel = parseInt(val, 10) || 0;
  }
  for (const a of out) if (!a.band) a.band = bandOf(a.channel);
  return out;
}

// nmcli -t -f SSID,BSSID,CHAN,FREQ,SIGNAL,SECURITY dev wifi list (Linux). Colons inside the BSSID are escaped "\:".
export function parseNmcli(text: string): Ap[] {
  const out: Ap[] = [];
  for (const line of String(text || "").split(/\r?\n/)) {
    if (!line.trim()) continue; const f = line.split(/(?<!\\):/).map(x => x.replace(/\\:/g, ":"));
    if (f.length < 6) continue; const [ssid, bssid, chan, freq, sig, sec] = f, b = normMac(bssid); if (!b) continue;
    const p = parseInt(sig, 10) || 0, ch = parseInt(chan, 10) || 0;
    out.push({ ssid, bssid: b, signal: p, dbm: pctToDbm(p), channel: ch, band: bandOf(ch, parseInt(freq, 10) || 0), radio: "", auth: sec || "Open", enc: "" });
  }
  return out;
}

// system_profiler SPAirPortDataType -json (macOS). macOS hides BSSIDs from apps, so each network is one row.
export function parseMacProfiler(text: string): Ap[] {
  let j: any; try { j = JSON.parse(text); } catch (e) { return []; }
  const out: Ap[] = [];
  for (const sec of j.SPAirPortDataType || []) for (const itf of sec.spairport_airport_interfaces || []) {
    const nets = [...(itf.spairport_airport_other_local_wireless_networks || []), ...(itf.spairport_current_network_information ? [itf.spairport_current_network_information] : [])];
    for (const n of nets) {
      const sn = String(n.spairport_signal_noise || ""), d = parseInt((sn.match(/(-\d+)\s*dBm/) || [])[1], 10), nz = parseInt((sn.match(/\/\s*(-\d+)\s*dBm/) || [])[1], 10), chs = String(n.spairport_network_channel || ""), ch = parseInt(chs, 10) || 0;
      const band = /6GHz/i.test(chs) ? "6 GHz" : /5GHz/i.test(chs) ? "5 GHz" : /2GHz|2\.4/i.test(chs) ? "2.4 GHz" : bandOf(ch);
      out.push({ ssid: n._name || "", bssid: "", signal: isNaN(d) ? 0 : dbmToPct(d), dbm: isNaN(d) ? -100 : d, channel: ch, band, radio: n.spairport_network_phymode || "", auth: String(n.spairport_security_mode || "").replace(/^spairport_security_mode_/, "").replace(/_/g, " ") || "", enc: "", ...(isNaN(nz) ? {} : { noise: nz }) });
    }
  }
  return out;
}

// macOS CoreWLAN, as the desktop app reads it when macOS lets it (electron/nettools.js › COREWLAN): security and 802.11
// modes come as CoreWLAN's numbers.
const CW_SEC: Record<number, string> = { 0: "Open", 1: "WEP", 2: "WPA Personal", 3: "WPA/WPA2 Personal", 4: "WPA2 Personal", 5: "WPA2 Personal", 6: "WEP 802.1X", 7: "WPA Enterprise", 8: "WPA/WPA2 Enterprise",
  9: "WPA2 Enterprise", 10: "WPA2 Enterprise", 11: "WPA3 Personal", 12: "WPA3 Enterprise", 13: "WPA2/WPA3 Personal", 14: "OWE", 15: "OWE" };
const CW_PHY: Record<number, string> = { 1: "a", 2: "b", 3: "g", 4: "n", 5: "ac", 6: "ax", 7: "be" };
export function parseCoreWlan(text: string): Ap[] {
  let j: any; try { j = JSON.parse(text); } catch (e) { return []; }
  return (j.corewlan || []).map((n: any) => { const ch = +n.ch || 0, band = n.band === 3 ? "6 GHz" : n.band === 2 ? "5 GHz" : n.band === 1 ? "2.4 GHz" : bandOf(ch), d = +n.rssi || -100;
    const sec = (n.sec || []).filter((k: number) => k !== 0), best = sec.includes(13) || (sec.includes(4) && sec.includes(11)) ? 13 : sec.includes(3) || (sec.includes(2) && sec.includes(4)) ? 3 : sec.includes(8) || (sec.includes(7) && sec.includes(9)) ? 8 : sec.length ? Math.max(...sec) : 0;
    return { ssid: n.ssid || "", bssid: normMac(n.bssid), signal: dbmToPct(d), dbm: d, channel: ch, band, radio: (n.phy || []).map((p: number) => CW_PHY[p]).filter(Boolean).join("/"), auth: CW_SEC[best] || "", enc: "", ...(n.noise ? { noise: +n.noise } : {}) }; });
}

// Whatever was given: the desktop app's answer or pasted text.
export function parseWifi(text: string): Ap[] {
  const t = String(text || "").trim(); if (!t) return [];
  if (t.startsWith('{"corewlan"')) return parseCoreWlan(t);
  if (t.startsWith("{")) return parseMacProfiler(t);
  if (/^\s*SSID \d+\s*:/m.test(t)) return parseNetsh(t);
  return parseNmcli(t);
}
// Windows 11 asks for Location to be on before it lists WiFi networks.
export const needsLocation = (text: string) => /location (services|permission)|ms-settings:privacy-location/i.test(String(text || ""));

export const isOpen = (a: Ap) => /^open$|^none$|^$/i.test(a.auth.trim()) && !/wpa|wep|sae|owe/i.test(a.enc);
export const NON_OVERLAP = [1, 6, 11];

// Access points per channel, for the charts.
export function channelUse(aps: Ap[], band: string) {
  const chans = band === "2.4 GHz" ? Array.from({ length: 13 }, (_, i) => i + 1) : [...new Set(aps.filter(a => a.band === band).map(a => a.channel))].sort((a, b) => a - b);
  return chans.map(ch => { const here = aps.filter(a => a.band === band && a.channel === ch); return { ch, n: here.length, best: here.length ? Math.max(...here.map(a => a.dbm)) : null }; });
}

// What to fix, plainly: overlapping 2.4 GHz channels, busy channels, open networks, weak own networks.
export function advice(aps: Ap[], own: string[] = []): string[] {
  const tips: string[] = [], seen = new Set<string>();
  for (const a of aps.filter(x => x.band === "2.4 GHz" && x.channel && !NON_OVERLAP.includes(x.channel))) {
    const k = `${a.ssid}|${a.channel}`; if (seen.has(k)) continue; seen.add(k);
    const lo = NON_OVERLAP.filter(c => Math.abs(c - a.channel) < 5);
    tips.push(`Channel ${a.channel} overlaps channel${lo.length === 1 ? "" : "s"} ${lo.join(" and ")}. Move ${a.ssid || "the hidden network"} to 1, 6 or 11.`);
  }
  for (const band of ["2.4 GHz", "5 GHz", "6 GHz"]) for (const c of channelUse(aps, band)) if (c.n >= (band === "2.4 GHz" ? 4 : 3))
    tips.push(`Channel ${c.ch} (${band}) is busy: ${c.n} access points. Move one of them to a quieter channel.`);
  for (const ssid of [...new Set(aps.filter(isOpen).map(a => a.ssid))]) tips.push(`${ssid || "A hidden network"} is open, with no password.`);
  for (const ssid of own) { const best = Math.max(-100, ...aps.filter(a => a.ssid === ssid).map(a => a.dbm)); if (aps.some(a => a.ssid === ssid) && best < -70) tips.push(`${ssid} is weak here (${best} dBm). Under −70 dBm calls and video break up.`); }
  return tips;
}

// ---------- iperf3 ----------
// iperf3 -J (JSON) or its normal text. Returns bits per second as the receiver counted them.
export function parseIperf(out: string): { bps: number; retrans?: number; err?: string } | null {
  const t = String(out || "").trim(); if (!t) return null;
  if (t.startsWith("{")) { let j: any; try { j = JSON.parse(t); } catch (e) { return null; }
    if (j.error) return { bps: 0, err: String(j.error) };
    const e = j.end || {}, r = e.sum_received || e.sum || {}, s = e.sum_sent || {};
    return { bps: Math.round(r.bits_per_second || s.bits_per_second || 0), retrans: s.retransmits }; }
  const lines = t.split(/\r?\n/), unit = { "": 1, K: 1e3, M: 1e6, G: 1e9 };
  const pick = (l: string) => { const m = l.match(/([\d.]+)\s*([KMG]?)bits\/sec/); return m ? Math.round(+m[1] * unit[m[2] as "" | "K" | "M" | "G"]) : 0; };
  const rec = lines.filter(l => /receiver/.test(l)), snd = lines.filter(l => /sender/.test(l));
  const l = (rec.find(x => /SUM/.test(x)) || rec[rec.length - 1] || snd.find(x => /SUM/.test(x)) || snd[snd.length - 1]); if (!l) { const err = lines.find(x => /iperf3: error/i.test(x)); return err ? { bps: 0, err: err.replace(/^.*iperf3: error - /i, "") } : null; }
  return { bps: pick(l) };
}
// Ping round trips (ms) to latency and jitter, by the same rule as the web speed test (measure.ts): the first reply
// (which waits for ARP and the route) is dropped, the latency is the median of the rest and the jitter the mean change
// between one reply and the next. avg keeps its name for the saved results.
export function pingStats(ms: number[]) {
  const l = latencyOf(ms); if (!l) return { avg: null, jitter: null };
  return { avg: Math.round(l.ping * 10) / 10, jitter: Math.round(l.jitter * 10) / 10 };
}
export const mbps = (bps: number | null | undefined) => bps == null ? "" : bps >= 1e9 ? `${(bps / 1e9).toFixed(2)} Gbit/s` : `${(bps / 1e6).toFixed(bps < 1e7 ? 1 : 0)} Mbit/s`;

// ---------- the heatmap ----------
export type Point = { id: string; x: number; y: number; at: string; label?: string; aps: Ap[]; down?: number | null; up?: number | null; ping?: number | null; jitter?: number | null; ble?: Ble[]; gps?: { lat: number; lon: number; acc?: number } };
export type Metric = "signal" | "second" | "snr" | "fast" | "down" | "up" | "ping" | "jitter" | "overlap" | "count" | "pass" | "ble" | "blecount";
export const NOISE = -95;   // the noise floor used for SNR when the computer doesn't report one (only macOS does)
// What a survey point must reach to pass (owner, 6 Dec 2026: "every row a Yes": pass/fail in the report). A value the
// point has no reading for (no speed test there) is not judged.
export type Req = { name: string; signal?: number; second?: number; snr?: number; overlap?: number; down?: number; up?: number; ping?: number };
export const REQS: Record<string, Req> = {
  voice: { name: "Voice and video calls", signal: -67, second: -70, snr: 25, overlap: 1, ping: 100 },
  data: { name: "Data and browsing", signal: -70, snr: 20, overlap: 2, down: 20 },
  basic: { name: "Basic coverage", signal: -75, snr: 15 },
  iot: { name: "Scanners, IoT and cameras", signal: -72, snr: 18, overlap: 2 },
};
const strongest = (aps: Ap[]) => aps.slice().sort((a, b) => b.dbm - a.dbm)[0];
// The value a point shows for a metric (and network: "" = the strongest of any network).
// ble: one Bluetooth device's key ("" = the strongest of any).
export function valueAt(p: Point, m: Metric, ssid = "", req?: Req, ble = ""): number | null {
  if (m === "ble") { const l = (p.ble || []).filter(b => !ble || b.key === ble); return l.length ? Math.max(...l.map(b => b.dbm)) : null; }
  if (m === "blecount") return p.ble ? p.ble.length : null;
  const aps = (p.aps || []).filter(a => !ssid || a.ssid === ssid), best = strongest(aps);
  if (m === "signal") return best ? best.dbm : null;
  if (m === "snr") return best ? best.dbm - (best.noise ?? NOISE) : null;
  // Second strongest access point of the same network: where a phone can roam to (voice wants two at -70 or better).
  if (m === "second") { if (!best) return null; const same = (p.aps || []).filter(a => a.ssid === best.ssid && (a.bssid ? a.bssid !== best.bssid : a !== best)).sort((a, b) => b.dbm - a.dbm); return same.length ? same[0].dbm : null; }
  if (m === "fast") { const f = strongest(aps.filter(a => a.band === "5 GHz" || a.band === "6 GHz")); return f ? f.dbm : null; }
  if (m === "down") return p.down == null ? null : p.down / 1e6;
  if (m === "up") return p.up == null ? null : p.up / 1e6;
  if (m === "ping") return p.ping == null ? null : p.ping;
  if (m === "jitter") return p.jitter == null ? null : p.jitter;
  if (m === "count") return (p.aps || []).filter(a => (!ssid || a.ssid === ssid) && a.dbm >= -75).length;
  if (m === "overlap") { if (!best) return null;
    return (p.aps || []).filter(a => a.bssid !== best.bssid && a.band === best.band && Math.abs(a.channel - best.channel) < (best.band === "2.4 GHz" ? 5 : 1) && a.dbm >= -85).length; }
  if (m === "pass") return req ? (grade(p, req, ssid).pass ? 1 : 0) : null;
  return null;
}
// Pass or fail for one point, with what failed in words.
export function grade(p: Point, req: Req, ssid = ""): { pass: boolean; fails: string[] } {
  const fails: string[] = [], v = (m: Metric) => valueAt(p, m, ssid);
  const atLeast = (m: Metric, min: number | undefined, what: string, unit: string) => { if (min == null) return; const x = v(m); if (x == null) { if (m === "signal") fails.push(`no ${what}`); else if (m === "second") fails.push(`no second access point (needs ${min} ${unit})`); return; } if (x < min) fails.push(`${what} ${Math.round(x)} ${unit} (needs ${min})`); };
  const atMost = (m: Metric, max: number | undefined, what: string, unit: string) => { if (max == null) return; const x = v(m); if (x != null && x > max) fails.push(`${what} ${Math.round(x)}${unit} (at most ${max})`); };
  atLeast("signal", req.signal, "signal", "dBm"); atLeast("second", req.second, "second access point", "dBm"); atLeast("snr", req.snr, "SNR", "dB");
  atMost("overlap", req.overlap, "access points on the same channel", ""); atLeast("down", req.down, "download", "Mbit/s"); atLeast("up", req.up, "upload", "Mbit/s"); atMost("ping", req.ping, "ping", " ms");
  return { pass: !fails.length, fails };
}
export function gradeAll(points: Point[], req: Req, ssid = "") { const g = points.map(p => grade(p, req, ssid)), n = g.filter(x => x.pass).length; return { list: g, passed: n, total: points.length, pct: points.length ? Math.round(100 * n / points.length) : 0 }; }
// 0 (bad, red) … 1 (good, green) for each metric's usual good and bad values.
export function goodness(v: number, m: Metric) {
  const R: Record<Metric, [number, number]> = { signal: [-85, -45], fast: [-85, -45], second: [-85, -60], snr: [10, 40], down: [5, 300], up: [2, 150], ping: [150, 10], jitter: [50, 2], count: [0, 3], overlap: [4, 0], pass: [0, 1], ble: [-95, -55], blecount: [0, 10] };
  const [bad, good] = R[m];
  return Math.max(0, Math.min(1, (v - bad) / (good - bad)));
}
export const LEGEND: Record<Metric, [string, string]> = { signal: ["Weak (−85 dBm)", "Strong (−45 dBm)"], fast: ["Weak 5/6 GHz (−85 dBm)", "Strong 5/6 GHz (−45 dBm)"], second: ["No roaming partner (−85 dBm)", "Second AP strong (−60 dBm)"],
  snr: ["Noisy (SNR 10 dB)", "Clean (SNR 40 dB)"], down: ["Under 5 Mbit/s", "300+ Mbit/s"], up: ["Under 2 Mbit/s", "150+ Mbit/s"], ping: ["Slow (150 ms)", "Quick (10 ms)"], jitter: ["Jumpy (50 ms)", "Steady (2 ms)"],
  count: ["0 access points", "3 or more"], overlap: ["4+ on the same channel", "A clean channel"], pass: ["Fails the requirement", "Passes"], ble: ["Weak (−95 dBm)", "Strong (−55 dBm)"], blecount: ["No devices", "10 or more"] };
// red → orange → yellow-green → green
export function colour(g: number): [number, number, number] {
  const stops: [number, number, number, number][] = [[0, 239, 68, 68], [0.35, 245, 158, 11], [0.65, 132, 204, 22], [1, 16, 185, 129]];
  for (let i = 1; i < stops.length; i++) if (g <= stops[i][0]) { const [a, ...c0] = stops[i - 1], [b, ...c1] = stops[i], t = (g - a) / (b - a || 1); return c0.map((c, k) => Math.round(c + (c1[k] - c) * t)) as [number, number, number]; }
  return [16, 185, 129];
}
// Inverse-distance weighting between the readings; far from every reading (radius, in the same units) shows nothing.
export function idw(pts: { x: number; y: number; v: number }[], x: number, y: number, radius: number): number | null {
  let num = 0, den = 0, near = false;
  for (const p of pts) { const d2 = (p.x - x) ** 2 + (p.y - y) ** 2; if (d2 < 1e-6) return p.v; if (d2 <= radius * radius) near = true; const w = 1 / (d2 * d2); num += w * p.v; den += w; }
  return near && den ? num / den : null;
}
// One row per point (and network) for the report CSV.
export function surveyCsv(points: Point[]) {
  const gps = points.some(p => p.gps), rows = [["Point", "Where", "Time", "Network", "BSSID", "Band", "Channel", "Signal dBm", "Download Mbit/s", "Upload Mbit/s", "Ping ms", "Jitter ms", ...(gps ? ["Latitude", "Longitude"] : [])]];
  const at = (p: Point) => !gps ? [] : p.gps ? [p.gps.lat.toFixed(7), p.gps.lon.toFixed(7)] : ["", ""];
  points.forEach((p, i) => { const best = new Map<string, Ap>(); for (const a of p.aps || []) { const b = best.get(a.ssid); if (!b || a.dbm > b.dbm) best.set(a.ssid, a); }
    const list = [...best.values()].sort((a, b) => b.dbm - a.dbm); if (!list.length) list.push({ ssid: "", bssid: "", dbm: NaN, channel: 0, band: "", signal: 0, radio: "", auth: "", enc: "" });
    for (const a of list) rows.push([String(i + 1), p.label || "", p.at, a.ssid, a.bssid, a.band, a.channel ? String(a.channel) : "", isNaN(a.dbm) ? "" : String(a.dbm),
      p.down == null ? "" : (p.down / 1e6).toFixed(1), p.up == null ? "" : (p.up / 1e6).toFixed(1), p.ping == null ? "" : String(p.ping), p.jitter == null ? "" : String(p.jitter), ...at(p)]);
    for (const b of p.ble || []) rows.push([String(i + 1), p.label || "", p.at, b.name, b.key, "Bluetooth", "", String(b.dbm), "", "", "", "", ...at(p)]); });
  return rows.map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\r\n");
}

// ---------- Planning (predictive) ----------
// Access points placed on the plan before they are installed, and the walls between: the signal everywhere is worked
// out with the indoor log-distance model (loss at 1 m for the band, then 10·n·log10(d) with n = 3 for offices and
// hotels) plus each wall crossed, at that wall material's loss for the band, plus the antenna's gain toward the point.
// A project has floors (roadmap Must 20, 21 Dec 2026): access points on another floor reach through each floor slab
// between, at the slab's loss, over the 3-D distance. Good enough to place access points; a walk survey checks it.
export type PlanAp = { id: string; x: number; y: number; band: "2.4 GHz" | "5 GHz" | "6 GHz"; power: number; channel: number; name: string; antenna?: string; azimuth?: number };
export type Wall = { id: string; a: { x: number; y: number }; b: { x: number; y: number }; kind: string };
// Wall materials: loss in dB at 2.4, 5 and 6 GHz. Typical published values (Ekahau, Cisco and NIST attenuation
// tables); a building can differ, so the library takes your own materials too.
export type Material = { name: string; db: [number, number, number]; custom?: boolean };
export const MATERIALS: Record<string, Material> = {
  cubicle: { name: "Cubicle or partition", db: [1, 2, 2] },
  drywall: { name: "Drywall", db: [3, 4, 5] },
  glass: { name: "Glass", db: [3, 5, 6] },
  wood: { name: "Wood door", db: [3, 5, 6] },
  plaster: { name: "Plaster or double drywall", db: [5, 7, 8] },
  brick: { name: "Brick", db: [6, 10, 12] },
  block: { name: "Concrete block", db: [8, 12, 14] },
  concrete: { name: "Concrete", db: [12, 15, 17] },
  lowe: { name: "Low-E (coated) glass", db: [20, 26, 30] },
  reinforced: { name: "Reinforced concrete", db: [18, 25, 28] },
  metal: { name: "Metal or lift shaft", db: [20, 25, 29] },
  floor: { name: "Floor slab (concrete)", db: [15, 20, 23] },
  floorwood: { name: "Floor (wood frame)", db: [6, 9, 10] },
};
// The old table (dB at 5 GHz), kept for anything that still reads it.
export const WALLS: Record<string, [string, number]> = Object.fromEntries(Object.entries(MATERIALS).map(([k, m]) => [k, [m.name, m.db[1]]]));
const bandIx = (band: string) => band === "2.4 GHz" ? 0 : band === "6 GHz" ? 2 : 1;
export const materialOf = (kind: string, mats: Record<string, Material> = {}) => mats[kind] || MATERIALS[kind] || MATERIALS.drywall;
export const wallLoss = (kind: string, band: string, mats: Record<string, Material> = {}) => materialOf(kind, mats).db[bandIx(band)];
// Antennas: gain in dB over the access point's own built-in omni antenna (so an AP's power stays what it sends with its
// own antenna), the half-power beam width and the front-to-back ratio. A vendor pattern file (MSI Planet .msi/.pln/.ant,
// the format Cisco, Aruba, Ruckus and others publish) gives the horizontal pattern degree by degree.
export type Antenna = { name: string; gain: number; hpbw: number; fbr: number; table?: number[]; custom?: boolean };
export const BUILTIN_DBI = 3;   // a typical built-in omni antenna, dBi
export const ANTENNAS: Record<string, Antenna> = {
  omni: { name: "Built-in omni (ceiling)", gain: 0, hpbw: 360, fbr: 0 },
  wall: { name: "Wall-mount, 180°", gain: 2, hpbw: 180, fbr: 10 },
  sector: { name: "Sector, 120°", gain: 4, hpbw: 120, fbr: 20 },
  patch: { name: "Patch, 60°", gain: 6, hpbw: 60, fbr: 20 },
  narrow: { name: "Narrow patch, 30°", gain: 10, hpbw: 30, fbr: 25 },
};
export const antennaOf = (k: string | undefined, ants: Record<string, Antenna> = {}) => (k && (ants[k] || ANTENNAS[k])) || ANTENNAS.omni;
// Gain toward a direction `off` degrees from where the antenna points.
export function antennaGain(a: Antenna, off: number) {
  const o = ((Math.round(off) % 360) + 360) % 360;
  if (a.table && a.table.length >= 360) return a.gain - a.table[o];
  if (a.hpbw >= 360) return a.gain;
  const t = Math.min(o, 360 - o); return a.gain - Math.min(12 * (t / a.hpbw) ** 2, a.fbr);
}
// MSI Planet antenna file: NAME, GAIN (dBi or dBd), then HORIZONTAL 360 and one "angle attenuation" line per degree.
export function parsePlanet(text: string, fallbackName = "Imported antenna"): Antenna | null {
  const lines = String(text || "").split(/\r?\n/); let name = "", gain = NaN; const table: number[] = new Array(360).fill(NaN);
  for (let i = 0; i < lines.length; i++) { const l = lines[i].trim(), m = l.match(/^(\w+)\s*(.*)$/); if (!m) continue; const k = m[1].toUpperCase();
    if (k === "NAME") name = m[2].trim();
    else if (k === "GAIN") { const g = parseFloat(m[2]); gain = /dbd/i.test(m[2]) ? g + 2.15 : g; }
    else if (k === "HORIZONTAL") { const n = parseInt(m[2], 10) || 360; for (let j = 1; j <= n && i + j < lines.length; j++) { const [a, v] = lines[i + j].trim().split(/\s+/).map(Number); if (!isNaN(a) && !isNaN(v)) table[((Math.round(a) % 360) + 360) % 360] = v; } i += n; } }
  if (table.every(isNaN)) return null;
  // Fill any missing degree from the nearest one given.
  for (let d = 0; d < 360; d++) if (isNaN(table[d])) { for (let k = 1; k < 180; k++) { const a = table[(d + k) % 360], b = table[(d - k + 360) % 360]; if (!isNaN(a) || !isNaN(b)) { table[d] = isNaN(a) ? b : a; break; } } }
  const min = Math.min(...table), norm = table.map(v => v - min);
  const half = norm.findIndex(v => v >= 3), edge = half > 0 ? half - 1 + (3 - norm[half - 1]) / Math.max(1e-9, norm[half] - norm[half - 1]) : 180, hpbw = half > 0 ? Math.min(360, Math.round(2 * edge)) : 360;
  return { name: name || fallbackName, gain: Math.round(((isNaN(gain) ? BUILTIN_DBI : gain) - BUILTIN_DBI) * 10) / 10, hpbw, fbr: Math.round(norm[180]), table: norm, custom: true };
}
export const LOSS1M: Record<string, number> = { "2.4 GHz": 40, "5 GHz": 47, "6 GHz": 48 };
export const PATH_N = 3;
// calib: the model fitted to a walk survey (calibrate below): its path-loss exponent and an offset in dB.
export type Calib = { n: number; offset: number; points: number; rmse: number; before: number };
export type PlanOpts = { mats?: Record<string, Material>; ants?: Record<string, Antenna>; calib?: Calib | null };
const cross = (p, q, r, s) => { const d = (q.x - p.x) * (s.y - r.y) - (q.y - p.y) * (s.x - r.x); if (Math.abs(d) < 1e-9) return false;
  const t = ((r.x - p.x) * (s.y - r.y) - (r.y - p.y) * (s.x - r.x)) / d, u = ((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) / d; return t > 0 && t < 1 && u >= 0 && u <= 1; };
// dBm from an access point at a point dx, dy metres away on the plan (y grows down) and dz metres above or below,
// with `extra` dB of walls and floors between. 0° is up on the plan, clockwise.
export function rxAt(ap: PlanAp, dx: number, dy: number, dz: number, extra: number, o: PlanOpts = {}) {
  const d = Math.max(1, Math.hypot(dx, dy, dz)), bearing = (Math.atan2(dx, -dy) * 180) / Math.PI, g = antennaGain(antennaOf(ap.antenna, o.ants), bearing - (ap.azimuth || 0));
  const n = o.calib ? o.calib.n : PATH_N, off = o.calib ? o.calib.offset : 0;
  return Math.round((ap.power + g - LOSS1M[ap.band] - 10 * n * Math.log10(d) - extra + off) * 10) / 10;
}
// dBm from one planned access point at (x, y) on the same floor; mPerPx is the plan's scale.
export function predict(ap: PlanAp, x: number, y: number, mPerPx: number, walls: Wall[] = [], o: PlanOpts = {}) {
  let loss = 0; for (const w of walls) if (cross(ap, { x, y }, w.a, w.b)) loss += wallLoss(w.kind, ap.band, o.mats);
  return rxAt(ap, (x - ap.x) * mPerPx, (y - ap.y) * mPerPx, 0, loss, o);
}
// The strongest and second strongest planned access point at (x, y), and how many share the best one's channel.
export function predictAt(aps: PlanAp[], x: number, y: number, mPerPx: number, walls: Wall[] = [], band = "", o: PlanOpts = {}) {
  const l = aps.filter(a => !band || a.band === band).map(a => ({ a, dbm: predict(a, x, y, mPerPx, walls, o) })).sort((p, q) => q.dbm - p.dbm);
  const best = l[0]; if (!best) return null;
  return { best: best.dbm, ap: best.a, second: l[1] ? l[1].dbm : null, overlap: l.filter(p => p !== best && p.a.band === best.a.band && Math.abs(p.a.channel - best.a.channel) < (best.a.band === "2.4 GHz" ? 5 : 1) && p.dbm >= -85).length };
}
const asAp = (a: PlanAp, dbm: number): Ap => ({ ssid: "Planned", bssid: a.id, signal: 0, dbm, channel: a.channel, band: a.band, radio: "", auth: "", enc: "" });
// A predicted reading at (x, y) as a survey point, so the same metrics and grading work on the plan.
export function plannedPoint(aps: PlanAp[], x: number, y: number, mPerPx: number, walls: Wall[] = [], o: PlanOpts = {}): Point {
  return { id: "plan", x, y, at: "", aps: aps.map(a => asAp(a, predict(a, x, y, mPerPx, walls, o))) };
}
// ---------- multi-floor projects ----------
// Floors are listed from the lowest up. Each has its own plan and scale; plans line up at their top-left corner, moved
// by dx, dy metres if a plan is cropped differently. height: floor to floor, metres; slab: the floor under this one.
export type Floor = { id: string; name: string; image: string; w: number; h: number; mPerPx: number | null; points: Point[]; plan?: { aps: PlanAp[]; walls: Wall[]; zones?: Zone[] }; height?: number; slab?: string; dx?: number; dy?: number; refs?: Ref[]; loose?: Loose[] };
// A reading taken while walking with a phone that records its track: it gets its place when the GPX file is opened.
export type Loose = Omit<Point, "x" | "y">;
export const FLOOR_H = 3;
// dB of floor slabs between floor i and floor j, at a band.
export function slabLoss(floors: Floor[], i: number, j: number, band: string, mats: Record<string, Material> = {}) {
  let s = 0; for (let k = Math.min(i, j) + 1; k <= Math.max(i, j); k++) s += wallLoss(floors[k].slab || "floor", band, mats); return s;
}
export function heightBetween(floors: Floor[], i: number, j: number) { let h = 0; for (let k = Math.min(i, j); k < Math.max(i, j); k++) h += floors[k].height || FLOOR_H; return h; }
// Every planned access point of the project, heard at (x, y) on floor `cur`; others = false leaves out other floors.
export function projectPoint(floors: Floor[], cur: number, x: number, y: number, o: PlanOpts & { others?: boolean } = {}): Point {
  const f = floors[cur], aps: Ap[] = []; if (!f || !f.mPerPx) return { id: "plan", x, y, at: "", aps };
  const mx = x * f.mPerPx + (f.dx || 0), my = y * f.mPerPx + (f.dy || 0);
  floors.forEach((g, i) => { const pl = g.plan; if (!pl || !pl.aps.length) return;
    if (i === cur) { for (const a of pl.aps) aps.push(asAp(a, predict(a, x, y, f.mPerPx!, pl.walls, o))); return; }
    if (o.others === false || !g.mPerPx) return; const dz = heightBetween(floors, i, cur);
    for (const a of pl.aps) aps.push(asAp(a, rxAt(a, mx - (a.x * g.mPerPx + (g.dx || 0)), my - (a.y * g.mPerPx + (g.dy || 0)), dz, slabLoss(floors, i, cur, a.band, o.mats), o))); });
  return { id: "plan", x, y, at: "", aps };
}
// Where an access point of floor i sits on floor cur's plan (pixels), to show it faintly there.
export function onFloor(floors: Floor[], i: number, cur: number, a: PlanAp) {
  const g = floors[i], f = floors[cur]; if (!g.mPerPx || !f.mPerPx) return null;
  return { x: (a.x * g.mPerPx + (g.dx || 0) - (f.dx || 0)) / f.mPerPx, y: (a.y * g.mPerPx + (g.dy || 0) - (f.dy || 0)) / f.mPerPx };
}
// A project file: the old one-floor survey becomes a project with one floor.
export type Zone = { id: string; a: { x: number; y: number }; b: { x: number; y: number }; name: string; clients: number };
export type Project = { name: string; floors: Floor[]; cur: number; mats: Record<string, Material>; ants: Record<string, Antenna>; calib?: Calib | null; approved?: string };
export function readProject(j: any): Project | null {
  if (!j || !["netconfig-wifi-survey", "talio-wifi-survey"].includes(j.kind)) return null;
  const fl = (x: any, n: number): Floor => ({ id: x.id || `f${n}`, name: x.floorName || x.name || `Floor ${n + 1}`, image: x.image || "", w: x.w || 0, h: x.h || 0, mPerPx: x.mPerPx || null, points: x.points || [], plan: x.plan || { aps: [], walls: [] }, height: x.height || FLOOR_H, slab: x.slab || "floor", dx: x.dx || 0, dy: x.dy || 0, refs: x.refs || [], loose: x.loose || [] });
  if (Array.isArray(j.floors)) { if (!j.floors.length) return null; const floors = j.floors.map(fl); return { name: j.name || "Floor survey", floors, cur: Math.min(Math.max(0, j.cur || 0), floors.length - 1), mats: j.mats || {}, ants: j.ants || {}, calib: j.calib || null, approved: j.approved || "" }; }
  if (!j.image) return null;
  return { name: j.name || "Floor survey", floors: [{ ...fl(j, 0), name: "Floor 1" }], cur: 0, mats: {}, ants: {} };
}

// ---------- Should items (roadmap 40 and 41, 23 Dec 2026) ----------
// Calibration: the walk-survey readings on floors that also have planned access points, against what the model
// predicts at the same spots. The path-loss exponent n (2 to 5) and an offset are fitted by least squares on
// measured = P + g − L1m − 10·n·log10(d) − walls + offset, using the planned access point each reading heard best.
// ssid: the network the planned access points will be ("" = the strongest heard at each point).
export function calibrate(floors: Floor[], o: PlanOpts = {}, ssid = ""): Calib | null {
  const rows: { m: number; base: number; lg: number }[] = [];
  floors.forEach((f, i) => { if (!f.mPerPx || !f.plan || !f.plan.aps.length) return;
    for (const p of f.points) { const got = (p.aps || []).filter(a => !ssid || a.ssid === ssid).sort((a, b) => b.dbm - a.dbm)[0]; if (!got) continue;
      // the planned access point predicted strongest at this spot, with the default model
      const pr = projectPoint(floors, i, p.x, p.y, { ...o, calib: null }).aps.filter(a => a.band === got.band || !got.band).sort((a, b) => b.dbm - a.dbm)[0]; if (!pr) continue;
      const ap = floors.flatMap(g => g.plan ? g.plan.aps : []).find(a => a.id === pr.bssid); if (!ap) continue;
      const fl = floors.findIndex(g => g.plan && g.plan.aps.includes(ap)), g = floors[fl], mx = p.x * f.mPerPx + (f.dx || 0) - (ap.x * g.mPerPx! + (g.dx || 0)), my = p.y * f.mPerPx + (f.dy || 0) - (ap.y * g.mPerPx! + (g.dy || 0));
      const d = Math.max(1, Math.hypot(mx, my, heightBetween(floors, fl, i))), lg = 10 * Math.log10(d);
      rows.push({ m: got.dbm, base: pr.dbm + 10 * PATH_N * Math.log10(d), lg }); } });
  if (rows.length < 3) return null;
  // m = base − n·lg + off: linear least squares in (n, off); a flat spread of distances fits the offset only.
  const N = rows.length, sx = rows.reduce((a, r) => a + r.lg, 0), sy = rows.reduce((a, r) => a + (r.base - r.m), 0), sxx = rows.reduce((a, r) => a + r.lg * r.lg, 0), sxy = rows.reduce((a, r) => a + r.lg * (r.base - r.m), 0), den = N * sxx - sx * sx;
  let n = PATH_N, off: number; if (Math.abs(den) > 1e-6 && N >= 5) { n = Math.max(2, Math.min(5, (N * sxy - sx * sy) / den)); }
  off = rows.reduce((a, r) => a + (r.m - (r.base - n * r.lg)), 0) / N;
  const err = (nn: number, oo: number) => Math.sqrt(rows.reduce((a, r) => a + (r.m - (r.base - nn * r.lg + oo)) ** 2, 0) / N);
  return { n: Math.round(n * 100) / 100, offset: Math.round(off * 10) / 10, points: N, rmse: Math.round(err(n, off) * 10) / 10, before: Math.round(err(PATH_N, 0) * 10) / 10 };
}
// Coverage: the share of the floor's grid (inside the walls' outline, or the whole plan) whose predicted signal meets
// `min` dBm (and, with second, a second access point at `second` dBm, for voice roaming).
export function bounds(f: Floor) { const ws = f.plan ? f.plan.walls : []; if (ws.length < 2) return { x0: 0, y0: 0, x1: f.w, y1: f.h };
  const xs = ws.flatMap(w => [w.a.x, w.b.x]), ys = ws.flatMap(w => [w.a.y, w.b.y]); return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; }
export function coverage(floors: Floor[], cur: number, min: number, o: PlanOpts & { others?: boolean } = {}, stepM = 1, second: number | null = null) {
  const f = floors[cur]; if (!f || !f.mPerPx) return null; const b = bounds(f), st = stepM / f.mPerPx; let n = 0, ok = 0;
  for (let y = b.y0 + st / 2; y < b.y1; y += st) for (let x = b.x0 + st / 2; x < b.x1; x += st) { n++; const l = projectPoint(floors, cur, x, y, o).aps.map(a => a.dbm).sort((p, q) => q - p);
    if (l[0] != null && l[0] >= min && (second == null || (l[1] != null && l[1] >= second))) ok++; }
  return n ? { pct: Math.round((100 * ok) / n), cells: n } : null;
}
// Auto placement: greedy, on one floor and band. Candidate spots every candM metres inside the outline; each round adds
// the access point that covers the most of the still-uncovered grid at `min` dBm, until `goal` % is covered or `max`
// access points. Existing access points stay and count. Answers the new ones, with channels planned.
export function autoPlace(floors: Floor[], cur: number, o: PlanOpts & { others?: boolean; band: PlanAp["band"]; power: number; min: number; second?: number | null; goal?: number; max?: number; candM?: number; gridM?: number; antenna?: string }) {
  const f = floors[cur]; if (!f || !f.mPerPx) return [] as PlanAp[];
  const b = bounds(f), gs = (o.gridM || 2) / f.mPerPx, cs = (o.candM || 3) / f.mPerPx, walls = f.plan ? f.plan.walls : [], goal = o.goal ?? 95, max = o.max ?? 20, sec = o.second ?? null;
  const grid: { x: number; y: number }[] = []; for (let y = b.y0 + gs / 2; y < b.y1; y += gs) for (let x = b.x0 + gs / 2; x < b.x1; x += gs) grid.push({ x, y });
  const cands: { x: number; y: number }[] = []; for (let y = b.y0 + cs / 2; y < b.y1; y += cs) for (let x = b.x0 + cs / 2; x < b.x1; x += cs) cands.push({ x, y });
  // per grid point: is the best access point good enough, and (for voice) how many reach the second-AP level
  const st = grid.map(g => { const l = projectPoint(floors, cur, g.x, g.y, o).aps.filter(a => a.band === o.band); return { best: l.some(a => a.dbm >= o.min), n2: sec == null ? 0 : l.filter(a => a.dbm >= sec).length }; });
  const done = (s: { best: boolean; n2: number }) => s.best && (sec == null || s.n2 >= 2);
  const added: PlanAp[] = [], mk = (c: { x: number; y: number }, k: number): PlanAp => ({ id: `auto${k}${Date.now().toString(36)}`, x: Math.round(c.x), y: Math.round(c.y), band: o.band, power: o.power, channel: 0, name: "", antenna: o.antenna || "omni", azimuth: 0 });
  const gainOf = (ap: PlanAp, apply = false) => { let g = 0; for (let i = 0; i < grid.length; i++) { const s = st[i]; if (done(s)) continue; const v = predict(ap, grid[i].x, grid[i].y, f.mPerPx!, walls, o);
    if (!s.best && v >= o.min) { g++; if (apply) s.best = true; } if (sec != null && s.n2 < 2 && v >= sec) { g++; if (apply) s.n2++; } } return g; };
  while (added.length < max && grid.length && (100 * st.filter(done).length) / grid.length < goal) {
    let best = -1, gain = 0; cands.forEach((c, ci) => { const g = gainOf(mk(c, 0)); if (g > gain) { gain = g; best = ci; } });
    if (best < 0) break; const ap = mk(cands[best], added.length); added.push(ap); cands.splice(best, 1); gainOf(ap, true); }
  return added;
}
// Channel plan: each access point (all floors, one band at a time) takes the channel on which the access points that
// already have one are heard least at its spot; the loudest first. Answers { id: channel }.
export const CHANNELS: Record<string, number[]> = { "2.4 GHz": [1, 6, 11], "5 GHz": [36, 52, 100, 116, 132, 149], "6 GHz": [5, 21, 37, 53, 69, 85, 101, 117] };
export function planChannels(floors: Floor[], o: PlanOpts = {}) {
  const all = floors.flatMap((f, i) => (f.plan ? f.plan.aps : []).map(a => ({ a, i }))), out: Record<string, number> = {};
  const heard = (x: { a: PlanAp; i: number }, y: { a: PlanAp; i: number }) => { const f = floors[x.i], g = floors[y.i]; if (!f.mPerPx || !g.mPerPx) return -200;
    if (x.i === y.i) return predict(y.a, x.a.x, x.a.y, f.mPerPx, f.plan ? f.plan.walls : [], o);
    return rxAt(y.a, x.a.x * f.mPerPx + (f.dx || 0) - (y.a.x * g.mPerPx + (g.dx || 0)), x.a.y * f.mPerPx + (f.dy || 0) - (y.a.y * g.mPerPx + (g.dy || 0)), heightBetween(floors, x.i, y.i), slabLoss(floors, x.i, y.i, y.a.band, o.mats), o); };
  for (const band of Object.keys(CHANNELS)) { const list = all.filter(x => x.a.band === band), done: { x: typeof all[0]; ch: number }[] = [];
    // the access point with the most neighbours above −82 dBm chooses first
    const busy = (x) => list.filter(y => y !== x && heard(x, y) >= -82).length; list.sort((p, q) => busy(q) - busy(p));
    for (const x of list) { let pick = CHANNELS[band][0], worst = Infinity;
      for (const ch of CHANNELS[band]) { const w = done.filter(d => d.ch === ch).reduce((s, d) => s + 10 ** (heard(x, d.x) / 10), 0); if (w < worst - 1e-15) { worst = w; pick = ch; } }
      out[x.a.id] = pick; done.push({ x, ch: pick }); } }
  return out;
}
// Capacity: clients per access point radio for a zone (office and hotel planning rule of thumb: 25 busy clients).
export const CLIENTS_PER_AP = 25;
export function zoneCheck(f: Floor, z: Zone) {
  const x0 = Math.min(z.a.x, z.b.x), x1 = Math.max(z.a.x, z.b.x), y0 = Math.min(z.a.y, z.b.y), y1 = Math.max(z.a.y, z.b.y);
  const has = (f.plan ? f.plan.aps : []).filter(a => a.x >= x0 && a.x <= x1 && a.y >= y0 && a.y <= y1).length, need = Math.max(1, Math.ceil(z.clients / CLIENTS_PER_AP));
  return { has, need, ok: has >= need };
}
// Rogue access points against an approved list: lines of BSSIDs (aa:bb:cc:dd:ee:ff, or a prefix like aa:bb:cc for a
// vendor or a whole AP) and network names. An unknown BSSID with one of our network names is an "evil twin".
export function rogues(aps: Ap[], approved: string) {
  const lines = String(approved || "").split(/\r?\n|,/).map(l => l.trim()).filter(Boolean), macs = lines.map(l => l.toLowerCase().replace(/-/g, ":")).filter(l => /^([0-9a-f]{2}:){2,5}[0-9a-f]{2}$/.test(l)), names = lines.filter(l => !/^([0-9a-f]{2}[:-]){2,5}[0-9a-f]{2}$/i.test(l));
  const okMac = (b: string) => !!b && macs.some(m => b.toLowerCase().startsWith(m));
  const twins: Ap[] = [], unknown: Ap[] = [];
  if (!lines.length) return { twins, unknown, approved: 0 };
  for (const a of aps) { if (okMac(a.bssid)) continue; if (names.includes(a.ssid)) { if (macs.length && a.bssid) twins.push(a); } else unknown.push(a); }
  return { twins, unknown, approved: aps.length - twins.length - unknown.length };
}

// ---------- Roaming history ----------
// The access point this computer is joined to, read every few seconds: Windows `netsh wlan show interfaces`, Linux
// `nmcli -t -f ACTIVE,SSID,BSSID,CHAN,FREQ,SIGNAL,RATE dev wifi list --rescan no`, macOS system_profiler (no BSSID
// there, so a roam shows as a channel change). A change of access point is a roam; no link at all is a drop.
export type Link = { ssid: string; bssid: string; channel: number; band: string; dbm: number | null; rate: number | null };
export function parseLink(text: string): Link | null {
  const t = String(text || "");
  if (/^\s*[{[]/.test(t)) { let j: any; try { j = JSON.parse(t); } catch (e) { return null; }
    for (const sec of j.SPAirPortDataType || []) for (const itf of sec.spairport_airport_interfaces || []) { const n = itf.spairport_current_network_information; if (!n) continue;
      const chs = String(n.spairport_network_channel || ""), ch = parseInt(chs, 10) || 0, d = parseInt((String(n.spairport_signal_noise || "").match(/(-\d+)\s*dBm/) || [])[1], 10);
      return { ssid: n._name || "", bssid: "", channel: ch, band: /6GHz/i.test(chs) ? "6 GHz" : /5GHz/i.test(chs) ? "5 GHz" : bandOf(ch), dbm: isNaN(d) ? null : d, rate: n.spairport_network_rate != null ? +n.spairport_network_rate : null }; }
    return null; }
  if (/^\s*(Name|State|SSID)\s*:/m.test(t)) {   // netsh wlan show interfaces
    const f = (k: RegExp) => ((t.match(k) || [])[1] || "").trim();
    if (/^\s*State\s*:\s*disconnected/im.test(t) || !f(/^\s*SSID\s*:\s*(.+)$/m)) return null;
    const ch = parseInt(f(/^\s*Channel\s*:\s*(\d+)/m), 10) || 0, rssi = parseInt(f(/^\s*Rssi\s*:\s*(-?\d+)/m), 10), pct = parseInt(f(/^\s*Signal\s*:\s*(\d+)%/m), 10);
    return { ssid: f(/^\s*SSID\s*:\s*(.+)$/m), bssid: f(/^\s*(?:AP )?BSSID\s*:\s*([0-9a-f:]{17})/im).toLowerCase(), channel: ch, band: f(/^\s*Band\s*:\s*(.+)$/m) || bandOf(ch),
      dbm: !isNaN(rssi) ? rssi : !isNaN(pct) ? pctToDbm(pct) : null, rate: parseFloat(f(/^\s*Receive rate \(Mbps\)\s*:\s*([\d.]+)/m)) || null }; }
  for (const line of t.split(/\r?\n/)) { if (!line.startsWith("yes:")) continue;   // nmcli -t: colons inside values are \:
    const v = line.split(/(?<!\\):/).map(x => x.replace(/\\:/g, ":")); const [, ssid, bssid, chan, freq, sig, rate] = v, ch = parseInt(chan, 10) || 0;
    return { ssid, bssid: (bssid || "").toLowerCase(), channel: ch, band: bandOf(ch, parseInt(freq, 10) || 0), dbm: sig ? pctToDbm(+sig) : null, rate: parseFloat(rate) || null }; }
  return null;
}
export type Sample = { t: number; link: Link | null };
export type RoamEvent = { kind: "roam" | "drop"; t: number; from: Link | null; to: Link | null; gapMs: number };
const apKey = (l: Link) => l.bssid || `${l.ssid}|${l.channel}`;
// Roams (another access point) and drops (no WiFi, then back), from a list of samples in time order.
export function roamEvents(samples: Sample[]): RoamEvent[] {
  const out: RoamEvent[] = []; let last: Sample | null = null, lostAt = 0;
  for (const s of samples) {
    if (!s.link) { if (last && last.link && !lostAt) lostAt = s.t; continue; }
    if (last && last.link && apKey(last.link) !== apKey(s.link)) out.push({ kind: "roam", t: s.t, from: last.link, to: s.link, gapMs: lostAt ? s.t - lostAt : 0 });
    else if (lostAt && last && last.link) out.push({ kind: "drop", t: lostAt, from: last.link, to: s.link, gapMs: s.t - lostAt });
    lostAt = 0; last = s;
  }
  return out;
}
export function roamCsv(samples: Sample[]) {
  const rows = [["Time", "Network", "BSSID", "Band", "Channel", "Signal dBm", "Rate Mbit/s"]];
  for (const s of samples) rows.push([new Date(s.t).toISOString(), s.link ? s.link.ssid : "(no WiFi)", s.link ? s.link.bssid : "", s.link ? s.link.band : "", s.link && s.link.channel ? String(s.link.channel) : "", s.link && s.link.dbm != null ? String(s.link.dbm) : "", s.link && s.link.rate != null ? String(s.link.rate) : ""]);
  return rows.map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\r\n");
}

// ---------- Networks around you (owner, 8 Dec 2026, with a screenshot of a scanner's "Networks around you" table) ----------
// Every scan is added to what was heard before, per access point: its signal over time (the small graph and the chart of
// the ticked networks), average, strongest, weakest, and when it was last heard. An access point is its BSSID; macOS
// hides BSSIDs from apps, so there it is the network name, band and channel.
export type Seen = { key: string; ap: Ap; hist: [number, number][]; first: number; last: number; min: number; max: number; sum: number; n: number };
export const apKeyOf = (a: Ap) => a.bssid || `${a.ssid}|${a.band}|${a.channel}`;
export const HIST_MAX = 360;   // 30 minutes at one scan every 5 seconds
export function mergeScan(prev: Record<string, Seen>, aps: Ap[], t: number): Record<string, Seen> {
  const best = new Map<string, Ap>(); for (const a of aps) { const k = apKeyOf(a), b = best.get(k); if (!b || a.dbm > b.dbm) best.set(k, a); }
  const out = { ...prev };
  for (const [k, a] of best) { const s = prev[k];
    out[k] = s ? { ...s, ap: a, hist: [...s.hist, [t, a.dbm] as [number, number]].slice(-HIST_MAX), last: t, min: Math.min(s.min, a.dbm), max: Math.max(s.max, a.dbm), sum: s.sum + a.dbm, n: s.n + 1 }
      : { key: k, ap: a, hist: [[t, a.dbm]], first: t, last: t, min: a.dbm, max: a.dbm, sum: a.dbm, n: 1 }; }
  return out;
}
export const avgOf = (s: Seen) => s.n ? Math.round(s.sum / s.n) : null;
// 802.11 mode as a scanner writes it: "ax", "ac/ax", "b/g/n". Windows says one ("802.11ax"); macOS lists them.
export function modeOf(a: Ap) {
  const r = String(a.radio || "").toLowerCase().replace(/802\.11/g, "").replace(/\s+/g, ""); if (!r) return "";
  const parts = [...new Set(r.split(/[\/,]/).filter(Boolean))], order = ["a", "b", "g", "n", "ac", "ax", "be"];
  parts.sort((x, y) => order.indexOf(x) - order.indexOf(y));
  // Scanners show the newest modes only: a/n/ac/ax → ac/ax, b/g/n stays.
  if (parts.includes("ax") || parts.includes("be") || parts.includes("ac")) return parts.filter(p => ["ac", "ax", "be"].includes(p)).join("/");
  return parts.join("/");
}
// Security, short: Open, WPA2, WPA2/WPA3, WPA/WPA2 Enterprise.
export function secLabel(a: Ap) {
  if (isOpen(a)) return "Open";
  const s = `${a.auth} ${a.enc}`.toLowerCase(), v: string[] = [];
  if (/wep/.test(s)) v.push("WEP");
  if (/wpa(?![23])|wpa1/.test(s)) v.push("WPA");
  if (/wpa2/.test(s)) v.push("WPA2");
  if (/wpa3|sae/.test(s)) v.push("WPA3");
  if (/owe/.test(s)) v.push("OWE");
  if (!v.length) return (a.auth || a.enc || "").trim() || "Open";
  return v.join("/") + (/enterprise|802\.1x|eap/.test(s) ? " Enterprise" : "");
}
// A BSSID with the "locally administered" bit set is not in the makers' list (a second network on an access point, or
// a phone's hotspot): scanners show "-" for its maker.
export const isLocalMac = (mac: string) => { const h = String(mac || "").replace(/[^0-9a-f]/gi, ""); return h.length >= 2 && (parseInt(h.slice(0, 2), 16) & 2) === 2; };
export const agoText = (ms: number) => ms < 8000 ? "now" : ms < 60000 ? `${Math.round(ms / 1000)} s ago` : ms < 3600000 ? `${Math.round(ms / 60000)} min ago` : `${Math.round(ms / 3600000)} h ago`;
