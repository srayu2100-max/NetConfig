// Scripts (the market report's Should 28): write or record a script, run it on one or more connected sessions, watch
// its output, and put it on the button bar. How they run is in ../script.ts.
import { useEffect, useState } from "react";
import { Play, Square, Plus, Trash2, Circle, Save } from "lucide-react";
import { useCol, newId, put, del } from "../../suite/data";
import { SCRIPTS, EXAMPLE, HELP, RUNS, onRuns, runScript, recordScript } from "../script";
import { P, btn, pri, inp } from "../theme";
import { Modal } from "../shared";
import { QuickPick } from "../targets";
import { CircleHelp } from "lucide-react";

export const useRuns = () => { const [, t] = useState(0); useEffect(() => onRuns(() => t((x) => x + 1)), []); return RUNS; };
// "Show for": every session, a folder, or one session. Snippets and scripts on the button bar share it.
export function ShowFor({ value, set, sessions }) { const folders = [...new Set<string>((sessions || []).map((s) => s.folder || "").filter(Boolean))].sort();
  return <select aria-label="Show the button for" className="nc2-in h-7 rounded px-1 text-[11px]" value={value || ""} onChange={(e) => set(e.target.value)}><option value="">in every session</option>
    {folders.length > 0 && <optgroup label="Folder">{folders.map((f) => <option key={f} value={`f:${f}`}>{f}</option>)}</optgroup>}<optgroup label="Session">{(sessions || []).map((s) => <option key={s.id} value={`s:${s.id}`}>{s.name}</option>)}</optgroup></select>; }
// A script's question, in front of whatever is open.
export function ScriptAsk() { const r = useRuns().find((x) => x.ask), [v, setV] = useState(""); useEffect(() => setV(""), [r && r.ask]); if (!r || !r.ask) return null; const go = (x) => r.ask && r.ask.answer(x);
  return <Modal title={`${r.name} asks (${r.session})`} I={CircleHelp} c="#A3E635" top narrow onClose={() => go(null)} ok="Close"><form onSubmit={(e) => { e.preventDefault(); go(v); }} className="space-y-3"><p className="whitespace-pre-wrap text-slate-200">{r.ask.q}</p>
    <div className="flex gap-2"><input autoFocus aria-label="Answer" className={`${inp} flex-1`} value={v} onChange={(e) => setV(e.target.value)} /><button type="submit" data-scriptanswer className={pri}>OK</button></div></form></Modal>; }

const C = { running: "#60A5FA", done: "#34D399", stopped: "#FBBF24", failed: "#F87171" };
export function Scripts({ live, sessions, setNote, ctx }) {
  const rows = useCol(SCRIPTS) || [], runs = useRuns(), [ed, setEd] = useState<any>(null), [on, setOn] = useState(() => new Set<string>()), [rec, setRec] = useState<any>(null), [sure, setSure] = useState(""), [recKey, setRecKey] = useState("");
  const L: [string, any][] = live().filter(([, a]) => a.tap), chosen = L.filter(([k]) => on.has(k)), dirty = ed && (() => { const o = rows.find((r) => r.id === ed.id); return !o || ["name", "code", "button", "on"].some((k) => (o[k] || "") !== (ed[k] || "")); })();
  const save = async () => { const name = (ed.name || "").trim(); if (!name) return setNote("Give the script a name."); const id = ed.id || newId(), v = { name: name.slice(0, 60), code: ed.code || "", button: !!ed.button, on: ed.on || "" }; await put(SCRIPTS, id, v, `NetConfig script ${name}`); setEd({ id, ...v }); setNote("Saved."); };
  const pick = (r) => { if (dirty && sure !== `p${r.id || ""}`) { setSure(`p${r.id || ""}`); return setNote("This script has changes that aren't saved. Save, or press again to leave them."); } setSure(""); setEd({ ...r }); };
  const run = () => { if (!chosen.length) return setNote("Choose at least one connected session."); for (const [k, a] of chosen) runScript({ name: ed.name || "New script", code: ed.code }, k, a); };
  const record = () => { if (rec) { const code = rec.stop(); setRec(null); if (!code) return setNote("Nothing was typed: no script made."); return setEd({ name: `Recorded in ${rec.name}`, code, button: false, on: "" }); }
    const x = L.find(([k]) => k === recKey) || L[0]; if (!x) return setNote("Connect a session first."); if (dirty) return setNote("Save this script first."); setRec({ name: x[1].name, stop: recordScript(x[1]) }); setNote(`Recording: type in ${x[1].name}, then come back here and press Stop.`); };
  return <div className="px-6 pb-6 text-xs flex gap-4 items-start" id="ncfScripts">
    <div className="w-60 shrink-0 space-y-2"><button type="button" data-scriptnew className={btn} onClick={() => pick({ name: "", code: EXAMPLE, button: false, on: "" })}><Plus className="w-3.5 h-3.5" />New script</button>
      <div className="flex gap-1.5"><button type="button" data-scriptrec className={btn} style={rec ? { background: "#b91c1c", color: "#fff" } : undefined} disabled={!L.length && !rec} onClick={record}><Circle className="w-3 h-3 fill-current text-red-400" />{rec ? `Stop (${rec.name})` : "Record"}</button>
        {!rec && L.length > 1 && <select aria-label="Session to record" className="nc2-in h-8 rounded px-1 min-w-0 flex-1" value={recKey} onChange={(e) => setRecKey(e.target.value)}>{L.map(([k, a]) => <option key={k} value={k}>{a.name}</option>)}</select>}</div>
      {rows.map((r) => <button key={r.id} type="button" data-script={r.name} onClick={() => pick(r)} className="block w-full text-left px-2.5 py-2 rounded hover:bg-[#1f2328] text-slate-200 truncate" style={{ background: ed && ed.id === r.id ? "#1f2a24" : P.panel }}>{r.name}{r.button && <span className="ml-1 text-[9px] text-cyan-400">BUTTON</span>}</button>)}
      {!rows.length && <p className="text-slate-500">No scripts yet. Record writes one from what you type in a session.</p>}</div>
    <div className="flex-1 min-w-0 space-y-3">
      {!ed ? <p className="text-slate-400 pt-1">A script types commands in a session, reads the answers and decides what to do next. It is written in JavaScript. Choose one, press New script, or record one.</p> : <>
        <div className="flex flex-wrap items-center gap-2"><input aria-label="Script name" className={`${inp} w-64`} placeholder="Name" value={ed.name} onChange={(e) => setEd({ ...ed, name: e.target.value })} />
          <label className="flex items-center gap-1.5 text-slate-300"><input type="checkbox" aria-label="Script on the button bar" checked={!!ed.button} onChange={(e) => setEd({ ...ed, button: e.target.checked })} />Button</label>{ed.button && <ShowFor value={ed.on} set={(v) => setEd({ ...ed, on: v })} sessions={sessions} />}
          <button type="button" data-scriptsave className={pri} disabled={!dirty} onClick={save}><Save className="w-3.5 h-3.5" />Save</button>
          {ed.id && <button type="button" data-scriptdel className={btn} onBlur={() => setSure("")} onClick={async () => { if (sure !== "del") return setSure("del"); await del(SCRIPTS, ed.id); setSure(""); setEd(null); }}><Trash2 className="w-3.5 h-3.5" />{sure === "del" ? "Delete for good?" : "Delete"}</button>}</div>
        <textarea aria-label="Script" spellCheck={false} rows={14} className="nc2-in mono w-full rounded p-3 text-[12.5px] leading-relaxed" value={ed.code} onChange={(e) => setEd({ ...ed, code: e.target.value })}
          onKeyDown={(e) => { if (e.key !== "Tab" || e.shiftKey) return; e.preventDefault(); const t = e.currentTarget, a = t.selectionStart; const code = ed.code.slice(0, a) + "  " + ed.code.slice(t.selectionEnd); setEd({ ...ed, code }); setTimeout(() => t.setSelectionRange(a + 2, a + 2), 0); }} />
        <div className="flex flex-wrap items-center gap-3"><button type="button" data-scriptrun className={pri} disabled={!chosen.length} onClick={run}><Play className="w-3.5 h-3.5" />Run{chosen.length > 1 ? ` on ${chosen.length}` : ""}</button>
          {L.length ? L.map(([k, a]) => <label key={k} className="flex items-center gap-1.5 text-slate-300"><input type="checkbox" data-scripton={a.name} checked={on.has(k)} onChange={() => setOn((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; })} />{a.name}</label>) : <span className="text-slate-500">Connect a session to run it.</span>}
          {L.length > 1 && <QuickPick live={L} ctx={ctx} keys={on} setKeys={setOn} setNote={setNote} />}</div>
        <details className="text-slate-400"><summary className="cursor-pointer">What a script can do</summary><table className="mt-2"><tbody>{HELP.map(([c, d]) => <tr key={c}><td className="mono text-cyan-200 whitespace-nowrap">{c}</td><td>{d}</td></tr>)}</tbody></table>
          <p className="mt-2">Scripts can't use the network, open files or read the vault. Everything they send is in the audit log.</p></details></>}
      {runs.map((r) => <div key={r.id} data-run={r.state} className="rounded" style={{ border: `1px solid ${P.line}` }}><div className="flex items-center gap-2 px-3 py-1.5" style={{ background: P.panel }}><span style={{ color: C[r.state] }}>● {r.state}</span><b className="text-slate-200">{r.name}</b><span className="text-slate-400">on {r.session}</span>
        {r.state === "running" && <button type="button" data-runstop className={`${btn} ml-auto`} onClick={r.stop}><Square className="w-3 h-3" />Stop</button>}</div>{r.out.length > 0 && <pre className="mono m-0 p-3 text-slate-300 max-h-60 overflow-auto">{r.out.join("\n")}</pre>}</div>)}
    </div></div>;
}
