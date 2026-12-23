// Session recordings (the market report's Should 29): the list, and a player that shows a session again as it happened,
// at any speed, from any command. The audit log opens a recording at the moment of one of its entries. How recordings
// are kept is in electron/recording.js.
import { useEffect, useMemo, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { Play, Pause, Trash2, Download, ShieldCheck, ShieldAlert, ArrowLeft, Circle, RotateCcw } from "lucide-react";
import { desktop } from "../../lib/desktop";
import { makeHighlighter, optionsFor } from "../highlight";
import { P, btn, inp } from "../theme";

// Opened from the audit log: a recording, at a moment (an ISO time).
const PRESET: { go: null | { id: string; at?: string } } = { go: null };
export const presetRecording = (id: string, at?: string) => { PRESET.go = { id, at }; try { window.dispatchEvent(new Event("nc:recording")); } catch (e) {} };

const p2 = (n) => String(n).padStart(2, "0");
export const mmss = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600); return `${h ? `${h}:` : ""}${h ? p2(Math.floor(s / 60) % 60) : Math.floor(s / 60)}:${p2(s % 60)}`; };
const size = (n) => n < 1048576 ? `${Math.max(1, Math.round((n || 0) / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`;
const GAP = 2000;
// When each piece plays: as recorded, or with every wait longer than 2 seconds cut to 2.
export const timeline = (events: any[], skip: boolean) => { let last = 0, at = 0; return events.map((e) => { const d = Math.max(0, e[0] - last); last = Math.max(last, e[0]); at += skip ? Math.min(d, GAP) : d; return at; }); };

export function Recordings({ setNote, cfg, saveCfg }) {
  const R = desktop() && desktop().rec, [rows, setRows] = useState<any[]>([]), [info, setInfo] = useState<any>({}), [q, setQ] = useState(""), [open, setOpen] = useState<any>(null), [err, setErr] = useState(""), [del, setDel] = useState("");
  const load = async () => { if (!R) return; const r = await R.list(); if (r && r.ok) { setRows(r.rows); setInfo(r); } else setErr((r && r.message) || "The recordings couldn't be listed."); };
  const play = async (id, at = "") => { setErr(""); const r = await R.read(id); if (!r || !r.ok) return setErr((r && r.message) || "That recording couldn't be opened."); setOpen({ ...r, from: at ? Math.max(0, Date.parse(at) - Date.parse(r.meta.start) - 500) : 0, n: Date.now() }); };
  useEffect(() => { if (!R) return; load(); const take = () => { const g = PRESET.go; if (!g) return; PRESET.go = null; play(g.id, g.at); }; take(); window.addEventListener("nc:recording", take); return () => window.removeEventListener("nc:recording", take); }, []);
  if (!R) return <div className="px-6 pb-6 text-xs text-slate-400" id="ncfRecs">Session recordings are made by the NetConfig desktop app.</div>;
  if (open) return <Player key={open.n} r={open} cfg={cfg} setNote={setNote} onBack={() => { setOpen(null); load(); }} />;
  const shown = rows.filter((r) => `${r.session} ${r.host} ${r.proto}`.toLowerCase().includes(q.trim().toLowerCase()));
  const remove = async (id) => { if (del !== id) return setDel(id); setDel(""); const r = await R.remove(id); if (!r.ok) return setErr(r.message); setNote("The recording is deleted, and the audit log says so."); load(); };
  const days = async (n) => { const r = await R.days(n); if (r && r.ok) { setInfo({ ...info, days: r.days }); setNote(r.removed ? `${r.removed} older recording${r.removed === 1 ? "" : "s"} deleted.` : "Saved."); load(); } };
  return <div className="px-6 pb-6 space-y-3 text-xs" id="ncfRecs">
    <p className="text-slate-400 max-w-[900px]">Press <b className="text-slate-200">Record</b> in a session to keep what it shows, and play it here as it happened. Passwords typed at a prompt are never in a recording, and ones that show on the screen are taken out as far as NetConfig can tell. Each recording is encrypted, stays on this Mac and isn't in NetConfig's backups; its fingerprint is in the audit log.</p>
    {info.canLock === false && <p role="alert" className="text-amber-300">This computer's keychain isn't available, so recordings can't be encrypted and NetConfig won't make any.</p>}
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <input aria-label="Search the recordings" className={`${inp} w-64`} value={q} placeholder="Search: session or address" onChange={(e) => setQ(e.target.value)} />
      <label className="flex items-center gap-2 text-slate-300"><input type="checkbox" aria-label="Record every session" checked={!!cfg.recAuto} onChange={(e) => saveCfg({ ...cfg, recAuto: e.target.checked })} />Record every session by itself</label>
      <label className="flex items-center gap-2 text-slate-300">Keep them<select aria-label="How long recordings are kept" className={inp} value={info.days || 0} onChange={(e) => days(+e.target.value)}><option value={0}>until I delete them</option>{[7, 30, 90, 365].map((d) => <option key={d} value={d}>{d} days</option>)}{info.days > 0 && ![7, 30, 90, 365].includes(info.days) && <option value={info.days}>{info.days} days</option>}</select></label>
      <span className="text-slate-500">{rows.length} recording{rows.length === 1 ? "" : "s"}, {size(rows.reduce((a, r) => a + (r.size || 0), 0))}</span></div>
    {err && <p role="alert" className="text-red-300">{err}</p>}
    <div className="rounded border overflow-auto max-h-[62vh]" style={{ borderColor: P.line }}><table className="w-full text-[12px]" id="ncfRecRows">
      <thead className="sticky top-0" style={{ background: P.panel }}><tr className="text-left text-slate-400"><th>When</th><th>Session</th><th>Device</th><th>Length</th><th>Commands</th><th>Size</th><th></th></tr></thead>
      <tbody>{shown.map((r) => <tr key={r.id} data-recording={r.session}><td className="whitespace-nowrap text-slate-400">{r.start ? new Date(r.start).toLocaleString("en-GB") : ""}</td><td className="text-slate-100">{r.session}</td><td className="mono">{r.host || r.proto}</td>
        <td className="mono">{r.live ? <span className="text-red-400 inline-flex items-center gap-1"><Circle className="w-2.5 h-2.5 fill-current" />recording</span> : r.broken ? <span className="text-amber-300" title="NetConfig closed before this recording ended">not finished</span> : mmss(r.ms)}{r.note && <div className="text-amber-300 text-[10.5px]">ended: {r.note}</div>}</td><td>{r.cmds ?? ""}</td><td>{r.size ? size(r.size) : ""}</td>
        <td className="whitespace-nowrap">{!r.live && <span className="inline-flex gap-1.5"><button type="button" data-recplay className={btn} onClick={() => play(r.id)}><Play className="w-3.5 h-3.5" />Play</button>
          <button type="button" data-recdel aria-label={`Delete the recording of ${r.session}`} className={btn} style={del === r.id ? { background: "#7f1d1d", color: "#fff" } : undefined} onClick={() => remove(r.id)} onBlur={() => setDel("")}><Trash2 className="w-3.5 h-3.5" />{del === r.id ? "Delete for good?" : ""}</button></span>}</td></tr>)}</tbody></table>
      {!shown.length && <p className="p-3 text-slate-500">{q ? "Nothing matches." : "No recordings yet. Open a session, connect, and press Record."}</p>}</div>
  </div>;
}

function Player({ r, cfg, setNote, onBack }) {
  const box = useRef<HTMLDivElement>(null), term = useRef<any>(null), [skip, setSkip] = useState(true), [speed, setSpeed] = useState(1), [on, setOn] = useState(true), [pos, setPos] = useState(0), [q, setQ] = useState(""), [warn, setWarn] = useState(false);
  const ev = r.events, times = useMemo(() => timeline(ev, skip), [ev, skip]), total = times.length ? times[times.length - 1] : 0, next = useRef(0), posR = useRef(0);
  const hl = useMemo(() => makeHighlighter(optionsFor(cfg, {})), []);
  // Plays every piece up to a moment; going back starts again from the first.
  const goTo = (ms, T = times) => { const t = term.current; if (!t) return; ms = Math.max(0, Math.min(ms, T.length ? T[T.length - 1] : 0));
    if (ms < posR.current) { next.current = 0; t.reset(); t.resize(r.meta.cols, r.meta.rows); }
    let s = ""; const put = () => { if (s) { t.write(hl(s)); s = ""; } };
    while (next.current < ev.length && T[next.current] <= ms) { const e = ev[next.current++]; if (e[1] === "o") s += e[2]; else if (e[1] === "r") { put(); t.resize(e[2], e[3]); } } put();
    posR.current = ms; setPos(ms); };
  // Where a moment of the recording is on the timeline shown.
  const at = (real, T = times) => { const i = ev.findIndex((e) => e[0] >= real); return i < 0 ? (T.length ? T[T.length - 1] : 0) : i === 0 ? T[0] : Math.max(T[i - 1], T[i] - (ev[i][0] - real)); };
  const realNow = () => { const i = next.current; return !i ? 0 : ev[i - 1][0] + Math.max(0, posR.current - times[i - 1]); };
  useEffect(() => { const t = new Terminal({ cols: r.meta.cols, rows: r.meta.rows, fontSize: cfg.fontSize || 13, fontFamily: "JetBrains Mono, Menlo, Consolas, monospace", scrollback: 20000, disableStdin: true, cursorBlink: false, theme: { background: P.term } }); t.open(box.current!); term.current = t; if (r.from) goTo(at(r.from)); return () => t.dispose(); }, []);
  useEffect(() => { if (!on) return; let last = performance.now(); const k = setInterval(() => { const n = performance.now(), d = (n - last) * speed; last = n; goTo(posR.current + d); if (posR.current >= total) setOn(false); }, 40); return () => clearInterval(k); }, [on, speed, times]);
  const flip = () => { const real = realNow(), T = timeline(ev, !skip); setSkip(!skip); posR.current = at(real, T); setPos(posR.current); };
  const cmds = useMemo(() => ev.map((e, i) => ({ e, i })).filter((x) => x.e[1] === "c"), [ev]), shown = cmds.filter((x) => x.e[2].toLowerCase().includes(q.trim().toLowerCase()));
  const real = realNow(), clock = new Date(Date.parse(r.meta.start) + real).toLocaleTimeString("en-GB");
  const exp = async (kind) => { setWarn(false); const x = await desktop().rec.export(r.meta.id, kind); if (x && x.ok) setNote(`Exported to ${x.path}.`); else if (x && x.message) setNote(x.message); };
  return <div className="px-6 pb-6 space-y-3 text-xs" id="ncfPlayer" data-pos={Math.round(pos)}>
    <div className="flex flex-wrap items-center gap-3"><button type="button" data-recback className={btn} onClick={onBack}><ArrowLeft className="w-3.5 h-3.5" />All recordings</button>
      <b className="text-slate-100 text-[13px]">{r.meta.session}</b><span className="mono text-slate-400">{r.meta.host}</span><span className="text-slate-400">{new Date(r.meta.start).toLocaleString("en-GB")}</span>
      <span data-reccheck={r.check.state} className={`px-2 py-0.5 rounded inline-flex items-center gap-1 ${r.check.ok ? "bg-emerald-900 text-emerald-300" : r.check.state === "open" ? "bg-amber-950 text-amber-200" : "bg-red-900 text-red-200"}`}>{r.check.ok ? <ShieldCheck className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}{r.check.message}</span>
      <button type="button" data-recexport className={`${btn} ml-auto`} onClick={() => setWarn(!warn)}><Download className="w-3.5 h-3.5" />Export…</button></div>
    {warn && <div role="alertdialog" aria-label="Export" className="flex flex-wrap items-center gap-2 px-3 py-2 rounded" style={{ background: "#3a2c12", border: "1px solid #6b4f1a", color: "#ffd48a" }}>An exported file is not encrypted: anyone who has it can read what the session showed.
      <button type="button" data-exp="text" className={btn} onClick={() => exp("text")}>Plain text (.txt)</button><button type="button" data-exp="cast" className={btn} onClick={() => exp("cast")}>asciinema (.cast)</button></div>}
    {r.bad && <p role="alert" className="text-red-300">{r.bad}</p>}
    <div className="flex flex-wrap items-center gap-3"><button type="button" data-recgo className={btn} onClick={() => { if (!on && posR.current >= total) goTo(0); setOn(!on); }}>{on ? <Pause className="w-3.5 h-3.5" /> : pos >= total && total > 0 ? <RotateCcw className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}{on ? "Pause" : pos >= total && total > 0 ? "Play again" : "Play"}</button>
      <input type="range" aria-label="Position" className="flex-1 min-w-[200px]" min={0} max={Math.max(1, Math.round(total))} value={Math.round(pos)} onChange={(e) => goTo(+e.target.value)} />
      <span className="mono text-slate-300">{mmss(pos)} / {mmss(total)}</span><span className="mono text-slate-500" title="The time of day in the recording">{clock}</span>
      <label className="flex items-center gap-1 text-slate-300">Speed<select aria-label="Speed" className={inp} value={speed} onChange={(e) => setSpeed(+e.target.value)}>{[0.5, 1, 2, 4, 8, 16].map((x) => <option key={x} value={x}>{x}×</option>)}</select></label>
      <label className="flex items-center gap-1.5 text-slate-300"><input type="checkbox" aria-label="Shorten pauses" checked={skip} onChange={flip} />Cut waits to 2 seconds</label></div>
    <div className="flex gap-3 min-h-0"><div className="flex-1 min-w-0 overflow-auto rounded p-1" style={{ background: P.term, border: `1px solid ${P.line}` }}><div ref={box} data-recscreen style={{ width: "max-content" }} /></div>
      <aside className="w-72 shrink-0 space-y-2"><input aria-label="Find a command" className={`${inp} w-full`} placeholder={`Find in ${cmds.length} command${cmds.length === 1 ? "" : "s"}`} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="overflow-y-auto max-h-[55vh] space-y-0.5" data-reccmds>{shown.map(({ e, i }) => <button key={i} type="button" data-reccmd={e[2]} onClick={() => goTo(times[i])} className="w-full text-left px-2 py-1 rounded hover:bg-[#1f2328] flex gap-2" style={{ opacity: times[i] <= pos ? 1 : 0.6 }}><span className="mono text-slate-500 shrink-0">{mmss(times[i])}</span><span className="mono text-slate-200 break-all">{e[2]}{e[3] && <span className="text-slate-500"> ({e[3]})</span>}</span></button>)}
          {!shown.length && <p className="text-slate-500 px-2">{q ? "No command matches." : "No commands were sent while recording."}</p>}</div></aside></div>
  </div>;
}
