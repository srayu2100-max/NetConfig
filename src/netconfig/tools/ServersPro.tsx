// The built-in servers, part two (owner, 20 Dec 2026, market report items 15 to 17):
//   DhcpProvisioning  option 43 for access points and phones, 66 / 150 / 160 / 242, ZTP URLs, PXE boot files by
//                     architecture and reservations, inside the DHCP server tab (dhcpPresets.ts builds the bytes)
//   FileServer        SFTP and SCP plus HTTP and HTTPS from one folder, with the TFTP window's controls (electron/diag.js)
//   SyslogRules       regex rules (highlight, alert, ignore), one file per device, forwarding and TCP / TLS input
import { useEffect, useState } from "react";
import { Play, Square, FolderOpen, Plus, Trash2, Copy, Eye, EyeOff, ShieldCheck, Wand2 } from "lucide-react";
import { desktop } from "../../lib/desktop";
import { P, inp, btn } from "../theme";
import { PRESETS, ARCH, customHex, spaced, hexToText, normMac, type Extra } from "./dhcpPresets";

const N = () => { const d = desktop(); return d && d.net ? d.net : null; };
const DG = () => { const d = desktop(); return d && d.diag ? d.diag : null; };
const hhmmss = (t) => new Date(t).toLocaleTimeString("en-GB");
const fmt = (n) => n == null ? "" : n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`;
const copy = (t) => { try { navigator.clipboard.writeText(t); } catch (e) {} };
const lbl = "block space-y-1 text-[11px]", lt = "text-slate-400 block";
const goBtn = "h-8 px-4 rounded text-white font-medium bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5", stopBtn = "h-8 px-4 rounded text-white font-medium bg-red-600 hover:bg-red-500 inline-flex items-center gap-1.5";
const load = (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || "{}") }; } catch (e) { return d; } };
const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

// ======================================================================================================================
// DHCP provisioning
// ======================================================================================================================
export type Prov = { extra: Extra[]; archBoot: Record<string, string>; reservations: { mac: string; ip: string; host?: string; bootfile?: string }[] };
export function DhcpProvisioning({ value, set, disabled = false }: { value: Prov; set: (p: Prov) => void; disabled?: boolean }) {
  const v: Prov = { extra: value.extra || [], archBoot: value.archBoot || {}, reservations: value.reservations || [] };
  const [pid, setPid] = useState(PRESETS[0].id), [pv, setPv] = useState<Record<string, string>>({}), [err, setErr] = useState(""), [tab, setTab] = useState("presets");
  const [cc, setCc] = useState({ code: "", kind: "text", value: "", vc: "" }), [rs, setRs] = useState({ mac: "", ip: "", host: "", bootfile: "" });
  const p = PRESETS.find((x) => x.id === pid) || PRESETS[0];
  const add = () => { const r = p.build(pv); if (typeof r === "string") return setErr(r); setErr("");
    set({ ...v, extra: [...v.extra.filter((e) => !r.some((n) => n.code === e.code && (n.vc || "") === (e.vc || ""))), ...r] }); };
  const addCustom = () => { const code = +cc.code; if (!(code > 0 && code < 255) || [53, 54, 51, 1, 3, 255, 0].includes(code)) return setErr("Type an option number from 2 to 254 (not 51, 53 or 54, which the server sets)."); const hex = customHex(cc.kind, cc.value);
    if (!hex) return setErr(cc.kind === "ip" ? "Type one or more addresses." : cc.kind === "hex" ? "Type hex bytes, like f1 04 0a 00 00 0a." : "Type a value."); setErr("");
    set({ ...v, extra: [...v.extra.filter((e) => !(e.code === code && (e.vc || "") === cc.vc.trim())), { code, hex, vc: cc.vc.trim(), label: `Option ${code}` }] }); setCc({ ...cc, value: "" }); };
  const addRes = () => { const mac = normMac(rs.mac); if (!mac) return setErr("Type the device's MAC address, like 00:11:22:33:44:55."); if (!/^\d+\.\d+\.\d+\.\d+$/.test(rs.ip.trim())) return setErr("Type the address to give it."); setErr("");
    set({ ...v, reservations: [...v.reservations.filter((r) => normMac(r.mac) !== mac), { mac, ip: rs.ip.trim(), host: rs.host.trim(), bootfile: rs.bootfile.trim() }] }); setRs({ mac: "", ip: "", host: "", bootfile: "" }); };
  const T = (k, l) => <button type="button" role="tab" aria-selected={tab === k} data-prov={k} onClick={() => setTab(k)} className="px-2.5 py-1 rounded text-[11px]" style={tab === k ? { background: "#1e3a5f", color: "#bfdbfe" } : { color: "#94a3b8" }}>{l}</button>;
  return <div className="rounded border border-slate-700 p-3 space-y-3 text-[11px]" id="ncfDhcpProv" style={{ background: P.bg }}>
    <div className="flex flex-wrap items-center gap-2"><span className="font-bold text-slate-200 inline-flex items-center gap-1.5 mr-2"><Wand2 className="w-4 h-4" />Provisioning</span>
      {T("presets", "Presets (option 43, phones, ZTP)")}{T("custom", "Any option")}{T("pxe", "PXE boot by architecture")}{T("res", `Reservations (${v.reservations.length})`)}
      {disabled && <span className="text-amber-300 ml-auto">Stop the server to change these.</span>}</div>
    {tab === "presets" && <div className="flex flex-wrap items-end gap-2">
      <label className={lbl}><span className={lt}>Device</span><select aria-label="Preset" id="ncfProvPreset" className={`${inp} w-80`} value={pid} disabled={disabled} onChange={(e) => { setPid(e.target.value); setPv({}); setErr(""); }}>
        {[...new Set(PRESETS.map((x) => x.group))].map((g) => <optgroup key={g} label={g}>{PRESETS.filter((x) => x.group === g).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}</select></label>
      {p.fields.map((f) => <label key={f.k} className={lbl}><span className={lt}>{f.label}</span><input aria-label={f.label} data-field={f.k} className={`${inp} w-48`} placeholder={f.ph} value={pv[f.k] || ""} disabled={disabled} onChange={(e) => setPv({ ...pv, [f.k]: e.target.value })} /></label>)}
      <button type="button" id="ncfProvAdd" className={btn} disabled={disabled} onClick={add}><Plus className="w-3.5 h-3.5" />Add</button>
      <p className="w-full text-slate-400 m-0">{p.note}</p></div>}
    {tab === "custom" && <div className="flex flex-wrap items-end gap-2">
      <label className={lbl}><span className={lt}>Option</span><input aria-label="Option number" className={`${inp} w-16`} placeholder="43" value={cc.code} disabled={disabled} onChange={(e) => setCc({ ...cc, code: e.target.value.replace(/\D/g, "") })} /></label>
      <label className={lbl}><span className={lt}>As</span><select aria-label="Value type" className={`${inp} w-36`} value={cc.kind} disabled={disabled} onChange={(e) => setCc({ ...cc, kind: e.target.value })}>{[["text", "Text"], ["ip", "Address list"], ["u8", "Number (1 byte)"], ["u16", "Number (2 bytes)"], ["u32", "Number (4 bytes)"], ["hex", "Hex bytes"]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className={lbl}><span className={lt}>Value</span><input aria-label="Value" className={`${inp} w-64`} value={cc.value} disabled={disabled} onChange={(e) => setCc({ ...cc, value: e.target.value })} placeholder={cc.kind === "hex" ? "f1 04 0a 00 00 0a" : cc.kind === "ip" ? "10.0.0.5, 10.0.0.6" : ""} /></label>
      <label className={lbl}><span className={lt}>Only for vendor class (optional)</span><input aria-label="Vendor class" className={`${inp} w-40`} value={cc.vc} disabled={disabled} onChange={(e) => setCc({ ...cc, vc: e.target.value })} placeholder="Cisco AP" /></label>
      <button type="button" className={btn} disabled={disabled} onClick={addCustom}><Plus className="w-3.5 h-3.5" />Add</button></div>}
    {tab === "pxe" && <div className="space-y-1.5"><p className="m-0 text-slate-400">The boot file (option 67) each kind of computer gets, from option 93 it sends. Empty: the boot file above. Put the files in the TFTP server's folder, and the TFTP server's address in option 66.</p>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))" }}>{ARCH.map(([k, l, d]) => <label key={k} className="flex items-center gap-2"><span className="w-44 text-slate-300">{l} <span className="text-slate-500">({k})</span></span>
        <input aria-label={`Boot file for ${l}`} data-arch={k} className={`${inp} flex-1`} disabled={disabled} placeholder={d} value={v.archBoot[k] || ""} onChange={(e) => set({ ...v, archBoot: { ...v.archBoot, [k]: e.target.value } })} /></label>)}</div>
      <button type="button" className={btn} disabled={disabled} onClick={() => set({ ...v, archBoot: Object.fromEntries(ARCH.filter(([, , d]) => d).map(([k, , d]) => [k, d])) })}>Fill in iPXE defaults</button></div>}
    {tab === "res" && <div className="space-y-2"><div className="flex flex-wrap items-end gap-2">
      <label className={lbl}><span className={lt}>MAC address</span><input aria-label="MAC address" className={`${inp} w-40`} value={rs.mac} disabled={disabled} onChange={(e) => setRs({ ...rs, mac: e.target.value })} placeholder="00:11:22:33:44:55" /></label>
      <label className={lbl}><span className={lt}>Address</span><input aria-label="Reserved address" className={`${inp} w-32`} value={rs.ip} disabled={disabled} onChange={(e) => setRs({ ...rs, ip: e.target.value })} placeholder="10.0.0.20" /></label>
      <label className={lbl}><span className={lt}>Name</span><input aria-label="Name" className={`${inp} w-36`} value={rs.host} disabled={disabled} onChange={(e) => setRs({ ...rs, host: e.target.value })} placeholder="lobby-ap" /></label>
      <label className={lbl}><span className={lt}>Its own boot file / ZTP config (optional)</span><input aria-label="Its own boot file" className={`${inp} w-48`} value={rs.bootfile} disabled={disabled} onChange={(e) => setRs({ ...rs, bootfile: e.target.value })} placeholder="sw-floor3.cfg" /></label>
      <button type="button" className={btn} disabled={disabled} onClick={addRes}><Plus className="w-3.5 h-3.5" />Reserve</button></div>
      {v.reservations.map((r) => <div key={r.mac} className="flex items-center gap-3 mono"><span className="text-emerald-300 w-28">{r.ip}</span><span className="w-36">{r.mac}</span><span className="text-slate-400 w-32 truncate">{r.host}</span><span className="text-slate-400 flex-1 truncate">{r.bootfile}</span>
        <button type="button" aria-label={`Remove ${r.mac}`} disabled={disabled} className="text-slate-500 hover:text-red-300" onClick={() => set({ ...v, reservations: v.reservations.filter((x) => x.mac !== r.mac) })}><Trash2 className="w-3.5 h-3.5" /></button></div>)}</div>}
    {err && <div className="text-red-300">{err}</div>}
    {v.extra.length > 0 && <div className="space-y-1" id="ncfProvList"><div className="text-slate-400">Options sent ({v.extra.length})</div>
      {v.extra.map((e, i) => <div key={i} className="flex items-center gap-2 mono" data-opt={e.code}><span className="w-12 text-sky-300">{e.code}</span><span className="text-slate-200 w-60 truncate font-sans">{e.label || `Option ${e.code}`}</span>
        <span className="text-slate-400 w-28 truncate font-sans">{e.vc ? `only "${e.vc}"` : "every device"}</span><span className="flex-1 truncate text-slate-300" title={hexToText(e.hex)}>{spaced(e.hex)}</span>
        <button type="button" aria-label="Copy hex" className="text-slate-500 hover:text-slate-200" onClick={() => copy(spaced(e.hex).replace(/ /g, ""))}><Copy className="w-3.5 h-3.5" /></button>
        <button type="button" aria-label={`Remove option ${e.code}`} disabled={disabled} className="text-slate-500 hover:text-red-300" onClick={() => set({ ...v, extra: v.extra.filter((_, k) => k !== i) })}><Trash2 className="w-3.5 h-3.5" /></button></div>)}
      <p className="m-0 text-slate-500 font-sans">The hex also works on another DHCP server: Windows <span className="mono">Set-DhcpServerv4OptionValue</span>, ISC <span className="mono">option space</span>, or a Cisco router's <span className="mono">option 43 hex …</span>.</p></div>}
  </div>;
}

// ======================================================================================================================
// File server: SFTP, SCP, HTTP and HTTPS
// ======================================================================================================================
const FS_KEY = "netconfig.fileserver";
export function FileServer({ setNote }) {
  const D = DG(), [c, setC] = useState(() => load(FS_KEY, { root: "", sftp: true, sshPort: "2222", http: true, httpPort: "8080", https: false, httpsPort: "8443", user: "netconfig", password: "", readOnly: false, address: "" }));
  const [st, setSt] = useState<any>(null), [log, setLog] = useState([]), [show, setShow] = useState(false), [nets, setNets] = useState([]);
  const refresh = () => D && D.files.status().then(setSt).catch(() => {});
  useEffect(() => { if (!D) return; refresh(); const t = setInterval(refresh, 3000); const off = D.files.onEvent((e) => setLog((x) => [...x.slice(-500), e]));
    N() && N().interfaces().then((l) => setNets(l || [])).catch(() => {}); return () => { clearInterval(t); off(); }; }, []);
  if (!D) return <p className="text-[11px] text-slate-400">The file server runs in the NetConfig desktop app.</p>;
  const set = (k) => (val) => setC((x) => ({ ...x, [k]: val }));
  const on = st && st.running, ip = (c.address || (st && st.addresses && st.addresses[0]) || nets[0] && nets[0].ip || "this-computer");
  const pick = async () => { const r = await N().tftp.pickFolder("Choose the folder to share"); if (r && r.ok && r.path) set("root")(r.path); };
  const start = async () => { keep(FS_KEY, { ...c, password: "" });
    const r = await D.files.start({ ...c, sshPort: +c.sshPort, httpPort: +c.httpPort, httpsPort: +c.httpsPort, scp: c.sftp }); if (!r.ok) return setNote(r.message);
    refresh(); setNote(`File server is running${r.errors && r.errors.length ? `, but ${r.errors.join(" ")}` : "."}`); };
  const file = (st && st.files && st.files[0] && st.files[0].name) || "image.bin";
  const cmds = [
    st && st.ssh ? ["Cisco IOS / IOS XE (SCP)", `copy scp://${c.user}@${ip}:${st.ssh}/${file} flash:`] : null,
    st && st.ssh ? ["Cisco NX-OS (SCP)", `copy scp://${c.user}@${ip}/${file} bootflash: vrf management   (port ${st.ssh}: use 22 if NX-OS can't set it)`] : null,
    st && st.ssh ? ["Juniper Junos (SCP)", `file copy scp://${c.user}@${ip}:${st.ssh}/${file} /var/tmp/`] : null,
    st && st.ssh ? ["Linux / macOS (SFTP)", `sftp -P ${st.ssh} ${c.user}@${ip}`] : null,
    st && st.http ? ["Cisco / Aruba CX (HTTP)", `copy http://${c.password ? `${c.user}:****@` : ""}${ip}:${st.http}/${file} flash:`] : null,
    st && st.http ? ["FortiGate (HTTP not supported: use the GUI or TFTP)", `execute restore image tftp ${file} ${ip}`] : null,
    st && st.https ? ["Any device (HTTPS)", `curl -k -O https://${ip}:${st.https}/${file}`] : null,
  ].filter(Boolean);
  return <div className="rounded p-4 space-y-3 border border-slate-700 text-[11px]" style={{ background: P.bg }} id="ncfFileServer">
    <div className="flex flex-wrap items-center gap-2"><span className="font-bold text-slate-200 mr-auto text-xs">SFTP, SCP and HTTP file server</span>
      <span id="ncfFsState" className={`px-2 py-0.5 rounded text-[10px] ${on ? "bg-emerald-900 text-emerald-300" : "bg-slate-700 text-slate-300"}`}>{on ? `RUNNING${st.ssh ? ` · SFTP/SCP ${st.ssh}` : ""}${st.http ? ` · HTTP ${st.http}` : ""}${st.https ? ` · HTTPS ${st.https}` : ""}` : "STOPPED"}</span>
      {!on ? <button type="button" id="ncfFsStart" onClick={start} className={goBtn}><Play className="w-3.5 h-3.5" />Start</button> : <button type="button" id="ncfFsStop" onClick={async () => { await D.files.stop(); refresh(); }} className={stopBtn}><Square className="w-3.5 h-3.5" />Stop</button>}</div>
    <p className="m-0 text-slate-400">For firmware too big or too slow for TFTP (Catalyst 9000 images are over 1 GB): switches copy with SCP or HTTP, people with SFTP or a browser. One folder, one user name and password.</p>
    <div className="flex flex-wrap items-end gap-2">
      <label className={lbl}><span className={lt}>Folder</span><span className="flex gap-1"><input aria-label="Folder" className={`${inp} w-72`} value={c.root} disabled={on} onChange={(e) => set("root")(e.target.value)} placeholder="Choose a folder" /><button type="button" className={btn} disabled={on} onClick={pick}><FolderOpen className="w-3.5 h-3.5" />Browse</button></span></label>
      <label className={lbl}><span className={lt}>User name</span><input aria-label="User name" className={`${inp} w-28`} value={c.user} disabled={on} onChange={(e) => set("user")(e.target.value)} /></label>
      <label className={lbl}><span className={lt}>Password {c.sftp ? "(needed for SFTP/SCP)" : "(empty: HTTP without one)"}</span><span className="flex gap-1"><input aria-label="Password" type={show ? "text" : "password"} className={`${inp} w-32`} value={c.password} disabled={on} onChange={(e) => set("password")(e.target.value)} />
        <button type="button" className={btn} aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}>{show ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}</button></span></label>
      <label className={lbl}><span className={lt}>On</span><select aria-label="Address" className={`${inp} w-40`} value={c.address} disabled={on} onChange={(e) => set("address")(e.target.value)}><option value="">every network</option>{nets.map((n) => <option key={n.ip} value={n.ip}>{n.ip} ({n.name})</option>)}</select></label></div>
    <div className="flex flex-wrap items-center gap-4">
      {[["sftp", "SFTP and SCP", "sshPort"], ["http", "HTTP", "httpPort"], ["https", "HTTPS", "httpsPort"]].map(([k, l, pk]) => <label key={k} className="flex items-center gap-1.5 text-slate-200"><input type="checkbox" data-proto={k} checked={!!c[k]} disabled={on} onChange={(e) => set(k)(e.target.checked)} />{l}
        <input aria-label={`${l} port`} className={`${inp} w-16`} value={c[pk]} disabled={on} onChange={(e) => set(pk)(e.target.value.replace(/\D/g, ""))} /></label>)}
      <label className="flex items-center gap-1.5 text-slate-200"><input type="checkbox" checked={c.readOnly} disabled={on} onChange={(e) => set("readOnly")(e.target.checked)} />Read-only (devices can only download)</label></div>
    {on && (st.sshFingerprint || st.certSha256) && <div className="flex flex-wrap gap-4 text-slate-400"><ShieldCheck className="w-4 h-4 text-emerald-400" />{st.sshFingerprint && <span>SSH host key <span className="mono text-slate-200">{st.sshFingerprint}</span></span>}{st.certSha256 && <span>HTTPS certificate SHA-256 <span className="mono text-slate-200 break-all">{st.certSha256}</span></span>}</div>}
    {on && <div className="space-y-1" id="ncfFsCmds"><div className="text-slate-400">On the device</div>{cmds.map(([l, cmd]) => <div key={l} className="flex items-center gap-2"><span className="w-56 text-slate-400">{l}</span><span className="mono text-emerald-300 flex-1 break-all">{cmd}</span><button type="button" aria-label="Copy command" className="text-slate-500 hover:text-slate-200" onClick={() => copy(cmd.replace(/\s{3}\(.*\)$/, ""))}><Copy className="w-3.5 h-3.5" /></button></div>)}</div>}
    <div className="grid md:grid-cols-2 gap-3"><div><div className="text-slate-400 mb-1">Files ({st && st.files ? st.files.length : 0}){on ? ` · ${st.active} transfer${st.active === 1 ? "" : "s"} now · sent ${fmt(st.sent)}, received ${fmt(st.recv)}` : ""}</div>
      <div className="rounded border border-slate-700 h-40 overflow-y-auto mono p-2">{st && st.files && st.files.length ? st.files.map((f) => <div key={f.name} className="flex gap-3"><span className="flex-1 truncate">{f.name}</span><span className="text-slate-400">{fmt(f.size)}</span></div>) : <span className="text-slate-500">{c.root ? "The folder is empty." : "Choose a folder."}</span>}</div></div>
      <div><div className="text-slate-400 mb-1">Log</div><div className="rounded border border-slate-700 h-40 overflow-y-auto mono p-2" id="ncfFsLog">{log.length ? log.slice().reverse().map((e, i) => <div key={i} className={e.level === "warn" ? "text-amber-300" : e.done ? "text-emerald-300" : ""}><span className="text-slate-500">{hhmmss(e.at)}</span> <span className="text-slate-400">{e.proto}{e.from ? ` ${e.from}` : ""}</span> {e.text}</div>) : <span className="text-slate-500">Nothing yet.</span>}</div></div></div>
  </div>;
}

// ======================================================================================================================
// Syslog rules, files, forwarding, TCP and TLS
// ======================================================================================================================
export const SYS_KEY = "netconfig.syslogRules";
export type Rule = { id: string; on: boolean; name: string; pattern: string; host: string; minSev: number; action: "highlight" | "alert" | "ignore"; color: string; repeatMinutes?: number };
export type SysCfg = { rules: Rule[]; perHost: boolean; dir: string; forward: { host: string; port: number; proto: string }; tcp: boolean; tcpPort: number; tls: boolean; tlsPort: number };
export const STARTER: Rule[] = [
  { id: "s1", on: true, name: "Link or port down", pattern: "UPDOWN.*down|LINK-3|link down|Link Down|port .* down", host: "", minSev: 7, action: "alert", color: "#F87171" },
  { id: "s2", on: true, name: "Spanning tree change", pattern: "SPANTREE|STP.*(TOPOLOGY|TCN|BLOCK)|topology change", host: "", minSev: 7, action: "highlight", color: "#FBBF24" },
  { id: "s3", on: true, name: "Failed login", pattern: "LOGIN_FAILED|authentication fail|Invalid user|failed password|login failed", host: "", minSev: 7, action: "alert", color: "#FB923C" },
  { id: "s4", on: true, name: "Config changed", pattern: "CONFIG_I|%SYS-5-CONFIG|configured from|commit complete|config change", host: "", minSev: 7, action: "highlight", color: "#60A5FA" },
  { id: "s5", on: true, name: "Power, fan or temperature", pattern: "PSU|power supply|FAN|TEMP|ENVMON|overheat", host: "", minSev: 4, action: "alert", color: "#F87171" },
  { id: "s6", on: false, name: "Hide line-protocol noise", pattern: "LINEPROTO-5-UPDOWN", host: "", minSev: 7, action: "ignore", color: "" },
];
export const sysDefaults = (): SysCfg => load(SYS_KEY, { rules: STARTER, perHost: false, dir: "", forward: { host: "", port: 514, proto: "udp" }, tcp: false, tcpPort: 514, tls: false, tlsPort: 6514 });
const SEVS = ["emerg", "alert", "crit", "err", "warning", "notice", "info", "debug"];
export function SyslogRules({ cfg, setCfg, running }: { cfg: SysCfg; setCfg: (c: SysCfg) => void; running: boolean }) {
  const D = DG(), [err, setErr] = useState(""), [test, setTest] = useState("");
  const save = (c: SysCfg) => { setCfg(c); keep(SYS_KEY, c); if (running && D) D.syslogConfig(c); };
  const upd = (id, patch) => save({ ...cfg, rules: cfg.rules.map((r) => r.id === id ? { ...r, ...patch } : r) });
  const bad = (p) => { try { new RegExp(p, "i"); return false; } catch (e) { return true; } };
  const pickDir = async () => { const r = await N().tftp.pickFolder("Choose the folder for one log file per device"); if (r && r.ok && r.path) save({ ...cfg, dir: r.path, perHost: true }); };
  const hits = test.trim() ? cfg.rules.filter((r) => r.on && r.pattern && !bad(r.pattern) && new RegExp(r.pattern, "i").test(test)) : [];
  return <div className="rounded border border-slate-700 p-3 space-y-3 text-[11px]" id="ncfSyslogRules">
    <div className="flex items-center gap-2"><span className="font-bold text-slate-200">Rules</span><span className="text-slate-400">checked on every message, top to bottom: highlight it, send an alert, or hide it</span><span className="flex-1" />
      <button type="button" id="ncfRuleAdd" className={btn} onClick={() => save({ ...cfg, rules: [...cfg.rules, { id: Math.random().toString(36).slice(2, 9), on: true, name: "New rule", pattern: "", host: "", minSev: 7, action: "highlight", color: "#A78BFA" }] })}><Plus className="w-3.5 h-3.5" />Add rule</button></div>
    <div className="space-y-1.5">{cfg.rules.map((r) => <div key={r.id} className="flex flex-wrap items-center gap-1.5" data-rule={r.name}>
      <input type="checkbox" aria-label={`Rule ${r.name} on`} checked={r.on} onChange={(e) => upd(r.id, { on: e.target.checked })} />
      <input aria-label="Rule name" className={`${inp} w-40 font-sans`} value={r.name} onChange={(e) => upd(r.id, { name: e.target.value })} />
      <input aria-label="Pattern (regular expression)" className={`${inp} flex-1 min-w-[200px] ${bad(r.pattern) ? "!border-red-500" : ""}`} value={r.pattern} placeholder="text or regex, like %LINK-3-UPDOWN" onChange={(e) => upd(r.id, { pattern: e.target.value })} />
      <input aria-label="From devices" title="Only from these devices: 10.0.0.* or a name" className={`${inp} w-28`} value={r.host} placeholder="any device" onChange={(e) => upd(r.id, { host: e.target.value })} />
      <select aria-label="Severity" className={`${inp} w-28`} value={r.minSev} onChange={(e) => upd(r.id, { minSev: +e.target.value })}>{SEVS.map((s, i) => <option key={s} value={i}>{i === 7 ? "any severity" : `${s} or worse`}</option>)}</select>
      <select aria-label="Action" className={`${inp} w-28`} value={r.action} onChange={(e) => upd(r.id, { action: e.target.value as any })}><option value="highlight">Highlight</option><option value="alert">Alert</option><option value="ignore">Hide</option></select>
      {r.action !== "ignore" && <input type="color" aria-label="Colour" value={r.color || "#FBBF24"} onChange={(e) => upd(r.id, { color: e.target.value })} className="w-7 h-7 bg-transparent border-0 p-0" />}
      <button type="button" aria-label={`Remove rule ${r.name}`} className="text-slate-500 hover:text-red-300" onClick={() => save({ ...cfg, rules: cfg.rules.filter((x) => x.id !== r.id) })}><Trash2 className="w-3.5 h-3.5" /></button></div>)}</div>
    <label className="flex items-center gap-2"><span className="text-slate-400 w-24">Try a message</span><input aria-label="Try a message" className={`${inp} flex-1`} value={test} onChange={(e) => setTest(e.target.value)} placeholder="%LINK-3-UPDOWN: Interface Gi1/0/12, changed state to down" />
      <span className="w-60 truncate" style={{ color: hits[0] ? hits[0].color || "#e5e7eb" : "#8a919b" }}>{test.trim() ? (hits.length ? `matches: ${hits.map((h) => `${h.name} (${h.action})`).join(", ")}` : "no rule matches") : ""}</span></label>
    <p className="m-0 text-slate-500">Alerts go to the channels set in Tools › Schedules and alerts (email, Slack, Teams, Telegram and others) and repeat at most every 5 minutes per rule and device.</p>
    <div className="flex flex-wrap items-end gap-3 pt-1 border-t border-slate-800">
      <label className="flex items-center gap-1.5 text-slate-200"><input type="checkbox" checked={cfg.perHost} onChange={(e) => e.target.checked && !cfg.dir ? pickDir() : save({ ...cfg, perHost: e.target.checked })} />One log file per device</label>
      {cfg.perHost && <span className="mono text-slate-400 inline-flex items-center gap-1">{cfg.dir}<button type="button" className={btn} onClick={pickDir}><FolderOpen className="w-3.5 h-3.5" />Browse</button></span>}
      <label className={lbl}><span className={lt}>Forward everything to (optional)</span><span className="flex gap-1"><input aria-label="Forward to" className={`${inp} w-36`} value={cfg.forward.host} placeholder="siem.hotel.lan" onChange={(e) => save({ ...cfg, forward: { ...cfg.forward, host: e.target.value } })} />
        <input aria-label="Forward port" className={`${inp} w-16`} value={cfg.forward.port} onChange={(e) => save({ ...cfg, forward: { ...cfg.forward, port: +e.target.value.replace(/\D/g, "") || 514 } })} />
        <select aria-label="Forward protocol" className={`${inp} w-16`} value={cfg.forward.proto} onChange={(e) => save({ ...cfg, forward: { ...cfg.forward, proto: e.target.value } })}><option value="udp">UDP</option><option value="tcp">TCP</option></select></span></label>
      <label className="flex items-center gap-1.5 text-slate-200"><input type="checkbox" checked={cfg.tcp} disabled={running} onChange={(e) => save({ ...cfg, tcp: e.target.checked })} />Also TCP<input aria-label="TCP port" className={`${inp} w-16`} value={cfg.tcpPort} disabled={running} onChange={(e) => save({ ...cfg, tcpPort: +e.target.value.replace(/\D/g, "") || 514 })} /></label>
      <label className="flex items-center gap-1.5 text-slate-200"><input type="checkbox" checked={cfg.tls} disabled={running} onChange={(e) => save({ ...cfg, tls: e.target.checked })} />Also TLS<input aria-label="TLS port" className={`${inp} w-16`} value={cfg.tlsPort} disabled={running} onChange={(e) => save({ ...cfg, tlsPort: +e.target.value.replace(/\D/g, "") || 6514 })} /></label>
      {running && <span className="text-slate-500">Stop the server to change TCP or TLS.</span>}</div>
    {err && <div className="text-red-300">{err}</div>}
  </div>;
}
