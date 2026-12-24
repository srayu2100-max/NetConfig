import { S, bump } from "../lib/live";
import { desktop, desktopTerm } from "../lib/desktop";
import { ScreenShare, TerminalSquare, FolderOpen, X, Globe, Monitor, Network, Cpu, Terminal as TermIcon } from "lucide-react";
import { P, btn, pri, inpWide as inp } from "./theme";

export const openNetConfig = () => { S.netconfig = true; S.secureOffice = false; S.hub = false; bump(); };
// Exit closes the NetConfig window (the desktop app then quits).
// Exit: in the desktop app the window is closed by the app, which asks first when sessions or servers are running
// (window.close() from the page closed it with no question; test, 6 Dec 2026).
export const closeNetConfig = () => { try { const d = desktop(); if (d && d.close) d.close(); else window.close(); } catch (e) {} };
// Save and connect and the box at the top connect at once (test, 6 Dec 2026: the tab opened and said "Press Connect").
// A console cable still waits for its button: choosing the port needs a click.
export const AUTO = new Set<string>();
export const autoConnect = (s) => { if (s && s.id && s.proto !== "serial" && desktopTerm()) AUTO.add(`s:${s.id}`); };
export const COL = { sessions: "netconfig/d/sessions", devices: "netconfig/d/devices", vlans: "netconfig/d/vlans", prefixes: "netconfig/d/prefixes", ips: "netconfig/d/ips", configs: "netconfig/d/configs", firmware: "netconfig/d/firmware", facts: "netconfig/d/facts", jobs: "netconfig/d/aijobs" };
export const hotelName = (i) => (S.HOTELS || [])[i] || "My network";
export const ago = (iso) => { if (!iso) return "never"; const h = (Date.now() - new Date(iso).getTime()) / 36e5; return h < 1 ? "within the hour" : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`; };
export const ROLES = ["Core switch", "Access switch", "Router", "Firewall", "Wi-Fi controller", "Access point", "Server", "UPS", "Other"];
// The mock-up's palette (dark, as drawn), whatever Talio's theme.
// The redesign (owner, 6 Dec 2026, draft approved): calm graphite, one green accent.
export { P };
export const PROTO = { ssh: ["SSH", TerminalSquare, "#34D399"], serial: ["Serial", Cpu, "#FBBF24"], sftp: ["SFTP", FolderOpen, "#C084FC"], rdp: ["RDP", Monitor, "#60A5FA"], telnet: ["Telnet", Network, "#22D3EE"], ftp: ["FTP", Globe, "#F472B6"], vnc: ["VNC", ScreenShare, "#A3E635"], local: ["Terminal", TermIcon, "#22D3EE"] };
// A terminal on this computer (LocalTerm.tsx): no host; shell and the folder it starts in.
export const isLocal = (s) => !!s && s.proto === "local";
export const PORT = { ssh: 22, sftp: 22, telnet: 23, rdp: 3389, ftp: 21, vnc: 5900 };
// "user@bastion", "user@bastion:2222" or "user@[fe80::1]:22" -> { user, host, port }
export const parseJump = (v) => { const m = String(v || "").trim().match(/^([^@\s]+)@(\[[^\]]+\]|[^:\s]+)(?::(\d{1,5}))?$/); if (!m) return null;
  const port = m[3] ? +m[3] : 22; return port >= 1 && port <= 65535 ? { user: m[1], host: m[2].replace(/^\[|\]$/g, ""), port } : null; };
// Macros, kept on this computer (Settings › Your data backs them up with the page's settings).
export const MAC_KEY = "netconfig.macros";
export const loadMacros = () => { try { const m = JSON.parse(localStorage.getItem(MAC_KEY) || "[]"); return Array.isArray(m) ? m : []; } catch (e) { return []; } };
export const saveMacros = (m) => { try { localStorage.setItem(MAC_KEY, JSON.stringify(m)); } catch (e) {} };
// A device asking for a password or secret: what is typed next is not written to the audit log.
export const PWPROMPT = /(pass(word|phrase|code)?|secret|pin|token|otp)[^\n]{0,40}[:>?]\s*$/i;
// Logon actions: one per line, "text to wait for => what to type" (a line without "=>" is typed straight away).
export const parseLogon = (txt) => String(txt || "").split(/\r?\n/).map(l => l.trim()).filter(l => l)
  .map(l => { const i = l.indexOf("=>"); return i < 0 ? { wait: "", send: l } : { wait: l.slice(0, i).trim(), send: l.slice(i + 2).trim() }; }).slice(0, 20);
export const cmdOf = (s) => s.proto === "telnet" ? `telnet ${s.host}${s.port && +s.port !== 23 ? ` ${s.port}` : ""}` : s.proto === "sftp" ? `sftp ${s.port && +s.port !== 22 ? `-P ${s.port} ` : ""}${s.user ? `${s.user}@` : ""}${s.host}`
  : s.proto === "ftp" ? `ftp ${s.host}${s.port && +s.port !== 21 ? ` ${s.port}` : ""}` : s.proto === "rdp" ? `mstsc /v:${s.host}${s.port && +s.port !== 3389 ? `:${s.port}` : ""}` : `ssh ${s.jump && parseJump(s.jump) ? `-J ${String(s.jump).trim()} ` : ""}${s.user ? `${s.user}@` : ""}${s.host}${s.port && +s.port !== 22 ? ` -p ${s.port}` : ""}`;
// The console cable from inside claude.ai (owner, 17 Nov 2026): claude.ai blocks USB serial ports for the pages it shows,
// so NetConfig gives a small console page (Talio Console) to open in Chrome or Edge on this computer.
export const BLOCKED = "This window isn't allowed to use USB serial ports.";
// NetConfig is a desktop app, where the console cable always works, so there is no separate terminal to install.
export function getConsole(_name, _baud, setNote) { setNote("Plug in the console cable, then press Connect."); }
// Open in my terminal app: ssh://, telnet://, sftp:// and ftp:// links open the program this computer uses for them.
export const urlOf = (s) => s.proto === "rdp" ? null : `${s.proto}://${s.user && s.proto !== "telnet" ? `${encodeURIComponent(s.user)}@` : ""}${s.host}${s.port && +s.port !== PORT[s.proto] ? `:${s.port}` : ""}`;
export const SET = "netconfig.settings";
// The Saved sessions list can be made wider or narrower by dragging its right edge (owner, 20 Dec 2026). The width is kept.
export const SIDE_KEY = "netconfig.sideWidth", SIDE_MIN = 180, SIDE_MAX = 560, SIDE_DEF = 320;
export const sideWidth = () => { try { const n = Number(localStorage.getItem(SIDE_KEY)); return n >= SIDE_MIN && n <= SIDE_MAX ? n : SIDE_DEF; } catch (e) { return SIDE_DEF; } };
export const settings = () => { try { return { fontSize: 13, baud: 9600, tftp: "", root: "C:\\TFTP-Root", ...JSON.parse(localStorage.getItem(SET) || "{}") }; } catch (e) { return { fontSize: 13, baud: 9600, tftp: "", root: "C:\\TFTP-Root" }; } };
export const clock = () => { const d = new Date(); return `${d.toLocaleDateString("en-GB")} ${d.toLocaleTimeString("en-GB")}.${Math.floor(d.getMilliseconds() / 100)}`; };


export { btn, pri, inp };
// menu: the menu on the left stays free beside the window (NetConfig.tsx lifts it above), so the window keeps clear of it.
export function Modal({ title, I, c, children, onClose, wide, narrow, top, menu, ok = "Close" }: any) {
  return <div className={`absolute inset-0 ${top ? "z-[70]" : "z-50"} grid place-items-center p-4 ${menu ? "pl-24" : ""}`} style={{ background: "rgba(0,0,0,.7)", backdropFilter: "blur(4px)" }} role="dialog" aria-modal={menu ? undefined : "true"} aria-label={title} id="ncfModal">
    <div className={`w-full ${wide ? "max-w-4xl" : narrow ? "max-w-xl" : "max-w-3xl"} rounded-xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh] border border-slate-700`} style={{ background: P.panel }}>
      <div className="px-5 py-3 flex items-center justify-between text-xs" style={{ background: P.bg, borderBottom: `1px solid ${P.line}` }}><h3 className="font-semibold flex items-center gap-2" style={{ color: c }}><I className="w-4 h-4" />{title}</h3>
        <button type="button" aria-label="Close" onClick={onClose} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button></div>
      <div className="p-6 space-y-4 overflow-y-auto flex-1 text-xs text-slate-300">{children}</div>
      <div className="px-5 py-3 flex justify-end text-xs" style={{ background: P.bg, borderTop: `1px solid ${P.line}` }}><button type="button" onClick={onClose} className={ok === "Close" ? btn : pri}>{ok}</button></div>
    </div></div>;
}

// Home (redesign, 6 Dec 2026): what to do next, the sessions used last, what needs a look, and the everyday tools.
