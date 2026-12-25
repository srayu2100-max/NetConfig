// Workspaces (owner, 23 Dec 2026, design approved): a named, coloured group of saved sessions. The sessions list is
// grouped by workspace; Open all opens and connects the whole group, + adds a device to it, and the menu edits it.
// A session can be in several workspaces: a workspace only keeps the ids. It can also keep pages (Audit log, IP plan…)
// that open with it, from "Save tabs as workspace".
// Kept in localStorage netconfig.workspaces, so Back up all data includes them, as { v: 2, list, adopted }.
// adopted: the sessions whose folder was already turned into a workspace, so taking one out later is respected.
import { useEffect, useState } from "react";
import { X, Plus, Play, Ellipsis, ChevronDown, ChevronRight, Pencil, LayoutGrid } from "lucide-react";
import { btn, pri, inpText as inp } from "../theme";
import { P, PROTO } from "../shared";
import { newId } from "../../suite/data";

export const WS_KEY = "netconfig.workspaces";
export const WS_COLORS = [["Green", "#34D399"], ["Orange", "#FB923C"], ["Blue", "#60A5FA"], ["Purple", "#C084FC"], ["Yellow", "#FBBF24"], ["Pink", "#F472B6"]];
export type Workspace = { id: string; name: string; color: string; ids: string[]; pages: { k: string; t: string; c: string }[]; cur?: string | null; split?: string | null; shut?: boolean };
export type WsData = { v: 2; list: Workspace[]; adopted: string[] };
export const colorAt = (i: number) => WS_COLORS[i % WS_COLORS.length][1];
// A tab that isn't a session and can be opened again. The Config builder was removed (23 Dec 2026).
export const isPage = (k: string) => !k.startsWith("s:") && k !== "home" && k !== "builder";

// Before 23 Dec 2026 a workspace was only a list of tabs ({ name, tabs: [{k, t, c}], cur, split }) in a plain array.
const fromOld = (w: any, i: number): Workspace => { const tabs = Array.isArray(w.tabs) ? w.tabs : [];
  return { id: newId(), name: String(w.name || `Workspace ${i + 1}`), color: colorAt(i), ids: tabs.filter(t => t.k.startsWith("s:")).map(t => t.k.slice(2)), pages: tabs.filter(t => isPage(t.k)), cur: w.cur || null, split: w.split || null }; };
// The Setup guide became part of AI Config (24 Dec 2026): a workspace that kept its page opens AI Config instead.
const noGuide = (w: Workspace): Workspace => (w.pages || []).some(p => p.k === "guide") ? { ...w, cur: w.cur === "guide" ? "ai" : w.cur, split: w.split === "guide" ? "ai" : w.split,
  pages: w.pages.map(p => p.k === "guide" ? { ...p, k: "ai", t: "Set up with AI" } : p).filter((p, i, l) => l.findIndex(x => x.k === p.k) === i) } : w;
export const loadWs = (): WsData => { try { const v = JSON.parse(localStorage.getItem(WS_KEY) || "null");
    if (Array.isArray(v)) return { v: 2, list: v.map(fromOld).map(noGuide), adopted: [] };
    if (v && Array.isArray(v.list)) return { v: 2, list: v.list.map(noGuide), adopted: Array.isArray(v.adopted) ? v.adopted : [] }; } catch (e) {}
  return { v: 2, list: [], adopted: [] }; };
export const storeWs = (d: WsData) => { try { localStorage.setItem(WS_KEY, JSON.stringify(d)); } catch (e) {} };

// Sessions with a folder (made before workspaces, or just imported) go into the workspace of that name, once.
export function adoptFolders(d: WsData, sessions: any[]): WsData | null {
  const seen = new Set(d.adopted), fresh = sessions.filter(s => s.folder && !seen.has(s.id)); if (!fresh.length) return null;
  const list = d.list.map(w => ({ ...w }));
  for (const s of fresh) { const name = String(s.folder).trim(); if (!name) continue; let w = list.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (!w) list.push(w = { id: newId(), name, color: colorAt(list.length), ids: [], pages: [] });
    if (!w.ids.includes(s.id)) w.ids = [...w.ids, s.id]; }
  return { v: 2, list, adopted: [...d.adopted, ...fresh.map(s => s.id)] };
}
// The workspaces a session is in become exactly these.
export const putIn = (list: Workspace[], sid: string, wsIds: string[]) => list.map(w => { const has = w.ids.includes(sid), want = wsIds.includes(w.id);
  return has === want ? w : { ...w, ids: want ? [...w.ids, sid] : w.ids.filter(i => i !== sid), shut: want ? false : w.shut }; });

// The workspaces to choose from in New session and Add device; the same look in both.
export const WsPick = ({ list, ws, setWs, children = null }: { list: { id: string; name: string; color: string }[]; ws: string[]; setWs: (ids: string[]) => void; children?: any }) =>
  <div id="ncfEditWs"><span className="block font-medium text-slate-400 mb-2">Workspace</span><div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-0.5" role="group" aria-label="Workspace">
    {[...list, { id: "", name: "None", color: "#7C8591" }].map(w => { const on = w.id ? ws.includes(w.id) : !ws.length; return <button key={w.id || "-"} type="button" aria-pressed={on} onClick={() => setWs(!w.id ? [] : on ? ws.filter(x => x !== w.id) : [...ws, w.id])}
      className="h-8 px-3 rounded-lg inline-flex items-center gap-2" style={{ background: on ? "#1f3a2b" : P.bg, color: on ? "#fff" : P.muted, border: `1px solid ${on ? P.accent : P.line}` }}><span className="w-2.5 h-2.5 rounded-[3px]" style={{ background: w.color }} />{w.name}</button>; })}{children}</div></div>;

// ---------- the groups in the sessions list ----------
const act = "shrink-0 h-7 grid place-items-center rounded-md hover:bg-[#2a2f35] hover:text-white";
export function WsTree({ list, sessions, q, live, openKeys, cur, narrow, onLaunch, onEdit, onOpenAll, onAdd, onShut, menuOf }) {
  const [menu, setMenu] = useState<string | null>(null), [at, setAt] = useState({ left: 0, top: 0 }), [looseShut, setLooseShut] = useState(false);
  useEffect(() => { if (!menu) return; const off = (e) => { if (!(e.target as HTMLElement).closest?.("[data-wsmenubox]")) setMenu(null); }, esc = (e) => { if (e.key === "Escape") setMenu(null); };
    document.addEventListener("pointerdown", off); document.addEventListener("keydown", esc); return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", esc); }; }, [menu]);
  // The menu is placed on the window, not in the list: the list scrolls, and cut off a menu wider than itself.
  const show = (id: string, e) => { if (menu === id) return setMenu(null); const r = e.currentTarget.getBoundingClientRect(), n = menuOf(list.find(w => w.id === id)).length * 32 + 14;
    setAt({ left: Math.max(88, r.right - 240), top: r.bottom + 4 + n > window.innerHeight ? Math.max(8, r.top - 4 - n) : r.bottom + 4 }); setMenu(id); };
  useEffect(() => { if (!menu) return; const off = () => setMenu(null); window.addEventListener("resize", off); document.addEventListener("scroll", off, true); return () => { window.removeEventListener("resize", off); document.removeEventListener("scroll", off, true); }; }, [menu]);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean), by = new Map<string, any>(sessions.map(s => [s.id, s])), used = new Set(list.flatMap(w => w.ids));
  const hit = (g, s) => words.every(w => `${g} ${s.name} ${s.host || ""}`.toLowerCase().includes(w));
  const loose = sessions.filter(s => !used.has(s.id));
  const groups = [...list.map(w => ({ w, all: w.ids.map(i => by.get(i)).filter(Boolean) })), ...(loose.length ? [{ w: { id: "", name: list.length ? "Not in a workspace" : "Saved sessions", color: "#7C8591", pages: [], shut: looseShut } as any, all: loose }] : [])]
    .map(g => ({ ...g, rows: g.all.filter(s => hit(g.w.id ? g.w.name : "", s)) })).filter(g => !words.length || g.rows.length);
  if (!groups.length) return <p className="px-2 py-1 text-slate-400">{words.length ? "Nothing matches." : "No sessions yet. New session adds an SSH, console cable, SFTP, RDP, Telnet or FTP session; New workspace makes a group for them."}</p>;
  return <>{groups.map(({ w, all, rows }) => { const open = !w.shut || words.length > 0;
    return <section key={w.id || "-"} data-ws={w.name} aria-label={w.name} className="relative">
      <div className="flex items-center gap-0.5 h-9 pr-0.5" style={{ color: P.muted }}>
        <button type="button" aria-expanded={open} onClick={() => w.id ? onShut(w) : setLooseShut(x => !x)} className="flex-1 min-w-0 h-8 px-1.5 rounded-lg flex items-center gap-2 text-left font-semibold text-white hover:bg-[#1f2328]" title={w.name}>
          {open ? <ChevronDown className="w-3 h-3 shrink-0 text-slate-400" /> : <ChevronRight className="w-3 h-3 shrink-0 text-slate-400" />}<span className="w-2.5 h-2.5 rounded-[3px] shrink-0" style={{ background: w.color }} /><span className="truncate">{w.name}</span><span className="font-normal text-xs" style={{ color: P.muted }}>{all.length}</span></button>
        {w.id && <>{(all.length > 0 || w.pages.length > 0) && <button type="button" data-wsopen aria-label={`Open all in ${w.name}`} title="Open and connect every device" onClick={() => onOpenAll(w)} className={`${act} px-1.5 !flex items-center gap-1 text-xs font-medium`} style={{ color: "#5fd897" }}><Play className="w-3 h-3" />{!narrow && "Open all"}</button>}
          <button type="button" data-wsadd aria-label={`Add a device to ${w.name}`} title="Add a device to this workspace" onClick={() => onAdd(w)} className={`${act} w-7`}><Plus className="w-4 h-4" /></button>
          <span data-wsmenubox={menu === w.id ? "" : undefined}><button type="button" data-wsmenu aria-haspopup="menu" aria-expanded={menu === w.id} aria-label={`Menu of ${w.name}`} title="More" onClick={(e) => show(w.id, e)} className={`${act} w-7`}><Ellipsis className="w-4 h-4" /></button>
            {menu === w.id && <div role="menu" className="fixed z-40 w-60 p-1.5 rounded-[10px] flex flex-col shadow-2xl" style={{ ...at, background: "#22262b", border: "1px solid #3d434b" }}>
              {menuOf(w).map(([k, l, go]) => <button key={k} type="button" role="menuitem" data-wsdo={k} onClick={() => { setMenu(null); go(); }} className={`h-8 px-2.5 rounded-md text-left hover:bg-[#2f353c] ${k === "del" ? "text-red-300" : "text-slate-100"}`}>{l}</button>)}</div>}</span></>}</div>
      {open && <div className="pl-5 pb-1.5">
        {rows.map(s => { const [pl, I, col] = PROTO[s.proto || "ssh"] || PROTO.ssh, k = `s:${s.id}`, on = live(k), tab = openKeys.has(k);
          return <div key={s.id} className="group flex items-center rounded-md hover:bg-[#1f2328]" style={{ background: cur === k ? "#26312b" : undefined }}>
            <button type="button" data-session={s.name} onClick={() => onLaunch(s)} title={`${pl} ${s.host || `${s.baud || 9600} baud`}${on ? ", connected" : ""}`} className={`flex-1 min-w-0 flex items-center gap-2 px-1.5 h-[30px] text-left ${tab ? "text-white" : "text-slate-300"}`}>
              <I className="w-3.5 h-3.5 shrink-0" style={{ color: col }} /><span className="truncate">{s.name}</span>{!narrow && s.host && s.host !== s.name && <span className="ml-auto pl-2 mono text-[11px] truncate shrink-[2]" style={{ color: P.muted }}>{s.host}</span>}</button>
            <button type="button" aria-label={`Edit ${s.name}`} onClick={() => onEdit(s)} className="opacity-0 group-hover:opacity-100 focus:opacity-100 px-1 text-slate-400 hover:text-white"><Pencil className="w-3 h-3" /></button>
            <span data-live={on ? "1" : "0"} className="shrink-0 mr-2 w-[7px] h-[7px] rounded-full" style={{ background: on ? "#34D399" : "#4a515b" }} /></div>; })}
        {w.id && !all.length && <button type="button" data-wsfirst onClick={() => onAdd(w)} className="px-1.5 h-8 text-left hover:underline" style={{ color: "#5fd897" }}>Add the first device</button>}
        {w.pages.length > 0 && !words.length && <p className="m-0 px-1.5 py-1 text-xs truncate" style={{ color: P.muted }} title={w.pages.map(p => p.t).join(", ")}>Also opens {w.pages.map(p => p.t).join(", ")}</p>}</div>}
    </section>; })}</>;
}

// ---------- New workspace, Edit workspace, Save tabs as workspace ----------
// rows: what can be ticked: { id, name, host, from: "session" | "open" (typed in the box at the top, not saved yet) | "device" }.
// onSave(ws, then): then is "open" to open everything, "device" to add a new device to it, or "".
export function WorkspaceBox({ start, rows, list, onSave, onClose }) {
  const isNew = !list.some(w => w.id === start.id);
  const [w, setW] = useState<Workspace>(start), [f, setF] = useState(""), [err, setErr] = useState("");
  const flip = (id) => setW({ ...w, ids: w.ids.includes(id) ? w.ids.filter(x => x !== id) : [...w.ids, id] });
  const save = (then = "") => { const name = w.name.trim().slice(0, 60); if (!name) return setErr("Give the workspace a name.");
    if (list.some(x => x.id !== w.id && x.name.toLowerCase() === name.toLowerCase())) return setErr(`There is already a workspace named "${name}".`);
    onSave({ ...w, name }, then); };
  const words = f.toLowerCase().split(/\s+/).filter(Boolean), shown = rows.filter(r => words.every(x => `${r.name} ${r.host || ""}`.toLowerCase().includes(x)));
  const known = new Set(rows.map(r => r.id)), n = w.ids.filter(i => known.has(i)).length;
  const where = (r) => r.from === "open" ? "Open now, will be saved" : r.from === "device" ? "From Devices" : list.filter(x => x.id !== w.id && x.ids.includes(r.id)).map(x => x.name).join(", ");
  return <div className="absolute inset-0 z-50 grid place-items-center p-4" style={{ background: "rgba(0,0,0,.7)", backdropFilter: "blur(4px)" }} role="dialog" aria-modal="true" aria-label={isNew ? "New workspace" : "Edit workspace"} id="ncfWs">
    <form className="w-full max-w-2xl max-h-[85vh] rounded-xl overflow-hidden shadow-2xl flex flex-col border border-slate-700 text-[13px]" style={{ background: P.panel }} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="px-5 py-3 flex items-center justify-between" style={{ background: P.bg, borderBottom: `1px solid ${P.line}` }}><h3 className="font-semibold flex items-center gap-2 text-white"><LayoutGrid className="w-4 h-4" style={{ color: w.color }} />{isNew ? "New workspace" : "Edit workspace"}</h3>
        <button type="button" aria-label="Close" onClick={onClose} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button></div>
      <div className="p-5 space-y-4 overflow-y-auto">
        <div className="flex flex-wrap items-end gap-4"><label className="flex-1 min-w-[220px] text-xs font-medium text-slate-400">Name<input autoFocus aria-label="Workspace name" className={`${inp} w-full mt-1`} value={w.name} placeholder="Core switches, Floor 3, Customer A…" onChange={(e) => { setErr(""); setW({ ...w, name: e.target.value }); }} /></label>
          <div className="text-xs font-medium text-slate-400">Colour<div className="flex items-center gap-2 h-8 mt-1">{WS_COLORS.map(([l, c]) => <button key={c} type="button" aria-label={l} aria-pressed={w.color === c} onClick={() => setW({ ...w, color: c })} className="w-6 h-6 rounded-md" style={{ background: c, boxShadow: w.color === c ? `0 0 0 2px ${P.panel},0 0 0 4px #fff` : undefined }} />)}</div></div></div>
        <div><div className="flex items-center justify-between gap-3 mb-2 text-xs"><span className="font-medium text-slate-400" id="ncfWsCount">Devices in this workspace: {n}</span>
            {rows.length > 8 && <input aria-label="Find a device" className={`${inp} flex-1 max-w-[220px]`} value={f} placeholder="Find a device" onChange={(e) => setF(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />}
            <button type="button" id="ncfWsNewDevice" onClick={() => save("device")} className="inline-flex items-center gap-1 font-medium hover:underline" style={{ color: "#5fd897" }}><Plus className="w-3.5 h-3.5" />New device</button></div>
          <div className="max-h-64 overflow-y-auto rounded-lg" style={{ border: `1px solid ${P.line}`, background: P.bg }}>
            {shown.map(r => <label key={r.id} data-wspick={r.name} className="flex items-center gap-3 px-3.5 h-10 cursor-pointer hover:bg-[#1f2328]" style={{ borderBottom: "1px solid #22262b" }}>
              <input type="checkbox" checked={w.ids.includes(r.id)} onChange={() => flip(r.id)} style={{ accentColor: P.accent }} /><span className="font-medium truncate">{r.name}</span><span className="mono text-xs text-slate-400 shrink-0">{r.host && r.host !== r.name ? r.host : ""}</span><span className="ml-auto text-xs text-slate-400 truncate">{where(r)}</span></label>)}
            {!shown.length && <p className="px-3.5 py-4 m-0 text-slate-400">{rows.length ? "Nothing matches." : "No saved devices yet. Press New device to add the first one to this workspace."}</p>}</div>
          <p className="mt-2 mb-0 text-xs text-slate-400">A device can be in more than one workspace. Its login is saved once.</p></div>
        {w.pages.length > 0 && <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400" id="ncfWsPages">Also opens {w.pages.map(p => <span key={p.k} className="inline-flex items-center gap-1 h-7 pl-2 pr-1 rounded-md text-slate-200" style={{ background: "#22262b" }}>{p.t}<button type="button" aria-label={`Don't open ${p.t}`} onClick={() => setW({ ...w, pages: w.pages.filter(x => x.k !== p.k) })} className="p-0.5 hover:text-white"><X className="w-3 h-3" /></button></span>)}</div>}
        {err && <p role="alert" className="m-0 font-semibold text-red-400">{err}</p>}</div>
      <div className="px-5 py-3 flex justify-end gap-2" style={{ borderTop: `1px solid ${P.line}` }}><button type="button" className={btn} onClick={onClose}>Cancel</button><button type="submit" id="ncfWsSave" className={btn}>Save</button><button type="button" id="ncfWsSaveOpen" className={pri} onClick={() => save("open")}>Save and open all</button></div>
    </form></div>;
}
