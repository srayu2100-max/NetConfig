// NetConfig's network tools for real, in the desktop app (owner, 5 Dec 2026: "X Server it is the Tftpd64 … please make it
// working"; "IP Scann, i want, the curent one not working well" with a picture of LanScan; the Network Toolbox "not
// practical, and not use full"). The desktop app (electron/nettools.js, window.netconfigDesktop.net) pings,
// traces, scans and runs the TFTP and Syslog servers from this computer; these screens show it. In a browser none of
// this exists (desktopNet() is null) and NetConfig keeps its own screens.
import { useEffect, useRef, useState } from "react";
import { Play, Square, FolderOpen, Download, Server, ScrollText, Copy } from "lucide-react";
import { S } from "../../lib/live";
import { desktop } from "../../lib/desktop";
import * as C from "../nc";
import { kindOf } from "./References";
import { P, inp, btn } from "../theme";
import { DhcpProvisioning, FileServer, SyslogRules, sysDefaults } from "./ServersPro";
import { IperfServer } from "./Toolkit";

export const desktopNet = () => { const d = desktop(); return d && d.net ? d.net : null; };
const ipNum = (ip) => String(ip || "").split(".").reduce((n, x) => n * 256 + (+x || 0), 0);
const fmt = (n) => n == null ? "" : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`;
const hhmmss = (t) => new Date(t).toLocaleTimeString("en-GB");
async function saveText(name, text, type = "text/plain") {
  const data = new Blob([text], { type });
  if (S.downloads) await S.downloads.save({ filename: name, data }); else { const a = document.createElement("a"); a.href = URL.createObjectURL(data); a.download = name; a.click(); }
}
function Bar({ done, total, label }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return <div className="space-y-1" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
    <div className="flex justify-between text-[11px] text-slate-400"><span>{label}</span><span className="mono">{done} / {total} · {pct}%</span></div>
    <div className="h-1.5 rounded bg-slate-800 overflow-hidden"><div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} /></div></div>;
}

// ---------- Ping, Traceroute and Port Scanner in the Network Toolbox ----------
// kind: "ping" | "traceroute" | "portscanner". Runs from this computer and shows each line as it comes.
export function RealTool({ kind, host, setHost, autoRun = false, onAuto = () => {} }) {
  const N = desktopNet(), [lines, setLines] = useState([]), [job, setJob] = useState(null), [prog, setProg] = useState(null), [ports, setPorts] = useState("");
  const out = useRef(null);
  useEffect(() => { if (out.current) out.current.scrollTop = out.current.scrollHeight; }, [lines]);
  useEffect(() => () => { if (job) N.stop(job); }, [job]);
  const run = async () => { if (job || !String(host || "").trim()) return; setLines([]); setProg(null);
    const add = (l) => setLines(x => [...x.slice(-2000), l]);
    const h = { line: add, port: (p) => add(`  ${String(p.port).padEnd(6)} open   ${p.service}`), progress: (p) => setProg(p), end: () => { setJob(null); } };
    const r = kind === "ping" ? await N.ping({ host, count: 4 }, h) : kind === "traceroute" ? await N.trace({ host }, h) : await N.ports({ host, ports: ports.trim() || undefined }, h);
    if (!r.ok) { add(r.message || "It couldn't start."); return; } setJob(r.id); };
  useEffect(() => { if (autoRun && String(host || "").trim()) { onAuto(); run(); } }, [autoRun, host]);
  const stop = () => { if (job) N.stop(job); };
  return <div className="space-y-3" id="ncfRealTool" data-kind={kind}>
    <div className="flex gap-2"><input aria-label="Target" className="flex-1 nc2-in rounded px-3 py-1.5 mono" value={host} onChange={(e) => setHost(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") run(); }} />
      {kind === "portscanner" && <input aria-label="Ports" title="Ports: 22,80,443 or 1-1024. Empty: the 30 most used." className="w-48 nc2-in rounded px-3 py-1.5 mono" placeholder="Most used ports" value={ports} onChange={(e) => setPorts(e.target.value)} />}
      {!job ? <button type="button" data-run={kind} onClick={run} className={`px-4 py-1.5 rounded text-white font-medium inline-flex items-center gap-1.5 ${kind === "ping" ? "bg-blue-600 hover:bg-blue-500" : kind === "traceroute" ? "bg-purple-600 hover:bg-purple-500" : "bg-emerald-600 hover:bg-emerald-500"}`}><Play className="w-3.5 h-3.5" />{kind === "ping" ? "Run Ping" : kind === "traceroute" ? "Start Trace" : "Scan Ports"}</button>
        : <button type="button" data-stop onClick={stop} className="px-4 py-1.5 rounded text-white font-medium bg-red-600 hover:bg-red-500 inline-flex items-center gap-1.5"><Square className="w-3.5 h-3.5" />Stop</button>}</div>
    {kind === "portscanner" && prog && <Bar done={prog.done} total={prog.total} label={job ? "Scanning ports…" : "Scan finished"} />}
    <pre id="ncfToolOut" ref={out} className={`rounded p-3 mono text-[11px] h-56 overflow-y-auto border border-slate-700 whitespace-pre-wrap ${kind === "ping" ? "text-emerald-400" : kind === "traceroute" ? "text-blue-300" : "text-slate-300"}`} style={{ background: P.bg }}>
      {lines.length ? lines.join("\n") : job ? "Starting…" : `Runs from this computer. ${kind === "ping" ? "Sends 4 pings." : kind === "traceroute" ? "Shows every router on the way (up to 30)." : "Checks which TCP ports answer."}`}</pre></div>;
}

// ---------- LAN scan, like LanScan: every device on this computer's networks ----------
// No network to choose (owner, 5 Dec 2026: "no need to chose, just scanning every network WIFI, LAN"): Start scan goes
// through each network this computer is on (Wi-Fi and LAN), one after the other.
// onRows(rows, from): the rows for the IP Scanner's table (compared with the IP plan, added to it, saved as CSV).
export function LanScan({ onRows, setNote, onDone = (rows: any[], from: string) => {} }) {
  const N = desktopNet(), [nets0, setNets] = useState([]), [withPorts, setWithPorts] = useState(false), [what, setWhat] = useState("");
  // A range you type (test, 6 Dec 2026: only this computer's own networks could be scanned): 10.20.30.0/24,
  // 10.20.30.1-10.20.30.254 or 10.20.30.1-254. Empty: every network this computer is on.
  const typed = (() => { const v = what.trim(); if (!v) return null; const IPR = "(\\d{1,3}(?:\\.\\d{1,3}){3})";
    let m = v.match(new RegExp(`^${IPR}/(\\d{1,2})$`)); if (m) return { cidr: v, name: "", custom: true };
    m = v.match(new RegExp(`^${IPR}\\s*(?:-|to|\\s)\\s*${IPR}$`)); if (m) return { from: m[1], to: m[2], cidr: `${m[1]}-${m[2]}`, name: "", custom: true };
    m = v.match(new RegExp(`^${IPR}\\s*-\\s*(\\d{1,3})$`)); if (m) { const to = m[1].replace(/\d+$/, m[2]); return { from: m[1], to, cidr: `${m[1]}-${to}`, name: "", custom: true }; }
    return { bad: true }; })();
  const nets = typed && !typed.bad ? [typed] : nets0;
  const [job, setJob] = useState(null), [running, setRunning] = useState(false), [prog, setProg] = useState(null), rowsR = useRef(new Map()), stopR = useRef(false);
  useEffect(() => { N.interfaces().then((l) => { const seen = new Set(); setNets((l || []).filter(n => n && n.from && n.to && !seen.has(n.cidr) && seen.add(n.cidr))); }).catch(() => {}); }, []);
  useEffect(() => () => { if (job) N.stop(job); }, [job]);
  const names = nets.map(n => n.name ? `${n.cidr} (${n.name})` : n.cidr).join(", ");
  const push = () => onRows([...rowsR.current.values()].sort((a, b) => ipNum(a.ip) - ipNum(b.ip)), `this computer's scan (${names})`);
  const one = async (n, i): Promise<any> => { let done; const fin = new Promise(r => { done = r; });
    const r = await N.scan(n.custom && !n.from ? { cidr: n.cidr, ports: withPorts || undefined } : { from: n.from, to: n.to, ports: withPorts || undefined }, {
      host: async (h) => { const old = rowsR.current.get(h.ip) || { ip: h.ip, mac: "", vendor: "", kind: "", vlan: "", port: "", seen: 1 };
        const row = { ...old, ...h, host: h.mdns || h.netbios || (h.dns || "").replace(/\.$/, "") || h.upnp || old.host || "" };
        if (h.mac && h.mac !== old.mac) { try { row.vendor = (await C.macVendor(h.mac)).vendor || ""; } catch (e) { row.vendor = ""; } row.kind = kindOf(row.vendor); }
        rowsR.current.set(h.ip, row); push(); },
      progress: (p) => setProg({ ...p, net: i }), end: (e) => done(e || {}) });
    if (!r.ok) return { fail: r.message || "The scan couldn't start." }; setJob(r.id); const e = await fin; setJob(null); return e; };
  const start = async () => { if (typed && typed.bad) return setNote("Type the range as 10.20.30.0/24, 10.20.30.1-10.20.30.254 or 10.20.30.1-254, or leave it empty for this computer's networks."); if (running || !nets.length) return; setRunning(true); stopR.current = false; rowsR.current = new Map(); setProg({ done: 0, total: 0, phase: "ping", net: 0 }); push();
    const fails = [];
    for (let i = 0; i < nets.length && !stopR.current; i++) { const e = await one(nets[i], i); if (e.fail) fails.push(`${nets[i].cidr}: ${e.fail}`); if (e.stopped) stopR.current = true; }
    setRunning(false); setProg(p => p ? { ...p, end: true } : p); const n = rowsR.current.size;
    if (!stopR.current && n) onDone([...rowsR.current.values()].sort((a, b) => ipNum(a.ip) - ipNum(b.ip)), `this computer's scan (${names})`);
    setNote(stopR.current ? "Scan stopped." : fails.length === nets.length ? fails.join(" ") : `Scan finished: ${n} device${n === 1 ? "" : "s"} found on ${nets.length} network${nets.length === 1 ? "" : "s"}.${fails.length ? ` Not scanned: ${fails.join(" ")}` : ""}`); };
  const stop = () => { stopR.current = true; if (job) N.stop(job); };
  const step = prog && nets.length > 1 ? `Network ${prog.net + 1} of ${nets.length} (${(nets[prog.net] || {}).cidr}) · ` : "";
  return <div className="rounded border border-emerald-800 p-3 space-y-2" style={{ background: P.bg }} id="ncfLanScan">
    <div className="flex flex-wrap items-center gap-2">
      <label className="block space-y-1"><span className="text-slate-400 block">What to scan</span><input id="ncfLanWhat" aria-label="What to scan" className="nc2-in h-8 rounded px-2 w-64 mono" value={what} disabled={running} placeholder="This computer's networks, or 10.20.30.0/24" onChange={(e) => setWhat(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") start(); }} /></label>
      <span className="text-slate-300 flex-1 min-w-[240px]" id="ncfLanNets"><span className="text-slate-400">{typed && !typed.bad ? "Scans: " : "This computer's networks: "}</span>{typed && !typed.bad ? <span className="mono">{typed.cidr} <span className="text-slate-400">(MAC addresses only for the network this computer is on)</span></span> : nets.length ? nets.map((n, i) => <span key={i} className="mono">{i ? ", " : ""}{n.cidr} <span className="text-slate-400">({n.name}, this computer {n.ip})</span></span>) : "No network found"}</span>
      <label className="flex items-center gap-1.5 h-8 text-slate-300"><input type="checkbox" id="ncfLanPorts" checked={withPorts} onChange={(e) => setWithPorts(e.target.checked)} />Also scan the 30 most used ports</label>
      {!running ? <button type="button" id="ncfLanGo" onClick={start} disabled={!nets.length && !typed} title={!nets.length && !typed ? "No network found: connect to one, or type a range" : undefined} className="h-8 px-4 rounded text-white font-medium bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5 disabled:opacity-50"><Play className="w-4 h-4" />Start scan</button>
        : <button type="button" id="ncfLanStop" onClick={stop} className="h-8 px-4 rounded text-white font-medium bg-red-600 hover:bg-red-500 inline-flex items-center gap-1.5"><Square className="w-4 h-4" />Stop</button>}</div>
    {prog && prog.total > 0 && <Bar done={prog.done} total={prog.total} label={prog.end ? "Scan finished" : step + (prog.phase === "ping" ? "1 of 2 · Pinging every address…" : "2 of 2 · Reading names, MAC addresses and ports…")} />}
    <p className="text-slate-500">Runs from this computer on every network it is on (Wi-Fi and LAN), or on the range you type: it pings every address, reads this computer's ARP table for the MAC addresses, and asks DNS, Bonjour (mDNS), Windows (NetBIOS), UPnP and WS-Discovery for each device's name and type.</p></div>;
}

// ---------- TFTP server, like Tftpd64 ----------
const TFTP_DIR = "netconfig.tftpdir", TFTP_ALLOW = "netconfig.tftpallow", TFTP_OPT = "netconfig.tftpopts";
// The commands a device runs to fetch a file from this TFTP server, or to send its config to it.
const TFTP_CMDS: Record<string, [string, (ip: string, f: string) => string, (ip: string, n: string) => string]> = {
  ios: ["Cisco IOS / IOS-XE", (ip, f) => `copy tftp://${ip}/${f} flash:${f}`, (ip, n) => `copy running-config tftp://${ip}/${n}`],
  nxos: ["Cisco NX-OS", (ip, f) => `copy tftp://${ip}/${f} bootflash: vrf management`, (ip, n) => `copy running-config tftp://${ip}/${n} vrf management`],
  aruba: ["Aruba AOS-CX", (ip, f) => `copy tftp://${ip}/${f} primary`, (ip, n) => `copy running-config tftp://${ip}/${n} cli`],
  procurve: ["HPE / Aruba ProCurve", (ip, f) => `copy tftp flash ${ip} ${f} primary`, (ip, n) => `copy running-config tftp ${ip} ${n}`],
  junos: ["Juniper Junos", (ip, f) => `file copy tftp://${ip}/${f} /var/tmp/${f}`, (ip, n) => `file copy /config/juniper.conf.gz tftp://${ip}/${n}`],
  mikrotik: ["MikroTik RouterOS", (ip, f) => `/tool fetch mode=tftp address=${ip} src-path=${f} dst-path=${f}`, (ip, n) => `/export file=${n.replace(/\.[^.]+$/, "")}  (then /tool fetch upload=yes mode=tftp address=${ip} src-path=${n.replace(/\.[^.]+$/, "")}.rsc)`],
};
export function TftpServer({ cfg, saveCfg, setNote, sendTo = null }) {
  const N = desktopNet(), [st, setSt] = useState(null), [root, setRoot] = useState(() => { try { return localStorage.getItem(TFTP_DIR) || ""; } catch (e) { return ""; } });
  const [port, setPort] = useState("69"), [allowWrite, setAllowWrite] = useState(true), [allow, setAllow] = useState(() => { try { return localStorage.getItem(TFTP_ALLOW) || ""; } catch (e) { return ""; } }), [log, setLog] = useState([]), [busy, setBusy] = useState(false), [live, setLive] = useState({});
  const [o, setO] = useState(() => { try { return { address: "", recv: "", exists: "rename", idle: true, ...JSON.parse(localStorage.getItem(TFTP_OPT) || "{}") }; } catch (e) { return { address: "", recv: "", exists: "rename", idle: true }; } });
  const setOpt = (x) => { const n = { ...o, ...x }; setO(n); try { localStorage.setItem(TFTP_OPT, JSON.stringify(n)); } catch (e) {} };
  const [nics, setNics] = useState([]), [cmd, setCmd] = useState({ vendor: "ios", file: "", name: "" });
  useEffect(() => { N.interfaces().then((l) => setNics(Array.isArray(l) ? l : [])).catch(() => {}); }, []);
  const refresh = () => N.tftp.status().then(setSt).catch(() => {});
  useEffect(() => { refresh(); return N.tftp.onEvent((ev) => { if (ev.kind === "stopped") { setNote("The TFTP server stopped by itself after 15 minutes with no transfers."); refresh(); return; }
    if (ev.kind === "progress") { setLive(x => ({ ...x, [`${ev.who}|${ev.file}`]: ev })); return; }
    if (ev.kind === "done" || ev.kind === "error") setLive(x => { const y = { ...x }; delete y[`${ev.who}|${ev.file}`]; return y; });
    setLog(x => [...x.slice(-500), ev]); if (ev.kind === "done") refresh(); }); }, []);
  const pick = async () => { const d = await N.tftp.pickFolder(); if (d) { setRoot(d); try { localStorage.setItem(TFTP_DIR, d); } catch (e) {} } };
  const start = async () => { setBusy(true); try { localStorage.setItem(TFTP_ALLOW, allow); } catch (e) {} const r = await N.tftp.start({ root, port: +port || 69, allowWrite, allow: allow.trim(), address: o.address, recv: o.recv, exists: o.exists, idleMin: o.idle ? 15 : 0 }); setBusy(false);
    if (!r.ok) { setNote(r.message); return; } refresh();
    // The upgrade commands use this computer's address, unless one was typed.
    if (!cfg.tftp && r.addresses && r.addresses[0]) saveCfg({ ...cfg, tftp: r.addresses[0], root: r.root });
    setNote(`TFTP server is running on ${(r.addresses || []).join(", ") || "this computer"}, port ${r.port}.`); };
  const stop = async () => { await N.tftp.stop(); refresh(); };
  const on = st && st.running;
  return <div className="rounded p-4 space-y-3 border border-emerald-700" style={{ background: P.bg }} id="ncfTftpReal">
    <div className="flex items-center justify-between"><span className="font-bold text-slate-200 flex items-center gap-1.5"><Server className="w-4 h-4" />TFTP server on this computer</span>
      <span id="ncfTftpState" className={`px-2 py-0.5 rounded text-[10px] ${on ? "bg-emerald-900 text-emerald-300" : "bg-slate-700 text-slate-300"}`}>{on ? `RUNNING · port ${st.port}${st.limited ? " · allow-list on" : ""}` : "STOPPED"}</span></div>
    <div className="flex flex-wrap items-end gap-2 text-[11px]">
      <label className="block space-y-1 flex-1 min-w-[300px]"><span className="text-slate-400 block">Folder (files to send; received files are kept here)</span>
        <span className="flex gap-1.5"><input id="ncfTftpDir" className={`${inp} flex-1 min-w-0`} value={root} readOnly placeholder="Choose a folder" /><button type="button" id="ncfTftpPick" onClick={pick} disabled={on} className={`${btn} shrink-0`}><FolderOpen className="w-3.5 h-3.5" />Browse</button></span></label>
      <label className="block space-y-1"><span className="text-slate-400 block">Port</span><input id="ncfTftpPort" className={`${inp} w-20`} value={port} disabled={on} onChange={(e) => setPort(e.target.value.replace(/\D/g, ""))} /></label>
      <label className="block space-y-1"><span className="text-slate-400 block">Network card</span><select id="ncfTftpNic" aria-label="TFTP network card" className={`${inp} w-56`} value={o.address} disabled={on} onChange={(e) => setOpt({ address: e.target.value })}>
        <option value="">Every network on this computer</option>{nics.map((n: any) => <option key={n.name + n.ip} value={n.ip}>{n.name}: {n.ip}</option>)}</select></label>
      <label className="flex items-center gap-1.5 h-8 text-slate-300"><input type="checkbox" checked={allowWrite} disabled={on} onChange={(e) => setAllowWrite(e.target.checked)} />Receive files (config backups)</label>
      {allowWrite && <label className="block space-y-1 flex-1 min-w-[300px]"><span className="text-slate-400 block">Received files go to (optional, else the folder above)</span>
        <span className="flex gap-1.5"><input id="ncfTftpRecv" aria-label="Folder for received files" className={`${inp} flex-1 min-w-0`} value={o.recv} readOnly placeholder="The same folder" />
          <button type="button" id="ncfTftpRecvPick" disabled={on} className={`${btn} shrink-0`} onClick={async () => { const d = await N.tftp.pickFolder("Choose the folder for received files"); if (d) setOpt({ recv: d }); }}><FolderOpen className="w-3.5 h-3.5" />Browse</button>
          {o.recv && <button type="button" disabled={on} className={btn} onClick={() => setOpt({ recv: "" })}>Same folder</button>}</span></label>}
      {allowWrite && <label className="block space-y-1"><span className="text-slate-400 block">If the name is already there</span><select id="ncfTftpExists" aria-label="If the file is already there" className={`${inp} w-48`} value={o.exists} disabled={on} onChange={(e) => setOpt({ exists: e.target.value })}>
        <option value="rename">Keep both (name-1.cfg)</option><option value="overwrite">Overwrite</option><option value="refuse">Refuse the file</option></select></label>}
      <label className="flex items-center gap-1.5 h-8 text-slate-300"><input type="checkbox" id="ncfTftpIdle" checked={o.idle} disabled={on} onChange={(e) => setOpt({ idle: e.target.checked })} />Stop by itself after 15 minutes with no transfers</label>
      <label className="block space-y-1 w-full"><span className="text-slate-400 block">Only these devices may use it (optional): addresses, ranges like 10.0.0.0/24 or 10.0.0.10-10.0.0.50. Empty: every device.</span>
        <input id="ncfTftpAllow" aria-label="TFTP allow-list" className={`${inp} w-full mono`} value={allow} disabled={on} placeholder="e.g. 10.10.3.0/24, 192.168.1.1" onChange={(e) => setAllow(e.target.value)} /></label>
      {!on ? <button type="button" id="ncfTftpStart" onClick={start} disabled={!root || busy} title={root ? undefined : "Choose a folder first"} className="h-8 px-4 rounded text-white font-medium bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5 disabled:opacity-50"><Play className="w-3.5 h-3.5" />Start</button>
        : <button type="button" id="ncfTftpStop" onClick={stop} className="h-8 px-4 rounded text-white font-medium bg-red-600 hover:bg-red-500 inline-flex items-center gap-1.5"><Square className="w-3.5 h-3.5" />Stop</button>}</div>
    {on && <p className="text-[11px] text-slate-300">Devices use <b className="mono text-emerald-300">{(st.addresses || []).join(" or ")}</b> as the TFTP server{st.port !== 69 ? <>, port <b className="mono">{st.port}</b></> : ""}. The first time, Windows or the Mac may ask to allow the app on the network: allow it.</p>}
    {Object.values(live).map((ev: any) => <Bar key={`${ev.who}|${ev.file}`} done={Math.round((ev.done || 0) / 1024)} total={Math.round((ev.size || ev.done || 1) / 1024)} label={`${ev.dir === "send" ? "Sending" : "Receiving"} ${ev.file} ${ev.dir === "send" ? "to" : "from"} ${ev.who.split(":")[0]} (KB)`} />)}
    <div className="grid md:grid-cols-2 gap-3">
      <div><div className="text-slate-400 text-[11px] mb-1">Files in the folder</div><div className="rounded border border-slate-700 h-36 overflow-y-auto mono text-[11px] p-2" id="ncfTftpFiles">
        {st && st.files && st.files.length ? st.files.map(f => <div key={f.name} className="flex justify-between gap-2"><span className="truncate">{f.name}</span><span className="text-slate-500 shrink-0">{fmt(f.size)}</span></div>) : <span className="text-slate-500">{root ? "The folder is empty." : "Choose a folder."}</span>}</div></div>
      <div><div className="text-slate-400 text-[11px] mb-1">Transfers</div><div className="rounded border border-slate-700 h-36 overflow-y-auto mono text-[11px] p-2" id="ncfTftpLog">
        {log.length ? log.slice().reverse().map((e: any, i) => <div key={i} className={e.kind === "error" ? "text-red-400" : e.kind === "done" ? "text-emerald-400" : "text-slate-300"}>{hhmmss(e.at)} {e.kind === "server" ? e.message : e.kind === "start" ? `${e.dir === "send" ? "→ sending" : "← receiving"} ${e.file} ${e.dir === "send" ? "to" : "from"} ${e.who}${e.size ? ` (${fmt(e.size)})` : ""}` : e.kind === "done" ? `✓ ${e.file} ${e.dir === "send" ? "sent to" : "received from"} ${e.who} (${fmt(e.size)})${e.savedAs ? `, saved as ${e.savedAs}` : ""}` : `✗ ${e.file ? `${e.file}: ` : ""}${e.message}`}</div>) : <span className="text-slate-500">No transfers yet.</span>}</div></div></div>
    {(() => { const ip = (st && st.addresses && st.addresses[0]) || cfg.tftp || "10.99.0.5", V = TFTP_CMDS[cmd.vendor] || TFTP_CMDS.ios, files = (st && st.files) || [];
      // A firmware image first, not a config a switch just sent (test, 6 Dec 2026: the list jumped to sw1-confg.cfg).
      const img = files.find((f: any) => !/\.(cfg|conf|txt|rsc|log|gz)$/i.test(f.name)) || files[0];
      const file = (cmd.file && files.some((f: any) => f.name === cmd.file) ? cmd.file : "") || (img && img.name) || "image.bin", name = cmd.name || "switch-config.cfg";
      const lines = [V[1](ip, file), V[2](ip, name)];
      return <div className="rounded border border-slate-700 p-3 space-y-2 text-[11px]" id="ncfTftpCmds"><div className="font-bold text-slate-200">Commands for the device</div>
        <div className="flex flex-wrap gap-2"><select aria-label="Device type" className={`${inp} w-48`} value={cmd.vendor} onChange={(e) => setCmd({ ...cmd, vendor: e.target.value })}>{Object.entries(TFTP_CMDS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>
          <select aria-label="File to send" className={`${inp} w-56`} value={file} onChange={(e) => setCmd({ ...cmd, file: e.target.value })}>{files.length ? files.map((f: any) => <option key={f.name} value={f.name}>{f.name}</option>) : <option value="image.bin">image.bin (no files in the folder yet)</option>}</select>
          <input aria-label="Name for the device's config" className={`${inp} w-48`} value={cmd.name} placeholder="switch-config.cfg" onChange={(e) => setCmd({ ...cmd, name: e.target.value.replace(/[\\/\s]/g, "") })} /></div>
        {on && st.port !== 69 && <p className="text-amber-300" id="ncfTftpPortNote">These commands use the standard port 69, and most switches can't choose another. Stop the server and start it on port 69 for them.</p>}
        {lines.map((l, i) => <div key={i} className="flex items-center gap-2"><span className="text-slate-400 w-40 shrink-0">{i ? "Send its config here" : "Fetch the file"}</span><code className="mono text-emerald-300 flex-1 break-all" data-tftpcmd={i}>{l}</code>
          <button type="button" className={btn} onClick={() => { navigator.clipboard && navigator.clipboard.writeText(l); setNote("The command is copied."); }}><Copy className="w-3.5 h-3.5" /></button>
          {sendTo && <button type="button" data-sendcmd={i} className={btn} onClick={() => sendTo(l)}>Send to console</button>}</div>)}</div>; })()}
  </div>;
}

// ---------- Syslog server, like Tftpd64's ----------
export function SyslogServer({ setNote }) {
  const N = desktopNet(), [on, setOn] = useState(false), [port, setPort] = useState("514"), [msgs, setMsgs] = useState([]), [q, setQ] = useState(""), [addr, setAddr] = useState([]);
  // Rules, per-device files, forwarding and TCP / TLS input (ServersPro.tsx, electron/diag.js).
  const [rc, setRc] = useState(sysDefaults), [showRules, setShowRules] = useState(false), [extra, setExtra] = useState<any>({}), [only, setOnly] = useState(false);
  useEffect(() => { N.syslog.status().then((s) => { setOn(!!(s && s.running)); }).catch(() => {}); return N.syslog.onEvent((m) => setMsgs(x => [...x.slice(-4999), m])); }, []);
  const start = async () => { const r = await N.syslog.start({ port: +port || 514, ...rc }); if (!r.ok) return setNote(r.message); setOn(true); setAddr(r.addresses || []); setExtra(r);
    setNote(`Syslog server is running on UDP ${r.port}${r.tcp ? `, TCP ${r.tcp}` : ""}${r.tls ? `, TLS ${r.tls}` : ""}.${r.errors && r.errors.length ? ` ${r.errors.join(" ")}` : ""}`); };
  const stop = async () => { await N.syslog.stop(); setOn(false); };
  const sevC = { emerg: "text-red-400", alert: "text-red-400", crit: "text-red-400", err: "text-red-300", warning: "text-amber-300", notice: "text-sky-300", info: "text-slate-300", debug: "text-slate-500" };
  const shown = msgs.filter(m => (!only || (m.rules && m.rules.length)) && (!q.trim() || `${m.from} ${m.severity} ${m.text}`.toLowerCase().includes(q.trim().toLowerCase())));
  const save = () => saveText(`syslog ${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.txt`, msgs.map(m => `${new Date(m.at).toISOString()} ${m.from} ${m.severity || "-"} ${m.text}`).join("\r\n")).then(() => setNote("The syslog is in your downloads."), () => {});
  return <div className="rounded p-4 space-y-3 border border-sky-800" style={{ background: P.bg }} id="ncfSyslog">
    <div className="flex flex-wrap items-center gap-2"><span className="font-bold text-slate-200 flex items-center gap-1.5 mr-auto"><ScrollText className="w-4 h-4" />Syslog server on this computer</span>
      <span className={`px-2 py-0.5 rounded text-[10px] ${on ? "bg-emerald-900 text-emerald-300" : "bg-slate-700 text-slate-300"}`} id="ncfSyslogState">{on ? `RUNNING · port ${port}` : "STOPPED"}</span>
      <input aria-label="Syslog port" className={`${inp} w-20`} value={port} disabled={on} onChange={(e) => setPort(e.target.value.replace(/\D/g, ""))} />
      {!on ? <button type="button" id="ncfSyslogStart" onClick={start} className="h-8 px-4 rounded text-white font-medium bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5"><Play className="w-3.5 h-3.5" />Start</button>
        : <button type="button" id="ncfSyslogStop" onClick={stop} className="h-8 px-4 rounded text-white font-medium bg-red-600 hover:bg-red-500 inline-flex items-center gap-1.5"><Square className="w-3.5 h-3.5" />Stop</button>}
      <input aria-label="Filter messages" className={`${inp} w-48`} placeholder="Filter" value={q} onChange={(e) => setQ(e.target.value)} />
      <button type="button" className={btn} disabled={!msgs.length} onClick={save}><Download className="w-3.5 h-3.5" />Save</button>
      <button type="button" className={btn} disabled={!msgs.length} onClick={() => setMsgs([])}>Clear</button>
      <label className="flex items-center gap-1 text-[11px] text-slate-300"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />Only rule matches</label>
      <button type="button" id="ncfSyslogRulesBtn" className={btn} onClick={() => setShowRules(!showRules)}>Rules ({rc.rules.filter(r => r.on).length})</button></div>
    {showRules && <SyslogRules cfg={rc} setCfg={setRc} running={on} />}
    {on && addr.length > 0 && <p className="text-[11px] text-slate-300">On a switch: <span className="mono text-emerald-300">logging host {addr[0]}{extra.tcp ? ` transport tcp port ${extra.tcp}` : ""}</span>{port !== "514" && !extra.tcp ? <> (port {port})</> : ""}{extra.tls ? <> · TLS on port {extra.tls}, certificate SHA-256 <span className="mono break-all">{extra.certSha256}</span></> : ""}</p>}
    <div className="rounded border border-slate-700 h-56 overflow-y-auto mono text-[11px] p-2" id="ncfSyslogList">
      {shown.length ? shown.slice().reverse().map((m, i) => <div key={i} className={m.color ? "" : sevC[m.severity] || "text-slate-300"} style={m.color ? { color: m.color, background: m.color + "14", borderLeft: `2px solid ${m.color}`, paddingLeft: 4 } : undefined} title={m.rules && m.rules.length ? `Rules: ${m.rules.join(", ")}` : undefined}><span className="text-slate-500">{hhmmss(m.at)}</span> <span className="text-slate-400">{m.from}</span>{m.proto && m.proto !== "udp" ? <span className="text-slate-500"> {m.proto}</span> : null} {m.severity && <b>{m.severity}</b>} {m.text}</div>)
        : <span className="text-slate-500">{on ? "Waiting for messages…" : "Start it, then point the devices' logging at this computer."}</span>}</div>
    <p className="text-[11px] text-slate-500">{msgs.length} message{msgs.length === 1 ? "" : "s"}{q.trim() ? `, ${shown.length} shown` : ""}.</p>
  </div>;
}

// ---------- DHCP, DNS and SNTP servers (like Tftpd64's other tabs) ----------
const SVC = "netconfig.services";
const svcCfg = () => { try { return JSON.parse(localStorage.getItem(SVC) || "{}"); } catch (e) { return {}; } };
function useSvc() {
  const N = desktopNet(), [st, setSt] = useState(null), [log, setLog] = useState([]);
  const refresh = () => N.services.status().then(setSt).catch(() => {});
  useEffect(() => { refresh(); const t = setInterval(refresh, 5000); const off = N.services.onEvent((e) => { setLog(x => [...x.slice(-500), e]); if (e.lease) refresh(); }); return () => { clearInterval(t); off(); }; }, []);
  return { N, st, refresh, log };
}
function SvcLog({ log, svc }) {
  const l = log.filter(e => e.svc === svc);
  return <div className="rounded border border-slate-700 h-40 overflow-y-auto mono text-[11px] p-2" data-svclog={svc}>{l.length ? l.slice().reverse().map((e, i) => <div key={i}><span className="text-slate-500">{hhmmss(e.at)}</span> <span className="text-slate-400">{e.from}</span> {e.text}</div>) : <span className="text-slate-500">Nothing yet.</span>}</div>;
}
const field = (label, v, set, w = "w-36", ph = "") => <label className="block space-y-1"><span className="text-slate-400 block">{label}</span><input aria-label={label} className={`${inp} ${w}`} value={v} placeholder={ph} onChange={(e) => set(e.target.value)} /></label>;

export function DhcpServer({ setNote }) {
  const { N, st, refresh, log } = useSvc(), saved = svcCfg().dhcp || {}, [nets, setNets] = useState([]);
  const [c, setC] = useState({ server: "", start: "", count: "50", mask: "255.255.255.0", router: "", dns: "", domain: "", leaseHours: "24", tftp: "", bootfile: "", extra: [], archBoot: {}, reservations: [], ...saved });
  const set = (k) => (v) => setC(x => ({ ...x, [k]: v.trim ? v.trim() : v }));
  const setProv = (p) => setC(x => { const n = { ...x, ...p }; try { const all = svcCfg(); all.dhcp = n; localStorage.setItem(SVC, JSON.stringify(all)); } catch (e) {} return n; });
  useEffect(() => { N.interfaces().then((l) => { setNets(l || []); const n = (l || [])[0]; if (n && !c.server) { const b = n.ip.split(".").slice(0, 3).join("."); setC(x => ({ ...x, server: n.ip, start: x.start || `${b}.100`, router: x.router || `${b}.1`, dns: x.dns || n.ip })); } }).catch(() => {}); }, []);
  const on = st && st.dhcp;
  const start = async () => { try { const all = svcCfg(); all.dhcp = c; localStorage.setItem(SVC, JSON.stringify(all)); } catch (e) {}
    const r = await N.services.dhcpStart({ ...c, count: +c.count, leaseHours: +c.leaseHours }); if (!r.ok) return setNote(r.message); refresh(); setNote(`DHCP server is giving out ${r.pool}.`); };
  return <div className="space-y-3" id="ncfDhcp">
    <p className="rounded p-2 text-[11px] bg-amber-950 text-amber-200 border border-amber-800">Only start it on a network that has no other DHCP server (a test bench, a new switch, a lab). Two DHCP servers on one network give devices wrong addresses.</p>
    <div className="flex flex-wrap items-end gap-2 text-[11px]">
      <label className="block space-y-1"><span className="text-slate-400 block">This computer</span><select aria-label="This computer" className={`${inp} w-40`} value={c.server} disabled={on} onChange={(e) => set("server")(e.target.value)}>{nets.map(n => <option key={n.ip} value={n.ip}>{n.ip} ({n.name})</option>)}</select></label>
      {field("First address of the pool", c.start, set("start"))}{field("How many", c.count, set("count"), "w-20")}{field("Mask", c.mask, set("mask"))}{field("Gateway", c.router, set("router"))}
      {field("DNS servers", c.dns, set("dns"), "w-44", "10.0.0.2, 1.1.1.1")}{field("Domain", c.domain, set("domain"), "w-36", "office.lan")}{field("Lease (hours)", c.leaseHours, set("leaseHours"), "w-20")}
      {field("TFTP server (option 66)", c.tftp, set("tftp"), "w-36", "for phones / PXE")}{field("Boot file (option 67)", c.bootfile, set("bootfile"), "w-36")}
      {!on ? <button type="button" id="ncfDhcpStart" onClick={start} className="h-8 px-4 rounded text-white font-medium bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5"><Play className="w-3.5 h-3.5" />Start</button>
        : <button type="button" id="ncfDhcpStop" onClick={async () => { await N.services.dhcpStop(); refresh(); }} className="h-8 px-4 rounded text-white font-medium bg-red-600 hover:bg-red-500 inline-flex items-center gap-1.5"><Square className="w-3.5 h-3.5" />Stop</button>}</div>
    <DhcpProvisioning value={c as any} set={setProv} disabled={!!on} />
    <div className="grid md:grid-cols-2 gap-3"><div><div className="text-slate-400 text-[11px] mb-1">Addresses given ({st && st.leases ? st.leases.length : 0})</div>
      <div className="rounded border border-slate-700 h-40 overflow-y-auto mono text-[11px] p-2" id="ncfDhcpLeases">{st && st.leases && st.leases.length ? st.leases.map(l => <div key={l.mac} className="flex gap-3"><span className="text-emerald-300">{l.ip}</span><span>{l.mac}</span><span className="text-slate-400 truncate">{l.host}</span></div>) : <span className="text-slate-500">None yet.</span>}</div></div>
      <div><div className="text-slate-400 text-[11px] mb-1">Log</div><SvcLog log={log} svc="dhcp" /></div></div></div>;
}

export function DnsServer({ setNote }) {
  const { N, st, refresh, log } = useSvc(), saved = svcCfg().dns || {};
  const [port, setPort] = useState(saved.port || "53"), [upstream, setUpstream] = useState(saved.upstream || ""), [recs, setRecs] = useState(saved.recs || "");
  const on = st && st.dns;
  const records = () => recs.split(/\r?\n/).map(l => l.trim().split(/\s+/)).filter(p => p.length >= 2).map(([a, b]) => /^\d+\.\d+\.\d+\.\d+$/.test(a) ? { ip: a, name: b } : { name: a, ip: b });
  const start = async () => { try { const all = svcCfg(); all.dns = { port, upstream, recs }; localStorage.setItem(SVC, JSON.stringify(all)); } catch (e) {}
    const r = await N.services.dnsStart({ port: +port || 53, upstream: upstream.trim(), records: records() }); if (!r.ok) return setNote(r.message); refresh(); setNote(`DNS server is running; other names are asked from ${r.upstream}.`); };
  return <div className="space-y-3 text-[11px]" id="ncfDns">
    <div className="flex flex-wrap items-end gap-2">{field("Port", port, setPort, "w-20")}{field("Ask other names from", upstream, setUpstream, "w-40", "this computer's DNS")}
      {!on ? <button type="button" id="ncfDnsStart" onClick={start} className="h-8 px-4 rounded text-white font-medium bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5"><Play className="w-3.5 h-3.5" />Start</button>
        : <button type="button" id="ncfDnsStop" onClick={async () => { await N.services.dnsStop(); refresh(); }} className="h-8 px-4 rounded text-white font-medium bg-red-600 hover:bg-red-500 inline-flex items-center gap-1.5"><Square className="w-3.5 h-3.5" />Stop</button>}</div>
    <div className="grid md:grid-cols-2 gap-3"><label className="block space-y-1"><span className="text-slate-400 block">Your names, one per line: name address (or address name)</span>
      <textarea id="ncfDnsRecs" aria-label="Your names" className="nc2-in w-full h-40 rounded p-2 mono text-[11px]" disabled={on} value={recs} onChange={(e) => setRecs(e.target.value)} placeholder={"core-sw1.office.lan 10.99.0.1\n10.99.0.5 tftp.office.lan"} /></label>
      <div><div className="text-slate-400 mb-1">Questions</div><SvcLog log={log} svc="dns" /></div></div></div>;
}

export function SntpServer({ setNote }) {
  const { N, st, refresh, log } = useSvc(), [port, setPort] = useState("123"), [addr, setAddr] = useState([]);
  const on = st && st.sntp;
  const start = async () => { const r = await N.services.sntpStart({ port: +port || 123 }); if (!r.ok) return setNote(r.message); setAddr(r.addresses || []); refresh(); setNote("SNTP server is running."); };
  return <div className="space-y-3 text-[11px]" id="ncfSntp">
    <div className="flex flex-wrap items-end gap-2">{field("Port", port, setPort, "w-20")}
      {!on ? <button type="button" id="ncfSntpStart" onClick={start} className="h-8 px-4 rounded text-white font-medium bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5"><Play className="w-3.5 h-3.5" />Start</button>
        : <button type="button" id="ncfSntpStop" onClick={async () => { await N.services.sntpStop(); refresh(); }} className="h-8 px-4 rounded text-white font-medium bg-red-600 hover:bg-red-500 inline-flex items-center gap-1.5"><Square className="w-3.5 h-3.5" />Stop</button>}</div>
    <p className="text-slate-300">Gives devices this computer's time. {on && addr[0] ? <>On a switch: <span className="mono text-emerald-300">ntp server {addr[0]}</span></> : "Useful when the network has no internet time."}</p>
    <SvcLog log={log} svc="sntp" /></div>;
}

// Tftpd64's tabs in one place: TFTP server, Syslog, DHCP, DNS and SNTP.
export function Tftpd({ cfg, saveCfg, setNote, start = "tftp", sendTo = null, onTab = (k: string) => {} }) {
  const [tab, setTab] = useState(start);
  useEffect(() => { setTab(start); }, [start]);
  useEffect(() => { onTab(tab); }, [tab]);
  const tabs = [["tftp", "TFTP server"], ["files", "SFTP / SCP / HTTP"], ["syslog", "Syslog server"], ["dhcp", "DHCP server"], ["dns", "DNS server"], ["sntp", "SNTP server"], ["iperf", "iperf3 server"]];
  return <div className="space-y-3" id="ncfTftpd">
    <div className="flex gap-1 text-xs border-b border-slate-700" role="tablist">{tabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} data-svc={k} onClick={() => setTab(k)} className="px-3 py-1.5 rounded-t" style={tab === k ? { background: P.bg, border: `1px solid ${P.line}`, borderBottom: "none", color: "#60A5FA" } : { color: "#94A3B8" }}>{l}</button>)}</div>
    <div style={{ display: tab === "tftp" ? "" : "none" }}><TftpServer cfg={cfg} saveCfg={saveCfg} setNote={setNote} sendTo={sendTo} /></div>
    <div style={{ display: tab === "files" ? "" : "none" }}><FileServer setNote={setNote} /></div>
    <div style={{ display: tab === "syslog" ? "" : "none" }}><SyslogServer setNote={setNote} /></div>
    {tab === "dhcp" && <div className="rounded p-4 border border-slate-700" style={{ background: P.bg }}><DhcpServer setNote={setNote} /></div>}
    {tab === "dns" && <div className="rounded p-4 border border-slate-700" style={{ background: P.bg }}><DnsServer setNote={setNote} /></div>}
    {tab === "sntp" && <div className="rounded p-4 border border-slate-700" style={{ background: P.bg }}><SntpServer setNote={setNote} /></div>}
    <div style={{ display: tab === "iperf" ? "" : "none" }}><IperfServer setNote={setNote} /></div>
  </div>;
}
