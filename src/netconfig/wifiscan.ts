// NetConfig › WiFi analyzer (owner, 6 Dec 2026: NetSpot-style "WiFi scan + floor heatmap" and speed test, "I choose all").
// The pure parts, shared by the screens and the tests: reading a WiFi scan (Windows `netsh wlan show networks
// mode=bssid`, Linux `nmcli`, macOS `system_profiler SPAirPortDataType -json`), channel use and what to fix, iperf3
// results, and the heatmap's colours and interpolation. A web page cannot read WiFi itself; the desktop app runs the
// command (Talio-Secure-Office-APP nettools.js › net.wifi) and a browser can paste its output.

export type Ap = { ssid: string; bssid: string; signal: number; dbm: number; channel: number; band: string; radio: string; auth: string; enc: string };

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
      const sn = String(n.spairport_signal_noise || ""), d = parseInt((sn.match(/(-\d+)\s*dBm/) || [])[1], 10), chs = String(n.spairport_network_channel || ""), ch = parseInt(chs, 10) || 0;
      const band = /6GHz/i.test(chs) ? "6 GHz" : /5GHz/i.test(chs) ? "5 GHz" : /2GHz|2\.4/i.test(chs) ? "2.4 GHz" : bandOf(ch);
      out.push({ ssid: n._name || "", bssid: "", signal: isNaN(d) ? 0 : dbmToPct(d), dbm: isNaN(d) ? -100 : d, channel: ch, band, radio: n.spairport_network_phymode || "", auth: String(n.spairport_security_mode || "").replace(/^spairport_security_mode_/, "").replace(/_/g, " ") || "", enc: "" });
    }
  }
  return out;
}

// Whatever was given: the desktop app's answer or pasted text.
export function parseWifi(text: string): Ap[] {
  const t = String(text || "").trim(); if (!t) return [];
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
// Ping round trips (ms) to average and jitter (the mean change between one reply and the next).
export function pingStats(ms: number[]) {
  const v = (ms || []).filter(x => typeof x === "number" && isFinite(x)); if (!v.length) return { avg: null, jitter: null };
  const avg = v.reduce((a, b) => a + b, 0) / v.length, d = v.slice(1).map((x, i) => Math.abs(x - v[i]));
  return { avg: Math.round(avg * 10) / 10, jitter: d.length ? Math.round(d.reduce((a, b) => a + b, 0) / d.length * 10) / 10 : 0 };
}
export const mbps = (bps: number | null | undefined) => bps == null ? "" : bps >= 1e9 ? `${(bps / 1e9).toFixed(2)} Gbit/s` : `${(bps / 1e6).toFixed(bps < 1e7 ? 1 : 0)} Mbit/s`;

// ---------- the heatmap ----------
export type Point = { id: string; x: number; y: number; at: string; label?: string; aps: Ap[]; down?: number | null; up?: number | null; ping?: number | null; jitter?: number | null };
export type Metric = "signal" | "down" | "up" | "overlap" | "count";
// The value a point shows for a metric (and network: "" = the strongest of any network).
export function valueAt(p: Point, m: Metric, ssid = ""): number | null {
  const aps = (p.aps || []).filter(a => !ssid || a.ssid === ssid);
  if (m === "signal") return aps.length ? Math.max(...aps.map(a => a.dbm)) : null;
  if (m === "down") return p.down == null ? null : p.down / 1e6;
  if (m === "up") return p.up == null ? null : p.up / 1e6;
  if (m === "count") return (p.aps || []).filter(a => (!ssid || a.ssid === ssid) && a.dbm >= -75).length;
  if (m === "overlap") { const best = aps.slice().sort((a, b) => b.dbm - a.dbm)[0]; if (!best) return null;
    return (p.aps || []).filter(a => a.bssid !== best.bssid && a.band === best.band && Math.abs(a.channel - best.channel) < (best.band === "2.4 GHz" ? 5 : 1) && a.dbm >= -85).length; }
  return null;
}
// 0 (bad, red) … 1 (good, green) for each metric's usual good and bad values.
export function goodness(v: number, m: Metric) {
  const [bad, good] = m === "signal" ? [-85, -45] : m === "down" ? [5, 300] : m === "up" ? [2, 150] : m === "count" ? [0, 3] : [4, 0];
  return Math.max(0, Math.min(1, (v - bad) / (good - bad)));
}
export const LEGEND: Record<Metric, [string, string]> = { signal: ["Weak (−85 dBm)", "Strong (−45 dBm)"], down: ["Under 5 Mbit/s", "300+ Mbit/s"], up: ["Under 2 Mbit/s", "150+ Mbit/s"], count: ["0 access points", "3 or more"], overlap: ["4+ on the same channel", "A clean channel"] };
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
  const rows = [["Point", "Where", "Time", "Network", "BSSID", "Band", "Channel", "Signal dBm", "Download Mbit/s", "Upload Mbit/s", "Ping ms", "Jitter ms"]];
  points.forEach((p, i) => { const best = new Map<string, Ap>(); for (const a of p.aps || []) { const b = best.get(a.ssid); if (!b || a.dbm > b.dbm) best.set(a.ssid, a); }
    const list = [...best.values()].sort((a, b) => b.dbm - a.dbm); if (!list.length) list.push({ ssid: "", bssid: "", dbm: NaN, channel: 0, band: "", signal: 0, radio: "", auth: "", enc: "" });
    for (const a of list) rows.push([String(i + 1), p.label || "", p.at, a.ssid, a.bssid, a.band, a.channel ? String(a.channel) : "", isNaN(a.dbm) ? "" : String(a.dbm),
      p.down == null ? "" : (p.down / 1e6).toFixed(1), p.up == null ? "" : (p.up / 1e6).toFixed(1), p.ping == null ? "" : String(p.ping), p.jitter == null ? "" : String(p.jitter)]); });
  return rows.map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\r\n");
}
