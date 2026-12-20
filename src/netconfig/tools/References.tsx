// NetConfig toolbox additions (owner, 17 Nov 2026).
// Network scanner: a web page can't ping or scan the network itself, so it asks the connected switch (over the console
// cable) for its ARP and MAC address tables — or reads output pasted from a switch, `arp -a` or nmap — and lists every
// device found: IP, MAC, maker (IEEE registry), VLAN and port. Plus offline tools: PoE budget, transfer time,
// and common ports; the password generator is its own tool (PasswordGen). (MAC address formats are in Find a device.)
import { useMemo, useState } from "react";
import { S } from "../../lib/live";
import * as C from "../nc";
import { Copy, Radar, Download, KeyRound } from "lucide-react";
import { P, inpWide as inp, btn } from "../theme";


// ---- scanner ----
export const SCAN = {
  ios: ["terminal length 0", "show ip arp", "show mac address-table"], cbs: ["terminal datadump", "show arp", "show mac address-table"],
  aruba: ["no page", "show arp", "show mac-address-table"], aoss: ["no page", "show arp", "show mac-address"],
  comware: ["screen-length disable", "display arp", "display mac-address"], huawei: ["screen-length 0 temporary", "display arp", "display mac-address"],
  junos: ["set cli screen-length 0", "show arp no-resolve", "show ethernet-switching table"], mikrotik: ["/ip arp print without-paging", "/interface bridge host print without-paging"],
  fortios: ["get system arp", "diagnose switch-controller switch-info mac-table"],
};
// The IP Scanner asks no "which switch is it" (owner, 5 Dec 2026: "why I need to select the switch, no need to chose"):
// the make is read from the console's own prompt, and a "name#" prompt gets every read-only command those makes use.
export function scanCmds(log) {
  const last = String(log || "").replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").trimEnd().split(/\r?\n/).pop() || "";
  if (/\[[^\]]*@[^\]]*\]\s*>$/.test(last)) return SCAN.mikrotik;
  if (/^\S+@\S+[>#%]$/.test(last)) return SCAN.junos;
  if (/^[<[][^>\]]+[>\]]$/.test(last)) return ["screen-length 0 temporary", "screen-length disable", "display arp", "display mac-address"];
  if (/^\S+ [#$]$/.test(last)) return SCAN.fortios;
  return ["terminal length 0", "terminal datadump", "no page", "show ip arp", "show arp", "show mac address-table", "show mac-address-table", "show mac-address"];
}
const HOST_CMDS = [["Windows (who this computer has talked to)", "arp -a"], ["Windows: wake the whole /24 first", "for /L %i in (1,1,254) do @ping -n 1 -w 100 192.168.1.%i >nul"], ["macOS / Linux", "arp -a"], ["nmap (ping sweep)", "nmap -sn 192.168.1.0/24"]];
const normMac = (m) => { const h = String(m).toLowerCase().replace(/[^0-9a-f]/g, ""); return h.length === 12 ? h.match(/../g).join(":") : null; };
const MAC_RE = /\b([0-9a-f]{2}([:-])[0-9a-f]{2}(?:\2[0-9a-f]{2}){4}|[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}|[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}|[0-9a-f]{6}-[0-9a-f]{6})\b/i;
const IP_RE = /\b((?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3})\b/;
const PORT_RE = /\b((?:Gi|Fa|Te|Tw|Fo|Hu|GigabitEthernet|FastEthernet|TenGigabitEthernet|Ten-GigabitEthernet|XGigabitEthernet|XGE|GE|Eth|Ethernet)[\d/.:-]+|\d+\/\d+\/\d+|ge-\d+\/\d+\/\d+(?:\.\d+)?|xe-\d+\/\d+\/\d+(?:\.\d+)?|ether\d+|sfp-sfpplus\d+|sfp\d+|bond\d+|Po\d+|Port-channel\d+|Bridge-Aggregation\d+|Eth-Trunk\d+|ae\d+|lag ?\d+|Trk\d+|port\d+)\b/i;
export function parseScan(text) {
  const by = new Map();
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, ""), mm = line.match(MAC_RE); if (!mm) continue; const mac = normMac(mm[1]); if (!mac || mac === "ff:ff:ff:ff:ff:ff" || /^(01:00:5e|33:33)/.test(mac)) continue;
    const ip = (line.match(IP_RE) || [])[1]; let pt = (line.replace(mm[1], " ").replace(ip || "\u0000", " ").match(PORT_RE) || [])[1];
    // The VLAN, by each vendor's table layout: "Vlan10" / "vlan10" / "Vlanif10" anywhere; AOS-S "MAC port VLAN";
    // Cisco/Aruba MAC table "VLAN MAC …"; Comware/Huawei "IP MAC VLAN port" and "MAC VLAN …".
    const rest = line.slice(line.indexOf(mm[1]) + mm[1].length).trim().split(/\s+/), num = (x) => /^\d{1,4}$/.test(x || "");
    let vl = (line.match(/\b(?:vlan|vlanif|vlan-interface)\s*(\d{1,4})\b/i) || [])[1];
    if (!vl && !ip && num(rest[0]) && num(rest[1])) { pt = pt || rest[0]; vl = rest[1]; }
    else if (!vl && !ip && /^\s*\d{1,4}\s/.test(line)) vl = line.trim().split(/\s+/)[0];
    else if (!vl && num(rest[0])) vl = rest[0];
    const r = by.get(mac) || { mac, ip: "", vlan: "", port: "", seen: 0 }; if (ip && !r.ip) r.ip = ip; if (pt && !/^Vlan/i.test(pt)) r.port = r.port || pt; if (vl && +vl >= 1 && +vl <= 4094 && !r.vlan) r.vlan = vl; r.seen++; by.set(mac, r);
  }
  return [...by.values()].sort((a, b) => (C.subnet(a.ip || "255.255.255.255") || {}).netInt - (C.subnet(b.ip || "255.255.255.255") || {}).netInt || a.mac.localeCompare(b.mac));
}
const KIND = [[/cisco|aruba|hewlett|hpe|juniper|fortinet|mikrotik|routerboard|ubiquiti|tp-link|huawei|h3c|ruijie|extreme|netgear|meraki|zyxel/i, "Network device"], [/hikvision|dahua|axis|hanwha|uniview|vivotek/i, "Camera"],
  [/yealink|polycom|poly|grandstream|snom|avaya|mitel|fanvil|alcatel/i, "IP phone"], [/apple|samsung|xiaomi|huawei device|oppo|vivo|google|oneplus/i, "Phone or tablet"], [/lg electronics|sony|tcl|hisense|philips|vizio|roku|amino|samsung electronics/i, "TV or set-top box"],
  [/hp inc|canon|epson|brother|xerox|ricoh|kyocera|lexmark|zebra|star micronics/i, "Printer"], [/ingenico|verifone|pax|castles|newland/i, "Payment terminal"], [/intel|dell|lenovo|asustek|micro-star|gigabyte|realtek|liteon|azurewave/i, "PC or laptop"], [/vmware|microsoft|xensource|qemu|proxmox/i, "Virtual machine"]];
export const kindOf = (v) => (KIND.find(([r]: any) => r.test(v || "")) || [, ""])[1];


// ---- offline tools ----
const PORTS = [[20, "TCP", "FTP data"], [21, "TCP", "FTP"], [22, "TCP", "SSH, SFTP, SCP"], [23, "TCP", "Telnet (unencrypted)"], [25, "TCP", "SMTP mail"], [49, "TCP", "TACACS+"], [53, "TCP/UDP", "DNS"], [67, "UDP", "DHCP server"], [68, "UDP", "DHCP client"], [69, "UDP", "TFTP"],
  [80, "TCP", "HTTP"], [110, "TCP", "POP3"], [123, "UDP", "NTP time"], [137, "UDP", "NetBIOS name"], [143, "TCP", "IMAP"], [161, "UDP", "SNMP"], [162, "UDP", "SNMP trap"], [389, "TCP", "LDAP"], [443, "TCP", "HTTPS"], [445, "TCP", "SMB file sharing"],
  [500, "UDP", "IPsec IKE"], [514, "UDP", "Syslog"], [587, "TCP", "SMTP submission"], [636, "TCP", "LDAPS"], [993, "TCP", "IMAPS"], [1194, "UDP", "OpenVPN"], [1433, "TCP", "SQL Server"], [1645, "UDP", "RADIUS (old)"], [1812, "UDP", "RADIUS auth"], [1813, "UDP", "RADIUS accounting"],
  [3306, "TCP", "MySQL"], [3389, "TCP", "RDP remote desktop"], [4500, "UDP", "IPsec NAT-T"], [5060, "UDP/TCP", "SIP (IP phones)"], [5061, "TCP", "SIP over TLS"], [5432, "TCP", "PostgreSQL"], [8080, "TCP", "HTTP alternate, UniFi device inform"], [8291, "TCP", "MikroTik Winbox"], [8443, "TCP", "HTTPS alternate"], [8728, "TCP", "MikroTik API"],
  [8880, "TCP", "UniFi guest portal"], [10443, "TCP", "Fortinet SSL VPN (common)"], [554, "TCP", "RTSP cameras"], [37777, "TCP", "Dahua cameras"], [8000, "TCP", "Hikvision SDK"]];
const POE = [["IP phone", 6.5], ["IP phone with colour screen", 12], ["Wi-Fi 6 access point", 25.5], ["Wi-Fi 7 access point", 45], ["Indoor camera", 7], ["PTZ / outdoor camera", 25.5], ["Door phone / access control", 12], ["Digital signage player", 25.5]];
// Handy references were one tab with four boxes; each is its own tool and tab now (owner, 20 Dec 2026: "separate
// transfer time, and common port", after the VLSM planner and the password generator were split out).
const fmt = (secs) => secs < 60 ? `${secs.toFixed(1)} seconds` : secs < 3600 ? `${(secs / 60).toFixed(1)} minutes` : `${(secs / 3600).toFixed(1)} hours`;
function PoeBudget() {
  const [poe, setPoe] = useState(POE.map(([l, w]) => ({ l, w, n: 0 }))), [budget, setBudget] = useState(370);
  const used = poe.reduce((a, x) => a + (x.w as any) * (Number(x.n) || 0), 0), pct = budget ? Math.round(100 * used / budget) : 0;
  const card = "rounded-[14px] p-4 space-y-2 border border-[#2a2e34]";
  return <div className="px-6 pb-6 grid gap-4 text-xs max-w-3xl" id="ncfPoeTool">
    <section className={card} style={{ background: P.panel }} id="ncfPoe"><h3 className="font-bold text-sm">PoE budget</h3>
      <label className="flex items-center gap-2"><span className="text-slate-400">Switch PoE budget (W)</span><input aria-label="PoE budget" type="number" className={`${inp} !w-24`} value={budget} onChange={(e) => setBudget(+e.target.value)} /></label>
      {poe.map((x, i) => <div key={x.l} className="flex items-center gap-2"><input aria-label={`How many: ${x.l}`} type="number" min="0" className={`${inp} !w-16`} value={x.n} onChange={(e) => setPoe((poe.map((y, j) => j === i ? { ...y, n: e.target.value } : y) as any))} /><span className="flex-1">{x.l}</span><span className="text-slate-400">{x.w} W each</span></div>)}
      <p id="ncfPoeOut" className={pct > 100 ? "text-red-400 font-semibold" : pct > 80 ? "text-amber-300" : "text-emerald-400"}>{used.toFixed(1)} W of {budget} W ({pct}%){pct > 100 ? ": over budget, some ports won't get power." : pct > 80 ? ": close to the limit; keep 20% spare." : ""}</p>
      <p className="text-slate-500">Typical maximum draw; check each device's data sheet.</p></section>
  </div>;
}
function TransferTime() {
  const [size, setSize] = useState("2"), [unit, setUnit] = useState("GB"), [speed, setSpeed] = useState("100");
  const bits = (Number(size) || 0) * { MB: 8e6, GB: 8e9, TB: 8e12 }[unit], tt = fmt(bits / ((Number(speed) || 1) * 1e6 * 0.9));
  const card = "rounded-[14px] p-4 space-y-2 border border-[#2a2e34]";
  return <div className="px-6 pb-6 grid gap-4 text-xs max-w-3xl" id="ncfXferTool">
    <section className={card} style={{ background: P.panel }}><h3 className="font-bold text-sm">Transfer time</h3>
      <div className="flex gap-2"><input aria-label="Size" className={`${inp} !w-24`} value={size} onChange={(e) => setSize(e.target.value)} /><select aria-label="Unit" className={`${inp} !w-20`} value={unit} onChange={(e) => setUnit(e.target.value)}><option>MB</option><option>GB</option><option>TB</option></select>
        <span className="self-center text-slate-400">at</span><input aria-label="Speed in Mbit/s" className={`${inp} !w-24`} value={speed} onChange={(e) => setSpeed(e.target.value)} /><span className="self-center text-slate-400">Mbit/s</span></div>
      <p id="ncfXfer" className="text-emerald-400">About {tt} (at 90% of the line speed).</p>
      <table className="w-full max-w-md" id="ncfXferTable"><tbody>{[10, 100, 1000, 10000].map(m => <tr key={m}><td className="text-slate-400 pr-3">{m >= 1000 ? `${m / 1000} Gbit/s` : `${m} Mbit/s`}</td><td className="mono">{fmt(bits / (m * 1e6 * 0.9))}</td></tr>)}</tbody></table></section>
  </div>;
}
function CommonPorts() {
  const [pq, setPq] = useState(""), plist = PORTS.slice().sort((a: any, b: any) => a[0] - b[0]).filter(([n, , d]) => !pq || `${n} ${d}`.toLowerCase().includes(pq.toLowerCase()));
  const card = "rounded-[14px] p-4 space-y-2 border border-[#2a2e34]";
  return <div className="px-6 pb-6 grid gap-4 text-xs" id="ncfPortsTool">
    <section className={card} style={{ background: P.panel }}><h3 className="font-bold text-sm">Common ports <span className="font-normal text-slate-500">({plist.length} of {PORTS.length})</span></h3>
      <input aria-label="Find a port" className={inp} value={pq} onChange={(e) => setPq(e.target.value)} placeholder="22, ssh, radius, camera…" />
      <div className="max-h-[60vh] overflow-y-auto"><table className="w-full" id="ncfPorts"><tbody>{plist.map(([n, pr, d], i) => <tr key={i}><td className="mono pr-2">{n}</td><td className="text-slate-400 pr-2">{pr}</td><td>{d}</td></tr>)}</tbody></table></div></section>
  </div>;
}
// Password generator: its own tool and tab (owner, 20 Dec 2026: "strong password is duplicate with password gen?").
// It was a box inside Handy references, which the Password generator card opened.
const SETS = { upper: "ABCDEFGHJKLMNPQRSTUVWXYZ", lower: "abcdefghijkmnopqrstuvwxyz", digits: "23456789", symbols: "!#%+-=?@_" };
export function makePassword(len: number, use = { upper: true, lower: true, digits: true, symbols: true }) {
  const on = Object.keys(SETS).filter(k => use[k]), A = on.map(k => SETS[k]).join("") || SETS.lower; let t = "";
  for (let k = 0; k < 50; k++) { const r = crypto.getRandomValues(new Uint32Array(len)); t = Array.from(r, x => A[x % A.length]).join(""); if (on.every(c => [...t].some(ch => SETS[c].includes(ch)))) break; }
  return { pw: t, bits: Math.round(len * Math.log2(A.length)) }; // every kind of character chosen, every time
}
function PasswordGen({ setNote }) {
  const [len, setLen] = useState(20), [use, setUse] = useState({ upper: true, lower: true, digits: true, symbols: true }), [r, setR] = useState(() => makePassword(20));
  const gen = (l = len, u = use) => setR(makePassword(l, u)), strength = r.bits >= 100 ? ["Very strong", "#34D399"] : r.bits >= 70 ? ["Strong", "#34D399"] : r.bits >= 50 ? ["Fair", "#FBBF24"] : ["Weak", "#F87171"];
  const card = "rounded-[14px] p-4 space-y-3 border border-[#2a2e34]";
  return <div className="px-6 pb-6 grid gap-4 text-[13px]" id="ncfPwTool">
    <section className={card} style={{ background: P.panel }}>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-slate-400">Length<input aria-label="Length" type="number" min="12" max="64" className={`${inp} !w-20`} value={len} onChange={(e) => { const l = Math.max(12, Math.min(64, +e.target.value || 20)); setLen(l); gen(l); }} /></label>
        {[["upper", "A-Z"], ["lower", "a-z"], ["digits", "2-9"], ["symbols", "!#%@"]].map(([k, l]) => <label key={k} className="flex items-center gap-1.5 text-slate-300"><input type="checkbox" checked={use[k]} onChange={(e) => { const u = { ...use, [k]: e.target.checked }; if (!Object.values(u).some(Boolean)) return; setUse(u); gen(len, u); }} />{l}</label>)}
      </div>
      <p id="ncfPw" className="mono break-all text-[18px] text-amber-200 rounded-[10px] px-3 py-2.5" style={{ background: "#0f1113", border: "1px solid #343a41" }}>{r.pw}</p>
      <div className="flex flex-wrap items-center gap-2"><button type="button" id="ncfPwGo" className={btn} onClick={() => gen()}><KeyRound className="w-3.5 h-3.5" />Make another</button>
        <button type="button" className={btn} onClick={() => { navigator.clipboard && navigator.clipboard.writeText(r.pw); setNote("The password is copied. Keep it in the Vault."); }}><Copy className="w-3.5 h-3.5" />Copy</button>
        <span id="ncfPwStrength" className="ml-auto text-[12px]" style={{ color: strength[1] }}>{strength[0]} ({r.bits} bits)</span></div>
      <p className="text-slate-500">Made on this computer and not kept anywhere. Store it in NetConfig's Vault. Look-alike characters (0, O, 1, l, I) are left out.</p></section>
  </div>;
}
export { PoeBudget, TransferTime, CommonPorts, PasswordGen };
