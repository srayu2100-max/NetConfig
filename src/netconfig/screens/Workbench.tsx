// NetConfig redesign (owner, 6 Dec 2026: "bring everything and redesign with NetConfig and apply all the good functions of
// every app", after the PuTTY / MobaXterm / SecureCRT research and the approved draft). The pieces the three apps have
// and NetConfig didn't:
// - Broadcast (MobaXterm MultiExec, SecureCRT Command Window): choose the sessions, then what you type in any of them, or
//   in the bar, goes to all of them, with a BROADCAST ON bar that can't be missed. All, none, on screen, a folder or a
//   saved group choose them at once (../targets.tsx).
// - Snippets (SecureCRT Command Manager) with {values} to fill in, sent to this session, the ones on screen, a folder, a
//   saved group, the broadcast sessions or every connected one; a snippet marked "button" is also on the button bar (SecureCRT button bar).
// - Coloured words in device output (SecureCRT keyword highlighting): built-in kinds, your own rules and ad hoc words
//   (../highlight.ts).
// - Find in the scrollback, a log with the time on each line, a warning before pasting several lines or risky text, and
//   pasting line by line for slow consoles (MobaXterm 26.2 paste warning).
// - Import sessions from PuTTY (.reg), MobaXterm (.mxtsessions), SecureCRT (.xml export) or a CSV file.
// The same page runs in the web app and in the Windows and Mac desktop app, so all of this works on all three.
import { useState } from "react";
import { Radio, X, Send, Plus, Trash2, Pencil, Upload, ListChecks, Play } from "lucide-react";
import { useCol, newId, put, del } from "../../suite/data";
import { P, btnSm as btn } from "../theme";
import { SCRIPTS, showsFor } from "../script";
import { ShowFor } from "./Scripts";
import { QuickPick, TargetOptions } from "../targets";

export const SNIPPETS = "netconfig/d/snippets";

// ---------- coloured words ----------
// The colours themselves (built-in kinds, your rules, ad hoc) are in ../highlight.ts.
import { makeHighlighter, ESC } from "../highlight";
const builtIn = makeHighlighter({});
export const highlight = (s: string) => builtIn(s);
export const stripAnsi = (s: string) => s.split(ESC).filter((_, i) => i % 2 === 0).join("");

// ---------- the time on each line of the log ----------
export const stamper = () => { let start = true; return (text: string) => { const t = new Date().toLocaleTimeString("en-GB"), clean = stripAnsi(text).replace(/\r(?!\n)/g, "");
  let out = ""; for (const ch of clean) { if (start && ch !== "\n") { out += `[${t}] `; start = false; } out += ch; if (ch === "\n") start = true; } return out; }; };

// ---------- find in the scrollback ----------
// Looks for q from the line before `from` upward (or downward), selects it and scrolls to it. Returns the row, or -1.
export function findInTerm(t: any, q: string, from: number, up = true) {
  const b = t.buffer.active, n = b.length, needle = q.toLowerCase(); if (!needle) return -1;
  for (let k = 1; k <= n; k++) { const row = ((up ? from - k : from + k) % n + n) % n, line = b.getLine(row); if (!line) continue;
    const col = line.translateToString(true).toLowerCase().indexOf(needle);
    if (col >= 0) { t.select(col, row, q.length); t.scrollToLine(Math.max(0, row - Math.floor(t.rows / 2))); return row; } }
  return -1;
}

// ---------- pasting ----------
// A paste of several lines, control characters, or a download piped into a shell is shown first (MobaXterm 26.2).
export const pasteRisk = (text: string) => { const lines = text.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  const why = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text) ? "It holds hidden control characters." : /\b(curl|wget)\b[^\n|]*\|\s*(sudo\s+)?(ba|z)?sh\b/.test(text) ? "It downloads something and runs it." : "";
  return { lines, why, ask: lines.length > 1 || !!why }; };

// ---------- {values} in a snippet ----------
export const fields = (cmd: string) => [...new Set([...String(cmd || "").matchAll(/\{([a-z][\w ]{0,30})\}/gi)].map(m => m[1]))];
export const fill = (cmd: string, v: any) => String(cmd || "").replace(/\{([a-z][\w ]{0,30})\}/gi, (m, k) => v[k] != null && v[k] !== "" ? v[k] : m);

// ---------- the broadcast bar ----------
// consoles: [tabKey, api][] of connected sessions; keys: the chosen tab keys.
export function BroadcastBar({ consoles, keys, setKeys, onOff, setNote, ctx }) {
  const [t, setT] = useState(""), chosen = consoles.filter(([k]) => keys.has(k));
  const send = () => { if (!t.trim()) return; if (!chosen.length) return setNote("Choose at least one connected session."); for (const [, c] of chosen) c.write(t, "broadcast bar"); setNote(`Sent to ${chosen.length} session${chosen.length === 1 ? "" : "s"}.`); setT(""); };
  const flip = (k) => { const n = new Set(keys); n.has(k) ? n.delete(k) : n.add(k); setKeys(n); };
  return <div className="shrink-0 flex flex-wrap items-center gap-2 px-3 py-1.5 text-xs" style={{ background: "#3a2c12", borderBottom: "1px solid #6b4f1a", color: "#ffd48a" }} id="ncfMulti" role="region" aria-label="Broadcast">
    <Radio className="w-4 h-4 text-amber-300" /><b className="text-amber-300" id="ncfBcOn">BROADCAST ON</b>
    <span>{chosen.length ? `What you type in a session marked ◆ goes to all ${chosen.length}.` : consoles.length ? "Choose the sessions:" : "Connect sessions, then choose them here."}</span>
    {consoles.map(([k, c]) => <label key={k} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded" style={{ background: keys.has(k) ? "#5a4316" : "transparent", border: "1px solid #6b4f1a" }}>
      <input type="checkbox" data-bc={c.name} checked={keys.has(k)} onChange={() => flip(k)} />{c.name}</label>)}
    {consoles.length > 1 && <QuickPick live={consoles} ctx={ctx} keys={keys} setKeys={setKeys} setNote={setNote} />}
    <input aria-label="Command for the chosen sessions" className="flex-1 min-w-[180px] rounded px-2 py-1 mono nc2-in" value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") send(); }} placeholder="Or type a command here, then Enter" />
    <button type="button" id="ncfBcOff" onClick={onOff} className="px-2.5 py-1 rounded font-semibold" style={{ background: "#ffbf4d", color: "#2a1d05" }}>Turn off</button></div>;
}

// ---------- snippets ----------
// send(text, to): to is one of the targets in ../targets.tsx.
export function Snippets({ send, canGroup, onClose, sessions = [], live = [], ctx }: any) {
  const rows = useCol(SNIPPETS) || [], [edit, setEdit] = useState(null), [pick, setPick] = useState(null), [vals, setVals] = useState({}), [to, setTo] = useState("this"), [q, setQ] = useState("");
  const shown = rows.filter(r => !q.trim() || `${r.name} ${r.cmd} ${r.group || ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  const groups: string[] = [...new Set<string>(shown.map(r => String(r.group || "My commands")))].sort();
  const go = (r) => { const f = fields(r.cmd); if (f.length) { setPick(r); setVals({}); return; } send(r.cmd, to); };
  const save = async () => { const v = { name: (edit.name || "").trim(), cmd: (edit.cmd || "").trim(), group: (edit.group || "").trim(), button: !!edit.button, on: edit.on || "" };
    if (!v.name || !v.cmd) return; await put(SNIPPETS, edit.id || newId(), v, `NetConfig snippet ${v.name}`); setEdit(null); };
  return <aside className="w-72 shrink-0 flex flex-col min-h-0 text-xs" style={{ background: P.panel, borderLeft: `1px solid ${P.line}` }} aria-label="Snippets" id="ncfSnippets">
    <div className="flex items-center justify-between px-3 py-2" style={{ borderBottom: `1px solid ${P.line}` }}><b className="text-slate-100">Snippets</b>
      <span className="flex gap-1"><button type="button" id="ncfSnipNew" className={btn} onClick={() => setEdit({ name: "", cmd: "", group: "", button: false })}><Plus className="w-3 h-3" />New</button><button type="button" aria-label="Close snippets" onClick={onClose} className="px-1 text-slate-400 hover:text-white"><X className="w-3.5 h-3.5" /></button></span></div>
    <div className="p-2 space-y-2" style={{ borderBottom: `1px solid ${P.line}` }}>
      <input aria-label="Find a snippet" className="w-full nc2-in rounded px-2 py-1 text-[11px]" placeholder="Find a snippet" value={q} onChange={(e) => setQ(e.target.value)} />
      <label className="flex items-center gap-2 text-[11px] text-slate-400">Send to
        <select aria-label="Send snippets to" id="ncfSnipTo" className="flex-1 min-w-0 nc2-in rounded h-7 px-1" value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="this">This session</option><option value="screen">Sessions on screen</option><option value="group" disabled={!canGroup}>Broadcast sessions</option><option value="all">Every connected session ({live.length})</option><TargetOptions live={live} ctx={ctx} /></select></label></div>
    <div className="flex-1 overflow-y-auto p-2 space-y-3">
      {!rows.length && <p className="text-slate-500 px-1">No snippets yet. New saves a command you use often. Write {"{port}"} or {"{vlan}"} where a value changes: you fill it in when you send it.</p>}
      {groups.map(g => <div key={g} className="space-y-1"><div className="text-[10.5px] uppercase tracking-wide text-slate-500 px-1">{g}</div>
        {shown.filter(r => (r.group || "My commands") === g).map(r => <div key={r.id} className="group rounded p-2 border border-slate-700 hover:border-slate-500" style={{ background: P.bg }} data-snip={r.name}>
          <div className="flex items-center gap-1"><button type="button" onClick={() => go(r)} className="flex-1 text-left text-slate-100 font-medium truncate" title="Send">{r.name}{r.button && <span className="ml-1 text-[9px] text-cyan-400">BUTTON</span>}</button>
            <button type="button" aria-label={`Edit ${r.name}`} onClick={() => setEdit({ ...r })} className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-slate-400 hover:text-white"><Pencil className="w-3 h-3" /></button>
            <button type="button" aria-label={`Delete ${r.name}`} onClick={() => del(SNIPPETS, r.id, `NetConfig snippet ${r.name}`)} className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-slate-400 hover:text-red-400"><Trash2 className="w-3 h-3" /></button></div>
          <div className="mono text-[10.5px] text-slate-400 whitespace-pre-wrap break-words">{r.cmd}</div></div>)}</div>)}
    </div>
    {pick && <div className="p-3 space-y-2" style={{ borderTop: `1px solid ${P.line}`, background: P.bg }} id="ncfSnipFill"><b className="text-slate-100">{pick.name}</b>
      {fields(pick.cmd).map(f => <label key={f} className="block space-y-0.5"><span className="text-slate-400">{f}</span><input aria-label={f} data-fill={f} className="w-full nc2-in rounded px-2 py-1 mono" value={vals[f] || ""} onChange={(e) => setVals({ ...vals, [f]: e.target.value })} /></label>)}
      <pre className="mono text-[10.5px] text-emerald-400 m-0">{fill(pick.cmd, vals)}</pre>
      <div className="flex gap-1 justify-end"><button type="button" className={btn} onClick={() => setPick(null)}>Cancel</button><button type="button" id="ncfSnipSend" className={`${btn} nc2-pri`} disabled={fields(pick.cmd).some(f => !vals[f])} onClick={() => { send(fill(pick.cmd, vals), to); setPick(null); }}><Send className="w-3 h-3" />Send</button></div></div>}
    {edit && <div className="p-3 space-y-2" style={{ borderTop: `1px solid ${P.line}`, background: P.bg }} id="ncfSnipEdit">
      <label className="block space-y-0.5"><span className="text-slate-400">Name</span><input aria-label="Snippet name" className="w-full nc2-in rounded px-2 py-1" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Who is on a port" /></label>
      <label className="block space-y-0.5"><span className="text-slate-400">Command (one or more lines)</span><textarea aria-label="Snippet command" rows={3} className="w-full nc2-in rounded px-2 py-1 mono" value={edit.cmd} onChange={(e) => setEdit({ ...edit, cmd: e.target.value })} placeholder="show mac address-table interface {port}" /></label>
      <label className="block space-y-0.5"><span className="text-slate-400">Group</span><input aria-label="Snippet group" className="w-full nc2-in rounded px-2 py-1" value={edit.group} onChange={(e) => setEdit({ ...edit, group: e.target.value })} placeholder="Daily checks" /></label>
      <label className="flex items-center gap-1.5 text-slate-300"><input type="checkbox" aria-label="Show on the button bar" checked={!!edit.button} onChange={(e) => setEdit({ ...edit, button: e.target.checked })} />Show on the button bar</label>
      {edit.button && <ShowFor value={edit.on} set={(v) => setEdit({ ...edit, on: v })} sessions={sessions} />}
      <div className="flex gap-1 justify-end"><button type="button" className={btn} onClick={() => setEdit(null)}>Cancel</button><button type="button" id="ncfSnipSave" className={`${btn} nc2-pri`} disabled={!(edit.name || "").trim() || !(edit.cmd || "").trim()} onClick={save}>Save</button></div></div>}
  </aside>;
}

// ---------- the button bar: snippets marked "Show on the button bar" ----------
// Each can be for every session, a folder or one session; scripts marked "Button" are on it too.
export function ButtonBar({ send, openSnippets, session = null, run = null }: any) {
  const rows = (useCol(SNIPPETS) || []).filter(r => r.button && showsFor(r.on, session)), scripts = (useCol(SCRIPTS) || []).filter(r => r.button && showsFor(r.on, session));
  if (!rows.length && !scripts.length) return null;
  return <div className="shrink-0 flex flex-wrap items-center gap-1.5 px-3 py-1.5 text-[11px]" style={{ background: P.panel, borderTop: `1px solid ${P.line}` }} id="ncfButtons" role="toolbar" aria-label="Button bar">
    <ListChecks className="w-3.5 h-3.5 text-slate-500" />
    {rows.map(r => <button key={r.id} type="button" data-btn={r.name} className={btn} title={r.cmd} onClick={() => fields(r.cmd).length ? openSnippets() : send(r.cmd, "this")}>{r.name}</button>)}
    {scripts.map(r => <button key={r.id} type="button" data-btnscript={r.name} className={btn} title="Run this script here" onClick={() => run && run(r)}><Play className="w-3 h-3 text-lime-400" />{r.name}</button>)}</div>;
}

// ---------- importing sessions from other apps ----------
const unq = (s) => decodeURIComponent(String(s || "").replace(/%(?![0-9a-f]{2})/gi, "%25"));
const PUTTY = { ssh: "ssh", telnet: "telnet", serial: "serial", raw: "telnet", rlogin: "telnet" };
// Returns [{ name, proto, host, port, user, baud, folder }] from the text of an exported file.
export function parseSessions(text: string, fileName = "") {
  const out = [], t = String(text || "").replace(/^﻿/, "");
  // PuTTY: regedit export of HKCU\Software\SimonTatham\PuTTY\Sessions
  if (/SimonTatham\\PuTTY\\Sessions\\/i.test(t)) {
    for (const block of t.split(/\r?\n(?=\[)/)) { const h = block.match(/^\[[^\]]*\\Sessions\\([^\]]+)\]/i); if (!h) continue;
      const val = (k) => { const m = block.match(new RegExp(`^"${k}"=(?:"([^"]*)"|dword:([0-9a-f]+))`, "im")); return m ? (m[1] != null ? m[1] : String(parseInt(m[2], 16))) : ""; };
      const proto = PUTTY[(val("Protocol") || "ssh").toLowerCase()] || "ssh", name = unq(h[1]);
      if (name === "Default Settings") continue;
      out.push(proto === "serial" ? { name, proto, baud: +val("SerialSpeed") || 9600, folder: "From PuTTY" }
        : { name, proto, host: val("HostName"), port: +val("PortNumber") || (proto === "telnet" ? 23 : 22), user: val("UserName"), folder: "From PuTTY" }); }
    return out; }
  // MobaXterm: .mxtsessions / MobaXterm.ini — [Bookmarks…] with SubRep= and name=#icon#type%host%port%user%…
  if (/\[Bookmarks/i.test(t) && /SubRep=/i.test(t)) {
    let folder = "";
    for (const line of t.split(/\r?\n/)) { const sub = line.match(/^SubRep=(.*)$/i); if (sub) { folder = sub[1].trim().replace(/\\/g, " · "); continue; }
      const m = line.match(/^([^=]+)=#\d+#(\d+)%([^%]*)%([^%]*)%([^%]*)%/); if (!m) continue; const [, name, ty, host, port, user] = m;
      const proto = ty === "0" ? "ssh" : ty === "1" ? "telnet" : ty === "8" ? "serial" : ty === "4" ? "rdp" : null; if (!proto) continue;
      out.push(proto === "serial" ? { name: name.trim(), proto, baud: +port >= 300 ? +port : 9600, folder: folder || "From MobaXterm" } : { name: name.trim(), proto, host, port: +port || undefined, user: user === "-1" ? "" : user, folder: folder || "From MobaXterm" }); }
    return out; }
  // SecureCRT: File › Export Settings (.xml) — <key name="Sessions"> holding folders and sessions.
  if (/<VanDyke/i.test(t) || /<key name="Sessions">/i.test(t)) {
    const doc = new DOMParser().parseFromString(t, "text/xml"), root = [...doc.getElementsByTagName("key")].find(k => k.getAttribute("name") === "Sessions");
    const walk = (node, path) => { for (const k of [...node.children].filter(c => c.tagName === "key")) { const name = k.getAttribute("name") || "", get = (n) => { const e = [...k.children].find(c => c.getAttribute("name") === n); return e ? e.textContent || "" : ""; };
      if (name === "Default" || name === "__Default__") continue; const host = get("Hostname"), pn = get("Protocol Name").toLowerCase();
      if (host || pn) { const proto = /serial/.test(pn) ? "serial" : /telnet/.test(pn) ? "telnet" : "ssh"; const port = parseInt(get(proto === "telnet" ? "Port" : "[SSH2] Port"), 10) || parseInt(get("Port"), 10);
        out.push(proto === "serial" ? { name, proto, baud: parseInt(get("Baud Rate"), 10) || 9600, folder: path || "From SecureCRT" } : { name, proto, host, port: port || undefined, user: get("Username"), folder: path || "From SecureCRT" }); }
      else walk(k, path ? `${path} · ${name}` : name); } };
    if (root) walk(root, ""); return out; }
  // CSV with a header: name, protocol, host, port, user, folder, baud (any order; SecureCRT's CSV import uses the same names).
  const lines = t.split(/\r?\n/).filter(l => l.trim()); if (lines.length < 2) return out;
  const split = (l) => { const r = []; let cur = "", inQ = false;
    for (let i = 0; i < l.length; i++) { const ch = l[i];
      if (inQ) { if (ch === '"') { if (l[i + 1] === '"') { cur += '"'; i++; } else inQ = false; } else cur += ch; }
      else if (ch === '"') inQ = true; else if (ch === "," || ch === ";" || ch === "\t") { r.push(cur.trim()); cur = ""; } else cur += ch; }
    r.push(cur.trim()); return r; };
  const head = split(lines[0]).map(h => h.toLowerCase()), col = (row, ...names) => { const i = head.findIndex(h => names.includes(h)); return i >= 0 ? row[i] || "" : ""; };
  if (!head.some(h => ["host", "hostname", "address", "ip"].includes(h))) return out;
  for (const l of lines.slice(1)) { const r = split(l), host = col(r, "host", "hostname", "address", "ip"), protoRaw = col(r, "protocol", "proto", "type").toLowerCase();
    const proto = /serial|com/.test(protoRaw) ? "serial" : /telnet/.test(protoRaw) ? "telnet" : /sftp/.test(protoRaw) ? "sftp" : /rdp/.test(protoRaw) ? "rdp" : "ssh";
    const name = col(r, "name", "session", "session_name") || host; if (!name || (!host && proto !== "serial")) continue;
    out.push({ name, proto, host, port: +col(r, "port") || undefined, user: col(r, "user", "username"), folder: col(r, "folder", "group") || `From ${fileName || "CSV"}`, ...(proto === "serial" ? { baud: +col(r, "baud", "speed") || 9600 } : {}) }); }
  return out;
}

export function ImportSessions({ hotel, existing, sessCol, setNote, onDone }) {
  const [rows, setRows] = useState(null), [src, setSrc] = useState("");
  const read = async (f) => { if (!f) return; const r = parseSessions(await f.text(), f.name.replace(/\.[^.]+$/, "")); setSrc(f.name); setRows(r); if (!r.length) setNote(`No sessions were found in ${f.name}.`); };
  const dup = (r) => (existing || []).some(s => s.name === r.name && (s.host || "") === (r.host || ""));
  const go = async () => { let n = 0; for (const r of rows) { if (dup(r)) continue; await put(sessCol, newId(), { ...r, hotel, port: r.port ?? null }, `NetConfig session ${r.name} (imported)`); n++; }
    setNote(`${n} session${n === 1 ? "" : "s"} imported${rows.length - n ? `; ${rows.length - n} already there were skipped` : ""}. Passwords are never imported: add them in the Vault.`); onDone(); };
  return <div className="space-y-3 text-xs" id="ncfImport">
    <p className="text-slate-300">Bring your saved sessions from another app. Passwords are not read from these files. Each folder becomes a workspace.</p>
    <ul className="text-slate-400 list-disc pl-5 space-y-0.5">
      <li><b className="text-slate-200">PuTTY</b>: in Windows, run <span className="mono">regedit /e putty.reg HKEY_CURRENT_USER\Software\SimonTatham\PuTTY\Sessions</span>, then choose putty.reg.</li>
      <li><b className="text-slate-200">MobaXterm</b>: right-click User sessions › Export all sessions, then choose the .mxtsessions file.</li>
      <li><b className="text-slate-200">SecureCRT</b>: Tools › Export Settings (.xml), then choose that file.</li>
      <li><b className="text-slate-200">CSV</b>: a first line with name, protocol, host, port, user, folder (baud for console cables).</li></ul>
    <label className="inline-flex items-center gap-2 h-8 px-3 rounded cursor-pointer text-white bg-blue-600 hover:bg-blue-500"><Upload className="w-3.5 h-3.5" />Choose a file<input type="file" hidden id="ncfImportFile" accept=".reg,.mxtsessions,.ini,.xml,.csv,.txt" onChange={(e) => read(e.target.files[0])} /></label>
    {rows && rows.length > 0 && <><p className="text-slate-300">{rows.length} session{rows.length === 1 ? "" : "s"} in {src}:</p>
      <div className="max-h-56 overflow-y-auto border border-slate-700 rounded"><table className="w-full mono text-[11px]" id="ncfImportRows"><thead><tr className="text-slate-400"><th>Name</th><th>Type</th><th>Host</th><th>Workspace</th><th></th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}><td>{r.name}</td><td>{r.proto}</td><td>{r.proto === "serial" ? `${r.baud} baud` : `${r.user ? `${r.user}@` : ""}${r.host}${r.port ? `:${r.port}` : ""}`}</td><td>{r.folder}</td><td className="text-amber-400">{dup(r) ? "already there" : ""}</td></tr>)}</tbody></table></div>
      <div className="flex justify-end"><button type="button" id="ncfImportGo" onClick={go} className="h-8 px-4 rounded text-white font-medium bg-emerald-600 hover:bg-emerald-500">Import {rows.filter(r => !dup(r)).length}</button></div></>}
  </div>;
}
