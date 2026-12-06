// NetConfig toolbox additions (owner, 17 Nov 2026).
// Network scanner: a web page can't ping or scan the network itself, so it asks the connected switch (over the console
// cable) for its ARP and MAC address tables — or reads output pasted from a switch, `arp -a` or nmap — and lists every
// device found: IP, MAC, maker (IEEE registry), VLAN and port. Plus offline tools: PoE budget, transfer time,
// password generator, MAC address formats and common ports.
import { useMemo, useState } from "react";
import { S } from "../lib/live";
import * as C from "./nc";
import { Copy, Radar, Download, KeyRound } from "lucide-react";

const P = { bg: "#1e1e1e", panel: "#252526", line: "#334155", term: "#090d16" };
const inp = "nc2-in h-8 rounded px-2.5 text-xs w-full mono", btn = "nc2-btn inline-flex items-center gap-1.5 h-8 px-3 rounded text-xs font-medium";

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

function Scanner({ live, setNote, addScan, onScanNet = null }) {
  const [pick, setPick] = useState({}), hotel = String(S.adminScope ?? 0);
  const picked = () => (rows || []).filter(r => pick[r.mac]);
  const add = async (asDevices) => { const list = picked(); if (!list.length) return setNote("Tick the devices to add first.");
    const r = await addScan(list, hotel, asDevices), where = asDevices ? "Devices" : "the IP plan"; setNote(`${r.added} added to ${where}${r.filled ? `, ${r.filled} MAC address${r.filled === 1 ? "" : "es"} filled in` : ""}${r.skipped ? `, ${r.skipped} already there${asDevices ? "" : " or without an IP"}` : ""}.`); setPick({}); };
  const [fam, setFam] = useState("ios"), [txt, setTxt] = useState(""), [rows, setRows] = useState(null), [busy, setBusy] = useState(""), [q, setQ] = useState("");
  const lookup = async (list) => { const out = []; for (const r of list) { let v = ""; try { v = (await C.macVendor(r.mac)).vendor || ""; } catch (e) { v = ""; } out.push({ ...r, vendor: v, kind: kindOf(v) }); } return out; };
  const fromText = async (t) => { const p = parseScan(t); setBusy(p.length ? "Looking up makers…" : ""); setRows(p.length ? await lookup(p) : []); setBusy(""); };
  const fromSwitch = async () => { const c = (live()[0] || [])[1]; if (!c) return setNote("Connect a console cable session first (or paste output below).");
    const start = (c.log ? c.log() : "").length; for (const cmd of SCAN[fam]) { c.write(cmd); await new Promise(r => setTimeout(r, 700)); }
    for (let s = 6; s > 0; s--) { setBusy(`Reading the switch's tables… ${s}`); await new Promise(r => setTimeout(r, 1000)); }
    const got = c.log ? c.log().slice(start) : ""; setTxt(got); setBusy(""); if (!got.trim()) return setNote("Nothing came back from the switch. Check you're logged in (privileged mode), then scan again."); await fromText(got); };
  const shown = (rows || []).filter(r => !q || Object.values(r).join(" ").toLowerCase().includes(q.toLowerCase()));
  const csv = () => ["IP,MAC,Maker,Type,VLAN,Port", ...shown.map(r => [r.ip, r.mac, r.vendor, r.kind, r.vlan, r.port].map(x => `"${String(x || "").replace(/"/g, '""')}"`).join(","))].join("\r\n");
  const save = async () => { const data = new Blob([csv()], { type: "text/csv" }), filename = `Network scan ${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.csv`;
    try { if (S.downloads) await S.downloads.save({ filename, data }); else { const a = document.createElement("a"); a.href = URL.createObjectURL(data); a.download = filename; a.click(); } setNote(`${filename} is in your downloads.`); } catch (e) {} };
  return <div className="space-y-3 text-xs" id="ncfScanner">
    {/* The desktop app scans the network itself (IP Scanner, like LanScan; owner, 5 Dec 2026). */}
    {onScanNet && <div className="rounded border border-emerald-800 p-3 flex flex-wrap items-center gap-3" style={{ background: "#1e1e1e" }} id="ncfScanNet"><span className="text-slate-300 flex-1 min-w-[240px]"><b className="text-slate-100">Scan this computer's network.</b> Pings every address and shows each device's IP, MAC, name, maker and open ports.</span>
      <button type="button" id="ncfScanNetGo" onClick={onScanNet} className="h-8 px-4 rounded text-white font-medium bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5"><Radar className="w-4 h-4" />Open IP Scanner</button></div>}
    <p className="text-slate-400">Finds the devices on the network from the switch's own tables: who has which address (ARP), and which port and VLAN each device is on (MAC table).{onScanNet ? "" : " A web page can't ping or scan the network itself."}</p>
    <div className="grid md:grid-cols-[1fr_auto] gap-2 items-end">
      <label className="block space-y-1"><span className="text-slate-400">The connected switch is</span><select id="ncfScanFam" className={inp} value={fam} onChange={(e) => setFam(e.target.value)}>{Object.keys(SCAN).map(k => <option key={k} value={k}>{C.VENDORS[k]}</option>)}</select></label>
      <button type="button" id="ncfScanGo" disabled={!!busy} onClick={fromSwitch} className="h-8 px-4 rounded text-white font-medium bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5 disabled:opacity-60"><Radar className="w-4 h-4" />Scan from the switch</button></div>
    <p className="text-slate-500 mono">Sends: {SCAN[fam].join(" · ")}</p>
    <details className="rounded border border-slate-700 p-2" style={{ background: P.bg }}><summary className="cursor-pointer text-slate-300">Or paste output (from a switch, or from your computer)</summary>
      <textarea id="ncfScanPaste" aria-label="Output to read" className="nc2-in w-full h-28 rounded p-2 mt-2 mono text-[11px]" value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="Paste show ip arp, show mac address-table, display arp, arp -a or nmap output here" />
      <div className="flex flex-wrap items-center gap-2 mt-1"><button type="button" id="ncfScanRead" className={btn} onClick={() => fromText(txt)}>Read it</button>
        <span className="text-slate-500">On your computer:</span>{HOST_CMDS.map(([l, c]) => <button key={l} type="button" title={l} className="px-2 py-0.5 rounded bg-slate-700 mono text-[10px]" onClick={() => { navigator.clipboard && navigator.clipboard.writeText(c); setNote(`Copied: ${c}`); }}>{c.length > 26 ? l : c}</button>)}</div></details>
    {busy && <p className="text-amber-300" role="status">{busy}</p>}
    {rows && <div className="space-y-2"><div className="flex flex-wrap items-center gap-2"><b className="text-slate-200" id="ncfScanCount">{rows.length} device{rows.length === 1 ? "" : "s"} found</b>
        <input aria-label="Filter devices" className={`${inp} !w-48`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter: VLAN, maker, port…" />
        {rows.length > 0 && <><button type="button" className={btn} onClick={() => { navigator.clipboard && navigator.clipboard.writeText(csv()); setNote("The list is copied."); }}><Copy className="w-3.5 h-3.5" />Copy</button><button type="button" id="ncfScanCsv" className={btn} onClick={save}><Download className="w-3.5 h-3.5" />CSV</button></>}</div>
      {rows.length > 0 && addScan && <div className="flex flex-wrap items-center gap-2" id="ncfScanAdd"><span className="text-slate-400">{picked().length} ticked · add to</span>
        <button type="button" id="ncfScanToIp" className={btn} onClick={() => add(false)}>IP plan</button><button type="button" id="ncfScanToDev" className={btn} onClick={() => add(true)}>Devices</button></div>}
      {!rows.length ? <p className="text-slate-400">No MAC addresses were found in that output. Run it in privileged mode (enable), and make sure paging is off.</p>
        : <div className="max-h-72 overflow-auto rounded border border-slate-700"><table className="w-full text-[11px]" id="ncfScanTable"><thead className="sticky top-0" style={{ background: P.panel }}><tr><th className="px-2 py-1"><input type="checkbox" aria-label="Tick every device shown" checked={shown.length > 0 && shown.every(r => pick[r.mac])} onChange={(e) => setPick(e.target.checked ? Object.fromEntries(shown.map(r => [r.mac, true])) : {})} /></th>{["IP", "MAC", "Maker", "Type", "VLAN", "Port"].map(h => <th key={h} className="text-left px-2 py-1 font-semibold text-slate-300">{h}</th>)}</tr></thead>
          <tbody>{shown.map(r => <tr key={r.mac} data-mac={r.mac} className="border-t border-slate-800"><td className="px-2 py-1"><input type="checkbox" aria-label={`Tick ${r.ip || r.mac}`} checked={!!pick[r.mac]} onChange={(e) => setPick({ ...pick, [r.mac]: e.target.checked })} /></td><td className="px-2 py-1 mono">{r.ip || "–"}</td><td className="px-2 py-1 mono">{r.mac}</td><td className="px-2 py-1">{r.vendor || "–"}</td><td className="px-2 py-1 text-slate-400">{r.kind || ""}</td><td className="px-2 py-1">{r.vlan}</td><td className="px-2 py-1 mono">{r.port}</td></tr>)}</tbody></table></div>}</div>}
  </div>;
}

// ---- offline tools ----
const PORTS = [[20, "TCP", "FTP data"], [21, "TCP", "FTP"], [22, "TCP", "SSH, SFTP, SCP"], [23, "TCP", "Telnet (unencrypted)"], [25, "TCP", "SMTP mail"], [49, "TCP", "TACACS+"], [53, "TCP/UDP", "DNS"], [67, "UDP", "DHCP server"], [68, "UDP", "DHCP client"], [69, "UDP", "TFTP"],
  [80, "TCP", "HTTP"], [110, "TCP", "POP3"], [123, "UDP", "NTP time"], [137, "UDP", "NetBIOS name"], [143, "TCP", "IMAP"], [161, "UDP", "SNMP"], [162, "UDP", "SNMP trap"], [389, "TCP", "LDAP"], [443, "TCP", "HTTPS"], [445, "TCP", "SMB file sharing"],
  [500, "UDP", "IPsec IKE"], [514, "UDP", "Syslog"], [587, "TCP", "SMTP submission"], [636, "TCP", "LDAPS"], [993, "TCP", "IMAPS"], [1194, "UDP", "OpenVPN"], [1433, "TCP", "SQL Server"], [1645, "UDP", "RADIUS (old)"], [1812, "UDP", "RADIUS auth"], [1813, "UDP", "RADIUS accounting"],
  [3306, "TCP", "MySQL"], [3389, "TCP", "RDP remote desktop"], [4500, "UDP", "IPsec NAT-T"], [5060, "UDP/TCP", "SIP (IP phones)"], [5061, "TCP", "SIP over TLS"], [5432, "TCP", "PostgreSQL"], [8080, "TCP", "HTTP alternate, UniFi device inform"], [8291, "TCP", "MikroTik Winbox"], [8443, "TCP", "HTTPS alternate"], [8728, "TCP", "MikroTik API"],
  [8880, "TCP", "UniFi guest portal"], [10443, "TCP", "Fortinet SSL VPN (common)"], [554, "TCP", "RTSP cameras"], [37777, "TCP", "Dahua cameras"], [8000, "TCP", "Hikvision SDK"]];
const POE = [["IP phone", 6.5], ["IP phone with colour screen", 12], ["Wi-Fi 6 access point", 25.5], ["Wi-Fi 7 access point", 45], ["Indoor camera", 7], ["PTZ / outdoor camera", 25.5], ["Door phone / access control", 12], ["Digital signage player", 25.5]];
function MoreTools({ setNote }) {
  const [poe, setPoe] = useState(POE.map(([l, w]) => ({ l, w, n: 0 }))), [budget, setBudget] = useState(370);
  const used = poe.reduce((a, x) => a + (x.w as any) * (Number(x.n) || 0), 0), pct = budget ? Math.round(100 * used / budget) : 0;
  const [size, setSize] = useState("2"), [unit, setUnit] = useState("GB"), [speed, setSpeed] = useState("100");
  const bits = (Number(size) || 0) * { MB: 8e6, GB: 8e9, TB: 8e12 }[unit], secs = bits / ((Number(speed) || 1) * 1e6 * 0.9), tt = secs < 60 ? `${secs.toFixed(1)} seconds` : secs < 3600 ? `${(secs / 60).toFixed(1)} minutes` : `${(secs / 3600).toFixed(1)} hours`;
  const [len, setLen] = useState(20), [pw, setPw] = useState(""), gen = () => { const A = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!#%+-=?@_"; let t = ""; for (let k = 0; k < 50; k++) { const r = crypto.getRandomValues(new Uint32Array(len)); t = Array.from(r, x => A[x % A.length]).join(""); if (/[A-Z]/.test(t) && /[a-z]/.test(t) && /\d/.test(t) && /[^A-Za-z0-9]/.test(t)) break; } setPw(t); }; // every kind of character, every time
  const [mac, setMac] = useState("00:1A:2B:3C:4D:5E"), h = String(mac).toLowerCase().replace(/[^0-9a-f]/g, ""), ok = h.length === 12;
  const [pq, setPq] = useState(""), plist = PORTS.slice().sort((a: any, b: any) => a[0] - b[0]).filter(([n, , d]) => !pq || `${n} ${d}`.toLowerCase().includes(pq.toLowerCase()));
  const card = "rounded-xl p-3 space-y-2 border border-slate-700";
  return <div className="grid gap-3 lg:grid-cols-2 text-xs" id="ncfMoreTools">
    <section className={card} style={{ background: P.panel }} id="ncfPoe"><h3 className="font-bold text-sm">PoE budget</h3>
      <label className="flex items-center gap-2"><span className="text-slate-400">Switch PoE budget (W)</span><input aria-label="PoE budget" type="number" className={`${inp} !w-24`} value={budget} onChange={(e) => setBudget(+e.target.value)} /></label>
      {poe.map((x, i) => <div key={x.l} className="flex items-center gap-2"><input aria-label={`How many: ${x.l}`} type="number" min="0" className={`${inp} !w-16`} value={x.n} onChange={(e) => setPoe((poe.map((y, j) => j === i ? { ...y, n: e.target.value } : y) as any))} /><span className="flex-1">{x.l}</span><span className="text-slate-400">{x.w} W each</span></div>)}
      <p id="ncfPoeOut" className={pct > 100 ? "text-red-400 font-semibold" : pct > 80 ? "text-amber-300" : "text-emerald-400"}>{used.toFixed(1)} W of {budget} W ({pct}%){pct > 100 ? ": over budget, some ports won't get power." : pct > 80 ? ": close to the limit; keep 20% spare." : ""}</p>
      <p className="text-slate-500">Typical maximum draw; check each device's data sheet.</p></section>
    <section className={card} style={{ background: P.panel }}><h3 className="font-bold text-sm">Transfer time</h3>
      <div className="flex gap-2"><input aria-label="Size" className={`${inp} !w-24`} value={size} onChange={(e) => setSize(e.target.value)} /><select aria-label="Unit" className={`${inp} !w-20`} value={unit} onChange={(e) => setUnit(e.target.value)}><option>MB</option><option>GB</option><option>TB</option></select>
        <span className="self-center text-slate-400">at</span><input aria-label="Speed in Mbit/s" className={`${inp} !w-24`} value={speed} onChange={(e) => setSpeed(e.target.value)} /><span className="self-center text-slate-400">Mbit/s</span></div>
      <p id="ncfXfer" className="text-emerald-400">About {tt} (at 90% of the line speed).</p>
      <h3 className="font-bold text-sm pt-2">Strong password</h3>
      <div className="flex gap-2"><input aria-label="Length" type="number" min="12" max="64" className={`${inp} !w-20`} value={len} onChange={(e) => setLen(Math.max(12, Math.min(64, +e.target.value || 20)))} /><button type="button" id="ncfPwGo" className={btn} onClick={gen}><KeyRound className="w-3.5 h-3.5" />Make one</button>
        {pw && <button type="button" className={btn} onClick={() => { navigator.clipboard && navigator.clipboard.writeText(pw); setNote("The password is copied. Keep it in the Vault."); }}><Copy className="w-3.5 h-3.5" />Copy</button>}</div>
      {pw && <p id="ncfPw" className="mono break-all text-amber-200">{pw}</p>}
      <p className="text-slate-500">Made on this computer and not kept anywhere. Store it in NetConfig's Vault.</p></section>
    <section className={card} style={{ background: P.panel }}><h3 className="font-bold text-sm">MAC address formats</h3>
      <input aria-label="MAC address" className={inp} value={mac} onChange={(e) => setMac(e.target.value)} />
      {ok ? <table className="w-full" id="ncfMacFmt"><tbody>{[["Colons", h.match(/../g).join(":")], ["Dashes (Windows)", h.toUpperCase().match(/../g).join("-")], ["Cisco", h.match(/..../g).join(".")], ["HPE Comware / Huawei", h.match(/..../g).join("-")], ["AOS-S", `${h.slice(0, 6)}-${h.slice(6)}`], ["Plain", h.toUpperCase()]].map(([k, v]) => <tr key={k}><th className="text-left font-normal text-slate-400 pr-2">{k}</th><td className="mono">{v}</td></tr>)}</tbody></table>
        : <p className="text-slate-400">Type 12 hex digits in any format.</p>}</section>
    <section className={card} style={{ background: P.panel }}><h3 className="font-bold text-sm">Common ports</h3>
      <input aria-label="Find a port" className={inp} value={pq} onChange={(e) => setPq(e.target.value)} placeholder="22, ssh, radius, camera…" />
      <div className="max-h-40 overflow-y-auto"><table className="w-full" id="ncfPorts"><tbody>{plist.map(([n, pr, d], i) => <tr key={i}><td className="mono pr-2">{n}</td><td className="text-slate-400 pr-2">{pr}</td><td>{d}</td></tr>)}</tbody></table></div></section>
  </div>;
}
export { Scanner, MoreTools };
