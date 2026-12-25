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
import { useEffect, useRef, useState } from "react";
import "@xterm/xterm/css/xterm.css";
import { S } from "../lib/live";
import { useCol, newId, put } from "../suite/data";
import { saveDocAsk } from "../pdf/store";
import * as C from "./nc";
import { serialAllowed } from "./console";
import { AuditLog } from "./screens/Audit";
import { Scripts, ScriptAsk } from "./screens/Scripts"; import { LinkAsk } from "./screens/LinkAsk";
import { runScript } from "./script";
import { RdpView } from "./screens/Rdp";
import { Broken, Problems } from "./screens/Problems";
import { step } from "../lib/trouble";
import { WorkspaceBox, WsTree, loadWs, storeWs, adoptFolders, putIn, isPage, colorAt, type Workspace } from "./screens/Workspaces";
import { Recordings, presetRecording } from "./screens/Recordings";
import { VncView } from "./screens/Vnc";
import { SquareTerminal, LayoutGrid, TerminalSquare, Server, Plus, Search, X, Calculator, Wrench, KeyRound, Lock, LockOpen, History, HardDrive, Sparkles, Toolbox, Radio, ListChecks, FileInput, Columns2, Settings, CircleHelp, Power, FileOutput, House, BookOpen, Wifi, DatabaseBackup, CalendarClock, FolderOpen } from "lucide-react";
import { Bulk } from "./screens/Bulk";
import { Schedules } from "./screens/Schedules";
import { watchScheduled } from "./schedIngest";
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
import { AskFloat } from "./screens/AskFloat";
import { aiReady } from "../lib/ai";
import { AppHelper } from "./screens/AppHelper";
import { markUsed, used, type Facts } from "./appGuide";
import { SettingsPage, type SettingsPart } from "./screens/SettingsPage";
import { AiConfig, type AiView } from "./screens/AiConfig";
import { LocalTerm } from "./screens/LocalTerm";
import { targetKeys, useGroups } from "./targets";
import { BroadcastBar, Snippets, ButtonBar, ImportSessions } from "./screens/Workbench";
import { closeNetConfig, autoConnect, COL, P, PROTO, PORT, getConsole, SET, SIDE_KEY, SIDE_MIN, SIDE_MAX, SIDE_DEF, sideWidth, settings, clock, Modal } from "./shared";
import { Welcome } from "./screens/Welcome";
import { LicenseChip, useLicense } from "./screens/License";
import { Session } from "./screens/Session";
import { Tftp } from "./tools/Servers";
import { useTeam } from "./team";
import { SessionModal } from "./screens/SessionModal";
import { Devices, newDevice } from "./screens/Devices";
import { Ipam } from "./tools/IpPlan";
import { DeviceApis } from "./tools/DeviceApis";
import { ConfigHub } from "./screens/Nccm";
import { AiJobs, keepProposal } from "./screens/AiJobs";
import { presetSubnet, Tools, Vlsm } from "./tools/Subnet";
import { Vault } from "./screens/Vault";
import { Editor, deviceSession } from "./screens/Editor";
import { Tunnel } from "./tools/Tunnel";

export function NetConfig() {
  const lic = useLicense();
  const sessions = useCol(COL.sessions), devices = useCol(COL.devices), vlans = useCol(COL.vlans), prefixes = useCol(COL.prefixes), ips = useCol(COL.ips), configs = useCol(COL.configs), firmware = useCol(COL.firmware), facts = useCol(COL.facts), jobs = useCol(COL.jobs);
  // Opened from a NetCraft device's "How to set up" (S.ncGuide): start on AI Config › Setup guide for its model.
  const [tabs, setTabs] = useState(() => [{ k: "home", t: "Home", I: House, c: "#60A5FA" }, ...(S.ncGuide ? [{ k: "ai", t: "Set up with AI", I: Sparkles, c: "#22D3EE" }] : [])]), [cur, setCur] = useState(() => S.ncGuide ? "ai" : "home"), [q, setQ] = useState(""), [qc, setQc] = useState(""), [note, setNote] = useState(""), [edit, setEdit] = useState(null);
  const [vault, setVault] = useState(undefined), [vkey, setVkey] = useState(null), [modal, setModal] = useState(null), [side, setSide] = useState(true), [sideW, setSideW] = useState(sideWidth), [split, setSplit] = useState(null), [multi, setMulti] = useState(false), [now, setNow] = useState(clock()), [cfg, setCfg] = useState(settings);
  // Config versions read by a scheduled backup while this page was closed, or just now (schedIngest.ts).
  const [bulkPreset, setBulkPreset] = useState(null);
  useEffect(() => watchScheduled((n) => setNote(`${n} new config version${n === 1 ? "" : "s"} from a scheduled backup ${n === 1 ? "is" : "are"} kept (Config backups).`)), []);
  useEffect(() => { C.vaultLoad().then(v => setVault(v || null)).catch(() => setVault(null)); }, []);
  useEffect(() => { const t = setInterval(() => setNow(clock()), 1000); return () => clearInterval(t); }, []);
  // Changes proposed by outside AI agents through the local MCP server arrive as draft jobs (AiJobs.tsx).
  useEffect(() => { const M = desktop() && desktop().mcp; if (!M) return; M.onPropose((j) => { keepProposal(j).then(() => setNote(`An outside AI agent proposed "${j.title}" for ${j.deviceName}: it waits in Change with AI for your dry run and approval.`)); }); return () => M.onPropose(null); }, []);
  // Time open (owner, 17 Nov 2026): starts at 00:00:00 when NetConfig opens and stops when it's closed.
  // The page in front and each window opened go to the problem log, so it reads as what the person did.
  useEffect(() => { const t = tabs.find(x => x.k === cur); if (t) step(`Page "${t.t}"`, "OPEN"); }, [cur]);
  useEffect(() => { if (modal) step(`Window "${modal}"`, "OPEN"); }, [modal]);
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
  const [wifiGo, setWifiGo] = useState({ v: "test", n: 0 }), [snmpGo, setSnmpGo] = useState({ v: "snmpmib", n: 0 }), [aiGo, setAiGo] = useState<{ v: AiView; n: number }>(() => ({ v: S.ncGuide ? "guide" : "job", n: 0 }));
  // Workspaces: groups of saved sessions, kept with the page's settings. Folders of older or imported sessions become workspaces.
  const [wsData, setWsData] = useState(loadWs), [wsBox, setWsBox] = useState<Workspace | null>(null);
  const setWs = (f: (l: Workspace[]) => Workspace[]) => setWsData(d => ({ ...d, list: f(d.list) }));
  const wsNames = (id): string[] => wsData.list.filter(w => w.ids.includes(id)).map(w => w.name);
  useEffect(() => { storeWs(wsData); }, [wsData]);
  useEffect(() => { setWsData(d => adoptFolders(d, sessions) || d); }, [sessions]);
  const sessOf = (id) => sessions.find(s => s.id === id) || quickS[id];
  const withWs = (s) => s && { ...s, inWs: wsNames(s.id) }, inSpaces = sessions.map(withWs);
  // Which sessions a command can go to (targets.tsx).
  const groups = useGroups(), tctx = { cur, screen: [cur, split], chosen: bcKeys, groups, wsOf: (k): string[] => k.startsWith("s:") ? wsNames(k.slice(2)) : [], isSaved: (k) => k.startsWith("s:") && sessions.some(s => s.id === k.slice(2)) };
  const launch = (s) => openTab(`s:${s.id}`, s.name, PROTO[s.proto || "ssh"][1], PROTO[s.proto || "ssh"][2]);
  // One path for a new user (owner, 24 Dec 2026): Connect and Back up work from the device itself, on Home, Devices and
  // Config backups. After Connect a bar says what comes next, until the device has its first copy.
  const [nextUp, setNextUp] = useState<string | null>(null), [bkGo, setBkGo] = useState<{ id: string; n: number } | null>(null);
  const devLive = (d) => live().find(([, c]: any) => d.ip && c.host === d.ip);
  const connectDevice = (d, s = deviceSession(sessions, d)) => { setNextUp(configs.some(c => c.device === d.id) ? null : d.id); const on = devLive(d); if (on) return setCur(on[0]);
    if (s) { setQuickS(x => ({ ...x, [s.id]: s })); const k = `s:${s.id}`, c = consoles.current[k]; if (c && c.connect && tabs.some(t => t.k === k)) c.connect(); else autoConnect(s); return launch(s); }
    if (!d.ip) { setNote(`${d.name} has no IP address yet. Type its management IP, then connect.`); return setEdit({ kind: "device", v: d }); }
    setEdit({ kind: "session", v: { name: d.name, host: d.ip, proto: "ssh", port: 22, baud: cfg.baud, hotel: Number(d.hotel) || 0, user: "" } }); };
  const backupDevice = (d) => { setBkGo({ id: d ? d.id : "", n: Date.now() }); openTab("backups", "Config backups", History, P.muted); };
  const anyLive = live().some(([k]) => k.startsWith("s:")); useEffect(() => { if (anyLive) markUsed("connected"); }, [anyLive]);
  const firstDev = (devices || []).find(d => !configs.some(c => c.device === d.id)) || (devices || [])[0];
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
  // Answers a line to show.
  const exportSessions = async (): Promise<string> => { const data = JSON.stringify(sessions.map(({ id, cred, ...s }) => ({ ...s, folder: wsNames(id)[0] || "" })), null, 1), name = `NetConfig sessions ${new Date().toISOString().slice(0, 10)}.json`;
    try { const r = await saveDocAsk(new File([data], name, { type: "application/json" }), { tool: "NetConfig" }); return r ? `${r.name} is saved (passwords are never exported).` : `${name} wasn't saved.`; } catch (e) { return (e && e.message) || "That couldn't be exported."; } };
  const saveCfg = (c) => { setCfg(c); try { localStorage.setItem(SET, JSON.stringify(c)); } catch (e) {} };
  // A terminal on this computer, straight away (top bar, Home): the usual shell, Ask AI closed until asked for. It takes the
  // lowest number no open tab has (owner, 24 Dec 2026: the count kept going up after the terminals were closed).
  const openTerminal = () => { if (!desktopTerm()) return setNote("A terminal on this computer needs the NetConfig desktop app for macOS.");
    const open = new Set(tabs.map(t => t.t)); let name = "Terminal"; for (let n = 2; open.has(name); n++) name = `Terminal ${n}`;
    const s = { id: `q-${newId()}`, name, proto: "local" };
    setQuickS(x => ({ ...x, [s.id]: s })); launch(s); };
  const newSession = (ws: string[] = []) => setEdit({ kind: "session", ws, v: { proto: "ssh", port: 22, baud: cfg.baud, hotel: S.adminScope ?? 0, user: "" } });
  // The icon of a tab opened from the rail (the old toolbar list, no longer shown, only gave these; clean-up 20 Dec 2026).
  const TB = [["devices", "", HardDrive], ["backups", "", History], ["ai", "", Sparkles], ["settings", "", Settings], ["vault", "", KeyRound], ["tools", "", Toolbox]];
  // A tool card on the Tools page: its own tab, or the servers' window.
  const TAB = { packet: "Packet sender", http: "HTTP / REST tester", deviceapi: "Device APIs", flow: "Flow collector", snmpmib: "SNMP tools", snmpwalk: "SNMP tools", snmptrap: "SNMP tools", snmpgraph: "SNMP tools", snmpports: "SNMP tools", bulk: "Run on many", sched: "Schedules and alerts", jobs: "Change with AI", audit: "Audit log", problems: "Problem log", recordings: "Session recordings", scripts: "Scripts", dnslookup: "DNS lookup", smtp: "Mail server test", thispc: "This computer", monitor: "Uptime monitor", ssl: "Certificate check", switchport: "Which port am I on?", jacktest: "Network jack test", wol: "Wake-on-LAN", netwatch: "Rogue DHCP and IP conflict watch", qcapture: "Quick capture", topology: "Topology map", ipscan: "IP Scanner", check: "Check a host", find: "Find a device", wifian: "Wi-Fi and LAN", wifi: "Wi-Fi and LAN", heatmap: "Floor heatmap", tunnel: "Tunneling", subnet: "Subnet calculator", vlsm: "VLSM planner", ipam: "IP plan", poe: "PoE budget", password: "Password generator", ports: "Common ports", transfer: "Transfer time" };
  const KEY = { wifian: "wifi", snmpmib: "snmp", snmpwalk: "snmp", snmptrap: "snmp", snmpgraph: "snmp", snmpports: "snmp" };
  // The header of each tool's tab: [tool for its icon and colour, title, what it does, icon]; empty parts come from Tools.
  const HEAD: Record<string, any[]> = { packet: ["packet"], http: ["http"], deviceapi: ["deviceapi"], flow: ["flow"], bulk: ["bulk"], sched: ["sched"], jobs: ["jobs"], audit: ["audit"], problems: ["problems"], recordings: ["recordings"], scripts: ["scripts"], dnslookup: ["dnslookup"], smtp: ["smtp"], thispc: ["thispc"], monitor: ["monitor"], ssl: ["ssl"], switchport: ["switchport"], jacktest: ["jacktest"], wol: ["wol"], netwatch: ["netwatch"], qcapture: ["qcapture"], topology: ["topology"], ipscan: ["ipscan"], check: ["check"], find: ["find"], tunnel: ["tunnel"], ipam: ["ipam"],
    subnet: ["subnet"], vlsm: ["vlsm"], password: ["password"], poe: ["poe"], transfer: ["transfer"], ports: ["ports"],
    refs: ["poe"], // a workspace saved before the split reopens its Handy references tab as PoE budget
    heatmap: ["heatmap"],
    snmp: ["snmpmib", "SNMP tools", "MIB browser, SNMP walk, trap receiver, live graphs and a switch-port map, over SNMP v1, v2c and v3.", TICON.snmpmib],
    wifi: ["wifi", "Wi-Fi and LAN", "Speed, websites and video at each location with PDF reports, plus the networks and channels around you.", Wifi],
    servers: ["tftp", desktopNet() ? "Servers on this computer" : "TFTP server", desktopNet() ? "TFTP, SFTP / SCP / HTTP, Syslog, DHCP, SNTP, DNS and iperf3, started and stopped from here." : "Firmware upgrades and config backups for switches and phones.", Server] };
  // Wi-Fi and LAN is one tool: the room test card opens its Room test, the analyzer card its Networks.
  const openTool = (k) => { markUsed(`t:${k}`); if (/^snmp(mib|walk|trap|graph|ports)$/.test(k)) setSnmpGo(g => ({ v: k, n: g.n + 1 }));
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
  // (owner, 23 Dec 2026): AI Config, with the Setup guide in it, is in the menu, Run on many and the Audit log in Tools,
  // workspaces in the sessions list, and Import, Export, Back up and Restore in Settings › Your data.
  const ACTIONS = [["vault", "Vault", KeyRound, () => openTab("vault", "Vault", KeyRound, P.muted)], ["workspaces", "New workspace", LayoutGrid, () => newWs()], ["savetabs", "Save tabs as workspace", LayoutGrid, () => saveTabs()],
    ["guide", "Setup guide", BookOpen, () => openAi("guide")], ["about", "About NetConfig", CircleHelp, () => openSet("about")], ["import", "Import sessions", FileInput, () => setModal("import")], ["export", "Export sessions", FileOutput, () => exportSessions().then(t => t && setNote(t))],
    ["data", "Back up or restore…", DatabaseBackup, () => openSet("data")],
    ...(desktop() && desktop().trouble ? [["logfolder", "Open the NetConfig Log folder", FolderOpen, () => desktop().trouble.openFolder().then((r) => { if (r && !r.ok && r.message) setNote(r.message); })]] : [])];
  const [setPart, setSetPart] = useState<SettingsPart>("general");
  const [svc, setSvc] = useState("tftp");
  // Escape closes the window in front.
  useEffect(() => { const k = (e) => { if (e.key === "Escape" && (edit || modal || wsBox)) { setEdit(null); setModal(null); setWsBox(null); } }; document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k); }, [edit, modal, wsBox]);
  // AI Config is a page like the others, with the Setup guide in it (owner, 24 Dec 2026). From the menu it opens as it was left.
  // Settings and Help are one page (owner, 24 Dec 2026). It is drawn while it is in front, so what it shows is always fresh.
  const openSet = (v?: SettingsPart) => { if (v) setSetPart(v); openTab("settings", "Settings & Help", Settings, P.muted); };
  const openAi = (v?: AiView) => { if (v) setAiGo(g => ({ v, n: g.n + 1 })); openTab("ai", "Set up with AI", Sparkles, P.muted); };
  // Sessions: shows the list and goes to the open session; pressed again there, it hides the list. It is the current place
  // only while a session is in front (owner, 24 Dec 2026: it was always green, whatever page was shown).
  const lastS = useRef(""); if (cur.startsWith("s:")) lastS.current = cur;
  const goSessions = () => { const open = tabs.filter(t => t.k.startsWith("s:")).map(t => t.k), k = open.includes(lastS.current) ? lastS.current : open[open.length - 1], there = !k || cur === k;
    if (!there) setCur(k); setSide(!side || !there); };
  // The menu on the left (redesign): [data-rib, label, icon, open, is it the page shown]. Servers opens the TFTP and servers window.
  // The Import window leaves the menu free: pressing a place there closes the window and goes to it
  // (owner, 24 Dec 2026, "side menu button not working": the Settings and Help windows covered the menu and nothing in it answered).
  const RAIL = [["home", "Home", House, () => setCur("home"), cur === "home"], ["sessions", "Sessions", TerminalSquare, goSessions, cur.startsWith("s:")],
    ["devices", "Devices", HardDrive, () => openTab("devices", "Devices", HardDrive, P.muted), cur === "devices"], ["backups", "Config backups", History, () => openTab("backups", "Config backups", History, P.muted), cur === "backups"],
    ["tools", "Tools", Toolbox, () => openTab("tools", "Tools", Toolbox, P.muted), cur === "tools"], ["wifian", "Wi-Fi", Wifi, () => openTool("wifi"), cur === "wifian" || cur === "wifi"],
    ["servers", "Servers", Server, () => openServers("tftp"), cur === "servers"],
    ["ai", "Set up with AI", Sparkles, () => openAi(), cur === "ai"], ["-", "gap"],
    ["settings", "Settings & Help", Settings, () => openSet(), cur === "settings"]];
  // Ask AI about NetConfig itself (AppHelper.tsx): the places its answers open, and what Scan reads (appGuide.ts).
  const [helper, setHelper] = useState(false), helpChat = useRef([]);
  const goTo = (go: string) => { markUsed(go); setModal(null); if (/^(new|serial|import|workspaces)$/.test(go)) setHelper(false);   // these open a window over the page; the chat is kept
    if (go.startsWith("t:")) return openTool(go.slice(2)); if (go.startsWith("set:")) return openSet(go.slice(4) as SettingsPart); if (go === "guide") return openAi("guide"); if (go === "ai") return openAi("job");
    if (go === "find") return quickRef.current?.focus(); if (go === "new") return newSession(); if (go === "serial") return setEdit({ kind: "session", v: { proto: "serial", baud: cfg.baud, name: "Console cable", hotel: S.adminScope ?? 0, port: null } }); if (go === "terminal") return openTerminal();
    const r: any = RAIL.find(x => x[0] === go), a: any = ACTIONS.find(x => x[0] === go); if (r) r[3](); else if (a) a[3](); };
  const appFacts = async (): Promise<Facts> => { const D = desktop() as any, week = Date.now() - 7 * 864e5; let schedule: boolean | null = null;
    if (D && D.scheduler) try { const r = await D.scheduler.list("config-backup"); schedule = !!r && (r.jobs || []).some(j => j.enabled !== false); } catch (e) {}
    const t = tabs.find(x => x.k === cur);
    return { page: !t ? "Home" : t.k.startsWith("s:") ? "a session" : t.t, sessions: sessions.length, telnet: sessions.filter(s => s.proto === "telnet").length, devices: (devices || []).length,
      unbacked: (devices || []).filter(d => !configs.some(c => c.device === d.id && new Date(c.at).getTime() > week)).length, vault: !!vault, ai: aiReady(), workspaces: wsData.list.length, vlans: (vlans || []).length, schedule, used: used() }; };
  // The box at the top: an address connects (Quick connect); anything else finds a place, a tool or a saved session (Ctrl+K).
  const quickRef = useRef<HTMLInputElement>(null), [qi, setQi] = useState(0);
  const looksLikeAddr = (v) => /^\s*((ssh|telnet|sftp|ftp|rdp)(:\/\/|\s+)|[^\s@]+@|com\d+|\/dev\/|\d{1,3}(\.\d{1,3}){3}|\[?[0-9a-f]*:[0-9a-f:]+\]?$)/i.test(v);
  const findHits = (v) => { const w = String(v || "").trim().toLowerCase(); if (!w) return [];
    const all = [...RAIL.filter(r => r[0] !== "-").map(([k, l, I, f]: any) => ({ k: `p:${k}`, l, I, kind: "Place", go: f, w: l })),
      ...TOOLS.map(([k, l, d, , , , words]) => ({ k: `t:${k}`, l, I: Toolbox, kind: "Tool", go: () => openTool(k), w: `${l} ${d} ${words}` })),
      ...ACTIONS.map(([k, l, I, f]: any) => ({ k: `m:${k}`, l, I, kind: "Action", go: f, w: k === "workspaces" ? `${l} workspaces` : l })),
      ...wsData.list.map(x => ({ k: `w:${x.id}`, l: `Open all in ${x.name}`, I: LayoutGrid, kind: "Workspace", go: () => openWs(x), w: `workspace ${x.name}` })),
      ...sessions.map(x => ({ k: `s:${x.id}`, l: `Connect to ${x.name}`, I: (PROTO[x.proto] || PROTO.ssh)[1], kind: "Session", go: () => launch(x), w: `${x.name} ${x.host || ""} ${wsNames(x.id).join(" ")}` }))];
    return all.filter(h => w.split(/\s+/).every(p => h.w.toLowerCase().includes(p))).slice(0, 8); };
  useEffect(() => { const k = (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); quickRef.current && quickRef.current.focus(); } };
    document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k); }, []);
  // Icons can't be saved, so a reopened tab takes its icon from the menu or Tools entry with the same key.
  const iconOf = (k) => { if (k === "home") return House; if (k.startsWith("s:")) { const s = sessOf(k.slice(2)); return PROTO[(s && s.proto) || "ssh"][1]; }
    const e = TB.find(x => x[0] === k); return e ? e[2] : (k === "wifi" || k === "wifian") ? Wifi : k === "tools" ? Toolbox : k === "servers" ? Server : HEAD[k] ? (HEAD[k][3] || TICON[HEAD[k][0]] || Calculator) : Calculator; };
  // Workspaces (screens/Workspaces.tsx): Open all brings the group's tabs back and connects its SSH, Telnet… sessions; a
  // console cable needs its Connect button, because the port is chosen there.
  const openWs = (w: Workspace) => { const ss = w.ids.map(sessOf).filter(Boolean), have = new Set(tabs.map(t => t.k));
    for (const s of ss) { const k = `s:${s.id}`, c = consoles.current[k]; if (!have.has(k)) autoConnect(s); else if (s.proto !== "serial" && c && c.connect && !c.live()) c.connect(); }
    const all = [...ss.map(s => ({ k: `s:${s.id}`, t: s.name, I: iconOf(`s:${s.id}`), c: PROTO[s.proto || "ssh"][2] })), ...w.pages.map(t => ({ ...t, I: iconOf(t.k) }))], keys = all.map(t => t.k);
    if (!all.length) return setNote(`"${w.name}" has no devices yet. Press + beside its name to add one.`);
    setTabs(ts => [...ts, ...all.filter(t => !ts.some(x => x.k === t.k))]); const front = w.cur && keys.includes(w.cur) ? w.cur : keys[0]; setCur(front); setSplit(w.split && keys.includes(w.split) && w.split !== front ? w.split : null);
    setNote(`Workspace "${w.name}" is open: ${ss.length} device${ss.length === 1 ? "" : "s"}${w.pages.length ? ` and ${w.pages.length} page${w.pages.length === 1 ? "" : "s"}` : ""}.`); };
  const closeWs = (w: Workspace) => { const gone = new Set([...w.ids.map(i => `s:${i}`), ...w.pages.map(p => p.k)]), left = tabs.filter(t => !gone.has(t.k));
    setTabs(left.length ? left : [{ k: "home", t: "Home", I: House, c: "#60A5FA" }]); if (gone.has(cur)) setCur(left.length ? left[left.length - 1].k : "home"); if (split && gone.has(split)) setSplit(null); };
  const newWs = (o: Partial<Workspace> = {}) => setWsBox({ id: newId(), name: "", color: colorAt(wsData.list.length), ids: [], pages: [], ...o });
  // The open tabs, with devices typed in the box at the top too: those are saved as sessions with the workspace.
  const saveTabs = () => { const t = tabs.filter(x => x.k.startsWith("s:") ? sessOf(x.k.slice(2)) : isPage(x.k)); if (!t.length) return setNote("Open the devices you want in the workspace first, then save the tabs.");
    newWs({ ids: t.filter(x => x.k.startsWith("s:")).map(x => x.k.slice(2)), pages: t.filter(x => !x.k.startsWith("s:")).map(({ k, t, c }) => ({ k, t, c })), cur, split }); };
  // What can be ticked in the workspace window: saved sessions, open tabs not saved yet, and Devices without a session.
  const wsRows = () => { const saved = new Set(sessions.map(s => s.id)), hosts = new Set(sessions.map(s => s.host).filter(Boolean));
    return [...sessions.map(s => ({ id: s.id, name: s.name, host: s.host || (s.proto === "serial" ? "console cable" : ""), from: "session" })),
      ...tabs.filter(t => t.k.startsWith("s:") && !saved.has(t.k.slice(2)) && quickS[t.k.slice(2)]).map(t => { const s = quickS[t.k.slice(2)]; return { id: s.id, name: s.name, host: s.host || "", from: "open" }; }),
      ...(devices || []).filter(d => d.ip && !hosts.has(d.ip)).map(d => ({ id: `d:${d.id}`, name: d.name, host: d.ip, from: "device" }))]; };
  const saveWsBox = async (w: Workspace, then: string) => { const ids: string[] = [];
    for (const i of w.ids) { if (sessions.some(s => s.id === i)) { ids.push(i); continue; }
      if (i.startsWith("d:")) { const d = (devices || []).find(x => x.id === i.slice(2)); if (!d) continue; const id = newId(), rec = { name: d.name, proto: "ssh", host: d.ip, port: 22, user: "", hotel: Number(d.hotel) || 0 };
        await put(COL.sessions, id, rec, `NetConfig session ${d.name}`); setQuickS(x => ({ ...x, [id]: { id, ...rec } })); ids.push(id); continue; }
      const { id, ...rec } = quickS[i] || {}; if (!id) continue; await put(COL.sessions, id, { hotel: S.adminScope ?? 0, ...rec, port: rec.port ? Number(rec.port) : null }, `NetConfig session ${rec.name}`); ids.push(id); }
    const done = { ...w, ids, shut: false }; setWs(l => l.some(x => x.id === w.id) ? l.map(x => x.id === w.id ? done : x) : [...l, done]); setWsBox(null); setSide(true); setNote(`Workspace "${w.name}" is saved.`);
    if (then === "open") setWsOpen(done); if (then === "device") newSession([w.id]); };
  // Opened after the sessions it saved are known.
  const [wsOpen, setWsOpen] = useState<Workspace | null>(null);
  useEffect(() => { if (wsOpen) { setWsOpen(null); openWs(wsOpen); } }, [wsOpen]);
  const wsMenu = (w: Workspace) => [["open", "Open all and connect", () => openWs(w)], ["close", "Close all its tabs", () => closeWs(w)], ["add", "Add a new device…", () => newSession([w.id])], ["edit", "Edit name, colour and devices…", () => setWsBox(w)],
    ["copy", "Duplicate", () => { let name = `${w.name} copy`; for (let n = 2; wsData.list.some(x => x.name === name); n++) name = `${w.name} copy ${n}`; setWs(l => [...l, { ...w, id: newId(), name, color: colorAt(l.length) }]); }],
    ["del", "Delete workspace, keep devices", () => { setWs(l => l.filter(x => x.id !== w.id)); setNote(`Workspace "${w.name}" is deleted. Its devices are still saved.`); }]];
  const hk = (k) => k === "wifian" ? "wifi" : k;
  const team = useTeam(setNote), [fipsOn, setFipsOn] = useState(false);
  useEffect(() => { const F = desktop() && desktop().fips; if (!F) return; F.get().then((v) => setFipsOn(v === true)); const f = (e: any) => setFipsOn(!!e.detail); window.addEventListener("nc-fips", f); return () => window.removeEventListener("nc-fips", f); }, []);
  const inApp = (s) => !!s && s.proto === "rdp" && !!(desktop() && desktop().rdp && desktop().rdp.connect);   // Remote Desktop drawn in the tab
  const tabView = (t) => <>
    {HEAD[hk(t.k)] && <><style>{TOOL_CSS}</style><ToolHeader k={HEAD[hk(t.k)][0]} title={HEAD[hk(t.k)][1]} desc={HEAD[hk(t.k)][2]} I={HEAD[hk(t.k)][3]} help={hk(t.k)} onBack={() => openTab("tools", "Tools", Toolbox, P.muted)} /></>}
    {t.k === "home" && <Welcome sessions={sessions} devices={devices} configs={configs} vault={vault} cfg={cfg} launch={launch} openTool={openTool} openTab={openTab}
      onSerial={() => setEdit({ kind: "session", v: { proto: "serial", baud: cfg.baud, name: "Console cable", hotel: S.adminScope ?? 0, port: null } })} onNew={() => newSession()} onImport={() => setModal("import")} onTerminal={openTerminal}
      first={{ connected: anyLive || used().includes("connected"), onAdd: () => setEdit(newDevice()), onConnect: () => connectDevice(firstDev), onBackup: () => backupDevice(firstDev), onVault: () => openTab("vault", "Vault", KeyRound, P.muted) }} />}
    {t.k.startsWith("s:") && sessOf(t.k.slice(2)) && sessOf(t.k.slice(2)).proto === "vnc" && <VncView s={sessOf(t.k.slice(2))} vault={vault} vkey={vkey} setNote={setNote} />}
    {t.k.startsWith("s:") && inApp(sessOf(t.k.slice(2))) && <RdpView s={sessOf(t.k.slice(2))} vault={vault} vkey={vkey} setNote={setNote} reg={(api) => { consoles.current[t.k] = api; }} />}
    {t.k.startsWith("s:") && sessOf(t.k.slice(2)) && sessOf(t.k.slice(2)).proto === "local" && <LocalTerm s={sessOf(t.k.slice(2))} tk={t.k} reg={(api) => { consoles.current[t.k] = api; }} setNote={setNote} cfg={cfg} onClose={() => closeTab(t.k)} openSettings={() => openSet("ai")} />}
    {t.k.startsWith("s:") && sessOf(t.k.slice(2)) && sessOf(t.k.slice(2)).proto !== "vnc" && sessOf(t.k.slice(2)).proto !== "local" && !inApp(sessOf(t.k.slice(2))) && <Session s={sessOf(t.k.slice(2))} tk={t.k} bc={bcRef} reg={(api) => { consoles.current[t.k] = api; }} vault={vault} vkey={vkey} setNote={setNote} cfg={cfg} />}
    {t.k === "devices" && <Devices rows={devices} facts={facts} configs={configs} setEdit={setEdit} onConnect={connectDevice} onBackup={backupDevice} isLive={(d) => !!devLive(d)} openScanner={() => openTool("ipscan")} />}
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
    {t.k === "deviceapi" && <DeviceApis vault={vault} vkey={vkey} devices={devices || []} setNote={setNote} />}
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
    {t.k === "backups" && <ConfigHub addDevice={() => setEdit(newDevice())} go={bkGo} onConnect={connectDevice} devices={devices} configs={configs} facts={facts} openFacts={() => openTool("jobs")} setNote={setNote} live={live} conn={(k) => consoles.current[k]} sendTo={sendTo} onRollback={(p) => { setBulkPreset(p); openTool("bulk"); }} openSchedules={openSched} />}
    {t.k === "settings" && (cur === t.k || split === t.k) && <SettingsPage part={setPart} setPart={setSetPart} cfg={cfg} saveCfg={saveCfg} onImport={() => setModal("import")} onExport={exportSessions} team={team} onProblems={() => openTool("problems")} />}
    {t.k === "ai" && <AiConfig go={aiGo} ai={{ sendTo, setNote, devices: devices || [], openSettings: () => openSet("ai") }} guide={{ start: S.ncGuide, vlans, prefixes, sendTo, setNote, onConsole: (name, baud) => setEdit({ kind: "session", v: { proto: "serial", baud, name, hotel: S.adminScope ?? 0, port: null } }),
      onDownloadConsole: (name, baud) => getConsole(name, baud, setNote) }} />}
    {t.k === "subnet" && <Tools />}
    {t.k === "vlsm" && <Vlsm />}
    {(t.k === "wifi" || t.k === "wifian") && <WifiAnalyzer setNote={setNote} cfg={cfg} saveCfg={saveCfg} go={wifiGo} start={wifiGo.v} />}
    {t.k === "heatmap" && <FloorHeatmap setNote={setNote} />}
    {t.k === "servers" && <div className="px-6 pb-6 space-y-4 text-xs text-slate-300" id="ncfServers"><Tftp key={svc} firmware={firmware} cfg={cfg} saveCfg={saveCfg} setNote={setNote} sendTo={sendTo} svc={svc} /></div>}
    {t.k === "problems" && <Problems setNote={setNote} />}
    {t.k === "audit" && <AuditLog setNote={setNote} onReplay={(id, at) => { presetRecording(id, at); openTool("recordings"); }} />}
    {t.k === "scripts" && <Scripts live={live} ctx={tctx} sessions={inSpaces} setNote={setNote} />}
    {t.k === "recordings" && <Recordings setNote={setNote} cfg={cfg} saveCfg={saveCfg} />}
    {t.k === "jobs" && <AiJobs devices={devices} configs={configs} facts={facts} jobs={jobs} live={live} setNote={setNote} openSettings={() => openSet("ai")} />}
    {t.k === "bulk" && <Bulk live={live} setNote={setNote} preset={bulkPreset} />}
    {t.k === "sched" && <Schedules devices={devices} sessions={sessions} vault={vault} vkey={vkey} setNote={setNote} />}
    {t.k === "vault" && <Vault vault={vault} setVault={setVault} vkey={vkey} setVkey={setVkey} setNote={setNote} />}</>;
  const nextDev = nextUp && cur.startsWith("s:") && !configs.some(c => c.device === nextUp) ? (devices || []).find(d => d.id === nextUp) : null;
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
        <button type="button" data-rib="session" onClick={() => newSession()} className="nc2-btn nc2-pri inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-[13px] font-semibold"><Plus className="w-4 h-4" />New session</button>
      </div>
    </header>
    {multi && <BroadcastBar consoles={live()} keys={bcKeys} setKeys={setBcKeys} onOff={() => setMulti(false)} setNote={setNote} ctx={tctx} />}
    {note && <div role="status" id="ncfNote" className="shrink-0 flex items-center justify-between px-3 py-1.5 text-xs" style={{ background: "#064E3B", color: "#A7F3D0" }}><span>{note}</span><button type="button" aria-label="Dismiss" onClick={() => setNote("")}><X className="w-3.5 h-3.5" /></button></div>}
    {nextDev && <div role="status" id="ncfNext" className="shrink-0 flex flex-wrap items-center gap-3 px-4 py-2 text-[13px]" style={{ background: "#14201a", borderBottom: "1px solid #2fb36d55" }}><b className="text-white" data-notx>{nextDev.name}</b><span>{devLive(nextDev) ? "Connected. Sign in if it asks, then save a copy of its settings." : "Connect and sign in. Then save a copy of its settings."}</span>
      <button type="button" id="ncfNextGo" className="nc2-btn nc2-pri h-7 px-3 rounded text-xs font-medium" onClick={() => { setNextUp(null); backupDevice(nextDev); }}>Go to its backup</button><button type="button" aria-label="Dismiss" className="ml-auto" onClick={() => setNextUp(null)}><X className="w-3.5 h-3.5" /></button></div>}
    <div className="flex flex-1 min-h-0 overflow-hidden">
      {/* The menu on the left (redesign): every place once, with its name under the icon. */}
      <nav aria-label="Main" id="ncfRail" className={`w-[80px] shrink-0 flex flex-col items-center gap-0.5 py-2 overflow-y-auto ${modal ? "relative z-[55]" : ""}`} style={{ background: P.panel, borderRight: `1px solid ${P.line}` }}>
        {RAIL.map(([k, l, I, f, on]: any) => k === "-" ? <span key={l} className="flex-1" /> : <button key={k} type="button" data-rib={k} onClick={() => { setModal(null); f(); }} aria-pressed={on} aria-current={on ? "page" : undefined}
          {...(k === "sessions" ? { "aria-expanded": side, title: "Show or hide the sessions list" } : {})}
          className="nc2-nav flex flex-col items-center gap-1 w-16 py-2 rounded-lg text-[11px]" style={{ background: on ? "#1f2a24" : undefined, color: on ? "#fff" : P.muted }}><I className="w-5 h-5" style={{ color: on ? P.accent : undefined }} />{l}</button>)}
        <button type="button" id="ncfBack" data-rib="exit" onClick={closeNetConfig} className="nc2-nav flex flex-col items-center gap-1 w-16 py-2 rounded-lg text-[11px] text-red-300"><Power className="w-5 h-5" />Exit</button>
      </nav>
      {side && <aside className="shrink-0 flex flex-col min-h-0 relative" id="ncfSide" style={{ width: sideW, background: P.panel, borderRight: `1px solid ${P.line}` }} aria-label="Sessions">
        <div className="p-3 flex items-center gap-2 text-[13px]" style={{ borderBottom: `1px solid ${P.line}` }}>
          <div className="relative flex-1"><Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" /><input id="ncfFilter" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by device or workspace" aria-label="Search sessions" className="w-full rounded-lg pl-8 pr-2 h-8 text-[13px] nc2-in" /></div>
          <button type="button" title="New Session" aria-label="New session" onClick={() => newSession()} className="nc2-btn h-8 w-8 grid place-items-center rounded-lg"><Plus className="w-4 h-4" /></button></div>
        <div className="shrink-0 px-3 pt-3"><button type="button" id="ncfNewWs" onClick={() => newWs()} className="nc2-btn w-full h-8 rounded-lg inline-flex items-center justify-center gap-1.5 text-[13px] font-medium"><Plus className="w-4 h-4" />New workspace</button></div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1 text-[13px]" id="ncfTree">
          <WsTree list={wsData.list} sessions={sessions} q={q} live={(k) => { const c = consoles.current[k]; return tabs.some(t => t.k === k) && !!(c && c.live && c.live()); }} openKeys={new Set(tabs.map(t => t.k))} cur={cur} narrow={sideW < 290}
            onLaunch={launch} onEdit={(s) => setEdit({ kind: "session", v: s })} onOpenAll={openWs} onAdd={(w) => newSession([w.id])} onShut={(w) => setWs(l => l.map(x => x.id === w.id ? { ...x, shut: !x.shut } : x))} menuOf={wsMenu} />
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
            {t.k !== "home" && <button type="button" aria-label={`Close ${t.t}`} title="Close" onClick={(e) => { e.stopPropagation(); closeTab(t.k); }} className="w-6 h-6 -my-1 -mr-1.5 grid place-items-center rounded hover:bg-[#2a2f35] hover:text-red-400"><X className="w-3.5 h-3.5" /></button>}</div>)}
          <button type="button" title="New Session" aria-label="New session" onClick={() => newSession()} className="ml-1 px-2 py-1 text-slate-400 hover:text-white"><Plus className="w-3.5 h-3.5" /></button>
          <span className="flex-1" />
          {/* What you do with open sessions sits beside their tabs (redesign). */}
          <span className="flex items-center gap-1 shrink-0" role="group" aria-label="Session actions">
            {[["split", "Split", Columns2, () => { const other = [...tabs].reverse().find(t => t.k !== cur); if (split) return setSplit(null); if (!other) return setNote("Open a second tab to split the view."); setSplit(other.k); }, !!split],
              ["multi", "Broadcast", Radio, toggleBc, multi], ["snippets", "Snippets", ListChecks, () => setSnip(x => !x), snip], ["workspaces", "Save tabs as workspace", LayoutGrid, saveTabs, false]].map(([k, l, I, f, on]: any) =>
              <button key={k} type="button" data-rib={k} onClick={f} aria-pressed={on} className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[12px] hover:text-white" style={{ background: on ? "#1f2a24" : undefined, color: on ? "#fff" : P.muted, border: `1px solid ${on ? P.accent : "transparent"}` }}><I className="w-3.5 h-3.5" />{l}</button>)}</span></div>
        <div className="flex-1 min-h-0 flex" id="ncfPanes" style={{ background: P.term }}>
          {tabs.map(t => <div key={t.k} className="min-h-0 overflow-y-auto" style={{ display: cur === t.k || split === t.k ? "block" : "none", flex: 1, order: cur === t.k ? 0 : 1, borderLeft: split === t.k && cur !== t.k ? `2px solid ${P.line}` : "none" }}><Broken name={t.t}>{tabView(t)}</Broken>{!t.k.startsWith("s:") && <div aria-hidden className="h-16" />}</div>)}
        </div>
        <ButtonBar send={sendSnip} openSnippets={() => setSnip(true)} session={cur.startsWith("s:") ? withWs(sessOf(cur.slice(2))) : null} run={runHere} />
      </main>
      {snip && <Snippets send={sendSnip} canGroup={multi && bcKeys.size > 0} onClose={() => setSnip(false)} sessions={inSpaces} live={live()} ctx={tctx} />}
    </div>
    {/* The status bar (redesign): only what is true now, in words. */}
    <footer className="shrink-0 flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-1.5 text-[12px]" style={{ background: P.panel, borderTop: `1px solid ${P.line}`, color: P.muted }} id="ncfStatus">
      {/* Only what is true (test, 6 Dec 2026: "ready" showed with no cable plugged in): connected, or not. */}
      {(() => { const n = (window as any).__ncBusy ? (window as any).__ncBusy().length : 0; return <span className={n ? "text-emerald-400" : ""} id="ncfCable">● Console cable: {!serialAllowed() ? ("serial" in navigator ? "not allowed in this window" : "not available") : n ? "connected" : "not connected"}</span>; })()}
      <span>{live().length} session{live().length === 1 ? "" : "s"} connected</span><span>TFTP: {cfg.tftp ? cfg.tftp : "off"}</span>
      <span>{sessions.length} saved sessions · {devices.length} devices</span>
      {fipsOn && <span className="ml-3 text-emerald-400" id="ncfFips" title="Only approved algorithms are used (Settings › Security and links › FIPS mode)">FIPS mode</span>}
      <span className="ml-auto">Saved on this computer only · no account</span><span className="mono" id="ncfClock" title={`NetConfig has been open since ${new Date(opened.current).toLocaleTimeString("en-GB")}`}>Open {upTxt}</span>
    </footer>
    {wsBox && <WorkspaceBox key={wsBox.id} start={wsBox} rows={wsRows()} list={wsData.list} onSave={saveWsBox} onClose={() => setWsBox(null)} />}
    {modal === "import" && <Modal menu title="Import sessions from PuTTY, MobaXterm, SecureCRT or CSV" I={FileInput} c="#94A3B8" onClose={() => setModal(null)}><ImportSessions hotel={S.adminScope ?? 0} existing={sessions} sessCol={COL.sessions} setNote={setNote} onDone={() => setModal(null)} /></Modal>}
    {helper ? <AppHelper goTo={goTo} facts={appFacts} onClose={() => setHelper(false)} chat={helpChat} /> : <AskFloat onOpen={() => setHelper(true)} />}
    <ScriptAsk />
    <LinkAsk sessions={sessions} open={(s, saved) => { if (!saved) setQuickS(x => ({ ...x, [s.id]: s })); autoConnect(s); launch(s); }} />
    {edit && edit.kind === "session" && <SessionModal v={edit.v} vault={vault} cfg={cfg} workspaces={wsData.list} inWs={edit.v.id ? wsData.list.filter(w => w.ids.includes(edit.v.id)).map(w => w.id) : edit.ws || []} onSaved={(id, ws) => setWs(l => putIn(l, id, ws))} onClose={(s) => { setEdit(null); if (s) { autoConnect(s); launch(s); } }} setNote={setNote} />}
    {edit && edit.kind !== "session" && <Editor edit={edit} setEdit={setEdit} vault={vault} sessions={sessions} setNote={setNote} workspaces={wsData.list} setWorkspaces={(fresh, id, ws) => setWs(l => putIn([...l, ...fresh], id, ws))} onConnect={connectDevice} />}
  </div>;
}


export { openNetConfig } from "./shared";
