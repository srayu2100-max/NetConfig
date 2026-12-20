// The test server box you can type in (owner, 20 Dec 2026, with a picture of the Room test's "Test server" list: "test
// server seem to have all server around the world, make the dropdown can typing searching", then "ok" to the draft in
// project-files/speed-servers). Closed, it shows the server chosen; clicked, it becomes a search box over a list:
// Automatic first, then the 3 nearest (by ping), then the others by continent, then your own servers. Every word typed
// must be in the company, city, country, its code, the continent or the address. Up and Down move, Enter picks, Esc closes.
import { useEffect, useRef, useState } from "react";
import { Search, X, ChevronDown, Zap } from "lucide-react";
import { type Sv, REGIONS, flag, svMatch, pingOf, pingAll, onPings, canPing, isWeb } from "./speedServers";
import { P } from "../theme";

export type PickRow = { key: string; sv: Sv; label?: string };
type Props = { id?: string; rows: PickRow[]; value: string; autoText: string; onPick: (key: string) => void; onAdd?: () => void; disabled?: boolean; showKind?: boolean; width?: number };

export const pingColor = (ms: number | null | undefined) => ms == null ? "#64748B" : ms < 60 ? "#4ADE80" : ms < 150 ? "#FACC15" : "#F87171";
export const pingText = (ms: number | null | undefined, can = true) => ms === undefined ? (can ? "…" : "") : ms === null ? "no answer" : `${ms} ms`;
// The words typed, marked where they are in a text.
export function Marked({ text, q }: { text: string; q: string }) {
  const ws = String(q || "").toLowerCase().split(/\s+/).filter(Boolean); if (!ws.length || !text) return <>{text}</>;
  const re = new RegExp(`(${ws.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "ig");
  return <>{String(text).split(re).map((t, i) => i % 2 ? <mark key={i} style={{ background: "rgba(250,204,21,.25)", color: "#FDE68A", borderRadius: 2 }}>{t}</mark> : t)}</>;
}
export function usePings(list: Sv[]) {
  const [, tick] = useState(0);
  useEffect(() => onPings(() => tick(t => t + 1)), []);
  return { start: (again = false) => pingAll(list, again) };
}

export default function ServerPicker({ id, rows, value, autoText, onPick, onAdd, disabled, showKind, width = 288 }: Props) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(""), [hi, setHi] = useState(0), box = useRef<HTMLDivElement>(null), inp = useRef<HTMLInputElement>(null), listEl = useRef<HTMLDivElement>(null);
  const { start } = usePings(rows.map(r => r.sv));
  useEffect(() => { if (!open) return; start(); const f = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); }; document.addEventListener("mousedown", f); return () => document.removeEventListener("mousedown", f); }, [open]);
  const label = (r: PickRow) => r.label || r.sv.name;
  // The groups, in order; when something is typed, one list of what matches, nearest first.
  const groups = (() => {
    const ms = (r: PickRow) => { const p = pingOf(r.sv); return p == null ? 1e9 : p; }, byPing = (a, b) => ms(a) - ms(b);
    if (q.trim()) return [{ head: "", rows: rows.filter(r => svMatch(r.sv, q) || label(r).toLowerCase().includes(q.trim().toLowerCase())).sort(byPing) }];
    const near = rows.filter(r => pingOf(r.sv) != null && !r.sv.mine).sort(byPing).slice(0, 3), nk = new Set(near.map(r => r.key)), rest = rows.filter(r => !nk.has(r.key));
    const g = [{ head: "", rows: [{ key: "auto", sv: { name: "Automatic", place: autoText, host: "" } as Sv }] }];
    if (near.length) g.push({ head: "Nearest to you", rows: near });
    const top = rest.filter(r => !r.sv.region && !r.sv.mine); if (top.length) g.push({ head: "Finds its own nearest city", rows: top });
    for (const reg of REGIONS) { const rs = rest.filter(r => r.sv.region === reg && !r.sv.mine).sort(byPing); if (rs.length) g.push({ head: reg, rows: rs }); }
    const mine = rest.filter(r => r.sv.mine); if (mine.length) g.push({ head: "Your servers", rows: mine });
    return g; })();
  const flat = groups.flatMap(g => g.rows);
  useEffect(() => { setHi(Math.max(0, flat.findIndex(r => r.key === value))); }, [open]);
  useEffect(() => { if (q) setHi(0); }, [q]);
  useEffect(() => { const el = listEl.current && listEl.current.querySelector(`[data-i="${hi}"]`) as HTMLElement; if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" }); }, [hi, open]);
  const pick = (r: PickRow) => { onPick(r.key); setOpen(false); setQ(""); inp.current && inp.current.blur(); };
  const cur = value === "auto" ? null : rows.find(r => r.key === value);
  const shown = value === "auto" ? `Automatic: ${autoText}` : cur ? `${label(cur)}${cur.sv.region ? ` · ${cur.sv.place}` : ""}` : "";
  const key = (e) => { if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi(h => Math.min(flat.length - 1, h + 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setHi(h => Math.max(0, h - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); if (open && flat[hi]) pick(flat[hi]); else setOpen(true); } else if (e.key === "Escape") { setOpen(false); setQ(""); } };
  const regionCount = (head) => REGIONS.includes(head) ? rows.filter(r => r.sv.region === head && !r.sv.mine).length : 0;
  let i = -1;
  return <div ref={box} className="relative" style={{ width }} id={id}>
    <div className={`nc2-in h-8 rounded px-2 flex items-center gap-1.5 ${open ? "ring-2 ring-emerald-500/40 border-emerald-400" : ""}`} style={open ? { borderColor: "#4ADE80" } : undefined} onClick={() => { if (!disabled) { setOpen(true); inp.current && inp.current.focus(); } }}>
      {open ? <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" /> : value === "auto" ? <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : cur && cur.sv.cc ? <span className="shrink-0">{flag(cur.sv.cc)}</span> : null}
      <input ref={inp} role="combobox" aria-expanded={open} aria-label="Test server" aria-controls={id ? `${id}List` : undefined} disabled={disabled} className="bg-transparent outline-none flex-1 min-w-0 text-xs text-slate-200 placeholder:text-slate-500" style={{ border: "none", boxShadow: "none", outline: "none", padding: 0, height: "100%" }}
        value={open ? q : shown} placeholder={open ? "Type a city, country or company…" : ""} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onKeyDown={key} title={shown} />
      {open && q ? <button type="button" aria-label="Clear the search" className="text-slate-500 hover:text-slate-200" onMouseDown={(e) => { e.preventDefault(); setQ(""); inp.current && inp.current.focus(); }}><X className="w-3.5 h-3.5" /></button>
        : <ChevronDown className={`w-3.5 h-3.5 text-slate-500 shrink-0 ${open ? "rotate-180" : ""}`} />}</div>
    {open && <div className="absolute z-30 mt-1 rounded-lg border border-slate-700 shadow-2xl overflow-hidden" style={{ background: P.panel, width: Math.max(width, 460), right: 0 }} id={id ? `${id}List` : undefined} role="listbox">
      {q.trim() && <div className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wider text-slate-500 font-semibold flex justify-between"><span>{flat.length ? `${flat.length} server${flat.length === 1 ? "" : "s"} match “${q.trim()}”` : `No server matches “${q.trim()}”`}</span><span className="normal-case tracking-normal">↑ ↓ to move, Enter to pick</span></div>}
      <div className="max-h-80 overflow-auto" ref={listEl}>{groups.map((g, gi) => <div key={gi}>
        {g.head && <div className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wider text-slate-500 font-semibold flex justify-between"><span>{g.head}</span>{regionCount(g.head) ? <span>{regionCount(g.head)} server{regionCount(g.head) === 1 ? "" : "s"}</span> : null}</div>}
        {g.rows.map(r => { i++; const n = i, p = r.key === "auto" ? undefined : pingOf(r.sv), sel = r.key === value;
          return <div key={r.key} data-i={n} data-sv={r.key} role="option" aria-selected={sel} onMouseDown={(e) => { e.preventDefault(); pick(r); }} onMouseEnter={() => setHi(n)}
            className={`flex items-center gap-2.5 px-3 py-1.5 cursor-pointer text-xs ${n === hi ? "bg-slate-800" : sel ? "bg-emerald-900/30" : ""}`}>
            <span className="w-5 text-center shrink-0">{r.key === "auto" ? <Zap className="w-3.5 h-3.5 text-emerald-400 inline" /> : flag(r.sv.cc)}</span>
            <span className="font-semibold text-slate-100 w-36 truncate shrink-0"><Marked text={label(r)} q={q} /></span>
            <span className="text-slate-400 flex-1 truncate"><Marked text={r.sv.place} q={q} /></span>
            {r.key !== "auto" && <span className="w-16 text-right tabular-nums shrink-0" style={{ color: pingColor(p) }}>{pingText(p, canPing(r.sv))}</span>}
            {showKind && <span className="w-10 text-right text-[10px] text-slate-500 shrink-0">{r.key === "auto" ? "" : isWeb(r.sv.host) ? "Web" : "iperf3"}</span>}</div>; })}</div>)}</div>
      <div className="px-3 py-2 border-t border-slate-800 text-slate-500 flex justify-between items-center text-xs"><span>{rows.length} servers{!q.trim() ? " · scroll for more" : ""}</span>
        {onAdd && <button type="button" className="text-sky-400 hover:underline" id={id ? `${id}Add` : undefined} onMouseDown={(e) => { e.preventDefault(); setOpen(false); setQ(""); onAdd(); }}>+ Add your own server</button>}</div></div>}
  </div>;
}
