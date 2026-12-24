// Known security holes and end of support (24 Dec 2026): works out which exact software a device runs, whether the feature a
// hole is in shows up in the device's kept config, which holes to fix first, and when support ends. Only reads text; the
// lists themselves are fetched by the desktop app (electron/vuln.js).
import type { Facts } from "../facts";

export type Hole = { id: string; score: number | null; sev: string; vector: string; text: string; published: string; advisory: string; hw: string[]; hwMore: number; kev: { added: string; due: string; ransom: boolean } | null };
export type Target = { cpe: string; label: string; product: string; release: string } | { cpe: ""; why: string };

const NEED = "The full software version isn't known yet. Read the device's facts first (AI change jobs › Read from the device).";
// NVD writes brackets in a version with a backslash: 15.2(7)E3 is 15.2\(7\)e3.
const esc = (v: string) => v.toLowerCase().replace(/[()]/g, "\\$&");
const cpe = (p: string, v: string, update = "*") => `cpe:2.3:o:${p}:${esc(v)}:${update}:*:*:*:*:*:*`;

// The software and version as NVD names them. A config alone often gives only "17.9", which is not enough to look up.
export function targetOf(vendor: string, f: Partial<Facts> | null): Target {
  const raw = String((f && f.version) || "").trim(), os = String((f && f.os) || ""), v = (f && f.vendor) || vendor;
  const no = (why: string): Target => ({ cpe: "", why });
  if (!["ios", "nxos", "junos", "fortios", "aruba", "mikrotik"].includes(v)) return no("The public lists don't cover this kind of device by version. Check the maker's own security page.");
  if (!raw) return no(NEED);
  let m: RegExpMatchArray | null;
  if (v === "nxos" || /NX-OS/i.test(os)) { m = raw.match(/^\d+\.\d+\(\w+(?:\.\w+)?\)[\w().]*/); return m ? { cpe: cpe("cisco:nx-os", m[0]), label: `Cisco NX-OS ${m[0]}`, product: "", release: "" } : no(NEED); }
  if (v === "ios") {
    // IOS XE: 17.09.04a is 17.9.4a, 03.16.05.S is 3.16.5s. Classic IOS keeps its brackets: 15.2(7)E3.
    if (/\(/.test(raw)) return /^\d+\.\d+\(\d+[a-z]*\)[\w.]*$/i.test(raw) && !/^1[67]\./.test(raw) ? { cpe: cpe("cisco:ios", raw), label: `Cisco IOS ${raw}`, product: "", release: "" } : no(NEED);
    m = raw.match(/^0*(\d+)\.0*(\d+)\.0*(\d+)\.?([a-z]*\d*)$/i); if (!m) return no(NEED);
    const x = `${m[1]}.${m[2]}.${m[3]}${m[4].toLowerCase()}`; return { cpe: cpe("cisco:ios_xe", x), label: `Cisco IOS XE ${x}`, product: "cisco-ios-xe", release: `${m[1]}.${m[2]}` };
  }
  if (v === "junos") { const evo = /evo/i.test(raw), x = raw.replace(/-evo.*$/i, "");
    // 21.4R3-S2.3 is version 21.4, update r3-s2 (the last number is the build); 12.3X48-D70 is 12.3x48, update d70.
    if ((m = x.match(/^(\d+\.\d+)(R\d+)(-S\d+)?(?:\.\d+)?$/i))) return { cpe: cpe(evo ? "juniper:junos_os_evolved" : "juniper:junos", m[1], (m[2] + (m[3] || "")).toLowerCase()), label: `Junos OS ${evo ? "Evolved " : ""}${m[1]}${m[2].toUpperCase()}${(m[3] || "").toUpperCase()}`, product: "", release: "" };
    if ((m = x.match(/^(\d+\.\d+X\d+)-(D\d+)(?:\.\d+)?$/i))) return { cpe: cpe("juniper:junos", m[1], m[2].toLowerCase()), label: `Junos OS ${m[0]}`, product: "", release: "" };
    return no(NEED); }
  if (v === "fortios") { m = raw.match(/v?(\d+)\.(\d+)\.(\d+)/i); return m ? { cpe: cpe("fortinet:fortios", `${m[1]}.${m[2]}.${m[3]}`), label: `FortiOS ${m[1]}.${m[2]}.${m[3]}`, product: "fortios", release: `${m[1]}.${m[2]}` } : no(NEED); }
  if (v === "aruba") { m = raw.match(/(?:^|[A-Z]{2}\.)(\d+)\.(\d+)\.(\d{4})/i); return m ? { cpe: cpe("hpe:arubaos-cx", `${m[1]}.${m[2]}.${m[3]}`), label: `AOS-CX ${m[1]}.${m[2]}.${m[3]}`, product: "", release: "" } : no(NEED); }
  m = raw.match(/^(\d+)\.(\d+)(?:\.(\d+))?(?=$|\s)/); return m ? { cpe: cpe("mikrotik:routeros", m[0]), label: `RouterOS ${m[0]}`, product: "routeros", release: `${m[1]}.${m[2]}` } : no(NEED);
}

// ---------- is the feature the hole is in switched on? ----------
// "in the config", "not in the config" or not known. Only the first sentence of the description is read, because that is
// where makers name the feature. "off" needs every feature named there to be out of the config; anything unclear is "".
export type Seen = "on" | "off" | "";
type Rule = { name: string; says: RegExp; on: RegExp; off?: RegExp[] };   // off: lines that all have to be there; without it, "no such line" is off
const IOS: Rule[] = [
  { name: "web interface (HTTP server)", says: /web UI|web-based management|HTTP server/i, on: /^ip http (server|secure-server)\b/m, off: [/^no ip http server\b/m, /^no ip http secure-server\b/m] },
  { name: "SNMP", says: /\bSNMP\b|Simple Network Management/i, on: /^snmp-server /m },
  { name: "IKE / IPsec VPN", says: /\bIKE(v[12])?\b|Internet Key Exchange|\bIPsec\b/i, on: /^\s*(crypto (isakmp|ikev2|map|ipsec|gdoi)|tunnel protection)\b/m },
  { name: "DHCP snooping", says: /DHCP snooping/i, on: /^ip dhcp snooping\b/m },
  { name: "NETCONF / RESTCONF", says: /\bNETCONF\b|\bRESTCONF\b|data model interface/i, on: /^\s*(netconf-yang|netconf ssh|restconf)\b/m },
  { name: "BGP", says: /\bBGP\b|Border Gateway/i, on: /^router bgp\b/m },
  { name: "OSPF", says: /\bOSPF(v[23])?\b/i, on: /^\s*(router ospf|router ospfv3|ipv6 router ospf|ip ospf \d+ area|ospfv3 \d+)/m },
  { name: "EIGRP", says: /\bEIGRP\b/i, on: /^router eigrp\b/m },
  { name: "IS-IS", says: /\bIS-IS\b/i, on: /^router isis\b/m },
  { name: "RSVP", says: /\bRSVP\b|Resource Reservation/i, on: /^\s*(ip rsvp|mpls traffic-eng)\b/m },
  { name: "TACACS+", says: /TACACS/i, on: /tacacs/im },
  { name: "Smart Install", says: /Smart Install/i, on: /^vstack\b(?!.*disable)/m, off: [/^no vstack\b/m] },
  { name: "IOx apps", says: /\bIOx\b/i, on: /^iox\b/m },
  { name: "NAT", says: /\bNAT\b|Network Address Translation/, on: /^\s*ip nat\b/m },
  { name: "NBAR", says: /\bNBAR\b|Network-Based Application Recognition/i, on: /^\s*(ip nbar|match protocol|match application)\b/m },
  { name: "802.1X", says: /\b802\.1X\b/i, on: /^dot1x system-auth-control\b/m },
];
const JUNOS: Rule[] = [
  { name: "J-Web", says: /J-Web/i, on: /web-management\b/ },
  { name: "SNMP", says: /\bsnmpd?\b/i, on: /^\s*(set snmp|snmp\s*\{)/m },
  { name: "BGP", says: /\bBGP\b/i, on: /^\s*(set (?:.*\s)?protocols bgp|bgp\s*\{)/m },
];
const FORTI: Rule[] = [
  { name: "SSL VPN", says: /SSL-?\s?VPN/i, on: /^config vpn ssl settings[\s\S]*?^\s+set source-interface /m, off: [/^config vpn ssl settings\s[\s\S]*?^\s+set status disable/m] },
];
const RULES: Record<string, Rule[]> = { ios: IOS, junos: JUNOS, fortios: FORTI };
// A whole config has a hostname and its interfaces; a part of one can't show that a feature is off.
const WHOLE: Record<string, RegExp[]> = { ios: [/^hostname /m, /^interface /m], junos: [/host-name/, /interfaces/], fortios: [/^config system global/m, /^config system interface/m] };
export const firstSentence = (t: string) => { const m = String(t || "").match(/^[\s\S]*?[a-z)]\.(?=\s+[A-Z]|$)/); return (m ? m[0] : String(t || "")).slice(0, 500); };
export function featureOf(vendor: string, text: string, config: string | null): { seen: Seen; names: string[] } {
  const rules = (RULES[vendor] || []).filter(r => r.says.test(firstSentence(text))), names = rules.map(r => r.name);
  if (!rules.length || !config) return { seen: "", names };
  const t = config.replace(/\r/g, ""), whole = WHOLE[vendor].every(re => re.test(t));
  const one = (r: Rule): Seen => (r.off && r.off.every(re => re.test(t)) ? "off" : r.on.test(t) ? "on" : whole && !r.off ? "off" : "");
  const all = rules.map(one);
  return { seen: all.includes("on") ? "on" : all.includes("") ? "" : "off", names };
}

// ---------- what a person decided about a hole on a device ----------
// A decision counts for the version it was made on: after an upgrade the hole is asked about again if it is still listed.
export type Mark = { device: string; cve: string; cpe: string; state: "confirmed" | "na" | "planned"; note: string; until: string; by: string; at: string };
export const markOf = (marks: Mark[], device: string, cve: string, cpe: string): Mark | null => marks.find(m => m.device === device && m.cve === cve && m.cpe === cpe) || null;

export type Row = { hole: Hole; device: string; deviceName: string; model: string; label: string; cpe: string; seen: Seen; names: string[]; mark: Mark | null; first: boolean };
// Fix first: attackers use it, or it is critical, and the config doesn't say the feature is off.
export const fixFirst = (h: Hole, seen: Seen, mark: Mark | null) => (!mark || mark.state !== "na") && seen !== "off" && (!!h.kev || (h.score || 0) >= 9);
const rank = (r: Row) => (r.mark && r.mark.state === "na" ? 4000 : 0) + (r.seen === "off" ? 2000 : 0) + (r.hole.kev ? 0 : 1000) + (10 - (r.hole.score || 0)) * 20 + (r.seen === "on" ? 0 : 10);
export function rowsFor(d: { id: string; name: string; vendor: string; model?: string }, t: Target, holes: Hole[], config: string | null, marks: Mark[]): Row[] {
  if (!t.cpe) return [];
  return holes.map(hole => { const { seen, names } = featureOf(d.vendor, hole.text, config), mark = markOf(marks, d.id, hole.id, t.cpe);
    return { hole, device: d.id, deviceName: d.name, model: d.model || "", label: (t as any).label, cpe: t.cpe, seen, names, mark, first: fixFirst(hole, seen, mark) }; });
}
export const sortRows = (rows: Row[]) => rows.slice().sort((a, b) => rank(a) - rank(b) || b.hole.id.localeCompare(a.hole.id, "en", { numeric: true }) || a.deviceName.localeCompare(b.deviceName));

// ---------- end of support ----------
export type Release = { name: string; fixesEnd: string; end: string; ended: boolean; latest: string };
export type Support = { state: "ended" | "soon" | "ok" | "nodate" | "unknown"; end: string; fixesEnd: string; from: string };
const days = (d: string, now: Date) => Math.round((new Date(d + "T00:00:00").getTime() - new Date(now.toDateString()).getTime()) / 864e5);
const stateOf = (end: string, now: Date): Support["state"] => { const n = days(end, now); return n < 0 ? "ended" : n <= 365 ? "soon" : "ok"; };
export function softwareSupport(t: Target, eol: Record<string, { at: string; releases: Release[] }>, now = new Date()): Support {
  const none: Support = { state: "unknown", end: "", fixesEnd: "", from: "" }; if (!t.cpe) return none;
  const { product, release } = t as { product: string; release: string }, p = product && eol[product], r = p && p.releases.find(x => x.name === release);
  if (!r) return none;
  return { state: r.end ? stateOf(r.end, now) : r.ended ? "ended" : "nodate", end: r.end, fixesEnd: r.fixesEnd, from: "endoflife.date" };
}
// The person's own dates, one a line: "C2960X-*, 2027-10-31, end of support notice". * stands for anything.
export type OwnDate = { pattern: string; end: string; note: string };
export function parseOwn(text: string): { rows: OwnDate[]; errors: string[] } {
  const rows: OwnDate[] = [], errors: string[] = [];
  String(text || "").split(/\r?\n/).forEach((l, i) => { if (!l.trim() || /^\s*#/.test(l)) return;
    const [pattern, end, ...note] = l.split(/[,;\t]/).map(x => x.trim().replace(/^"|"$/g, "")), d = new Date((end || "") + "T00:00:00Z");
    if (i === 0 && /^model$/i.test(pattern)) return;
    if (!pattern || !/^\d{4}-\d{2}-\d{2}$/.test(end || "") || isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== end) errors.push(`Line ${i + 1}: write the model, a comma and the date like 2027-10-31.`);
    else rows.push({ pattern, end, note: note.join(", ") }); });
  return { rows, errors };
}
export function hardwareSupport(model: string, own: OwnDate[], now = new Date()): Support & { note: string } {
  const hit = model && own.find(o => new RegExp("^" + o.pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$", "i").test(model.trim()));
  return hit ? { state: stateOf(hit.end, now), end: hit.end, fixesEnd: "", from: "your list", note: hit.note } : { state: "unknown", end: "", fixesEnd: "", from: "", note: "" };
}

// ---------- reports ----------
// A cell that starts like a formula is kept as text, so a spreadsheet doesn't run it.
const cell = (v: unknown) => { let s = String(v == null ? "" : v); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
export const csvOf = (head: string[], rows: unknown[][]) => [head.join(","), ...rows.map(r => r.map(cell).join(","))].join("\n");
export const SEEN = { on: "in the config", off: "not in the config", "": "not checked" };
export const STATE = { confirmed: "confirmed", na: "not relevant", planned: "fix planned" };
export const holesCsv = (rows: Row[]) => csvOf(["fix first", "cve", "score", "severity", "used by attackers", "device", "software", "feature", "feature in config", "decision", "note", "fix by", "by", "published", "advisory"],
  rows.map(r => [r.first ? "yes" : "", r.hole.id, r.hole.score ?? "", r.hole.sev, r.hole.kev ? `since ${r.hole.kev.added}` : "", r.deviceName, r.label, r.names.join(" + "), SEEN[r.seen], r.mark ? STATE[r.mark.state] : "", r.mark ? r.mark.note : "", r.mark ? r.mark.until : "", r.mark ? r.mark.by : "", r.hole.published, r.hole.advisory]));
