// The Problem log page (owner, 23 Dec 2026): what went wrong in NetConfig, what to try, what was done just before, and a
// report to copy or save for whoever fixes it. electron/trouble.js keeps it, with a daily text file of every click.
// Broken: a page that fails says so in its own tab, and the others go on; before, one failing page left the whole window empty.
import { Component, useEffect, useState } from "react";
import { Copy, Download, FolderOpen, RefreshCw, Trash2, CircleAlert } from "lucide-react";
import { desktop } from "../../lib/desktop";
import { problem } from "../../lib/trouble";
import { P, btn, inp, pri } from "../theme";

const LEVEL: Record<string, [string, string]> = { error: ["Error", "bg-red-900 text-red-200"], warning: ["Warning", "bg-amber-900 text-amber-200"], info: ["Note", "bg-slate-700 text-slate-200"] };
const api = () => { const d = desktop(); return d && d.trouble ? d.trouble : null; };

export function Problems({ setNote }: { setNote: (t: string) => void }) {
  const A = api(), [rows, setRows] = useState<any[]>([]), [q, setQ] = useState(""), [level, setLevel] = useState(""), [open, setOpen] = useState(""), [text, setText] = useState<any>(null), [sure, setSure] = useState(false);
  const load = async () => { if (!A) return; const r = await A.list({ q, level }); if (r && r.ok) { setRows(r.rows); setText(r.text); } };
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [q, level]);
  if (!A) return <div className="px-6 pb-6 text-xs text-slate-400" id="ncfProblems">The problem log is kept by the NetConfig desktop app.</div>;
  const copy = async () => { const r = await A.report(); if (!r.ok) return setNote(r.message || "The report couldn't be made."); try { await navigator.clipboard.writeText(r.text); setNote("The problem report is copied. Paste it to whoever fixes NetConfig."); } catch (e) { setNote("The report couldn't be copied. Use Save report."); } };
  const save = async () => { const r = await A.save(); if (r.ok) setNote(`The problem report is saved: ${r.path}.`); else if (r.message) setNote(r.message); };
  const clear = async () => { if (!sure) return setSure(true); setSure(false); const r = await A.clear(); setNote(r.ok ? "The problem log is empty. The text files are kept." : r.message); load(); };
  const folder = async () => { const r = await A.openFolder(); if (!r.ok && r.message) setNote(r.message); };
  const turn = async (on: boolean) => { const r = await A.text(on); if (r.ok) setText((t: any) => ({ ...t, on: r.on })); else setNote(r.message); };
  return <div className="px-6 pb-6 space-y-3 text-xs" id="ncfProblems">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" id="ncfProbSave" className={pri} onClick={save}><Download className="w-3.5 h-3.5" />Save report</button>
      <button type="button" id="ncfProbCopy" className={btn} onClick={copy}><Copy className="w-3.5 h-3.5" />Copy report</button>
      <button type="button" id="ncfProbFolder" className={btn} onClick={folder}><FolderOpen className="w-3.5 h-3.5" />Open the NetConfig Log folder</button>
      <button type="button" id="ncfProbClear" className={`${btn} ml-auto`} onClick={clear} onBlur={() => setSure(false)}><Trash2 className="w-3.5 h-3.5" />{sure ? "Press again to empty it" : "Empty the log"}</button>
      <button type="button" aria-label="Refresh" className={btn} onClick={load}><RefreshCw className="w-3.5 h-3.5" /></button></div>
    {text && <label className="flex items-center gap-2"><input type="checkbox" id="ncfProbText" checked={text.on} onChange={(e) => turn(e.target.checked)} /><span>Write every click and page opened in a daily text file</span><span className="mono text-slate-500" data-notx>{text.folder}</span></label>}
    <p className="text-slate-400">Kept on this computer for 30 days and sent to nobody. What you type is not written, and passwords NetConfig recognises are hidden. Device names and addresses can be in it.</p>
    <div className="flex flex-wrap gap-2"><input aria-label="Search the problem log" className={`${inp} w-72`} value={q} placeholder="Search" onChange={(e) => setQ(e.target.value)} />
      <select aria-label="Which problems" className={inp} value={level} onChange={(e) => setLevel(e.target.value)}><option value="">All</option><option value="error">Errors</option><option value="warning">Warnings</option></select></div>
    <div className="space-y-2" id="ncfProbRows">{rows.map((r, i) => { const k = `${r.at}${i}`, [name, col] = LEVEL[r.level] || LEVEL.info; return <div key={k} data-problem={r.level} className="rounded border p-3 space-y-1.5" style={{ borderColor: P.line, background: P.card }}>
      <div className="flex flex-wrap items-center gap-2"><span className={`px-2 py-0.5 rounded text-[10px] ${col}`}>{name}</span><b className="text-slate-200">{r.area}</b><span className="text-slate-500">{new Date(r.at).toLocaleString("en-GB")}</span>
        {!!r.again && <span className="text-slate-500">{`${r.again} more times`}</span>}
        {(r.before || r.detail) && <button type="button" className="ml-auto text-cyan-400 hover:underline" aria-expanded={open === k} onClick={() => setOpen(open === k ? "" : k)}>{open === k ? "Hide details" : "Details"}</button>}</div>
      <p className="text-slate-200 break-words" data-notx>{r.text}</p>
      {r.fix && <p className="text-emerald-300"><b>What to try</b>: {r.fix}</p>}
      {open === k && <div className="space-y-2 pt-1">{r.before && <div><b className="text-slate-400">Just before</b><pre className="mono text-[11px] whitespace-pre-wrap text-slate-400" data-notx>{r.before.join("\n")}</pre></div>}
        {r.detail && <pre className="mono text-[11px] whitespace-pre-wrap break-words text-slate-500 max-h-60 overflow-auto" data-notx>{r.detail}</pre>}</div>}</div>; })}
      {!rows.length && <p className="p-3 text-slate-500">{q || level ? "Nothing matches." : "No problems so far."}</p>}</div>
  </div>;
}

export class Broken extends Component<{ children: any; name?: string; whole?: boolean }, { e: any }> {
  state = { e: null as any };
  static getDerivedStateFromError(e: any) { return { e: e || new Error("unknown") }; }
  componentDidCatch(e: any, info: any) { problem(this.props.name ? `Page "${this.props.name}"` : "NetConfig page", e, `\nIn:${(info && info.componentStack) || ""}`); }
  render() {
    const { e } = this.state; if (!e) return this.props.children; const { whole } = this.props, A = api();
    return <div role="alert" data-broken className="p-6 space-y-3 text-[13px]" style={{ color: P.text, background: P.bg, minHeight: whole ? "100vh" : undefined }}>
      <div className="flex items-center gap-2 font-bold"><CircleAlert className="w-5 h-5 text-red-400" />{whole ? "NetConfig ran into a problem." : "This page ran into a problem."}</div>
      <p style={{ color: P.muted }}>{whole ? "Your saved data is still on this computer. Opening the window again ends its sessions." : "Your other tabs and sessions go on. The problem is in the Problem log (Tools)."}</p>
      <pre className="mono text-[11px] whitespace-pre-wrap text-red-300" data-notx>{String(e.message || e)}</pre>
      <div className="flex gap-2"><button type="button" className={pri} onClick={() => (whole ? location.reload() : this.setState({ e: null }))}>{whole ? "Open NetConfig again" : "Try again"}</button>
        {A && <button type="button" className={btn} onClick={() => A.save()}><Download className="w-3.5 h-3.5" />Save report</button>}</div></div>;
  }
}
