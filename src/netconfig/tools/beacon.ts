// NetConfig › Wi-Fi beacon details (roadmap Must 19, 21 Dec 2026): what each access point says about itself in its
// beacon, decoded from the raw information elements (IEs): the Wi-Fi generation and channel width, WPA2/WPA3 and
// protected management frames (PMF), fast roaming (802.11k neighbour reports, 802.11v BSS transition, 802.11r fast
// transition), BSS colour, channel load (BSS Load), and for Wi-Fi 7 the multi-link (MLO) view: every link of the access
// point's MLD, with its band, channel and BSSID.
// The raw elements come from the computer's own Wi-Fi interface (Windows WlanGetNetworkBssList, macOS CoreWLAN,
// Linux wpa_supplicant: electron/nettools.js › wifiBeacons), from a capture file (.pcap / .pcapng with 802.11 frames,
// e.g. a Mac monitor-mode capture), or from hex pasted from Wireshark. Pure functions, shared by the screen and tests.

export type Element = { id: number; ext?: number; name: string; len: number; hex: string };
export type MloLink = { linkId: number; bssid: string; band: string; channel: number | null; opClass: number | null; self: boolean; from: string };
export type Beacon = {
  bssid: string; ssid: string; dbm: number | null; channel: number | null; band: string; freqMHz: number | null; width: number | null;
  standard: string; gen: string; streams: number | null;
  security: string; akms: string[]; pairwise: string[]; group: string; pmf: "Required" | "Capable" | "Off" | "";
  k: boolean; kNeighbor: boolean; kBeacon: boolean; v: boolean; r: boolean; mdid: string; ftOverDs: boolean;
  bssColor: number | null; bssColorOff: boolean; stations: number | null; utilization: number | null; country: string; dtim: number | null; beaconMs: number | null;
  twt: boolean; hotspot20: boolean; wmm: boolean; vendors: string[];
  mlo: null | { mldMac: string; linkId: number | null; maxLinks: number | null; mldId: number | null; links: MloLink[] };
  rnr: { bssid: string; band: string; channel: number; opClass: number; mld: { id: number; linkId: number } | null; sameSsid: boolean; colocated: boolean }[];
  elements: Element[];
};

const hx = (b: Uint8Array, s = 0, e = b.length) => Array.from(b.subarray(s, e), (x) => x.toString(16).padStart(2, "0")).join("");
const mac = (b: Uint8Array, s: number) => s + 6 <= b.length ? Array.from(b.subarray(s, s + 6), (x) => x.toString(16).padStart(2, "0")).join(":") : "";
const u16 = (b: Uint8Array, s: number) => s + 2 <= b.length ? b[s] | (b[s + 1] << 8) : 0;
const u32 = (b: Uint8Array, s: number) => s + 4 <= b.length ? (b[s] | (b[s + 1] << 8) | (b[s + 2] << 16) | (b[s + 3] << 24)) >>> 0 : 0;
const bit = (b: Uint8Array, n: number) => (n >> 3) < b.length && !!(b[n >> 3] & (1 << (n & 7)));

export function fromHex(t: string): Uint8Array {
  const h = String(t || "").replace(/0x/gi, "").replace(/[^0-9a-f]/gi, "");
  const out = new Uint8Array(h.length >> 1); for (let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16); return out;
}
export function fromBase64(t: string): Uint8Array {
  const s = atob(String(t || "").replace(/\s+/g, "")), out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out;
}

// Element names (IEEE 802.11-2020 and 802.11be). ext: the Element ID Extension of element 255.
const NAMES: Record<number, string> = { 0: "SSID", 1: "Supported rates", 3: "DS parameter set", 5: "TIM", 7: "Country", 11: "BSS Load", 32: "Power constraint", 35: "TPC report",
  42: "ERP", 45: "HT capabilities", 48: "RSN", 50: "Extended supported rates", 54: "Mobility domain (802.11r)", 59: "Supported operating classes", 61: "HT operation", 70: "RM enabled capabilities (802.11k)",
  71: "Multiple BSSID", 74: "Overlapping BSS scan parameters", 107: "Interworking", 108: "Advertisement protocol", 111: "Roaming consortium", 127: "Extended capabilities", 191: "VHT capabilities", 192: "VHT operation",
  195: "Transmit power envelope", 201: "Reduced neighbor report", 221: "Vendor specific" };
const EXT: Record<number, string> = { 35: "HE capabilities", 36: "HE operation", 38: "MU EDCA parameter set", 39: "Spatial reuse parameter set", 59: "HE 6 GHz band capabilities", 106: "EHT operation", 107: "Multi-link (Wi-Fi 7 MLO)", 108: "EHT capabilities" };
const CIPHER: Record<number, string> = { 1: "WEP-40", 2: "TKIP", 4: "CCMP-128", 5: "WEP-104", 6: "BIP-CMAC-128", 8: "GCMP-128", 9: "GCMP-256", 10: "CCMP-256", 11: "BIP-GMAC-128", 12: "BIP-GMAC-256", 13: "BIP-CMAC-256" };
const AKM: Record<number, string> = { 1: "802.1X", 2: "PSK", 3: "FT-802.1X", 4: "FT-PSK", 5: "802.1X-SHA256", 6: "PSK-SHA256", 8: "SAE", 9: "FT-SAE", 11: "802.1X Suite B", 12: "802.1X Suite B 192",
  13: "FT-802.1X-SHA384", 18: "OWE", 19: "FT-PSK-SHA384", 20: "PSK-SHA384", 22: "FILS-SHA256", 24: "SAE-EXT-KEY", 25: "FT-SAE-EXT-KEY" };
const OUIS: Record<string, string> = { "00:50:f2": "Microsoft (WPA/WMM)", "50:6f:9a": "Wi-Fi Alliance", "00:40:96": "Cisco", "00:0b:86": "Aruba (HPE)", "00:13:92": "Ruckus", "00:03:7f": "Qualcomm Atheros",
  "00:10:18": "Broadcom", "8c:fd:f0": "Qualcomm", "00:0c:e7": "MediaTek", "00:0c:43": "Ralink/MediaTek", "00:17:f2": "Apple", "00:90:4c": "Broadcom (Epigram)", "00:1d:0f": "TP-Link", "00:26:86": "Quantenna", "f4:f5:e8": "Google", "00:a0:40": "Apple", "18:fe:34": "Espressif", "00:15:6d": "Ubiquiti", "00:0d:67": "Ericsson", "68:72:51": "Ubiquiti", "00:19:77": "Extreme (Aerohive)", "e8:1c:ba": "Fortinet", "00:1a:1e": "Aruba (HPE)" };

// Operating class (global, IEEE 802.11 Annex E) and channel to band and MHz.
export function opBand(opClass: number) { return opClass >= 131 && opClass <= 137 ? "6 GHz" : opClass >= 115 && opClass <= 130 ? "5 GHz" : opClass >= 81 && opClass <= 84 ? "2.4 GHz" : opClass >= 180 ? "60 GHz" : ""; }
export function chanMHz(ch: number, band: string) { return band === "6 GHz" ? 5950 + 5 * ch : band === "5 GHz" ? 5000 + 5 * ch : band === "2.4 GHz" ? (ch === 14 ? 2484 : 2407 + 5 * ch) : null; }
export function mhzBand(f: number) { return f >= 5925 ? "6 GHz" : f >= 4900 ? "5 GHz" : f >= 2400 && f < 2500 ? "2.4 GHz" : f > 50000 ? "60 GHz" : ""; }
export function mhzChan(f: number) { return f >= 5955 ? (f - 5950) / 5 : f === 5935 ? 2 : f >= 4900 ? (f - 5000) / 5 : f === 2484 ? 14 : f >= 2412 && f < 2500 ? (f - 2407) / 5 : null; }

// The elements, one after another: id (1), length (1), body. A broken tail is ignored.
export function elements(b: Uint8Array): { id: number; ext?: number; body: Uint8Array }[] {
  const out: { id: number; ext?: number; body: Uint8Array }[] = [];
  for (let i = 0; i + 2 <= b.length;) { const id = b[i], len = b[i + 1]; if (i + 2 + len > b.length) break; const body = b.subarray(i + 2, i + 2 + len);
    if (id === 255 && len) out.push({ id, ext: body[0], body: body.subarray(1) }); else out.push({ id, body }); i += 2 + len; }
  return out;
}
const countMcs = (b: Uint8Array, s: number, n = 4) => { let c = 0; for (let i = 0; i < n && s + i < b.length; i++) if (b[s + i]) c++; return c; };
// VHT/HE MCS map (2 bytes, 2 bits per stream, 3 = not supported): the number of spatial streams.
const mcsMapStreams = (m: number) => { let n = 0; for (let i = 0; i < 8; i++) if (((m >> (2 * i)) & 3) !== 3) n = i + 1; return n; };

function rsn(body: Uint8Array) {
  const r = { group: "", pairwise: [] as string[], akms: [] as string[], akmIds: [] as number[], pmf: "Off" as Beacon["pmf"] };
  if (body.length < 6) return r; let i = 2; r.group = CIPHER[body[i + 3]] || `suite ${body[i + 3]}`; i += 4;
  const np = u16(body, i); i += 2; for (let k = 0; k < np && i + 4 <= body.length; k++, i += 4) r.pairwise.push(CIPHER[body[i + 3]] || `suite ${body[i + 3]}`);
  const na = u16(body, i); i += 2; for (let k = 0; k < na && i + 4 <= body.length; k++, i += 4) { const oui = hx(body, i, i + 3); const t = body[i + 3]; r.akmIds.push(oui === "000fac" ? t : 1000 + t); r.akms.push(oui === "000fac" ? AKM[t] || `AKM ${t}` : `${oui}:${t}`); }
  if (i + 2 <= body.length) { const caps = u16(body, i); r.pmf = caps & 0x40 ? "Required" : caps & 0x80 ? "Capable" : "Off"; }
  return r;
}
// WPA2/WPA3 in words, from the AKMs (and the old WPA vendor element).
export function securityOf(akms: number[], wpa1: boolean, privacy: boolean | null): string {
  const has = (...k: number[]) => k.some((x) => akms.includes(x)), ent = has(1, 3, 5, 11, 12, 13, 22);
  if (has(12)) return "WPA3-Enterprise 192-bit";
  if (has(8, 9, 24, 25)) return has(2, 4, 6) ? "WPA2/WPA3-Personal (transition)" : "WPA3-Personal";
  if (has(18)) return "Enhanced Open (OWE)";
  if (ent) return has(5, 13) && !has(1, 3) ? "WPA3-Enterprise" : wpa1 ? "WPA/WPA2-Enterprise" : "WPA2-Enterprise";
  if (has(2, 4, 6)) return wpa1 ? "WPA/WPA2-Personal" : "WPA2-Personal";
  if (wpa1) return "WPA-Personal";
  if (akms.length) return "RSN";
  return privacy ? "WEP" : privacy === false ? "Open" : "Open";
}

// The Basic Multi-Link element (802.11be 9.4.2.312): the MLD address, this link's ID, and per-STA profiles of the other links.
function multiLink(body: Uint8Array) {
  if (body.length < 3) return null; const ctl = u16(body, 0), type = ctl & 7; if (type !== 0) return null;
  const pres = ctl >> 4, cil = body[2]; let i = 3; const ml = { mldMac: mac(body, i), linkId: null as number | null, maxLinks: null as number | null, mldId: null as number | null, profiles: [] as { linkId: number; mac: string }[] }; i += 6;
  if (pres & 1) { ml.linkId = body[i] & 15; i += 1; }
  if (pres & 2) i += 1; if (pres & 4) i += 2; if (pres & 8) i += 2;
  if (pres & 16) { ml.maxLinks = (u16(body, i) & 15) + 1; i += 2; }
  if (pres & 32) { ml.mldId = body[i]; i += 1; }
  for (let j = 2 + cil; j + 2 <= body.length;) { const sid = body[j], sl = body[j + 1], sb = body.subarray(j + 2, j + 2 + sl); j += 2 + sl;
    if (sid !== 0 || sb.length < 2) continue; const sc = u16(sb, 0), lid = sc & 15, hasMac = !!(sc & 0x20);
    ml.profiles.push({ linkId: lid, mac: hasMac && sb.length >= 9 ? mac(sb, 3) : "" }); }
  return ml;
}
// The Reduced Neighbor Report (9.4.2.170): co-located access points, and for Wi-Fi 7 the other links of the same MLD.
function rnrOf(body: Uint8Array): Beacon["rnr"] {
  const out: Beacon["rnr"] = [];
  for (let i = 0; i + 4 <= body.length;) { const h = u16(body, i), count = ((h >> 4) & 15) + 1, L = h >> 8, oc = body[i + 2], ch = body[i + 3]; i += 4;
    for (let k = 0; k < count && i + L <= body.length; k++, i += L) { const t = body.subarray(i, i + L);
      const hasB = L >= 7, hasS = L === 5 || L === 6 || L >= 11, hasP = L === 2 || L === 6 || L === 8 || L === 9 || L >= 12;
      let o = 1; const bssid = hasB ? mac(t, o) : ""; if (hasB) o += 6; if (hasS) o += 4; const params = hasP ? t[o] : 0; if (hasP) o += 1; if (L === 9 || L >= 13) o += 1;
      const mld = L >= 16 && o + 3 <= L ? { id: t[o], linkId: t[o + 1] & 15 } : null;
      out.push({ bssid, band: opBand(oc), channel: ch, opClass: oc, mld, sameSsid: !!(params & 2), colocated: !!(params & 64) }); } }
  return out;
}

// Decodes one beacon (or probe response) body: the information elements. ctx: what the source knows already.
export function decode(ies: Uint8Array, ctx: { bssid?: string; dbm?: number | null; freqMHz?: number | null; beaconMs?: number | null; privacy?: boolean | null } = {}): Beacon {
  const els = elements(ies);
  const b: Beacon = { bssid: (ctx.bssid || "").toLowerCase(), ssid: "", dbm: ctx.dbm ?? null, channel: null, band: "", freqMHz: ctx.freqMHz ?? null, width: null, standard: "", gen: "", streams: null,
    security: "", akms: [], pairwise: [], group: "", pmf: "", k: false, kNeighbor: false, kBeacon: false, v: false, r: false, mdid: "", ftOverDs: false,
    bssColor: null, bssColorOff: false, stations: null, utilization: null, country: "", dtim: null, beaconMs: ctx.beaconMs ?? null, twt: false, hotspot20: false, wmm: false, vendors: [], mlo: null, rnr: [], elements: [] };
  let ht = false, vht = false, he = false, eht = false, wpa1 = false, akmIds: number[] = [], w: Record<string, number | null> = {}, he6: number | null = null, ml: ReturnType<typeof multiLink> = null;
  for (const e of els) { const d = e.body;
    b.elements.push({ id: e.id, ...(e.ext != null ? { ext: e.ext } : {}), name: e.ext != null ? EXT[e.ext] || `Extension ${e.ext}` : NAMES[e.id] || `Element ${e.id}`, len: d.length + (e.ext != null ? 1 : 0), hex: hx(d) });
    if (e.ext != null) {
      if (e.ext === 35) { he = true; if (d.length >= 6 + 11 + 2) b.streams = Math.max(b.streams || 0, mcsMapStreams(u16(d, 17))); if (bit(d, 2)) b.twt = true; }   // HE MAC caps bit 2: TWT responder
      else if (e.ext === 36 && d.length >= 4) { const p = d[0] | (d[1] << 8) | (d[2] << 16), ci = d[3]; b.bssColor = ci & 63; b.bssColorOff = !!(ci & 128); let o = 6;
        if (p & (1 << 14)) o += 3; if (p & (1 << 15)) o += 1;
        if (p & (1 << 17) && o + 5 <= d.length) { const pc = d[o], wc = d[o + 1] & 3; he6 = [20, 40, 80, 160][wc]; if (!b.channel) { b.channel = pc; b.band = "6 GHz"; } } }
      else if (e.ext === 108) eht = true;
      else if (e.ext === 106 && d.length >= 5 && d[0] & 1 && d.length >= 8) w.eht = [20, 40, 80, 160, 320][d[5] & 7] ?? null;
      else if (e.ext === 107) ml = multiLink(d) || ml;
      continue; }
    switch (e.id) {
      case 0: b.ssid = new TextDecoder().decode(d); break;
      case 3: if (d.length) b.channel = d[0]; break;
      case 5: if (d.length >= 2) b.dtim = d[1]; break;
      case 7: if (d.length >= 2) b.country = String.fromCharCode(d[0], d[1]).replace(/[^A-Z]/gi, ""); break;
      case 11: if (d.length >= 3) { b.stations = u16(d, 0); b.utilization = Math.round((d[2] / 255) * 100); } break;
      case 45: ht = true; if (d.length >= 7) b.streams = Math.max(b.streams || 0, countMcs(d, 3)); break;
      case 48: { const r = rsn(d); b.group = r.group; b.pairwise = r.pairwise; b.akms = r.akms; akmIds = r.akmIds; b.pmf = r.pmf; break; }
      case 54: b.r = true; if (d.length >= 3) { b.mdid = hx(d, 0, 2); b.ftOverDs = !!(d[2] & 1); } break;
      case 61: if (d.length >= 2) { if (!b.channel) b.channel = d[0]; const so = d[1] & 3; w.ht = (so === 1 || so === 3) && d[1] & 4 ? 40 : 20; } break;
      case 70: b.k = true; b.kNeighbor = bit(d, 1); b.kBeacon = bit(d, 4) || bit(d, 5) || bit(d, 6); break;
      case 127: if (bit(d, 19)) b.v = true; if (bit(d, 31)) b.hotspot20 = b.hotspot20 || false; break;
      case 191: vht = true; if (d.length >= 6) b.streams = Math.max(b.streams || 0, mcsMapStreams(u16(d, 4))); break;
      case 192: if (d.length >= 3) { const cw = d[0], c0 = d[1], c1 = d[2]; w.vht = cw === 0 ? null : cw === 1 ? (c1 && Math.abs(c1 - c0) === 8 ? 160 : 80) : cw === 2 ? 160 : 160; } break;
      case 201: b.rnr.push(...rnrOf(d)); break;
      case 221: if (d.length >= 4) { const oui = mac(new Uint8Array([...d.subarray(0, 3), 0, 0, 0]), 0).slice(0, 8), t = d[3];
        if (oui === "00:50:f2" && t === 1) { wpa1 = true; } else if (oui === "00:50:f2" && t === 2) b.wmm = true; else if (oui === "50:6f:9a" && t === 0x10) b.hotspot20 = true;
        const n = OUIS[oui] || oui; if (!b.vendors.includes(n)) b.vendors.push(n); } break;
    } }
  // An RSN element only in the old WPA vendor element (WPA1): its AKM in the same layout after the OUI and type.
  if (wpa1 && !akmIds.length) { const v = els.find((e) => e.id === 221 && hx(e.body, 0, 4) === "0050f201"); if (v) { const r = rsn(v.body.subarray(4)); akmIds = r.akmIds; b.akms = r.akms; b.pairwise = r.pairwise; b.group = r.group; b.pmf = ""; } }
  if (akmIds.some((a) => [3, 4, 9, 13, 19, 25].includes(a))) b.r = true;
  b.security = securityOf(akmIds, wpa1, ctx.privacy ?? null);
  if (!b.akms.length && !wpa1) b.pmf = "";
  if (b.freqMHz) { b.band = mhzBand(b.freqMHz); const c = mhzChan(b.freqMHz); if (c != null) b.channel = c; }
  if (!b.band && b.channel) b.band = he6 ? "6 GHz" : b.channel <= 14 ? "2.4 GHz" : "5 GHz";
  if (!b.freqMHz && b.channel && b.band) b.freqMHz = chanMHz(b.channel, b.band);
  b.width = w.eht ?? he6 ?? w.vht ?? w.ht ?? (ht || vht || he ? 20 : b.channel ? 20 : null);
  [b.standard, b.gen] = eht ? ["802.11be", "Wi-Fi 7"] : he ? ["802.11ax", b.band === "6 GHz" ? "Wi-Fi 6E" : "Wi-Fi 6"] : vht ? ["802.11ac", "Wi-Fi 5"] : ht ? ["802.11n", "Wi-Fi 4"] : b.band === "5 GHz" ? ["802.11a", "Legacy"] : ["802.11b/g", "Legacy"];
  if (ml) { const links: MloLink[] = [{ linkId: ml.linkId ?? -1, bssid: b.bssid, band: b.band, channel: b.channel, opClass: null, self: true, from: "this beacon" }];
    for (const n of b.rnr) if (n.mld && (ml.mldId == null ? n.mld.id === 0 : n.mld.id === ml.mldId || n.mld.id === 0) && !links.some((l) => l.linkId === n.mld!.linkId))
      links.push({ linkId: n.mld.linkId, bssid: n.bssid, band: n.band, channel: n.channel, opClass: n.opClass, self: false, from: "reduced neighbor report" });
    for (const p of ml.profiles) { const l = links.find((x) => x.linkId === p.linkId); if (l) { if (!l.bssid && p.mac) l.bssid = p.mac; } else links.push({ linkId: p.linkId, bssid: p.mac, band: "", channel: null, opClass: null, self: false, from: "multi-link profile" }); }
    links.sort((x, y) => x.linkId - y.linkId);
    b.mlo = { mldMac: ml.mldMac, linkId: ml.linkId, maxLinks: ml.maxLinks, mldId: ml.mldId, links }; }
  return b;
}

// Roaming in one line: "k v r", the ones the access point offers.
export const roamText = (b: Beacon) => [b.k && "k", b.v && "v", b.r && "r"].filter(Boolean).join(" ") || "none";
// What to look at, in words, for one access point.
export function findings(b: Beacon): string[] {
  const t: string[] = [];
  if (b.security === "Open") t.push("Open network: anyone nearby can read the traffic. Use WPA3, or Enhanced Open (OWE) for guests.");
  if (/WEP|^WPA-|TKIP/.test(b.security + " " + b.pairwise.join(" "))) t.push("WEP, WPA or TKIP is broken. Switch to WPA2 (AES/CCMP) or WPA3.");
  if (/WPA2-Personal|WPA2-Enterprise/.test(b.security) && b.pmf === "Off") t.push("Protected management frames (PMF, 802.11w) are off: clients can be kicked off with forged deauthentication frames. Set PMF to optional or required.");
  if (/WPA3/.test(b.security) && !/transition/.test(b.security) && b.pmf !== "Required") t.push("WPA3 needs PMF required; this access point only offers it.");
  if (b.utilization != null && b.utilization >= 60) t.push(`The channel is busy: ${b.utilization}% airtime used. Move to a quieter channel or narrow the width.`);
  if (b.stations != null && b.stations >= 40) t.push(`${b.stations} clients on one radio: add an access point or steer clients to 5/6 GHz.`);
  if (b.r && !b.k) t.push("Fast transition (802.11r) without 802.11k: clients roam fast but choose the next access point blind.");
  if (b.band === "2.4 GHz" && b.width === 40) t.push("40 MHz on 2.4 GHz overlaps two of the three clean channels. Use 20 MHz.");
  if (b.mlo && b.mlo.links.length === 1) t.push("Wi-Fi 7 multi-link is advertised with a single link: the other bands are not offered as links.");
  return t;
}

// ---------- capture files (.pcap and .pcapng with 802.11 frames) ----------
// Beacons (subtype 8) and probe responses (5); radiotap (link type 127) gives the signal and frequency, plain 802.11
// (105) does not. The newest frame per BSSID is kept; signal is the last heard.
export function fromCapture(buf: ArrayBuffer | Uint8Array): { beacons: Beacon[]; frames: number; err?: string } {
  const a = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(a.buffer, a.byteOffset, a.byteLength), out = new Map<string, Beacon>(); let frames = 0;
  const frame = (lt: number, f: Uint8Array) => { let dbm: number | null = null, freq: number | null = null, fcs = false, p = f;
    if (lt === 127) { if (f.length < 8) return; const rl = u16(f, 2); let present = u32(f, 4), o = 8, words = [present]; while (present & 0x80000000 && o + 4 <= f.length) { present = u32(f, o); words.push(present); o += 4; }
      const al = (n: number) => { o = Math.ceil(o / n) * n; }; const p0 = words[0];
      if (p0 & 1) { al(8); o += 8; } if (p0 & 2) { if (f[o] & 0x10) fcs = true; o += 1; } if (p0 & 4) o += 1; if (p0 & 8) { al(2); freq = u16(f, o); o += 4; } if (p0 & 16) { al(2); o += 2; }
      if (p0 & 32 && o < rl) dbm = (f[o] << 24) >> 24; p = f.subarray(rl); }
    else if (lt !== 105) return;
    if (fcs) p = p.subarray(0, p.length - 4);
    if (p.length < 36) return; const fc = p[0], type = (fc >> 2) & 3, sub = fc >> 4; if (type !== 0 || (sub !== 8 && sub !== 5)) return;
    frames++; const bssid = mac(p, 16), bi = u16(p, 32), cap = u16(p, 34), bc = decode(p.subarray(36), { bssid, dbm, freqMHz: freq || null, beaconMs: Math.round(bi * 1.024), privacy: !!(cap & 16) });
    const old = out.get(bssid); if (!old || sub === 8 || !old.elements.length) out.set(bssid, bc); };
  if (a.length < 24) return { beacons: [], frames, err: "That file is too short to be a capture." };
  const m = dv.getUint32(0, false);
  if (m === 0xa1b2c3d4 || m === 0xd4c3b2a1 || m === 0xa1b23c4d || m === 0x4d3cb2a1) { const le = m === 0xd4c3b2a1 || m === 0x4d3cb2a1, lt = dv.getUint32(20, le);
    for (let o = 24; o + 16 <= a.length;) { const n = dv.getUint32(o + 8, le); if (o + 16 + n > a.length) break; frame(lt, a.subarray(o + 16, o + 16 + n)); o += 16 + n; } }
  else if (m === 0x0a0d0d0a) { let le = true; const lts: number[] = [];
    for (let o = 0; o + 12 <= a.length;) { const bt = dv.getUint32(o, le); if (bt === 0x0a0d0d0a) { le = dv.getUint32(o + 8, true) === 0x1a2b3c4d; lts.length = 0; }
      const bl = dv.getUint32(o + 4, le); if (bl < 12 || o + bl > a.length) break;
      if (bt === 1) lts.push(dv.getUint16(o + 8, le));
      else if (bt === 6) { const iface = dv.getUint32(o + 8, le), cl = dv.getUint32(o + 20, le); frame(lts[iface] ?? 0, a.subarray(o + 28, o + 28 + cl)); }
      else if (bt === 3) { const pl = dv.getUint32(o + 8, le); frame(lts[0] ?? 0, a.subarray(o + 12, o + 12 + pl)); }
      o += bl; } }
  else return { beacons: [], frames, err: "That file isn't a .pcap or .pcapng capture." };
  const beacons = [...out.values()];
  return beacons.length ? { beacons, frames } : { beacons, frames, err: "No beacons in that capture. Capture the Wi-Fi frames themselves (monitor mode), not the network traffic." };
}

// ---------- what the desktop app reads (electron/nettools.js › wifiBeacons) ----------
// { os, list: [{ bssid, rssi, freq (MHz), ie (hex) or ie64 (base64), cap }] }
export function fromDesktop(r: { list?: { bssid?: string; rssi?: number; freq?: number; ie?: string; ie64?: string; cap?: number; bi?: number }[] }): Beacon[] {
  return (r.list || []).filter((x) => x.ie || x.ie64).map((x) => decode(x.ie64 ? fromBase64(x.ie64) : fromHex(x.ie || ""), { bssid: x.bssid, dbm: x.rssi ?? null, freqMHz: x.freq || null, beaconMs: x.bi ? Math.round(x.bi * 1.024) : null, privacy: x.cap != null ? !!(x.cap & 16) : null }));
}
// wpa_cli bss RANGE=ALL (Linux): blocks of key=value lines, one block per BSS starting with id=.
export function parseWpaCli(text: string) {
  const list: { bssid?: string; rssi?: number; freq?: number; ie?: string; cap?: number; bi?: number }[] = []; let cur: any = null;
  for (const line of String(text || "").split(/\r?\n/)) { const m = line.match(/^(\w+)=(.*)$/); if (!m) continue;
    if (m[1] === "id") { cur = {}; list.push(cur); continue; } if (!cur) continue;
    if (m[1] === "bssid") cur.bssid = m[2]; else if (m[1] === "freq") cur.freq = +m[2]; else if (m[1] === "level") cur.rssi = +m[2]; else if (m[1] === "ie") cur.ie = m[2]; else if (m[1] === "beacon_int") cur.bi = +m[2]; else if (m[1] === "capabilities") cur.cap = parseInt(m[2], 16); }
  return list;
}

export function beaconCsv(list: Beacon[]) {
  const rows = [["SSID", "BSSID", "Band", "Channel", "Width MHz", "Wi-Fi", "Signal dBm", "Security", "PMF", "802.11k", "802.11v", "802.11r", "BSS colour", "Channel use %", "Clients", "MLO links", "MLD address", "Country"]];
  for (const b of list) rows.push([b.ssid, b.bssid, b.band, b.channel == null ? "" : String(b.channel), b.width == null ? "" : String(b.width), b.gen, b.dbm == null ? "" : String(b.dbm), b.security, b.pmf, b.k ? "yes" : "no", b.v ? "yes" : "no", b.r ? "yes" : "no",
    b.bssColor == null ? "" : String(b.bssColor), b.utilization == null ? "" : String(b.utilization), b.stations == null ? "" : String(b.stations), b.mlo ? b.mlo.links.map((l) => `${l.band} ch${l.channel ?? "?"} ${l.bssid}`).join("; ") : "", b.mlo ? b.mlo.mldMac : "", b.country]);
  return rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\r\n");
}
