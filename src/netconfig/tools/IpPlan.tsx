import { useState } from "react";
import { S } from "../../lib/live";
import { newId, put } from "../../suite/data";
import * as C from "../nc";
import { Plus } from "lucide-react";
import { COL, P, btn } from "../shared";

// ---------- IP plan ----------
export function Ipam({ vlans, prefixes, ips, setEdit }) {
  const h = String(S.adminScope ?? 0), V = vlans.filter(v => String(v.hotel) === h).sort((a, b) => a.vid - b.vid), PF = prefixes.filter(p => String(p.hotel) === h), IP = ips.filter(i => String(i.hotel) === h);
  const used = (p) => IP.filter(i => C.contains(p.cidr, i.ip)), [free, setFree] = useState({});
  const starter = async () => { const plan = [[10, "Staff", "10.10.0.0/24"], [20, "Guest Wi-Fi", "10.20.0.0/22"], [30, "POS", "10.30.0.0/24"], [40, "PMS", "10.40.0.0/24"], [50, "Voice", "10.50.0.0/24"], [60, "IPTV", "10.60.0.0/23"], [70, "CCTV", "10.70.0.0/24"], [80, "Building / IoT", "10.80.0.0/24"], [99, "Management", "10.99.0.0/24"]];
    for (const [vid, name, cidr] of plan) { if (V.some(v => v.vid === vid)) continue; const id = newId(); await put(COL.vlans, id, { hotel: +h, vid, name }, `NetConfig VLAN ${vid}`); const s = C.subnet(cidr); await put(COL.prefixes, newId(), { hotel: +h, cidr: s.cidr, vlan: vid, name, gateway: s.first }, `NetConfig ${s.cidr}`); } };
  return <div className="px-6 pb-6 space-y-4" id="ncfIpam"><div className="flex flex-wrap items-center gap-2">
    <button type="button" className={btn} onClick={() => setEdit({ kind: "vlan", v: { hotel: +h } })}><Plus className="w-4 h-4" />VLAN</button><button type="button" className={btn} onClick={() => setEdit({ kind: "prefix", v: { hotel: +h } })}><Plus className="w-4 h-4" />Subnet</button>
    <button type="button" className={btn} onClick={() => setEdit({ kind: "ip", v: { hotel: +h } })}><Plus className="w-4 h-4" />IP address</button>
    {!V.length && <button type="button" id="ncfStarter" className={btn} onClick={starter}>Start from a standard plan</button>}</div>
    {!V.length && <p className="text-xs" style={{ color: P.muted }}>The standard plan adds Staff 10, Guest Wi-Fi 20, POS 30, PMS 40, Voice 50, IPTV 60, CCTV 70, Building 80 and Management 99, each with a subnet. Change any of them afterwards.</p>}
    {PF.length > 0 && <div className="overflow-x-auto"><table className="w-full text-xs" id="ncfPrefixes"><thead><tr><th>VLAN</th><th>Name</th><th>Subnet</th><th>Gateway</th><th>Used</th><th>Next free</th><th></th></tr></thead><tbody>
      {[...PF].sort((a, b) => (a.vlan || 0) - (b.vlan || 0)).map(p => { const s = C.subnet(p.cidr), u = used(p).length, pct = s ? Math.round(100 * u / Math.max(1, s.hosts)) : 0, nf = free[p.id];
        return <tr key={p.id} data-prefix={p.cidr}><td>{p.vlan}</td><td>{p.name}</td><td className="font-mono">{p.cidr}</td><td className="font-mono">{p.gateway}</td><td>{u} of {s ? s.hosts : "?"} ({pct}%)</td>
          <td className="font-mono">{nf || <button type="button" className="underline" onClick={() => setFree({ ...free, [p.id]: C.nextFree(p.cidr, [p.gateway, ...used(p).map(i => i.ip)]) || "full" })}>Find</button>}</td>
          <td><button type="button" className="underline" onClick={() => setEdit({ kind: "prefix", v: p })}>Edit</button></td></tr>; })}</tbody></table></div>}
    {IP.length > 0 && <div className="overflow-x-auto"><h3 className="font-semibold text-sm mb-1">Addresses</h3><div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr><th>IP</th><th>Name</th><th>MAC</th><th>Subnet</th><th></th></tr></thead><tbody>
      {[...IP].sort((a, b) => (C.subnet(a.ip + "/32") || {}).netInt - (C.subnet(b.ip + "/32") || {}).netInt).map(i => <tr key={i.id}><td className="font-mono">{i.ip}</td><td>{i.name}</td><td className="font-mono">{i.mac}</td><td>{(PF.find(p => C.contains(p.cidr, i.ip)) || {}).cidr || <span style={{ color: "#D97706" }}>outside every subnet</span>}</td>
        <td><button type="button" className="underline" onClick={() => setEdit({ kind: "ip", v: i })}>Edit</button></td></tr>)}</tbody></table></div></div>}
  </div>;
}
