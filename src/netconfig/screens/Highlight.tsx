// Settings › Terminal › Highlight rules (roadmap Must 6): the built-in colours, your own rule sets, and a preview.
// The rules themselves are applied by ../highlight.ts.
import { useMemo, useState } from "react";
import { Plus, Trash2, ArrowUp, Highlighter } from "lucide-react";
import { BUILTIN, PRESETS, compile, makeHighlighter, newRule, presetSet, ESC, type Rule, type RuleSet } from "../highlight";
import { P, inp, btn } from "../shared";

const SAMPLE = `Switch# show interfaces status
Port      Name   Status       Vlan  Duplex Speed Type
Gi1/0/1   AP-1   connected    10    a-full a-1000 10/100/1000BaseTX
Gi1/0/2          notconnect   1     auto   auto  10/100/1000BaseTX
Gi1/0/3   Cam    err-disabled 20    auto   auto  10/100/1000BaseTX
%LINK-3-UPDOWN: Interface GigabitEthernet1/0/2, changed state to down
%OSPF-5-ADJCHG: Process 1, Nbr 10.0.0.2 on Vlan10 from LOADING to FULL
%SYS-2-MALLOCFAIL: Memory allocation of 65536 bytes failed
Warning: 12 CRC errors on Te1/1/1, peer 2001:db8::1 mac 001a.2b3c.4d5e
% Invalid input detected at '^' marker.`;

// Our own colour codes as HTML, for the preview (only the codes highlight.ts writes, plus a reset).
function toHtml(s: string) {
  const out: any[] = []; let st: any = {}, k = 0;
  for (const [i, part] of s.split(ESC).entries()) {
    if (i % 2) { const m = /^\x1b\[([0-9;]*)m$/.exec(part); if (!m) continue; const c = m[1].split(";").map(Number);
      for (let j = 0; j < c.length; j++) { const x = c[j];
        if (x === 0) st = {}; else if (x === 1) st = { ...st, b: 1 }; else if (x === 22) st = { ...st, b: 0 }; else if (x === 4) st = { ...st, u: 1 }; else if (x === 24) st = { ...st, u: 0 };
        else if (x === 39) st = { ...st, fg: "" }; else if (x === 49) st = { ...st, bg: "" };
        else if ((x === 38 || x === 48) && c[j + 1] === 2) { const col = `rgb(${c[j + 2]},${c[j + 3]},${c[j + 4]})`; st = x === 38 ? { ...st, fg: col } : { ...st, bg: col }; j += 4; } }
      continue; }
    if (part) out.push(<span key={k++} style={{ color: st.fg || undefined, background: st.bg || undefined, fontWeight: st.b ? 700 : undefined, textDecoration: st.u ? "underline" : undefined }}>{part}</span>);
  }
  return out;
}

export function HighlightSettings({ cfg, saveCfg }) {
  const sets: RuleSet[] = cfg.hlSets || [], off = cfg.hlOff || {};
  const [cur, setCur] = useState<string>(cfg.hlDefault || (sets[0] && sets[0].id) || ""), set = sets.find((x) => x.id === cur) || null;
  const [sample, setSample] = useState(SAMPLE);
  const saveSets = (next: RuleSet[], extra: any = {}) => saveCfg({ ...cfg, hlSets: next, ...extra });
  const addSet = (preset: number | null) => { const ns = preset == null ? { id: `s${Date.now().toString(36)}`, name: `My rules ${sets.length + 1}`, rules: [newRule({ pattern: "" })] } : presetSet(preset);
    saveSets([...sets, ns], cfg.hlDefault ? {} : { hlDefault: ns.id }); setCur(ns.id); };
  const putSet = (ns: RuleSet) => saveSets(sets.map((x) => (x.id === ns.id ? ns : x)));
  const putRule = (r: Rule) => set && putSet({ ...set, rules: set.rules.map((x) => (x.id === r.id ? r : x)) });
  const hl = useMemo(() => makeHighlighter({ on: cfg.hl !== false, off, rules: set ? set.rules : [] }), [cfg, set]);
  return <div className="space-y-2 rounded p-3 border border-slate-700" style={{ background: P.bg }} id="ncfHl">
    <h4 className="font-bold text-yellow-300 flex items-center gap-1.5"><Highlighter className="w-4 h-4" />Highlight rules</h4>
    <label className="flex items-center gap-2"><input type="checkbox" id="ncfSetHl" checked={cfg.hl !== false} onChange={(e) => saveCfg({ ...cfg, hl: e.target.checked })} /><span>Built-in colours in terminal output (on by default)</span></label>
    <div className="grid grid-cols-2 gap-x-3 gap-y-1 pl-5" id="ncfHlKinds">{BUILTIN.map((b) => <label key={b.k} className="flex items-center gap-1.5" title={b.example}>
      <input type="checkbox" aria-label={`Colour ${b.label}`} disabled={cfg.hl === false} checked={!off[b.k]} onChange={(e) => saveCfg({ ...cfg, hlOff: { ...off, [b.k]: !e.target.checked } })} />
      <span className="mono px-1 rounded" style={{ color: b.style.fg, background: b.style.bg, fontWeight: b.style.bold ? 700 : undefined, textDecoration: b.style.underline ? "underline" : undefined }}>{b.label}</span></label>)}</div>
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <span className="text-slate-400">Rule set</span>
      <select aria-label="Rule set" className={inp + " !w-auto"} value={set ? set.id : ""} onChange={(e) => setCur(e.target.value)}>{!sets.length && <option value="">No rule sets yet</option>}{sets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      <button type="button" className={btn} id="ncfHlNewSet" onClick={() => addSet(null)}><Plus className="w-3.5 h-3.5" />New set</button>
      <select aria-label="Start from a ready-made set" className={inp + " !w-auto"} value="" onChange={(e) => e.target.value !== "" && addSet(+e.target.value)}><option value="">Ready-made set…</option>{PRESETS.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}</select></div>
    <label className="flex items-center gap-2"><span className="text-slate-400">Sessions use</span>
      <select aria-label="Rule set sessions use" className={inp + " !w-auto"} value={cfg.hlDefault || ""} onChange={(e) => saveCfg({ ...cfg, hlDefault: e.target.value })}><option value="">No rule set (built-in colours only)</option>{sets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      <span className="text-slate-500">A session can choose another set in its settings.</span></label>
    {set && <div className="space-y-1.5 pt-1" id="ncfHlRules">
      <div className="flex items-center gap-2"><input aria-label="Rule set name" className={inp} value={set.name} onChange={(e) => putSet({ ...set, name: e.target.value.slice(0, 40) })} />
        <button type="button" className={btn} onClick={() => { const next = sets.filter((x) => x.id !== set.id); saveSets(next, cfg.hlDefault === set.id ? { hlDefault: "" } : {}); setCur((next[0] && next[0].id) || ""); }}><Trash2 className="w-3.5 h-3.5" />Remove set</button></div>
      {set.rules.map((r, i) => { const c = compile(r), bad = !(c instanceof RegExp) && r.pattern ? (c as any).error : "";
        return <div key={r.id} className="rounded border border-slate-700 p-1.5 space-y-1" data-hlrule>
          <div className="flex items-center gap-1.5"><input type="checkbox" aria-label="Rule on" checked={r.on !== false} onChange={(e) => putRule({ ...r, on: e.target.checked })} />
            <input aria-label="Word or pattern" className={inp + " mono"} value={r.pattern} placeholder={r.regex ? "e.g. (OSPF|BGP).*Down" : "e.g. Gi1/0/24 or core-sw1"} onChange={(e) => putRule({ ...r, pattern: e.target.value })} />
            <input type="color" aria-label="Text colour" value={r.fg || "#ffffff"} onChange={(e) => putRule({ ...r, fg: e.target.value })} className="w-7 h-6 bg-transparent" />
            <input type="color" aria-label="Background colour" value={r.bg || "#000000"} onChange={(e) => putRule({ ...r, bg: e.target.value })} className="w-7 h-6 bg-transparent" style={{ opacity: r.bg ? 1 : 0.35 }} />
            {i > 0 && <button type="button" aria-label="Move up" onClick={() => { const rs = [...set.rules]; [rs[i - 1], rs[i]] = [rs[i], rs[i - 1]]; putSet({ ...set, rules: rs }); }} className="text-slate-400 hover:text-white"><ArrowUp className="w-3.5 h-3.5" /></button>}
            <button type="button" aria-label="Remove rule" onClick={() => putSet({ ...set, rules: set.rules.filter((x) => x.id !== r.id) })} className="text-slate-400 hover:text-red-400"><Trash2 className="w-3.5 h-3.5" /></button></div>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 pl-5 text-slate-400">
            {([["regex", "Regular expression"], ["word", "Whole word"], ["caseSensitive", "Match case"], ["bold", "Bold"], ["underline", "Underline"], ["line", "Colour the whole line"]] as const).map(([k, l]) =>
              <label key={k} className="flex items-center gap-1"><input type="checkbox" aria-label={l} checked={!!(r as any)[k]} onChange={(e) => putRule({ ...r, [k]: e.target.checked })} />{l}</label>)}
            <label className="flex items-center gap-1"><input type="checkbox" aria-label="Background" checked={!!r.bg} onChange={(e) => putRule({ ...r, bg: e.target.checked ? "#7f1d1d" : "" })} />Background</label></div>
          {bad && <p role="alert" className="pl-5 text-red-400">{bad}</p>}</div>; })}
      <button type="button" className={btn} id="ncfHlAdd" onClick={() => putSet({ ...set, rules: [...set.rules, newRule()] })}><Plus className="w-3.5 h-3.5" />Add a rule</button>
      <p className="text-slate-500">Rules higher in the list win where they overlap, and all of them win over the built-in colours.</p></div>}
    <div className="pt-1"><span className="text-slate-400">Preview (type your own sample)</span>
      <textarea aria-label="Sample output" rows={3} className={inp + " mono"} value={sample} onChange={(e) => setSample(e.target.value)} />
      <pre className="mono text-[11px] leading-snug p-2 rounded overflow-x-auto whitespace-pre" style={{ background: P.term || "#0b1020", color: "#d1d5db" }} id="ncfHlPreview">{toHtml(hl(sample))}</pre></div>
  </div>;
}
