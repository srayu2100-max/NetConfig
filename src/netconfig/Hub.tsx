// NetConfig › Tools (owner, 6 Dec 2026: "rank every thing and redesign tools", then "do it all" on the drafted design).
// Tools is a tab of its own, not a pop-up: search, the six most used tools, then five groups, each tool ranked by how
// often hotel IT reaches for it. Three tools are new screens made from the old ones: Check a host (Ping, Traceroute and
// Port check on one target), Find a device (maker, switch port and VLAN of a MAC or IP, plus the whole switch table) and
// the WiFi analyzer (Wifi.tsx). Every card keeps its data-tool name, so a tool is found the same way it always was.
import { useEffect, useMemo, useState } from "react";
import { Search, Radar, Copy } from "lucide-react";
import * as C from "./nc";
import { parseScan, SCAN, Scanner } from "./Tools2";
import { desktopNet, RealTool } from "./DesktopNet";

const P = { bg: "#121417", panel: "#1a1d21", line: "#2c3036" };
const inp = "nc2-in h-8 rounded px-2.5 text-xs mono", btn = "nc2-btn inline-flex items-center gap-1.5 h-8 px-3 rounded text-xs font-medium";

// [data-tool, name, what it does, group, rank, tag, search words]
export const TOOLS: [string, string, string, string, number, string, string][] = [
  ["ipscan", "IP Scanner", "Every device on a network: IP, MAC, maker, name, open ports, in the IP plan or not.", "find", 1, "Merged", "lan scan network scanner arp nmap devices"],
  ["check", "Check a host", "Ping, Traceroute and Port check on one screen, with the same target.", "test", 2, "Merged", "ping traceroute tracert port scan nmap reachable"],
  ["find", "Find a device", "Type a MAC or IP: the maker, the switch port and the VLAN it is on.", "find", 3, "Merged", "mac address vendor oui maker port vlan where plugged"],
  ["subnet", "Subnet calculator", "Network, mask, wildcard, first and last host, broadcast, hosts.", "plan", 4, "", "ip calculator cidr mask wildcard"],
  ["tftp", "TFTP server", "Firmware upgrades and config backups for switches and phones.", "serve", 5, "Desktop", "firmware upgrade backup tftpd64 ftp"],
  ["ipam", "IP plan", "Your VLANs and subnets, with every planned address.", "plan", 7, "", "ipam vlan subnet addresses"],
  ["wifi", "Wi-Fi and LAN test", "Download, upload, latency and jitter, websites and video, room by room, with PDF reports.", "test", 8, "New", "speed test wifi lan bandwidth latency jitter video website report room"],
  ["syslog", "Syslog server", "Collects the log messages switches and firewalls send.", "serve", 9, "Desktop", "logs syslog"],
  ["heatmap", "Floor heatmap", "Load a floor plan and walk it: a map of WiFi signal and speed, with planned access points and a PDF report.", "test", 8.5, "New", "wifi wireless heatmap heat map floor plan survey walk coverage signal dead spot netspot ekahau access point ap planning"],
  ["wifian", "WiFi analyzer", "Networks and channels around you, roaming, and a speed test.", "find", 10, "New", "wireless wlan ssid bssid channel netspot speed iperf"],
  ["vlsm", "VLSM planner", "Splits one network into right-sized subnets, each with its gateway.", "plan", 11, "", "vlsm subnetting split"],
  ["poe", "PoE budget", "Can the switch power all its phones, access points and cameras?", "ref", 12, "", "poe power watts budget"],
  ["tunnel", "Tunneling", "SSH port forwarding, to reach a device behind another.", "test", 13, "", "ssh tunnel port forward socks jump"],
  ["dhcp", "DHCP server", "Gives addresses on a bench or a new switch with no DHCP yet.", "serve", 14, "Desktop", "dhcp addresses pool"],
  ["password", "Password generator", "Strong passwords for devices and WiFi.", "ref", 15, "", "password generator"],
  ["ports", "Common ports", "Which port each service uses.", "ref", 16, "", "ports services well known"],
  ["sntp", "SNTP server", "The time for devices that cannot reach the internet.", "serve", 17, "Desktop", "ntp sntp time clock"],
  ["dns", "DNS server", "Answers names on a network with no internet.", "serve", 18, "Desktop", "dns names"],
  ["transfer", "Transfer time", "How long a file takes at a given speed.", "ref", 19, "", "transfer time speed file size"],
];
export const TOP = ["ipscan", "check", "find", "subnet", "tftp", "ipam"];
const GROUPS = [["find", "Find devices", "Who is on the network, and where", "#60A5FA"], ["test", "Test a connection", "Is it up, and how do we get there", "#34D399"], ["plan", "Plan addresses", "Subnets and the IP plan", "#A78BFA"],
  ["serve", "Servers on this computer", "Start and stop from here", "#FBBF24"], ["ref", "Handy references", "Quick sums and look-ups", "#F87171"]];
const TAG = { Merged: "bg-emerald-950 text-emerald-300", New: "bg-blue-950 text-blue-200", Desktop: "bg-amber-950 text-amber-300" };

export function ToolsHub({ open }) {
  const [q, setQ] = useState(""), [g, setG] = useState("all");
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (t) => words.every(w => `${t[1]} ${t[2]} ${t[6]}`.toLowerCase().includes(w));
  const shown = TOOLS.filter(hit).filter(t => g === "all" || t[3] === g);
  // Calmer cards (redesign, 6 Dec 2026): the name and one line; no rank numbers or "Merged"/"New" labels.
  const card = (t, big = false) => <button key={t[0]} type="button" data-tool={t[0]} onClick={() => open(t[0])} className={`text-left rounded-xl border border-[#2c3036] hover:border-[#4a5058] ${big ? "p-4" : "p-3.5"} space-y-1 min-h-[76px]`} style={{ background: P.panel }}>
    <div className="flex items-center gap-2"><span className={`font-semibold flex-1 text-slate-50 ${big ? "text-[15px]" : "text-[14px]"}`}>{t[1]}</span>{t[5] === "Desktop" && !desktopNet() && <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-950 text-amber-300">Desktop app</span>}</div>
    <div className="text-[12.5px] leading-snug" style={{ color: "#A4ABB5" }}>{t[2]}</div></button>;
  return <div className="flex flex-wrap min-h-full text-[13px]" id="ncfToolbox" style={{ background: P.bg }}>
    <aside className="w-56 shrink-0 p-3 space-y-0.5" style={{ background: "#16191c", borderRight: `1px solid ${P.line}` }} aria-label="Tool groups">
      <div className="text-[10.5px] uppercase tracking-wider text-slate-400 font-semibold px-2 pb-1.5">Groups</div>
      {[["all", "All tools", "", "#94A3B8"], ...GROUPS].map(([k, l, , c]) => <button key={k} type="button" data-group={k} aria-pressed={g === k} onClick={() => setG(k)} className="w-full flex items-center gap-2.5 h-10 px-2.5 rounded-lg text-left hover:bg-[#1f2328]" style={{ background: g === k ? "#1f2a24" : undefined, color: g === k ? "#fff" : "#C9CED4" }}>
<span className="flex-1">{l}</span><span className="text-slate-400">{TOOLS.filter(t => k === "all" || t[3] === k).length}</span></button>)}
      </aside>
    <div className="flex-1 min-w-0 p-6 space-y-6 max-w-[1240px]">
      <div className="flex flex-wrap items-center gap-3"><h2 className="text-[24px] font-bold text-white">Tools</h2>
        <label className="flex-1 min-w-[260px] flex items-center gap-2 h-10 px-3 rounded-[10px] border border-[#33383f] focus-within:border-[#2fb36d]" style={{ background: "#0f1113" }}><Search className="w-4 h-4 text-slate-400" />
          <input id="ncfToolSearch" aria-label="Search tools" autoFocus className="flex-1 bg-transparent text-slate-100" style={{ outline: "none" }} placeholder="Search tools, e.g. ping, subnet, MAC, TFTP, WiFi" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && shown[0]) open(shown[0][0]); }} /></label></div>
      {g === "all" && !words.length && <section><h3 className="font-semibold text-[15px] text-white">Most used</h3><p className="mb-2.5" style={{ color: "#A4ABB5" }}>Each tool opens in its own tab.</p>
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(250px,1fr))" }} id="ncfTopTools">{TOP.map(k => card(TOOLS.find(t => t[0] === k), true))}</div></section>}
      {GROUPS.filter(([k]) => g === "all" || g === k).map(([k, l, d, c]) => { const list = shown.filter(t => t[3] === k).sort((a, b) => a[4] - b[4]); if (!list.length) return null;
        return <section key={k} data-groupsec={k}><div className="flex items-baseline gap-2.5 mb-2.5"><h3 className="font-semibold text-[15px] text-white">{l}</h3><span style={{ color: "#A4ABB5" }}>{d}</span></div>
          <div className="grid gap-2.5" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))" }}>{list.map(t => card(t))}</div></section>; })}
      {!shown.length && <p className="text-slate-400" id="ncfToolNone">No tool matches "{q}".</p>}
    </div>
  </div>;
}

// ---------- Check a host: Ping, Traceroute and Port check on one target ----------
// The box at the top ("ping 10.0.0.1", "trace …", "ports …") opens Check a host with the target and runs it.
const PRESET: any = { check: null };
export const presetCheck = (kind, host) => { PRESET.check = { kind, host }; try { window.dispatchEvent(new Event("nc:check")); } catch (e) {} };
export function CheckHost({ sendTo, live }) {
  const [kind, setKind] = useState("ping"), [host, setHost] = useState("8.8.8.8"), [out, setOut] = useState({}), n = live().length, [auto, setAuto] = useState("");
  useEffect(() => { const take = () => { const p = PRESET.check; if (!p) return; PRESET.check = null; setKind(p.kind); setHost(p.host); setAuto(p.kind); };
    take(); window.addEventListener("nc:check", take); return () => window.removeEventListener("nc:check", take); }, []);
  const CMD = { ping: (x) => `ping ${x}`, traceroute: (x) => `traceroute ${x}`, portscanner: (x) => `nmap -Pn -p 22,23,80,443,161,3389,8291 ${x}` };
  const run = (k) => { const x = String(host || "").trim(); if (!x) return; const c = CMD[k](x);
    if (k !== "portscanner" && n) { sendTo(c); setOut({ ...out, [k]: `▸ Sent to the connected console: ${c}\n  The device answers in its session tab.` }); }
    else setOut({ ...out, [k]: `▸ A web page can't send ${k === "ping" ? "ping (ICMP)" : k === "traceroute" ? "traceroute" : "port scans"} from this computer.\n${k !== "portscanner" ? "  Connect a console cable session to run it from the switch, or run" : "  Run"} this on your computer:\n\n  ${c}${k === "ping" ? `\n  (Windows: ping -n 4 ${x})` : k === "traceroute" ? `\n  (Windows: tracert ${x})` : ""}` }); };
  return <div className="p-4 space-y-3 text-xs" id="ncfCheck"><h2 className="font-bold text-sm">Check a host</h2>
    <div className="flex gap-1 rounded-lg p-0.5 border border-slate-700 w-fit" role="tablist" style={{ background: P.panel }}>{[["ping", "Ping"], ["traceroute", "Traceroute"], ["portscanner", "Port check"]].map(([k, l]) => <button key={k} type="button" role="tab" data-tool={k} aria-selected={kind === k} onClick={() => setKind(k)} className="px-3 py-1.5 rounded-md" style={kind === k ? { background: "#37373d", color: "#fff", fontWeight: 600 } : { color: "#CBD5E1" }}>{l}</button>)}</div>
    <p className="text-slate-400">The target stays the same when you switch between Ping, Traceroute and Port check.</p>
    {desktopNet() ? <RealTool key={kind} kind={kind} host={host} setHost={setHost} autoRun={auto === kind} onAuto={() => setAuto("")} /> : <div className="space-y-3"><div className="flex gap-2"><input aria-label="Target" className="flex-1 nc2-in rounded px-3 py-1.5 mono" value={host} onChange={(e) => setHost(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") run(kind); }} />
        <button type="button" data-run={kind} onClick={() => run(kind)} className={`px-4 py-1.5 rounded text-white font-medium ${kind === "ping" ? "bg-blue-600 hover:bg-blue-500" : kind === "traceroute" ? "bg-purple-600 hover:bg-purple-500" : "bg-emerald-600 hover:bg-emerald-500"}`}>{kind === "ping" ? "Run Ping" : kind === "traceroute" ? "Start Trace" : "Check ports"}</button></div>
      <pre id="ncfToolOut" className={`rounded p-3 mono text-[11px] h-56 overflow-y-auto border border-slate-700 ${kind === "ping" ? "text-emerald-400" : kind === "traceroute" ? "text-blue-300" : "text-slate-300"}`} style={{ background: P.bg }}>{out[kind] || (kind === "ping" ? `Ready to ping the target... ${n ? `(it runs on the ${n === 1 ? "connected switch" : "first connected switch"})` : ""}` : kind === "traceroute" ? "Ready for traceroute..." : "Ready to check ports...")}</pre></div>}
  </div>;
}

// ---------- Find a device: a MAC or IP → maker, IP plan, Devices, and the switch port and VLAN ----------
export function FindDevice({ live, setNote, addScan, ips = [], devices = [] }) {
  const [q, setQ] = useState(""), [mv, setMv] = useState(null), [fam, setFam] = useState("ios"), [busy, setBusy] = useState(""), [sw, setSw] = useState(null), [whole, setWhole] = useState(false);
  const hex = q.toLowerCase().replace(/[^0-9a-f]/g, ""), isMac = /[:.\-]/.test(q) && hex.length === 12 || /^[0-9a-f]{12}$/i.test(q.trim()), mac = isMac ? hex.match(/../g).join(":") : "";
  const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(q.trim()), ip = isIp ? q.trim() : "";
  const inPlan = useMemo(() => (ips || []).filter(x => (ip && x.ip === ip) || (mac && String(x.mac || "").toLowerCase().replace(/[^0-9a-f]/g, "") === hex)), [ips, ip, mac, hex]);
  const inDev = useMemo(() => (devices || []).filter(d => (ip && (d.ip === ip || d.host === ip)) || (mac && String(d.mac || "").toLowerCase().replace(/[^0-9a-f]/g, "") === hex)), [devices, ip, mac, hex]);
  const look = async () => { setSw(null); if (!mac && !ip) return setNote("Type a MAC address (any format) or an IP address."); if (mac) { try { setMv(await C.macVendor(mac)); } catch (e) { setMv({ err: e.message }); } } else setMv(null); };
  const onSwitch = async () => { const c = (live()[0] || [])[1]; if (!c) return setNote("Connect a console cable session to the switch first.");
    const start = (c.log ? c.log() : "").length; for (const cmd of SCAN[fam]) { c.write(cmd); await new Promise(r => setTimeout(r, 700)); }
    for (let s = 6; s > 0; s--) { setBusy(`Reading the switch's tables… ${s}`); await new Promise(r => setTimeout(r, 1000)); }
    const rows = parseScan(c.log ? c.log().slice(start) : ""); setBusy(""); const all = rows.filter(r => (mac && r.mac === mac) || (ip && r.ip === ip));
    // the ARP line gives the MAC for an IP; the MAC table then gives the port
    const m2 = all.find(r => r.mac) && all.find(r => r.mac).mac, port = rows.filter(r => r.mac === (mac || m2)).map(r => r.port).find(Boolean) || "", vlan = rows.filter(r => r.mac === (mac || m2)).map(r => r.vlan).find(Boolean) || "";
    setSw({ found: !!(all.length || port), mac: mac || m2 || "", ip: ip || (all.find(r => r.ip) || {}).ip || "", port, vlan }); if (m2 && !mac) { try { setMv(await C.macVendor(m2)); } catch (e) {} } };
  const fmts = mac ? [["Colons", mac], ["Dashes (Windows)", mac.toUpperCase().replace(/:/g, "-")], ["Cisco", hex.match(/..../g).join(".")], ["Plain", hex]] : [];
  return <div className="p-4 space-y-3 text-xs" id="ncfFind"><h2 className="font-bold text-sm">Find a device</h2>
    <div className="flex flex-wrap gap-2 items-end"><label className="block space-y-1 flex-1 min-w-[260px]"><span className="text-slate-400 block">MAC address or IP address</span><input id="ncfFindQ" className={`${inp} w-full`} value={q} placeholder="00:1A:2B:3C:4D:5E, 001a.2b3c.4d5e or 10.10.0.25" onChange={(e) => { setQ(e.target.value); setMv(null); setSw(null); }} onKeyDown={(e) => { if (e.key === "Enter") look(); }} /></label>
      <button type="button" id="ncfFindGo" className={btn} onClick={look}><Search className="w-3.5 h-3.5" />Look up</button>
      <label className="block space-y-1"><span className="text-slate-400 block">The connected switch is</span><select id="ncfFindFam" className={`${inp} w-64`} value={fam} onChange={(e) => setFam(e.target.value)}>{Object.keys(SCAN).map(k => <option key={k} value={k}>{C.VENDORS[k]}</option>)}</select></label>
      <button type="button" id="ncfFindSwitch" disabled={!!busy || (!mac && !ip)} onClick={onSwitch} className="h-8 px-4 rounded text-white font-medium bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5 disabled:opacity-50"><Radar className="w-4 h-4" />Find it on the switch</button></div>
    {busy && <p className="text-amber-300" role="status">{busy}</p>}
    {(mv || sw || inPlan.length || inDev.length) ? <div className="grid gap-3 md:grid-cols-2" id="ncfFindOut">
      {mv && <section className="rounded-lg p-3 border border-slate-700" style={{ background: P.panel }}><h3 className="font-bold mb-1">Maker</h3><p id="ncfFindMaker" className={mv.err ? "text-red-400" : "text-slate-200"}>{mv.err || <><b>{mv.vendor}</b> <span className="text-slate-400">({mv.prefix})</span></>}</p></section>}
      {sw && <section className="rounded-lg p-3 border border-slate-700" style={{ background: P.panel }}><h3 className="font-bold mb-1">On the switch</h3>{sw.found ? <p id="ncfFindPort" className="text-slate-200">Port <b className="mono">{sw.port || "not in the MAC table"}</b>{sw.vlan ? <> · VLAN <b className="mono">{sw.vlan}</b></> : ""}{sw.mac ? <> · MAC <span className="mono">{sw.mac}</span></> : ""}{sw.ip && !ip ? <> · IP <span className="mono">{sw.ip}</span></> : ""}</p> : <p id="ncfFindPort" className="text-amber-300">The switch has not seen it. The device may be off, behind another switch, or quiet for a while.</p>}</section>}
      <section className="rounded-lg p-3 border border-slate-700" style={{ background: P.panel }}><h3 className="font-bold mb-1">In NetConfig</h3><div id="ncfFindRec">{inPlan.map((x, i) => <p key={`p${i}`}>IP plan: <b>{x.name || "(no name)"}</b> <span className="mono">{x.ip}</span></p>)}{inDev.map((d, i) => <p key={`d${i}`}>Devices: <b>{d.name}</b> {d.role ? `(${d.role})` : ""}</p>)}{!inPlan.length && !inDev.length && <p className="text-slate-400">Not in the IP plan or Devices.</p>}</div></section>
      {fmts.length > 0 && <section className="rounded-lg p-3 border border-slate-700" style={{ background: P.panel }}><h3 className="font-bold mb-1">MAC address formats</h3><table className="w-full" id="ncfFindFmt"><tbody>{fmts.map(([l, v]) => <tr key={l}><th className="font-normal text-slate-400">{l}</th><td className="mono">{v}</td><td><button type="button" aria-label={`Copy ${l}`} onClick={() => navigator.clipboard && navigator.clipboard.writeText(v)}><Copy className="w-3 h-3" /></button></td></tr>)}</tbody></table></section>}
    </div> : <p className="text-slate-400">Look up gives the maker and what NetConfig knows about it. Find it on the switch reads the connected switch's ARP and MAC tables over the console cable to give its port and VLAN.</p>}
    <div className="pt-2 border-t border-slate-800"><button type="button" id="ncfFindWhole" aria-expanded={whole} className={btn} onClick={() => setWhole(x => !x)}>{whole ? "Hide the whole switch table" : "Show the whole switch table"}</button></div>
    {whole && <Scanner live={live} setNote={setNote} addScan={addScan} onScanNet={null} />}
  </div>;
}
