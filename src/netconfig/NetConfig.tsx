// @ts-nocheck
// NetConfig (owner, 16 Nov 2026): Secure Office's network admin app, laid out after the owner's mock-up of a
// MobaXterm-style workspace — a sessions tree on the left, tabs on the right, a status bar — but every part works:
// sessions per hotel, a terminal with the switch console cable (Web Serial), devices and the IP plan (VLANs,
// subnets, next free address), config backups with versions and differences, tools (subnet calculator, VLSM,
// MAC vendor), a config builder for Cisco, Aruba, MikroTik, Fortinet, Juniper and UniFi, an AI assistant (Claude)
// and an encrypted password vault. Shared records live in netconfig/d/… (administrators only); the vault is in
// each admin's own private records. A page in claude.ai can't open SSH or Telnet to a device, so those sessions
// give the command to run in your own terminal and keep everything else here.
import { useEffect, useMemo, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { S, bump } from "../lib/live";
import { useCol, newId, put, del, me } from "../suite/data";
import * as C from "./nc";
import { ArrowLeft, Network, TerminalSquare, Usb, Server, Router, Folder, FolderOpen, Plus, Search, X, Copy, Send, Bot, Calculator, Wrench, KeyRound, Lock, LockOpen, History, Globe, Trash2, Upload, Plug, Unplug, ListTree, HardDrive } from "lucide-react";

export const openNetConfig = () => { S.netconfig = true; S.secureOffice = false; S.hub = false; bump(); };
const closeNetConfig = () => { S.netconfig = false; S.secureOffice = true; bump(); };
const COL = { sessions: "netconfig/d/sessions", devices: "netconfig/d/devices", vlans: "netconfig/d/vlans", prefixes: "netconfig/d/prefixes", ips: "netconfig/d/ips", configs: "netconfig/d/configs" };
const hotelName = (i) => (S.HOTELS || [])[i] || "No hotel";
const ago = (iso) => { if (!iso) return "never"; const h = (Date.now() - new Date(iso).getTime()) / 36e5; return h < 1 ? "within the hour" : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`; };
const ROLES = ["Core switch", "Access switch", "Router", "Firewall", "Wi-Fi controller", "Access point", "Server", "UPS", "Other"];

export function NetConfig() {
  const night = S.theme === "dark";
  const P = night ? { bg: "#0A1020", panel: "#10182A", line: "#22304A", text: "#E8EDF7", muted: "#9AA6BD", inp: "#0F172A", term: "#0B0F19" } : { bg: "#F4F6FA", panel: "#FFFFFF", line: "#E1E6EF", text: "#0F172A", muted: "#55607A", inp: "#FFFFFF", term: "#0B0F19" };
  const sessions = useCol(COL.sessions), devices = useCol(COL.devices), vlans = useCol(COL.vlans), prefixes = useCol(COL.prefixes), ips = useCol(COL.ips), configs = useCol(COL.configs);
  const [tabs, setTabs] = useState([{ k: "home", t: "Home" }]), [cur, setCur] = useState("home"), [q, setQ] = useState(""), [shut, setShut] = useState({}), [note, setNote] = useState(""), [edit, setEdit] = useState(null);
  const [vault, setVault] = useState(undefined), [vkey, setVkey] = useState(null);
  useEffect(() => { C.vaultLoad().then(v => setVault(v || null)).catch(() => setVault(null)); }, []);
  // Esc belongs to the terminal (editors and pagers on the device use it), so it doesn't close NetConfig; Esc closes a dialog.
  useEffect(() => { const k = (e) => { if (e.key === "Escape" && edit) setEdit(null); }; document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k); }, [edit]);
  const openTab = (k, t) => { setTabs(ts => ts.some(x => x.k === k) ? ts : [...ts, { k, t }]); setCur(k); };
  const closeTab = (k) => { setTabs(ts => { const n = ts.filter(x => x.k !== k); if (cur === k) setCur(n.length ? n[n.length - 1].k : "home"); return n.length ? n : [{ k: "home", t: "Home" }]; }); };
  const consoles = useRef({});   // tab key → { write(text) } for Send to console
  const sendTo = (text) => { const c = consoles.current[cur] || Object.values(consoles.current).find(x => x.live && x.live()); if (!c) return setNote("Open a console session (connected by cable) to send commands to it."); c.write(text); setNote("Sent to the console."); };
  const shown = sessions.filter(s => !q.trim() || `${s.name} ${s.host} ${s.folder}`.toLowerCase().includes(q.trim().toLowerCase()));
  const tree = useMemo(() => { const t = {}; for (const s of shown) { const h = hotelName(s.hotel), f = s.folder || "Sessions"; ((t[h] = t[h] || {})[f] = t[h][f] || []).push(s); } return t; }, [shown]);
  const quick = () => { const m = q.trim().match(/^(?:(ssh|telnet):\/\/)?(?:([^@\s]+)@)?([\w.-]+)(?::(\d+))?$/i); if (!m) return setNote("Quick connect: type user@host or host:port.");
    const s = { id: `q-${newId()}`, name: m[3], proto: (m[1] || "ssh").toLowerCase(), user: m[2] || "", host: m[3], port: m[4] || "" }; openTab(`s:${s.id}`, s.name); setQuickS(x => ({ ...x, [s.id]: s })); setQ(""); };
  const [quickS, setQuickS] = useState({});
  const sessOf = (id) => sessions.find(s => s.id === id) || quickS[id];
  const btn = "nc2-btn inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-semibold", inp = "nc2-in h-8 rounded-md px-2 text-xs w-full";
  const RIB = [["s", "Session", Plus, () => setEdit({ kind: "session", v: { proto: "serial", baud: 9600, hotel: S.adminScope ?? 0 } })], ["devices", "Devices", HardDrive], ["ipam", "IP plan", ListTree], ["backups", "Backups", History], ["builder", "Config builder", Wrench], ["ai", "AI assistant", Bot], ["tools", "Tools", Calculator], ["vault", "Vault", KeyRound]];
  return <div className="shell fixed inset-0 z-50 flex flex-col" id="netConfig" role="dialog" aria-modal="true" aria-label="NetConfig" style={{ background: P.bg, color: P.text, fontFamily: "Manrope, Inter, system-ui, sans-serif" }}>
    <style>{`#netConfig .nc2-in{background:${P.inp};border:1px solid ${P.line};color:${P.text}}#netConfig .nc2-btn{border:1px solid ${P.line};background:${P.panel};color:${P.text}}#netConfig .nc2-btn:hover{border-color:#4F6BF5}
      #netConfig .nc2-btn:focus-visible,#netConfig .nc2-in:focus-visible,#netConfig .nc2-rib:focus-visible{outline:2px solid #4F6BF5;outline-offset:1px}#netConfig .nc2-rib:hover{background:${night ? "#18233B" : "#EEF2FF"}}
      #netConfig table td,#netConfig table th{border-bottom:1px solid ${P.line};padding:6px 8px;text-align:left;vertical-align:top}#netConfig pre{white-space:pre-wrap;word-break:break-word}`}</style>
    <header className="shrink-0 flex items-center gap-2 px-3 py-2" style={{ background: P.panel, borderBottom: `1px solid ${P.line}` }}>
      <button type="button" id="ncfBack" onClick={closeNetConfig} className="inline-flex items-center gap-1.5 h-8 px-2 rounded-lg text-xs font-semibold" style={{ color: P.muted }}><ArrowLeft className="w-4 h-4" />Secure Office</button>
      <span className="font-bold text-[15px] flex items-center gap-1.5"><TerminalSquare className="w-4 h-4" style={{ color: "#16A34A" }} />Net<span className="font-medium" style={{ color: P.muted }}>Config</span></span>
      <nav className="ml-3 flex gap-0.5 overflow-x-auto" aria-label="NetConfig">{RIB.map(([k, l, I, f]) => <button key={k} type="button" data-rib={k} onClick={f || (() => openTab(k, l))} className="nc2-rib flex flex-col items-center justify-center w-[72px] h-12 rounded-lg text-[10.5px] font-semibold shrink-0"><I className="w-5 h-5 mb-0.5" style={{ color: "#4F6BF5" }} />{l}</button>)}</nav>
    </header>
    {note && <div role="status" id="ncfNote" className="shrink-0 flex items-center justify-between px-3 py-1.5 text-xs" style={{ background: night ? "rgba(95,208,181,.14)" : "#E3F6F1", color: night ? "#6FD9BF" : "#0F7A62" }}><span>{note}</span><button type="button" aria-label="Dismiss" onClick={() => setNote("")}><X className="w-3.5 h-3.5" /></button></div>}
    <div className="flex-1 min-h-0 flex">
      <aside className="w-60 shrink-0 flex flex-col min-h-0" style={{ background: P.panel, borderRight: `1px solid ${P.line}` }}>
        <div className="p-2 space-y-1.5"><div className="relative"><Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2" style={{ color: P.muted }} />
          <input id="ncfQuick" className={`${inp} pl-7`} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") quick(); }} placeholder="Find a session, or user@host + Enter" aria-label="Find a session or quick connect" /></div></div>
        <div className="flex-1 overflow-y-auto px-1 pb-2 text-xs" id="ncfTree">
          {!sessions.length && <p className="p-2" style={{ color: P.muted }}>No sessions yet. Session adds one: a console cable, SSH or Telnet.</p>}
          {Object.entries(tree).map(([h, fs]) => <div key={h}><div className="px-2 pt-2 pb-1 font-bold" style={{ color: P.muted }}>{h}</div>
            {Object.entries(fs).map(([f, ss]) => { const k = `${h}/${f}`, closed = shut[k]; return <div key={f}>
              <button type="button" onClick={() => setShut({ ...shut, [k]: !closed })} className="w-full flex items-center gap-1.5 px-2 py-1 rounded-md text-left">{closed ? <Folder className="w-3.5 h-3.5" /> : <FolderOpen className="w-3.5 h-3.5" />}{f}</button>
              {!closed && ss.map(s => { const I = s.proto === "serial" ? Usb : s.proto === "telnet" ? Globe : TerminalSquare; return <button key={s.id} type="button" data-session={s.name} onClick={() => openTab(`s:${s.id}`, s.name)} onContextMenu={(e) => { e.preventDefault(); setEdit({ kind: "session", v: s }); }} className="w-full flex items-center gap-1.5 pl-6 pr-2 py-1 rounded-md text-left hover:opacity-80" title={`${s.proto.toUpperCase()} ${s.host || s.baud || ""}`}>
                <I className="w-3.5 h-3.5 shrink-0" style={{ color: s.proto === "serial" ? "#D97706" : "#16A34A" }} /><span className="truncate">{s.name}</span></button>; })}</div>; })}</div>)}
        </div>
      </aside>
      <main className="flex-1 min-w-0 flex flex-col min-h-0">
        <div className="shrink-0 flex overflow-x-auto" role="tablist" style={{ background: P.panel, borderBottom: `1px solid ${P.line}` }}>
          {tabs.map(t => <div key={t.k} className="flex items-center shrink-0" style={{ borderBottom: `2px solid ${cur === t.k ? "#4F6BF5" : "transparent"}` }}>
            <button type="button" role="tab" aria-selected={cur === t.k} data-tabk={t.k} onClick={() => setCur(t.k)} className="pl-3 pr-1 py-2 text-xs font-semibold" style={{ color: cur === t.k ? P.text : P.muted }}>{t.t}</button>
            {t.k !== "home" && <button type="button" aria-label={`Close ${t.t}`} onClick={() => closeTab(t.k)} className="px-1.5" style={{ color: P.muted }}><X className="w-3 h-3" /></button>}</div>)}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          {tabs.map(t => <div key={t.k} className="h-full" style={{ display: cur === t.k ? "block" : "none" }}>
            {t.k === "home" && <Home P={P} openTab={openTab} sessions={sessions} devices={devices} configs={configs} vault={vault} />}
            {t.k.startsWith("s:") && sessOf(t.k.slice(2)) && <Session P={P} s={sessOf(t.k.slice(2))} reg={(api) => { consoles.current[t.k] = api; }} vault={vault} vkey={vkey} setNote={setNote} btn={btn} inp={inp} />}
            {t.k === "devices" && <Devices P={P} rows={devices} configs={configs} sessions={sessions} setEdit={setEdit} btn={btn} openTab={openTab} />}
            {t.k === "ipam" && <Ipam P={P} vlans={vlans} prefixes={prefixes} ips={ips} setEdit={setEdit} btn={btn} inp={inp} />}
            {t.k === "backups" && <Backups P={P} devices={devices} configs={configs} btn={btn} inp={inp} setNote={setNote} />}
            {t.k === "builder" && <Builder P={P} vlans={vlans} prefixes={prefixes} btn={btn} inp={inp} sendTo={sendTo} setNote={setNote} />}
            {t.k === "ai" && <Ai P={P} btn={btn} inp={inp} sendTo={sendTo} setNote={setNote} />}
            {t.k === "tools" && <Tools P={P} btn={btn} inp={inp} />}
            {t.k === "vault" && <Vault P={P} vault={vault} setVault={setVault} vkey={vkey} setVkey={setVkey} btn={btn} inp={inp} setNote={setNote} />}
          </div>)}
        </div>
        <footer className="shrink-0 flex flex-wrap gap-x-4 gap-y-0.5 px-3 py-1 text-[11px]" style={{ background: P.panel, borderTop: `1px solid ${P.line}`, color: P.muted }} id="ncfStatus">
          <span>{sessions.length} sessions · {devices.length} devices</span><span>Vault: {vault === undefined ? "…" : !vault ? "not set up" : vkey ? "unlocked" : "locked"}</span>
          <span>Console cable: {"serial" in navigator ? "supported by this browser" : "not supported here (use Chrome or Edge on a computer)"}</span><span>Signed in as {me()}</span></footer>
      </main>
    </div>
    {edit && <Editor P={P} edit={edit} setEdit={setEdit} vault={vault} btn={btn} inp={inp} sessions={sessions} setNote={setNote} />}
  </div>;
}

function Home({ P, openTab, sessions, devices, configs, vault }) {
  const last = (id) => configs.filter(c => c.device === id).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
  const stale = devices.filter(d => { const l = last(d.id); return !l || (Date.now() - new Date(l.at).getTime()) > 7 * 864e5; });
  const card = "rounded-xl p-4 text-left space-y-1", st = { background: P.panel, border: `1px solid ${P.line}` };
  return <div className="p-5 max-w-5xl space-y-4" id="ncfHome">
    <h1 className="text-lg font-bold">NetConfig</h1>
    <p className="text-sm" style={{ color: P.muted }}>Sessions, devices, the IP plan and config backups for every hotel, with a console for the switch cable and tools that build configs.</p>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {[["devices", "Devices", `${devices.length} recorded`, HardDrive], ["backups", "Backups", stale.length ? `${stale.length} not backed up this week` : "All backed up this week", History], ["builder", "Config builder", "VLANs, trunks, DHCP, upgrades", Wrench], ["vault", "Vault", vault ? `${Object.keys(vault.items || {}).length} passwords` : "Not set up yet", KeyRound]].map(([k, t, d, I]) =>
        <button key={k} type="button" onClick={() => openTab(k, t)} className={card} style={st}><I className="w-5 h-5" style={{ color: "#4F6BF5" }} /><b className="block">{t}</b><span className="text-xs" style={{ color: stale.length && k === "backups" ? "#D97706" : P.muted }}>{d}</span></button>)}
    </div>
    <div className="rounded-xl p-4 text-xs space-y-1" style={st}><b className="text-sm">How sessions connect</b>
      <p><b>Console cable</b> (USB serial): connects from this page in Chrome or Edge on a computer. Choose the port when asked; the default is 9600 baud, 8N1.</p>
      <p><b>SSH and Telnet</b>: a page inside claude.ai can't open network connections to your devices, so the session shows the command to run in your own terminal, and copies its password from the vault. Paste a device's config into Backups to keep it.</p></div>
  </div>;
}

// ---------- a session tab: the terminal ----------
function Session({ P, s, reg, vault, vkey, setNote, btn, inp }) {
  const box = useRef(null), term = useRef(null), port = useRef(null), writer = useRef(null), [live, setLive] = useState(false), [err, setErr] = useState(""), [baud, setBaud] = useState(Number(s.baud) || 9600);
  useEffect(() => { const t = new Terminal({ fontSize: 13, fontFamily: "Menlo, Consolas, monospace", cursorBlink: true, theme: { background: P.term } }), fit = new FitAddon(); t.loadAddon(fit); t.open(box.current); term.current = t;
    const ro = new ResizeObserver(() => { try { fit.fit(); } catch (e) {} }); ro.observe(box.current);
    if (s.proto === "serial") t.writeln(`\x1b[33m${s.name}\x1b[0m — console cable. Press Connect and choose the USB serial port.`);
    else { const cmd = s.proto === "telnet" ? `telnet ${s.host}${s.port ? ` ${s.port}` : ""}` : `ssh ${s.user ? `${s.user}@` : ""}${s.host}${s.port && s.port !== "22" ? ` -p ${s.port}` : ""}`;
      t.writeln(`\x1b[36m${s.name}\x1b[0m — ${s.proto.toUpperCase()} to ${s.host}`); t.writeln(""); t.writeln("A page inside claude.ai can't open SSH or Telnet connections itself."); t.writeln("Run this in your own terminal:"); t.writeln(""); t.writeln(`  \x1b[32m${cmd}\x1b[0m`); t.writeln(""); t.writeln("Copy command and Copy password are above."); }
    t.onData(d => { if (writer.current) writer.current.write(new TextEncoder().encode(d)).catch(() => {}); });
    reg({ write: (text) => { if (writer.current) writer.current.write(new TextEncoder().encode(text.replace(/\n/g, "\r") + "\r")).catch(() => {}); else t.writeln("\r\n[not connected: commands weren't sent]"); }, live: () => !!writer.current });
    return () => { ro.disconnect(); disconnect(); t.dispose(); }; }, []);
  const connect = async () => { setErr("");
    if (!("serial" in navigator)) return setErr("This browser can't use a console cable. Use Chrome or Edge on a computer.");
    try { const p = await navigator.serial.requestPort(); await p.open({ baudRate: baud, dataBits: 8, stopBits: 1, parity: "none", flowControl: "none" }); port.current = p; writer.current = p.writable.getWriter(); setLive(true); term.current.writeln(`\r\n[connected at ${baud} baud]`);
      (async () => { const r = p.readable.getReader(); port.current.reader = r; try { for (;;) { const { value, done } = await r.read(); if (done) break; term.current.write(value); } } catch (e) {} finally { try { r.releaseLock(); } catch (e) {} } })(); }
    catch (e) { setErr(e && e.name === "NotFoundError" ? "No port was chosen." : e && e.name === "SecurityError" ? "This page isn't allowed to use serial ports here. Open Talio in its own browser tab (Chrome or Edge) to use the console cable." : (e && e.message) || "The port couldn't be opened."); } };
  const disconnect = async () => { try { if (port.current && port.current.reader) await port.current.reader.cancel(); } catch (e) {} try { writer.current && writer.current.releaseLock(); } catch (e) {} try { port.current && await port.current.close(); } catch (e) {} writer.current = null; port.current = null; setLive(false); };
  const cred = s.cred && vault && (vault.items || {})[s.cred];
  const secret = async () => { if (!cred) return null; if (!vkey) { setNote("Unlock the vault first (Vault)."); return null; } try { return await C.open(vkey, cred); } catch (e) { setNote("That password couldn't be read."); return null; } };
  const cmd = s.proto === "telnet" ? `telnet ${s.host}${s.port ? ` ${s.port}` : ""}` : `ssh ${s.user ? `${s.user}@` : ""}${s.host}${s.port && s.port !== "22" ? ` -p ${s.port}` : ""}`;
  return <div className="h-full flex flex-col" data-term={s.name}>
    <div className="shrink-0 flex flex-wrap items-center gap-2 p-2" style={{ borderBottom: `1px solid ${P.line}` }}>
      {s.proto === "serial" ? <>
        <select aria-label="Baud rate" className={`${inp} !w-28`} value={baud} onChange={(e) => setBaud(+e.target.value)} disabled={live}>{[9600, 19200, 38400, 57600, 115200].map(b => <option key={b} value={b}>{b} baud</option>)}</select>
        {!live ? <button type="button" className={btn} onClick={connect} data-connect><Plug className="w-4 h-4" />Connect</button> : <button type="button" className={btn} onClick={disconnect}><Unplug className="w-4 h-4" />Disconnect</button>}
        {cred && <button type="button" className={btn} onClick={async () => { const p = await secret(); if (p && writer.current) writer.current.write(new TextEncoder().encode(p + "\r")); }} disabled={!live}><KeyRound className="w-4 h-4" />Type password</button>}</>
        : <><button type="button" className={btn} onClick={() => { navigator.clipboard && navigator.clipboard.writeText(cmd); setNote("The command is copied."); }}><Copy className="w-4 h-4" />Copy command</button>
          {cred && <button type="button" className={btn} onClick={async () => { const p = await secret(); if (p) { navigator.clipboard && navigator.clipboard.writeText(p); setNote("The password is copied. Paste it when asked."); } }}><KeyRound className="w-4 h-4" />Copy password</button>}</>}
      <span className="text-xs" style={{ color: live ? "#16A34A" : P.muted }}>{s.proto === "serial" ? (live ? "Connected" : "Not connected") : `${s.proto.toUpperCase()} · ${s.host}${s.port ? `:${s.port}` : ""}`}</span>
      {err && <span role="alert" className="text-xs font-semibold" style={{ color: "#DC2626" }}>{err}</span>}
    </div>
    <div ref={box} className="flex-1 min-h-[300px] p-1" style={{ background: P.term }} />
  </div>;
}

// ---------- devices ----------
function Devices({ P, rows, configs, sessions, setEdit, btn, openTab }) {
  const last = (id) => configs.filter(c => c.device === id).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
  const [h, setH] = useState("");
  const list = rows.filter(d => h === "" || String(d.hotel) === h).sort((a, b) => `${a.hotel}${a.name}`.localeCompare(`${b.hotel}${b.name}`));
  return <div className="p-4 space-y-3" id="ncfDevices"><div className="flex flex-wrap items-center gap-2"><h2 className="font-bold">Devices</h2>
    <select aria-label="Hotel" className="nc2-in h-8 rounded-md px-2 text-xs" value={h} onChange={(e) => setH(e.target.value)}><option value="">All hotels</option>{(S.HOTELS || []).map((x, i) => <option key={i} value={i}>{x}</option>)}</select>
    <button type="button" id="ncfAddDevice" className={btn} onClick={() => setEdit({ kind: "device", v: { hotel: h === "" ? (S.adminScope ?? 0) : +h, role: "Access switch", vendor: "ios" } })}><Plus className="w-4 h-4" />Add device</button></div>
    {!list.length ? <p className="text-sm" style={{ color: P.muted }}>No devices yet. Add the switches, routers, firewalls and access points of each hotel.</p> :
    <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr><th>Name</th><th>Hotel</th><th>Role</th><th>Vendor / model</th><th>Management IP</th><th>Location</th><th>Firmware</th><th>Last backup</th><th></th></tr></thead>
      <tbody>{list.map(d => { const l = last(d.id), old = !l || Date.now() - new Date(l.at).getTime() > 7 * 864e5; return <tr key={d.id} data-device={d.name}><td className="font-semibold">{d.name}</td><td>{hotelName(d.hotel)}</td><td>{d.role}</td><td>{C.VENDORS[d.vendor] || d.vendor}{d.model ? ` · ${d.model}` : ""}</td><td className="font-mono">{d.ip}</td><td>{d.location}</td><td>{d.firmware}</td>
        <td style={{ color: old ? "#D97706" : "#16A34A" }}>{l ? ago(l.at) : "never"}</td><td className="whitespace-nowrap"><button type="button" className="underline" onClick={() => setEdit({ kind: "device", v: d })}>Edit</button> · <button type="button" className="underline" onClick={() => openTab("backups", "Backups")}>Backups</button></td></tr>; })}</tbody></table></div>}
  </div>;
}

// ---------- IP plan ----------
function Ipam({ P, vlans, prefixes, ips, setEdit, btn, inp }) {
  const [h, setH] = useState(String(S.adminScope ?? 0)), V = vlans.filter(v => String(v.hotel) === h).sort((a, b) => a.vid - b.vid), PF = prefixes.filter(p => String(p.hotel) === h), IP = ips.filter(i => String(i.hotel) === h);
  const used = (p) => IP.filter(i => C.contains(p.cidr, i.ip)), [free, setFree] = useState({});
  const starter = async () => { const plan = [[10, "Staff", "10.10.0.0/24"], [20, "Guest Wi-Fi", "10.20.0.0/22"], [30, "POS", "10.30.0.0/24"], [40, "PMS", "10.40.0.0/24"], [50, "Voice", "10.50.0.0/24"], [60, "IPTV", "10.60.0.0/23"], [70, "CCTV", "10.70.0.0/24"], [80, "Building / IoT", "10.80.0.0/24"], [99, "Management", "10.99.0.0/24"]];
    for (const [vid, name, cidr] of plan) { if (V.some(v => v.vid === vid)) continue; const id = newId(); await put(COL.vlans, id, { hotel: +h, vid, name }, `NetConfig VLAN ${vid}`); const s = C.subnet(cidr); await put(COL.prefixes, newId(), { hotel: +h, cidr: s.cidr, vlan: vid, name, gateway: s.first }, `NetConfig ${s.cidr}`); } };
  return <div className="p-4 space-y-4" id="ncfIpam"><div className="flex flex-wrap items-center gap-2"><h2 className="font-bold">IP plan</h2>
    <select aria-label="Hotel" className="nc2-in h-8 rounded-md px-2 text-xs" value={h} onChange={(e) => setH(e.target.value)}>{(S.HOTELS || []).map((x, i) => <option key={i} value={i}>{x}</option>)}</select>
    <button type="button" className={btn} onClick={() => setEdit({ kind: "vlan", v: { hotel: +h } })}><Plus className="w-4 h-4" />VLAN</button><button type="button" className={btn} onClick={() => setEdit({ kind: "prefix", v: { hotel: +h } })}><Plus className="w-4 h-4" />Subnet</button>
    <button type="button" className={btn} onClick={() => setEdit({ kind: "ip", v: { hotel: +h } })}><Plus className="w-4 h-4" />IP address</button>
    {!V.length && <button type="button" id="ncfStarter" className={btn} onClick={starter}>Start from the hotel plan</button>}</div>
    {!V.length && <p className="text-xs" style={{ color: P.muted }}>The hotel plan adds Staff 10, Guest Wi-Fi 20, POS 30, PMS 40, Voice 50, IPTV 60, CCTV 70, Building 80 and Management 99, each with a subnet. Change any of them afterwards.</p>}
    {PF.length > 0 && <div className="overflow-x-auto"><table className="w-full text-xs" id="ncfPrefixes"><thead><tr><th>VLAN</th><th>Name</th><th>Subnet</th><th>Gateway</th><th>Used</th><th>Next free</th><th></th></tr></thead><tbody>
      {[...PF].sort((a, b) => (a.vlan || 0) - (b.vlan || 0)).map(p => { const s = C.subnet(p.cidr), u = used(p).length, pct = s ? Math.round(100 * u / Math.max(1, s.hosts)) : 0, nf = free[p.id];
        return <tr key={p.id} data-prefix={p.cidr}><td>{p.vlan}</td><td>{p.name}</td><td className="font-mono">{p.cidr}</td><td className="font-mono">{p.gateway}</td><td>{u} of {s ? s.hosts : "?"} ({pct}%)</td>
          <td className="font-mono">{nf || <button type="button" className="underline" onClick={() => setFree({ ...free, [p.id]: C.nextFree(p.cidr, [p.gateway, ...used(p).map(i => i.ip)]) || "full" })}>Find</button>}</td>
          <td><button type="button" className="underline" onClick={() => setEdit({ kind: "prefix", v: p })}>Edit</button></td></tr>; })}</tbody></table></div>}
    {IP.length > 0 && <div className="overflow-x-auto"><h3 className="font-semibold text-sm mb-1">Addresses</h3><table className="w-full text-xs"><thead><tr><th>IP</th><th>Name</th><th>MAC</th><th>Subnet</th><th></th></tr></thead><tbody>
      {[...IP].sort((a, b) => (C.subnet(a.ip + "/32") || {}).netInt - (C.subnet(b.ip + "/32") || {}).netInt).map(i => <tr key={i.id}><td className="font-mono">{i.ip}</td><td>{i.name}</td><td className="font-mono">{i.mac}</td><td>{(PF.find(p => C.contains(p.cidr, i.ip)) || {}).cidr || <span style={{ color: "#D97706" }}>outside every subnet</span>}</td>
        <td><button type="button" className="underline" onClick={() => setEdit({ kind: "ip", v: i })}>Edit</button></td></tr>)}</tbody></table></div>}
  </div>;
}

// ---------- config backups ----------
function Backups({ P, devices, configs, btn, inp, setNote }) {
  const [dev, setDev] = useState(devices[0] ? devices[0].id : ""), [text, setText] = useState(""), [a, setA] = useState(null), [b, setB] = useState(null);
  const vers = configs.filter(c => c.device === dev).sort((x, y) => String(y.at).localeCompare(String(x.at)));
  const D = devices.find(d => d.id === dev);
  const keep = async () => { if (!D) return; const t = C.clean(text); if (!t) return setNote("Paste the device's configuration first.");
    const h = await C.hash(t); if (vers[0] && vers[0].hash === h) return setNote(`No change since ${ago(vers[0].at)}: nothing new kept.`);
    await put(COL.configs, newId(), { device: D.id, hotel: D.hotel, at: new Date().toISOString(), by: me(), text: t.slice(0, 200000), hash: h, lines: t.split("\n").length }, `NetConfig backup ${D.name}`); setText(""); setNote(`A new version of ${D.name}'s config is kept.`); };
  const pick = (f) => { if (!f) return; if (f.size > 400000) return setNote("That file is too large for a config (over 400 KB)."); f.text().then(setText); };
  const A = vers.find(v => v.id === a) || vers[1], B = vers.find(v => v.id === b) || vers[0], parts = A && B && A.id !== B.id ? C.diff(A.text, B.text) : null;
  return <div className="p-4 space-y-3" id="ncfBackups"><div className="flex flex-wrap items-center gap-2"><h2 className="font-bold">Config backups</h2>
    <select aria-label="Device" className={`${inp} !w-64`} value={dev} onChange={(e) => { setDev(e.target.value); setA(null); setB(null); }}><option value="">Choose a device</option>{devices.map(d => <option key={d.id} value={d.id}>{hotelName(d.hotel)} · {d.name}</option>)}</select></div>
    {!devices.length && <p className="text-xs" style={{ color: P.muted }}>Add devices first (Devices).</p>}
    {D && <div className="grid gap-3 lg:grid-cols-2">
      <div className="space-y-2"><p className="text-xs" style={{ color: P.muted }}>Paste the output of <code>show running-config</code> (Cisco, Aruba), <code>/export</code> (MikroTik), <code>show full-configuration</code> (FortiGate) or <code>show configuration | display set</code> (Juniper), or choose a saved file. A version is kept only when the config changed; clock and uptime lines are ignored.</p>
        <textarea id="ncfConfig" className="nc2-in w-full h-56 rounded-md p-2 text-xs font-mono" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the configuration here" />
        <div className="flex gap-2"><button type="button" id="ncfKeep" className={btn} onClick={keep}><History className="w-4 h-4" />Keep this version</button><label className={`${btn} cursor-pointer`}><Upload className="w-4 h-4" />Choose file<input type="file" hidden accept=".txt,.cfg,.conf,.rsc,.log,text/plain" onChange={(e) => pick(e.target.files[0])} /></label></div>
        <table className="w-full text-xs" id="ncfVersions"><thead><tr><th>Kept</th><th>By</th><th>Lines</th><th>Compare</th></tr></thead><tbody>{vers.map(v => <tr key={v.id}><td>{new Date(v.at).toLocaleString()}</td><td>{v.by}</td><td>{v.lines}</td>
          <td className="whitespace-nowrap"><label><input type="radio" name="ncfA" checked={(A || {}).id === v.id} onChange={() => setA(v.id)} /> from</label> <label><input type="radio" name="ncfB" checked={(B || {}).id === v.id} onChange={() => setB(v.id)} /> to</label></td></tr>)}</tbody></table>
        {!vers.length && <p className="text-xs" style={{ color: P.muted }}>No versions kept yet.</p>}</div>
      <div className="space-y-1"><b className="text-sm">What changed</b>{!parts ? <p className="text-xs" style={{ color: P.muted }}>{vers.length < 2 ? "Keep two versions to compare them." : "Choose two different versions."}</p> :
        <pre className="text-[11px] font-mono rounded-md p-2 max-h-[60vh] overflow-y-auto" id="ncfDiff" style={{ background: P.inp, border: `1px solid ${P.line}` }}>{parts.map((p, i) => p.added || p.removed ? <span key={i} style={{ display: "block", background: p.added ? "rgba(22,163,74,.18)" : "rgba(220,38,38,.18)" }}>{p.value.replace(/\n$/, "").split("\n").map(l => `${p.added ? "+ " : "- "}${l}`).join("\n")}</span>
          : <span key={i} style={{ display: "block", opacity: 0.55 }}>{p.value.split("\n").length > 7 ? `  … ${p.value.split("\n").length - 1} lines the same …` : p.value.replace(/\n$/, "").split("\n").map(l => `  ${l}`).join("\n")}</span>)}</pre>}</div></div>}
  </div>;
}

// ---------- config builder ----------
function Builder({ P, vlans, prefixes, btn, inp, sendTo, setNote }) {
  const [o, setO] = useState({ vendor: "ios", task: "vlans", hotel: String(S.adminScope ?? 0), vlan: "", port: "", native: 1, allowed: "", network: "", gateway: "", dns: "8.8.8.8", tftp: "", file: "", hostname: "", user: "" });
  const V = vlans.filter(v => String(v.hotel) === o.hotel).sort((a, b) => a.vid - b.vid).map(v => ({ id: v.vid, name: v.name }));
  const pf = prefixes.find(p => String(p.hotel) === o.hotel && String(p.vlan) === String(o.vlan || (V[0] || {}).id));
  const out = C.generate(o.vendor, o.task, { ...o, vlans: V.length ? V : [{ id: 10, name: "Staff" }, { id: 20, name: "Guest" }], allowed: String(o.allowed).split(/[ ,]+/).map(Number).filter(Boolean), gateway: o.gateway || (pf ? `${pf.gateway}/${pf.cidr.split("/")[1]}` : ""), network: o.network || (pf ? pf.cidr : ""), router: pf && pf.gateway });
  const f = (k, label, ph = "") => <label className="block space-y-1"><span>{label}</span><input aria-label={label} className={inp} value={o[k]} placeholder={ph} onChange={(e) => setO({ ...o, [k]: e.target.value })} /></label>;
  const need = { vlans: [], trunk: ["port", "allowed", "native"], access: ["port", "vlan"], svi: ["vlan", "gateway"], dhcp: ["vlan", "network", "dns"], upgrade: ["tftp", "file"], harden: ["hostname", "user"] }[o.task];
  const LBL = { port: ["Port", "Gi1/0/1, 1/1/1, ether2…"], allowed: ["Allowed VLANs", "empty: every VLAN of the hotel"], native: ["Native VLAN", "1"], vlan: ["VLAN", ""], gateway: ["Gateway address/prefix", "10.10.0.1/24"], network: ["Pool network", "10.10.0.0/24"], dns: ["DNS server", "8.8.8.8"], tftp: ["TFTP server", "10.99.0.5"], file: ["Firmware file", "image.bin"], hostname: ["Hostname", "SW1"], user: ["Admin user", "netadmin"] };
  return <div className="p-4 grid gap-4 lg:grid-cols-[18rem_1fr]" id="ncfBuilder">
    <div className="space-y-2 text-xs"><h2 className="font-bold text-sm">Config builder</h2>
      <label className="block space-y-1"><span>Vendor</span><select id="ncfVendor" className={inp} value={o.vendor} onChange={(e) => setO({ ...o, vendor: e.target.value })}>{Object.entries(C.VENDORS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="block space-y-1"><span>Task</span><select id="ncfTask" className={inp} value={o.task} onChange={(e) => setO({ ...o, task: e.target.value })}>{Object.entries(C.TASKS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="block space-y-1"><span>Hotel (its VLANs and subnets)</span><select className={inp} value={o.hotel} onChange={(e) => setO({ ...o, hotel: e.target.value })}>{(S.HOTELS || []).map((x, i) => <option key={i} value={i}>{x}</option>)}</select></label>
      {!V.length && <p style={{ color: P.muted }}>This hotel has no VLANs in the IP plan yet, so an example (10 Staff, 20 Guest) is used.</p>}
      {need.map(k => k === "vlan" ? <label key={k} className="block space-y-1"><span>VLAN</span><select className={inp} value={o.vlan} onChange={(e) => setO({ ...o, vlan: e.target.value })}>{(V.length ? V : [{ id: 10, name: "Staff" }]).map(v => <option key={v.id} value={v.id}>{v.id} {v.name}</option>)}</select></label> : <div key={k}>{f(k, ...LBL[k])}</div>)}
    </div>
    <div className="space-y-2 min-w-0"><pre id="ncfOut" className="text-xs font-mono rounded-lg p-3 min-h-[12rem]" style={{ background: P.term, color: "#D1FAE5" }}>{out}</pre>
      <div className="flex flex-wrap gap-2"><button type="button" className={btn} onClick={() => { navigator.clipboard && navigator.clipboard.writeText(out); setNote("The config is copied."); }}><Copy className="w-4 h-4" />Copy</button>
        <button type="button" className={btn} onClick={() => sendTo(out)}><Send className="w-4 h-4" />Send to console</button></div>
      <p className="text-xs" style={{ color: P.muted }}>Follows each vendor's documented commands. Check them against the firmware on your device, and try them on one port first.</p></div>
  </div>;
}

// ---------- AI assistant (Claude) ----------
function Ai({ P, btn, inp, sendTo, setNote }) {
  const [o, setO] = useState({ vendor: "Cisco Catalyst 9300", task: "Initial setup and VLAN trunking", extra: "", out: "", busy: false });
  const go = async () => { if (!S.sample) return setNote("AI isn't available in this view. Open Talio inside claude.ai to use it.");
    setO(x => ({ ...x, busy: true, out: "" }));
    try { const r = await S.sample(`You are a senior network engineer for a hotel group in Laos. Device: ${o.vendor}. Task: ${o.task}. ${o.extra ? `Requirements: ${o.extra}.` : ""}\nGive: 1) a short step-by-step guide, 2) the complete CLI in one code block, 3) the commands to verify it. Use the vendor's current CLI syntax, keep management on its own VLAN, and say what to check before applying it in production.`, { modelTier: "default", cache: false, onText: ({ text }) => setO(x => ({ ...x, out: text })) });
      setO(x => ({ ...x, out: r.text, busy: false })); }
    catch (e) { setO(x => ({ ...x, busy: false, out: e && e.code === "not_granted" ? "AI wasn't allowed for this page." : e && e.code === "rate_limited" ? "Claude is busy. Try again in a minute." : (e && e.message) || "Claude couldn't answer." })); } };
  const code = (o.out.match(/```[a-z]*\n([\s\S]*?)```/) || [])[1] || "";
  return <div className="p-4 grid gap-4 lg:grid-cols-[18rem_1fr]" id="ncfAi">
    <div className="space-y-2 text-xs"><h2 className="font-bold text-sm">AI assistant</h2>
      <label className="block space-y-1"><span>Switch, router or firewall</span><input list="ncfModels" className={inp} value={o.vendor} onChange={(e) => setO({ ...o, vendor: e.target.value })} /><datalist id="ncfModels">{["Cisco Catalyst 9300", "Cisco Catalyst 2960-X", "Cisco ISR 1100", "Aruba CX 6300", "Aruba Instant On 1930", "HPE 2930F", "MikroTik CRS326", "MikroTik hEX S", "FortiGate 60F", "FortiSwitch 124F", "Juniper EX2300", "Ubiquiti UniFi USW-Pro-24", "TP-Link Omada SG3428", "Huawei S5735"].map(m => <option key={m} value={m} />)}</datalist></label>
      <label className="block space-y-1"><span>Task</span><input list="ncfAiTasks" className={inp} value={o.task} onChange={(e) => setO({ ...o, task: e.target.value })} /><datalist id="ncfAiTasks">{["Initial setup and VLAN trunking", "Access ports with spanning tree protection", "Inter-VLAN routing and default gateway", "DHCP pools for staff and guest", "Guest Wi-Fi isolated from POS and PMS (PCI)", "Firmware upgrade from a TFTP server", "OSPF between core and firewall", "Access lists for the management VLAN", "IPTV multicast (IGMP snooping and querier)", "Syslog and NTP to the management server"].map(m => <option key={m} value={m} />)}</datalist></label>
      <label className="block space-y-1"><span>Anything else</span><textarea className="nc2-in w-full h-24 rounded-md p-2 text-xs" value={o.extra} onChange={(e) => setO({ ...o, extra: e.target.value.slice(0, 1500) })} placeholder="VLAN numbers, port ranges, addresses…" /></label>
      <button type="button" id="ncfAiGo" className={btn} disabled={o.busy} onClick={go} style={{ background: "#4F6BF5", color: "#fff", borderColor: "#4F6BF5" }}><Bot className="w-4 h-4" />{o.busy ? "Working…" : "Ask Claude"}</button></div>
    <div className="space-y-2 min-w-0"><pre id="ncfAiOut" className="text-xs rounded-lg p-3 min-h-[12rem]" style={{ background: P.inp, border: `1px solid ${P.line}` }}>{o.out || (o.busy ? "Thinking…" : "The guide and the commands appear here.")}</pre>
      {code && <div className="flex gap-2"><button type="button" className={btn} onClick={() => { navigator.clipboard && navigator.clipboard.writeText(code); setNote("The commands are copied."); }}><Copy className="w-4 h-4" />Copy commands</button><button type="button" className={btn} onClick={() => sendTo(code)}><Send className="w-4 h-4" />Send to console</button></div>}
      <p className="text-xs" style={{ color: P.muted }}>Claude's answer can be wrong. Read the commands before you send them to a device.</p></div>
  </div>;
}

// ---------- tools ----------
function Tools({ P, btn, inp }) {
  const [c, setC] = useState("10.10.0.25/24"), s = C.subnet(c), [base, setBase] = useState("10.0.0.0/16"), [needs, setNeeds] = useState("Guest Wi-Fi 600\nStaff 120\nIPTV 300\nPOS 30\nManagement 20"), [mac, setMac] = useState(""), [mv, setMv] = useState(null);
  const plan = C.vlsm(base, needs.split("\n").map(l => { const m = l.trim().match(/^(.*?)\s+(\d+)$/); return m ? { name: m[1], hosts: +m[2] } : null; }).filter(Boolean));
  const card = { background: P.panel, border: `1px solid ${P.line}` };
  return <div className="p-4 grid gap-4 lg:grid-cols-3 text-xs" id="ncfTools">
    <section className="rounded-xl p-3 space-y-2" style={card}><h2 className="font-bold text-sm">Subnet calculator</h2><input id="ncfCidr" className={inp} value={c} onChange={(e) => setC(e.target.value)} placeholder="10.10.0.25/24 or 10.10.0.25 255.255.255.0" />
      {s ? <table className="w-full" id="ncfSubnet"><tbody>{[["Network", s.cidr], ["Mask", s.mask], ["Wildcard", s.wildcard], ["First host", s.first], ["Last host", s.last], ["Broadcast", s.broadcast], ["Usable hosts", s.hosts.toLocaleString()], ["Type", s.kind]].map(([k, v]) => <tr key={k}><th className="font-semibold">{k}</th><td className="font-mono">{v}</td></tr>)}</tbody></table> : <p style={{ color: "#DC2626" }}>Type an address with /prefix or a mask.</p>}</section>
    <section className="rounded-xl p-3 space-y-2" style={card}><h2 className="font-bold text-sm">VLSM planner</h2><input aria-label="Network to split" className={inp} value={base} onChange={(e) => setBase(e.target.value)} />
      <textarea aria-label="Networks and hosts" className="nc2-in w-full h-24 rounded-md p-2 font-mono" value={needs} onChange={(e) => setNeeds(e.target.value)} />
      {plan.err && <p style={{ color: "#DC2626" }}>{plan.err}</p>}
      {plan.out && <table className="w-full" id="ncfVlsm"><thead><tr><th>Network</th><th>Hosts</th><th>Subnet</th><th>Gateway</th></tr></thead><tbody>{plan.out.map(x => <tr key={x.name}><td>{x.name}</td><td>{x.hosts} / {x.hosts > 0 ? (x.size - 2) : ""}</td><td className="font-mono">{x.cidr}</td><td className="font-mono">{x.first}</td></tr>)}</tbody></table>}
      {plan.out && !plan.err && <p style={{ color: P.muted }}>Uses {plan.used.toLocaleString()} of {plan.total.toLocaleString()} addresses.</p>}</section>
    <section className="rounded-xl p-3 space-y-2" style={card}><h2 className="font-bold text-sm">MAC vendor lookup</h2><div className="flex gap-2"><input id="ncfMac" className={inp} value={mac} onChange={(e) => setMac(e.target.value)} placeholder="00:1A:2B:3C:4D:5E" onKeyDown={(e) => { if (e.key === "Enter") C.macVendor(mac).then(setMv).catch(x => setMv({ err: x.message })); }} />
      <button type="button" className={btn} id="ncfMacGo" onClick={() => C.macVendor(mac).then(setMv).catch(x => setMv({ err: x.message }))}>Look up</button></div>
      {mv && <p id="ncfMacOut" style={{ color: mv.err ? "#DC2626" : P.text }}>{mv.err || <><b>{mv.vendor}</b> <span style={{ color: P.muted }}>({mv.prefix})</span></>}</p>}
      <p style={{ color: P.muted }}>From the IEEE registry (via the BSD-licensed oui-data list).</p></section>
  </div>;
}

// ---------- vault ----------
function Vault({ P, vault, setVault, vkey, setVkey, btn, inp, setNote }) {
  const [pass, setPass] = useState(""), [pass2, setPass2] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [n, setN] = useState({ label: "", user: "", secret: "" });
  const run = async (f) => { setErr(""); setBusy(true); try { await f(); } catch (e) { setErr((e && e.message) || "That didn't work."); } setBusy(false); };
  if (vault === undefined) return <p className="p-4 text-xs">Loading…</p>;
  return <div className="p-4 max-w-xl space-y-3 text-xs" id="ncfVault"><h2 className="font-bold text-sm">Password vault</h2>
    <p style={{ color: P.muted }}>Device passwords are encrypted in this browser with your master password (PBKDF2 600,000 rounds, AES-256-GCM) and kept in your own private records. Talio never stores the master password, so nobody else, not even an administrator, can read them. If you forget it, the passwords can't be recovered.</p>
    {!vault ? <div className="space-y-2"><input type="password" id="ncfPass" className={inp} value={pass} onChange={(e) => setPass(e.target.value)} placeholder="New master password (10+ characters)" autoComplete="new-password" />
        <input type="password" id="ncfPass2" className={inp} value={pass2} onChange={(e) => setPass2(e.target.value)} placeholder="Type it again" autoComplete="new-password" />
        <button type="button" id="ncfCreate" className={btn} disabled={busy} onClick={() => run(async () => { if (pass !== pass2) throw new Error("The two passwords aren't the same."); const r = await C.vaultCreate(pass); setVault(r.v); setVkey(r.key); setPass(""); setPass2(""); setNote("The vault is ready and unlocked."); })}><Lock className="w-4 h-4" />Create vault</button></div>
      : !vkey ? <div className="flex gap-2"><input type="password" id="ncfPass" className={inp} value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Master password" autoComplete="current-password" onKeyDown={(e) => { if (e.key === "Enter") document.getElementById("ncfUnlock").click(); }} />
        <button type="button" id="ncfUnlock" className={btn} disabled={busy} onClick={() => run(async () => { setVkey(await C.vaultUnlock(vault, pass)); setPass(""); })}><LockOpen className="w-4 h-4" />{busy ? "Unlocking…" : "Unlock"}</button></div>
      : <div className="space-y-3"><div className="flex items-center gap-2"><span style={{ color: "#16A34A" }} className="font-semibold">Unlocked</span><button type="button" className={btn} onClick={() => setVkey(null)}><Lock className="w-4 h-4" />Lock</button></div>
        <table className="w-full" id="ncfCreds"><thead><tr><th>Name</th><th>User</th><th></th></tr></thead><tbody>{Object.entries(vault.items || {}).map(([id, c]) => <tr key={id}><td>{c.label}</td><td>{c.user}</td>
          <td className="whitespace-nowrap"><button type="button" className="underline" onClick={async () => { const p = await C.open(vkey, c); navigator.clipboard && navigator.clipboard.writeText(p); setNote(`${c.label}: the password is copied.`); }}>Copy password</button> · <button type="button" className="underline" onClick={() => run(async () => setVault(await C.vaultDel(vault, id)))}>Remove</button></td></tr>)}</tbody></table>
        <div className="grid grid-cols-3 gap-1.5"><input aria-label="Name" className={inp} value={n.label} onChange={(e) => setN({ ...n, label: e.target.value.slice(0, 60) })} placeholder="Name (e.g. Core switches)" /><input aria-label="User" className={inp} value={n.user} onChange={(e) => setN({ ...n, user: e.target.value.slice(0, 60) })} placeholder="User" autoComplete="off" />
          <input aria-label="Password" type="password" className={inp} value={n.secret} onChange={(e) => setN({ ...n, secret: e.target.value })} placeholder="Password" autoComplete="new-password" /></div>
        <button type="button" id="ncfAddCred" className={btn} disabled={busy || !n.label || !n.secret} onClick={() => run(async () => { setVault(await C.vaultPut(vkey, vault, newId(), n)); setN({ label: "", user: "", secret: "" }); })}><Plus className="w-4 h-4" />Add password</button></div>}
    {err && <p role="alert" style={{ color: "#DC2626" }} className="font-semibold">{err}</p>}
  </div>;
}

// ---------- add / edit dialog ----------
function Editor({ P, edit, setEdit, vault, btn, inp, sessions, setNote }) {
  const [v, setV] = useState({ ...edit.v }), [err, setErr] = useState(""), k = edit.kind, isNew = !edit.v.id;
  const F = (key, label, ph = "", type = "text") => <label className="block space-y-1"><span>{label}</span><input aria-label={label} type={type} className={inp} value={v[key] ?? ""} placeholder={ph} onChange={(e) => setV({ ...v, [key]: e.target.value })} /></label>;
  const H = <label className="block space-y-1"><span>Hotel</span><select aria-label="Hotel" className={inp} value={v.hotel ?? ""} onChange={(e) => setV({ ...v, hotel: e.target.value === "" ? "" : +e.target.value })}>{(S.HOTELS || []).map((x, i) => <option key={i} value={i}>{x}</option>)}</select></label>;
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
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Connection">{[["serial", "Console cable", Usb], ["ssh", "SSH", TerminalSquare], ["telnet", "Telnet", Globe]].map(([p, l, I]) => <label key={p} className={`${btn} cursor-pointer`} style={{ borderColor: v.proto === p ? "#4F6BF5" : P.line }}><input type="radio" className="sr-only" name="ncfProto" checked={v.proto === p} onChange={() => setV({ ...v, proto: p })} /><I className="w-4 h-4" />{l}</label>)}</div>
        {F("name", "Session name", "Core switch console")}{H}{F("folder", "Folder", "Core, Floor 3, Firewalls…")}
        {v.proto === "serial" ? <label className="block space-y-1"><span>Baud rate</span><select className={inp} value={v.baud || 9600} onChange={(e) => setV({ ...v, baud: +e.target.value })}>{[9600, 19200, 38400, 57600, 115200].map(b => <option key={b} value={b}>{b}{b === 9600 ? " (Cisco, Aruba, Juniper consoles)" : b === 115200 ? " (MikroTik, Fortinet many models)" : ""}</option>)}</select></label>
          : <>{F("host", "Host or IP", "10.99.0.11")}{F("port", "Port", v.proto === "telnet" ? "23" : "22")}{F("user", "User", "netadmin")}</>}
        <label className="block space-y-1"><span>Password from the vault</span><select aria-label="Password from the vault" className={inp} value={v.cred || ""} onChange={(e) => setV({ ...v, cred: e.target.value })}><option value="">None</option>{Object.entries((vault && vault.items) || {}).map(([id, c]) => <option key={id} value={id}>{c.label}{c.user ? ` (${c.user})` : ""}</option>)}</select></label>
        {!vault && <p style={{ color: P.muted }}>Set up the Vault to keep device passwords encrypted.</p>}</>}
      {k === "device" && <>{F("name", "Name", "Core-SW-01")}{H}<label className="block space-y-1"><span>Role</span><select className={inp} value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })}>{ROLES.map(r => <option key={r}>{r}</option>)}</select></label>
        <label className="block space-y-1"><span>Vendor</span><select className={inp} value={v.vendor} onChange={(e) => setV({ ...v, vendor: e.target.value })}>{Object.entries(C.VENDORS).map(([a, b]) => <option key={a} value={a}>{b}</option>)}<option value="other">Other</option></select></label>
        {F("model", "Model", "C9300-24P")}{F("ip", "Management IP", "10.99.0.11")}{F("location", "Location", "Server room, rack 1")}{F("serial", "Serial number")}{F("firmware", "Firmware version", "17.09.04a")}</>}
      {k === "vlan" && <>{H}{F("vid", "VLAN ID", "10", "number")}{F("name", "Name", "Staff")}</>}
      {k === "prefix" && <>{H}{F("cidr", "Subnet", "10.10.0.0/24")}{F("vlan", "VLAN", "10", "number")}{F("name", "Name", "Staff")}{F("gateway", "Gateway", "first address if empty")}</>}
      {k === "ip" && <>{H}{F("ip", "IP address", "10.10.0.20")}{F("name", "Name", "Front desk printer")}{F("mac", "MAC address", "00:1A:2B:3C:4D:5E")}</>}
      {err && <p role="alert" className="font-semibold" style={{ color: "#DC2626" }}>{err}</p>}
      <div className="flex justify-between gap-2">{!isNew ? <button type="button" className={btn} onClick={remove}><Trash2 className="w-4 h-4" />Remove</button> : <span />}
        <span className="flex gap-2"><button type="button" className={btn} onClick={() => setEdit(null)}>Cancel</button><button type="submit" id="ncfSave" className={btn} style={{ background: "#4F6BF5", color: "#fff", borderColor: "#4F6BF5" }}>Save</button></span></div>
    </form></div>;
}
