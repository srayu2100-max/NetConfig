// The audit log page (the plan's Phase 2, 6 Dec 2026): every connection and every line sent to a device, newest first,
// with who sent it and from where (typed, broadcast, snippet, logon action). Check the log walks the hash chain
// (electron/audit.js) and says whether any entry was changed or removed. Export saves a CSV for an auditor.
import { useEffect, useState } from "react";
import { ShieldCheck, ShieldAlert, Download, FolderOpen, RefreshCw, Play } from "lucide-react";
import { desktop } from "../../lib/desktop";
import { P, btn, inp } from "../theme";

const KC = { connect: "text-emerald-400", disconnect: "text-slate-400", command: "text-slate-200", send: "text-amber-300", transfer: "text-sky-300", change: "text-fuchsia-300", record: "text-red-300", mcp: "text-cyan-300" };

export function AuditLog({ setNote, onReplay = null }: { setNote: any; onReplay?: null | ((id: string, at: string) => void) }) {
  const A = desktop() && desktop().audit;
  const [rows, setRows] = useState([]), [q, setQ] = useState(""), [from, setFrom] = useState(""), [to, setTo] = useState(""), [chk, setChk] = useState(null), [busy, setBusy] = useState(false);
  const query = () => ({ q, from: from ? `${from}T00:00:00` : "", to: to ? `${to}T23:59:59.999` : "", limit: 2000 });
  const load = async () => { if (!A) return; setBusy(true); try { setRows(await A.list(query())); } finally { setBusy(false); } };
  useEffect(() => { load(); if (A) A.verify().then(setChk); }, []);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [q, from, to]);
  if (!A) return <div className="px-6 pb-6 text-xs text-slate-400" id="ncfAudit">The audit log is kept by the NetConfig desktop app.</div>;
  const check = async () => { const r = await A.verify(); setChk(r); setNote(r.ok ? `The audit log is complete: ${r.count} entries, none changed or removed.` : `The audit log was changed: ${r.message}`); };
  const exp = async () => { const r = await A.export(query()); if (r && r.ok) setNote(`${r.count} entries exported to ${r.path}.`); };
  return <div className="px-6 pb-6 space-y-3 text-xs" id="ncfAudit">
    <div className="flex flex-wrap items-center gap-2">      {chk && <span id="ncfAuditChain" className={`px-2 py-0.5 rounded text-[10px] inline-flex items-center gap-1 ${chk.ok ? "bg-emerald-900 text-emerald-300" : "bg-red-900 text-red-200"}`}>
        {chk.ok ? <ShieldCheck className="w-3 h-3" /> : <ShieldAlert className="w-3 h-3" />}{chk.ok ? `${chk.count} entries, unchanged` : chk.message}</span>}
      <span className="ml-auto flex flex-wrap gap-2"><button type="button" id="ncfAuditCheck" className={btn} onClick={check}><ShieldCheck className="w-3.5 h-3.5" />Check the log</button>
        <button type="button" id="ncfAuditExport" className={btn} onClick={exp}><Download className="w-3.5 h-3.5" />Export CSV</button>
        <button type="button" className={btn} onClick={() => A.openFolder()}><FolderOpen className="w-3.5 h-3.5" />Show the file</button>
        <button type="button" aria-label="Refresh" className={btn} onClick={load}><RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} /></button></span></div>
    <p className="text-slate-400">Every connection, every line sent to a device and every file moved, with who did it. Lines typed at a password prompt and passwords from the vault are written as hidden. Each entry is chained to the one before it, so Check the log shows if any was changed or removed.</p>
    <div className="flex flex-wrap gap-2"><input aria-label="Search the audit log" className={`${inp} w-72`} value={q} placeholder="Search: device, command, user…" onChange={(e) => setQ(e.target.value)} />
      <label className="flex items-center gap-1 text-slate-400">From<input aria-label="From date" type="date" className={inp} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      <label className="flex items-center gap-1 text-slate-400">To<input aria-label="To date" type="date" className={inp} value={to} onChange={(e) => setTo(e.target.value)} /></label>
      <span className="self-center text-slate-500">{rows.length >= 2000 ? "the newest 2,000 shown" : `${rows.length} shown`}</span></div>
    <div className="rounded border overflow-auto max-h-[65vh]" style={{ borderColor: P.line }}><table className="w-full mono text-[11px]" id="ncfAuditRows">
      <thead className="sticky top-0" style={{ background: P.panel }}><tr className="text-left text-slate-400"><th className="px-2 py-1">When</th><th>Who</th><th>Session</th><th>Device</th><th>What</th><th>Sent</th><th>From</th><th></th></tr></thead>
      <tbody>{rows.map((r: any) => <tr key={r.seq} data-audit={r.kind} className="border-t" style={{ borderColor: P.line }}>
        <td className="px-2 py-0.5 whitespace-nowrap text-slate-400">{new Date(r.at).toLocaleString("en-GB")}</td><td>{r.user}</td><td className="truncate max-w-[10rem]">{r.session}</td><td>{r.host}</td>
        <td className={KC[r.kind] || ""}>{r.kind}</td><td className={`${KC[r.kind] || ""} break-all`}>{r.text}</td><td className="text-slate-500 whitespace-nowrap">{r.via || (r.kind === "command" ? "typed" : "")}</td>
        <td>{r.rec && onReplay && !/^recording deleted/.test(r.text) && <button type="button" data-replay={r.seq} title="Play the session's recording from this moment" onClick={() => onReplay(r.rec, r.at)} className="inline-flex items-center gap-1 text-cyan-400 hover:underline"><Play className="w-3 h-3" />Replay</button>}</td></tr>)}</tbody></table>
      {!rows.length && <p className="p-3 text-slate-500">{q || from || to ? "Nothing matches." : "Nothing yet. Connect to a device and the log starts."}</p>}</div>
  </div>;
}
