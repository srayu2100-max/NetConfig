// NetConfig › AI assistant › the device list (owner, 28 Nov 2026: "list all devices and make it useful, you have device
// data from NetCraft"). Every model in the one catalogue NetCraft and NetConfig share, plus the hotel's own devices,
// to search and choose from; choosing one shows how it is configured and tells Claude the same facts.
import { useEffect, useMemo, useState } from "react";
import * as C from "../nc";
import { MODELS } from "../models";
import { NET_MODELS } from "../../netcraft/catalog";
import { Search, ChevronDown, ChevronUp } from "lucide-react";

const famOf = new Map(MODELS.map(m => [`${m.vendor}|${m.family}`, m]));
export type Picked = { name: string; type?: string; cli?: string | null; port?: string; baud?: any; login?: string; note?: string; ip?: string; own?: boolean };
// One row per model: name, type and, when the catalogue knows the family, how it is set up.
export const ALL_DEVICES: Picked[] = (() => { const seen = new Set(), out = [];
  for (const m of NET_MODELS as any[]) { const name = `${m.vendor} ${m.label}`.trim(), k = name.toLowerCase(); if (seen.has(k)) continue; seen.add(k); const f: any = famOf.get(`${m.vendor}|${m.family}`) || {};
    out.push({ name, vendor: m.vendor, family: m.family || "", type: m.type || f.type || "", cli: m.cli ?? f.cli ?? null, port: f.port || "", baud: f.baud || "", login: f.login || "", note: f.note || "" }); }
  return out.sort((a: any, b: any) => a.vendor.localeCompare(b.vendor) || a.name.localeCompare(b.name)); })();
const TYPES = [...new Set(ALL_DEVICES.map(d => d.type).filter(Boolean))].sort();
const VEND = [...new Set(ALL_DEVICES.map((d: any) => d.vendor))].sort();
// What Claude is told about the chosen device, so the commands fit it.
export const factsOf = (d: Picked | null) => !d ? "" : [d.type && `Type: ${d.type}`, d.cli && C.VENDORS[d.cli] && `Command family: ${C.VENDORS[d.cli]}`, d.cli === null && d.login && /app/i.test(d.login) ? "It is set up in the vendor's app, not by commands" : "", d.port && d.port !== "none" && `Console: ${d.port}${d.baud ? ` at ${d.baud} baud` : ""}`, d.ip && `Management address: ${d.ip}`].filter(Boolean).join(". ");

export function DevicePick({ value, onPick, own, openNow = 0 }: { value: string; onPick: (d: Picked) => void; own: any[]; openNow?: number }) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(""), [type, setType] = useState(""), [vendor, setVendor] = useState("");
  useEffect(() => { if (openNow) setOpen(true); }, [openNow]);   // clicking the device box shows the whole list
  const mine: Picked[] = useMemo(() => (own || []).filter(d => d.name || d.model).map(d => { const cat: any = ALL_DEVICES.find(x => d.model && x.name.toLowerCase().includes(String(d.model).toLowerCase())) || {};
    return { ...cat, name: `${d.name || d.model}${d.model && d.model !== d.name ? ` (${d.model})` : ""}`, type: d.role || cat.type || "", cli: d.vendor && C.VENDORS[d.vendor] ? d.vendor : cat.cli ?? null, ip: d.ip || "", own: true }; }), [own]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), hit = (d: any) => (!type || d.type === type) && (!vendor || d.vendor === vendor) && words.every(w => `${d.name} ${d.type} ${d.family || ""}`.toLowerCase().includes(w));
  const list = useMemo(() => ALL_DEVICES.filter(hit), [q, type, vendor]), mineHit = mine.filter(d => words.every(w => `${d.name} ${d.type}`.toLowerCase().includes(w)));
  const cur: any = [...mine, ...ALL_DEVICES].find(d => d.name === value) || null, sel = "nc2-in h-7 rounded px-1.5 text-[11px]";
  const row = (d: Picked, i) => <button key={`${d.name}|${i}`} type="button" data-dev={d.name} onClick={() => { onPick(d); setOpen(false); }} className={`w-full text-left px-2 py-1 flex items-baseline gap-2 hover:bg-slate-700/60 ${d.name === value ? "bg-slate-700" : ""}`}>
    <span className="mono text-[11px] truncate">{d.name}</span><span className="ml-auto shrink-0 text-[10px] text-slate-400">{d.ip ? `${d.ip} · ` : ""}{d.type}</span></button>;
  return <div className="space-y-1" id="ncfDevPick">
    <button type="button" id="ncfDevAll" aria-expanded={open} onClick={() => setOpen(x => !x)} className="text-[11px] text-cyan-300 hover:underline inline-flex items-center gap-1">{open ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}List all devices ({ALL_DEVICES.length + mine.length})</button>
    {open && <div className="rounded-md border border-slate-600 overflow-hidden" id="ncfDevList">
      <div className="p-1.5 space-y-1 border-b border-slate-700">
        <label className="relative block"><Search className="w-3 h-3 absolute left-2 top-2 text-slate-400" /><input autoFocus={!openNow} aria-label="Search devices" id="ncfDevQ" className="nc2-in h-7 w-full rounded pl-6 pr-2 text-[11px]" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search: 9300, FortiGate, access switch…" /></label>
        <div className="grid grid-cols-2 gap-1"><select aria-label="Type" id="ncfDevType" className={sel} value={type} onChange={(e) => setType(e.target.value)}><option value="">Every type</option>{TYPES.map(t => <option key={t}>{t}</option>)}</select>
          <select aria-label="Maker" id="ncfDevVendor" className={sel} value={vendor} onChange={(e) => setVendor(e.target.value)}><option value="">Every maker</option>{VEND.map(t => <option key={t}>{t}</option>)}</select></div></div>
      <div className="max-h-56 overflow-auto">
        {mineHit.length > 0 && !type && !vendor && <><p className="px-2 pt-1.5 pb-0.5 text-[10px] font-semibold text-emerald-300" id="ncfDevMine">Your devices ({mineHit.length})</p>{mineHit.map(row)}</>}
        <p className="px-2 pt-1.5 pb-0.5 text-[10px] font-semibold text-slate-400" id="ncfDevCount">Catalogue ({list.length})</p>
        {list.slice(0, 400).map(row)}{list.length > 400 && <p className="px-2 py-1 text-[10px] text-slate-500">Showing the first 400. Search or choose a type to narrow it.</p>}
        {!list.length && !mineHit.length && <p className="px-2 py-2 text-[11px] text-slate-400">Nothing matches. You can still type the device's name in the box above.</p>}</div></div>}
    {cur && <dl className="rounded-md border border-slate-700 p-2 text-[11px] grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5" id="ncfDevInfo">
      {[["Type", cur.type], ["Commands", cur.cli && C.VENDORS[cur.cli] ? C.VENDORS[cur.cli] : cur.login && /app/i.test(cur.login) ? "Set up in the vendor's app" : ""], ["Console", cur.port && cur.port !== "none" ? `${cur.port}${cur.baud ? `, ${cur.baud} baud` : ""}` : ""], ["Address", cur.ip], ["First login", cur.login], ["Note", cur.note]].filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-slate-400">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}</dl>}
  </div>;
}
