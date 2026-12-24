// Topology map from LLDP / CDP neighbours (market report, Nice 44): read each connected switch's neighbour table, or
// paste one, and see how the switches, routers, access points and phones connect, with the port at each end.
// The readers and the layout are in topomap.ts (tested by scripts/test-topology.mjs).
import { useMemo, useState } from "react";
import { Play, Trash2, Copy, ClipboardPaste, Laptop, Network, Router, Wifi, Phone, Server, Loader2 } from "lucide-react";
import { addDevice, addLink, layout, short, ifShort, promptName, type Topo } from "./topomap";
import { toolColor } from "./Hub";

const a = (c, x) => c + Math.round(x * 255).toString(16).padStart(2, "0");
const vars = (c) => ({ "--c": c, "--c10": a(c, .10), "--c15": a(c, .15), "--c25": a(c, .25), "--c40": a(c, .4) }) as any;
const panel = "nct-panel rounded-[14px] border border-[#2a2e34] bg-[#1a1d21] p-4", muted = { color: "#8a919b" };
const KEY = "netconfig.topology", LAST = "netconfig.listen.last";
const load = (): Topo => { try { const t = JSON.parse(localStorage.getItem(KEY) || ""); if (t && t.nodes && t.links) return t; } catch (e) {} return { nodes: {}, links: [] }; };
// The commands that print the neighbour table, for the make the prompt shows (as the IP Scanner does).
const cmdsFor = (log: string) => { const last = String(log || "").replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").trimEnd().split(/\r?\n/).pop() || "";
  if (/^[<[][^>\]]+[>\]]$/.test(last)) return ["screen-length 0 temporary", "display lldp neighbor"];
  if (/^\S+@\S+[>#%]$/.test(last)) return ["set cli screen-length 0", "show lldp neighbors detail"];
  return ["terminal length 0", "no page", "show cdp neighbors detail", "show lldp neighbors detail", "show lldp info remote-device detail"]; };
// What kind of device, from its capabilities, model or name: the icon and the colour.
const kindOf = (n): [string, any, string] => { const s = `${n.caps || ""} ${n.platform || ""} ${n.name}`.toLowerCase();
  if (n.me) return ["This computer", Laptop, "#2DD4BF"]; if (/phone|^sep|telephone|\bt\b/.test(s)) return ["Phone", Phone, "#F472B6"];
  if (/\bw\b|wlan|access point|\bap\b|^ap-|aironet|unifi ap/.test(s)) return ["Access point", Wifi, "#A78BFA"];
  if (/router|\br\b|isr|asr|mx\d|srx|fortigate|firewall/.test(s) && !/switch|bridge|\bb\b/.test(s)) return ["Router", Router, "#FBBF24"];
  if (/switch|bridge|\bb\b|catalyst|ws-c|aruba|procurve|s5700|c9\d00/.test(s) || n.read) return ["Switch", Network, "#60A5FA"];
  return ["Device", Server, "#94A3B8"]; };

export function TopologyMap({ live = () => [], setNote = (m: string) => {} }: { live?: () => any[]; setNote?: (m: string) => void }) {
  const [t, setT] = useState<Topo>(load), [busy, setBusy] = useState(""), [paste, setPaste] = useState(""), [pname, setPname] = useState(""), [sel, setSel] = useState(""), [showPaste, setShowPaste] = useState(false);
  const C = toolColor("topology");
  const keep = (x: Topo) => { const c = { nodes: { ...x.nodes }, links: [...x.links] }; setT(c); try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} };
  const fromSessions = async () => { const L = live(); if (!L.length) return setNote("Connect to a switch first (console cable or SSH), then read its neighbours.");
    const x: Topo = { nodes: { ...t.nodes }, links: [...t.links] }; let found = 0, read = 0;
    for (const [, c] of L) { if (!c || !c.write) continue; setBusy(`Reading ${c.name || "the switch"}…`);
      const start = c.log ? c.log().length : 0; for (const cmd of cmdsFor(c.log ? c.log() : "")) { c.write(cmd, "topology map"); await new Promise(r => setTimeout(r, 700)); }
      await new Promise(r => setTimeout(r, 3500)); const out = c.log ? c.log().slice(start) : "";
      found += addDevice(x, promptName(out) || c.name || c.host, out, c.host); read++; }
    setBusy(""); keep(x); setNote(`Read ${read} device${read === 1 ? "" : "s"}: ${found} neighbour${found === 1 ? "" : "s"}.`); };
  const fromPaste = () => { const x: Topo = { nodes: { ...t.nodes }, links: [...t.links] }; const who = pname.trim() || promptName(paste);
    if (!who) return setNote("Type the name of the device this output came from (its prompt wasn't in the text)."); const n = addDevice(x, who, paste);
    if (!n) return setNote("No CDP or LLDP neighbours were found in that text."); keep(x); setPaste(""); setPname(""); setShowPaste(false); setNote(`${n} neighbour${n === 1 ? "" : "s"} of ${short(who)} added.`); };
  const addMe = () => { let nb = null; try { nb = JSON.parse(localStorage.getItem(LAST) || "null"); } catch (e) {}
    if (!nb) return setNote("Open \"Which port am I on?\" in Tools first: it hears which switch and port this computer is on.");
    const x: Topo = { nodes: { ...t.nodes }, links: [...t.links] }, sw = short(nb.name || nb.chassisId || ""); if (!sw) return;
    x.nodes["This computer"] = { name: "This computer", me: true, ip: nb.myIp || "" }; x.nodes[sw] = { ...(x.nodes[sw] || { name: sw }), ...(nb.mgmt && nb.mgmt[0] && !(x.nodes[sw] || {}).ip ? { ip: nb.mgmt[0] } : {}) };
    addLink(x, { a: "This computer", aPort: nb.iface || "", b: sw, bPort: ifShort(nb.portId || ""), via: "heard" }); keep(x); };
  // As wide as the widest row needs, so a small map is drawn at full size instead of shrunk.
  const W = useMemo(() => { const p0 = layout(t, 1000, 150), rows: Record<number, number> = {}; for (const v of Object.values(p0)) rows[v.y] = (rows[v.y] || 0) + 1; return Math.max(640, Math.max(1, ...Object.values(rows)) * 230); }, [t]);
  const pos = useMemo(() => layout(t, W, 150), [t, W]), names = Object.keys(t.nodes), H = Math.max(260, ...Object.values(pos).map(p => p.y + 70));
  const text = () => t.links.map(l => `${l.a} ${l.aPort || "?"}  <->  ${l.b} ${l.bPort || "?"}  (${l.via})`).join("\n");
  const s = sel && t.nodes[sel], sk = s ? kindOf(s) : null;
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfTopo">
    <div className={`${panel} flex flex-wrap items-center gap-2`}>
      <button type="button" id="ncfTopoRead" onClick={fromSessions} disabled={!!busy} className="nct-go h-10 px-4 rounded-[10px] inline-flex items-center gap-2 disabled:opacity-60" style={vars(C)}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}Read neighbours from connected switches</button>
      <button type="button" id="ncfTopoPaste" onClick={() => setShowPaste(v => !v)} className="nc2-btn h-10 px-3.5 rounded-[10px] inline-flex items-center gap-2"><ClipboardPaste className="w-4 h-4" />Paste output</button>
      <button type="button" id="ncfTopoMe" onClick={addMe} className="nc2-btn h-10 px-3.5 rounded-[10px] inline-flex items-center gap-2"><Laptop className="w-4 h-4" />Add this computer</button>
      <span className="flex-1" />{busy && <span className="text-amber-300" role="status">{busy}</span>}
      {names.length > 0 && <><button type="button" onClick={() => { try { navigator.clipboard.writeText(text()); } catch (e) {} }} className="nc2-btn h-10 px-3 rounded-[10px] inline-flex items-center gap-1.5"><Copy className="w-4 h-4" />Copy links</button>
        <button type="button" id="ncfTopoClear" onClick={() => { keep({ nodes: {}, links: [] }); setSel(""); }} className="nc2-btn h-10 px-3 rounded-[10px] inline-flex items-center gap-1.5"><Trash2 className="w-4 h-4" />Clear</button></>}</div>
    {showPaste && <div className={`${panel} space-y-2`}><p className="m-0" style={muted}>Paste <span className="mono">show cdp neighbors detail</span>, <span className="mono">show lldp neighbors detail</span>, <span className="mono">show lldp info remote-device detail</span> or <span className="mono">display lldp neighbor</span> output.</p>
      <textarea aria-label="Neighbour output" id="ncfTopoText" className="nc2-in mono w-full h-40 rounded-[10px] p-3 text-[12px]" value={paste} onChange={(e) => setPaste(e.target.value)} spellCheck={false} />
      <div className="flex gap-2"><input aria-label="Device name" id="ncfTopoName" className="nc2-in h-10 rounded-[10px] px-3 text-[13px] w-72" placeholder={promptName(paste) || "Which device it came from"} value={pname} onChange={(e) => setPname(e.target.value)} />
        <button type="button" id="ncfTopoAdd" onClick={fromPaste} className="nct-go h-10 px-4 rounded-[10px]" style={vars(C)}>Add to the map</button></div></div>}
    {names.length ? <div className="grid gap-3" style={{ gridTemplateColumns: s ? "1fr 300px" : "1fr" }}>
      <div className={`${panel} !p-2 overflow-auto`}><svg id="ncfTopoSvg" viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ maxWidth: "none", display: "block", margin: "0 auto" }} role="img" aria-label="Topology map">
        {t.links.map((l, i) => { const p = pos[l.a], q = pos[l.b]; if (!p || !q) return null; const lab = (u, v, txt) => txt ? <text x={u.x + (v.x - u.x) * 0.36 + 6} y={u.y + (v.y - u.y) * 0.36} fill="#cbd5e1" fontSize="11" fontFamily="ui-monospace,monospace" textAnchor="middle" paintOrder="stroke" stroke="#1a1d21" strokeWidth="4">{txt}</text> : null;
          return <g key={i} data-link={`${l.a}|${l.b}`}><line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={l.via === "heard" ? "#2DD4BF" : "#4b5563"} strokeWidth="2" strokeDasharray={l.via === "heard" ? "5 4" : undefined} />{lab(p, q, l.aPort)}{lab(q, p, l.bPort)}</g>; })}
        {names.map(n => { const p = pos[n]; if (!p) return null; const [, I, c] = kindOf(t.nodes[n]), w = Math.max(120, Math.min(200, n.length * 8 + 44));
          return <g key={n} data-node={n} transform={`translate(${p.x - w / 2},${p.y - 22})`} onClick={() => setSel(sel === n ? "" : n)} style={{ cursor: "pointer" }}>
            <rect width={w} height="44" rx="10" fill="#111417" stroke={sel === n ? "#fff" : c} strokeWidth={sel === n ? 2 : 1.5} />
            <foreignObject x="8" y="12" width="20" height="20"><I width={18} height={18} color={c} /></foreignObject>
            <text x="32" y="20" fill="#f1f5f9" fontSize="12.5" fontWeight="600">{n.length > 22 ? `${n.slice(0, 21)}…` : n}</text>
            <text x="32" y="35" fill="#8a919b" fontSize="10.5" fontFamily="ui-monospace,monospace">{t.nodes[n].ip || ""}</text></g>; })}
      </svg></div>
      {s && <div className={`${panel} space-y-1.5`} id="ncfTopoSel"><div className="flex items-center gap-2"><span style={{ color: sk[2] }}>{(() => { const I = sk[1]; return <I className="w-4 h-4" />; })()}</span><b className="text-white break-all">{s.name}</b></div>
        <div style={muted}>{sk[0]}{s.ip ? <> · <span className="mono">{s.ip}</span></> : null}</div>{s.platform && <div className="text-slate-300">{s.platform}</div>}
        <div className="pt-1 space-y-1">{t.links.filter(l => l.a === sel || l.b === sel).map((l, i) => { const mine = l.a === sel; return <div key={i} className="mono text-[12px]"><span className="text-slate-100">{(mine ? l.aPort : l.bPort) || "?"}</span> <span style={muted}>to</span> {mine ? l.b : l.a} <span style={muted}>{(mine ? l.bPort : l.aPort) || ""}</span></div>; })}</div></div>}
    </div> : <div className={panel} style={muted}>Connect to your core switch (console cable or SSH) and press Read: NetConfig asks it for its CDP and LLDP neighbours and draws them. Connect to more switches, or paste their output, to fill in the rest. Add this computer puts the laptop on the map at the port that "Which port am I on?" heard.</div>}
    {names.length > 0 && <p className="m-0 text-[12px]" style={muted}>{names.length} devices, {t.links.length} links. Click a device for its ports. The map is kept on this computer.</p>}
  </div>;
}
