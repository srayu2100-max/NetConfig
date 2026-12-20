import { useEffect, useState } from "react";
import * as C from "../nc";
import { ToolTile } from "./Hub";
import { Copy, Calculator } from "lucide-react";
import { P, inp } from "../shared";

// ---------- tools ----------
// "subnet 10.0.0.0/22" (or a bare 10.0.0.0/22) in the box at the top opens Subnet tools with it.
export const SUBNET: any = { v: null };
export const presetSubnet = (v) => { SUBNET.v = v; try { window.dispatchEvent(new Event("nc:subnet")); } catch (e) {} };
export function Tools({  }) {
  useEffect(() => { const take = () => { if (SUBNET.v) { setC(SUBNET.v); SUBNET.v = null; } }; take(); window.addEventListener("nc:subnet", take); return () => window.removeEventListener("nc:subnet", take); }, []);
  const [c, setC] = useState(SUBNET.v || "10.10.0.25/24"), s = C.subnet(c), [base, setBase] = useState("10.0.0.0/16"), [needs, setNeeds] = useState("Guest Wi-Fi 600\nStaff 120\nIPTV 300\nPOS 30\nManagement 20");
  const plan = C.vlsm(base, needs.split("\n").map(l => { const m = l.trim().match(/^(.*?)\s+(\d+)$/); return m ? { name: m[1], hosts: +m[2] } : null; }).filter(Boolean));
  const card = { background: P.panel, border: `1px solid #2a2e34` }, PC = "#A78BFA", cp = (v) => navigator.clipboard && navigator.clipboard.writeText(String(v));
  const rows = s ? [["Network", s.cidr], ["Mask", s.mask], ["Wildcard", s.wildcard], ["First host", s.first], ["Last host", s.last], ["Broadcast", s.prefix === 31 ? "none (/31 point-to-point link, RFC 3021)" : s.prefix === 32 ? "none (/32 is one address)" : s.broadcast], ["Usable hosts", s.hosts.toLocaleString()], ["Type", s.kind]] : [];
  const stat = (l, v, sub, col = "#fff") => <div className="nct-stat"><div className="text-[12px]" style={{ color: "#8a919b" }}>{l}</div><div className="text-[22px] font-bold mt-0.5 truncate" style={{ color: col }}>{v}</div><div className="text-[12px] truncate" style={{ color: "#8a919b" }}>{sub}</div></div>;
  return <div className="px-6 pb-6 grid gap-4 lg:grid-cols-2 text-[13px]" id="ncfTools">
    <section className="lg:col-span-2 rounded-[14px] p-4 space-y-3" style={card}><h2 className="m-0 font-semibold text-[15px] text-white flex items-center gap-2"><ToolTile k="subnet" size={28} />Subnet calculator</h2>
      <label className="flex flex-col gap-1.5 text-[12px]" style={{ color: "#9aa3ad" }}>An IP address with a /prefix or a mask
        <span className="flex items-center gap-2.5 h-11 px-3 rounded-[10px] border focus-within:border-[#a78bfa]" style={{ background: "#0f1113", borderColor: "#343a41" }}><Calculator className="w-4 h-4 text-slate-500" />
          <input id="ncfCidr" className="flex-1 min-w-0 bg-transparent border-0 p-0 mono text-[14px] text-slate-100" style={{ outline: "none" }} value={c} onChange={(e) => setC(e.target.value)} placeholder="10.10.0.25/24 or 10.10.0.25 255.255.255.0" /></span></label>
      {s ? <><div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }}>{stat("Usable hosts", s.hosts.toLocaleString(), s.hosts > 0 ? `${s.first} to ${s.last}` : "no host addresses", PC)}{stat("Network", s.cidr, `mask ${s.mask}`)}{stat("Broadcast", s.prefix >= 31 ? "none" : s.broadcast, `wildcard ${s.wildcard}`)}{stat("Type", s.kind, `/${s.prefix}`)}</div>
        <table className="w-full" id="ncfSubnet"><tbody>{rows.map(([k, v]) => <tr key={k}><th className="font-normal" style={{ color: "#9aa3ad", width: 160 }}>{k}</th><td className="font-mono text-slate-100">{v}</td>
          <td className="w-8 text-right"><button type="button" aria-label={`Copy ${k}`} title="Copy" onClick={() => cp(v)} className="text-slate-500 hover:text-white"><Copy className="w-3.5 h-3.5" /></button></td></tr>)}</tbody></table></> : <p style={{ color: "#F87171" }}>Type an address with /prefix or a mask.</p>}</section>
    <section className="rounded-[14px] p-4 space-y-2" style={card}><h2 className="m-0 font-semibold text-[15px] text-white flex items-center gap-2"><ToolTile k="vlsm" size={28} />VLSM planner</h2><input aria-label="Network to split" className={inp} value={base} onChange={(e) => setBase(e.target.value)} />
      <textarea aria-label="Networks and hosts" className="nc2-in w-full h-24 rounded-md p-2 font-mono" value={needs} onChange={(e) => setNeeds(e.target.value)} />
      {plan.err && <p style={{ color: "#DC2626" }}>{plan.err}</p>}
      {plan.out && <table className="w-full" id="ncfVlsm"><thead><tr><th>Network</th><th>Hosts</th><th>Subnet</th><th>Gateway</th></tr></thead><tbody>{plan.out.map(x => <tr key={x.name}><td>{x.name}</td><td>{x.hosts} / {x.hosts > 0 ? (x.size - 2) : ""}</td><td className="font-mono">{x.cidr}</td><td className="font-mono">{x.first}</td></tr>)}</tbody></table>}
      {plan.out && !plan.err && <p style={{ color: P.muted }}>Uses {plan.used.toLocaleString()} of {plan.total.toLocaleString()} addresses.</p>}</section>
  </div>;
}
