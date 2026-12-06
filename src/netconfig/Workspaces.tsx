// Saved workspaces (the plan's Phase 2, 6 Dec 2026): keep the open tabs, the one in front and the split under a name,
// and open them again later, connecting the SSH and Telnet sessions if asked. Kept in localStorage netconfig.workspaces,
// so Back up all data includes them.
import { useState } from "react";
import { Save, FolderOpen, Trash2 } from "lucide-react";

export const WS_KEY = "netconfig.workspaces";
export const loadWs = (): any[] => { try { const v = JSON.parse(localStorage.getItem(WS_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
const saveWs = (v) => { try { localStorage.setItem(WS_KEY, JSON.stringify(v)); } catch (e) {} };
const btn = "nc2-btn inline-flex items-center gap-1.5 h-8 px-3 rounded text-xs font-medium", inp = "nc2-in h-8 rounded px-2.5 text-xs";

// tabs: the open tabs ({k, t, c}); keepable(k): whether a tab can be opened again (quick-connect tabs can't).
export function Workspaces({ tabs, cur, split, keepable, onOpen, setNote }) {
  const [list, setList] = useState(loadWs), [name, setName] = useState(""), [conn, setConn] = useState(true);
  const kept = tabs.filter(t => keepable(t.k));
  const save = () => { const n = name.trim() || `Workspace ${list.length + 1}`;
    const w = { name: n, tabs: kept.map(({ k, t, c }) => ({ k, t, c })), cur: keepable(cur) ? cur : null, split: split && keepable(split) ? split : null, at: new Date().toISOString() };
    const v = [...list.filter(x => x.name !== n), w]; setList(v); saveWs(v); setName(""); setNote(`Workspace "${n}" is saved with ${w.tabs.length} tab${w.tabs.length === 1 ? "" : "s"}.`); };
  const del = (n) => { const v = list.filter(x => x.name !== n); setList(v); saveWs(v); };
  return <div className="space-y-3 text-xs" id="ncfWs">
    <p className="text-slate-400">A workspace keeps the tabs that are open now, the one in front and the split view, so a set of devices and tools opens again with one click.</p>
    <div className="flex flex-wrap items-center gap-2"><input aria-label="Workspace name" className={`${inp} w-56`} value={name} placeholder="Name, e.g. Core switches" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") save(); }} />
      <button type="button" id="ncfWsSave" className={`${btn} nc2-pri`} onClick={save} disabled={!kept.length}><Save className="w-3.5 h-3.5" />Save the open tabs ({kept.length})</button></div>
    <label className="flex items-center gap-1.5 text-slate-300"><input type="checkbox" aria-label="Connect the sessions when opening" checked={conn} onChange={(e) => setConn(e.target.checked)} />Connect the SSH and Telnet sessions when opening</label>
    {!list.length ? <p className="text-slate-500">No workspaces saved yet.</p>
      : <ul className="space-y-1">{list.map(w => <li key={w.name} data-ws={w.name} className="flex items-center gap-2 rounded px-2 py-1.5 bg-slate-800">
        <span className="font-medium">{w.name}</span><span className="text-slate-500 truncate">{w.tabs.map(t => t.t).join(", ")}</span>
        <span className="ml-auto flex gap-1"><button type="button" data-wsopen className={btn} onClick={() => onOpen(w, conn)}><FolderOpen className="w-3.5 h-3.5" />Open</button>
          <button type="button" data-wsdel aria-label={`Delete ${w.name}`} className={btn} onClick={() => del(w.name)}><Trash2 className="w-3.5 h-3.5" /></button></span></li>)}</ul>}
  </div>;
}
