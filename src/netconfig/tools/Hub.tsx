// NetConfig › Tools (owner, 6 Dec 2026: "rank every thing and redesign tools", then "do it all" on the drafted design).
// Tools is a tab of its own, not a pop-up: search, the six most used tools, then five groups, each tool ranked by how
// often hotel IT reaches for it. Three tools are new screens made from the old ones: Check a host (Ping, Traceroute and
// Port check on one target), Find a device (maker, switch port and VLAN of a MAC or IP, plus the whole switch table) and
// the WiFi analyzer (Wifi.tsx). Every card keeps its data-tool name, so a tool is found the same way it always was.
import { useEffect, useMemo, useState } from "react";
import { Braces, ChevronDown, Search, Radar, Copy, Activity, SearchCheck, Calculator, HardDriveDownload, Table2, Gauge, ScrollText, Wifi, Split, PlugZap, Route, Network, KeyRound,
  ListOrdered, ListChecks, CalendarClock, Clock, Globe, Timer, FolderTree, ListTree, BellRing, ChartLine, Antenna, Grid3x3, ScanSearch, Cable, Power, ShieldAlert, FileSearch, Workflow, Map as MapIcon, Server, BookOpen, LayoutGrid, Sparkles, ArrowRight, ArrowLeft, Play, Laptop, HeartPulse, AtSign, MailCheck, ShieldCheck, LockKeyhole, Layers, FileClock, HardDrive, Waypoints, HardDriveUpload, Send, Webhook, ChartNoAxesColumn, MonitorPlay, FileCode2, Bug } from "lucide-react";
import { MtrView } from "./Mtr";
import { usePageHelp } from "../PageHelp";
import * as C from "../nc";
import { parseScan, scanCmds } from "./References";
import { desktopNet, RealTool } from "./DesktopNet";
import { P as T, inp, btn } from "../theme";

const P = { ...T, panel: T.card };

// [data-tool, name, what it does, group, rank, tag, search words]. Tag "New" only what came with the newest version: on
// 28 of 47 tools it said nothing.
export const TOOLS: [string, string, string, string, number, string, string][] = [
  ["ipscan", "IP Scanner", "Every device on a network: IP, MAC, maker, name, open ports, in the IP plan or not.", "find", 1, "Merged", "lan scan network scanner arp nmap devices"],
  ["check", "Check a host", "Ping, Traceroute, Port check and a continuous MTR path view on one screen, with the same target.", "test", 2, "Merged", "ping traceroute tracert port scan nmap reachable mtr pathping pingplotter winmtr jitter mos packet loss path"],
  ["find", "Find a device", "Look for one device by its MAC or IP: the maker, the switch port and the VLAN it is on.", "find", 3, "Merged", "mac address vendor oui maker port vlan where plugged"],
  ["subnet", "Subnet calculator", "Network, mask, wildcard, first and last host, broadcast, hosts.", "plan", 4, "", "ip calculator cidr mask wildcard"],
  ["tftp", "TFTP server", "Firmware upgrades and config backups for switches and phones.", "serve", 5, "Desktop", "firmware upgrade backup tftpd64 ftp"],
  ["ipam", "IP plan", "Your VLANs and subnets, with every planned address.", "plan", 7, "", "ipam vlan subnet addresses"],
  ["wifi", "Wi-Fi and LAN", "Speed, websites and video at each location with PDF reports, plus the networks and channels around you.", "wifi", 8, "", "speed test wifi wi-fi lan bandwidth latency jitter video website report room wireless wlan ssid bssid channel analyzer netspot iperf roaming"],
  ["syslog", "Syslog server", "Collects the log messages switches and firewalls send, over UDP, TCP or TLS, with rules that highlight, alert or hide, and a file per device.", "serve", 9, "Desktop", "logs syslog kiwi rules regex alert forward tcp tls 6514 per host"],
  // Toolkit, the report's Should and Nice items (owner, 23 Dec 2026): Toolkit.tsx, electron/toolkit.js.
  ["packet", "Packet sender", "Send text or hex over TCP, UDP or TLS and see the answer, or listen on a port to see what devices send.", "test", 13.5, "", "packet sender tcp udp tls raw socket netcat nc listener hex banner test firewall"],
  ["http", "HTTP / REST tester", "Any request to a device's API: method, headers, body, sign-in, with DNS, connect, TLS and first-byte times.", "test", 13.6, "", "http rest api postman curl restconf json request get post put patch delete header token"],
  ["deviceapi", "Device APIs", "NETCONF, RESTCONF and gNMI: read a device's config and live values, and send a NETCONF change that is checked first and goes back by itself.", "manage", 6.6, "New", "netconf restconf gnmi grpc yang api telemetry streaming openconfig candidate commit confirmed xml json iosxe junos"],
  ["flow", "Flow collector", "NetFlow, IPFIX and sFlow from routers and firewalls: top talkers, conversations and applications.", "test", 13.7, "", "netflow ipfix sflow flow collector top talkers bandwidth usage conversation application jflow"],
  ["iperf", "iperf3 server", "The other end for a speed test, on this computer.", "serve", 17.5, "", "iperf iperf3 server speed test bandwidth throughput"],
  ["files", "SFTP / SCP / HTTP server", "Firmware too big for TFTP: switches copy with SCP or HTTP, people with SFTP or a browser, from one folder.", "serve", 5.5, "", "sftp scp http https file server firmware upload download copy large image"],
  ["heatmap", "Floor heatmap", "Load a floor plan and walk it: a map of Wi-Fi signal and speed, in 3D too, with planned access points and a PDF report. GPS outdoors, and Bluetooth.", "wifi", 8.5, "", "wifi wireless heatmap heat map floor plan survey walk coverage signal dead spot netspot ekahau access point ap planning 3d gps outdoor outdoors gpx kml bluetooth ble beacon ibeacon"],
  ["vlsm", "VLSM planner", "Splits one network into right-sized subnets, each with its gateway.", "plan", 11, "", "vlsm subnetting split"],
  ["poe", "PoE budget", "Can the switch power all its phones, access points and cameras?", "ref", 12, "", "poe power watts budget"],
  ["tunnel", "Tunneling", "SSH port forwarding, to reach a device behind another.", "test", 13, "", "ssh tunnel port forward socks jump"],
  ["dhcp", "DHCP server", "Gives addresses on a bench or a new switch, with option 43 for access points, phone and PXE boot options, ZTP and reservations.", "serve", 14, "Desktop", "dhcp addresses pool option 43 66 150 pxe ztp zero touch provisioning wlc controller reservation boot"],
  ["password", "Password generator", "Strong passwords for devices and Wi-Fi.", "ref", 15, "", "password generator"],
  ["ports", "Common ports", "Which port each service uses.", "ref", 16, "", "ports services well known"],
  ["sntp", "SNTP server", "The time for devices that cannot reach the internet.", "ref", 17, "Desktop", "ntp sntp time clock"],
  ["dns", "DNS server", "Answers names on a network with no internet.", "ref", 18, "Desktop", "dns names"],
  // Added after comparing NetConfig with network engineers' tool lists (owner, 20 Dec 2026: "ok add it"): NetTools.tsx.
  ["dnslookup", "DNS lookup", "nslookup and dig, reverse lookups, MX, SPF, DKIM and DMARC checks, and who owns an IP or domain (WHOIS).", "dns", 4.5, "", "dns nslookup dig mx ns txt spf dkim dmarc ptr reverse whois rdap asn owner domain expiry email records cname soa"],
  ["smtp", "Mail server test", "An SMTP session line by line: TLS, login and a test email, plus a spam blacklist check of your IP.", "dns", 10.5, "", "smtp email mail server tls starttls 25 465 587 send test blacklist dnsbl spamhaus spam bounce"],
  ["thispc", "This computer", "IP settings, gateway, DNS servers, routes, listening ports and the ARP table (ipconfig, netstat).", "find", 6.5, "", "ipconfig ifconfig route print ip route netstat ss listening open ports arp adapter gateway mac my ip public ip"],
  ["monitor", "Uptime monitor", "Watches switches, servers and websites with ping, port, web or SNMP checks, and alerts you when one goes down.", "test", 6.8, "", "monitor uptime down alert dude prtg solarwinds snmp ping watch availability"],
  ["ssl", "Certificate check", "When an HTTPS certificate expires, who issued it, whether it is trusted, and a TLS grade like SSL Labs (protocols, ciphers, HSTS, OCSP, chain).", "sec", 12.5, "", "ssl tls https certificate cert expiry expire issuer chain grade ssllabs cipher hsts ocsp stapling forward secrecy ct transparency"],
  // SNMP tools (market report, Dec 2026, Must #8): Snmp.tsx, on the SNMP engine (electron/snmp.js).
  ["snmpgraph", "Interface and CPU graphs", "Live traffic, errors and status of every port, plus CPU and memory, read over SNMP.", "snmp", 7.1, "", "snmp graph graphs interface traffic bandwidth utilization mrtg cacti prtg cpu memory load counters bps port"],
  ["snmpmib", "MIB browser", "Browse the MIB tree, load your makers' MIB files, and get or set any object on a device.", "snmp", 7.2, "", "snmp mib browser oid get set getnext mib file load ireasoning object"],
  ["snmpwalk", "SNMP walk", "A device's objects or tables over SNMP v1, v2c or v3, named by MIB, as a list or a table, with CSV export.", "snmp", 7.3, "", "snmp walk snmpwalk bulkwalk getbulk table oid mib dump v3 arp mac lldp"],
  ["snmptrap", "Trap receiver", "Receives SNMP traps and informs (v1, v2c, v3) from switches and firewalls, named and searchable.", "snmp", 7.4, "", "snmp trap traps receiver inform snmptrapd 162 notification linkdown alert"],
  ["snmpports", "What is on each port", "Which switch port every device is plugged into, with MAC history, last seen, moves and unknown-device alerts.", "snmp", 7.5, "", "switch port map mac address table fdb cam bridge where plugged last seen rogue unknown device moves arp"],
  // Moved here from the More menu (owner, 23 Dec 2026).
  ["bulk", "Run on many", "One set of commands sent to many connected devices, with a dry run first and checks before and after.", "manage", 6.2, "", "bulk mass push template script many devices multiple commands batch config vlan"],
  // AI change jobs (21 Dec 2026): the AI writes a change from the device's facts and saved config, a person dry-runs and approves it.
  ["jobs", "Change with AI", "The AI writes a change from the device's facts and saved config; you run the dry run and approve it before it is sent, with a rollback ready.", "manage", 6.5, "", "ai change job approve dry run rollback facts show version inventory grounded mcp agent propose"],
  ["sched", "Schedules and alerts", "Config backups that run by themselves each night, with alerts to email, Slack, Teams, Telegram, Discord, LINE or ntfy when a config changes.", "manage", 6.3, "Desktop", "schedule scheduled backup nightly cron job alert alerts notify notification email slack teams telegram discord line ntfy webhook tray background"],
  ["audit", "Audit log", "Every connection and every command sent to a device, with who sent it and when.", "manage", 10, "Desktop", "audit log history commands sent who when compliance export csv"],
  ["scripts", "Scripts", "Write or record a script that types commands, reads the answers and decides what to do, on one session or many.", "manage", 6.25, "", "script scripting javascript automate automation macro recorder securecrt python expect button"],
  ["problems", "Problem log", "What went wrong in NetConfig, what was done just before, and what to try. Every click is kept in a daily text file.", "manage", 10.1, "", "problem log error crash bug report troubleshoot fix issue trouble click track history txt support"],
  ["recordings", "Session recordings", "Play a recorded session again as it happened, at any speed, from any command. Encrypted, with the passwords NetConfig recognises taken out.", "manage", 10.2, "", "record recording replay playback session video asciinema audit terminal history"],
  ["transfer", "Transfer time", "How long a file takes at a given speed.", "ref", 19, "", "transfer time speed file size"],
  // The packet listener (market report, 20 Dec 2026, Must 9 and 21; owner: "Ok"): PortFinder.tsx and electron/listener.js.
  ["switchport", "Which port am I on?", "The switch, port and VLAN this computer is plugged into, from the switch's own LLDP or CDP announcements.", "find", 3.5, "", "lldp cdp neighbor neighbour switch port vlan voice vlan which port am i on wall jack patch linkrunner"],
  ["jacktest", "Network jack test", "One press at a wall jack: link speed, DHCP (and any rogue DHCP server), gateway, DNS, the internet and the switch port.", "test", 2.5, "", "autotest linkrunner jack port test cable drop dhcp rogue dhcp server gateway dns link speed duplex"],
  ["netwatch", "Rogue DHCP and IP conflict watch", "Keeps watch while open: a DHCP server that shouldn't be there, two devices on one IP, or the gateway's MAC changing (ARP spoofing).", "sec", 13, "", "rogue dhcp server watch monitor duplicate ip conflict arp spoofing gateway mac change security alarm"],
  ["topology", "Topology map", "How the switches, routers, access points and phones connect, port to port, from their CDP and LLDP neighbour tables.", "find", 7.5, "", "topology map diagram lldp cdp neighbors neighbours network map uplink trunk auvik netbrain"],
  ["qcapture", "Quick capture", "Capture a minute of traffic to a Wireshark file, see what is on the wire at a glance, and ask the AI to explain it.", "test", 11.5, "", "packet capture pcap pcapng wireshark tcpdump pktmon sniff traffic analyze ai explain dns sni top talkers"],
  ["wol", "Wake-on-LAN", "Wakes a sleeping computer with a magic packet to its MAC address, from a saved list or the IP plan.", "test", 9.5, "", "wol wake on lan magic packet power on boot remote wake sleeping computer secureon"],
];
export const TOP = ["ipscan", "check", "find", "subnet", "tftp", "ipam"];
// Tools redesign (owner, 20 Dec 2026: "make the icon, make more attractive"): every tool has an icon, and its tile takes
// the colour of its group, so the colour says what kind of tool it is.
export const TICON: Record<string, any> = { ipscan: Radar, check: Activity, find: SearchCheck, subnet: Calculator, tftp: HardDriveDownload, ipam: Table2, wifi: Gauge, heatmap: Grid3x3,
  syslog: ScrollText, wifian: Wifi, vlsm: Split, poe: PlugZap, tunnel: Route, deviceapi: Braces, dhcp: Network, password: KeyRound, ports: ListOrdered, sntp: Clock, dns: Globe, transfer: Timer,
  dnslookup: AtSign, smtp: MailCheck, thispc: Laptop, monitor: HeartPulse, ssl: LockKeyhole, bulk: Layers, sched: CalendarClock, audit: FileClock, problems: Bug, recordings: MonitorPlay, scripts: FileCode2, files: HardDriveUpload,
  switchport: Network, jacktest: Cable, wol: Power, netwatch: ShieldAlert, qcapture: FileSearch, topology: Workflow,
  snmpgraph: ChartLine, snmpmib: FolderTree, snmpwalk: ListTree, snmptrap: BellRing, snmpports: Cable, jobs: ListChecks, packet: Send, http: Webhook, flow: ChartNoAxesColumn, iperf: Gauge };
// [key, name, what the group is for, colour, icon, short name for its filter chip]
// "ref" is More tools (24 Dec 2026): the seldom used ones, folded on the front page; search and the chip always show them.
// Categories (owner, 20 Dec 2026: "organise the tools by category also"), like the sections of an online tools site.
export const GROUPS: [string, string, string, string, any, string][] = [["find", "Find devices", "Who is on the network, and where", "#60A5FA", ScanSearch, "Find devices"],
  ["test", "Test a connection", "Is it up, and how do we get there", "#34D399", Activity, "Test & monitor"],
  ["snmp", "SNMP", "Read, walk and watch devices over SNMP", "#E879F9", Antenna, "SNMP"], ["wifi", "Wi-Fi", "Speed, coverage and the networks around you", "#2DD4BF", Wifi, "Wi-Fi"],
  ["manage", "Manage devices", "Send commands to many at once, and see what was sent", "#A3E635", HardDrive, "Manage devices"],
  ["dns", "DNS and email", "Names, mail servers and mail records", "#F472B6", AtSign, "DNS & email"], ["sec", "Security", "Certificates, and what should not be on the network", "#FB923C", ShieldCheck, "Security"],
  ["plan", "Plan addresses", "Subnets and the IP plan", "#A78BFA", MapIcon, "Plan addresses"],
  ["serve", "Servers on this computer", "Start and stop from here", "#FBBF24", Server, "Servers"], ["ref", "More tools", "Used now and then", "#F87171", BookOpen, "More tools"]];
export const groupOf = (k) => { const t = TOOLS.find(x => x[0] === k); return GROUPS.find(g => g[0] === (t ? t[3] : "")) || GROUPS[0]; };
export const toolColor = (k) => groupOf(k)[3];
const a = (c, x) => c + Math.round(x * 255).toString(16).padStart(2, "0");
const vars = (c) => ({ "--c": c, "--c10": a(c, .10), "--c15": a(c, .15), "--c25": a(c, .25), "--c40": a(c, .4) }) as any;

// The look shared by the Tools page, Home's quick tools and every tool's own tab.
export const TOOL_CSS = `
#netConfig .nct-tile{display:grid;place-items:center;flex:none;color:var(--c);background:linear-gradient(145deg,var(--c25),var(--c10));border:1px solid var(--c25)}
#netConfig .nct-card{transition:transform .15s,border-color .15s,box-shadow .15s,background .15s}
#netConfig .nct-card:hover,#netConfig .nct-card:focus-visible{border-color:var(--c40);transform:translateY(-2px);box-shadow:0 10px 30px -12px var(--c40)}
#netConfig .nct-card .nct-open{opacity:0;transition:opacity .15s}#netConfig .nct-card:hover .nct-open,#netConfig .nct-card:focus-visible .nct-open{opacity:1}
#netConfig .nct-card .nct-arr{color:#5b626b;transition:color .15s}#netConfig .nct-card:hover .nct-arr{color:var(--c)}
#netConfig .nct-chip{transition:background .15s,border-color .15s}#netConfig .nct-chip:hover{border-color:var(--c40)}
#netConfig .nct-chip[aria-pressed=true]{background:var(--c15);border-color:var(--c40);color:#fff}
#netConfig .nct-big::before{content:"";position:absolute;inset:0 0 auto 0;height:3px;background:var(--c);opacity:.7}
#netConfig .nct-body .nct-panel{background:#1a1d21;border:1px solid #2a2e34;border-radius:14px}
#netConfig .nct-go{background:var(--c);color:#06140d;font-weight:650}#netConfig .nct-go:hover{filter:brightness(1.1)}
#netConfig .nct-stat{background:#1a1d21;border:1px solid #2a2e34;border-radius:14px;padding:12px 16px}
`;

const Badge = ({ tag }) => tag === "New" ? <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-blue-950 text-blue-200">New</span>
  : tag === "Desktop" && !desktopNet() ? <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-950 text-amber-300 whitespace-nowrap">Desktop app</span> : null;
export const ToolTile = ({ k, size = 40, I = null, c = null }) => { const Icon = I || TICON[k] || Calculator, col = c || toolColor(k);
  return <span className="nct-tile" aria-hidden="true" style={{ ...vars(col), width: size, height: size, borderRadius: Math.round(size * .28) }}><Icon style={{ width: size * .5, height: size * .5 }} strokeWidth={1.9} /></span>; };

// The header at the top of every tool's tab: its icon, name, what it does, and the way back to Tools.
export function ToolHeader({ k, title = "", desc = "", I = null, onBack = null, right = null, help = "" }) {
  const [ask, box] = usePageHelp(help, true);
  const t = TOOLS.find(x => x[0] === k), g = groupOf(k), c = g[3], GI = g[4];
  return <><div className="flex flex-wrap items-center gap-4 px-6 pt-5 pb-4" data-toolhead={k} style={vars(c)}>
    <span style={{ filter: `drop-shadow(0 8px 18px ${a(c, .3)})` }}><ToolTile k={k} size={56} I={I} /></span>
    <div className="flex-1 min-w-[220px]">
      <div className="flex items-center gap-1.5 text-[12px]" style={{ color: "#8a919b" }}>{onBack ? <button type="button" onClick={onBack} className="inline-flex items-center gap-1 hover:text-white"><ArrowLeft className="w-3.5 h-3.5" />Tools</button> : <span>Tools</span>}<span>/</span>
        <span className="inline-flex items-center gap-1" style={{ color: c }}><GI className="w-3 h-3" />{g[1]}</span></div>
      <h2 className="m-0 text-[22px] font-bold text-white flex items-center gap-2.5">{title || (t && t[1])}{t && <Badge tag={t[5]} />}</h2>
      <p className="m-0 mt-0.5 text-[13px]" style={{ color: "#9aa3ad" }}>{desc || (t && t[2])}</p></div>{right}{ask}</div>{box}</>;
}

// One category on the Tools page: its icon, name and what it is for, then its tools.
const GroupSec = ({ k, l, d, c, I, children }) => <section data-groupsec={k}><div className="flex items-center gap-2.5 mb-2.5"><span className="w-7 h-7 rounded-lg grid place-items-center" style={{ background: a(c, .15), color: c }}><I className="w-4 h-4" /></span>
  <h3 className="m-0 font-semibold text-[15px] text-white">{l}</h3><span style={{ color: "#8a919b" }}>{d}</span><span className="flex-1 h-px ml-2" style={{ background: "#262a30" }} /></div>
  <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(280px,1fr))" }}>{children}</div></section>;
export function ToolsHub({ open }) {
  const [q, setQ] = useState(""), [g, setG] = useState("all"), [more, setMore] = useState(false);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (t) => words.every(w => `${t[1]} ${t[2]} ${t[6]}`.toLowerCase().includes(w));
  const shown = TOOLS.filter(hit).filter(t => g === "all" || t[3] === g);
  const front = g === "all" && !words.length;
  // "/" puts the cursor in the search box, as on many sites.
  useEffect(() => { const k = (e) => { const el = document.activeElement as HTMLElement; if (e.key !== "/" || (el && /INPUT|TEXTAREA|SELECT/.test(el.tagName)) || !document.getElementById("ncfToolbox")) return;
    e.preventDefault(); const s = document.getElementById("ncfToolSearch"); s && s.focus(); }; document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k); }, []);
  // A big card for the six most used; a row card everywhere else. Every card keeps its data-tool name.
  const big = (t) => <button key={t[0]} type="button" data-tool={t[0]} onClick={() => open(t[0])} className="nct-card nct-big relative overflow-hidden text-left rounded-2xl border border-[#2c3036] p-4 flex flex-col gap-1.5 min-h-[170px]" style={{ ...vars(toolColor(t[0])), background: "linear-gradient(180deg,#1d2126,#191c20)" }}>
    <div className="flex items-start justify-between gap-1.5 mb-1.5"><ToolTile k={t[0]} size={50} /><Badge tag={t[5]} /></div>
    <span className="font-semibold text-[15px] text-white">{t[1]}</span><span className="text-[12.5px] leading-snug" style={{ color: "#9aa3ad" }}>{t[2]}</span>
    <span className="nct-open mt-auto pt-1 inline-flex items-center gap-1 text-[12px] font-semibold" style={{ color: "var(--c)" }}>Open <ArrowRight className="w-3.5 h-3.5" /></span></button>;
  const row = (t) => <button key={t[0]} type="button" data-tool={t[0]} onClick={() => open(t[0])} className="nct-card text-left rounded-xl border border-[#2a2e34] px-3.5 py-3 flex items-center gap-3 min-w-0" style={{ ...vars(toolColor(t[0])), background: P.panel }}>
    <ToolTile k={t[0]} /><span className="flex-1 min-w-0 flex flex-col gap-0.5"><span className="flex items-center gap-1.5 font-semibold text-[13.5px] text-slate-50 whitespace-nowrap">{t[1]}<Badge tag={t[5]} /></span>
      <span className="text-[12px] leading-snug line-clamp-2" style={{ color: "#9aa3ad" }}>{t[2]}</span></span><ArrowRight className="nct-arr w-4 h-4 shrink-0" /></button>;
  const grid = { gridTemplateColumns: "repeat(auto-fill,minmax(280px,1fr))" };
  return <div className="min-h-full text-[13px]" id="ncfToolbox" style={{ background: `radial-gradient(900px 300px at 20% -60px,#1b3a2a55,transparent 70%),${P.bg}` }}>
    <style>{TOOL_CSS}</style>
    <div className="p-6 space-y-5 max-w-[1240px]">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3"><div><h2 className="m-0 text-[26px] font-bold text-white">Tools</h2><p className="m-0 mt-0.5" style={{ color: "#9aa3ad" }}>{TOOLS.length} tools to find, test and plan your network. Each one opens in its own tab.</p></div>
        <label className="flex-1 min-w-[260px] max-w-[560px] ml-auto flex items-center gap-2.5 h-11 px-3.5 rounded-xl border border-[#343a41] focus-within:border-[#2fb36d]" style={{ background: "#0d0f11", boxShadow: "0 0 0 4px #22c55e10" }}><Search className="w-[18px] h-[18px] text-slate-400" />
          <input id="ncfToolSearch" aria-label="Search tools" autoFocus className="flex-1 min-w-0 bg-transparent border-0 p-0 text-slate-100 text-[14px]" style={{ outline: "none" }} placeholder="Search tools: ping, subnet, MAC, TFTP, Wi-Fi…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && shown[0]) open(shown[0][0]); if (e.key === "Escape") setQ(""); }} />
          <kbd className="text-[11px] text-slate-400 border border-[#3a3f46] rounded px-1.5 font-mono">/</kbd></label></div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Tool groups">
        {[["all", "All tools", "", "#E2E8F0", LayoutGrid, "All tools"], ...GROUPS].map(([k, , , c, I, short]: any) => <button key={k} type="button" data-group={k} aria-pressed={g === k} onClick={() => setG(k)} className="nct-chip h-[34px] inline-flex items-center gap-2 pl-2.5 pr-3 rounded-full border border-[#30353c] font-medium" style={{ ...vars(c), background: g === k ? undefined : "#181b1f", color: g === k ? "#fff" : "#cfd4da" }}>
          <I className="w-[15px] h-[15px]" style={{ color: c }} />{short}<span className="text-[11px] rounded-full px-1.5" style={{ background: g === k ? "#0006" : "#24282e", color: g === k ? "#fff" : "#8a919b" }}>{TOOLS.filter(t => k === "all" || t[3] === k).length}</span></button>)}</div>
      {words.length > 0 && shown.length > 0 && <p className="m-0" style={{ color: "#9aa3ad" }}><b className="text-white">{shown.length} tool{shown.length === 1 ? "" : "s"}</b> match "{q}". Enter opens the first one.</p>}
      {front ? <>
        <section><h3 className="m-0 mb-2.5 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[.08em]" style={{ color: "#9aa3ad" }}><Sparkles className="w-3.5 h-3.5 text-amber-400" />Most used</h3>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6" id="ncfTopTools">{TOP.map(k => big(TOOLS.find(t => t[0] === k)))}</div></section>
        {/* The rest by category (owner, 20 Dec 2026: "organise the tools by category also"), each tool once. */}
        <div className="space-y-5" id="ncfRestTools">{GROUPS.map(([k, l, d, c, I]) => { const list = TOOLS.filter(t => t[3] === k && !TOP.includes(t[0])).sort((x, y) => x[4] - y[4]); if (!list.length) return null;
          return <GroupSec key={k} k={k} l={l} d={d} c={c} I={I}>{k !== "ref" || more ? list.map(row) : <button type="button" id="ncfMoreTools" aria-expanded={false} onClick={() => setMore(true)} className="nct-card text-left rounded-xl border border-[#2a2e34] px-3.5 py-3 flex items-center gap-3 min-w-0" style={{ ...vars(c), background: P.panel }}>
            <ToolTile k="" I={ChevronDown} c={c} /><span className="flex-1 min-w-0 flex flex-col gap-0.5"><span className="font-semibold text-[13.5px] text-slate-50">Show {list.length} more tools</span><span className="text-[12px] leading-snug" style={{ color: "#9aa3ad" }}>{list.map(t => t[1]).join(", ")}</span></span></button>}</GroupSec>; })}</div></>
      : GROUPS.filter(([k]) => g === "all" || g === k).map(([k, l, d, c, I]) => { const list = shown.filter(t => t[3] === k).sort((x, y) => x[4] - y[4]); if (!list.length) return null;
        return <GroupSec key={k} k={k} l={l} d={d} c={c} I={I}>{list.map(row)}</GroupSec>; })}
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
  const KC = { ping: ["Ping", Activity, "Run Ping", "#34D399"], traceroute: ["Traceroute", Route, "Start Trace", "#60A5FA"], portscanner: ["Port check", ListOrdered, "Check ports", "#A78BFA"], mtr: ["MTR", Waypoints, "Start MTR", "#22D3EE"] }, kc = KC[kind];
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfCheck">
    <div className="inline-flex gap-1 rounded-xl p-1 border border-[#2a2e34]" role="tablist" style={{ background: "#181b1f" }}>{Object.entries(KC).map(([k, [l, I, , c]]: any) => <button key={k} type="button" role="tab" data-tool={k} aria-selected={kind === k} onClick={() => setKind(k)} className="h-9 px-3.5 rounded-lg inline-flex items-center gap-2 font-medium"
      style={kind === k ? { background: a(c, .15), color: "#fff", boxShadow: `inset 0 0 0 1px ${a(c, .45)}` } : { color: "#b9bec6" }}><I className="w-4 h-4" style={{ color: kind === k ? c : undefined }} />{l}</button>)}</div>
    <p className="m-0" style={{ color: "#8a919b" }}>The target stays the same when you switch between Ping, Traceroute, Port check and MTR.</p>
    {kind === "mtr" ? <MtrView host={host} setHost={setHost} autoRun={auto === "mtr"} onAuto={() => setAuto("")} /> : desktopNet() ? <RealTool key={kind} kind={kind} host={host} setHost={setHost} autoRun={auto === kind} onAuto={() => setAuto("")} /> : <div className="space-y-3">
      <div className="nct-panel flex flex-wrap items-end gap-3 p-4" style={{ background: P.panel, border: "1px solid #2a2e34", borderRadius: 14 }}>
        <label className="flex-1 min-w-[240px] flex flex-col gap-1.5 text-[12px]" style={{ color: "#9aa3ad" }}>Target: an IP address or a name
          <span className="flex items-center gap-2.5 h-11 px-3 rounded-[10px] border border-[#343a41] focus-within:border-[#2fb36d]" style={{ background: "#0f1113" }}>{(() => { const KI = kc[1]; return <KI className="w-4 h-4 text-slate-500" />; })()}
            <input aria-label="Target" className="flex-1 min-w-0 bg-transparent border-0 p-0 mono text-[14px] text-slate-100" style={{ outline: "none" }} value={host} onChange={(e) => setHost(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") run(kind); }} /></span></label>
        <button type="button" data-run={kind} onClick={() => run(kind)} className="nct-go h-11 px-5 rounded-[10px] inline-flex items-center gap-2 text-[14px]" style={{ ...vars(kc[3]) }}><Play className="w-4 h-4" />{kc[2]}</button></div>
      <pre id="ncfToolOut" className="rounded-[14px] p-4 mono text-[12px] leading-relaxed h-60 overflow-y-auto border border-[#2a2e34] m-0" style={{ background: "#0f1113", color: kind === "ping" ? "#6ee7b7" : kind === "traceroute" ? "#93c5fd" : "#cbd5e1" }}>{out[kind] || (kind === "ping" ? `Ready to ping the target... ${n ? `(it runs on the ${n === 1 ? "connected switch" : "first connected switch"})` : ""}` : kind === "traceroute" ? "Ready for traceroute..." : "Ready to check ports...")}</pre></div>}
  </div>;
}

// ---------- Find a device: a MAC or IP → maker, IP plan, Devices, and the switch port and VLAN ----------
export function FindDevice({ live, setNote, ips = [], devices = [], openScanner = () => {} }) {
  const [q, setQ] = useState(""), [mv, setMv] = useState(null), [busy, setBusy] = useState(""), [sw, setSw] = useState(null);
  const hex = q.toLowerCase().replace(/[^0-9a-f]/g, ""), isMac = /[:.\-]/.test(q) && hex.length === 12 || /^[0-9a-f]{12}$/i.test(q.trim()), mac = isMac ? hex.match(/../g).join(":") : "";
  const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(q.trim()), ip = isIp ? q.trim() : "";
  const inPlan = useMemo(() => (ips || []).filter(x => (ip && x.ip === ip) || (mac && String(x.mac || "").toLowerCase().replace(/[^0-9a-f]/g, "") === hex)), [ips, ip, mac, hex]);
  const inDev = useMemo(() => (devices || []).filter(d => (ip && (d.ip === ip || d.host === ip)) || (mac && String(d.mac || "").toLowerCase().replace(/[^0-9a-f]/g, "") === hex)), [devices, ip, mac, hex]);
  const look = async () => { setSw(null); if (!mac && !ip) return setNote("Type a MAC address (any format) or an IP address."); if (mac) { try { setMv(await C.macVendor(mac)); } catch (e) { setMv({ err: e.message }); } } else setMv(null); };
  const onSwitch = async () => { const c = (live()[0] || [])[1]; if (!c) return setNote("Connect a console cable session to the switch first.");
    const before = c.log ? c.log() : "", start = before.length; for (const cmd of scanCmds(before)) { c.write(cmd); await new Promise(r => setTimeout(r, 700)); }
    for (let s = 6; s > 0; s--) { setBusy(`Reading the switch's tables… ${s}`); await new Promise(r => setTimeout(r, 1000)); }
    const rows = parseScan(c.log ? c.log().slice(start) : ""); setBusy(""); const all = rows.filter(r => (mac && r.mac === mac) || (ip && r.ip === ip));
    // the ARP line gives the MAC for an IP; the MAC table then gives the port
    const m2 = all.find(r => r.mac) && all.find(r => r.mac).mac, port = rows.filter(r => r.mac === (mac || m2)).map(r => r.port).find(Boolean) || "", vlan = rows.filter(r => r.mac === (mac || m2)).map(r => r.vlan).find(Boolean) || "";
    setSw({ found: !!(all.length || port), mac: mac || m2 || "", ip: ip || (all.find(r => r.ip) || {}).ip || "", port, vlan }); if (m2 && !mac) { try { setMv(await C.macVendor(m2)); } catch (e) {} } };
  const fmts = mac ? [["Colons", mac], ["Dashes (Windows)", mac.toUpperCase().replace(/:/g, "-")], ["Cisco", hex.match(/..../g).join(".")], ["HPE Comware / Huawei", hex.match(/..../g).join("-")], ["AOS-S", `${hex.slice(0, 6)}-${hex.slice(6)}`], ["Plain", hex.toUpperCase()]] : [];
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfFind">
    <div className="flex flex-wrap gap-2 items-end"><label className="block space-y-1 flex-1 min-w-[260px]"><span className="text-slate-400 block">MAC address or IP address</span><input id="ncfFindQ" className={`${inp} w-full`} value={q} placeholder="00:1A:2B:3C:4D:5E, 001a.2b3c.4d5e or 10.10.0.25" onChange={(e) => { setQ(e.target.value); setMv(null); setSw(null); }} onKeyDown={(e) => { if (e.key === "Enter") look(); }} /></label>
      <button type="button" id="ncfFindGo" className={btn} onClick={look}><Search className="w-3.5 h-3.5" />Look up</button>
      
      <button type="button" id="ncfFindSwitch" disabled={!!busy || (!mac && !ip)} title={!mac && !ip ? "Type a MAC or IP address first" : undefined} onClick={onSwitch} className="h-8 px-4 rounded text-white font-medium bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5 disabled:opacity-50"><Radar className="w-4 h-4" />Find it on the switch</button></div>
    {busy && <p className="text-amber-300" role="status">{busy}</p>}
    {(mv || sw || inPlan.length || inDev.length) ? <div className="grid gap-3 md:grid-cols-2" id="ncfFindOut">
      {mv && <section className="rounded-lg p-3 border border-slate-700" style={{ background: P.panel }}><h3 className="font-bold mb-1">Maker</h3><p id="ncfFindMaker" className={mv.err ? "text-red-400" : "text-slate-200"}>{mv.err || <><b>{mv.vendor}</b> <span className="text-slate-400">({mv.prefix})</span></>}</p></section>}
      {sw && <section className="rounded-lg p-3 border border-slate-700" style={{ background: P.panel }}><h3 className="font-bold mb-1">On the switch</h3>{sw.found ? <p id="ncfFindPort" className="text-slate-200">Port <b className="mono">{sw.port || "not in the MAC table"}</b>{sw.vlan ? <> · VLAN <b className="mono">{sw.vlan}</b></> : ""}{sw.mac ? <> · MAC <span className="mono">{sw.mac}</span></> : ""}{sw.ip && !ip ? <> · IP <span className="mono">{sw.ip}</span></> : ""}</p> : <p id="ncfFindPort" className="text-amber-300">The switch has not seen it. The device may be off, behind another switch, or quiet for a while.</p>}</section>}
      <section className="rounded-lg p-3 border border-slate-700" style={{ background: P.panel }}><h3 className="font-bold mb-1">In NetConfig</h3><div id="ncfFindRec">{inPlan.map((x, i) => <p key={`p${i}`}>IP plan: <b>{x.name || "(no name)"}</b> <span className="mono">{x.ip}</span></p>)}{inDev.map((d, i) => <p key={`d${i}`}>Devices: <b>{d.name}</b> {d.role ? `(${d.role})` : ""}</p>)}{!inPlan.length && !inDev.length && <p className="text-slate-400">Not in the IP plan or Devices.</p>}</div></section>
      {fmts.length > 0 && <section className="rounded-lg p-3 border border-slate-700" style={{ background: P.panel }}><h3 className="font-bold mb-1">MAC address formats</h3><table className="w-full" id="ncfFindFmt"><tbody>{fmts.map(([l, v]) => <tr key={l}><th className="font-normal text-slate-400">{l}</th><td className="mono">{v}</td><td><button type="button" aria-label={`Copy ${l}`} onClick={() => navigator.clipboard && navigator.clipboard.writeText(v)}><Copy className="w-3 h-3" /></button></td></tr>)}</tbody></table></section>}
    </div> : <p className="text-slate-400">Look up gives the maker and what NetConfig knows about it. Find it on the switch reads the connected switch's ARP and MAC tables over the console cable to give its port and VLAN.</p>}
    <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center gap-2"><button type="button" id="ncfFindWhole" className={btn} onClick={openScanner}><Radar className="w-3.5 h-3.5" />See every device on the switch</button><span className="text-slate-500">Opens the IP Scanner, which reads the whole switch table.</span></div>
  </div>;
}
