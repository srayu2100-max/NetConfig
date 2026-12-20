// NetConfig (owner, 16–17 Nov 2026): Secure Office's network admin app, laid out exactly as the owner's mock-up of a
// MobaXterm-style workspace: a text menu with the clock, a toolbar of large coloured icons, Quick connect, the
// sessions sidebar with its footer tools, tabs, a welcome box, and a status bar; windows for AI Config, TFTP/FTP,
// Session (SSH, Serial, SFTP, RDP, Telnet, FTP), the network Toolbox, Games and Help. Everything works for real:
// the switch console cable over Web Serial, sessions per hotel, MultiExec to every connected console, split view,
// devices, the IP plan, config backups, the config builder, Claude as the AI assistant and the encrypted vault.
// What a web page can't do (open SSH/Telnet/RDP connections, run a TFTP or X server, ping from this computer)
// is said plainly, with the command or file to do it from your own computer, or run from the switch over the cable.
// Shared records live in netconfig/d/… (administrators only); the vault is in each admin's own private records.
import { AboutButton } from "../views/AppAbout";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { S, bump } from "../lib/live";
import { useCol, newId, put, del, me } from "../suite/data";
import { saveDoc, saveDocAsk } from "../pdf/store";
import * as C from "./nc";
import { MORE_NEED, MORE_LABELS } from "./more";
import { serialAllowed } from "./console";
import { LANGS, getLang, setLang } from "../lib/i18n";
import { desktop, desktopTerm } from "../lib/desktop";
import { AuditLog } from "./Audit";
import { Workspaces } from "./Workspaces";
import { XSend, XRecv, hexLines, parseHex } from "./xmodem";
import { totp } from "./totp";
import { VncView } from "./Vnc";
import * as Zmodem from "zmodem.js";
import { check, customRules, drift } from "./compliance";
import { ShieldCheck, RefreshCw, Layers, LayoutGrid, ScreenShare, Cable, ArrowRight, TriangleAlert, CircleCheck, Zap } from "lucide-react";
import { Bulk } from "./Bulk";
import { Guide } from "./Guide";
import { MoreTools } from "./Tools2";
import { ToolsHub, CheckHost, FindDevice, TOOLS, presetCheck, ToolHeader, ToolTile, TICON, toolColor, TOOL_CSS } from "./Hub";
import { WifiAnalyzer, FloorHeatmap } from "./Wifi";
import { IpScanner } from "./IpScanner";
import { desktopNet, Tftpd } from "./DesktopNet";
import { DevicePick } from "./DevicePick";
import { AiHelper, AiKeySettings } from "./AiHelper";
import { DataAndUpdates, backupAll, restoreAll, canRestore } from "./DataBox";
import { BroadcastBar, Snippets, ButtonBar, ImportSessions, highlight, stamper, findInTerm, pasteRisk } from "./Workbench";
import { TerminalSquare, Usb, Server, Folder, FolderOpen, Plus, Search, X, Copy, Send, Bot, Calculator, Wrench, KeyRound, Lock, LockOpen, History, Globe, Trash2, Upload, Plug, Unplug, ListTree, HardDrive,
  Sparkles, Monitor, Toolbox, Radio, ListChecks, FileInput, FolderTree, Columns2, Network, ShieldHalf, Settings, CircleHelp, Power, Star, ChevronDown, ChevronRight, FileOutput, Cpu, House, Pencil, Download, BookOpen, MoreHorizontal, Wifi, DatabaseBackup, ArchiveRestore, Grid3x3 } from "lucide-react";

export const openNetConfig = () => { S.netconfig = true; S.secureOffice = false; S.hub = false; bump(); };
// Exit closes the NetConfig window (the desktop app then quits).
// Exit: in the desktop app the window is closed by the app, which asks first when sessions or servers are running
// (window.close() from the page closed it with no question; test, 6 Dec 2026).
const closeNetConfig = () => { try { const d = desktop(); if (d && d.close) d.close(); else window.close(); } catch (e) {} };
// Save & Launch and the box at the top connect at once (test, 6 Dec 2026: the tab opened and said "Press Connect").
// A console cable still waits for its button: choosing the port needs a click.
const AUTO = new Set<string>();
const autoConnect = (s) => { if (s && s.id && s.proto !== "serial" && desktopTerm()) AUTO.add(`s:${s.id}`); };
const COL = { sessions: "netconfig/d/sessions", devices: "netconfig/d/devices", vlans: "netconfig/d/vlans", prefixes: "netconfig/d/prefixes", ips: "netconfig/d/ips", configs: "netconfig/d/configs", firmware: "netconfig/d/firmware" };
const hotelName = (i) => (S.HOTELS || [])[i] || "My network";
const ago = (iso) => { if (!iso) return "never"; const h = (Date.now() - new Date(iso).getTime()) / 36e5; return h < 1 ? "within the hour" : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`; };
const ROLES = ["Core switch", "Access switch", "Router", "Firewall", "Wi-Fi controller", "Access point", "Server", "UPS", "Other"];
// The mock-up's palette (dark, as drawn), whatever Talio's theme.
// The redesign (owner, 6 Dec 2026, draft approved): calm graphite, one green accent.
const P = { bg: "#121417", panel: "#16191c", line: "#2c3036", text: "#E6E8EB", muted: "#A4ABB5", inp: "#0f1113", term: "#0b0d0f", accent: "#2fb36d" };
const PROTO = { ssh: ["SSH", TerminalSquare, "#34D399"], serial: ["Serial", Cpu, "#FBBF24"], sftp: ["SFTP", FolderOpen, "#C084FC"], rdp: ["RDP", Monitor, "#60A5FA"], telnet: ["Telnet", Network, "#22D3EE"], ftp: ["FTP", Globe, "#F472B6"], vnc: ["VNC", ScreenShare, "#A3E635"] };
const PORT = { ssh: 22, sftp: 22, telnet: 23, rdp: 3389, ftp: 21, vnc: 5900 };
// "user@bastion", "user@bastion:2222" or "user@[fe80::1]:22" -> { user, host, port }
export const parseJump = (v) => { const m = String(v || "").trim().match(/^([^@\s]+)@(\[[^\]]+\]|[^:\s]+)(?::(\d{1,5}))?$/); if (!m) return null;
  const port = m[3] ? +m[3] : 22; return port >= 1 && port <= 65535 ? { user: m[1], host: m[2].replace(/^\[|\]$/g, ""), port } : null; };
// Macros, kept on this computer (Settings › Your data backs them up with the page's settings).
const MAC_KEY = "netconfig.macros";
const loadMacros = () => { try { const m = JSON.parse(localStorage.getItem(MAC_KEY) || "[]"); return Array.isArray(m) ? m : []; } catch (e) { return []; } };
const saveMacros = (m) => { try { localStorage.setItem(MAC_KEY, JSON.stringify(m)); } catch (e) {} };
// A device asking for a password or secret: what is typed next is not written to the audit log.
const PWPROMPT = /(pass(word|phrase|code)?|secret|pin|token|otp)[^\n]{0,40}[:>?]\s*$/i;
// Logon actions: one per line, "text to wait for => what to type" (a line without "=>" is typed straight away).
export const parseLogon = (txt) => String(txt || "").split(/\r?\n/).map(l => l.trim()).filter(l => l)
  .map(l => { const i = l.indexOf("=>"); return i < 0 ? { wait: "", send: l } : { wait: l.slice(0, i).trim(), send: l.slice(i + 2).trim() }; }).slice(0, 20);
const cmdOf = (s) => s.proto === "telnet" ? `telnet ${s.host}${s.port && +s.port !== 23 ? ` ${s.port}` : ""}` : s.proto === "sftp" ? `sftp ${s.port && +s.port !== 22 ? `-P ${s.port} ` : ""}${s.user ? `${s.user}@` : ""}${s.host}`
  : s.proto === "ftp" ? `ftp ${s.host}${s.port && +s.port !== 21 ? ` ${s.port}` : ""}` : s.proto === "rdp" ? `mstsc /v:${s.host}${s.port && +s.port !== 3389 ? `:${s.port}` : ""}` : `ssh ${s.jump && parseJump(s.jump) ? `-J ${String(s.jump).trim()} ` : ""}${s.user ? `${s.user}@` : ""}${s.host}${s.port && +s.port !== 22 ? ` -p ${s.port}` : ""}`;
// The console cable from inside claude.ai (owner, 17 Nov 2026): claude.ai blocks USB serial ports for the pages it shows,
// so NetConfig gives a small console page (Talio Console) to open in Chrome or Edge on this computer.
const BLOCKED = "This window isn't allowed to use USB serial ports.";
// NetConfig is a desktop app, where the console cable always works, so there is no separate terminal to install.
function getConsole(_name, _baud, setNote) { setNote("Plug in the console cable, then press Connect."); }
// Open in my terminal app: ssh://, telnet://, sftp:// and ftp:// links open the program this computer uses for them.
const urlOf = (s) => s.proto === "rdp" ? null : `${s.proto}://${s.user && s.proto !== "telnet" ? `${encodeURIComponent(s.user)}@` : ""}${s.host}${s.port && +s.port !== PORT[s.proto] ? `:${s.port}` : ""}`;
const SET = "netconfig.settings";
// The Saved sessions list can be made wider or narrower by dragging its right edge (owner, 20 Dec 2026). The width is kept.
const SIDE_KEY = "netconfig.sideWidth", SIDE_MIN = 180, SIDE_MAX = 560, SIDE_DEF = 256;
const sideWidth = () => { try { const n = Number(localStorage.getItem(SIDE_KEY)); return n >= SIDE_MIN && n <= SIDE_MAX ? n : SIDE_DEF; } catch (e) { return SIDE_DEF; } };
const settings = () => { try { return { fontSize: 13, baud: 9600, tftp: "", root: "C:\\TFTP-Root", ...JSON.parse(localStorage.getItem(SET) || "{}") }; } catch (e) { return { fontSize: 13, baud: 9600, tftp: "", root: "C:\\TFTP-Root" }; } };
const clock = () => { const d = new Date(); return `${d.toLocaleDateString("en-GB")} ${d.toLocaleTimeString("en-GB")}.${Math.floor(d.getMilliseconds() / 100)}`; };

export function NetConfig() {
  const sessions = useCol(COL.sessions), devices = useCol(COL.devices), vlans = useCol(COL.vlans), prefixes = useCol(COL.prefixes), ips = useCol(COL.ips), configs = useCol(COL.configs), firmware = useCol(COL.firmware);
  // Opened from a NetCraft device's "How to set up" (S.ncGuide): start on the Setup guide for its model.
  const [tabs, setTabs] = useState(() => [{ k: "home", t: "Home", I: House, c: "#60A5FA" }, ...(S.ncGuide ? [{ k: "guide", t: "Setup guide", I: BookOpen, c: "#22D3EE" }] : [])]), [cur, setCur] = useState(() => S.ncGuide ? "guide" : "home"), [q, setQ] = useState(""), [qc, setQc] = useState(""), [shut, setShut] = useState<any>({}), [note, setNote] = useState(""), [edit, setEdit] = useState(null);
  const [vault, setVault] = useState(undefined), [vkey, setVkey] = useState(null), [modal, setModal] = useState(null), [aiPreset, setAiPreset] = useState(""), [side, setSide] = useState(true), [sideW, setSideW] = useState(sideWidth), [split, setSplit] = useState(null), [multi, setMulti] = useState(false), [now, setNow] = useState(clock()), [cfg, setCfg] = useState(settings);
  useEffect(() => { C.vaultLoad().then(v => setVault(v || null)).catch(() => setVault(null)); }, []);
  useEffect(() => { const t = setInterval(() => setNow(clock()), 1000); return () => clearInterval(t); }, []);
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
    for (const r of rows) { const nm = `${r.kind || r.vendor || "Device"}${r.port ? ` (${r.port})` : ""}`.slice(0, 60);
      if (asDevices) { if ((devices || []).some(d => Number(d.hotel) === h && ((r.ip && d.ip === r.ip) || (d.mac && d.mac === r.mac)))) { skipped++; continue; }
        await put(COL.devices, newId(), { name: nm, hotel: h, role: "Other", vendor: "other", model: "", ip: r.ip || "", mac: r.mac, location: r.port ? `Port ${r.port}${r.vlan ? `, VLAN ${r.vlan}` : ""}` : "", updatedAt: new Date().toISOString() }, `NetConfig device ${nm} (from scan)`); added++; continue; }
      if (!r.ip) { skipped++; continue; } const ex = (ips || []).find(x => Number(x.hotel) === h && x.ip === r.ip);
      if (ex) { if (!ex.mac) { const { id, ...d } = ex; await put(COL.ips, id, { ...d, mac: r.mac, updatedAt: new Date().toISOString() }, `NetConfig ip ${r.ip} MAC from scan`); filled++; } else skipped++; continue; }
      await put(COL.ips, newId(), { hotel: h, ip: r.ip, name: nm, mac: r.mac, updatedAt: new Date().toISOString() }, `NetConfig ip ${r.ip} (from scan)`); added++; }
    return { added, filled, skipped }; };
  const sendSnip = (text, to) => { const l = live(), list = to === "all" ? l : to === "group" ? l.filter(([k]) => bcKeys.has(k)) : (consoles.current[cur] && consoles.current[cur].live() ? [[cur, consoles.current[cur]]] : []);
    if (!list.length) return setNote(to === "this" ? "Open a connected session tab first, then send the snippet to it." : "No chosen session is connected."); for (const [, c] of list) (c as any).write(text, "snippet");
    setNote(`Sent to ${list.length === 1 ? (list[0][1] as any).name : `${list.length} sessions`}.`); };
  const toggleBc = () => setMulti(m => { if (!m) setBcKeys(new Set(live().map(([k]) => k))); return !m; });
  const sendTo = (text) => { const c = consoles.current[cur] && consoles.current[cur].live() ? consoles.current[cur] : (live()[0] || [])[1]; if (!c) return setNote("Connect a console cable session first, then send commands to it."); c.write(text, "Send to console"); setNote("Sent to the console."); };
  const [quickS, setQuickS] = useState({});
  const [wifiGo, setWifiGo] = useState({ v: "test", n: 0 });
  const sessOf = (id) => sessions.find(s => s.id === id) || quickS[id];
  const launch = (s) => openTab(`s:${s.id}`, s.name, PROTO[s.proto || "ssh"][1], PROTO[s.proto || "ssh"][2]);
  const quick = (val) => { const v = val.trim(); if (!v) return; const com = v.match(/^(com\d+|\/dev\/\S+)(?::(\d+))?$/i);
    // Commands (test, 6 Dec 2026: "ping 10.0.0.1" and "subnet 10.0.0.0/22" did nothing): ping, trace, ports, subnet.
    const cmd = v.match(/^(ping|trace|traceroute|tracert|ports?|portscan|scan|nmap|subnet|calc|cidr)\s+(.+)$/i), cidr = v.match(/^\d{1,3}(\.\d{1,3}){3}\s*(\/\d{1,2}|\s+\d{1,3}(\.\d{1,3}){3})$/);
    if (cidr || (cmd && /^(subnet|calc|cidr)$/i.test(cmd[1]))) { presetSubnet(cidr ? v : cmd[2].trim()); openTool("subnet"); setQc(""); return; }
    if (cmd) { const k = /^ping$/i.test(cmd[1]) ? "ping" : /^trace/i.test(cmd[1]) ? "traceroute" : "portscanner"; presetCheck(k, cmd[2].trim()); openTool("check"); setQc(""); return; }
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
  const exportSessions = async () => { const data = JSON.stringify(sessions.map(({ id, cred, ...s }) => s), null, 1), name = `NetConfig sessions ${new Date().toISOString().slice(0, 10)}.json`;
    try { const r = await saveDocAsk(new File([data], name, { type: "application/json" }), { tool: "NetConfig" }); if (!r) return setNote(`${name} wasn't saved.`); setNote(`${r.name} is saved (passwords are never exported).`); } catch (e) { setNote((e && e.message) || "That couldn't be exported."); } };
  const saveCfg = (c) => { setCfg(c); try { localStorage.setItem(SET, JSON.stringify(c)); } catch (e) {} };
  // One toolbar, each action once (owner, 27 Nov 2026, draft option A): Connect, Help me, Network, then More ▾ for the
  // rarely used ones; Settings, Help, About and Exit on the right. The menu line and the icons under Sessions are gone.
  const newSession = () => setEdit({ kind: "session", v: { proto: "ssh", port: 22, baud: cfg.baud, hotel: S.adminScope ?? 0, user: "" } });
  // The toolbar after the tools redesign (owner, 6 Dec 2026, "do it all"), with Broadcast and Snippets (the NetConfig redesign) in place of MultiExec: 10 buttons and More. TFTP/FTP, Tunneling and
  // the servers are in Tools; Setup guide, Vault, Install terminal and Export sessions are under More.
  const TB = [["session", "New session", Monitor, "#60A5FA", newSession], ["sessions", "Sessions list", FolderTree, "#FBBF24", () => setSide(x => !x)],
    ["split", "Split", Columns2, "#93C5FD", () => { const other = [...tabs].reverse().find(t => t.k !== cur); if (split) return setSplit(null); if (!other) return setNote("Open a second tab to split the view."); setSplit(other.k); }],
    ["multi", "Broadcast", Radio, "#FBBF24", toggleBc], ["snippets", "Snippets", ListChecks, "#60A5FA", () => setSnip(x => !x)],
    ["devices", "Devices", HardDrive, "#A78BFA", () => openTab("devices", "Devices", HardDrive, "#A78BFA")],
    ["backups", "Backups", History, "#A78BFA", () => openTab("backups", "Backups", History, "#A78BFA")], ["builder", "Builder", Wrench, "#A78BFA", () => openTab("builder", "Config builder", Wrench, "#A78BFA")],
    ["ai", "AI Config", Sparkles, "#22D3EE", () => setModal("ai")], ["tools", "Tools", Toolbox, "#F87171", () => openTab("tools", "Tools", Toolbox, "#F87171")]];
  // A tool card on the Tools page: its own tab, or the servers' window.
  const TAB = { ipscan: "IP Scanner", check: "Check a host", find: "Find a device", wifian: "Wi-Fi and LAN", wifi: "Wi-Fi and LAN", heatmap: "Floor heatmap", tunnel: "Tunneling", subnet: "Subnet tools", vlsm: "Subnet tools", ipam: "IP plan", poe: "Handy references", password: "Handy references", ports: "Handy references", transfer: "Handy references" };
  const KEY = { wifian: "wifi", vlsm: "subnet", poe: "refs", password: "refs", ports: "refs", transfer: "refs" };
  // The header of each tool's tab: [tool for its icon and colour, title, what it does, icon]; empty parts come from Tools.
  const HEAD: Record<string, any[]> = { ipscan: ["ipscan"], check: ["check"], find: ["find"], tunnel: ["tunnel"], ipam: ["ipam"],
    subnet: ["subnet", "Subnet tools", "Subnet calculator, VLSM planner and MAC vendor lookup."],
    refs: ["poe", "Handy references", "PoE budget, transfer time, strong passwords, MAC formats and common ports.", BookOpen],
    heatmap: ["heatmap"],
    wifi: ["wifi", "Wi-Fi and LAN", "Networks around you, room-by-room tests with PDF reports, and a floor heatmap.", Wifi],
    servers: ["tftp", desktopNet() ? "Servers on this computer" : "TFTP server", desktopNet() ? "TFTP, Syslog, DHCP, SNTP and DNS, started and stopped from here." : "Firmware upgrades and config backups for switches and phones.", Server] };
  // Wi-Fi and LAN is one tool: the room test card opens its Room test, the analyzer card its Networks.
  const openTool = (k) => { if (k === "wifi" || k === "wifian") setWifiGo(g => ({ v: k === "wifi" ? "test" : "networks", n: g.n + 1 }));
    const hk = HEAD[KEY[k] || k] ? HEAD[KEY[k] || k][0] : k;
    if (TAB[k]) return openTab(KEY[k] || k, TAB[k], TICON[hk] || Calculator, toolColor(hk));
    if (k === "tftp") { setSvc("tftp"); return openServers("tftp"); }
    if (!desktopNet()) return setNote("The Syslog, DHCP, DNS and SNTP servers run in the NetConfig desktop app, from that computer.");
    setSvc(k); openServers(k); };
  // TFTP and the other servers were a pop-up window; since the tools redesign (owner, 20 Dec 2026) they are a tab like every tool.
  const openServers = (k) => { setSvc(k); openTab("servers", desktopNet() ? "Servers" : "TFTP server", Server, toolColor("tftp")); };
    const MORE = [["builder", "Config builder", Wrench, "#A78BFA", () => openTab("builder", "Config builder", Wrench, "#A78BFA")], ["ai", "AI Config", Sparkles, "#22D3EE", () => setModal("ai")],
      ["guide", "Setup guide", BookOpen, "#22D3EE", () => openTab("guide", "Setup guide", BookOpen, "#22D3EE")], ["vault", "Vault", KeyRound, "#A78BFA", () => openTab("vault", "Vault", KeyRound, "#A78BFA")],
      ["bulk", "Run on many", Layers, "#FBBF24", () => openTab("bulk", "Run on many", Layers, "#FBBF24")],
      ["audit", "Audit log", ShieldCheck, "#34D399", () => openTab("audit", "Audit log", ShieldCheck, "#34D399")],
      ["workspaces", "Workspaces", LayoutGrid, "#60A5FA", () => setModal("workspaces")],
      ["import", "Import sessions", FileInput, "#94A3B8", () => setModal("import")], ["export", "Export sessions", FileOutput, "#94A3B8", () => exportSessions()],
      ["backup", "Back up all data", DatabaseBackup, "#34D399", () => backupAll().then((t) => t && setNote(t)).catch(() => setNote("The backup couldn't be saved."))], ["restore", "Restore from backup", ArchiveRestore, "#34D399", () => (canRestore() ? restoreAll().then((t) => t && setNote(t)) : setModal("settings"))]];
  const [more, setMore] = useState(false), [svc, setSvc] = useState("tftp");
  // Escape closes the window in front, or the More menu (test, 6 Dec 2026: Escape left the More menu open).
  useEffect(() => { const k = (e) => { if (e.key !== "Escape") return; if (edit || modal) { setEdit(null); setModal(null); } else if (more) setMore(false); }; document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k); }, [edit, modal, more]);
  // The menu on the left (redesign): [data-rib, label, icon, open, is it the page shown]. Servers opens the TFTP and servers window.
  const RAIL = [["home", "Home", House, () => setCur("home"), cur === "home"], ["sessions", "Sessions", TerminalSquare, () => setSide(x => !x), side],
    ["devices", "Devices", HardDrive, () => openTab("devices", "Devices", HardDrive, P.muted), cur === "devices"], ["backups", "Backups", History, () => openTab("backups", "Backups", History, P.muted), cur === "backups"],
    ["tools", "Tools", Toolbox, () => openTab("tools", "Tools", Toolbox, P.muted), cur === "tools"], ["wifian", "Wi-Fi", Wifi, () => openTool("wifi"), cur === "wifian" || cur === "wifi"],
    ["servers", "Servers", Server, () => openServers("tftp"), cur === "servers"], ["-", "gap"],
    ["more", "More", MoreHorizontal, () => setMore(m => !m), more], ["settings", "Settings", Settings, () => setModal("settings"), modal === "settings"], ["help", "Help", CircleHelp, () => setModal("help"), modal === "help"]];
  // The box at the top: an address connects (Quick connect); anything else finds a place, a tool or a saved session (Ctrl+K).
  const quickRef = useRef<HTMLInputElement>(null), [qi, setQi] = useState(0);
  const looksLikeAddr = (v) => /^\s*((ssh|telnet|sftp|ftp|rdp)(:\/\/|\s+)|[^\s@]+@|com\d+|\/dev\/|\d{1,3}(\.\d{1,3}){3}|\[?[0-9a-f]*:[0-9a-f:]+\]?$)/i.test(v);
  const findHits = (v) => { const w = String(v || "").trim().toLowerCase(); if (!w) return [];
    const all = [...RAIL.filter(r => r[0] !== "-" && r[0] !== "more").map(([k, l, I, f]: any) => ({ k: `p:${k}`, l, I, kind: "Place", go: f, w: l })),
      ...TOOLS.map(([k, l, d, , , , words]) => ({ k: `t:${k}`, l, I: Toolbox, kind: "Tool", go: () => openTool(k), w: `${l} ${d} ${words}` })),
      ...MORE.map(([k, l, I, , f]: any) => ({ k: `m:${k}`, l, I, kind: "Action", go: f, w: l })),
      ...sessions.map(x => ({ k: `s:${x.id}`, l: `Connect to ${x.name}`, I: (PROTO[x.proto] || PROTO.ssh)[1], kind: "Session", go: () => launch(x), w: `${x.name} ${x.host || ""} ${x.folder || ""}` }))];
    return all.filter(h => w.split(/\s+/).every(p => h.w.toLowerCase().includes(p))).slice(0, 8); };
  useEffect(() => { const k = (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); quickRef.current && quickRef.current.focus(); } };
    document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k); }, []);
  // Workspaces: icons can't be saved, so a reopened tab takes its icon from the toolbar, More or Tools entry with the same key.
  const keepable = (k) => k.startsWith("s:") ? sessions.some(s => s.id === k.slice(2)) : true;
  const iconOf = (k) => { if (k === "home") return House; if (k.startsWith("s:")) { const s = sessOf(k.slice(2)); return PROTO[(s && s.proto) || "ssh"][1]; }
    const e = [...TB, ...MORE].find(x => x[0] === k); return e ? e[2] : (k === "wifi" || k === "wifian") ? Wifi : k === "tools" ? Toolbox : k === "servers" ? Server : HEAD[k] ? (HEAD[k][3] || TICON[HEAD[k][0]] || Calculator) : Calculator; };
  const openWs = (w, conn) => { const have = new Set(tabs.map(t => t.k)), add = w.tabs.filter(t => !have.has(t.k) && keepable(t.k)).map(t => ({ ...t, I: iconOf(t.k) }));
    setTabs(ts => [...ts, ...add]); if (w.cur && keepable(w.cur)) setCur(w.cur); setSplit(w.split && keepable(w.split) && w.split !== w.cur ? w.split : null); setModal(null);
    const gone = w.tabs.length - w.tabs.filter(t => keepable(t.k)).length;
    if (conn) setTimeout(() => { for (const t of w.tabs) if (t.k.startsWith("s:")) { const c = consoles.current[t.k]; if (c && !c.live() && c.connect) c.connect(); } }, 700);
    setNote(`Workspace "${w.name}" is open.${gone ? ` ${gone} tab${gone === 1 ? " was" : "s were"} for a session that no longer exists.` : ""}`); };
  const hk = (k) => k === "wifian" ? "wifi" : k;
  const tabView = (t) => <>
    {HEAD[hk(t.k)] && <><style>{TOOL_CSS}</style><ToolHeader k={HEAD[hk(t.k)][0]} title={HEAD[hk(t.k)][1]} desc={HEAD[hk(t.k)][2]} I={HEAD[hk(t.k)][3]} onBack={() => openTab("tools", "Tools", Toolbox, P.muted)} /></>}
    {t.k === "home" && <Welcome sessions={sessions} devices={devices} configs={configs} vault={vault} cfg={cfg} launch={launch} openTool={openTool} openTab={openTab}
      onSerial={() => setEdit({ kind: "session", v: { proto: "serial", baud: cfg.baud, name: "Console cable", hotel: S.adminScope ?? 0, port: null } })} onNew={newSession} onImport={() => setModal("import")} />}
    {t.k.startsWith("s:") && sessOf(t.k.slice(2)) && sessOf(t.k.slice(2)).proto === "vnc" && <VncView s={sessOf(t.k.slice(2))} vault={vault} vkey={vkey} setNote={setNote} />}
    {t.k.startsWith("s:") && sessOf(t.k.slice(2)) && sessOf(t.k.slice(2)).proto !== "vnc" && <Session s={sessOf(t.k.slice(2))} tk={t.k} bc={bcRef} reg={(api) => { consoles.current[t.k] = api; }} vault={vault} vkey={vkey} setNote={setNote} cfg={cfg} />}
    {t.k === "devices" && <Devices rows={devices} configs={configs} sessions={sessions} setEdit={setEdit} openTab={openTab} />}
    {t.k === "ipam" && <Ipam vlans={vlans} prefixes={prefixes} ips={ips} setEdit={setEdit} />}
    {t.k === "tools" && <ToolsHub open={openTool} />}
    {t.k === "check" && <CheckHost sendTo={sendTo} live={live} />}
    {t.k === "find" && <FindDevice live={live} setNote={setNote} addScan={addScan} ips={ips} devices={devices} />}
    {t.k === "tunnel" && <div className="px-6 pb-6"><Tunnel setNote={setNote} vault={vault} vkey={vkey} /></div>}
    {t.k === "refs" && <div className="px-6 pb-6"><MoreTools setNote={setNote} /></div>}
    {t.k === "ipscan" && <IpScanner live={live} setNote={setNote} addScan={addScan} prefixes={prefixes} ips={ips} />}
    {t.k === "backups" && <Backups devices={devices} configs={configs} setNote={setNote} live={live} sendTo={sendTo} />}
    {t.k === "builder" && <Builder vlans={vlans} prefixes={prefixes} sendTo={sendTo} setNote={setNote} devices={devices || []} />}
    {t.k === "guide" && <Guide start={S.ncGuide} vlans={vlans} prefixes={prefixes} sendTo={sendTo} setNote={setNote} onConsole={(name, baud) => setEdit({ kind: "session", v: { proto: "serial", baud, name, hotel: S.adminScope ?? 0, port: null } })}
      onAsk={(m) => { setAiPreset(m); setModal("ai"); }} onDownloadConsole={(name, baud) => getConsole(name, baud, setNote)} />}
    {t.k === "subnet" && <Tools />}
    {(t.k === "wifi" || t.k === "wifian") && <WifiAnalyzer setNote={setNote} cfg={cfg} saveCfg={saveCfg} go={wifiGo} start={wifiGo.v} openHeatmap={() => openTool("heatmap")} />}
    {t.k === "heatmap" && <FloorHeatmap setNote={setNote} />}
    {t.k === "servers" && <div className="px-6 pb-6 space-y-4 text-xs text-slate-300" id="ncfServers"><Tftp key={svc} firmware={firmware} cfg={cfg} saveCfg={saveCfg} setNote={setNote} sendTo={sendTo} svc={svc} /></div>}
    {t.k === "audit" && <AuditLog setNote={setNote} />}
    {t.k === "bulk" && <Bulk live={live} setNote={setNote} />}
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
        <button type="button" data-rib="vaultbar" onClick={() => openTab("vault", "Vault", KeyRound, P.muted)} className="nc2-btn inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-[13px]">{vault && vkey ? <LockOpen className="w-3.5 h-3.5 text-emerald-400" /> : <Lock className="w-3.5 h-3.5 text-amber-400" />}{vault === undefined ? "Vault" : !vault ? "Vault: set up" : vkey ? "Vault unlocked" : "Vault locked"}</button>
        <button type="button" data-rib="session" onClick={newSession} className="nc2-btn nc2-pri inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-[13px] font-semibold"><Plus className="w-4 h-4" />New session</button>
      </div>
    </header>
    {more && <><div className="fixed inset-0 z-[60]" onClick={() => setMore(false)} aria-hidden="true" />
      <div role="menu" id="ncfMore" aria-label="More" className="fixed z-[61] rounded-lg py-1 text-xs shadow-xl" style={{ bottom: (() => { const e = document.querySelector('#netConfig [data-rib="more"]'); return e ? Math.max(8, Math.round(window.innerHeight - e.getBoundingClientRect().bottom)) : 100; })(), left: (() => { const e = document.querySelector('#netConfig [data-rib="more"]'); return e ? Math.round(e.getBoundingClientRect().right) + 6 : 90; })(), background: P.panel, border: `1px solid ${P.line}`, minWidth: 200 }}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setMore(false); } }}>
        {MORE.map(([k, l, I, c, f]: any) => <button key={k} type="button" role="menuitem" data-rib={k} id={k === "export" ? "ncfExport" : undefined} onClick={() => { setMore(false); f(); }} className="flex items-center gap-2.5 w-full text-left px-3 py-2 text-[13px] text-slate-200 hover:bg-[#1f2328]"><I className="w-4 h-4" style={{ color: P.muted }} />{l}</button>)}</div></>}
    {multi && <BroadcastBar consoles={live()} keys={bcKeys} setKeys={setBcKeys} onOff={() => setMulti(false)} setNote={setNote} />}
    {note && <div role="status" id="ncfNote" className="shrink-0 flex items-center justify-between px-3 py-1.5 text-xs" style={{ background: "#064E3B", color: "#A7F3D0" }}><span>{note}</span><button type="button" aria-label="Dismiss" onClick={() => setNote("")}><X className="w-3.5 h-3.5" /></button></div>}
    <div className="flex flex-1 min-h-0 overflow-hidden">
      {/* The menu on the left (redesign): every place once, with its name under the icon. */}
      <nav aria-label="Main" id="ncfRail" className="w-[80px] shrink-0 flex flex-col items-center gap-0.5 py-2 overflow-y-auto" style={{ background: P.panel, borderRight: `1px solid ${P.line}` }}>
        {RAIL.map(([k, l, I, f, on]: any) => k === "-" ? <span key={l} className="flex-1" /> : <button key={k} type="button" data-rib={k} onClick={f} aria-pressed={on} aria-current={on ? "page" : undefined}
          className="nc2-nav flex flex-col items-center gap-1 w-16 py-2 rounded-lg text-[11px]" style={{ background: on && k !== "sessions" ? "#1f2a24" : undefined, color: on ? "#fff" : P.muted }}><I className="w-5 h-5" style={{ color: on ? P.accent : undefined }} />{l}</button>)}
        <AboutButton app="netcfg" className="nc2-nav !h-auto !gap-1 !font-normal !text-[11px] [&>svg]:!w-5 [&>svg]:!h-5 !flex-col items-center w-16 !px-0 py-2 rounded-lg text-[#A4ABB5]" />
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
              ["multi", "Broadcast", Radio, toggleBc, multi], ["snippets", "Snippets", ListChecks, () => setSnip(x => !x), snip]].map(([k, l, I, f, on]: any) =>
              <button key={k} type="button" data-rib={k} onClick={f} aria-pressed={on} className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[12px] hover:text-white" style={{ background: on ? "#1f2a24" : undefined, color: on ? "#fff" : P.muted, border: `1px solid ${on ? P.accent : "transparent"}` }}><I className="w-3.5 h-3.5" />{l}</button>)}</span></div>
        <div className="flex-1 min-h-0 flex" id="ncfPanes" style={{ background: P.term }}>
          {tabs.map(t => <div key={t.k} className="min-h-0 overflow-y-auto" style={{ display: cur === t.k || split === t.k ? "block" : "none", flex: 1, order: cur === t.k ? 0 : 1, borderLeft: split === t.k && cur !== t.k ? `2px solid ${P.line}` : "none" }}>{tabView(t)}</div>)}
        </div>
        <ButtonBar send={sendSnip} openSnippets={() => setSnip(true)} />
      </main>
      {snip && <Snippets send={sendSnip} canGroup={multi && bcKeys.size > 0} onClose={() => setSnip(false)} />}
    </div>
    {/* The status bar (redesign): only what is true now, in words. */}
    <footer className="shrink-0 flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-1.5 text-[12px]" style={{ background: P.panel, borderTop: `1px solid ${P.line}`, color: P.muted }} id="ncfStatus">
      {/* Only what is true (test, 6 Dec 2026: "ready" showed with no cable plugged in): connected, or not. */}
      {(() => { const n = (window as any).__ncBusy ? (window as any).__ncBusy().length : 0; return <span className={n ? "text-emerald-400" : ""} id="ncfCable">● Console cable: {!serialAllowed() ? ("serial" in navigator ? "not allowed in this window" : "not available") : n ? "connected" : "not connected"}</span>; })()}
      <span>{live().length} session{live().length === 1 ? "" : "s"} connected</span><span>TFTP: {cfg.tftp ? cfg.tftp : "off"}</span>
      <span>{sessions.length} saved sessions · {devices.length} devices</span>
      <span className="ml-auto">Saved on this computer only · no account</span><span className="mono" id="ncfClock" title={`NetConfig has been open since ${new Date(opened.current).toLocaleTimeString("en-GB")}`}>Open {upTxt}</span>
    </footer>
    {modal === "ai" && <Modal title="AI Config: step-by-step switch and router setup" I={Sparkles} c="#22D3EE" wide onClose={() => { setModal(null); setAiPreset(""); }}><AiHelper key={aiPreset} preset={aiPreset} sendTo={sendTo} setNote={setNote} devices={devices || []} openSettings={() => { setModal("settings"); setAiPreset(""); }} /></Modal>}
    {modal === "settings" && <Modal title="NetConfig Settings" I={Settings} c="#3B82F6" onClose={() => setModal(null)} narrow><SettingsBox cfg={cfg} saveCfg={saveCfg} /></Modal>}
    {modal === "workspaces" && <Modal title="Workspaces" I={LayoutGrid} c="#60A5FA" onClose={() => setModal(null)}><Workspaces tabs={tabs} cur={cur} split={split} keepable={keepable} onOpen={openWs} setNote={setNote} /></Modal>}
    {modal === "import" && <Modal title="Import sessions from PuTTY, MobaXterm, SecureCRT or CSV" I={FileInput} c="#94A3B8" onClose={() => setModal(null)}><ImportSessions hotel={S.adminScope ?? 0} existing={sessions} sessCol={COL.sessions} setNote={setNote} onDone={() => setModal(null)} /></Modal>}
    {modal === "help" && <Modal title="NetConfig Help" I={BookOpen} c="#67E8F9" onClose={() => setModal(null)} ok="Got it"><Help /></Modal>}
    {edit && edit.kind === "session" && <SessionModal v={edit.v} vault={vault} cfg={cfg} onClose={(s) => { setEdit(null); if (s) { autoConnect(s); launch(s); } }} setNote={setNote} />}
    {edit && edit.kind !== "session" && <Editor edit={edit} setEdit={setEdit} vault={vault} sessions={sessions} setNote={setNote} />}
  </div>;
}

const btn = "nc2-btn inline-flex items-center gap-1.5 h-8 px-3 rounded text-xs font-medium", pri = "nc2-btn nc2-pri inline-flex items-center gap-1.5 h-8 px-3 rounded text-xs font-medium", inp = "nc2-in h-8 rounded px-2.5 text-xs w-full mono";
function Modal({ title, I, c, children, onClose, wide, narrow, top, ok = "Close" }: any) {
  return <div className={`absolute inset-0 ${top ? "z-[70]" : "z-50"} grid place-items-center p-4`} style={{ background: "rgba(0,0,0,.7)", backdropFilter: "blur(4px)" }} role="dialog" aria-modal="true" aria-label={title} id="ncfModal">
    <div className={`w-full ${wide ? "max-w-4xl" : narrow ? "max-w-xl" : "max-w-3xl"} rounded-xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh] border border-slate-700`} style={{ background: P.panel }}>
      <div className="px-5 py-3 flex items-center justify-between text-xs" style={{ background: P.bg, borderBottom: `1px solid ${P.line}` }}><h3 className="font-semibold flex items-center gap-2" style={{ color: c }}><I className="w-4 h-4" />{title}</h3>
        <button type="button" aria-label="Close" onClick={onClose} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button></div>
      <div className="p-6 space-y-4 overflow-y-auto flex-1 text-xs text-slate-300">{children}</div>
      <div className="px-5 py-3 flex justify-end text-xs" style={{ background: P.bg, borderTop: `1px solid ${P.line}` }}><button type="button" onClick={onClose} className={ok === "Close" ? btn : pri}>{ok}</button></div>
    </div></div>;
}

// Home (redesign, 6 Dec 2026): what to do next, the sessions used last, what needs a look, and the everyday tools.
function Welcome({ sessions, devices, configs, vault, cfg, launch, openTool, openTab, onSerial, onNew, onImport }) {
  const last = (id) => configs.filter(c => c.device === id).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
  const stale = devices.filter(d => { const l = last(d.id); return !l || (Date.now() - new Date(l.at).getTime()) > 7 * 864e5; }).length;
  const recent = [...sessions].sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))).slice(0, 6);
  const card = "nct-card text-left rounded-2xl p-5 flex flex-col gap-2.5 border";
  const looks = [stale ? [false, <>{stale} device{stale === 1 ? " has" : "s have"} no config backup this week. <button type="button" className="underline text-[#7cc4ff]" onClick={() => openTab("backups", "Backups", History, P.muted)}>Back them up</button></>] : devices.length ? [true, "Every device has a config backup this week."] : null,
    !vault ? [false, <>Passwords are not protected yet. <button type="button" className="underline text-[#7cc4ff]" onClick={() => openTab("vault", "Vault", KeyRound, P.muted)}>Set a master password</button></>] : [true, `${Object.keys(vault.items || {}).length} passwords in the encrypted Vault.`],
    [true, "Everything you save stays on this computer. No account, no cloud."]].filter(Boolean) as any[];
  return <div className="min-h-full p-8 lg:px-10" style={{ background: P.bg }} id="ncfHome"><style>{TOOL_CSS}</style>
    <div className="max-w-[1180px] flex flex-col gap-7">
      <div><h1 className="m-0 text-[26px] font-bold text-white">What do you want to do?</h1><p className="mt-1.5 text-[14px]" style={{ color: P.muted }}>Pick one to start.</p></div>
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))" }}>
        <button type="button" data-home="serial" onClick={onSerial} className={card} style={{ background: P.panel, borderColor: P.line, ["--c40" as any]: "#4ade8066" }}><ToolTile k="" I={Cable} c="#4ade80" size={48} /><strong className="text-[16px] text-white">Plug in a console cable</strong>
          <span className="text-[13px] leading-relaxed" style={{ color: P.muted }}>For a new or reset switch. {desktopTerm() ? `It opens at ${cfg.baud} baud.` : "Needs Chrome or Edge on a computer."}</span><span className="mt-auto text-[13px] font-semibold flex items-center gap-1" style={{ color: "#5fd897" }}>Open the console <ArrowRight className="w-3.5 h-3.5" /></span></button>
        <button type="button" data-home="new" onClick={onNew} className={card} style={{ background: P.panel, borderColor: P.line, ["--c40" as any]: "#7cc4ff66" }}><ToolTile k="" I={TerminalSquare} c="#7cc4ff" size={48} /><strong className="text-[16px] text-white">Connect over the network</strong>
          <span className="text-[13px] leading-relaxed" style={{ color: P.muted }}>SSH or Telnet to a device that already has an IP address.</span><span className="mt-auto text-[13px] font-semibold flex items-center gap-1 text-[#7cc4ff]">New session <ArrowRight className="w-3.5 h-3.5" /></span></button>
        <button type="button" data-home="import" onClick={onImport} className={card} style={{ background: P.panel, borderColor: P.line, ["--c40" as any]: "#c7a6ff66" }}><ToolTile k="" I={FileInput} c="#c7a6ff" size={48} /><strong className="text-[16px] text-white">Bring your sessions</strong>
          <span className="text-[13px] leading-relaxed" style={{ color: P.muted }}>Import from PuTTY, MobaXterm, SecureCRT or a CSV file.</span><span className="mt-auto text-[13px] font-semibold flex items-center gap-1 text-[#c7a6ff]">Import sessions <ArrowRight className="w-3.5 h-3.5" /></span></button>
      </div>
      {/* Quick tools (owner, 20 Dec 2026: Home "look messy"): six icon cards in a row, in their Tools colours, under the start cards. */}
      <section aria-label="Quick tools"><div className="flex items-center justify-between mb-2.5"><h2 className="m-0 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[.08em]" style={{ color: "#9aa3ad" }}><Zap className="w-3.5 h-3.5 text-amber-400" />Quick tools</h2>
        <button type="button" data-home="tools" onClick={() => openTab("tools", "Tools", Toolbox, P.muted)} className="text-[12.5px] font-semibold inline-flex items-center gap-1" style={{ color: "#5fd897" }}>All {TOOLS.length} tools <ArrowRight className="w-3.5 h-3.5" /></button></div>
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))" }}>{[["check", "Ping", "Is it up?"], ["ipscan", "IP scanner", "Who is on the LAN"], ["subnet", "Subnet calculator", "Masks and ranges"], ["tftp", "TFTP server", "Firmware and backups"], ["wifian", "Wi-Fi analyzer", "Channels and signal"], ["wifi", "Speed test", "Wi-Fi and LAN speed"]].map(([k, l, d]) =>
          <button key={k} type="button" data-quick={k} onClick={() => openTool(k)} className="nct-card text-left rounded-[14px] border p-3.5 flex flex-col items-start gap-1" style={{ background: P.panel, borderColor: "#2a2e34", ["--c" as any]: toolColor(k), ["--c40" as any]: toolColor(k) + "66" }}>
            <span className="mb-1.5"><ToolTile k={k} /></span><span className="font-semibold text-[13.5px] text-slate-50">{l}</span><span className="text-[12px]" style={{ color: "#8a919b" }}>{d}</span></button>)}</div></section>
      <div className="flex flex-wrap gap-5 items-start">
        <section className="rounded-xl border flex-[2_1_480px] min-w-0" style={{ background: P.panel, borderColor: P.line }} aria-label="Recent sessions">
          <h2 className="m-0 px-5 py-3.5 text-[15px] font-semibold text-white">Sessions</h2>
          {!recent.length && <p className="px-5 pb-5 text-[13px]" style={{ color: P.muted }}>No saved sessions yet. Connect to a device or import your sessions, and they show up here.</p>}
          {recent.map(x => { const [pl, I] = PROTO[x.proto] || PROTO.ssh; return <div key={x.id} className="flex items-center gap-3.5 px-5 py-3 border-t" style={{ borderColor: P.line }}>
            <I className="w-4 h-4 shrink-0" style={{ color: P.muted }} /><div className="flex-1 min-w-0"><div className="font-semibold text-[14px] text-white truncate">{x.name}</div><div className="mono text-[12px] truncate" style={{ color: P.muted }}>{x.proto === "serial" ? `${x.port || "console"} · ${x.baud || 9600}` : `${x.user ? `${x.user}@` : ""}${x.host || ""}`}</div></div>
            <span className="text-[12px] w-20" style={{ color: P.muted }}>{pl}</span><button type="button" data-connect={x.name} onClick={() => launch(x)} className="nc2-btn h-8 px-3 rounded-lg text-[13px]">Connect</button></div>; })}
        </section>
        <div className="flex-[1_1_280px] min-w-0 flex flex-col gap-5">
          <section className="rounded-xl border p-5 flex flex-col gap-3" style={{ background: P.panel, borderColor: P.line }} aria-label="Needs a look"><h2 className="m-0 text-[15px] font-semibold text-white">Needs a look</h2>
            {looks.map(([ok, t], i) => <div key={i} className="flex gap-2.5 text-[13px] leading-relaxed">{ok ? <CircleCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" /> : <TriangleAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />}<span style={{ color: ok ? P.muted : P.text }}>{t}</span></div>)}</section>
        </div>
      </div>
    </div></div>;
}

// ---------- a session tab ----------
// The serial terminal in NetConfig (owner, 17 Nov 2026): the same features as Talio Terminal — port settings, what Enter
// sends, local echo, break, clear, save log, text size, copy on select and paste, and a status line with the time
// connected, bytes in and out and the USB adapter.
const EOL = { cr: "\r", crlf: "\r\n", lf: "\n" };
const fmtB = (n) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;
const hms = (x) => [Math.floor(x / 3600), Math.floor(x / 60) % 60, x % 60].map(n => String(n).padStart(2, "0")).join(":");
function Session({ s, tk, bc, reg, vault, vkey, setNote, cfg }) {
  const box = useRef(null), term = useRef(null), fitR = useRef(null), port = useRef(null), writer = useRef(null), [live, setLive] = useState(false), [err, setErr] = useState(""), [baud, setBaud] = useState(Number(s.baud) || cfg.baud || 9600);
  const [opt, setOpt] = useState({ dbits: 8, parity: "none", sbits: 1, flow: "none", eol: "cr", echo: false }), optR = useRef(opt); optR.current = opt;
  const stat = useRef({ inB: 0, outB: 0, since: 0, adapter: "", log: "", tlog: "" }), stampR = useRef(stamper()),
    [pend, setPend] = useState(null), [find, setFind] = useState(null), findRow = useRef(-1), cfgR = useRef(cfg); cfgR.current = cfg;
  // Everything the device sends: kept for the log (and the log with the time on each line), shown with coloured words.
  const got = (text) => { tailR.current = (tailR.current + text).slice(-160); stat.current.log += text; stat.current.tlog += stampR.current(text); if (stat.current.log.length > 4e6) stat.current.log = stat.current.log.slice(-3e6); if (stat.current.tlog.length > 5e6) stat.current.tlog = stat.current.tlog.slice(-4e6);
    term.current.write(cfgR.current.hl !== false ? highlight(text) : text); if (logonR.current) stepLogon(text); };
  const [font, setFont] = useState(cfg.fontSize || 13), [, tick] = useState(0);
  useEffect(() => { if (!live) return; const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, [live]);
  useEffect(() => { if (term.current) { term.current.options.fontSize = font; try { fitR.current.fit(); } catch (e) {} } }, [font]);
  const serial = s.proto === "serial", cmd = cmdOf(s);
  // The desktop app (lib/desktop.ts) opens SSH and Telnet itself: the session then works in this terminal like the console cable.
  const DT = desktopTerm(), remoteOk = !!DT && (s.proto === "ssh" || s.proto === "telnet"), remote = useRef(null), askR = useRef(null), [keyChanged, setKeyChanged] = useState<string | boolean>(false);
  // The audit log (desktop app): every line sent to the device, with where it came from (typed, broadcast, snippet or
  // Send to console, logon action). A line typed at a password prompt, and passwords from the vault, are logged hidden.
  const AU = desktop() && desktop().audit, auR = useRef({ buf: "", esc: 0, via: "" }), tailR = useRef("");
  const audit = (kind, text, via = "") => { if (AU) AU.add({ kind, session: s.name, host: serial ? `console cable ${baud} baud` : s.host, proto: s.proto, text, via }).catch(() => {}); };
  const flushLine = (via) => { const A = auR.current, line = A.buf; A.buf = ""; if (!line.trim()) return;
    audit("command", PWPROMPT.test(tailR.current) ? "[hidden: typed at a password prompt]" : line, via || A.via); };
  const feed = (str, via) => { if (!AU) return; const A = auR.current;
    for (const ch of str) {
      if (A.esc) { if (A.esc === 1 && ch !== "[" && ch !== "O") A.esc = 0; else if (A.esc === 1) A.esc = 2; else if (/[@-~]/.test(ch)) A.esc = 0; continue; }
      if (ch === "\x1b") { A.esc = 1; continue; }
      if (ch === "\r" || ch === "\n") { flushLine(via); continue; }
      if (ch === "\x7f" || ch === "\b") { A.buf = A.buf.slice(0, -1); continue; }
      if (ch === "\x15") { A.buf = ""; continue; }
      if (ch === "\x03") { A.buf += "^C"; flushLine(via); continue; }
      if (ch >= " " || ch === "\t") A.buf += ch; } };
  // o.hidden: what to log instead (a password from the vault); o.via: where it came from.
  const out = (str, o: any = {}) => { if (!writer.current) return; const b = new TextEncoder().encode(str); stat.current.outB += b.length; writer.current.write(b).catch(() => {});
    if (o.hidden) audit("send", o.hidden, o.via || ""); else feed(str, o.via || "");
    if (recR.current != null && o.via !== "macro") recR.current += o.hidden ? "{password}\r" : str; };
  // Macros: Record keeps what is sent (a vault password as {password}); Play sends it again line by line.
  const connR = useRef<any>(null);
  // File transfers (Xmodem, Xmodem-1K, Ymodem, Zmodem) and the hex view. While a transfer runs, what the device sends
  // goes to it as bytes (the desktop app's binary mode for SSH and Telnet), and typing is held back; Ctrl+C stops it.
  const xferR = useRef<any>(null), [xfer, setXfer] = useState<any>(null), fileIn = useRef<HTMLInputElement>(null), fileFor = useRef(""), zPend = useRef<File[] | null>(null), zsR = useRef<any>(null);
  const [hex, setHex] = useState(false), hexR = useRef(false); hexR.current = hex; const [hexIn, setHexIn] = useState("");
  const rawWrite = (b: Uint8Array) => { stat.current.outB += b.length; if (remote.current) { if (DT.writeBin) DT.writeBin(remote.current, b); } else if (writer.current) writer.current.write(b).catch(() => {}); };
  const binOn = (on) => { if (remote.current && DT && DT.binary) DT.binary(remote.current, on); };
  const xferEnd = (msg, ok = true) => { xferR.current = null; zsR.current = null; zPend.current = null; binOn(false); setXfer(null); if (term.current) term.current.writeln(`\r\n\x1b[${ok ? 32 : 31}m[${msg}]\x1b[0m`); audit("transfer", msg, "file transfer"); setNote(msg); };
  const saveBytes = (name, parts) => { const data = new Blob(parts, { type: "application/octet-stream" }); if (S.downloads) return S.downloads.save({ filename: name, data }).catch(() => {});
    const a = document.createElement("a"); a.href = URL.createObjectURL(data); a.download = name; a.click(); };
  // Serial bytes: to a transfer, or as hex, or as text (and a Zmodem start is noticed in the text).
  const incoming = (value: Uint8Array, dec: TextDecoder) => { if (xferR.current) return xferR.current.feed(value);
    if (hexR.current) { const L = hexLines(value).join("\r\n"); stat.current.log += L + "\n"; term.current.write(`\x1b[36m${L}\x1b[0m\r\n`); return; }
    const text = dec.decode(value, { stream: true }); if (zseen(text)) return; got(text); };
  // A Zmodem start (ZRQINIT from sz, ZRINIT from rz) in the text: the hex header is plain ASCII, but the bytes after it
  // (CR, 0x8A, XON) don't survive as text, so they are put back before the header goes to zmodem.js.
  const zseen = (text: string) => { const m = /\*\*\x18B0[01][0-9a-f]{12}/.exec(text); if (!m) return false;
    zstart(text.slice(0, m.index), Uint8Array.from([...Array.from(m[0], ch => ch.charCodeAt(0)), 0x0d, 0x8a, 0x11])); return true; };
  const zsend = async (zs, files: File[]) => { zsR.current = zs; try {
      for (const f of files) { setXfer({ label: `Sending ${f.name} (Zmodem)`, done: 0, total: f.size });
        const x = await zs.send_offer({ name: f.name, size: f.size, mtime: new Date(f.lastModified) }); if (!x) { term.current.writeln(`\r\n[the device skipped ${f.name}]`); continue; }
        const buf = new Uint8Array(await f.arrayBuffer()); for (let o = 0; o < buf.length; o += 8192) { const piece = Array.from(buf.subarray(o, o + 8192)); if (o + 8192 >= buf.length) await x.end(piece); else x.send(piece); setXfer({ label: `Sending ${f.name} (Zmodem)`, done: Math.min(buf.length, o + 8192), total: f.size }); await new Promise(r => setTimeout(r, 0)); }
        if (!buf.length) await x.end([]); }
      await zs.close(); xferEnd(`Sent ${files.map(f => f.name).join(", ")} with Zmodem`); } catch (e) { xferEnd(`The Zmodem transfer stopped: ${(e && e.message) || e}`, false); } };
  // Zmodem: the device ran sz (it sends) or rz (it receives); zmodem.js does the protocol.
  const zstart = (before: string, bytes: Uint8Array) => { if (before) got(before); binOn(true);
    const sentry = new (Zmodem as any).Sentry({ to_terminal: (o) => { const t = new TextDecoder().decode(new Uint8Array(o)); if (t) got(t); }, sender: (o) => rawWrite(Uint8Array.from(o)), on_retract: () => { if (!zsR.current) xferEnd("That was not a Zmodem transfer after all", false); },
      on_detect: (det) => { const zs = det.confirm(); zsR.current = zs;
        if (zs.type === "send") { if (zPend.current) zsend(zs, zPend.current); else setXfer({ label: "The device is ready to receive a file (rz)", ask: true }); return; }
        const names = []; zs.on("offer", (o) => { const d = o.get_details(), parts = []; let got = 0; names.push(d.name); setXfer({ label: `Receiving ${d.name} (Zmodem)`, done: 0, total: d.size || 0 });
          o.on("input", (p) => { parts.push(new Uint8Array(p)); got += p.length; setXfer({ label: `Receiving ${d.name} (Zmodem)`, done: got, total: d.size || 0 }); });
          o.accept().then(() => saveBytes(d.name, parts)); });
        zs.on("session_end", () => xferEnd(names.length ? `Received ${names.join(", ")} with Zmodem (in your downloads)` : "The Zmodem transfer ended")); zs.start(); } });
    xferR.current = { feed: (b) => { try { sentry.consume(Array.from(b)); } catch (e) { xferEnd(`The Zmodem transfer stopped: ${(e && e.message) || e}`, false); } },
      cancel: () => { try { zsR.current && zsR.current.abort(); } catch (e) {} xferEnd("The transfer was stopped", false); } };
    setXfer({ label: "Zmodem: starting", done: 0, total: 0 }); xferR.current.feed(bytes); };
  // Transfer menu: send needs a file first; receive starts now.
  const startXfer = (k) => { if (!k || !writer.current) return;
    if (k === "rx") { binOn(true); setXfer({ label: "Receiving with Xmodem: start the send on the device", done: 0, total: 0 });
      xferR.current = new XRecv(rawWrite, { progress: (n) => setXfer({ label: "Receiving with Xmodem", done: n, total: 0 }), done: (e, d) => { if (e) return xferEnd(`The Xmodem receive stopped: ${e}`, false); const n = `${s.name} xmodem ${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.bin`.replace(/[\\/:*?"<>|]/g, "_"); saveBytes(n, [d]); xferEnd(`Received ${d.length} bytes with Xmodem: ${n} is in your downloads`); } });
      return; }
    if (k === "rz") { term.current.writeln("\r\n[Zmodem: on the device, type sz and the file name; NetConfig saves it in your downloads]"); return; }
    fileFor.current = k; if (fileIn.current) { fileIn.current.value = ""; fileIn.current.click(); } };
  const picked = async (files: File[]) => { const k = fileFor.current; if (!files.length || !writer.current) return;
    if (k === "zs") { zPend.current = files; out("rz\r", { via: "Zmodem send" }); setXfer({ label: `Zmodem: waiting for the device to start rz`, done: 0, total: files[0].size }); return; }
    if (k === "zask") { const zs = zsR.current; if (zs) zsend(zs, files); return; }
    const f = files[0], data = new Uint8Array(await f.arrayBuffer()), P = { x: "Xmodem", x1k: "Xmodem-1K", y: "Ymodem" }[k];
    binOn(true); setXfer({ label: `Sending ${f.name} with ${P}: start the receive on the device`, done: 0, total: data.length });
    term.current.writeln(`\r\n[${P}: waiting for the device to ask for the file, for example "xmodem -c flash:${f.name}" in ROMMON]`);
    xferR.current = new XSend(rawWrite, { name: f.name, data }, k as any, { progress: (n, t) => setXfer({ label: `Sending ${f.name} with ${P}`, done: n, total: t }),
      done: (e) => xferEnd(e ? `The ${P} send stopped: ${e}` : `Sent ${f.name} (${data.length} bytes) with ${P}`, !e) }); };
  const sendHex = () => { const b = parseHex(hexIn); if (!b) return setErr("Type bytes in hex, for example 1b 5b 41 or 0x0d0a."); setErr(""); rawWrite(b); setHexIn(""); };
  const xferBar = <>
    <input ref={fileIn} type="file" hidden multiple aria-label="File to send" onChange={(e) => picked(Array.from(e.target.files || []))} />
    <select aria-label="Transfer a file" className="nc2-in h-6 rounded px-1 text-[10px]" value="" disabled={!live || !!xfer} onChange={(e) => startXfer(e.target.value)}>
      <option value="">Transfer ▸</option><option value="x">Send with Xmodem</option><option value="x1k">Send with Xmodem-1K</option><option value="y">Send with Ymodem</option><option value="zs">Send with Zmodem (types rz)</option>
      <option value="rx">Receive with Xmodem</option><option value="rz">Receive with Zmodem (sz on the device)</option></select></>;
  const xferLine = xfer && <div data-xfer className="flex items-center gap-2 px-2 py-1 text-[11px] bg-slate-800 border-b" style={{ borderColor: "#334155" }}>
    <span className="text-sky-300">{xfer.label}</span>{xfer.total > 0 && <><progress max={xfer.total} value={xfer.done} className="w-40 h-2" /><span className="text-slate-400">{fmtB(xfer.done)} of {fmtB(xfer.total)}</span></>}
    {!xfer.total && xfer.done > 0 && <span className="text-slate-400">{fmtB(xfer.done)}</span>}
    {xfer.ask && <button type="button" data-xferpick onClick={() => { fileFor.current = "zask"; fileIn.current && fileIn.current.click(); }} className="px-2 py-0.5 rounded bg-blue-600 text-white">Choose the file…</button>}
    <button type="button" data-xferstop onClick={() => xferR.current ? xferR.current.cancel() : xferEnd("The transfer was stopped", false)} className="ml-auto px-2 py-0.5 rounded bg-slate-700">Stop</button></div>;
  const recR = useRef<string | null>(null), [rec, setRec] = useState<null | "on" | "name">(null), [macName, setMacName] = useState(""), [macros, setMacros] = useState(loadMacros);
  useEffect(() => { const f = () => setMacros(loadMacros()); window.addEventListener("nc-macros", f); return () => window.removeEventListener("nc-macros", f); }, []);
  const stopRec = () => { setRec(recR.current && recR.current.trim() ? "name" : null); if (!(recR.current && recR.current.trim())) { recR.current = null; setNote("Nothing was typed: no macro kept."); } };
  const keepMac = () => { const n = macName.trim() || `Macro ${macros.length + 1}`, text = recR.current || ""; recR.current = null; setRec(null); setMacName("");
    const m = [...macros.filter(x => x.name !== n), { name: n, text }]; setMacros(m); saveMacros(m); window.dispatchEvent(new Event("nc-macros")); setNote(`Macro "${n}" is kept. Play it from Macros in any session.`); };
  const playMac = async (name) => { const m = macros.find(x => x.name === name); if (!m || !writer.current) return; const pw = m.text.includes("{password}") ? await secret() : "";
    if (m.text.includes("{password}") && pw == null) return; const parts = m.text.split(/(?<=[\r\n])/);
    for (const part of parts) { if (!writer.current) break; const t = part.split("{password}").join(pw || ""); out(t, part.includes("{password}") ? { hidden: part.split("{password}").join("[hidden]"), via: "macro" } : { via: "macro" }); await new Promise(r => setTimeout(r, Math.max(50, +cfgR.current.pasteDelay || 200))); }
    audit("send", `played macro "${name}"`, "macro"); };
  const macroBar = <>{rec == null ? <button type="button" data-rec disabled={!live} onClick={() => { recR.current = ""; setRec("on"); }} title="Record what you type, to play it again later" className="px-2 py-0.5 rounded text-[10px] bg-slate-700 disabled:opacity-50">● Rec</button>
      : rec === "on" ? <button type="button" data-recstop onClick={stopRec} className="px-2 py-0.5 rounded text-[10px] bg-red-700 text-white animate-pulse">■ Stop recording</button>
      : <span className="flex items-center gap-1"><input aria-label="Macro name" autoFocus className="nc2-in h-6 rounded px-1 text-[10px] w-28" value={macName} placeholder="Macro name" onChange={(e) => setMacName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") keepMac(); }} /><button type="button" data-reckeep onClick={keepMac} className="px-2 py-0.5 rounded text-[10px] bg-blue-600 text-white">Keep</button><button type="button" onClick={() => { recR.current = null; setRec(null); }} className="px-1 text-[10px] text-slate-400">✕</button></span>}
    {macros.length > 0 && <select aria-label="Play a macro" className="nc2-in h-6 rounded px-1 text-[10px]" value="" disabled={!live} onChange={(e) => { if (e.target.value === "__del") return; playMac(e.target.value); }}><option value="">Macros ▸</option>{macros.map(m => <option key={m.name} value={m.name}>▶ {m.name}</option>)}</select>}</>;
  // Several lines, hidden characters or a download run by a shell are shown first; slow consoles get one line at a time.
  const paste = async () => { try { const x = await navigator.clipboard.readText(); if (!x) return; const r = pasteRisk(x); if (r.ask) setPend({ text: x, ...r }); else out(x.replace(/\r?\n/g, EOL[optR.current.eol])); } catch (e) { setNote("The browser didn't allow reading the clipboard."); } };
  const pasteNow = async (slow) => { const p = pend; setPend(null); if (!p || !writer.current) return; const eol = EOL[optR.current.eol];
    if (!slow) { out(p.text.replace(/\r?\n/g, eol)); return; } for (const l of p.lines) { if (!writer.current) break; out(l + eol); await new Promise(r => setTimeout(r, Math.max(20, +cfgR.current.pasteDelay || 200))); } if (term.current) term.current.focus(); };
  useEffect(() => { const t = new Terminal({ fontSize: cfg.fontSize || 13, fontFamily: "JetBrains Mono, Menlo, Consolas, monospace", cursorBlink: true, scrollback: 20000, theme: { background: P.term } }), fit = new FitAddon(); t.loadAddon(fit); t.open(box.current); term.current = t; fitR.current = fit;
    const ro = new ResizeObserver(() => { try { fit.fit(); } catch (e) {} if (remote.current) DT.resize(remote.current, t.cols, t.rows); }); ro.observe(box.current);
    t.onSelectionChange(() => { const x = t.getSelection(); if (x && navigator.clipboard) navigator.clipboard.writeText(x).catch(() => {}); });
    t.attachCustomKeyEventHandler(e => { if (e.type !== "keydown") return true; if (e.ctrlKey && e.shiftKey && e.code === "KeyC") { const x = t.getSelection(); if (x && navigator.clipboard) navigator.clipboard.writeText(x); return false; } if (e.ctrlKey && e.shiftKey && e.code === "KeyV") { paste(); return false; } return true; });
    const cm = (e) => { if (!writer.current) return; e.preventDefault(); paste(); }; box.current.addEventListener("contextmenu", cm);
    if (serial) t.writeln(`\x1b[33m${s.name}\x1b[0m — console cable. Press Connect USB Hardware and choose the USB serial port.`);
    else if (remoteOk) { t.writeln(`\x1b[36m${s.name}\x1b[0m — ${(PROTO[s.proto] || PROTO.ssh)[0]} to ${s.host}${s.port ? `:${s.port}` : ""}`); t.writeln("Press Connect."); }
    else { t.writeln(`\x1b[36m${s.name}\x1b[0m — ${(PROTO[s.proto] || PROTO.ssh)[0]} to ${s.host}${s.port ? `:${s.port}` : ""}`); t.writeln(""); t.writeln(DT && (s.proto === "ftp" || s.proto === "sftp") ? "Press Open the files to browse, download and upload." : DT ? "The desktop app connects SSH and Telnet itself; it can't open this kind of connection." : "A page inside claude.ai can't open this connection itself."); t.writeln(s.proto === "rdp" ? "Download the .rdp file above, or run this on Windows:" : "Run this in your own terminal:"); t.writeln(""); t.writeln(`  \x1b[32m${cmd}\x1b[0m`); t.writeln(""); t.writeln("Copy command and Copy password are above."); }
    t.onData(d => { if (askR.current) { askR.current(d); return; } if (xferR.current) { if (d === "\x03") xferR.current.cancel(); return; } if (!writer.current) return; if (d === "\r") d = EOL[optR.current.eol]; out(d); if (optR.current.echo) t.write(d.replace(/\r(?!\n)/g, "\r\n"));
      const b = bc && bc.current; if (b && b.on && b.keys.has(tk)) b.send(tk, d); });
    reg({ host: s.host || "", log: () => stat.current.log, raw: (d) => { if (writer.current) out(d, { via: "broadcast" }); }, write: (text, via = "sent from NetConfig") => { if (writer.current) out(text.replace(/\n/g, "\r") + "\r", { via }); else t.writeln("\r\n[not connected: commands weren't sent]"); }, live: () => !!writer.current, name: s.name, connect: () => connR.current && connR.current() });
    const el = box.current; return () => { ro.disconnect(); el.removeEventListener("contextmenu", cm); disconnect(); t.dispose(); }; }, []);
  const connect = async () => { setErr("");
    if (!("serial" in navigator)) return setErr("This window can't use a console cable.");
    if (!serialAllowed()) return setErr(BLOCKED);
    try { const p = await (navigator.serial as any).requestPort(); await p.open({ baudRate: baud, dataBits: +opt.dbits, stopBits: +opt.sbits, parity: opt.parity, flowControl: opt.flow }); port.current = p; writer.current = p.writable.getWriter();
      const info = p.getInfo ? p.getInfo() : {}; stat.current = { ...stat.current, since: Date.now(), adapter: info.usbVendorId ? `USB ${info.usbVendorId.toString(16).padStart(4, "0")}:${(info.usbProductId || 0).toString(16).padStart(4, "0")}` : "Serial port" };
      setLive(true); term.current.writeln(`\r\n[connected at ${baud} baud]`); term.current.focus(); startLogon(); audit("connect", `console cable connected at ${baud} baud`);
      (async () => { const dec = new TextDecoder(); while (port.current === p && p.readable) { const r = p.readable.getReader(); port.current.reader = r; try { for (;;) { const { value, done } = await r.read(); if (done) break; stat.current.inB += value.length; incoming(value, dec); } }
        catch (e) { if (port.current === p) term.current.write(`\r\n\x1b[31m[${e && e.name === "BreakError" ? "break received" : e && e.name === "FramingError" ? "framing error: check the speed" : e && e.name === "ParityError" ? "parity error: check the parity" : `read error: ${(e && e.message) || ""}`}]\x1b[0m\r\n`); }
        finally { try { r.releaseLock(); } catch (e) {} } if (!writer.current) break; } })(); }
    catch (e) { setErr(e && e.name === "NotFoundError" ? "No port was chosen." : e && (e.name === "SecurityError" || /permissions policy/i.test(e.message || "")) ? BLOCKED : e && e.name === "InvalidStateError" ? "That port is already open in another program or tab. Close it there first." : (e && e.message) || "The port couldn't be opened."); } };
  const brk = async () => { if (!port.current || !port.current.setSignals) return; try { await port.current.setSignals({ break: true }); await new Promise(r => setTimeout(r, 400)); await port.current.setSignals({ break: false }); term.current.writeln("\r\n[break sent]"); } catch (e) { setErr(`This cable can't send a break: ${(e && e.message) || ""}`); } term.current.focus(); };
  // The log has the time on each line unless Settings says otherwise; passwords typed at a prompt are never shown, so never logged.
  const saveLog = () => { const text = cfgR.current.logTimes !== false ? stat.current.tlog : stat.current.log; if (!text) return;
    const name = `${s.name} ${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.log`.replace(/[\\/:*?"<>|]/g, "_"), data = new Blob([text], { type: "text/plain" });
    if (S.downloads) S.downloads.save({ filename: name, data }).then(() => setNote(`${name} is in your downloads.`)).catch(() => {}); else { const a = document.createElement("a"); a.href = URL.createObjectURL(data); a.download = name; a.click(); } };
  const disconnect = async () => { userEnd.current = true; stopRetry(); logonR.current = null; if (remote.current || port.current) audit("disconnect", "Disconnect pressed"); if (cfgR.current.autoLog && (remote.current || port.current)) saveLog(); if (remote.current) { const id = remote.current; remote.current = null; writer.current = null; try { await DT.close(id); } catch (e) {} if (term.current) term.current.writeln("\r\n[disconnected]"); setLive(false); return; }
    const p = port.current; writer.current && (() => { try { writer.current.releaseLock(); } catch (e) {} })(); writer.current = null; port.current = null;
    try { if (p && p.reader) await p.reader.cancel(); } catch (e) {} try { p && await p.close(); } catch (e) {} if (p && term.current) term.current.writeln("\r\n[disconnected]"); setLive(false); };
  const cred = s.cred && vault && (vault.items || {})[s.cred];
  // A sign-in question after the password (a one-time code, a token): filled from the vault's one-time code key when the
  // session has one, otherwise asked in the terminal.
  const otpCred = s.otpCred && vault && (vault.items || {})[s.otpCred];
  const onPrompt = async (q) => { const t = term.current, out2 = []; if (q && q.instructions) t.writeln(`\r\n${q.instructions}`);
    for (const p of (q && q.prompts) || []) {
      if (otpCred && vkey && /code|otp|token|verification|one.?time/i.test(p.prompt)) { try { const code = await totp(await C.open(vkey, otpCred)); t.writeln(`${p.prompt.trim()} [one-time code filled in from the vault]`); audit("connect", "one-time code from the vault", "sign-in"); out2.push(code); continue; } catch (e) { t.writeln(`\x1b[31m[the one-time code key couldn't be used: ${(e && e.message) || e}]\x1b[0m`); } }
      const a = await ask(p.prompt.replace(/\s*$/, " "), !p.echo); if (a == null) return null; out2.push(a); }
    return out2; };
  const secret = async () => { if (!cred) return null; if (!vkey) { setNote("Unlock the vault first (Vault)."); return null; } try { return await C.open(vkey, cred); } catch (e) { setNote("That password couldn't be read."); return null; } };
  // A line typed in the terminal before connecting (user name, password): the password is not shown. Ctrl+C stops.
  const ask = (label, hide) => new Promise<string | null>((res) => { const t = term.current; let buf = ""; t.write(label); t.focus();
    askR.current = (d) => { for (const ch of d) {
      if (ch === "\r" || ch === "\n") { askR.current = null; t.write("\r\n"); res(buf); return; }
      if (ch === "\x03") { askR.current = null; t.write("^C\r\n"); res(null); return; }
      if (ch === "\x7f" || ch === "\b") { if (buf) { buf = buf.slice(0, -1); if (!hide) t.write("\b \b"); } continue; }
      if (ch >= " ") { buf += ch; if (!hide) t.write(ch); } } }; });
  // Logon actions (session setting, one per line "wait for => send"): after connecting, wait for each text from the
  // device, then type the answer. {password} types the session's vault password. A step not seen in 30 s stops them.
  const logonR = useRef(null), [files, setFiles] = useState(false);
  // FTP and SFTP sessions: the desktop app opens the file browser in the tab itself (no terminal needed).
  const fileOnly = !!DT && !!(desktop() && desktop().sftp) && (s.proto === "ftp" || s.proto === "sftp");
  const openFiles = async () => { if (files) return setFiles(false); const t = term.current; let user = s.user || "";
    if (!user) { user = await ask(s.proto === "ftp" ? "login as (anonymous for a public server): " : "login as: ", false); if (!user) return; }
    let password = cred ? await secret() : null; if (password == null && !(s.proto === "ftp" && user === "anonymous")) { password = await ask(`${user}@${s.host}'s password: `, true); if (password == null) return; }
    credsR.current = { user, password: password || "", jump: null, passphrase: "" }; t.writeln(`[opening ${s.proto === "ftp" ? "FTP (FTPS when the server has TLS)" : "SFTP"} on ${s.host}…]`); setFiles(true); };
  const startLogon = () => { const steps = parseLogon(s.logon); if (!steps.length) return; logonR.current = { steps, i: 0, buf: "", at: Date.now() }; term.current.writeln(`[logon actions: ${steps.length} step${steps.length > 1 ? "s" : ""}]`); stepLogon(""); };
  const stepLogon = async (text) => { const L = logonR.current; if (!L) return; L.buf = (L.buf + text).slice(-2000);
    while (L.i < L.steps.length) { const st = L.steps[L.i];
      if (Date.now() - L.at > 30000) { logonR.current = null; term.current.writeln(`\r\n\x1b[33m[logon actions stopped: "${st.wait}" was not seen in 30 seconds]\x1b[0m`); return; }
      if (st.wait && !L.buf.toLowerCase().includes(st.wait.toLowerCase())) return;
      L.i++; L.buf = ""; L.at = Date.now(); let say = st.send;
      if (say.includes("{password}")) { const p = await secret(); if (p == null) { logonR.current = null; term.current.writeln("\r\n\x1b[33m[logon actions stopped: no vault password for {password}]\x1b[0m"); return; } say = say.split("{password}").join(p); }
      out(say + EOL[optR.current.eol], st.send.includes("{password}") ? { hidden: st.send.split("{password}").join("[hidden]"), via: "logon action" } : { via: "logon action" }); }
    logonR.current = null; };
  // Auto-reconnect (session setting): when the link drops (not when you press Disconnect or type exit), connect again
  // with the same sign-in after 3, 6, 12, 24 and 48 seconds.
  const credsR = useRef(null), retryR = useRef({ n: 0, timer: null }), userEnd = useRef(false);
  const stopRetry = () => { if (retryR.current.timer) clearTimeout(retryR.current.timer); retryR.current = { n: 0, timer: null }; };
  connR.current = remoteOk ? () => connectRemote() : null;
  useEffect(() => { if (AUTO.has(tk) && remoteOk) { const t = setTimeout(() => { if (!AUTO.delete(tk)) return; connR.current && connR.current(); }, 300); return () => clearTimeout(t); } }, []);
  // One connection attempt at a time (Save & Launch connects by itself; a click on Connect meanwhile is ignored).
  const busyR = useRef(false), [dialing, setDialing] = useState(false);
  const connectRemote = async (again = false) => { if (busyR.current) return; busyR.current = true; setDialing(true); try { return await connectRemote0(again); } finally { busyR.current = false; setDialing(false); } };
  const connectRemote0 = async (again = false) => { if (!DT || live || askR.current || remote.current) return; setErr(""); setKeyChanged(false); const t = term.current, port = +(s.port || PORT[s.proto]);
    userEnd.current = false; if (!again) stopRetry();
    const auth = s.proto === "ssh" ? (s.auth === "key" || s.auth === "agent" || s.auth === "fido" ? s.auth : "password") : "password";
    let user = s.user || "", password = null, jump = null, passphrase = "";
    if (again && credsR.current) ({ user, password, jump, passphrase } = credsR.current);
    else if (s.proto === "ssh") {
      // Jump host (like ssh -J user@bastion:port): its password comes from the vault, or is asked here.
      const jh = parseJump(s.jump); if (s.jump && !jh) { t.writeln("\x1b[31m[The jump host should look like user@bastion or user@bastion:2222.]\x1b[0m"); return; }
      if (jh && auth !== "agent" && auth !== "fido") { let jpw = null; const jc = s.jumpCred && vault && (vault.items || {})[s.jumpCred];
        if (jc) { if (!vkey) { setNote("Unlock the vault first (Vault)."); return; } try { jpw = await C.open(vkey, jc); } catch (e) { setNote("That password couldn't be read."); } }
        if (jpw == null) { jpw = await ask(`${jh.user}@${jh.host}'s password (jump host): `, true); if (jpw == null) return; }
        jump = { ...jh, password: jpw }; } else if (jh) jump = { ...jh, password: "" };
      if (!user) { user = await ask("login as: ", false); if (!user) return; }
      if (auth === "key") { if (!s.keyPath) { t.writeln("\x1b[31m[Choose the key file in the session settings.]\x1b[0m"); return; } if (cred) passphrase = (await secret()) || ""; }
      else if (auth === "password") { if (cred) password = await secret();
        if (password == null) { password = await ask(`${user}@${s.host}'s password: `, true); if (password == null) return; } } }
    t.writeln(`[connecting to ${s.host}:${port}${jump ? ` through ${jump.host}:${jump.port}` : ""}${auth === "key" ? " with the key file" : auth === "agent" ? " with the SSH agent" : auth === "fido" ? " with the security key" : ""}…]`);
    const onEnd = (end) => { if (!remote.current || remote.current !== (end && end.id)) return; audit("disconnect", (end && end.message) || "disconnected"); remote.current = null; writer.current = null; logonR.current = null; setLive(false);
      t.writeln(`\r\n[${(end && end.message) || "disconnected"}]`); if (end && end.code === "hostkey_changed") setKeyChanged(end.host || true); if (cfgR.current.autoLog) saveLog();
      if (end && end.lost && s.reconnect && !userEnd.current) retry(); };
    let r = null;
    for (let tries = 0; ; tries++) {
      r = await DT.open({ proto: s.proto, host: s.host, port, user, password, cols: t.cols, rows: t.rows, oldSsh: s.oldSsh !== false, pqOnly: !!s.pqOnly, x11: !!s.x11, display: s.display || "", auth, keyPath: s.keyPath || "", passphrase, ...(jump ? { jump } : {}) },
        (data) => { stat.current.inB += data.length; if (typeof data !== "string") { if (xferR.current) xferR.current.feed(data); else got(new TextDecoder().decode(data)); return; }
          if (!xferR.current && zseen(data)) return; got(data); }, onEnd, onPrompt);
      if (r && !r.ok && (r.code === "need_passphrase" || r.code === "bad_passphrase") && tries < 3 && !again) {
        if (r.code === "bad_passphrase") t.writeln("\x1b[31m[That passphrase is not right.]\x1b[0m");
        const pp = await ask(`Passphrase for the key ${String(s.keyPath).split(/[\\/]/).pop()}: `, true); if (pp == null) return; passphrase = pp; continue; }
      break; }
    if (!r || !r.ok) { const m = (r && r.message) || "The connection couldn't be opened."; t.writeln(`\x1b[31m[${m}]\x1b[0m`); setErr(m); if (r && r.code === "hostkey_changed") setKeyChanged(r.host || true);
      if (again && r && r.code !== "hostkey_changed") retry(); return; }
    credsR.current = { user, password, jump, passphrase }; retryR.current.n = 0;
    remote.current = r.id; writer.current = { write: async (b) => DT.write(r.id, new TextDecoder().decode(b)), releaseLock() {} };
    stat.current = { ...stat.current, since: Date.now(), adapter: (PROTO[s.proto] || PROTO.ssh)[0] }; setLive(true); DT.resize(r.id, t.cols, t.rows); t.focus(); startLogon();
    audit("connect", `${again ? "reconnected" : "connected"} as ${user || "(no user)"}${auth !== "password" ? ` with the ${auth === "key" ? "key file" : "SSH agent"}` : ""}${jump ? ` through ${jump.host}` : ""}`); };
  const retry = () => { const R = retryR.current; if (R.n >= 5) { term.current.writeln("\x1b[33m[gave up reconnecting after 5 tries; press Connect]\x1b[0m"); stopRetry(); return; }
    const wait = 3000 * 2 ** R.n; R.n++; term.current.writeln(`\x1b[33m[reconnecting in ${wait / 1000} s (try ${R.n} of 5)…]\x1b[0m`);
    R.timer = setTimeout(() => { R.timer = null; if (!userEnd.current) connectRemote(true); }, wait); };
  const trustNewKey = async () => { const k = typeof keyChanged === "string" ? keyChanged : "", i = k.lastIndexOf(":");
    try { if (i > 0) await DT.forgetHost(k.slice(0, i), +k.slice(i + 1)); else await DT.forgetHost(s.host, +(s.port || PORT[s.proto])); } catch (e) {} setKeyChanged(false); term.current.writeln("[the saved key is removed; Connect again to trust the new one]"); };
  const rdpFile = async () => { const txt = `full address:s:${s.host}${s.port && +s.port !== 3389 ? `:${s.port}` : ""}\r\nusername:s:${s.user || ""}\r\nprompt for credentials:i:1\r\nadministrative session:i:1\r\n`, name = `${s.name}.rdp`;
    try { const r = await saveDocAsk(new File([txt], name, { type: "application/x-rdp" }), { tool: "NetConfig" }); if (!r) return setNote(`${name} wasn't saved.`); setNote(`${r.name} is saved; open it to connect.`); } catch (e) { setNote((e && e.message) || "The .rdp file couldn't be made."); } };
  const [, I, col] = PROTO[s.proto] || PROTO.ssh;
  return <div className="h-full flex flex-col mono text-xs" data-term={s.name}>
    <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-[11px]" style={{ background: P.panel, borderBottom: `1px solid ${P.line}` }}>
      <span style={{ color: col }} className="flex items-center gap-1.5"><I className="w-3.5 h-3.5" />{serial ? `Serial Console Cable (${baud} baud)` : `${s.user ? `${s.user}@` : ""}${s.host}:${s.port || PORT[s.proto]} (${(PROTO[s.proto] || PROTO.ssh)[0]})`}{serial && <span className={live ? "text-emerald-400" : "text-slate-500"}>· {live ? "connected" : "not connected"}</span>}</span>
      <span className="flex flex-wrap items-center justify-end gap-1.5" data-sessbar>
        {serial ? <><select aria-label="Baud rate" className="nc2-in h-6 rounded px-1 text-[10px]" value={baud} onChange={(e) => setBaud(+e.target.value)} disabled={live}>{[1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600].map(b => <option key={b} value={b}>{b}</option>)}</select>
          <select aria-label="Data bits" title="Data bits" className="nc2-in h-6 rounded px-1 text-[10px]" value={opt.dbits} disabled={live} onChange={(e) => setOpt({ ...opt, dbits: +e.target.value })}><option value={8}>8 bits</option><option value={7}>7 bits</option></select>
          <select aria-label="Parity" title="Parity" className="nc2-in h-6 rounded px-1 text-[10px]" value={opt.parity} disabled={live} onChange={(e) => setOpt({ ...opt, parity: e.target.value })}><option value="none">No parity</option><option value="even">Even</option><option value="odd">Odd</option></select>
          <select aria-label="Stop bits" title="Stop bits" className="nc2-in h-6 rounded px-1 text-[10px]" value={opt.sbits} disabled={live} onChange={(e) => setOpt({ ...opt, sbits: +e.target.value })}><option value={1}>1 stop</option><option value={2}>2 stop</option></select>
          <select aria-label="Flow control" title="Flow control" className="nc2-in h-6 rounded px-1 text-[10px]" value={opt.flow} disabled={live} onChange={(e) => setOpt({ ...opt, flow: e.target.value })}><option value="none">No flow</option><option value="hardware">RTS/CTS</option></select>
          <select aria-label="Enter sends" title="What the Enter key sends" className="nc2-in h-6 rounded px-1 text-[10px]" value={opt.eol} onChange={(e) => setOpt({ ...opt, eol: e.target.value })}><option value="cr">Enter: CR</option><option value="crlf">Enter: CR+LF</option><option value="lf">Enter: LF</option></select>
          <label className="flex items-center gap-1 text-[10px] text-slate-400" title="Show what you type, for devices that don't echo"><input type="checkbox" aria-label="Local echo" checked={opt.echo} onChange={(e) => setOpt({ ...opt, echo: e.target.checked })} />Echo</label>
          <label className="flex items-center gap-1 text-[10px] text-slate-400" title="Show what the cable sends as hex bytes, and send bytes in hex"><input type="checkbox" aria-label="Hex view" checked={hex} onChange={(e) => setHex(e.target.checked)} />Hex</label>
          {!live ? <button type="button" data-connect onClick={connect} className="px-2 py-0.5 rounded text-[10px] text-white bg-amber-600 hover:bg-amber-500 flex items-center gap-1"><Usb className="w-3 h-3" />Connect USB Hardware</button> : <button type="button" onClick={disconnect} className="px-2 py-0.5 rounded text-[10px] bg-slate-700 flex items-center gap-1"><Unplug className="w-3 h-3" />Disconnect</button>}
          {!live && !DT && <button type="button" data-console onClick={() => getConsole(s.name, baud, setNote)} title="Connect the console cable" className="px-2 py-0.5 rounded text-[10px] text-white bg-emerald-700 hover:bg-emerald-600 flex items-center gap-1"><Download className="w-3 h-3" />Terminal app</button>}
          {cred && <button type="button" disabled={!live} onClick={async () => { const p = await secret(); if (p && writer.current) out(p + "\r", { hidden: "[hidden: the vault password]", via: "Type password" }); }} className="px-2 py-0.5 rounded text-[10px] bg-slate-700 flex items-center gap-1 disabled:opacity-50"><KeyRound className="w-3 h-3" />Type password</button>}
          <button type="button" data-brk disabled={!live} onClick={brk} title="Send a break (ROMMON, password recovery)" className="px-2 py-0.5 rounded text-[10px] bg-slate-700 disabled:opacity-50">Break</button>
          <button type="button" data-clear onClick={() => { term.current && term.current.clear(); }} className="px-2 py-0.5 rounded text-[10px] bg-slate-700">Clear</button>
          {xferBar}{macroBar}<button type="button" data-find onClick={() => setFind(f => f == null ? "" : null)} className="px-2 py-0.5 rounded text-[10px] bg-slate-700">Find</button>
          <button type="button" data-log onClick={saveLog} title="Download everything the device sent" className="px-2 py-0.5 rounded text-[10px] bg-slate-700">Save log</button>
          <button type="button" aria-label="Smaller text" onClick={() => setFont(f => Math.max(9, f - 1))} className="px-1.5 py-0.5 rounded text-[10px] bg-slate-700">A−</button><button type="button" aria-label="Larger text" onClick={() => setFont(f => Math.min(28, f + 1))} className="px-1.5 py-0.5 rounded text-[10px] bg-slate-700">A+</button></>
        : <>{fileOnly && <button type="button" data-connect data-openfiles onClick={openFiles} className="px-2 py-0.5 rounded text-[10px] text-white bg-emerald-600 hover:bg-emerald-500 flex items-center gap-1"><Folder className="w-3 h-3" />{files ? "Close the files" : "Open the files"}</button>}
          {remoteOk && <>{dialing && !live ? <span className="px-2 py-0.5 text-[10px] text-emerald-300" data-dialing>Connecting…</span> : !live ? <button type="button" data-connect onClick={() => connectRemote()} className="px-2 py-0.5 rounded text-[10px] text-white bg-emerald-600 hover:bg-emerald-500 flex items-center gap-1"><Plug className="w-3 h-3" />Connect</button> : <button type="button" onClick={disconnect} className="px-2 py-0.5 rounded text-[10px] bg-slate-700 flex items-center gap-1"><Unplug className="w-3 h-3" />Disconnect</button>}
          {s.proto === "ssh" && desktop() && desktop().sftp && <button type="button" data-files disabled={!live && !files} onClick={() => setFiles(f => !f)} title="Browse, download and upload files on the device (SFTP)" className={`px-2 py-0.5 rounded text-[10px] flex items-center gap-1 disabled:opacity-50 ${files ? "bg-blue-600 text-white" : "bg-slate-700"}`}><Folder className="w-3 h-3" />Files</button>}
          {keyChanged && <button type="button" onClick={trustNewKey} title="The device's SSH key is not the one saved before. Only trust it if you know the device was replaced or reset." className="px-2 py-0.5 rounded text-[10px] text-white bg-red-700 hover:bg-red-600">Trust the new key</button>}
          {cred && <button type="button" disabled={!live} onClick={async () => { const p = await secret(); if (p && writer.current) out(p + "\r", { hidden: "[hidden: the vault password]", via: "Type password" }); }} className="px-2 py-0.5 rounded text-[10px] bg-slate-700 flex items-center gap-1 disabled:opacity-50"><KeyRound className="w-3 h-3" />Type password</button>}
          <button type="button" onClick={() => { term.current && term.current.clear(); }} className="px-2 py-0.5 rounded text-[10px] bg-slate-700">Clear</button>
          {xferBar}{macroBar}<button type="button" data-find onClick={() => setFind(f => f == null ? "" : null)} className="px-2 py-0.5 rounded text-[10px] bg-slate-700">Find</button>
          <button type="button" data-log onClick={saveLog} title="Download everything the device sent" className="px-2 py-0.5 rounded text-[10px] bg-slate-700">Save log</button>
          <button type="button" aria-label="Smaller text" onClick={() => setFont(f => Math.max(9, f - 1))} className="px-1.5 py-0.5 rounded text-[10px] bg-slate-700">A−</button><button type="button" aria-label="Larger text" onClick={() => setFont(f => Math.min(28, f + 1))} className="px-1.5 py-0.5 rounded text-[10px] bg-slate-700">A+</button></>}
          {s.proto === "rdp" && desktop() && desktop().rdp && <button type="button" data-connect data-rdpopen onClick={async () => { const r = await desktop().rdp.open({ host: s.host, port: +(s.port || 3389), user: s.user || "", session: s.name }); if (r && r.ok) { setNote(`Remote Desktop to ${s.host} is open in ${r.client}.`); term.current && term.current.writeln(`[Remote Desktop opened in ${r.client}]`); } else setErr((r && r.message) || "Remote Desktop couldn't be opened."); }} className="px-2 py-0.5 rounded text-[10px] text-white bg-emerald-600 hover:bg-emerald-500 flex items-center gap-1"><Monitor className="w-3 h-3" />Open Remote Desktop</button>}
          {s.proto === "rdp" && <button type="button" onClick={rdpFile} className="px-2 py-0.5 rounded text-[10px] text-white bg-blue-600 flex items-center gap-1"><Download className="w-3 h-3" />.rdp file</button>}
          {urlOf(s) && <a data-openapp href={urlOf(s)} target="_blank" rel="noopener noreferrer" title={`Opens ${urlOf(s)} in the program this computer uses for ${(PROTO[s.proto] || PROTO.ssh)[0]} (Terminal, PuTTY, FileZilla, WinSCP…)`} className="px-2 py-0.5 rounded text-[10px] text-white bg-emerald-700 hover:bg-emerald-600 flex items-center gap-1"><Plug className="w-3 h-3" />Open in my terminal app</a>}
          <button type="button" onClick={() => { navigator.clipboard && navigator.clipboard.writeText(cmd); setNote("The command is copied."); }} className="px-2 py-0.5 rounded text-[10px] bg-slate-700 flex items-center gap-1"><Copy className="w-3 h-3" />Copy command</button>
          {cred && <button type="button" onClick={async () => { const p = await secret(); if (p) { navigator.clipboard && navigator.clipboard.writeText(p); setNote("The password is copied. Paste it when asked."); } }} className="px-2 py-0.5 rounded text-[10px] bg-slate-700 flex items-center gap-1"><KeyRound className="w-3 h-3" />Copy password</button>}
          <span className="text-slate-500">xterm-256color</span></>}</span>
      {err && <span role="alert" className="w-full text-[11px] font-semibold text-red-400">{err}</span>}
    </div>
    {find != null && <div className="shrink-0 flex items-center gap-2 px-3 py-1 text-[11px]" style={{ background: P.panel, borderBottom: `1px solid ${P.line}` }} data-findbar>
      <input autoFocus aria-label="Find in the scrollback" className="nc2-in rounded px-2 py-0.5 w-56" value={find} placeholder="Find in everything above" onChange={(e) => setFind(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setFind(null); return; } if (e.key === "Enter") { const t = term.current, r = findInTerm(t, find, findRow.current < 0 ? t.buffer.active.length : findRow.current, !e.shiftKey); findRow.current = r; if (r < 0) setNote(`"${find}" isn't in this session.`); } }} />
      <span className="text-slate-500">Enter: earlier · Shift+Enter: later</span><button type="button" aria-label="Close find" onClick={() => setFind(null)} className="ml-auto text-slate-400 hover:text-white"><X className="w-3 h-3" /></button></div>}
    {pend && <div role="alertdialog" aria-label="Paste" data-pastebar className="shrink-0 flex flex-wrap items-center gap-2 px-3 py-1.5 text-[11px]" style={{ background: "#3a2c12", borderBottom: "1px solid #6b4f1a", color: "#ffd48a" }}>
      <b>Paste {pend.lines.length} line{pend.lines.length === 1 ? "" : "s"} into {s.name}?</b>{pend.why && <span className="text-red-300 font-semibold">{pend.why}</span>}
      <span className="truncate max-w-[40%] opacity-80">{pend.lines[0]}{pend.lines.length > 1 ? " …" : ""}</span>
      <span className="ml-auto flex gap-1.5"><button type="button" data-pasteslow onClick={() => pasteNow(true)} className="px-2 py-0.5 rounded bg-amber-500 text-black font-semibold">Paste line by line</button>
        <button type="button" data-pasteall onClick={() => pasteNow(false)} className="px-2 py-0.5 rounded bg-slate-700 text-slate-100">Paste all at once</button><button type="button" onClick={() => setPend(null)} className="px-2 py-0.5 rounded bg-slate-700 text-slate-100">Cancel</button></span></div>}
    {xferLine}
    {serial && hex && <div className="flex items-center gap-2 px-2 py-1 text-[11px] bg-slate-800"><span className="text-cyan-300">Hex view: what the cable sends is shown as bytes.</span>
      <input aria-label="Send hex bytes" className="nc2-in h-6 rounded px-1 mono w-56" value={hexIn} placeholder="Send bytes: 1b 5b 41" onChange={(e) => setHexIn(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") sendHex(); }} />
      <button type="button" data-sendhex disabled={!live} onClick={sendHex} className="px-2 py-0.5 rounded bg-slate-700 disabled:opacity-50">Send</button></div>}
    <div className="flex-1 min-h-[300px] flex min-w-0"><div ref={box} className="flex-1 min-w-0 p-1" style={{ background: P.term }} />
      {files && <Files key={s.id} name={s.name} setNote={setNote} onClose={() => setFiles(false)} open={() => { const c = credsR.current || {}; return desktop().sftp.open({ session: s.name, host: s.host, port: +(s.port || PORT[s.proto] || 22), user: c.user || s.user, ...(s.proto === "ftp" ? { proto: "ftp" } : {}),
        password: c.password, passphrase: c.passphrase, auth: s.auth || "password", keyPath: s.keyPath || "", oldSsh: s.oldSsh !== false, pqOnly: !!s.pqOnly, ...(c.jump ? { jump: c.jump } : {}) }); }} />}</div>
    {(serial || remoteOk) && <div data-tstatus className="shrink-0 flex flex-wrap gap-4 px-3 py-1 text-[11px] text-slate-400" style={{ background: P.panel, borderTop: `1px solid ${P.line}` }}>
      <span className={live ? "text-emerald-400" : ""}>{live ? (serial ? `Connected · ${baud} ${opt.dbits}${opt.parity[0].toUpperCase()}${opt.sbits}${opt.flow === "hardware" ? " RTS/CTS" : ""}` : `Connected · ${(PROTO[s.proto] || PROTO.ssh)[0]} ${s.host}`) : "Not connected"}</span>
      <span>{live ? hms(Math.floor((Date.now() - stat.current.since) / 1000)) : "00:00:00"}</span><span>{fmtB(stat.current.inB)} in · {fmtB(stat.current.outB)} out</span>{live && <span>{stat.current.adapter}</span>}
      <span className="ml-auto">Select to copy · right-click or Ctrl+Shift+V to paste</span></div>}
  </div>;
}


// ---------- TFTP/FTP: the firmware library and upgrade commands ----------
function Tftp({ firmware, cfg, saveCfg, setNote, sendTo, svc = "tftp" }) {
  const [vendor, setVendor] = useState("ios"), [file, setFile] = useState(""), [out, setOut] = useState("// Choose a vendor and a firmware file, then Generate Upgrade Script for the copy-paste commands.");
  const add = async (f) => { if (!f) return; const model = (/^c9[0-9]{3}|cat9k/i.test(f.name) ? "Cisco Catalyst 9000" : /^c2960|c3850/i.test(f.name) ? "Cisco Catalyst" : /junos|jinstall/i.test(f.name) ? "Juniper EX/SRX" : /\.swi$/i.test(f.name) ? "Aruba CX" : /\.npk$/i.test(f.name) ? "MikroTik" : /^fgt|\.out$/i.test(f.name) ? "FortiGate" : "");
    await put(COL.firmware, newId(), { name: f.name, size: f.size, model, by: me(), at: new Date().toISOString() }, `NetConfig firmware ${f.name}`); setFile(f.name); setNote(`${f.name} is listed. Copy the file into your TFTP server's folder (${cfg.root}).`); };
  const fmt = (n) => n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.round(n / 1e3)} KB`;
  const gen = () => setOut(C.generate(vendor, "upgrade", { tftp: cfg.tftp || "10.99.0.5", file: file || (firmware[0] || {}).name || "image.bin" }));
  // In the desktop app the TFTP server above has the real address, port and folder, so the old "Your TFTP server" card
  // and firmware list are not shown (test, 6 Dec 2026: they said "Port 69, no files" beside a server on 6969 with files),
  // and the upgrade script shows only on the TFTP tab.
  const D = desktopNet(), [tab, setTab] = useState(svc);
  return <>
    {D && <div className="mb-4"><Tftpd cfg={cfg} saveCfg={saveCfg} setNote={setNote} start={svc} sendTo={sendTo} onTab={setTab} /></div>}
    {D && tab !== "tftp" ? null : <>
    {!D && <div className="grid gap-4 md:grid-cols-3">
      <div className="rounded p-4 space-y-3 border border-slate-700" style={{ background: P.bg }} id="ncfTftpServer">
        <div className="flex items-center justify-between"><span className="font-bold text-slate-200">Your TFTP server</span><span className={`px-2 py-0.5 rounded text-[10px] ${cfg.tftp ? "bg-emerald-900 text-emerald-300" : "bg-amber-900 text-amber-300"}`}>{cfg.tftp ? "SET" : "NOT SET"}</span></div>
        <p className="text-[11px] text-slate-400">{desktopNet() ? "The address the commands below use. Starting the TFTP server on this computer (above) fills it in, or type another server's address." : "A web page can't run a TFTP server. Run one on a computer in the management VLAN (Windows: Tftpd64; Linux: tftpd-hpa) and put its address here; the commands below use it."}</p>
        <label className="block space-y-1 text-[11px]"><span className="text-slate-400">Server IP</span><input id="ncfTftpIp" className={inp} value={cfg.tftp} placeholder="10.99.0.5" onChange={(e) => saveCfg({ ...cfg, tftp: e.target.value.trim() })} /></label>
        <label className="block space-y-1 text-[11px]"><span className="text-slate-400">Root folder</span><input className={inp} value={cfg.root} onChange={(e) => saveCfg({ ...cfg, root: e.target.value })} /></label>
        <p className="text-[11px] text-slate-400">Port: <span className="mono text-slate-200">69 (UDP)</span></p></div>
      <div className="md:col-span-2 rounded p-4 space-y-3 flex flex-col border border-slate-700" style={{ background: P.bg }}>
        <div className="flex justify-between items-center"><h4 className="font-bold text-slate-200">Firmware & Config Images</h4><label className="px-3 py-1 rounded cursor-pointer text-[11px] text-white bg-blue-600 hover:bg-blue-500 flex items-center gap-1"><Upload className="w-3 h-3" />Add Firmware File<input type="file" hidden onChange={(e) => add(e.target.files[0])} /></label></div>
        <div className="flex-1 overflow-y-auto border border-slate-700 rounded p-2 mono text-[11px]"><table className="w-full" id="ncfFirmware"><thead><tr className="text-slate-400"><th>Filename</th><th>Size</th><th>Switch Model</th><th>Action</th></tr></thead>
          <tbody>{!firmware.length && <tr><td colSpan={4} className="text-slate-500">No files listed yet. Add Firmware File records a file you keep on the TFTP server (only its name and size are kept here).</td></tr>}
            {firmware.map(f => <tr key={f.id}><td className="text-blue-400">{f.name}</td><td>{fmt(f.size)}</td><td>{f.model}</td><td className="whitespace-nowrap"><button type="button" className="text-cyan-400 hover:underline" onClick={() => { setFile(f.name); setOut(C.generate(vendor, "upgrade", { tftp: cfg.tftp || "10.99.0.5", file: f.name })); }}>Use</button> · <button type="button" className="text-slate-400 hover:text-red-400" onClick={() => del(COL.firmware, f.id, `NetConfig firmware ${f.name}`)}>Remove</button></td></tr>)}</tbody></table></div></div>
    </div>}
    <div className="rounded p-4 space-y-2 border border-slate-700" style={{ background: P.bg }}><h4 className="font-bold text-slate-200">Switch Upgrade Command Generator</h4>
      <div className="flex gap-2">{D && <input aria-label="Firmware file" className="nc2-in rounded px-3 py-1 mono w-64" value={file} placeholder="Firmware file, e.g. cat9k_iosxe.17.12.04.SPA.bin" onChange={(e) => setFile(e.target.value.trim())} />}<select id="ncfUpVendor" className="nc2-in rounded px-3 py-1 mono flex-1" value={vendor} onChange={(e) => setVendor(e.target.value)}>{Object.entries(C.VENDORS).filter(([k]) => !C.APP_VENDORS.includes(k)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <button type="button" id="ncfUpGo" onClick={gen} className="px-4 py-1 rounded text-white font-medium bg-emerald-600 hover:bg-emerald-500">Generate Upgrade Script</button></div>
      <pre id="ncfUpOut" className="rounded p-3 mono text-[11px] text-emerald-400 h-28 overflow-y-auto border border-slate-700" style={{ background: P.bg }}>{out}</pre>
      <div className="flex justify-end gap-2"><button type="button" className={btn} onClick={() => { navigator.clipboard && navigator.clipboard.writeText(out); setNote("The upgrade script is copied."); }}><Copy className="w-3.5 h-3.5" />Copy CLI</button><button type="button" className={pri} onClick={() => sendTo(out.split("\n").filter(l => !/^[!#]/.test(l.trim())).join("\n"))}><TerminalSquare className="w-3.5 h-3.5" />Send to Console</button></div></div>
    </>}
  </>;
}

// ---------- Tunneling (SSH port forwarding), a tab of its own since the tools redesign ----------
// The SFTP file browser beside an SSH terminal (desktop app): it signs in like the terminal did, on its own connection.
function Files({ name, open, onClose, setNote }) {
  const F = desktop().sftp, [id, setId] = useState(null), [dir, setDir] = useState(""), [items, setItems] = useState([]), [err, setErr] = useState(""), [busy, setBusy] = useState("Connecting…"), [prog, setProg] = useState(null), [sel, setSel] = useState(null);
  const idR = useRef(null);
  const go = async (to, fid = idR.current) => { setErr(""); setBusy("Reading…"); const r = await F.list(fid, to); setBusy("");
    if (!r.ok) return setErr(r.message); setDir(r.path); setItems(r.items); setSel(null); };
  useEffect(() => { let gone = false; (async () => { const r = await open(); if (gone) { if (r.ok) F.close(r.id); return; } if (!r.ok) { setBusy(""); return setErr(r.message || "SFTP couldn't open."); }
      idR.current = r.id; setId(r.id); go(r.home, r.id); })();
    const off = F.onEvent((ev) => { if (ev.id !== idR.current) return; if (ev.kind === "progress") setProg(ev); if (ev.kind === "end") { setErr(`The file connection ended: ${ev.message}`); setId(null); } });
    return () => { gone = true; off(); if (idR.current) F.close(idR.current); }; }, []);
  const join = (a, b) => (a.endsWith("/") ? a : a + "/") + b, up = () => go(dir.replace(/\/[^/]+\/?$/, "") || "/");
  const act = async (label, f) => { setErr(""); setBusy(label); try { const r = await f(); if (r && !r.ok && !r.cancelled) setErr(r.message); return r; } finally { setBusy(""); setProg(null); } };
  const download = (it) => act(`Downloading ${it.name}…`, async () => { const r = await F.download(id, join(dir, it.name)); if (r.ok) setNote(`${it.name} is saved: ${r.saved}`); return r; });
  const upload = () => act("Uploading…", async () => { const r = await F.upload(id, dir); if (r.ok) { setNote(`${r.sent.length} file${r.sent.length === 1 ? "" : "s"} sent to ${dir}.`); go(dir); } return r; });
  const [ask, setAsk] = useState(null), mkdir = () => setAsk({ kind: "mkdir", v: "" });
  const doAsk = async () => { const a = ask; setAsk(null); const v = String(a.v || "").trim(); if (!v || /[/\\]/.test(v)) return setErr("Type a name without / or \\.");
    if (a.kind === "mkdir") { const r = await act("Making the folder…", () => F.mkdir(id, join(dir, v))); if (r && r.ok) go(dir); }
    if (a.kind === "rename") { const r = await act("Renaming…", () => F.rename(id, join(dir, a.it.name), join(dir, v))); if (r && r.ok) go(dir); } };
  const remove = async (it) => { if (!window.confirm || !window.confirm(`Delete ${it.name} on the device?`)) return; const r = await act("Deleting…", () => F.remove(id, join(dir, it.name), it.dir)); if (r && r.ok) go(dir); };
  const size = (n) => n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n > 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`;
  return <div id="ncfFiles" className="w-80 shrink-0 flex flex-col text-[11px]" style={{ background: P.panel, borderLeft: `1px solid ${P.line}` }}>
    <div className="flex items-center gap-1 px-2 py-1" style={{ borderBottom: `1px solid ${P.line}` }}><Folder className="w-3.5 h-3.5 text-blue-400" /><b className="truncate">Files on {name}</b>
      <button type="button" aria-label="Close files" onClick={onClose} className="ml-auto text-slate-400 hover:text-white"><X className="w-3 h-3" /></button></div>
    <div className="flex items-center gap-1 px-2 py-1"><button type="button" aria-label="Up one folder" disabled={!id || dir === "/"} onClick={up} className="px-1.5 rounded bg-slate-700 disabled:opacity-40">↑</button>
      <input aria-label="Folder on the device" className="nc2-in rounded px-1.5 py-0.5 flex-1 min-w-0" value={dir} onChange={(e) => setDir(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") go(dir); }} />
      <button type="button" aria-label="Refresh" disabled={!id} onClick={() => go(dir)} className="px-1.5 rounded bg-slate-700 disabled:opacity-40">⟳</button></div>
    <div className="flex flex-wrap gap-1 px-2 pb-1"><button type="button" data-upload disabled={!id || !!busy} onClick={upload} className="px-2 py-0.5 rounded bg-blue-600 text-white disabled:opacity-40">Upload</button>
      <button type="button" data-mkdir disabled={!id || !!busy} onClick={mkdir} className="px-2 py-0.5 rounded bg-slate-700 disabled:opacity-40">New folder</button>
      <button type="button" data-download disabled={!sel || sel.dir || !!busy} onClick={() => download(sel)} className="px-2 py-0.5 rounded bg-slate-700 disabled:opacity-40">Download</button>
      <button type="button" data-rename disabled={!sel || !!busy} onClick={() => setAsk({ kind: "rename", it: sel, v: sel.name })} className="px-2 py-0.5 rounded bg-slate-700 disabled:opacity-40">Rename</button>
      <button type="button" data-delete disabled={!sel || !!busy} onClick={() => remove(sel)} className="px-2 py-0.5 rounded bg-slate-700 text-red-300 disabled:opacity-40">Delete</button></div>
    {ask && <div className="flex gap-1 px-2 pb-1"><input autoFocus aria-label={ask.kind === "mkdir" ? "New folder name" : "New name"} className="nc2-in rounded px-1.5 py-0.5 flex-1" value={ask.v} onChange={(e) => setAsk({ ...ask, v: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") doAsk(); if (e.key === "Escape") setAsk(null); }} />
      <button type="button" data-askok onClick={doAsk} className="px-2 rounded bg-blue-600 text-white">OK</button></div>}
    {(busy || prog) && <div className="px-2 pb-1 text-amber-300">{prog && prog.total ? `${prog.name}: ${Math.round(100 * prog.got / prog.total)}% of ${size(prog.total)}` : busy}</div>}
    {err && <div role="alert" className="px-2 pb-1 font-semibold text-red-400">{err}</div>}
    <div className="flex-1 overflow-y-auto"><table className="w-full"><tbody>{items.map(it => <tr key={it.name} data-file={it.name} onClick={() => setSel(it)} onDoubleClick={() => it.dir ? go(join(dir, it.name)) : download(it)}
      className={`cursor-pointer ${sel && sel.name === it.name ? "bg-blue-900/60" : "hover:bg-slate-700/50"}`}><td className="px-2 py-0.5 truncate max-w-[11rem]">{it.dir ? "📁 " : ""}{it.name}</td><td className="px-2 text-right text-slate-400 whitespace-nowrap">{it.dir ? "" : size(it.size)}</td></tr>)}</tbody></table>
      {id && !items.length && !busy && !err && <p className="px-2 py-2 text-slate-500">This folder is empty.</p>}</div>
    <p className="px-2 py-1 text-slate-500" style={{ borderTop: `1px solid ${P.line}` }}>Double-click a folder to open it, or a file to download it.</p></div>;
}

function Tunnel({ setNote, vault, vkey }) {
  const [tn, setTn] = useState({ type: "L", lport: "8080", rhost: "10.99.0.11", target: "", rport: "443", user: "admin", jump: "", auth: "password", keyPath: "", cred: "", pw: "", jpw: "" });
  const sv = parseJump(`${tn.user || "x"}@${tn.rhost}`) || { host: tn.rhost, port: 22 }, at = `${tn.user}@${sv.host}${sv.port !== 22 ? ` -p ${sv.port}` : ""}`;
  const tunnel = tn.type === "D" ? `ssh -N -D ${tn.lport}${tn.jump ? ` -J ${tn.jump}` : ""} ${at}` : `ssh -N -${tn.type} ${tn.lport}:${tn.type === "L" ? `${tn.target || sv.host}:${tn.rport}` : `localhost:${tn.rport}`}${tn.jump ? ` -J ${tn.jump}` : ""} ${at}`;
  // Run inside the app (desktop only): the tunnels keep running whichever screen is open, until Stop or NetConfig closes.
  const D = desktop(), TU = D && D.tunnels, [runs, setRuns] = useState([]), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const refresh = async () => { if (TU) setRuns(await TU.list()); };
  useEffect(() => { if (!TU) return; refresh(); const off = TU.onEvent((ev) => { if (ev.kind === "end" && ev.message && ev.message !== "stopped") setNote(`A tunnel stopped: ${ev.message}`); if (ev.kind === "error") setNote(ev.message); refresh(); });
    const t = setInterval(refresh, 3000); return () => { off(); clearInterval(t); }; }, []);
  const vaultPw = async (id) => { const c = id && vault && (vault.items || {})[id]; if (!c) return null; if (!vkey) { setErr("Unlock the vault first (Vault)."); return undefined; } try { return await C.open(vkey, c); } catch (e) { setErr("That password couldn't be read."); return undefined; } };
  const start = async () => { setErr(""); setBusy(true);
    try { let password = "", passphrase = ""; const v = await vaultPw(tn.cred); if (v === undefined) return;
      if (tn.auth === "password") password = v ?? tn.pw; else if (tn.auth === "key") passphrase = v ?? tn.pw;
      const jh = tn.jump ? parseJump(tn.jump) : null; if (tn.jump && !jh) return setErr("The jump host should look like user@bastion or user@bastion:2222.");
      const r = await TU.start({ type: tn.type, lport: +tn.lport, target: tn.target || sv.host, tport: +tn.rport, host: sv.host, port: sv.port, user: tn.user, password, passphrase, auth: tn.auth, keyPath: tn.keyPath, ...(jh ? { jump: { ...jh, password: tn.jpw } } : {}) });
      if (!r.ok) return setErr(r.code === "need_passphrase" ? "This key file has a passphrase: type it in Password / passphrase." : r.message || "The tunnel couldn't start.");
      setTn({ ...tn, pw: "", jpw: "" }); setNote(tn.type === "L" ? `Tunnel on: localhost:${tn.lport} reaches ${tn.target || sv.host}:${tn.rport}.` : tn.type === "D" ? `SOCKS proxy on localhost:${tn.lport}.` : `Tunnel on: the server's port ${tn.lport} reaches this computer's port ${tn.rport}.`); refresh(); }
    finally { setBusy(false); } };
  const kb = (n) => n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`;
  const T = (k, l, ph = "") => <label className="space-y-1"><span className="text-slate-400">{l}</span><input aria-label={l} className={inp} value={tn[k]} placeholder={ph} onChange={(e) => setTn({ ...tn, [k]: e.target.value })} /></label>;
  return <div id="ncfTunnelTool" className="text-xs space-y-3">
    <div className="rounded p-3 space-y-3 border border-slate-700" style={{ background: P.bg }}><h4 className="font-bold text-slate-200">Port Forwarding Tunnels (-L / -R / -D)</h4>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-[11px]">
        <label className="space-y-1"><span className="text-slate-400">Type</span><select aria-label="Tunnel type" className={inp} value={tn.type} onChange={(e) => setTn({ ...tn, type: e.target.value })}><option value="L">Local (-L): reach a device's port from your computer</option><option value="R">Remote (-R): the server reaches your computer</option><option value="D">Dynamic (-D): SOCKS proxy</option></select></label>
        {T("lport", tn.type === "R" ? "Port on the SSH server" : "Local port")}
        {T("rhost", "Through SSH server", "10.99.0.11 or host:2222")}
        {T("user", "SSH user")}
        {tn.type === "L" && T("target", "Target host (as seen from the server)", "the SSH server itself")}
        {tn.type !== "D" && T("rport", tn.type === "R" ? "Port on this computer" : "Target port")}
        {T("jump", "Jump host (optional)", "user@bastion")}</div>
      <pre id="ncfTunnel" className="rounded p-3 mono text-[11px] text-emerald-400 border border-slate-700" style={{ background: P.panel }}>{tunnel}</pre>
      <p className="text-[11px] text-slate-400">While it runs, {tn.type === "L" ? `localhost:${tn.lport} reaches ${tn.target || sv.host}:${tn.rport}` : tn.type === "D" ? `set your browser's SOCKS proxy to localhost:${tn.lport}` : `${sv.host} reaches your computer's port ${tn.rport} on its port ${tn.lport}`}.</p>
      <button type="button" className={btn} onClick={() => { navigator.clipboard && navigator.clipboard.writeText(tunnel); setNote("The tunnel command is copied."); }}><Copy className="w-3.5 h-3.5" />Copy command</button></div>
    {TU && <div className="rounded p-3 space-y-3 border border-slate-700" id="ncfTunnelRun" style={{ background: P.bg }}><h4 className="font-bold text-slate-200">Run it in NetConfig</h4>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-[11px]">
        <label className="space-y-1"><span className="text-slate-400">Sign in with</span><select aria-label="Tunnel sign in" className={inp} value={tn.auth} onChange={(e) => setTn({ ...tn, auth: e.target.value })}><option value="password">Password</option><option value="key">Key file</option><option value="agent">SSH agent</option><option value="fido">Security key (FIDO2)</option></select></label>
        {tn.auth === "key" && <label className="space-y-1"><span className="text-slate-400">Private key file</span><span className="flex gap-1"><input aria-label="Tunnel key file" className={inp} value={tn.keyPath} onChange={(e) => setTn({ ...tn, keyPath: e.target.value })} /><button type="button" className={btn} onClick={async () => { const r = await D.term.pickKey(); if (r && r.ok) setTn({ ...tn, keyPath: r.path }); else if (r) setErr(r.message); }}>…</button></span></label>}
        {tn.auth !== "agent" && <label className="space-y-1"><span className="text-slate-400">{tn.auth === "key" ? "Passphrase from the vault" : "Password from the vault"}</span><select aria-label="Tunnel vault password" className={inp} value={tn.cred} onChange={(e) => setTn({ ...tn, cred: e.target.value })}><option value="">Type it here</option>{Object.entries((vault && vault.items) || {}).map(([id, c]: any) => <option key={id} value={id}>{c.label}{c.user ? ` (${c.user})` : ""}</option>)}</select></label>}
        {tn.auth !== "agent" && !tn.cred && <label className="space-y-1"><span className="text-slate-400">{tn.auth === "key" ? "Passphrase (if the key has one)" : "Password"}</span><input aria-label="Tunnel password" type="password" className={inp} value={tn.pw} autoComplete="off" onChange={(e) => setTn({ ...tn, pw: e.target.value })} /></label>}
        {tn.jump && tn.auth !== "agent" && <label className="space-y-1"><span className="text-slate-400">Jump host password</span><input aria-label="Tunnel jump password" type="password" className={inp} value={tn.jpw} autoComplete="off" onChange={(e) => setTn({ ...tn, jpw: e.target.value })} /></label>}</div>
      {err && <p role="alert" className="font-semibold text-red-400">{err}</p>}
      <button type="button" id="ncfTunnelStart" className={pri} disabled={busy} onClick={start}><Plug className="w-3.5 h-3.5" />{busy ? "Starting…" : "Start tunnel"}</button>
      {runs.length > 0 && <table className="w-full mono text-[11px]" id="ncfTunnels"><thead><tr className="text-slate-400 text-left"><th>Type</th><th>Port</th><th>Reaches</th><th>Through</th><th>Connections</th><th>Data</th><th></th></tr></thead>
        <tbody>{runs.map(r => <tr key={r.id}><td>-{r.type}</td><td>{r.lport}</td><td>{r.type === "D" ? "any (SOCKS)" : r.type === "L" ? `${r.target}:${r.tport}` : `this computer :${r.tport}`}</td><td>{r.via}</td><td>{r.conns}</td><td>{kb(r.bytes)}</td>
          <td><button type="button" data-tunstop={r.id} className="underline" onClick={async () => { await TU.stop(r.id); refresh(); }}>Stop</button></td></tr>)}</tbody></table>}
      <p className="text-[11px] text-slate-500">Tunnels keep running whichever screen is open, until you press Stop or close NetConfig. Local ports listen on this computer only (127.0.0.1).</p></div>}
  </div>;
}

function SettingsBox({ cfg, saveCfg }) {
  const [lang, setL] = useState(getLang());
  return <div className="space-y-3" id="ncfSettings">
    {/* The screen language (owner, 6 Dec 2026). Its heading stays in English, so it can be found in any language. */}
    <label className="block space-y-1" data-notx><span className="text-slate-400">Select System Language</span><select id="ncfLang" className={inp} value={lang} onChange={(e) => { setL(e.target.value); setLang(e.target.value); }}>{LANGS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
    <label className="block space-y-1"><span className="text-slate-400">Terminal font size</span><input type="number" min={9} max={24} className={inp} value={cfg.fontSize} onChange={(e) => saveCfg({ ...cfg, fontSize: Math.max(9, Math.min(24, +e.target.value || 13)) })} /></label>
    <label className="block space-y-1"><span className="text-slate-400">Default console baud rate</span><select className={inp} value={cfg.baud} onChange={(e) => saveCfg({ ...cfg, baud: +e.target.value })}>{[9600, 19200, 38400, 57600, 115200].map(b => <option key={b} value={b}>{b}{b === 9600 ? " (Cisco, Aruba, Juniper)" : b === 115200 ? " (MikroTik, many FortiGates)" : ""}</option>)}</select></label>
    <label className="flex items-center gap-2"><input type="checkbox" id="ncfSetHl" checked={cfg.hl !== false} onChange={(e) => saveCfg({ ...cfg, hl: e.target.checked })} /><span>Colour words in device output: <span className="text-red-400">down, err-disabled, errors</span>, <span className="text-emerald-400">up</span>, <span className="text-cyan-400">IP addresses</span></span></label>
    <label className="flex items-center gap-2"><input type="checkbox" id="ncfSetTimes" checked={cfg.logTimes !== false} onChange={(e) => saveCfg({ ...cfg, logTimes: e.target.checked })} /><span>Put the time on each line of a saved log</span></label>
    <label className="flex items-center gap-2"><input type="checkbox" id="ncfSetAuto" checked={!!cfg.autoLog} onChange={(e) => saveCfg({ ...cfg, autoLog: e.target.checked })} /><span>Save the log by itself when a session disconnects or its tab closes</span></label>
    <label className="block space-y-1"><span className="text-slate-400">Line by line paste: wait between lines (ms)</span><input type="number" min={20} max={5000} className={inp} value={cfg.pasteDelay || 200} onChange={(e) => saveCfg({ ...cfg, pasteDelay: Math.max(20, Math.min(5000, +e.target.value || 200)) })} /></label>
    <p className="text-slate-500">Kept on this computer. New terminal tabs use them.</p>
    <AiKeySettings />
    <DataAndUpdates /></div>;
}
function Help() {
  return <div className="space-y-3 leading-relaxed" id="ncfHelp">
    <div className="rounded p-4 border border-slate-700" style={{ background: P.bg }}><h4 className="font-bold text-blue-400 mb-1">What NetConfig does</h4>
      <ul className="list-disc list-inside space-y-1 text-slate-400"><li><b className="text-slate-200">Sessions</b>: console cable (USB serial), SSH (also through a jump host) and Telnet connect inside the app. SFTP and FTP open a file browser, VNC shows the screen in its tab, RDP opens this computer's Remote Desktop. Passwords come from the vault.</li>
        <li><b className="text-slate-200">The box at the top</b> (Ctrl K): admin@10.0.0.1, telnet 10.0.0.1 23, com3:9600, ping 10.0.0.1, trace 10.0.0.1, ports 10.0.0.1, subnet 10.0.0.0/22, or the name of a tool or session.</li>
        <li><b className="text-slate-200">Broadcast, Snippets and Run on many</b>: the same commands to several devices, saved commands with {"{values}"} to fill in, and a dry run with checks before and after.</li>
        <li><b className="text-slate-200">Devices, IP plan and Backups</b>: VLANs and subnets with the next free address, and config versions with what changed and the security rules.</li>
        <li><b className="text-slate-200">Config builder and AI Config</b>: commands for Cisco, Aruba, Juniper, Huawei, MikroTik, FortiGate and more, step by step.</li>
        <li><b className="text-slate-200">Tools</b>: ping, traceroute, port check, IP scanner, subnet and VLSM, MAC lookup, tunnels, the Wi-Fi analyzer and speed tests. They run from this computer.</li>
        <li><b className="text-slate-200">Servers</b>: TFTP, Syslog, DHCP, DNS and SNTP on this computer, for firmware upgrades and config backups.</li>
        <li><b className="text-slate-200">Import sessions</b> (More): from PuTTY, MobaXterm, SecureCRT or a CSV file, without passwords.</li></ul></div>
    <div className="rounded p-4 border border-slate-700" style={{ background: P.bg }}><h4 className="font-bold text-amber-400 mb-1">Your data</h4>
      <p className="text-slate-400">Everything is kept in one file on this computer. There is no account and no cloud. Settings › Your data backs it all up into one file and restores it; NetConfig also keeps a copy by itself each day.</p></div>
    <p className="text-slate-500">Layout after the classic remote-session managers; NetConfig isn't related to any of them.</p></div>;
}

// ---------- the session window ----------
function SessionModal({ v, vault, cfg, onClose, setNote }) {
  const [s, setS] = useState({ proto: "ssh", ...v, port: v.port ?? PORT[v.proto || "ssh"] }), [err, setErr] = useState(""), isNew = !v.id;
  const F = (k, l, ph = "", cls = "") => <div className={cls}><label className="block font-medium text-slate-400 mb-1">{l}</label><input aria-label={l} className="w-full nc2-in rounded px-3 py-1.5 mono" value={s[k] ?? ""} placeholder={ph} onChange={(e) => setS({ ...s, [k]: e.target.value })} /></div>;
  const save = async (launch) => { setErr(""); if (!String(s.name || "").trim()) return setErr("Give the session a name."); if (s.proto !== "serial" && !String(s.host || "").trim()) return setErr("Type the host or IP address.");
    const { id, ...d } = s, key = id || newId(), rec = { ...d, name: String(d.name).trim().slice(0, 60), port: s.proto === "serial" ? null : Number(d.port) || PORT[s.proto], baud: Number(d.baud) || cfg.baud, updatedAt: new Date().toISOString() };
    await put(COL.sessions, key, rec, `NetConfig session ${rec.name}`); setNote("Saved."); onClose(launch ? { id: key, ...rec } : null); };
  const [blocked, setBlocked] = useState(false);
  const hw = async () => { setErr(""); if (!("serial" in navigator) || !serialAllowed()) { setBlocked(true); return setErr("serial" in navigator ? BLOCKED : "This window can't use a console cable."); }
    try { await (navigator.serial as any).requestPort(); setNote("The cable is allowed; Save & Launch, then Connect."); } catch (e) { if (e && (e.name === "SecurityError" || /permissions policy/i.test(e.message || ""))) { setBlocked(true); setErr(BLOCKED); } else if (e && e.name !== "NotFoundError") setErr((e && e.message) || "The port couldn't be chosen."); } };
  return <div className="absolute inset-0 z-50 grid place-items-center p-4" style={{ background: "rgba(0,0,0,.7)", backdropFilter: "blur(4px)" }} role="dialog" aria-modal="true" aria-label="Session" id="ncfEdit">
    <form className="w-full max-w-2xl rounded-xl overflow-hidden shadow-2xl flex flex-col border border-slate-700 text-xs" style={{ background: P.panel }} onSubmit={(e) => { e.preventDefault(); save(true); }}>
      <div className="px-5 py-3 flex items-center justify-between" style={{ background: P.bg, borderBottom: `1px solid ${P.line}` }}><h3 className="font-semibold text-slate-200 flex items-center gap-2"><Monitor className="w-4 h-4 text-blue-400" />NetConfig Session Configuration</h3><button type="button" aria-label="Close" onClick={() => onClose(null)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button></div>
      <div className="p-6 space-y-4 overflow-y-auto max-h-[75vh]">
        <div><label className="block font-medium text-slate-400 mb-2">Select Connection Protocol</label><div className="grid grid-cols-6 gap-2" role="radiogroup" aria-label="Protocol">
          {Object.entries(PROTO).map(([k, [l, I, c]]) => <label key={k} data-proto={k} className="flex flex-col items-center justify-center p-2 rounded cursor-pointer hover:bg-slate-700" style={{ background: s.proto === k ? "#334155" : P.bg, border: `1px solid ${s.proto === k ? "#3B82F6" : P.line}` }}>
            <input type="radio" name="ncfProto" className="sr-only" checked={s.proto === k} onChange={() => setS({ ...s, proto: k, port: PORT[k] ?? s.port })} /><I className="w-4 h-4 mb-1" style={{ color: (c as any) }} /><span className="text-[10px]">{(l as any)}</span></label>)}</div></div>
        {s.proto !== "serial" ? <div className="grid grid-cols-3 gap-3">{F("host", "Remote Host / IP Address *", "e.g. 192.168.1.10", "col-span-2")}{F("port", "Port", String(PORT[s.proto]))}</div>
          : <div className="space-y-3 p-3 rounded border border-slate-700" style={{ background: P.bg }}><div className="flex items-center justify-between pb-2" style={{ borderBottom: `1px solid ${P.line}` }}><span className="font-bold text-amber-400 flex items-center gap-2"><Cpu className="w-4 h-4" />Console Cable COM Port Settings</span>
              <button type="button" onClick={hw} className="px-2.5 py-1 rounded text-white text-[11px] font-medium bg-amber-600 hover:bg-amber-500 flex items-center gap-1"><Usb className="w-3.5 h-3.5" />Connect Hardware USB</button></div>
            <div className="grid grid-cols-2 gap-3"><div><label className="block font-medium text-slate-400 mb-1">COM Port / Device</label><p className="nc2-in rounded px-2.5 py-1.5 mono text-slate-400" style={{ background: P.panel }}>Chosen when you connect (the browser lists the USB serial ports)</p></div>
              <div><label className="block font-medium text-slate-400 mb-1">Baud Rate</label><select aria-label="Baud rate" className="w-full nc2-in rounded px-2.5 py-1.5 mono" style={{ background: P.panel }} value={s.baud || 9600} onChange={(e) => setS({ ...s, baud: +e.target.value })}>{[[9600, "9600 (Standard Cisco)"], [19200, "19200"], [38400, "38400"], [57600, "57600"], [115200, "115200 (High Speed)"]].map(([b, l]) => <option key={b} value={b}>{l}</option>)}</select></div></div></div>}
        <div className="grid grid-cols-2 gap-3">{F("name", "Session Name / Label *", "e.g. Core Switch")}{s.proto !== "serial" ? F("user", "Username", "admin") : <span />}
          {F("folder", "Folder", "Core, Floor 3, Firewalls…")}
          {s.proto === "ssh" && <div className="col-span-2 grid grid-cols-3 gap-3" id="ncfAuth"><div><label className="block font-medium text-slate-400 mb-1">Sign in with</label><select aria-label="Sign in with" className="w-full nc2-in rounded px-3 py-1.5" value={s.auth || "password"} onChange={(e) => setS({ ...s, auth: e.target.value })}><option value="password">Password</option><option value="key">Key file</option><option value="agent">SSH agent</option></select></div>
            {(s.auth === "key" || s.auth === "fido") && <div className="col-span-2"><label className="block font-medium text-slate-400 mb-1">{s.auth === "fido" ? "Security key file (optional, e.g. ~/.ssh/id_ed25519_sk)" : "Private key file"}</label><div className="flex gap-2"><input aria-label="Private key file" className="flex-1 nc2-in rounded px-3 py-1.5 mono" value={s.keyPath || ""} placeholder="~/.ssh/id_ed25519" onChange={(e) => setS({ ...s, keyPath: e.target.value })} />
              {desktopTerm() && desktopTerm().pickKey && <button type="button" id="ncfPickKey" className={btn} onClick={async () => { const r = await desktopTerm().pickKey(); if (!r) return; if (!r.ok) return setErr(r.message); setErr(""); setS({ ...s, keyPath: r.path }); }}>Choose…</button>}</div></div>}
            {s.auth === "agent" && <p className="col-span-2 text-slate-500 self-end">Uses the keys loaded in ssh-agent, the Windows OpenSSH agent or Pageant. No password is asked.</p>}
            {s.auth === "fido" && <p className="col-span-3 text-slate-500" id="ncfFidoNote">A YubiKey or other FIDO2 key (an sk-ssh-ed25519 or sk-ecdsa key made with ssh-keygen -t ed25519-sk). This computer's OpenSSH (8.2 or later) signs in: NetConfig shows when to touch the key and asks for its PIN. Leave the file empty to use the keys OpenSSH finds itself or the ones on the security key (resident keys).</p>}</div>}
          <div className="col-span-2"><label className="block font-medium text-slate-400 mb-1">{s.proto === "ssh" && s.auth === "key" ? "Key passphrase from the vault (optional)" : "Password from the vault"}</label><select aria-label="Password from the vault" className="w-full nc2-in rounded px-3 py-1.5" value={s.cred || ""} onChange={(e) => setS({ ...s, cred: e.target.value })}><option value="">None</option>{Object.entries((vault && vault.items) || {}).map(([id, c]: any) => <option key={id} value={id}>{c.label}{c.user ? ` (${c.user})` : ""}</option>)}</select>{!vault && <p className="text-slate-500 mt-1">Set up the Vault (toolbar) to keep device passwords encrypted.</p>}</div></div>
        {s.proto === "ssh" && <div className="grid grid-cols-2 gap-3 p-3 rounded border border-slate-700" id="ncfSshMore" style={{ background: P.bg }}>
          {F("jump", "Jump host (optional)", "user@bastion or user@bastion:2222")}
          <div><label className="block font-medium text-slate-400 mb-1">Jump host password from the vault</label><select aria-label="Jump host password from the vault" className="w-full nc2-in rounded px-3 py-1.5" value={s.jumpCred || ""} disabled={!s.jump} onChange={(e) => setS({ ...s, jumpCred: e.target.value })}><option value="">Ask when connecting</option>{Object.entries((vault && vault.items) || {}).map(([id, c]: any) => <option key={id} value={id}>{c.label}{c.user ? ` (${c.user})` : ""}</option>)}</select></div>
          {s.proto === "ssh" && <div className="col-span-2"><label className="block font-medium text-slate-400 mb-1">One-time code (MFA)</label><select aria-label="One-time code key from the vault" className="w-full nc2-in rounded px-3 py-1.5" value={s.otpCred || ""} onChange={(e) => setS({ ...s, otpCred: e.target.value })}><option value="">Ask me for the code when the device wants one</option>{Object.entries((vault && vault.items) || {}).map(([id, c]: any) => <option key={id} value={id}>Fill it in from the key in the vault: {c.label}</option>)}</select></div>}
          <label className="col-span-2 flex items-center gap-2 text-slate-300"><input type="checkbox" aria-label="Allow old SSH methods" checked={s.oldSsh !== false} onChange={(e) => setS({ ...s, oldSsh: e.target.checked })} />Allow old SSH methods for this device (older switches and routers: SHA-1 key exchange, CBC ciphers, ssh-rsa keys)</label>
          <label className="col-span-2 flex items-center gap-2 text-slate-300"><input type="checkbox" aria-label="Only post-quantum key exchange" checked={!!s.pqOnly} onChange={(e) => setS({ ...s, pqOnly: e.target.checked, ...(e.target.checked ? { oldSsh: false } : {}) })} />Only post-quantum key exchange (ML-KEM-768 with X25519). NetConfig uses it first whenever the device offers it; this refuses devices that don't.</label>
          <label className="col-span-2 flex items-center gap-2 text-slate-300"><input type="checkbox" aria-label="X11 forwarding" checked={!!s.x11} onChange={(e) => setS({ ...s, x11: e.target.checked })} />X11 forwarding: graphical programs on the device (Wireshark, xterm, a vendor's GUI) open on this computer. Needs an X server here: XQuartz on a Mac, VcXsrv or X410 on Windows.</label>
          {s.x11 && <div className="col-span-2"><label className="block font-medium text-slate-400 mb-1">X display (empty: this computer's own)</label><input aria-label="X display" className="w-full nc2-in rounded px-3 py-1.5 mono" value={s.display || ""} placeholder="e.g. localhost:0.0" onChange={(e) => setS({ ...s, display: e.target.value })} /></div>}
          <p className="col-span-2 text-slate-500">The jump host, key files and old SSH methods work in the desktop app (Windows, Mac and Linux).</p></div>}
        {s.proto !== "rdp" && s.proto !== "sftp" && s.proto !== "ftp" && <div className="grid grid-cols-2 gap-3 p-3 rounded border border-slate-700" id="ncfAutomate" style={{ background: P.bg }}>
          {s.proto !== "serial" && <label className="col-span-2 flex items-center gap-2 text-slate-300"><input type="checkbox" aria-label="Reconnect by itself" checked={!!s.reconnect} onChange={(e) => setS({ ...s, reconnect: e.target.checked })} />Reconnect by itself when the link drops (5 tries: after 3, 6, 12, 24 and 48 seconds)</label>}
          <div className="col-span-2"><label className="block font-medium text-slate-400 mb-1">Logon actions (optional): one per line, <span className="mono">text to wait for =&gt; what to type</span></label>
            <textarea aria-label="Logon actions" rows={3} className="w-full nc2-in rounded px-3 py-1.5 mono" value={s.logon || ""} placeholder={"Username: => admin\nPassword: => {password}\n> => enable\nPassword: => {password}\n# => terminal length 0"} onChange={(e) => setS({ ...s, logon: e.target.value })} />
            <p className="text-slate-500 mt-1">After connecting, NetConfig waits for each text, then types the answer and Enter. <span className="mono">{"{password}"}</span> types the vault password. A line without =&gt; is typed straight away.</p></div></div>}
        {err && <p role="alert" className="font-semibold text-red-400">{err}</p>}
        {s.proto === "serial" && blocked && <button type="button" id="ncfGetConsole" onClick={() => getConsole(String(s.name || "").trim() || "Console", s.baud || 9600, setNote)} className="px-3 py-1.5 rounded text-white font-semibold bg-emerald-700 hover:bg-emerald-600 inline-flex items-center gap-1.5"><Download className="w-3.5 h-3.5" />Install the terminal app (Windows or Mac)</button>}
        <div className="pt-3 flex justify-between gap-2" style={{ borderTop: `1px solid ${P.line}` }}>{!isNew ? <button type="button" className={btn} onClick={async () => { await del(COL.sessions, s.id, `NetConfig session ${s.name}`); onClose(null); }}><Trash2 className="w-3.5 h-3.5" />Remove</button> : <span />}
          <span className="flex gap-2"><button type="button" className={btn} onClick={() => onClose(null)}>Cancel</button>{!isNew && <button type="button" className={btn} onClick={() => save(false)}>Save</button>}<button type="submit" id="ncfSave" className={pri}>Save & Launch</button></span></div>
      </div></form></div>;
}

// ---------- devices ----------
function Devices({ rows, configs, sessions, setEdit, openTab }) {
  const last = (id) => configs.filter(c => c.device === id).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
  const h = "";
  const list = rows.filter(d => h === "" || String(d.hotel) === h).sort((a, b) => `${a.hotel}${a.name}`.localeCompare(`${b.hotel}${b.name}`));
  return <div className="p-4 space-y-3" id="ncfDevices"><div className="flex flex-wrap items-center gap-2"><h2 className="font-bold">Devices</h2>
    <button type="button" id="ncfAddDevice" className={btn} onClick={() => setEdit({ kind: "device", v: { hotel: h === "" ? (S.adminScope ?? 0) : +h, role: "Access switch", vendor: "ios" } })}><Plus className="w-4 h-4" />Add device</button></div>
    {!list.length ? <p className="text-sm" style={{ color: P.muted }}>No devices yet. Add your switches, routers, firewalls and access points.</p> :
    <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr><th>Name</th><th>Role</th><th>Vendor / model</th><th>Management IP</th><th>Location</th><th>Firmware</th><th>Last backup</th><th></th></tr></thead>
      <tbody>{list.map(d => { const l = last(d.id), old = !l || Date.now() - new Date(l.at).getTime() > 7 * 864e5; return <tr key={d.id} data-device={d.name}><td className="font-semibold">{d.name}</td><td>{d.role}</td><td>{C.VENDORS[d.vendor] || d.vendor}{d.model ? ` · ${d.model}` : ""}</td><td className="font-mono">{d.ip}</td><td>{d.location}</td><td>{d.firmware}</td>
        <td style={{ color: old ? "#D97706" : "#16A34A" }}>{l ? ago(l.at) : "never"}</td><td className="whitespace-nowrap"><button type="button" className="underline" onClick={() => setEdit({ kind: "device", v: d })}>Edit</button> · <button type="button" className="underline" onClick={() => openTab("backups", "Backups")}>Backups</button></td></tr>; })}</tbody></table></div>}
  </div>;
}

// ---------- IP plan ----------
function Ipam({ vlans, prefixes, ips, setEdit }) {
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

// ---------- config backups ----------
// The command that prints the whole config, and the one that turns paging off first, per vendor.
const SHOWCFG = { ios: ["terminal length 0", "show running-config"], cbs: ["terminal datadump", "show running-config"], aruba: ["no page", "show running-config"], aoss: ["no page", "show running-config"],
  comware: ["screen-length disable", "display current-configuration"], huawei: ["screen-length 0 temporary", "display current-configuration"], junos: ["", "show configuration | display set | no-more"],
  fortios: ["", "show full-configuration"], mikrotik: ["", "/export"] };
const RULES_KEY = "netconfig.customRules";
function Backups({ devices, configs, setNote, live = () => [], sendTo = null }) {
  const [dev, setDev] = useState(devices[0] ? devices[0].id : ""), [text, setText] = useState(""), [a, setA] = useState(null), [b, setB] = useState(null), [busy, setBusy] = useState(""), [from, setFrom] = useState("");
  const [custom, setCustom] = useState(() => { try { return localStorage.getItem(RULES_KEY) || ""; } catch (e) { return ""; } }), [alert, setAlert] = useState(null);
  const vers = configs.filter(c => c.device === dev).sort((x, y) => String(y.at).localeCompare(String(x.at)));
  const D = devices.find(d => d.id === dev), extra = customRules(custom);
  const keep = async (txt = text, d = D) => { if (!d) return; const t = C.clean(txt); if (!t) return setNote("Paste the device's configuration first.");
    const vs = configs.filter(c => c.device === d.id).sort((x, y) => String(y.at).localeCompare(String(x.at)));
    const h = await C.hash(t); if (vs[0] && vs[0].hash === h) { setNote(`No change since ${ago(vs[0].at)}: nothing new kept.`); return "same"; }
    await put(COL.configs, newId(), { device: d.id, hotel: d.hotel, at: new Date().toISOString(), by: me(), text: t.slice(0, 200000), hash: h, lines: t.split("\n").length }, `NetConfig backup ${d.name}`); setText("");
    if (vs[0]) { const df = drift(vs[0].text, t); setAlert({ name: d.name, ...df, since: vs[0].at }); setNote(`${d.name}'s config changed since ${ago(vs[0].at)}: ${df.added} lines added, ${df.removed} removed.`); return "changed"; }
    setNote(`A first version of ${d.name}'s config is kept.`); return "first"; };
  const pick = (f) => { if (!f) return; if (f.size > 400000) return setNote("That file is too large for a config (over 400 KB)."); f.text().then(setText); };
  // Get the config from a connected session: paging off, the show command, then wait until the device is quiet.
  const fetchFrom = async (key, d = D) => { const c = (live().find(([k]) => k === key) || [])[1]; if (!c || !d) { setNote("Choose a connected session."); return null; }
    const [pg, show] = SHOWCFG[d.vendor] || SHOWCFG.ios; setBusy(`Reading the config from ${c.name}…`);
    try { if (pg) { c.write(pg, "config backup"); await new Promise(r => setTimeout(r, 700)); }
      const start = c.log().length; c.write(show, "config backup"); let len = -1, still = 0;
      for (let i = 0; i < 240 && still < 4; i++) { await new Promise(r => setTimeout(r, 500)); const L = c.log(); if (/(--\s?More\s?--|---- More ----)\s*$/.test(L.slice(-40))) { c.raw(" "); still = 0; continue; } if (L.length === len) still++; else { still = 0; len = L.length; } }
      let out = c.log().slice(start).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\r/g, "").replace(/ ?(--\s?More\s?--|---- More ----)\s*(\x08+\s*\x08+)?/g, "");
      const ls = out.split("\n"); if (ls.length && ls[0].includes(show.slice(0, 12))) ls.shift(); if (ls.length && /[#>$\]]\s*$/.test(ls[ls.length - 1]) && ls[ls.length - 1].length < 80) ls.pop();
      out = ls.join("\n").trim(); if (!out) { setNote(`${c.name} sent nothing back. Is it signed in and at the prompt?`); return null; } return out; }
    finally { setBusy(""); } };
  const getNow = async () => { const t = await fetchFrom(from); if (t) { setText(t); setNote("The config is read. Keep this version to save it."); } };
  // Every device with a connected session at its address: read, keep if changed, report.
  const [sweep, setSweep] = useState(null);
  const checkAll = async () => { const L = live(), out = [];
    for (const d of devices) { const hit = L.find(([, c]: any) => c.host && d.ip && c.host === d.ip) || L.find(([, c]: any) => c.name === d.name); if (!hit) continue;
      const t = await fetchFrom(hit[0], d); if (!t) { out.push({ name: d.name, r: "no answer" }); continue; } out.push({ name: d.name, r: await keep(t, d) }); }
    setSweep(out); if (!out.length) setNote("No connected session matches a device's management IP or name. Connect to the devices first."); };
  const A = vers.find(v => v.id === a) || vers[1], B = vers.find(v => v.id === b) || vers[0], parts = A && B && A.id !== B.id ? C.diff(A.text, B.text) : null;
  const res = B && D ? check(B.text, D.vendor, extra) : null;
  const summary = devices.map(d => { const vs = configs.filter(c => c.device === d.id).sort((x, y) => String(y.at).localeCompare(String(x.at))); if (!vs[0]) return { d, none: true };
    const r = check(vs[0].text, d.vendor, extra), df = vs[1] ? drift(vs[1].text, vs[0].text) : null; return { d, last: vs[0], r, df }; });
  const LV = live();
  return <div className="p-4 space-y-3" id="ncfBackups"><div className="flex flex-wrap items-center gap-2"><h2 className="font-bold">Config backups</h2>
    <select aria-label="Device" className={`${inp} !w-64`} value={dev} onChange={(e) => { setDev(e.target.value); setA(null); setB(null); }}><option value="">Choose a device</option>{devices.map(d => <option key={d.id} value={d.id}>{hotelName(d.hotel)} · {d.name}</option>)}</select>
    {devices.length > 0 && <button type="button" id="ncfCheckAll" className={btn} disabled={!!busy} onClick={checkAll} title="Read the config of every device that has a connected session, keep it if it changed, and check the rules"><RefreshCw className="w-4 h-4" />Back up and check connected devices</button>}</div>
    {busy && <p className="text-xs text-amber-300">{busy}</p>}
    {alert && <div role="alert" id="ncfDrift" className="rounded p-2 text-xs flex items-center gap-2" style={{ background: "#3a2c12", border: "1px solid #6b4f1a", color: "#ffd48a" }}><b>{alert.name}'s config changed</b> since {new Date(alert.since).toLocaleString()}: {alert.added} lines added, {alert.removed} removed. The difference is shown under What changed.<button type="button" aria-label="Close" className="ml-auto" onClick={() => setAlert(null)}><X className="w-3 h-3" /></button></div>}
    {sweep && <p className="text-xs" id="ncfSweep">{sweep.map(x => `${x.name}: ${x.r === "same" ? "no change" : x.r === "changed" ? "CHANGED" : x.r === "first" ? "first backup" : x.r}`).join(" · ")}</p>}
    {!devices.length && <p className="text-xs" style={{ color: P.muted }}>Add devices first (Devices).</p>}
    {devices.length > 0 && <div className="overflow-x-auto"><table className="w-full text-xs" id="ncfCompliance"><thead><tr><th>Device</th><th>Last backup</th><th>Changed since the one before</th><th>Rules passed</th><th>Failing</th></tr></thead>
      <tbody>{summary.map(({ d, none, last, r, df }: any) => <tr key={d.id} data-comp={d.name} className="cursor-pointer" onClick={() => setDev(d.id)}><td className="font-semibold">{d.name}</td><td>{none ? "never" : ago(last.at)}</td>
        <td style={{ color: df && (df.added || df.removed) ? "#D97706" : undefined }}>{!df ? "—" : `+${df.added} −${df.removed}`}</td>
        <td style={{ color: !r || r.score == null ? undefined : r.score === 100 ? "#16A34A" : r.score >= 70 ? "#D97706" : "#DC2626" }}>{!r || r.score == null ? "—" : `${r.passed} of ${r.total} (${r.score}%)`}</td>
        <td className="truncate max-w-[24rem]">{r ? r.rows.filter(x => x.res === "fail").map(x => x.rule.title).join("; ") : ""}</td></tr>)}</tbody></table></div>}
    {D && <div className="grid gap-3 lg:grid-cols-2">
      <div className="space-y-2"><p className="text-xs" style={{ color: P.muted }}>Read it from a connected session, paste the output of <code>{(SHOWCFG[D.vendor] || SHOWCFG.ios)[1]}</code>, or choose a saved file. A version is kept only when the config changed; clock and uptime lines are ignored.</p>
        <div className="flex flex-wrap gap-2 items-center"><select aria-label="Connected session" className={`${inp} !w-56`} value={from} onChange={(e) => setFrom(e.target.value)}><option value="">{LV.length ? "Choose a connected session" : "No session connected"}</option>{LV.map(([k, c]: any) => <option key={k} value={k}>{c.name}</option>)}</select>
          <button type="button" id="ncfGetCfg" className={btn} disabled={!from || !!busy} onClick={getNow}><Download className="w-4 h-4" />Read the config</button></div>
        <textarea id="ncfConfig" className="nc2-in w-full h-56 rounded-md p-2 text-xs font-mono" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the configuration here" />
        <div className="flex gap-2"><button type="button" id="ncfKeep" className={btn} onClick={() => keep()}><History className="w-4 h-4" />Keep this version</button><label className={`${btn} cursor-pointer`}><Upload className="w-4 h-4" />Choose file<input type="file" hidden accept=".txt,.cfg,.conf,.rsc,.log,text/plain" onChange={(e) => pick(e.target.files[0])} /></label></div>
        <table className="w-full text-xs" id="ncfVersions"><thead><tr><th>Kept</th><th>By</th><th>Lines</th><th>Change</th><th>Compare</th></tr></thead><tbody>{vers.map((v, i) => { const df = vers[i + 1] ? drift(vers[i + 1].text, v.text) : null; return <tr key={v.id}><td>{new Date(v.at).toLocaleString()}</td><td>{v.by}</td><td>{v.lines}</td><td>{df ? `+${df.added} −${df.removed}` : "first"}</td>
          <td className="whitespace-nowrap"><label><input type="radio" name="ncfA" checked={(A || {}).id === v.id} onChange={() => setA(v.id)} /> from</label> <label><input type="radio" name="ncfB" checked={(B || {}).id === v.id} onChange={() => setB(v.id)} /> to</label></td></tr>; })}</tbody></table>
        {!vers.length && <p className="text-xs" style={{ color: P.muted }}>No versions kept yet.</p>}</div>
      <div className="space-y-3"><div className="space-y-1"><b className="text-sm">What changed</b>{!parts ? <p className="text-xs" style={{ color: P.muted }}>{vers.length < 2 ? "Keep two versions to compare them." : "Choose two different versions."}</p> :
        <pre className="text-[11px] font-mono rounded-md p-2 max-h-[40vh] overflow-y-auto" id="ncfDiff" style={{ background: P.inp, border: `1px solid ${P.line}` }}>{parts.map((p, i) => p.added || p.removed ? <span key={i} style={{ display: "block", background: p.added ? "rgba(22,163,74,.18)" : "rgba(220,38,38,.18)" }}>{p.value.replace(/\n$/, "").split("\n").map(l => `${p.added ? "+ " : "- "}${l}`).join("\n")}</span>
          : <span key={i} style={{ display: "block", opacity: 0.55 }}>{p.value.split("\n").length > 7 ? `  … ${p.value.split("\n").length - 1} lines the same …` : p.value.replace(/\n$/, "").split("\n").map(l => `  ${l}`).join("\n")}</span>)}</pre>}</div>
        {res && <div className="space-y-1" id="ncfRules"><b className="text-sm">Rules for the {B === vers[0] ? "newest" : "chosen"} version: {res.score == null ? "none apply" : `${res.passed} of ${res.total} passed`}</b>
          <table className="w-full text-xs"><tbody>{res.rows.filter(x => x.res !== "na").sort((x, y) => (x.res === "fail" ? 0 : 1) - (y.res === "fail" ? 0 : 1)).map(({ rule, res: r }) => <tr key={rule.id} data-rule={rule.id} data-res={r}>
            <td className="w-5" style={{ color: r === "pass" ? "#16A34A" : "#DC2626" }}>{r === "pass" ? "✓" : "✗"}</td><td><b>{rule.title}</b>{r === "fail" && <span className="block" style={{ color: P.muted }}>{rule.why} Fix: <code className="text-emerald-400">{rule.fix.split("\n").join(" ; ")}</code></span>}</td>
            <td className="whitespace-nowrap">{r === "fail" && <><span className={`px-1 rounded text-[10px] ${rule.sev === "high" ? "bg-red-900 text-red-200" : rule.sev === "medium" ? "bg-amber-900 text-amber-200" : "bg-slate-700"}`}>{rule.sev}</span>
              {sendTo && !/</.test(rule.fix) && <button type="button" className="underline ml-1" onClick={() => sendTo(rule.fix)}>Send fix</button>}</>}</td></tr>)}</tbody></table>
          <details className="text-xs"><summary className="cursor-pointer" style={{ color: P.muted }}>Your own rules ({extra.length})</summary>
            <textarea aria-label="Your own rules" className="nc2-in w-full h-20 rounded p-2 font-mono mt-1" value={custom} placeholder={"must: ^ip domain[- ]name\nnever: ^snmp-server community \\S+ RW"} onChange={(e) => { setCustom(e.target.value); try { localStorage.setItem(RULES_KEY, e.target.value); } catch (x) {} }} />
            <p style={{ color: P.muted }}>One per line: <code>must: pattern</code> or <code>never: pattern</code> (a regular expression, matched on each line).</p></details></div>}</div></div>}
  </div>;
}

// ---------- config builder ----------
function Builder({ vlans, prefixes, sendTo, setNote, devices = [] }) {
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

// ---------- tools ----------
// "subnet 10.0.0.0/22" (or a bare 10.0.0.0/22) in the box at the top opens Subnet tools with it.
const SUBNET: any = { v: null };
const presetSubnet = (v) => { SUBNET.v = v; try { window.dispatchEvent(new Event("nc:subnet")); } catch (e) {} };
function Tools({  }) {
  useEffect(() => { const take = () => { if (SUBNET.v) { setC(SUBNET.v); SUBNET.v = null; } }; take(); window.addEventListener("nc:subnet", take); return () => window.removeEventListener("nc:subnet", take); }, []);
  const [c, setC] = useState(SUBNET.v || "10.10.0.25/24"), s = C.subnet(c), [base, setBase] = useState("10.0.0.0/16"), [needs, setNeeds] = useState("Guest Wi-Fi 600\nStaff 120\nIPTV 300\nPOS 30\nManagement 20"), [mac, setMac] = useState(""), [mv, setMv] = useState(null);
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
    <section className="rounded-[14px] p-4 space-y-2" style={card}><h2 className="m-0 font-semibold text-[15px] text-white flex items-center gap-2"><ToolTile k="find" size={28} />MAC vendor lookup</h2><div className="flex gap-2"><input id="ncfMac" className={inp} value={mac} onChange={(e) => setMac(e.target.value)} placeholder="00:1A:2B:3C:4D:5E" onKeyDown={(e) => { if (e.key === "Enter") C.macVendor(mac).then(setMv).catch(x => setMv({ err: x.message })); }} />
      <button type="button" className={btn} id="ncfMacGo" onClick={() => C.macVendor(mac).then(setMv).catch(x => setMv({ err: x.message }))}>Look up</button></div>
      {mv && <p id="ncfMacOut" style={{ color: mv.err ? "#DC2626" : P.text }}>{mv.err || <><b>{mv.vendor}</b> <span style={{ color: P.muted }}>({mv.prefix})</span></>}</p>}
      <p style={{ color: P.muted }}>From the IEEE registry (via the BSD-licensed oui-data list).</p></section>
  </div>;
}

// ---------- vault ----------
function Vault({ vault, setVault, vkey, setVkey, setNote }) {
  const [pass, setPass] = useState(""), [pass2, setPass2] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [n, setN] = useState({ label: "", user: "", secret: "" });
  const run = async (f) => { setErr(""); setBusy(true); try { await f(); } catch (e) { setErr((e && e.message) || "That didn't work."); } setBusy(false); };
  if (vault === undefined) return <p className="p-4 text-xs">Loading…</p>;
  return <div className="p-4 max-w-xl space-y-3 text-xs" id="ncfVault"><h2 className="font-bold text-sm">Password vault</h2>
    <p style={{ color: P.muted }}>Device passwords are encrypted on this computer with your master password (PBKDF2 600,000 rounds, AES-256-GCM) and kept on this computer. NetConfig never stores the master password, so nobody else, not even an administrator, can read them. If you forget it, the passwords can't be recovered.</p>
    {!vault ? <div className="space-y-2"><input type="password" id="ncfPass" className={inp} value={pass} onChange={(e) => setPass(e.target.value)} placeholder="New master password (10+ characters)" autoComplete="new-password" />
        <input type="password" id="ncfPass2" className={inp} value={pass2} onChange={(e) => setPass2(e.target.value)} placeholder="Type it again" autoComplete="new-password" />
        <button type="button" id="ncfCreate" className={btn} disabled={busy} onClick={() => run(async () => { if (pass !== pass2) throw new Error("The two passwords aren't the same."); const r = await C.vaultCreate(pass); setVault(r.v); setVkey(r.key); setPass(""); setPass2(""); setNote("The vault is ready and unlocked."); })}><Lock className="w-4 h-4" />Create vault</button></div>
      : !vkey ? <div className="flex gap-2"><input type="password" id="ncfPass" className={inp} value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Master password" autoComplete="current-password" onKeyDown={(e) => { if (e.key === "Enter") document.getElementById("ncfUnlock").click(); }} />
        <button type="button" id="ncfUnlock" className={btn} disabled={busy} onClick={() => run(async () => { setVkey(await C.vaultUnlock(vault, pass)); setPass(""); })}><LockOpen className="w-4 h-4" />{busy ? "Unlocking…" : "Unlock"}</button></div>
      : <div className="space-y-3"><div className="flex items-center gap-2"><span style={{ color: "#16A34A" }} className="font-semibold">Unlocked</span><button type="button" className={btn} onClick={() => setVkey(null)}><Lock className="w-4 h-4" />Lock</button></div>
        <table className="w-full" id="ncfCreds"><thead><tr><th>Name</th><th>User</th><th></th></tr></thead><tbody>{Object.entries(vault.items || {}).map(([id, c]: any) => <tr key={id}><td>{c.label}</td><td>{c.user}</td>
          <td className="whitespace-nowrap"><button type="button" className="underline" onClick={async () => { const p = await C.open(vkey, c); navigator.clipboard && navigator.clipboard.writeText(p); setNote(`${c.label}: the password is copied.`); }}>Copy password</button> · <button type="button" className="underline" onClick={() => run(async () => setVault(await C.vaultDel(vault, id)))}>Remove</button></td></tr>)}</tbody></table>
        <div className="grid grid-cols-3 gap-1.5"><input aria-label="Name" className={inp} value={n.label} onChange={(e) => setN({ ...n, label: e.target.value.slice(0, 60) })} placeholder="Name (e.g. Core switches)" /><input aria-label="User" className={inp} value={n.user} onChange={(e) => setN({ ...n, user: e.target.value.slice(0, 60) })} placeholder="User" autoComplete="off" />
          <input aria-label="Password" type="password" className={inp} value={n.secret} onChange={(e) => setN({ ...n, secret: e.target.value })} placeholder="Password" autoComplete="new-password" /></div>
        <button type="button" id="ncfAddCred" className={btn} disabled={busy || !n.label || !n.secret} onClick={() => run(async () => { setVault(await C.vaultPut(vkey, vault, newId(), n)); setN({ label: "", user: "", secret: "" }); })}><Plus className="w-4 h-4" />Add password</button></div>}
    {err && <p role="alert" style={{ color: "#DC2626" }} className="font-semibold">{err}</p>}
  </div>;
}

// ---------- add / edit dialog ----------
function Editor({ edit, setEdit, vault, sessions, setNote }) {
  const [v, setV] = useState({ ...edit.v }), [err, setErr] = useState(""), k = edit.kind, isNew = !edit.v.id;
  const F = (key, label, ph = "", type = "text") => <label className="block space-y-1"><span>{label}</span><input aria-label={label} type={type} className={inp} value={v[key] ?? ""} placeholder={ph} onChange={(e) => setV({ ...v, [key]: e.target.value })} /></label>;
  const col = { session: COL.sessions, device: COL.devices, vlan: COL.vlans, prefix: COL.prefixes, ip: COL.ips }[k];
  const save = async () => { setErr("");
    if (k === "session") { if (!String(v.name || "").trim()) return setErr("Give the session a name."); if (v.proto !== "serial" && !String(v.host || "").trim()) return setErr("Type the host or IP address."); }
    if (k === "device" && !String(v.name || "").trim()) return setErr("Give the device a name.");
    if (k === "device" && v.ip && !C.subnet(`${v.ip}/32`)) return setErr("The management IP isn't a valid address.");
    if (k === "vlan") { const n = Number(v.vid); if (!(n >= 1 && n <= 4094)) return setErr("A VLAN ID is 1 to 4094."); v.vid = n; }
    if (k === "prefix") { const s = C.subnet(v.cidr); if (!s) return setErr("Type the subnet as 10.10.0.0/24."); v.cidr = s.cidr; if (v.vlan) v.vlan = Number(v.vlan); if (!v.gateway) v.gateway = s.first; }
    if (k === "ip" && !C.subnet(`${v.ip}/32`)) return setErr("Type a valid IP address.");
    const { id, ...data } = v; await put(col, id || newId(), { ...data, name: String(data.name || "").trim(), updatedAt: new Date().toISOString() }, `NetConfig ${k} ${data.name || data.cidr || data.ip || data.vid}`); setNote("Saved."); setEdit(null); };
  const remove = async () => { await del(col, v.id, `NetConfig ${k} ${v.name || v.cidr || v.ip || v.vid}`); setEdit(null); };
  return <div className="absolute inset-0 z-20 grid place-items-center p-4 bg-slate-900/50" role="dialog" aria-modal="true" aria-label={`${isNew ? "Add" : "Edit"} ${k}`} id="ncfEdit">
    <form className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl p-5 space-y-3 text-xs" style={{ background: P.panel, color: P.text }} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h2 className="font-bold text-base">{isNew ? "Add" : "Edit"} {k === "ip" ? "IP address" : k === "prefix" ? "subnet" : k === "vlan" ? "VLAN" : k}</h2>
      {k === "session" && <>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Connection">{[["serial", "Console cable", Usb], ["ssh", "SSH", TerminalSquare], ["telnet", "Telnet", Globe]].map(([p, l, I]) => <label key={(p as any)} className={`${btn} cursor-pointer`} style={{ borderColor: v.proto === p ? "#4F6BF5" : P.line }}><input type="radio" className="sr-only" name="ncfProto" checked={v.proto === p} onChange={() => setV({ ...v, proto: p })} /><I className="w-4 h-4" />{(l as any)}</label>)}</div>
        {F("name", "Session name", "Core switch console")}{F("folder", "Folder", "Core, Floor 3, Firewalls…")}
        {v.proto === "serial" ? <label className="block space-y-1"><span>Baud rate</span><select className={inp} value={v.baud || 9600} onChange={(e) => setV({ ...v, baud: +e.target.value })}>{[9600, 19200, 38400, 57600, 115200].map(b => <option key={b} value={b}>{b}{b === 9600 ? " (Cisco, Aruba, Juniper consoles)" : b === 115200 ? " (MikroTik, Fortinet many models)" : ""}</option>)}</select></label>
          : <>{F("host", "Host or IP", "10.99.0.11")}{F("port", "Port", v.proto === "telnet" ? "23" : "22")}{F("user", "User", "netadmin")}</>}
        <label className="block space-y-1"><span>Password from the vault</span><select aria-label="Password from the vault" className={inp} value={v.cred || ""} onChange={(e) => setV({ ...v, cred: e.target.value })}><option value="">None</option>{Object.entries((vault && vault.items) || {}).map(([id, c]: any) => <option key={id} value={id}>{c.label}{c.user ? ` (${c.user})` : ""}</option>)}</select></label>
        {v.proto === "ssh" && <label className="block space-y-1"><span>One-time code key from the vault</span><select aria-label="One-time code key from the vault" className={inp} value={v.otpCred || ""} onChange={(e) => setV({ ...v, otpCred: e.target.value })}><option value="">None: ask me for the code</option>{Object.entries((vault && vault.items) || {}).map(([id, c]: any) => <option key={id} value={id}>{c.label}</option>)}</select></label>}
        {!vault && <p style={{ color: P.muted }}>Set up the Vault to keep device passwords encrypted.</p>}</>}
      {k === "device" && <>{F("name", "Name", "Core-SW-01")}<label className="block space-y-1"><span>Role</span><select className={inp} value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })}>{ROLES.map(r => <option key={r}>{r}</option>)}</select></label>
        <label className="block space-y-1"><span>Vendor</span><select className={inp} value={v.vendor} onChange={(e) => setV({ ...v, vendor: e.target.value })}>{Object.entries(C.VENDORS).map(([a, b]) => <option key={a} value={a}>{b}</option>)}<option value="other">Other</option></select></label>
        {F("model", "Model", "C9300-24P")}{F("ip", "Management IP", "10.99.0.11")}{F("location", "Location", "Server room, rack 1")}{F("serial", "Serial number")}{F("firmware", "Firmware version", "17.09.04a")}</>}
      {k === "vlan" && <>{F("vid", "VLAN ID", "10", "number")}{F("name", "Name", "Staff")}</>}
      {k === "prefix" && <>{F("cidr", "Subnet", "10.10.0.0/24")}{F("vlan", "VLAN", "10", "number")}{F("name", "Name", "Staff")}{F("gateway", "Gateway", "first address if empty")}</>}
      {k === "ip" && <>{F("ip", "IP address", "10.10.0.20")}{F("name", "Name", "Front desk printer")}{F("mac", "MAC address", "00:1A:2B:3C:4D:5E")}</>}
      {err && <p role="alert" className="font-semibold" style={{ color: "#DC2626" }}>{err}</p>}
      <div className="flex justify-between gap-2">{!isNew ? <button type="button" className={btn} onClick={remove}><Trash2 className="w-4 h-4" />Remove</button> : <span />}
        <span className="flex gap-2"><button type="button" className={btn} onClick={() => setEdit(null)}>Cancel</button><button type="submit" id="ncfSave" className={btn} style={{ background: "#4F6BF5", color: "#fff", borderColor: "#4F6BF5" }}>Save</button></span></div>
    </form></div>;
}
