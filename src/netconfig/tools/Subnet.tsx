import { useEffect, useState } from "react";
import * as C from "../nc";
import { ToolTile } from "./Hub";
import { Copy, Calculator } from "lucide-react";
import { P, inp } from "../shared";


// ---------- IPv6 (owner, 20 Dec 2026: "IPv6 expand, compress, IPv4 to IPv6" from an online tools list, then "ok add it") ----------
const v4num = (t) => { const p = String(t).split("."); return p.length === 4 && p.every(x => /^\d{1,3}$/.test(x) && +x < 256) ? p.reduce((n, x) => n * 256n + BigInt(+x), 0n) : null; };
// "2001:db8::1", "::ffff:10.0.0.1" → a 128-bit BigInt, or null.
export function parse6(t: string): bigint | null {
  let x = String(t || "").trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, ""); if (!x.includes(":")) return null;
  let tail: string[] = []; const m = x.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (m) { const n = v4num(m[2]); if (n == null) return null; tail = [(n >> 16n).toString(16), (n & 0xffffn).toString(16)]; x = m[1].endsWith("::") ? m[1] : m[1].slice(0, -1); }
  const parts = x.split("::"); if (parts.length > 2) return null;
  const L = parts[0] ? parts[0].split(":") : [], R = [...(parts.length === 2 && parts[1] ? parts[1].split(":") : []), ...tail];
  if (parts.length === 1) { L.push(...tail); R.length = 0; }
  const fill = parts.length === 2 ? 8 - L.length - R.length : 0; if (fill < (parts.length === 2 ? 1 : 0)) return null;
  const all = [...L, ...Array(fill).fill("0"), ...R]; if (all.length !== 8 || !all.every(g => /^[0-9a-f]{1,4}$/.test(g))) return null;
  return all.reduce((n, g) => (n << 16n) + BigInt(parseInt(g, 16)), 0n);
}
const groups = (n: bigint) => Array.from({ length: 8 }, (_, i) => Number((n >> BigInt(112 - i * 16)) & 0xffffn));
export const expand6 = (n: bigint) => groups(n).map(g => g.toString(16).padStart(4, "0")).join(":");
// RFC 5952: lower case, no leading zeros, the longest run of two or more zero groups (the first one on a tie) becomes "::".
export function compress6(n: bigint) {
  const g = groups(n); let best = -1, len = 0; for (let i = 0; i < 8;) { if (g[i]) { i++; continue; } let j = i; while (j < 8 && !g[j]) j++; if (j - i > len && j - i >= 2) { best = i; len = j - i; } i = j; }
  const h = g.map(x => x.toString(16)); return best < 0 ? h.join(":") : `${h.slice(0, best).join(":")}::${h.slice(best + len).join(":")}`;
}
const TYPES6: [string, number, string][] = [["::", 128, "Unspecified"], ["::1", 128, "Loopback"], ["::ffff:0:0", 96, "IPv4-mapped"], ["64:ff9b::", 96, "NAT64"], ["2001::", 32, "Teredo"], ["2001:db8::", 32, "Documentation (example only)"],
  ["2002::", 16, "6to4"], ["fe80::", 10, "Link-local"], ["fc00::", 7, "Unique local (private, like 10.x)"], ["ff00::", 8, "Multicast"], ["2000::", 3, "Global unicast (public)"]];
const MAX = (1n << 128n) - 1n, maskOf = (p: number) => p === 0 ? 0n : (MAX << BigInt(128 - p)) & MAX;
export function subnet6(t: string) {
  const m = String(t || "").trim().match(/^(.+?)(?:\/(\d{1,3}))?$/); if (!m) return null; const ip = parse6(m[1]); if (ip == null) return null;
  const prefix = m[2] != null ? +m[2] : 64; if (prefix > 128) return null;
  const net = ip & maskOf(prefix), last = net | (MAX ^ maskOf(prefix)), count = 1n << BigInt(128 - prefix);
  const kind = (TYPES6.find(([a, p]) => (ip & maskOf(p)) === parse6(a)) || [, , "Reserved"])[2];
  const nib = Math.floor(prefix / 4), hex = expand6(net).replace(/:/g, "");
  const v4 = kind === "IPv4-mapped" || kind === "NAT64" ? ip & 0xffffffffn : kind === "6to4" ? (ip >> 80n) & 0xffffffffn : null;
  return { prefix, address: compress6(ip), expanded: expand6(ip), network: `${compress6(net)}/${prefix}`, first: compress6(net), last: compress6(last), count, kind,
    nets64: prefix < 64 ? 1n << BigInt(64 - prefix) : null, reverse: `${hex.slice(0, nib).split("").reverse().join(".")}${nib ? "." : ""}ip6.arpa`,
    v4: v4 == null ? "" : [24n, 16n, 8n, 0n].map(s => ((v4 >> s) & 255n).toString()).join(".") };
}
// An IPv4 address written the IPv6 ways.
export function v4as6(ip: string) { const n = v4num(ip); if (n == null) return null; const hi = (n >> 16n).toString(16), lo = (n & 0xffffn).toString(16);
  return { mapped: `::ffff:${ip}`, mappedHex: `::ffff:${hi}:${lo}`, sixToFour: `2002:${hi.padStart(4, "0")}:${lo.padStart(4, "0")}::/48`, nat64: `64:ff9b::${ip}` }; }
const big = (n: bigint) => n.toLocaleString("en-US");
const pow = (p: number) => `2^${128 - p}`;

// ---------- tools ----------
// "subnet 10.0.0.0/22" (or a bare 10.0.0.0/22) in the box at the top opens Subnet tools with it.
export const SUBNET: any = { v: null };
export const presetSubnet = (v) => { SUBNET.v = v; try { window.dispatchEvent(new Event("nc:subnet")); } catch (e) {} };
export function Tools({  }) {
  useEffect(() => { const take = () => { if (SUBNET.v) { setC(SUBNET.v); SUBNET.v = null; } }; take(); window.addEventListener("nc:subnet", take); return () => window.removeEventListener("nc:subnet", take); }, []);
  const [c, setC] = useState(SUBNET.v || "10.10.0.25/24"), six = String(c).includes(":") ? subnet6(c) : null, s = six ? null : C.subnet(c), as6 = s ? v4as6(String(c).trim().split(/[\s/]/)[0]) : null, [base, setBase] = useState("10.0.0.0/16"), [needs, setNeeds] = useState("Guest Wi-Fi 600\nStaff 120\nIPTV 300\nPOS 30\nManagement 20");
  const plan = C.vlsm(base, needs.split("\n").map(l => { const m = l.trim().match(/^(.*?)\s+(\d+)$/); return m ? { name: m[1], hosts: +m[2] } : null; }).filter(Boolean));
  const card = { background: P.panel, border: `1px solid #2a2e34` }, PC = "#A78BFA", cp = (v) => navigator.clipboard && navigator.clipboard.writeText(String(v));
  const rows = s ? [["Network", s.cidr], ["Mask", s.mask], ["Wildcard", s.wildcard], ["First host", s.first], ["Last host", s.last], ["Broadcast", s.prefix === 31 ? "none (/31 point-to-point link, RFC 3021)" : s.prefix === 32 ? "none (/32 is one address)" : s.broadcast], ["Usable hosts", s.hosts.toLocaleString()], ["Type", s.kind]] : [];
  const table6 = (rs, id) => <table className="w-full" id={id}><tbody>{rs.map(([k, v]) => <tr key={k}><th className="font-normal" style={{ color: "#9aa3ad", width: 160 }}>{k}</th><td className="font-mono text-slate-100 break-all">{v}</td>
    <td className="w-8 text-right"><button type="button" aria-label={`Copy ${k}`} title="Copy" onClick={() => cp(v)} className="text-slate-500 hover:text-white"><Copy className="w-3.5 h-3.5" /></button></td></tr>)}</tbody></table>;
  const stat = (l, v, sub, col = "#fff") => <div className="nct-stat"><div className="text-[12px]" style={{ color: "#8a919b" }}>{l}</div><div className="text-[22px] font-bold mt-0.5 truncate" style={{ color: col }}>{v}</div><div className="text-[12px] truncate" style={{ color: "#8a919b" }}>{sub}</div></div>;
  return <div className="px-6 pb-6 grid gap-4 lg:grid-cols-2 text-[13px]" id="ncfTools">
    <section className="lg:col-span-2 rounded-[14px] p-4 space-y-3" style={card}><h2 className="m-0 font-semibold text-[15px] text-white flex items-center gap-2"><ToolTile k="subnet" size={28} />Subnet calculator</h2>
      <label className="flex flex-col gap-1.5 text-[12px]" style={{ color: "#9aa3ad" }}>An IPv4 or IPv6 address with a /prefix (or an IPv4 mask)
        <span className="flex items-center gap-2.5 h-11 px-3 rounded-[10px] border focus-within:border-[#a78bfa]" style={{ background: "#0f1113", borderColor: "#343a41" }}><Calculator className="w-4 h-4 text-slate-500" />
          <input id="ncfCidr" className="flex-1 min-w-0 bg-transparent border-0 p-0 mono text-[14px] text-slate-100" style={{ outline: "none" }} value={c} onChange={(e) => setC(e.target.value)} placeholder="10.10.0.25/24, 10.10.0.25 255.255.255.0 or 2001:db8::1/64" /></span></label>
      {s ? <><div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }}>{stat("Usable hosts", s.hosts.toLocaleString(), s.hosts > 0 ? `${s.first} to ${s.last}` : "no host addresses", PC)}{stat("Network", s.cidr, `mask ${s.mask}`)}{stat("Broadcast", s.prefix >= 31 ? "none" : s.broadcast, `wildcard ${s.wildcard}`)}{stat("Type", s.kind, `/${s.prefix}`)}</div>
        <table className="w-full" id="ncfSubnet"><tbody>{rows.map(([k, v]) => <tr key={k}><th className="font-normal" style={{ color: "#9aa3ad", width: 160 }}>{k}</th><td className="font-mono text-slate-100">{v}</td>
          <td className="w-8 text-right"><button type="button" aria-label={`Copy ${k}`} title="Copy" onClick={() => cp(v)} className="text-slate-500 hover:text-white"><Copy className="w-3.5 h-3.5" /></button></td></tr>)}</tbody></table>
        {as6 && <><h3 className="m-0 pt-1 text-[13px] font-semibold" style={{ color: "#9aa3ad" }}>This IPv4 address in IPv6</h3>{table6([["IPv4-mapped", as6.mapped], ["IPv4-mapped (hex)", as6.mappedHex], ["6to4 prefix", as6.sixToFour], ["NAT64 (64:ff9b::/96)", as6.nat64]], "ncfSubnet46")}</>}</>
        : six ? <><div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }}>{stat("Addresses", six.prefix >= 96 ? big(six.count) : pow(six.prefix), `in a /${six.prefix}`, PC)}{stat("Prefix", `/${six.prefix}`, six.network)}{stat("/64 subnets inside", six.nets64 ? big(six.nets64) : six.prefix === 64 ? "1" : "0", six.nets64 ? "one /64 per VLAN" : six.prefix === 64 ? "one LAN or VLAN" : "smaller than a LAN")}{stat("Type", six.kind.split(" (")[0], six.v4 ? `IPv4 ${six.v4}` : (six.kind.match(/\((.*)\)/) || [])[1] || "")}</div>
          {table6([["Address (short)", six.address], ["Address (full)", six.expanded], ["Network", six.network], ["First address", six.first], ["Last address", six.last], ["Addresses", `${big(six.count)} (${pow(six.prefix)})`], ...(six.nets64 ? [["/64 subnets inside", big(six.nets64)]] : []), ["Type", six.kind], ...(six.v4 ? [["IPv4 inside", six.v4]] : []), ["Reverse DNS zone", six.reverse]], "ncfSubnet6")}</>
        : <p style={{ color: "#F87171" }}>Type an IPv4 address with /prefix or a mask, or an IPv6 address (with /prefix; /64 if none).</p>}</section>
    <section className="rounded-[14px] p-4 space-y-2" style={card}><h2 className="m-0 font-semibold text-[15px] text-white flex items-center gap-2"><ToolTile k="vlsm" size={28} />VLSM planner</h2><input aria-label="Network to split" className={inp} value={base} onChange={(e) => setBase(e.target.value)} />
      <textarea aria-label="Networks and hosts" className="nc2-in w-full h-24 rounded-md p-2 font-mono" value={needs} onChange={(e) => setNeeds(e.target.value)} />
      {plan.err && <p style={{ color: "#DC2626" }}>{plan.err}</p>}
      {plan.out && <table className="w-full" id="ncfVlsm"><thead><tr><th>Network</th><th>Hosts</th><th>Subnet</th><th>Gateway</th></tr></thead><tbody>{plan.out.map(x => <tr key={x.name}><td>{x.name}</td><td>{x.hosts} / {x.hosts > 0 ? (x.size - 2) : ""}</td><td className="font-mono">{x.cidr}</td><td className="font-mono">{x.first}</td></tr>)}</tbody></table>}
      {plan.out && !plan.err && <p style={{ color: P.muted }}>Uses {plan.used.toLocaleString()} of {plan.total.toLocaleString()} addresses.</p>}</section>
  </div>;
}
