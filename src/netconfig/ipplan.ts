// NetConfig › IP plan and IP Scanner helpers (roadmap Must 10, 11 and 12, 21 Dec 2026): subnet use, overlapping
// subnets, the next free block of a size, CSV and JSON import and export, the IP plan checked against a scan, and what
// changed between two scans (joined, left, MAC changed, duplicate IP). No screens here, so the scheduler and alert hub
// can use the same functions for scans that run in the background.
import { ipInt, intIp } from "../netcraft/net";
import { subnet } from "./nc";

const ipNum = (ip) => { const n = ipInt(ip); return n == null ? -1 : n; };
const normMac = (m) => { const s = String(m || "").toLowerCase().replace(/[^0-9a-f]/g, ""); return s.length === 12 ? s.match(/../g).join(":") : ""; };
export { normMac };

// ---------- subnets ----------
// How full a subnet is: addresses in the plan, and (when a scan is given) addresses that answered.
export function utilization(cidr, planIps, seenIps = null) {
  const s = subnet(cidr); if (!s) return null;
  const inside = (ip) => { const n = ipNum(ip); return n >= s.netInt && n <= s.bcInt; };
  const used = new Set((planIps || []).filter(inside)).size, seen = seenIps ? new Set(seenIps.filter(inside)).size : null;
  const pct = Math.min(100, Math.round(100 * used / Math.max(1, s.hosts)));
  return { used, seen, total: s.hosts, pct, level: pct >= 90 ? "full" : pct >= 75 ? "high" : "ok" };
}
// Every pair of subnets in the plan whose ranges share addresses (one inside the other, or the same range twice).
export function overlaps(prefixes) {
  const L = (prefixes || []).map(p => ({ p, s: subnet(p.cidr) })).filter(x => x.s).sort((a, b) => a.s.netInt - b.s.netInt || a.s.prefix - b.s.prefix);
  const out = [];
  const vrf = (p) => String(p.vrf || "").trim().toLowerCase();   // the same range in two VRFs is allowed
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length && L[j].s.netInt <= L[i].s.bcInt; j++) if (vrf(L[i].p) === vrf(L[j].p))
    out.push({ a: L[i].p, b: L[j].p, same: L[i].s.cidr === L[j].s.cidr, inside: L[j].s.bcInt <= L[i].s.bcInt });
  return out;
}
// The first block of /bits inside `within` that overlaps no subnet of the plan (phpIPAM's "first free subnet").
export function nextFreeBlock(within, bits, prefixes) {
  const w = subnet(within), b = Number(String(bits).replace("/", ""));
  if (!w) return { err: "Type the range to look in, like 10.0.0.0/8." };
  if (!(b >= w.prefix && b <= 32)) return { err: `The size must be /${w.prefix} to /32 inside ${w.cidr}.` };
  const size = 2 ** (32 - b), taken = (prefixes || []).map(p => subnet(p.cidr)).filter(Boolean).map(s => [s.netInt, s.bcInt]).sort((x, y) => x[0] - y[0]);
  for (let at = w.netInt; at + size - 1 <= w.bcInt;) {
    const end = at + size - 1, hit = taken.find(([lo, hi]) => lo <= end && hi >= at);
    if (!hit) return { cidr: `${intIp(at)}/${b}`, ...subnet(`${intIp(at)}/${b}`) };
    at = Math.ceil((hit[1] + 1) / size) * size;
  }
  return { err: `No free /${b} is left in ${w.cidr}.` };
}

// ---------- CSV and JSON ----------
const cell = (x) => { const s = String(x ?? ""); return /[",\r\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const CSV_HEAD = ["Type", "Address", "Name", "VLAN", "Gateway", "MAC", "Description", "VRF", "DHCP start", "DHCP end", "IPv6"];
export function planToCsv(vlans, prefixes, ips) {
  const rows = [CSV_HEAD];
  for (const v of [...(vlans || [])].sort((a, b) => a.vid - b.vid)) rows.push(["vlan", "", v.name || "", v.vid, "", "", v.note || ""]);
  for (const p of [...(prefixes || [])].sort((a, b) => ipNum(String(a.cidr).split("/")[0]) - ipNum(String(b.cidr).split("/")[0]))) rows.push(["subnet", p.cidr, p.name || "", p.vlan ?? "", p.gateway || "", "", p.note || "", p.vrf || "", p.dhcpStart || "", p.dhcpEnd || "", p.ipv6 || ""]);
  for (const i of [...(ips || [])].sort((a, b) => ipNum(a.ip) - ipNum(b.ip))) rows.push(["ip", i.ip, i.name || "", "", "", i.mac || "", i.note || "", i.vrf || ""]);
  return rows.map(r => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
export const planToJson = (vlans, prefixes, ips) => JSON.stringify({ format: "netconfig-ip-plan", version: 1, exported: new Date().toISOString(),
  vlans: (vlans || []).map(v => ({ vid: v.vid, name: v.name || "" })), subnets: (prefixes || []).map(p => ({ cidr: p.cidr, name: p.name || "", vlan: p.vlan ?? null, gateway: p.gateway || "", vrf: p.vrf || "", dhcpStart: p.dhcpStart || "", dhcpEnd: p.dhcpEnd || "", ipv6: p.ipv6 || "", note: p.note || "" })),
  addresses: (ips || []).map(i => ({ ip: i.ip, name: i.name || "", mac: i.mac || "", note: i.note || "" })) }, null, 2);

export function parseCsv(text) {   // RFC 4180: quoted cells, "" for a quote, commas, semicolons or tabs between cells
  const t = String(text || "").replace(/^\uFEFF/, ""), first = t.split(/\r?\n/)[0] || "";
  const sep = (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? "\t" : (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ";" : ",";
  const rows = []; let row = [], v = "", q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { v += '"'; i++; } else q = false; } else v += c; continue; }
    if (c === '"') q = true; else if (c === sep) { row.push(v); v = ""; } else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(v); rows.push(row); row = []; v = ""; } else v += c; }
  if (v !== "" || row.length) { row.push(v); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim()));
}
// Reads NetConfig's own CSV, and the exports of phpIPAM and NetBox (Prefix / IP Address / Hostname / DNS name /
// MAC Address / Description / VLAN columns), or the JSON this app exports. Answers what to add; nothing is saved here.
const COLS = { type: /^(type|kind|object)$/, addr: /^(address|ip ?address|ip|prefix|subnet|network|cidr)$/, mask: /^(mask|netmask|subnet ?mask)$/, name: /^(name|hostname|host ?name|dns ?name|description of host)$/,
  vlan: /^(vlan|vlan ?id|vid|vlan number)$/, gw: /^(gateway|gw|default ?gateway)$/, mac: /^(mac|mac ?address)$/, desc: /^(description|note|notes|comment)$/,
  vrf: /^(vrf|vrf name)$/, ds: /^(dhcp ?start|dhcp from|pool start)$/, de: /^(dhcp ?end|dhcp to|pool end)$/, v6: /^(ipv6|ipv6 prefix|v6)$/ };
export function importPlan(text) {
  const out = { vlans: [], prefixes: [], ips: [], errors: [] }, s = String(text || "").trim();
  if (s.startsWith("{")) { try { const j = JSON.parse(s);
    for (const v of j.vlans || []) if (+v.vid >= 1 && +v.vid <= 4094) out.vlans.push({ vid: +v.vid, name: String(v.name || "") });
    for (const p of j.subnets || []) { const x = subnet(p.cidr); if (x && String(p.cidr).includes("/")) out.prefixes.push(extras({ cidr: x.cidr, name: String(p.name || ""), vlan: p.vlan == null || p.vlan === "" ? null : +p.vlan, gateway: p.gateway || x.first }, p.vrf, p.dhcpStart, p.dhcpEnd, p.ipv6, p.note)); else out.errors.push(`Not a subnet: ${p.cidr}`); }
    for (const i of j.addresses || []) { if (ipInt(i.ip) != null) out.ips.push(extras({ ip: i.ip, name: String(i.name || ""), mac: normMac(i.mac) }, "", "", "", "", i.note)); else out.errors.push(`Not an address: ${i.ip}`); }
    return out; } catch (e) { out.errors.push("The JSON file could not be read."); return out; } }
  const rows = parseCsv(s); if (!rows.length) return out;
  const head = rows[0].map(h => String(h).trim().toLowerCase().replace(/[_-]+/g, " ")), at = {};
  for (const [k, re] of Object.entries(COLS)) { const i = head.findIndex(h => (re as RegExp).test(h)); if (i >= 0) at[k] = i; }
  if (at["name"] === undefined && at["desc"] !== undefined) { at["name"] = at["desc"]; delete at["desc"]; }
  const hasHead = at["addr"] !== undefined || at["type"] !== undefined, body = hasHead ? rows.slice(1) : rows;
  if (!hasHead) Object.assign(at, { addr: 0, name: 1 });
  const get = (r, k) => at[k] === undefined ? "" : String(r[at[k]] ?? "").trim();
  body.forEach((r, n) => { const line = n + (hasHead ? 2 : 1), type = get(r, "type").toLowerCase(), name = get(r, "name"), desc = get(r, "desc"), vl = get(r, "vlan").replace(/^vlan\s*/i, "");
    let addr = get(r, "addr").replace(/\s+/g, ""); const mask = get(r, "mask");
    if (type === "vlan") { const vid = +vl; if (vid >= 1 && vid <= 4094) out.vlans.push({ vid, name }); else out.errors.push(`Line ${line}: VLAN ID must be 1 to 4094.`); return; }
    if (!addr) { if (type) out.errors.push(`Line ${line}: no address.`); return; }
    if (mask && !addr.includes("/")) addr = `${addr} ${mask}`;
    const isNet = type ? /subnet|prefix|network/.test(type) : addr.includes("/") && !/\/32$/.test(addr) || /\s/.test(addr);
    if (isNet) { const x = subnet(addr); if (!x) { out.errors.push(`Line ${line}: "${addr}" is not a subnet.`); return; }
      out.prefixes.push(extras({ cidr: x.cidr, name: name || desc, vlan: vl && +vl >= 1 && +vl <= 4094 ? +vl : null, gateway: ipInt(get(r, "gw")) != null ? get(r, "gw") : x.first }, get(r, "vrf"), get(r, "ds"), get(r, "de"), get(r, "v6"), name && desc !== name ? desc : "")); return; }
    const ip = addr.replace(/\/\d+$/, ""); if (ipInt(ip) == null) { out.errors.push(`Line ${line}: "${addr}" is not an IPv4 address.`); return; }
    out.ips.push(extras({ ip, name: name || desc, mac: normMac(get(r, "mac")) }, get(r, "vrf"), "", "", "", name && desc !== name ? desc : "")); });
  return out;
}
// The optional fields, kept only when they are given (and valid).
function extras(o, vrf, ds, de, v6, note) {
  if (vrf) o.vrf = String(vrf).slice(0, 40); if (ipInt(ds) != null && ipInt(de) != null) { o.dhcpStart = ds; o.dhcpEnd = de; }
  if (v6 && parse6(v6)) o.ipv6 = String(v6).trim(); if (note) o.note = String(note).slice(0, 500); return o; }
// What an import would add next to what is already in the plan (an address, subnet or VLAN that exists is left alone).
export function importPreview(parsed, vlans, prefixes, ips) {
  const V = new Set((vlans || []).map(v => +v.vid)), P = new Set((prefixes || []).map(p => (subnet(p.cidr) || {}).cidr)), I = new Set((ips || []).map(i => i.ip));
  const uniq = (list, key) => { const seen = new Set(); return list.filter(x => { const k = key(x); if (seen.has(k)) return false; seen.add(k); return true; }); };
  const nv = uniq(parsed.vlans.filter(v => !V.has(v.vid)), v => v.vid), np = uniq(parsed.prefixes.filter(p => !P.has(p.cidr)), p => p.cidr), ni = uniq(parsed.ips.filter(i => !I.has(i.ip)), i => i.ip);
  // A subnet's VLAN that the plan doesn't have yet is added too, named after the subnet.
  for (const p of np) if (p.vlan && !V.has(p.vlan) && !nv.some(v => v.vid === p.vlan)) nv.push({ vid: p.vlan, name: p.name || `VLAN ${p.vlan}` });
  return { vlans: nv, prefixes: np, ips: ni, skipped: parsed.vlans.length + parsed.prefixes.length + parsed.ips.length - (nv.length + np.length + ni.length) + nv.filter(v => !parsed.vlans.some(x => x.vid === v.vid)).length, errors: parsed.errors };
}

// ---------- the plan against a scan ----------
// rows: what the scan found ({ ip, mac, host… }). Answers each mismatch the way phpIPAM's scan agent and NetBox's
// reconciliation list them.
export function reconcile(prefixes, ips, rows) {
  const plan = new Map<string, any>((ips || []).filter(i => i.ip).map(i => [i.ip, i])), seen = new Map<string, any>((rows || []).filter(r => r.ip).map(r => [r.ip, r]));
  const inSome = (ip) => (prefixes || []).some(p => { const s = subnet(p.cidr), n = ipNum(ip); return s && n >= s.netInt && n <= s.bcInt; });
  const scanned = (ip) => !(prefixes || []).length || inSome(ip);
  const out = { matched: [], notInPlan: [], notSeen: [], macDiffers: [], outside: [] };
  for (const [ip, r] of seen) { const x = plan.get(ip);
    if (!inSome(ip) && (prefixes || []).length) out.outside.push(r);
    if (!x) { out.notInPlan.push(r); continue; }
    const a = normMac(x.mac), b = normMac(r.mac);
    if (a && b && a !== b) out.macDiffers.push({ ip, name: x.name || "", plan: a, scan: b }); else out.matched.push({ ...r, name: x.name || "" }); }
  for (const [ip, x] of plan) if (!seen.has(ip) && scanned(ip)) out.notSeen.push(x);
  const by = (a, b) => ipNum(a.ip) - ipNum(b.ip); for (const k of Object.keys(out)) out[k].sort(by);
  return out;
}

// ---------- scan history and what changed ----------
// A saved scan keeps only what is needed to compare: address, MAC, name and maker.
export const slimScan = (rows) => (rows || []).filter(r => r.ip || r.mac).map(r => ({ ip: r.ip || "", mac: normMac(r.mac), host: r.host || r.upnp || "", vendor: r.vendor || "" }));
export function diffScans(prev, cur) {
  const first = (list) => { const m = new Map<string, any>(); for (const r of list || []) if (r.ip && !m.has(r.ip)) m.set(r.ip, r); return m; };   // a duplicate IP counts once, by its first MAC
  const P = first(prev), C = first(cur);
  const macAt = new Map<string, string>((prev || []).filter(r => r.mac).map(r => [normMac(r.mac), r.ip]));
  const out = { joined: [], left: [], macChanged: [], moved: [] };
  for (const [ip, r] of C) { const o = P.get(ip);
    if (!o) { const was = r.mac && macAt.get(normMac(r.mac)); if (was && was !== ip && !C.has(was)) out.moved.push({ ...r, from: was }); else out.joined.push(r); continue; }
    if (o.mac && r.mac && normMac(o.mac) !== normMac(r.mac)) out.macChanged.push({ ...r, was: normMac(o.mac) }); }
  for (const [ip, o] of P) if (!C.has(ip) && !out.moved.some(m => m.from === ip)) out.left.push(o);
  const by = (a, b) => ipNum(a.ip) - ipNum(b.ip); for (const k of Object.keys(out)) out[k].sort(by);
  return out;
}
// One address answered by two or more MAC addresses (an address conflict), from the scan's own rows.
export function duplicates(rows) {
  const m = new Map();
  for (const r of rows || []) { const mac = normMac(r.mac); if (!r.ip || !mac) continue; if (!m.has(r.ip)) m.set(r.ip, new Set()); m.get(r.ip).add(mac); }
  return [...m].filter(([, s]) => s.size > 1).map(([ip, s]) => ({ ip, macs: [...s] })).sort((a, b) => ipNum(a.ip) - ipNum(b.ip));
}
const who = (r) => `${r.ip}${r.host ? ` (${r.host})` : r.vendor ? ` (${r.vendor})` : ""}`;
// The alert, in words: a title and one line per change. Nothing changed: null.
export function alertText(d, where = "") {
  const n = d.joined.length + d.left.length + d.macChanged.length + d.moved.length; if (!n) return null;
  const part = [d.joined.length && `${d.joined.length} joined`, d.left.length && `${d.left.length} left`, d.macChanged.length && `${d.macChanged.length} MAC changed`, d.moved.length && `${d.moved.length} moved`].filter(Boolean).join(", ");
  const lines = [...d.joined.map(r => `Joined: ${who(r)}${r.mac ? ` ${r.mac}` : ""}`), ...d.left.map(r => `Left: ${who(r)}`),
    ...d.macChanged.map(r => `MAC changed: ${r.ip} was ${r.was}, now ${normMac(r.mac)}`), ...d.moved.map(r => `Moved: ${r.mac} from ${r.from} to ${r.ip}`)];
  return { title: `Network changes${where ? ` on ${where}` : ""}: ${part}`, lines, count: n };
}

// Scan history: the last 30 scans for each network (site), kept on this computer.
const HKEY = (hotel) => `netconfig.scanHistory.${hotel}`;
export function loadHistory(hotel) { try { const v = JSON.parse(localStorage.getItem(HKEY(hotel)) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
export function saveScan(hotel, rows, from, keep = 30) {
  const h = loadHistory(hotel), entry = { at: new Date().toISOString(), from: String(from || ""), rows: slimScan(rows) };
  const next = [entry, ...h].slice(0, keep); try { localStorage.setItem(HKEY(hotel), JSON.stringify(next)); } catch (e) { try { localStorage.setItem(HKEY(hotel), JSON.stringify(next.slice(0, 5))); } catch (e2) {} }
  scanChanged(); return next;
}
export const clearHistory = (hotel) => { try { localStorage.removeItem(HKEY(hotel)); } catch (e) {} scanChanged(); };
// The IP plan listens for this to show the newest scan against the plan.
export const SCAN_EVENT = "netconfig:scan";
const scanChanged = () => { try { window.dispatchEvent(new Event(SCAN_EVENT)); } catch (e) {} };

// ---------- known devices, unknown (rogue) devices and last seen (report Should 33) ----------
// Known: every MAC in the IP plan or Devices, plus those marked known in the scanner (kept on this computer).
const KKEY = (hotel) => `netconfig.knownMacs.${hotel}`;
export function loadKnown(hotel): string[] { try { const v = JSON.parse(localStorage.getItem(KKEY(hotel)) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
export function markKnown(hotel, macs, known = true) {
  const set = new Set(loadKnown(hotel)); for (const m of macs) { const x = normMac(m); if (!x) continue; if (known) set.add(x); else set.delete(x); }
  try { localStorage.setItem(KKEY(hotel), JSON.stringify([...set])); } catch (e) {} return [...set];
}
export const knownSet = (hotel, ips, devices) => new Set([...loadKnown(hotel), ...(ips || []).map(i => normMac(i.mac)), ...(devices || []).map(d => normMac(d.mac))].filter(Boolean));
// When each address and each MAC was first and last seen, over the kept scans (newest first, as kept).
export function seenTimes(history) {
  const ip = new Map(), mac = new Map();
  for (const h of [...(history || [])].reverse()) for (const r of h.rows || []) {
    for (const [m, k] of [[ip, r.ip], [mac, normMac(r.mac)]] as any) { if (!k) continue; const o = m.get(k) || { first: h.at, last: h.at, count: 0 }; o.last = h.at; o.count++; m.set(k, o); } }
  return { ip, mac };
}
export const ago = (iso, now = Date.now()) => { if (!iso) return ""; const m = Math.round((now - new Date(iso).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };

// ---------- DHCP pool use (report Should 34) ----------
// A subnet's DHCP range (dhcpStart to dhcpEnd): how many of its addresses are taken, by the plan or by the last scan.
export function dhcpUse(p, planIps, seenIps = null) {
  const a = ipInt(p && p.dhcpStart), b = ipInt(p && p.dhcpEnd); if (a == null || b == null || b < a) return null;
  const inside = (ip) => { const n = ipNum(ip); return n >= a && n <= b; }, size = b - a + 1;
  const used = new Set([...(planIps || []), ...(seenIps || [])].filter(inside)).size, pct = Math.round(100 * used / size);
  return { size, used, free: size - used, pct, level: pct >= 90 ? "full" : pct >= 80 ? "high" : "ok", from: p.dhcpStart, to: p.dhcpEnd };
}

// ---------- summarize (supernet) (report Should 35) ----------
// The shortest list of CIDRs that covers exactly the same addresses (route summarization), and the one smallest
// supernet that covers them all (which can include addresses that are not in the list).
export function summarize(cidrs) {
  const L = (cidrs || []).map(c => subnet(c)).filter(Boolean).map(s => [s.netInt, s.bcInt]).sort((x, y) => x[0] - y[0] || y[1] - x[1]);
  if (!L.length) return { exact: [], supernet: null, addresses: 0 };
  const merged = []; for (const [lo, hi] of L) { const last = merged[merged.length - 1]; if (last && lo <= last[1] + 1) last[1] = Math.max(last[1], hi); else merged.push([lo, hi]); }
  const exact = [];
  for (let [lo, hi] of merged) while (lo <= hi) { let bits = 32; while (bits > 0) { const size = 2 ** (32 - (bits - 1)); if (lo % size !== 0 || lo + size - 1 > hi) break; bits--; } exact.push(`${intIp(lo)}/${bits}`); lo += 2 ** (32 - bits); }
  const lo = merged[0][0], hi = merged[merged.length - 1][1]; let b = 32; while (b > 0 && (Math.floor(lo / 2 ** (32 - b)) !== Math.floor(hi / 2 ** (32 - b)))) b--;
  const sn = subnet(`${intIp(lo)}/${b}`), addresses = merged.reduce((n, [x, y]) => n + (y - x + 1), 0);
  return { exact, supernet: sn.cidr, addresses, extra: sn.size - addresses };
}

// ---------- IPv6 plan (report Should 35) ----------
// Nibble-aligned (every split on a 4-bit boundary, so each subnet reads as whole hex digits and its reverse DNS zone is
// clean). Built with BigInt.
export function parse6(text) {
  const m = String(text || "").trim().toLowerCase().match(/^([0-9a-f:]+)(?:\/(\d{1,3}))?$/); if (!m || !m[1].includes(":")) return null;
  const [l, r] = m[1].split("::"); if (m[1].split("::").length > 2) return null;
  const L = l ? l.split(":") : [], R = r != null && r ? r.split(":") : [], fill = m[1].includes("::") ? 8 - L.length - R.length : 0;
  const all = [...L, ...Array(Math.max(0, fill)).fill("0"), ...R]; if (all.length !== 8 || all.some(x => !/^[0-9a-f]{1,4}$/.test(x))) return null;
  const n = all.reduce((acc, x) => (acc << 16n) + BigInt(parseInt(x, 16)), 0n), bits = m[2] != null ? +m[2] : 128; if (bits > 128) return null;
  const mask = bits === 0 ? 0n : ((1n << 128n) - 1n) ^ ((1n << BigInt(128 - bits)) - 1n);
  return { n: n & mask, bits };
}
export function fmt6(n: bigint, bits = 128) {
  const g = []; for (let i = 7; i >= 0; i--) g.push(Number((n >> BigInt(i * 16)) & 0xffffn).toString(16));
  let best = [-1, 0], cur = [-1, 0]; g.forEach((x, i) => { if (x === "0") { if (cur[0] < 0) cur = [i, 0]; cur[1]++; if (cur[1] > best[1]) best = [...cur]; } else cur = [-1, 0]; });
  let s = best[1] > 1 ? `${g.slice(0, best[0]).join(":")}::${g.slice(best[0] + best[1]).join(":")}` : g.join(":");
  return bits < 128 ? `${s}/${bits}` : s;
}
// count subnets of /size inside base, from index start. byVlan: one /64 per VLAN, the VLAN ID written in the subnet's
// own hex digits as decimal (VLAN 120 → …:0120::/64), the common "readable" scheme.
export function plan6(base, size, opts: { count?: number, start?: number, vlans?: number[] } = {}) {
  const b = parse6(base); if (!b) return { err: "Type the IPv6 prefix you were given, like 2001:db8:1200::/48." };
  const s = Number(String(size).replace("/", "")); if (!(s > b.bits && s <= 128)) return { err: `The subnet size must be longer than /${b.bits}.` };
  const nib = s % 4 !== 0 || b.bits % 4 !== 0, avail = 2n ** BigInt(s - b.bits), step = 1n << BigInt(128 - s), out = [];
  if (opts.vlans) { for (const v of opts.vlans) { const idx = BigInt(parseInt(String(v), 16)); if (s - b.bits < 16 && idx >= avail) return { err: `VLAN ${v} doesn't fit: /${b.bits} to /${s} leaves ${s - b.bits} bits.` };
      out.push({ vlan: v, cidr: fmt6(b.n + idx * step, s) }); } return { out, avail, nibble: !nib }; }
  const start = BigInt(opts.start || 0), count = BigInt(Math.min(opts.count || 16, 4096));
  for (let i = start; i < start + count && i < avail; i++) out.push({ index: Number(i), cidr: fmt6(b.n + i * step, s) });
  return { out, avail, nibble: !nib };
}

// ---------- DNS forward and reverse (report Nice 53) ----------
// For each address: its PTR name, and (when the plan's name is a full DNS name) the A record of that name. answers
// { ip, name, ptr, a, ok, problem }. lookup(name, type) answers string[] (dnsQuery's answers' values).
export async function dnsCheck(ips, lookup, limit = 256, conc = 6) {
  const list = (ips || []).filter(i => i.ip).slice(0, limit), out = []; let k = 0;
  await Promise.all(Array.from({ length: Math.min(conc, list.length) }, async () => { while (k < list.length) { const i = list[k++];
    const name = String(i.name || "").trim().toLowerCase().replace(/\.$/, ""), fq = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(name);
    const ptr = (await lookup(i.ip, "PTR").catch(() => [])).map(x => String(x).toLowerCase().replace(/\.$/, "")), a = fq ? await lookup(name, "A").catch(() => []) : [];
    const problem = !ptr.length ? "No PTR record" : fq && !ptr.includes(name) ? `PTR is ${ptr[0]}, not ${name}` : fq && !a.length ? `${name} has no A record` : fq && !a.includes(i.ip) ? `${name} points to ${a.join(", ")}` : "";
    out.push({ ip: i.ip, name: i.name || "", ptr: ptr[0] || "", a: a.join(", "), ok: !problem, problem }); } }));
  return out.sort((x, y) => ipNum(x.ip) - ipNum(y.ip));
}
