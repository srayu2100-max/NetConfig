// NetConfig (owner, 16–17 Nov 2026): Secure Office's network admin app, laid out exactly as the owner's mock-up of a
// MobaXterm-style workspace: a text menu with the clock, a toolbar of large coloured icons, Quick connect, the
// sessions sidebar with its footer tools, tabs, a welcome box, and a status bar; windows for AI Config, TFTP/FTP,
// Session (SSH, Serial, SFTP, RDP, Telnet, FTP), the network Toolbox, Games and Help. Everything works for real:
// the switch console cable over Web Serial, sessions per hotel, MultiExec to every connected console, split view,
// devices, the IP plan, config backups, Claude as the AI assistant and the encrypted vault.
// What a web page can't do (open SSH/Telnet/RDP connections, run a TFTP or X server, ping from this computer)
// is said plainly, with the command or file to do it from your own computer, or run from the switch over the cable.
// Shared records live in netconfig/d/… (administrators only); the vault is in each admin's own private records.
import { About } from "../views/AppAbout";
import { useEffect, useMemo, useRef, useState } from "react";
import "@xterm/xterm/css/xterm.css";
import { S } from "../lib/live";
import { useCol, newId, put } from "../suite/data";
import { saveDocAsk } from "../pdf/store";
import * as C from "./nc";
import { serialAllowed } from "./console";
import { AuditLog } from "./screens/Audit";
import { Scripts, ScriptAsk } from "./screens/Scripts"; import { LinkAsk } from "./screens/LinkAsk";
import { runScript } from "./script";
import { Recordings, presetRecording } from "./screens/Recordings";
import { Workspaces } from "./screens/Workspaces";
import { VncView } from "./screens/Vnc";
import { RdpView } from "./screens/Rdp";
import { SquareTerminal, LayoutGrid, TerminalSquare, Server, Folder, FolderOpen, Plus, Search, X, Calculator, Wrench, KeyRound, Lock, LockOpen, History, HardDrive, Sparkles, Toolbox, Radio, ListChecks, FileInput, Columns2, Settings, CircleHelp, Power, ChevronDown, ChevronRight, FileOutput, House, Pencil, BookOpen, Wifi, DatabaseBackup, CalendarClock } from "lucide-react";
import { Bulk } from "./screens/Bulk";
import { Schedules } from "./screens/Schedules";
import { watchScheduled } from "./schedIngest";
import { Guide } from "./screens/Guide";
import { PoeBudget, TransferTime, CommonPorts, PasswordGen } from "./tools/References";
import { ToolsHub, CheckHost, FindDevice, TOOLS, presetCheck, ToolHeader, TICON, toolColor, TOOL_CSS } from "./tools/Hub";
import { WifiAnalyzer, FloorHeatmap } from "./tools/Wifi";
import { IpScanner } from "./tools/IpScanner";
import { DnsTool, MailTool, ThisPc, Monitor as UptimeMonitor, CertTool } from "./tools/NetTools";
import { SnmpTool } from "./tools/Snmp";
import { TopologyMap } from "./tools/Topology";
import { PacketTool, HttpTool, FlowTool } from "./tools/Toolkit";
import { SwitchPort, JackTest, WakeOnLan, NetWatch, QuickCapture } from "./tools/PortFinder";
import { desktopNet } from "./tools/DesktopNet";
import { desktop, desktopTerm } from "../lib/desktop";
import { AiHelper } from "./screens/AiHelper";
import { LocalTerm } from "./screens/LocalTerm";
import { targetKeys, useGroups } from "./targets";
import { BroadcastBar, Snippets, ButtonBar, ImportSessions } from "./screens/Workbench";
import { closeNetConfig, autoConnect, COL, hotelName, P, PROTO, PORT, getConsole, SET, SIDE_KEY, SIDE_MIN, SIDE_MAX, SIDE_DEF, sideWidth, settings, clock, Modal } from "./shared";
import { Welcome } from "./screens/Welcome";
import { LicenseChip, useLicense } from "./screens/License";
import { Session } from "./screens/Session";
import { Tftp } from "./tools/Servers";
import { SettingsBox, Help } from "./screens/Settings";
import { useTeam } from "./team";
import { SessionModal } from "./screens/SessionModal";
import { Devices } from "./screens/Devices";
import { Ipam } from "./tools/IpPlan";
import { Backups } from "./screens/Backups";
import { AiJobs, keepProposal } from "./screens/AiJobs";
import { presetSubnet, Tools, Vlsm } from "./tools/Subnet";
import { Vault } from "./screens/Vault";
import { Editor } from "./screens/Editor";
import { Tunnel } from "./tools/Tunnel";

export function NetConfig() {
  const lic = useLicense();
  const sessions = useCol(COL.sessions), devices = useCol(COL.devices), vlans = useCol(COL.vlans), prefixes = useCol(COL.prefixes), ips = useCol(COL.ips), configs = useCol(COL.configs), firmware = useCol(COL.firmware), facts = useCol(COL.facts), jobs = useCol(COL.jobs);
  // Opened from a NetCraft device's "How to set up" (S.ncGuide): start on the Setup guide for its model.
  const [tabs, setTabs] = useState(() => [{ k: "home", t: "Home", I: House, c: "#60A5FA" }, ...(S.ncGuide ? [{ k: "guide", t: "Setup guide", I: BookOpen, c: "#22D3EE" }] : [])]), [cur, setCur] = useState(() => S.ncGuide ? "guide" : "home"), [q, setQ] = useState(""), [qc, setQc] = useState(""), [shut, setShut] = useState<any>({}), [note, setNote] = useState(""), [edit, setEdit] = useState(null);
  const [vault, setVault] = useState(undefined), [vkey, setVkey] = useState(null), [modal, setModal] = useState(null), [aiPreset, setAiPreset] = useState(""), [side, setSide] = useState(true), [sideW, setSideW] = useState(sideWidth), [split, setSplit] = useState(null), [multi, setMulti] = useState(false), [now, setNow] = useState(clock()), [cfg, setCfg] = useState(settings);
  // Config versions read by a scheduled backup while this page was closed, or just now (schedIngest.ts).
  const [bulkPreset, setBulkPreset] = useState(null);
  useEffect(() => watchScheduled((n) => setNote(`${n} new config version${n === 1 ? "" : "s"} from a scheduled backup ${n === 1 ? "is" : "are"} kept (Config backups).`)), []);
  useEffect(() => { C.vaultLoad().then(v => setVault(v || null)).catch(() => setVault(null)); }, []);
  useEffect(() => { const t = setInterval(() => setNow(clock()), 1000); return () => clearInterval(t); }, []);
  // Changes proposed by outside AI agents through the local MCP server arrive as draft jobs (AiJobs.tsx).
  useEffect(() => { const M = desktop() && desktop().mcp; if (!M) return; M.onPropose((j) => { keepProposal(j).then(() => setNote(`An outside AI agent proposed "${j.title}" for ${j.deviceName}: it waits in AI change jobs for your dry run and approval.`)); }); return () => M.onPropose(null); }, []);
  // Time open (owner, 17 Nov 2026): starts at 00:00:00 when NetConfig opens and stops when it's closed.
  const opened = useRef(Date.now()), up = Math.max(0, Math.floor((Date.now() - opened.current) / 1000)), upTxt = [Math.floor(up / 3600), Math.floor(up / 60) % 60, up % 60].map(n => String(n).padStart(2, "0")).join(":");
  // Esc belongs to the terminal (editors and pagers on the device use it), so it doesn't close NetConfig; Esc closes a window.
  const openTab = (k, t, I = Wrench, c = "#94A3B8") => { setTabs(ts => ts.some(x => x.k === k) ? ts : [...ts, { k, t, I, c }]); setCur(k); };
  const closeTab = (k) => { setTabs(ts => { const n = ts.filter(x => x.k !== k); if (cur === k) setCur(n.length ? n[n.length - 1].k : "home"); return n.length ? n : [{ k: "home", t: "Home", I: House, c: "#60A5FA" }]; }); if (split === k) setSplit(null); };
  const consoles = useRef({});
  // Broadcast (MultiExec): the chosen sessions; what is typed in one of them goes to the others too (Workbench.tsx).
  const [bcKeys, setBcKeys] = useState(() => new Set<string>()), [snip, setSnip] = useState(false), bcRef = useRef<any>({ on: false, keys: new Set(), send: () => {} });
  bcRef.current = { on: multi, keys: bcKeys, send: (from, d) => { for (const k of bcKeys) if (k !== from && consoles.current[k] && consoles.current[k].raw) consoles.current[k].raw(d); } };
  const live = () => Object.entries(consoles.current).filter(([, c]: any) => c.live && c.live());
  // Asked by the desktop app before it closes (electron/main.js): the console cables open in this page. SSH, Telnet,
  // tunnels and servers are counted by the app itself.
  (window as any).__ncBusy = () => { const n = live().filter(([k]) => { const x = k.startsWith("s:") && sessOf(k.slice(2)); return !x || x.proto === "serial"; }).length;
    return n ? [`${n} console cable session${n === 1 ? "" : "s"} connected`] : []; };
  // Scanner › IP plan or Devices (owner, 17 Nov 2026): each found device once per hotel; an address already in the
  // plan only gets its MAC filled in when it had none.
  const addScan = async (rows, hotel, asDevices) => { const h = Number(hotel) || 0; let added = 0, filled = 0, skipped = 0;
    for (const r of rows) { const nm = `${r.host || r.upnp || r.kind || r.vendor || "Device"}${r.port ? ` (${r.port})` : ""}`.slice(0, 60);
      if (asDevices) { if ((devices || []).some(d => Number(d.hotel) === h && ((r.ip && d.ip === r.ip) || (d.mac && d.mac === r.mac)))) { skipped++; continue; }
        await put(COL.devices, newId(), { name: nm, hotel: h, role: "Other", vendor: "other", model: "", ip: r.ip || "", mac: r.mac, location: r.port ? `Port ${r.port}${r.vlan ? `, VLAN ${r.vlan}` : ""}` : "", updatedAt: new Date().toISOString() }, `NetConfig device ${nm} (from scan)`); added++; continue; }
      if (!r.ip) { skipped++; continue; } const ex = (ips || []).find(x => Number(x.hotel) === h && x.ip === r.ip);
      if (ex) { if (!ex.mac) { const { id, ...d } = ex; await put(COL.ips, id, { ...d, mac: r.mac, updatedAt: new Date().toISOString() }, `NetConfig ip ${r.ip} MAC from scan`); filled++; } else skipped++; continue; }
      await put(COL.ips, newId(), { hotel: h, ip: r.ip, name: nm, mac: r.mac, updatedAt: new Date().toISOString() }, `NetConfig ip ${r.ip} (from scan)`); added++; }
    return { added, filled, skipped }; };
  const sendSnip = (text, to) => { const l = live(), on = new Set(targetKeys(to, l, tctx)), list = l.filter(([k]) => on.has(k));
    if (!list.length) return setNote(to === "this" ? "Open a connected session tab first, then send the snippet to it." : "No chosen session is connected."); for (const [, c] of list) (c as any).write(text, "snippet");
    setNote(`Sent to ${list.length === 1 ? (list[0][1] as any).name : `${list.length} sessions`}.`); };
  // A script's button: runs it on the session shown; what it prints is in Tools › Scripts.
  const runHere = (r) => { const c = consoles.current[cur]; if (!c || !c.live() || !c.tap) return setNote("Open a connected session tab first, then run the script on it.");
    setNote(`"${r.name}" is running on ${c.name}.`); runScript(r, cur, c, (x) => setNote(x.state === "failed" ? `"${r.name}" on ${c.name}: ${x.out[x.out.length - 1]}` : `"${r.name}" on ${c.name}: ${x.state}. Its output is in Tools › Scripts.`)); };
  const toggleBc = () => setMulti(m => { if (!m) setBcKeys(new Set(live().map(([k]) => k))); return !m; });
  const sendTo = (text) => { const c = consoles.current[cur] && consoles.current[cur].live() ? consoles.current[cur] : (live()[0] || [])[1]; if (!c) return setNote("Connect a console cable session first, then send commands to it."); c.write(text, "Send to console"); setNote("Sent to the console."); };
  const [quickS, setQuickS] = useState({});
  const [wifiGo, setWifiGo] = useState({ v: "test", n: 0 }), [snmpGo, setSnmpGo] = useState({ v: "snmpmib", n: 0 });
  const sessOf = (id) => sessions.find(s => s.id === id) || quickS[id];
  // Which sessions a command can go to (targets.tsx).
  const groups = useGroups(), tctx = { cur, screen: [cur, split], chosen: bcKeys, groups, folderOf: (k) => k.startsWith("s:") ? (sessOf(k.slice(2)) || {}).folder || "" : "", isSaved: (k) => k.startsWith("s:") && sessions.some(s => s.id === k.slice(2)) };
  const launch = (s) => openTab(`s:${s.id}`, s.name, PROTO[s.proto || "ssh"][1], PROTO[s.proto || "ssh"][2]);
  const quick = (val) => { const v = val.trim(); if (!v) return; const com = v.match(/^(com\d+|\/dev\/\S+)(?::(\d+))?$/i);
    // Commands (test, 6 Dec 2026: "ping 10.0.0.1" and "subnet 10.0.0.0/22" did nothing): ping, trace, ports, subnet.
    const cmd = v.match(/^(ping|trace|traceroute|tracert|mtr|pathping|ports?|portscan|scan|nmap|subnet|calc|cidr)\s+(.+)$/i), cidr = v.match(/^\d{1,3}(\.\d{1,3}){3}\s*(\/\d{1,2}|\s+\d{1,3}(\.\d{1,3}){3})$/);
    if (cidr || (cmd && /^(subnet|calc|cidr)$/i.test(cmd[1]))) { presetSubnet(cidr ? v : cmd[2].trim()); openTool("subnet"); setQc(""); return; }
    if (cmd) { const k = /^ping$/i.test(cmd[1]) ? "ping" : /^(mtr|pathping)$/i.test(cmd[1]) ? "mtr" : /^trace/i.test(cmd[1]) ? "traceroute" : "portscanner"; presetCheck(k, cmd[2].trim()); openTool("check"); setQc(""); return; }
    const s = com ? { id: `q-${newId()}`, name: `${com[1].toUpperCase()} console`, proto: "serial", baud: +(com[2] || cfg.baud) }
      : (() => { const m = v.match(/^(?:(ssh|telnet|sftp|ftp|rdp)(?::\/\/|\s+))?(?:([^@\s]+)@)?([\w.-]+|\[[0-9a-f:]+\])(?:(?::|\s+)(\d+))?$/i); if (!m) return null;
        // A plain word is a search, not a device (test: "zzzz" opened an SSH tab): a device needs an address, a dotted
        // name, user@ or ssh/telnet/… in front.
        if (!m[1] && !m[2] && !/[.:\[]/.test(m[3]) && !/^localhost$/i.test(m[3])) return null;
        const proto = (m[1] || "ssh").toLowerCase(), host = m[3].replace(/^\[|\]$/g, ""); return { id: `q-${newId()}`, name: host, proto, user: m[2] || "", host, port: m[4] || PORT[proto] }; })();
    if (!s) return setNote(`Nothing matches "${v}". Type user@host, telnet host 23, com3:9600, ping 10.0.0.1, subnet 10.0.0.0/22, or a tool or session name.`);
    setQuickS(x => ({ ...x, [s.id]: s })); autoConnect(s); launch(s); setQc(""); };
  const shown = sessions.filter(s => !q.trim() || `${s.name} ${s.host || ""} ${s.folder || ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  const tree = useMemo(() => { const t = {}; for (const s of shown) { const h = hotelName(s.hotel), f = s.folder || ""; ((t[h] = t[h] || {})[f] = t[h][f] || []).push(s); } return t; }, [shown]);
  // Answers a line to show.
  const exportSessions = async (): Promise<string> => { const data = JSON.stringify(sessions.map(({ id, cred, ...s }) => s), null, 1), name = `NetConfig sessions ${new Date().toISOString().slice(0, 10)}.json`;
    try { const r = await saveDocAsk(new File([data], name, { type: "application/json" }), { tool: "NetConfig" }); return r ? `${r.name} is saved (passwords are never exported).` : `${name} wasn't saved.`; } catch (e) { return (e && e.message) || "That couldn't be exported."; } };
  const saveCfg = (c) => { setCfg(c); try { localStorage.setItem(SET, JSON.stringify(c)); } catch (e) {} };
  // A terminal on this computer, straight away (top bar, Home): the usual shell, Ask AI closed until asked for.
  const openTerminal = () => { if (!desktopTerm()) return setNote("A terminal on this computer needs the NetConfig desktop app for macOS.");
    const n = Object.values(quickS).filter((x: any) => x.proto === "local").length, s = { id: `q-${newId()}`, name: n ? `Terminal ${n + 1}` : "Terminal", proto: "local" };
    setQuickS(x => ({ ...x, [s.id]: s })); launch(s); };
  const newSession = () => setEdit({ kind: "session", v: { proto: "ssh", port: 22, baud: cfg.baud, hotel: S.adminScope ?? 0, user: "" } });
  // The icon of a tab opened from the rail (the old toolbar list, no longer shown, only gave these; clean-up 20 Dec 2026).
  const TB = [["devices", "", HardDrive], ["backups", "", History], ["guide", "", BookOpen], ["vault", "", KeyRound], ["tools", "", Toolbox]];
  // A tool card on the Tools page: its own tab, or the servers' window.
  const TAB = { packet: "Packet sender", http: "HTTP / REST tester", flow: "Flow collector", snmpmib: "SNMP tools", snmpwalk: "SNMP tools", snmptrap: "SNMP tools", snmpgraph: "SNMP tools", snmpports: "SNMP tools", bulk: "Run on many", sched: "Schedules and alerts", jobs: "AI change jobs", audit: "Audit log", recordings: "Session recordings", scripts: "Scripts", dnslookup: "DNS lookup", smtp: "Mail server test", thispc: "This computer", monitor: "Uptime monitor", ssl: "Certificate check", switchport: "Switch port finder", jacktest: "Network jack test", wol: "Wake-on-LAN", netwatch: "Rogue DHCP and IP conflict watch", qcapture: "Quick capture", topology: "Topology map", ipscan: "IP Scanner", check: "Check a host", find: "Find a device", wifian: "Wi-Fi and LAN", wifi: "Wi-Fi and LAN", heatmap: "Floor heatmap", tunnel: "Tunneling", subnet: "Subnet calculator", vlsm: "VLSM planner", ipam: "IP plan", poe: "PoE budget", password: "Password generator", ports: "Common ports", transfer: "Transfer time" };
  const KEY = { wifian: "wifi", snmpmib: "snmp", snmpwalk: "snmp", snmptrap: "snmp", snmpgraph: "snmp", snmpports: "snmp" };
  // The header of each tool's tab: [tool for its icon and colour, title, what it does, icon]; empty parts come from Tools.
  const HEAD: Record<string, any[]> = { packet: ["packet"], http: ["http"], flow: ["flow"], bulk: ["bulk"], sched: ["sched"], jobs: ["jobs"], audit: ["audit"], recordings: ["recordings"], scripts: ["scripts"], dnslookup: ["dnslookup"], smtp: ["smtp"], thispc: ["thispc"], monitor: ["monitor"], ssl: ["ssl"], switchport: ["switchport"], jacktest: ["jacktest"], wol: ["wol"], netwatch: ["netwatch"], qcapture: ["qcapture"], topology: ["topology"], ipscan: ["ipscan"], check: ["check"], find: ["find"], tunnel: ["tunnel"], ipam: ["ipam"],
    subnet: ["subnet"], vlsm: ["vlsm"], password: ["password"], poe: ["poe"], transfer: ["transfer"], ports: ["ports"],
    refs: ["poe"], // a workspace saved before the split reopens its Handy references tab as PoE budget
    heatmap: ["heatmap"],
    snmp: ["snmpmib", "SNMP tools", "MIB browser, SNMP walk, trap receiver, live graphs and a switch-port map, over SNMP v1, v2c and v3.", TICON.snmpmib],
    wifi: ["wifi", "Wi-Fi and LAN", "Speed, websites and video at each location with PDF reports, plus the networks and channels around you.", Wifi],
    servers: ["tftp", desktopNet() ? "Servers on this computer" : "TFTP server", desktopNet() ? "TFTP, SFTP / SCP / HTTP, Syslog, DHCP, SNTP, DNS and iperf3, started and stopped from here." : "Firmware upgrades and config backups for switches and phones.", Server] };
  // Wi-Fi and LAN is one tool: the room test card opens its Room test, the analyzer card its Networks.
  const openTool = (k) => { if (/^snmp(mib|walk|trap|graph|ports)$/.test(k)) setSnmpGo(g => ({ v: k, n: g.n + 1 }));
    if (k === "wifi" || k === "wifian") setWifiGo(g => ({ v: k === "wifi" ? "test" : "networks", n: g.n + 1 }));
    const hk = HEAD[KEY[k] || k] ? HEAD[KEY[k] || k][0] : k;
    if (TAB[k]) return openTab(KEY[k] || k, TAB[k], TICON[hk] || Calculator, toolColor(hk));
    if (k === "tftp") { setSvc("tftp"); return openServers("tftp"); }
    if (!desktopNet()) return setNote("The Syslog, DHCP, DNS and SNTP servers run in the NetConfig desktop app, from that computer.");
    setSvc(k); openServers(k); };
  // TFTP and the other servers were a pop-up window; since the tools redesign (owner, 20 Dec 2026) they are a tab like every tool.
  const openSched = () => openTool("sched");
  const openServers = (k) => { setSvc(k); openTab("servers", desktopNet() ? "Servers" : "TFTP server", Server, toolColor("tftp")); };
  // Actions the box at the top (Ctrl+K) also finds; each has its own place on screen too. There is no More menu any more
  // (owner, 23 Dec 2026): AI Config and the Setup guide are in the menu, Run on many and the Audit log in Tools,
  // Workspaces beside the tabs, and Import, Export, Back up and Restore in Settings › Your data.
  const ACTIONS = [["vault", "Vault", KeyRound, () => openTab("vault", "Vault", KeyRound, P.muted)], ["workspaces", "Workspaces", LayoutGrid, () => setModal("workspaces")],
    ["import", "Import sessions", FileInput, () => setModal("import")], ["export", "Export sessions", FileOutput, () => exportSessions().then(t => t && setNote(t))],
    ["data", "Back up or restore…", DatabaseBackup, () => setModal("settings")]];
  const [svc, setSvc] = useState("tftp");
  // Escape closes the window in front.
  useEffect(() => { const k = (e) => { if (e.key === "Escape" && (edit || modal)) { setEdit(null); setModal(null); } }; document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k); }, [edit, modal]);
  // The menu on the left (redesign): [data-rib, label, icon, open, is it the page shown]. Servers opens the TFTP and servers window.
  const RAIL = [["home", "Home", House, () => setCur("home"), cur === "home"], ["sessions", "Sessions", TerminalSquare, () => setSide(x => !x), side],
    ["devices", "Devices", HardDrive, () => openTab("devices", "Devices", HardDrive, P.muted), cur === "devices"], ["backups", "Config backups", History, () => openTab("backups", "Config backups", History, P.muted), cur === "backups"],
    ["tools", "Tools", Toolbox, () => openTab("tools", "Tools", Toolbox, P.muted), cur === "tools"], ["wifian", "Wi-Fi", Wifi, () => openTool("wifi"), cur === "wifian" || cur === "wifi"],
    ["servers", "Servers", Server, () => openServers("tftp"), cur === "servers"],
    ["ai", "AI Config", Sparkles, () => setModal("ai"), modal === "ai"], ["guide", "Setup guide", BookOpen, () => openTab("guide", "Setup guide", BookOpen, P.muted), cur === "guide"], ["-", "gap"],
    ["settings", "Settings", Settings, () => setModal("settings"), modal === "settings"], ["help", "Help & About", CircleHelp, () => setModal("help"), modal === "help"]];
  // The box at the top: an address connects (Quick connect); anything else finds a place, a tool or a saved session (Ctrl+K).
  const quickRef = useRef<HTMLInputElement>(null), [qi, setQi] = useState(0);
  const looksLikeAddr = (v) => /^\s*((ssh|telnet|sftp|ftp|rdp)(:\/\/|\s+)|[^\s@]+@|com\d+|\/dev\/|\d{1,3}(\.\d{1,3}){3}|\[?[0-9a-f]*:[0-9a-f:]+\]?$)/i.test(v);
  const findHits = (v) => { const w = String(v || "").trim().toLowerCase(); if (!w) return [];
    const all = [...RAIL.filter(r => r[0] !== "-").map(([k, l, I, f]: any) => ({ k: `p:${k}`, l, I, kind: "Place", go: f, w: l })),
      ...TOOLS.map(([k, l, d, , , , words]) => ({ k: `t:${k}`, l, I: Toolbox, kind: "Tool", go: () => openTool(k), w: `${l} ${d} ${words}` })),
      ...ACTIONS.map(([k, l, I, f]: any) => ({ k: `m:${k}`, l, I, kind: "Action", go: f, w: l })),
      ...sessions.map(x => ({ k: `s:${x.id}`, l: `Connect to ${x.name}`, I: (PROTO[x.proto] || PROTO.ssh)[1], kind: "Session", go: () => launch(x), w: `${x.name} ${x.host || ""} ${x.folder || ""}` }))];
    return all.filter(h => w.split(/\s+/).every(p => h.w.toLowerCase().includes(p))).slice(0, 8); };
  useEffect(() => { const k = (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); quickRef.current && quickRef.current.focus(); } };
    document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k); }, []);
  // Workspaces: icons can't be saved, so a reopened tab takes its icon from the menu or Tools entry with the same key.
  // The Config builder was removed (23 Dec 2026), so a workspace saved with its tab opens without it.
  const keepable = (k) => k.startsWith("s:") ? sessions.some(s => s.id === k.slice(2)) : k !== "builder";
  const iconOf = (k) => { if (k === "home") return House; if (k.startsWith("s:")) { const s = sessOf(k.slice(2)); return PROTO[(s && s.proto) || "ssh"][1]; }
    const e = TB.find(x => x[0] === k); return e ? e[2] : (k === "wifi" || k === "wifian") ? Wifi : k === "tools" ? Toolbox : k === "servers" ? Server : HEAD[k] ? (HEAD[k][3] || TICON[HEAD[k][0]] || Calculator) : Calculator; };
  const openWs = (w, conn) => { const have = new Set(tabs.map(t => t.k)), add = w.tabs.filter(t => !have.has(t.k) && keepable(t.k)).map(t => ({ ...t, I: iconOf(t.k) }));
    setTabs(ts => [...ts, ...add]); if (w.cur && keepable(w.cur)) setCur(w.cur); setSplit(w.split && keepable(w.split) && w.split !== w.cur ? w.split : null); setModal(null);
    const gone = w.tabs.length - w.tabs.filter(t => keepable(t.k)).length;
    if (conn) setTimeout(() => { for (const t of w.tabs) if (t.k.startsWith("s:")) { const c = consoles.current[t.k]; if (c && !c.live() && c.connect) c.connect(); } }, 700);
    setNote(`Workspace "${w.name}" is open.${gone ? ` ${gone} tab${gone === 1 ? " was" : "s were"} for a session or page that no longer exists.` : ""}`); };
  const hk = (k) => k === "wifian" ? "wifi" : k;
  const team = useTeam(setNote), [fipsOn, setFipsOn] = useState(false);
  useEffect(() => { const F = desktop() && desktop().fips; if (!F) return; F.get().then((v) => setFipsOn(v === true)); const f = (e: any) => setFipsOn(!!e.detail); window.addEventListener("nc-fips", f); return () => window.removeEventListener("nc-fips", f); }, []);
  const inApp = (s) => !!s && s.proto === "rdp" && !!(desktop() && desktop().rdp && desktop().rdp.connect);   // Remote Desktop drawn in the tab
  const tabView = (t) => <>
    {HEAD[hk(t.k)] && <><style>{TOOL_CSS}</style><ToolHeader k={HEAD[hk(t.k)][0]} title={HEAD[hk(t.k)][1]} desc={HEAD[hk(t.k)][2]} I={HEAD[hk(t.k)][3]} onBack={() => openTab("tools", "Tools", Toolbox, P.muted)} /></>}
    {t.k === "home" && <Welcome sessions={sessions} devices={devices} configs={configs} vault={vault} cfg={cfg} launch={launch} openTool={openTool} openTab={openTab}
      onSerial={() => setEdit({ kind: "session", v: { proto: "serial", baud: cfg.baud, name: "Console cable", hotel: S.adminScope ?? 0, port: null } })} onNew={newSession} onImport={() => setModal("import")} onTerminal={openTerminal} />}
    {t.k.startsWith("s:") && sessOf(t.k.slice(2)) && sessOf(t.k.slice(2)).proto === "vnc" && <VncView s={sessOf(t.k.slice(2))} vault={vault} vkey={vkey} setNote={setNote} />}
    {t.k.startsWith("s:") && inApp(sessOf(t.k.slice(2))) && <RdpView s={sessOf(t.k.slice(2))} vault={vault} vkey={vkey} setNote={setNote} reg={(api) => { consoles.current[t.k] = api; }} />}
    {t.k.startsWith("s:") && sessOf(t.k.slice(2)) && sessOf(t.k.slice(2)).proto === "local" && <LocalTerm s={sessOf(t.k.slice(2))} tk={t.k} reg={(api) => { consoles.current[t.k] = api; }} setNote={setNote} cfg={cfg} onClose={() => closeTab(t.k)} openSettings={() => setModal("settings")} />}
    {t.k.startsWith("s:") && sessOf(t.k.slice(2)) && sessOf(t.k.slice(2)).proto !== "vnc" && sessOf(t.k.slice(2)).proto !== "local" && !inApp(sessOf(t.k.slice(2))) && <Session s={sessOf(t.k.slice(2))} tk={t.k} bc={bcRef} reg={(api) => { consoles.current[t.k] = api; }} vault={vault} vkey={vkey} setNote={setNote} cfg={cfg} />}
    {t.k === "devices" && <Devices rows={devices} configs={configs} sessions={sessions} setEdit={setEdit} openTab={openTab} />}
    {t.k === "ipam" && <Ipam vlans={vlans} prefixes={prefixes} ips={ips} setEdit={setEdit} setNote={setNote} />}
    {t.k === "tools" && <ToolsHub open={openTool} />}
    {t.k === "check" && <CheckHost sendTo={sendTo} live={live} />}
    {t.k === "dnslookup" && <DnsTool setNote={setNote} />}
    {t.k === "smtp" && <MailTool />}
    {t.k === "thispc" && <ThisPc />}
    {t.k === "monitor" && <UptimeMonitor devices={devices || []} />}
    {t.k === "ssl" && <CertTool />}
    {t.k === "packet" && <PacketTool />}
    {t.k === "http" && <HttpTool />}
    {t.k === "flow" && <FlowTool />}
    {t.k === "snmp" && <SnmpTool go={snmpGo} devices={devices || []} />}
    {t.k === "switchport" && <SwitchPort />}
    {t.k === "jacktest" && <JackTest />}
    {t.k === "wol" && <WakeOnLan ips={ips} />}
    {t.k === "netwatch" && <NetWatch />}
    {t.k === "qcapture" && <QuickCapture />}
    {t.k === "topology" && <TopologyMap live={live} setNote={setNote} />}
    {t.k === "find" && <FindDevice live={live} setNote={setNote} ips={ips} devices={devices} openScanner={() => openTool("ipscan")} />}
    {t.k === "tunnel" && <div className="px-6 pb-6"><Tunnel setNote={setNote} vault={vault} vkey={vkey} /></div>}
    {(t.k === "poe" || t.k === "refs") && <PoeBudget />}
    {t.k === "transfer" && <TransferTime />}
    {t.k === "ports" && <CommonPorts />}
    {t.k === "password" && <PasswordGen setNote={setNote} />}
    {t.k === "ipscan" && <IpScanner live={live} setNote={setNote} addScan={addScan} prefixes={prefixes} ips={ips} connect={quick} devices={devices || []} />}
    {t.k === "backups" && <Backups devices={devices} configs={configs} setNote={setNote} live={live} sendTo={sendTo} onRollback={(p) => { setBulkPreset(p); openTool("bulk"); }} openSchedules={openSched} />}
    {t.k === "guide" && <Guide start={S.ncGuide} vlans={vlans} prefixes={prefixes} sendTo={sendTo} setNote={setNote} onConsole={(name, baud) => setEdit({ kind: "session", v: { proto: "serial", baud, name, hotel: S.adminScope ?? 0, port: null } })}
      onAsk={(m) => { setAiPreset(m); setModal("ai"); }} onDownloadConsole={(name, baud) => getConsole(name, baud, setNote)} />}
    {t.k === "subnet" && <Tools />}
    {t.k === "vlsm" && <Vlsm />}
    {(t.k === "wifi" || t.k === "wifian") && <WifiAnalyzer setNote={setNote} cfg={cfg} saveCfg={saveCfg} go={wifiGo} start={wifiGo.v} />}
    {t.k === "heatmap" && <FloorHeatmap setNote={setNote} />}
    {t.k === "servers" && <div className="px-6 pb-6 space-y-4 text-xs text-slate-300" id="ncfServers"><Tftp key={svc} firmware={firmware} cfg={cfg} saveCfg={saveCfg} setNote={setNote} sendTo={sendTo} svc={svc} /></div>}
    {t.k === "audit" && <AuditLog setNote={setNote} onReplay={(id, at) => { presetRecording(id, at); openTool("recordings"); }} />}
    {t.k === "scripts" && <Scripts live={live} ctx={tctx} sessions={sessions} setNote={setNote} />}
    {t.k === "recordings" && <Recordings setNote={setNote} cfg={cfg} saveCfg={saveCfg} />}
    {t.k === "jobs" && <AiJobs devices={devices} configs={configs} facts={facts} jobs={jobs} live={live} setNote={setNote} openSettings={() => setModal("settings")} />}
    {t.k === "bulk" && <Bulk live={live} setNote={setNote} preset={bulkPreset} />}
    {t.k === "sched" && <Schedules devices={devices} sessions={sessions} vault={vault} vkey={vkey} setNote={setNote} />}
    {t.k === "vault" && <Vault vault={vault} setVault={setVault} vkey={vkey} setVkey={setVkey} setNote={setNote} />}</>;
  const rowBtn = "w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left hover:bg-[#1f2328]";
  return <div className="shell fixed inset-0 z-50 flex flex-col overflow-hidden select-none" id="netConfig" style={{ background: P.bg, color: P.text, fontFamily: "Inter, system-ui, sans-serif" }}>
    <style>{`#netConfig .nc2-in{background:${P.inp};border:1px solid ${P.line};color:${P.text}}#netConfig .nc2-btn{border:1px solid #33383f;background:#22262b;color:#E6E8EB}#netConfig .nc2-btn:hover{background:#2a2f35}#netConfig .nc2-nav:hover{background:#1f2328;color:#fff}@media (max-height:780px){#netConfig .nc2-nav{padding-top:3px;padding-bottom:3px;gap:2px}#netConfig .nc2-nav svg{width:18px;height:18px}}
      #netConfig .nc2-pri{background:#2fb36d;border-color:#2fb36d;color:#08140d}#netConfig .nc2-pri:hover{background:#3cc47c}#netConfig :focus-visible{outline:2px solid #5fd897;outline-offset:1px}
      #netConfig .nc2-tb:hover{background:#334155}#netConfig .nc2-tb:hover svg{transform:scale(1.1)}#netConfig .nc2-tb svg{transition:transform .15s}
      #netConfig table td,#netConfig table th{border-bottom:1px solid #22262b;padding:6px 8px;text-align:left;vertical-align:top}#netConfig pre{white-space:pre-wrap;word-break:break-word}
      #netConfig ::-webkit-scrollbar{width:6px;height:6px}#netConfig ::-webkit-scrollbar-track{background:#121417}#netConfig ::-webkit-scrollbar-thumb{background:#33383f;border-radius:3px}
      #netConfig .mono{font-family:"JetBrains Mono",Menlo,Consolas,monospace}`}</style>
    {/* One top bar (redesign, 6 Dec 2026): the name, one box to connect or find a tool (Ctrl+K), the Vault and New session.
        The 15 toolbar buttons are gone: places are in the menu on the left, session actions sit beside the tabs. */}
    <header className="shrink-0 flex flex-wrap items-center gap-3 px-4 py-2.5" style={{ background: P.panel, borderBottom: `1px solid ${P.line}` }}>
      <div className="flex items-center gap-2.5 shrink-0 w-[168px]" id="ncfBrand"><span className="w-[30px] h-[30px] rounded-lg grid place-items-center text-[16px] font-bold" aria-hidden="true" style={{ background: P.accent, color: "#08140d" }}>N</span>
        <span className="text-[16px] font-bold text-slate-50">NetConfig</span></div>
      <div className="relative flex-1 min-w-[260px] max-w-[720px] flex items-center gap-2 rounded-[10px] px-3 h-10 border border-[#33383f] focus-within:border-[#2fb36d]" style={{ background: P.inp }}>
        <Search className="w-4 h-4 shrink-0" style={{ color: P.muted }} />
        <input id="ncfQuick" ref={quickRef} value={qc} onChange={(e) => { setQc(e.target.value); setQi(0); }} onKeyDown={(e) => { const m = findHits(qc);
            if (e.key === "ArrowDown" && m.length) { e.preventDefault(); setQi(i => Math.min(m.length - 1, i + 1)); }
            if (e.key === "ArrowUp" && m.length) { e.preventDefault(); setQi(i => Math.max(0, i - 1)); }
            if (e.key === "Escape") { setQc(""); (e.target as any).blur(); }
            if (e.key === "Enter") { if (m.length && !looksLikeAddr(qc)) { m[Math.min(qi, m.length - 1)].go(); setQc(""); } else quick(qc); } }}
          placeholder="Connect or search: admin@10.10.0.1, com3:9600, ping, subnet..." aria-label="Quick connect" className="flex-1 min-w-0 bg-transparent border-0 text-[14px]" style={{ color: P.text, outline: "none" }} autoComplete="off" spellCheck={false} />
        <span className="mono text-[11px] rounded px-1.5 py-0.5 shrink-0" style={{ color: P.muted, border: "1px solid #33383f" }}>Ctrl K</span>
        {qc.trim() && !looksLikeAddr(qc) && findHits(qc).length > 0 && <div role="listbox" id="ncfFind" aria-label="Matches" className="absolute left-0 right-0 top-[calc(100%+4px)] z-[62] rounded-lg py-1 shadow-xl" style={{ background: P.panel, border: `1px solid ${P.line}` }}>
          {findHits(qc).map((h, i) => <button key={h.k} type="button" role="option" aria-selected={i === qi} onMouseDown={(e) => { e.preventDefault(); h.go(); setQc(""); }} className="flex items-center gap-2.5 w-full text-left px-3 py-2 text-[13px] hover:bg-[#1f2328]" style={{ background: i === qi ? "#1f2a24" : undefined, color: P.text }}><h.I className="w-4 h-4" style={{ color: P.muted }} />{h.l}<span className="ml-auto text-[11px]" style={{ color: P.muted }}>{h.kind}</span></button>)}</div>}
      </div>
      <div className="ml-auto flex items-center gap-2 shrink-0">
        <LicenseChip st={lic} />
        <button type="button" data-rib="vaultbar" onClick={() => openTab("vault", "Vault", KeyRound, P.muted)} className="nc2-btn inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-[13px]">{vault && vkey ? <LockOpen className="w-3.5 h-3.5 text-emerald-400" /> : <Lock className="w-3.5 h-3.5 text-amber-400" />}{vault === undefined ? "Vault" : !vault ? "Vault: set up" : vkey ? "Vault unlocked" : "Vault locked"}</button>
        {desktopTerm() && <button type="button" data-rib="terminal" onClick={openTerminal} title="A terminal on this computer, with Ask AI" className="nc2-btn inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-[13px]"><SquareTerminal className="w-4 h-4" style={{ color: "#22D3EE" }} />Terminal</button>}
        <button type="button" data-rib="session" onClick={newSession} className="nc2-btn nc2-pri inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-[13px] font-semibold"><Plus className="w-4 h-4" />New session</button>
      </div>
    </header>
    {multi && <BroadcastBar consoles={live()} keys={bcKeys} setKeys={setBcKeys} onOff={() => setMulti(false)} setNote={setNote} ctx={tctx} />}
    {note && <div role="status" id="ncfNote" className="shrink-0 flex items-center justify-between px-3 py-1.5 text-xs" style={{ background: "#064E3B", color: "#A7F3D0" }}><span>{note}</span><button type="button" aria-label="Dismiss" onClick={() => setNote("")}><X className="w-3.5 h-3.5" /></button></div>}
    <div className="flex flex-1 min-h-0 overflow-hidden">
      {/* The menu on the left (redesign): every place once, with its name under the icon. */}
      <nav aria-label="Main" id="ncfRail" className="w-[80px] shrink-0 flex flex-col items-center gap-0.5 py-2 overflow-y-auto" style={{ background: P.panel, borderRight: `1px solid ${P.line}` }}>
        {RAIL.map(([k, l, I, f, on]: any) => k === "-" ? <span key={l} className="flex-1" /> : <button key={k} type="button" data-rib={k} onClick={f} aria-pressed={on} aria-current={on ? "page" : undefined}
          className="nc2-nav flex flex-col items-center gap-1 w-16 py-2 rounded-lg text-[11px]" style={{ background: on && k !== "sessions" ? "#1f2a24" : undefined, color: on ? "#fff" : P.muted }}><I className="w-5 h-5" style={{ color: on ? P.accent : undefined }} />{l}</button>)}
        <button type="button" id="ncfBack" data-rib="exit" onClick={closeNetConfig} className="nc2-nav flex flex-col items-center gap-1 w-16 py-2 rounded-lg text-[11px] text-red-300"><Power className="w-5 h-5" />Exit</button>
      </nav>
      {side && <aside className="shrink-0 flex flex-col min-h-0 relative" id="ncfSide" style={{ width: sideW, background: P.panel, borderRight: `1px solid ${P.line}` }} aria-label="Sessions">
        <div className="p-3 flex items-center gap-2 text-[13px]" style={{ borderBottom: `1px solid ${P.line}` }}>
          <div className="relative flex-1"><Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" /><input id="ncfFilter" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter sessions" aria-label="Search sessions" className="w-full rounded-lg pl-8 pr-2 h-8 text-[13px] nc2-in" /></div>
          <button type="button" title="New Session" aria-label="New session" onClick={() => setEdit({ kind: "session", v: { proto: "ssh", port: 22, baud: cfg.baud, hotel: S.adminScope ?? 0 } })} className="nc2-btn h-8 w-8 grid place-items-center rounded-lg"><Plus className="w-4 h-4" /></button></div>
        <div className="flex-1 overflow-y-auto p-2 space-y-2 text-[13px]" id="ncfTree">
          <div className="space-y-1"><button type="button" onClick={() => setShut({ ...shut, __user: !shut.__user })} className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg font-semibold hover:bg-[#1f2328] text-white">
            <span className="flex items-center gap-2">Saved sessions</span>{shut.__user ? <ChevronRight className="w-3 h-3 text-slate-400" /> : <ChevronDown className="w-3 h-3 text-slate-400" />}</button>
            {!shut.__user && <div className="pl-3 space-y-1 mt-1">
              {!sessions.length && <p className="px-2 py-1 text-slate-500">No sessions yet. New session adds a console cable, SSH, SFTP, RDP, Telnet or FTP session.</p>}
              {Object.entries(tree).map(([h, fs]) => <div key={h}>{Object.keys(tree).length > 1 || Object.keys(fs).some(Boolean) ? null : null}
                {Object.entries(fs).map(([f, ss]) => { const k = `${h}/${f}`, closed = shut[k], label = f ? `${h} · ${f}` : h;
                  return <div key={k}><div className="flex items-center"><button type="button" onClick={() => setShut({ ...shut, [k]: !closed })} className={`${rowBtn} text-slate-200 flex-1 min-w-0`}>{closed ? <Folder className="w-3.5 h-3.5 text-slate-400" /> : <FolderOpen className="w-3.5 h-3.5 text-slate-400" />}<span className="truncate">{label}</span></button>
                    {ss.length > 1 && <button type="button" data-openall={label} title="Open every session of this folder in tabs" onClick={() => ss.forEach(launch)} className="shrink-0 px-1.5 text-[10px] text-cyan-400 hover:underline">Open all</button>}</div>
                    {!closed && <div className="pl-3">{ss.map(s => { const [, I, col] = PROTO[s.proto || "ssh"] || PROTO.ssh; return <div key={s.id} className="group flex items-center">
                      <button type="button" data-session={s.name} onClick={() => launch(s)} className={`${rowBtn} text-slate-300 flex-1 min-w-0`} title={`${(PROTO[s.proto] || PROTO.ssh)[0]} ${s.host || `${s.baud} baud`}`}><I className="w-3.5 h-3.5 shrink-0" style={{ color: col }} /><span className="truncate">{s.name}</span></button>
                      <button type="button" aria-label={`Edit ${s.name}`} onClick={() => setEdit({ kind: "session", v: s })} className="opacity-0 group-hover:opacity-100 focus:opacity-100 px-1 text-slate-400 hover:text-white"><Pencil className="w-3 h-3" /></button></div>; })}</div>}</div>; })}</div>)}
            </div>}</div>
        </div>
        {/* Drag to resize; drag far left to hide (Sessions in the menu brings it back); double-click for the usual width; arrows on the keyboard. */}
        <div role="separator" id="ncfSideGrip" aria-orientation="vertical" aria-label="Resize the sessions list" aria-valuenow={sideW} aria-valuemin={SIDE_MIN} aria-valuemax={SIDE_MAX} tabIndex={0}
          title="Drag to resize. Double-click for the usual width."
          className="absolute top-0 bottom-0 -right-[3px] w-[6px] z-10 cursor-col-resize hover:bg-[#2fb36d]/60 focus-visible:bg-[#2fb36d]/60"
          onDoubleClick={() => { setSideW(SIDE_DEF); try { localStorage.setItem(SIDE_KEY, String(SIDE_DEF)); } catch (e) {} }}
          onKeyDown={(e) => { const d = e.key === "ArrowLeft" ? -16 : e.key === "ArrowRight" ? 16 : 0; if (!d) return; e.preventDefault();
            const w = Math.min(SIDE_MAX, Math.max(SIDE_MIN, sideW + d)); setSideW(w); try { localStorage.setItem(SIDE_KEY, String(w)); } catch (x) {} }}
          onPointerDown={(e) => { if (e.button !== 0) return; e.preventDefault(); const g = e.currentTarget, x0 = e.clientX, w0 = sideW; let w = w0, hide = false;
            g.setPointerCapture(e.pointerId); document.body.style.cursor = "col-resize";
            const move = (ev) => { const raw = w0 + ev.clientX - x0; hide = raw < SIDE_MIN - 60; w = Math.min(SIDE_MAX, Math.max(SIDE_MIN, raw)); setSideW(w); };
            const up = () => { g.removeEventListener("pointermove", move); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); document.body.style.cursor = "";
              if (hide) { setSide(false); setSideW(w0); w = w0; } try { localStorage.setItem(SIDE_KEY, String(w)); } catch (x) {} };
            g.addEventListener("pointermove", move); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up); }} />
      </aside>}
      <main className="flex-1 min-w-0 flex flex-col min-h-0 relative" style={{ background: P.bg }}>
        <div className="shrink-0 flex items-center overflow-x-auto h-10 px-2 gap-1 text-[13px]" role="tablist" style={{ background: P.panel, borderBottom: `1px solid ${P.line}` }}>
          {tabs.map(t => <div key={t.k} role="tab" aria-selected={cur === t.k} data-tabk={t.k} onClick={() => setCur(t.k)} className="flex items-center gap-2 px-3 py-1.5 rounded-t cursor-pointer shrink-0"
            style={{ background: cur === t.k ? P.bg : P.panel, color: cur === t.k ? "#fff" : "#94A3B8", border: `1px solid ${cur === t.k ? "#475569" : "transparent"}`, borderBottom: "none", fontWeight: cur === t.k ? 500 : 400 }}>
            {multi && bcKeys.has(t.k) && <span className="text-amber-400" title="In the broadcast" data-bcmark>◆</span>}<t.I className="w-3.5 h-3.5" style={{ color: cur === t.k ? P.accent : P.muted }} /><span className="max-w-[130px] truncate">{t.t}</span>
            {t.k !== "home" && <button type="button" aria-label={`Close ${t.t}`} onClick={(e) => { e.stopPropagation(); closeTab(t.k); }} className="hover:text-red-400"><X className="w-3 h-3" /></button>}</div>)}
          <button type="button" title="New Session" aria-label="New session" onClick={() => setEdit({ kind: "session", v: { proto: "ssh", port: 22, baud: cfg.baud, hotel: S.adminScope ?? 0 } })} className="ml-1 px-2 py-1 text-slate-400 hover:text-white"><Plus className="w-3.5 h-3.5" /></button>
          <span className="flex-1" />
          {/* What you do with open sessions sits beside their tabs (redesign). */}
          <span className="flex items-center gap-1 shrink-0" role="group" aria-label="Session actions">
            {[["split", "Split", Columns2, () => { const other = [...tabs].reverse().find(t => t.k !== cur); if (split) return setSplit(null); if (!other) return setNote("Open a second tab to split the view."); setSplit(other.k); }, !!split],
              ["multi", "Broadcast", Radio, toggleBc, multi], ["snippets", "Snippets", ListChecks, () => setSnip(x => !x), snip], ["workspaces", "Workspaces", LayoutGrid, () => setModal("workspaces"), modal === "workspaces"]].map(([k, l, I, f, on]: any) =>
              <button key={k} type="button" data-rib={k} onClick={f} aria-pressed={on} className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[12px] hover:text-white" style={{ background: on ? "#1f2a24" : undefined, color: on ? "#fff" : P.muted, border: `1px solid ${on ? P.accent : "transparent"}` }}><I className="w-3.5 h-3.5" />{l}</button>)}</span></div>
        <div className="flex-1 min-h-0 flex" id="ncfPanes" style={{ background: P.term }}>
          {tabs.map(t => <div key={t.k} className="min-h-0 overflow-y-auto" style={{ display: cur === t.k || split === t.k ? "block" : "none", flex: 1, order: cur === t.k ? 0 : 1, borderLeft: split === t.k && cur !== t.k ? `2px solid ${P.line}` : "none" }}>{tabView(t)}</div>)}
        </div>
        <ButtonBar send={sendSnip} openSnippets={() => setSnip(true)} session={cur.startsWith("s:") ? sessOf(cur.slice(2)) : null} run={runHere} />
      </main>
      {snip && <Snippets send={sendSnip} canGroup={multi && bcKeys.size > 0} onClose={() => setSnip(false)} sessions={sessions} live={live()} ctx={tctx} />}
    </div>
    {/* The status bar (redesign): only what is true now, in words. */}
    <footer className="shrink-0 flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-1.5 text-[12px]" style={{ background: P.panel, borderTop: `1px solid ${P.line}`, color: P.muted }} id="ncfStatus">
      {/* Only what is true (test, 6 Dec 2026: "ready" showed with no cable plugged in): connected, or not. */}
      {(() => { const n = (window as any).__ncBusy ? (window as any).__ncBusy().length : 0; return <span className={n ? "text-emerald-400" : ""} id="ncfCable">● Console cable: {!serialAllowed() ? ("serial" in navigator ? "not allowed in this window" : "not available") : n ? "connected" : "not connected"}</span>; })()}
      <span>{live().length} session{live().length === 1 ? "" : "s"} connected</span><span>TFTP: {cfg.tftp ? cfg.tftp : "off"}</span>
      <span>{sessions.length} saved sessions · {devices.length} devices</span>
      {fipsOn && <span className="ml-3 text-emerald-400" id="ncfFips" title="Only approved algorithms are used (Settings › FIPS mode)">FIPS mode</span>}
      <span className="ml-auto">Saved on this computer only · no account</span><span className="mono" id="ncfClock" title={`NetConfig has been open since ${new Date(opened.current).toLocaleTimeString("en-GB")}`}>Open {upTxt}</span>
    </footer>
    {modal === "ai" && <Modal title="AI Config: step-by-step switch and router setup" I={Sparkles} c="#22D3EE" wide onClose={() => { setModal(null); setAiPreset(""); }}><AiHelper key={aiPreset} preset={aiPreset} sendTo={sendTo} setNote={setNote} devices={devices || []} openSettings={() => { setModal("settings"); setAiPreset(""); }} /></Modal>}
    {modal === "settings" && <Modal title="NetConfig Settings" I={Settings} c="#3B82F6" onClose={() => setModal(null)} narrow><SettingsBox cfg={cfg} saveCfg={saveCfg} onImport={() => setModal("import")} onExport={exportSessions} team={team} /></Modal>}
    {modal === "workspaces" && <Modal title="Workspaces" I={LayoutGrid} c="#60A5FA" onClose={() => setModal(null)}><Workspaces tabs={tabs} cur={cur} split={split} keepable={keepable} onOpen={openWs} setNote={setNote} /></Modal>}
    {modal === "import" && <Modal title="Import sessions from PuTTY, MobaXterm, SecureCRT or CSV" I={FileInput} c="#94A3B8" onClose={() => setModal(null)}><ImportSessions hotel={S.adminScope ?? 0} existing={sessions} sessCol={COL.sessions} setNote={setNote} onDone={() => setModal(null)} /></Modal>}
    {modal === "help" && <Modal title="Help and About" I={CircleHelp} c="#67E8F9" onClose={() => setModal(null)} ok="Got it"><About /><Help /></Modal>}
    <ScriptAsk />
    <LinkAsk sessions={sessions} open={(s, saved) => { if (!saved) setQuickS(x => ({ ...x, [s.id]: s })); autoConnect(s); launch(s); }} />
    {edit && edit.kind === "session" && <SessionModal v={edit.v} vault={vault} cfg={cfg} onClose={(s) => { setEdit(null); if (s) { autoConnect(s); launch(s); } }} setNote={setNote} />}
    {edit && edit.kind !== "session" && <Editor edit={edit} setEdit={setEdit} vault={vault} sessions={sessions} setNote={setNote} />}
  </div>;
}


export { openNetConfig } from "./shared";
