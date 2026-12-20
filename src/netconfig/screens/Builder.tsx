import { useState } from "react";
import { S } from "../../lib/live";
import * as C from "../nc";
import { MORE_NEED, MORE_LABELS } from "../more";
import { DevicePick } from "./DevicePick";
import { Copy, Send } from "lucide-react";
import { P, btn, inp } from "../shared";

// ---------- config builder ----------
export function Builder({ vlans, prefixes, sendTo, setNote, devices = [] }) {
  const [o, setO] = useState({ dev: "", noCli: false, vendor: "ios", task: "vlans", mgmtVlan: "99", mgmtIp: "10.99.0.11/24", mgmtGw: "", voiceVlan: "", port2: "", priority: "", ntp: "", syslog: "", community: "", maxMac: "", nexthop: "", hotel: String(S.adminScope ?? 0), vlan: "", port: "", native: 1, allowed: "", network: "", gateway: "", dns: "8.8.8.8", tftp: "", file: "", hostname: "", user: "" });
  const V = vlans.filter(v => String(v.hotel) === o.hotel).sort((a, b) => a.vid - b.vid).map(v => ({ id: v.vid, name: v.name }));
  const pf = prefixes.find(p => String(p.hotel) === o.hotel && String(p.vlan) === String(o.vlan || (V[0] || {}).id));
  const out = C.generate(o.vendor, o.task, { ...o, vlans: V.length ? V : [{ id: 10, name: "Staff" }, { id: 20, name: "Guest" }], allowed: String(o.allowed).split(/[ ,]+/).map(Number).filter(Boolean), gateway: o.gateway || (pf ? `${pf.gateway}/${pf.cidr.split("/")[1]}` : ""), network: o.network || (pf ? pf.cidr : ""), router: pf && pf.gateway });
  const f = (k, label, ph = "") => <label className="block space-y-1"><span>{label}</span><input aria-label={label} className={inp} value={o[k]} placeholder={ph} onChange={(e) => setO({ ...o, [k]: e.target.value })} /></label>;
  const need = { vlans: [], trunk: ["port", "allowed", "native"], access: ["port", "vlan"], svi: ["vlan", "gateway"], dhcp: ["vlan", "network", "dns"], upgrade: ["tftp", "file"], harden: ["hostname", "user"], mgmt: ["mgmtVlan", "mgmtIp", "mgmtGw"], save: [], ...MORE_NEED }[o.task];
  const LBL = { port: ["Port", "Gi1/0/1, 1/1/1, ether2…"], allowed: ["Allowed VLANs", "empty: every VLAN"], native: ["Native VLAN", "1"], vlan: ["VLAN", ""], gateway: ["Gateway address/prefix", "10.10.0.1/24"], network: ["Pool network", "10.10.0.0/24"], dns: ["DNS server", "8.8.8.8"], tftp: ["TFTP server", "10.99.0.5"], file: ["Firmware file", "image.bin"], hostname: ["Hostname", "SW1"], user: ["Admin user", "netadmin"], mgmtVlan: ["Management VLAN", "99"], mgmtIp: ["Management address/prefix", "10.99.0.11/24"], mgmtGw: ["Gateway", "first address if empty"], ...MORE_LABELS };
  return <div className="p-4 grid gap-4 lg:grid-cols-[18rem_1fr]" id="ncfBuilder">
    <div className="space-y-2 text-xs"><h2 className="font-bold text-sm">Config builder</h2>
      <label className="block space-y-1"><span>Device</span><input id="ncfBuildDev" readOnly className={inp} value={o.dev} placeholder="Choose from the list below (optional)" /></label>
      <DevicePick value={o.dev} own={devices.filter(d => String(d.hotel) === o.hotel)} onPick={(d) => setO(x => ({ ...x, dev: d.name, noCli: !(d.cli && C.VENDORS[d.cli]), vendor: d.cli && C.VENDORS[d.cli] ? d.cli : x.vendor }))} />
      {o.dev && o.noCli && <p className="text-amber-300" id="ncfBuildNoCli">The builder has no commands for this device yet. Open More › Setup guide for it, or choose the vendor below yourself.</p>}
      <label className="block space-y-1"><span>Vendor</span><select id="ncfVendor" className={inp} value={o.vendor} onChange={(e) => setO({ ...o, vendor: e.target.value, noCli: false })}>{Object.entries(C.VENDORS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="block space-y-1"><span>Task</span><select id="ncfTask" className={inp} value={o.task} onChange={(e) => setO({ ...o, task: e.target.value })}>{Object.entries(C.TASKS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      {!V.length && <p style={{ color: P.muted }}>The IP plan has no VLANs yet, so an example (10 Staff, 20 Guest) is used.</p>}
      {need.map(k => k === "vlan" ? <label key={k} className="block space-y-1"><span>VLAN</span><select className={inp} value={o.vlan} onChange={(e) => setO({ ...o, vlan: e.target.value })}>{(V.length ? V : [{ id: 10, name: "Staff" }]).map(v => <option key={v.id} value={v.id}>{v.id} {v.name}</option>)}</select></label> : <div key={k}>{(f as any)(k, ...LBL[k])}</div>)}
    </div>
    <div className="space-y-2 min-w-0"><pre id="ncfOut" className="text-xs font-mono rounded-lg p-3 min-h-[12rem] whitespace-pre-wrap break-words overflow-x-auto" style={{ background: P.term, color: "#D1FAE5" }}>{out}</pre>
      <div className="flex flex-wrap gap-2"><button type="button" className={btn} onClick={() => { navigator.clipboard && navigator.clipboard.writeText(out); setNote("The config is copied."); }}><Copy className="w-4 h-4" />Copy</button>
        <button type="button" className={btn} onClick={() => sendTo(out)}><Send className="w-4 h-4" />Send to console</button></div>
      <p className="text-xs" style={{ color: P.muted }}>Follows each vendor's documented commands. Check them against the firmware on your device, and try them on one port first.</p></div>
  </div>;
}

// ---------- the switch setup helper, in AiHelper.tsx ----------
