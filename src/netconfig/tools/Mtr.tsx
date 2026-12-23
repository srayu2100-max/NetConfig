// MTR in Check a host (owner, 20 Dec 2026, market report item 14): every router on the way to a target, pinged once a
// round for as long as you like, like PingPlotter or WinMTR. Loss and latency per hop, the destination's timeline, jitter
// and MOS (the call quality a VoIP call would get), the hop where trouble starts, and HTML or PNG reports.
import { useEffect, useMemo, useRef, useState } from "react";
import { Play, Square, Download, Image as ImageIcon, Waypoints, TriangleAlert, CircleCheck } from "lucide-react";
import { desktop } from "../../lib/desktop";
import { S } from "../../lib/live";
import { hopStats, mos, mosWord, lossColor, msColor, verdict, timelineSvg, reportHtml, type Sample } from "./mtrStats";

const C = "#22D3EE", muted = { color: "#8a919b" }, panel = "nct-panel rounded-[14px] border border-[#2a2e34] bg-[#1a1d21] p-4";
const a = (c, x) => c + Math.round(x * 255).toString(16).padStart(2, "0");
async function save(name: string, data: Blob) { if (S.downloads) await S.downloads.save({ filename: name, data }); else { const l = document.createElement("a"); l.href = URL.createObjectURL(data); l.download = name; l.click(); } }
function svgToPng(svg: string, w: number, h: number): Promise<Blob> {
  return new Promise((res, rej) => { const img = new Image(); img.onload = () => { const c = document.createElement("canvas"); c.width = w * 2; c.height = h * 2; const x = c.getContext("2d"); x.scale(2, 2); x.drawImage(img, 0, 0); c.toBlob((b) => b ? res(b) : rej(new Error("png")), "image/png"); };
    img.onerror = rej; img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); });
}
// The hop table as an SVG too, so the PNG has the whole picture.
function tableSvg(target: string, stats, w = 900) {
  const rh = 22, h = 60 + stats.length * rh, e = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  const cols = [["#", 34], ["Host", 330], ["Loss", 70], ["Sent", 60], ["Last", 70], ["Avg", 70], ["Best", 70], ["Worst", 70], ["Jitter", 70]];
  let x = 10; const xs = cols.map(([, cw]) => { const v = x; x += cw as number; return v; });
  const head = cols.map(([l], i) => `<text x="${xs[i]}" y="48" fill="#8a919b" font-size="11">${l}</text>`).join("");
  const rows = stats.map((s, r) => { const y = 70 + r * rh, v = [s.n, s.name || s.ip || "* no answer", s.ip ? `${Math.round(s.loss * 10) / 10}%` : "-", s.sent, s.last ?? "-", s.avg ?? "-", s.best ?? "-", s.worst ?? "-", s.jitter ?? "-"];
    return v.map((t, i) => `<text x="${xs[i]}" y="${y}" fill="${i === 2 ? lossColor(s.loss) : "#e5e7eb"}" font-size="12" font-family="${i === 1 ? "system-ui" : "monospace"}">${e(String(t).slice(0, 44))}</text>`).join(""); }).join("");
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" font-family="system-ui"><rect width="${w}" height="${h}" fill="#111315"/><text x="10" y="24" fill="#e5e7eb" font-size="16" font-weight="600">MTR to ${e(target)} · ${new Date().toLocaleString()}</text>${head}${rows}</svg>`, h };
}

export function MtrView({ host, setHost, autoRun = false, onAuto = () => {} }) {
  const D = desktop(), [job, setJob] = useState(""), [route, setRoute] = useState<{ n: number; ip: string; name: string }[]>([]), [dest, setDest] = useState(""), [err, setErr] = useState("");
  const [every, setEvery] = useState(1000), [win, setWin] = useState(0), [, tick] = useState(0), [changes, setChanges] = useState<number[]>([]);
  const hist = useRef<Record<string, Sample[]>>({}), started = useRef(0), target = useRef("");
  useEffect(() => () => { if (job && D) D.diag.stop(job); }, [job]);
  const key = (n, ip) => `${n}|${ip}`;
  const start = async () => {
    if (!D || !D.diag || job || !String(host || "").trim()) return; hist.current = {}; setRoute([]); setErr(""); setChanges([]); started.current = Date.now(); target.current = host.trim();
    const r = await D.diag.mtr({ host: host.trim(), every }, (e) => {
      if (e.kind === "route") setRoute(e.hops);
      else if (e.kind === "round") { for (const h of e.hops) { const k = key(h.n, h.ip), l = (hist.current[k] = hist.current[k] || []); l.push({ at: e.at, ms: h.ms }); if (l.length > 7200) l.shift(); } tick((x) => x + 1); }
      else if (e.kind === "change") setChanges((c) => [...c, e.at]);
      else if (e.kind === "error") setErr(e.message);
      else if (e.kind === "end") setJob("");
    });
    if (!r.ok) return setErr(r.message || "It couldn't start."); setDest(r.dest); setJob(r.id);
  };
  const stop = () => { if (job) D.diag.stop(job); setJob(""); };
  useEffect(() => { if (autoRun && String(host || "").trim()) { onAuto(); start(); } }, [autoRun, host]);
  const cut = win ? Date.now() - win * 1000 : 0, part = (l: Sample[] = []) => cut ? l.filter((x) => x.at >= cut) : l;
  const stats = route.map((h) => hopStats(h.n, h.ip, h.name, part(hist.current[key(h.n, h.ip)])));
  const last = route[route.length - 1], dSamples = last ? part(hist.current[key(last.n, last.ip)]) : [], d = stats[stats.length - 1];
  const m = d ? mos(d.avg, d.jitter, d.loss) : null, v = verdict(stats), svg = useMemo(() => timelineSvg(dSamples), [dSamples.length, win, route.length]);
  const exportHtml = () => save(`MTR ${target.current} ${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.html`, new Blob([reportHtml(target.current, dest, stats, dSamples, started.current)], { type: "text/html" }));
  const exportPng = async () => { const t = tableSvg(target.current, stats), tl = timelineSvg(dSamples, 900, 180);
    const all = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${t.h + 190}"><rect width="900" height="${t.h + 190}" fill="#111315"/>${t.svg.replace(/^<svg[^>]*>|<\/svg>$/g, "")}<g transform="translate(0,${t.h + 5})">${tl.replace(/^<svg[^>]*>|<\/svg>$/g, "")}</g></svg>`;
    await save(`MTR ${target.current} ${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.png`, await svgToPng(all, 900, t.h + 190)); };
  if (!D || !D.diag) return <div className={panel} style={muted}>MTR runs in the NetConfig desktop app: a web page can't ping routers from this computer. Run <span className="mono">mtr -rw {host || "8.8.8.8"}</span> (macOS, Linux) or <span className="mono">pathping {host || "8.8.8.8"}</span> (Windows) instead.</div>;
  const Stat = ({ l, v, c = "#e5e7eb", sub = "" }) => <div className="nct-stat"><div className="text-[11px] uppercase tracking-wide" style={muted}>{l}</div><div className="text-[22px] font-bold" style={{ color: c }}>{v}</div>{sub && <div className="text-[11px]" style={muted}>{sub}</div>}</div>;
  return <div className="space-y-3" id="ncfMtr">
    <div className={`${panel} flex flex-wrap items-end gap-3`}>
      <label className="flex-1 min-w-[240px] flex flex-col gap-1.5 text-[12px]" style={{ color: "#9aa3ad" }}>Target: an IP address or a name
        <span className="flex items-center gap-2.5 h-11 px-3 rounded-[10px] border border-[#343a41]" style={{ background: "#0f1113" }}><Waypoints className="w-4 h-4 text-slate-500" />
          <input aria-label="Target" id="ncfMtrHost" className="flex-1 min-w-0 bg-transparent border-0 p-0 mono text-[14px] text-slate-100" style={{ outline: "none" }} value={host} disabled={!!job} onChange={(e) => setHost(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") start(); }} /></span></label>
      <label className="flex flex-col gap-1.5 text-[12px]" style={{ color: "#9aa3ad" }}>Every<select aria-label="Every" className="nc2-in h-11 rounded-[10px] px-3" value={every} disabled={!!job} onChange={(e) => setEvery(+e.target.value)}>{[[500, "0.5 s"], [1000, "1 s"], [2500, "2.5 s"], [5000, "5 s"], [15000, "15 s"], [60000, "1 min"]].map(([x, l]) => <option key={x} value={x}>{l}</option>)}</select></label>
      {!job ? <button type="button" id="ncfMtrStart" onClick={start} className="nct-go h-11 px-5 rounded-[10px] inline-flex items-center gap-2 text-[14px]" style={{ "--c": C, "--c10": a(C, .1), "--c15": a(C, .15), "--c25": a(C, .25), "--c40": a(C, .4) } as any}><Play className="w-4 h-4" />Start MTR</button>
        : <button type="button" id="ncfMtrStop" onClick={stop} className="h-11 px-5 rounded-[10px] inline-flex items-center gap-2 text-[14px] text-white bg-red-600 hover:bg-red-500"><Square className="w-4 h-4" />Stop</button>}</div>
    {err && <div className={panel} style={{ color: "#F87171" }}>{err}</div>}
    {route.length > 0 && <>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))" }}>
        <Stat l="Loss to target" v={`${d ? Math.round(d.loss * 10) / 10 : 0}%`} c={lossColor(d ? d.loss : 0)} sub={`${d ? d.sent : 0} sent`} />
        <Stat l="Latency" v={d && d.avg != null ? `${d.avg} ms` : "-"} c={msColor(d ? d.avg : null)} sub={d && d.best != null ? `best ${d.best} · worst ${d.worst}` : ""} />
        <Stat l="Jitter" v={d && d.jitter != null ? `${d.jitter} ms` : "-"} c={d && (d.jitter || 0) >= 30 ? "#F87171" : d && (d.jitter || 0) >= 10 ? "#FBBF24" : "#34D399"} />
        <Stat l="MOS (call quality)" v={m ?? "-"} c={m == null ? "#e5e7eb" : m >= 4 ? "#34D399" : m >= 3.6 ? "#FBBF24" : "#F87171"} sub={mosWord(m)} /></div>
      <div className={`${panel} flex items-start gap-2`} id="ncfMtrVerdict" data-level={v.level} style={{ borderColor: v.level === "ok" ? "#14532d" : v.level === "warn" ? "#713f12" : "#7f1d1d" }}>
        {v.level === "ok" ? <CircleCheck className="w-4 h-4 mt-0.5 flex-none" style={{ color: "#34D399" }} /> : <TriangleAlert className="w-4 h-4 mt-0.5 flex-none" style={{ color: v.level === "warn" ? "#FBBF24" : "#F87171" }} />}
        <span>{v.text}{changes.length ? ` The route changed ${changes.length} time${changes.length === 1 ? "" : "s"} (last at ${new Date(changes[changes.length - 1]).toLocaleTimeString()}).` : ""}</span></div>
      <div className="flex flex-wrap items-center gap-2"><span style={muted}>Statistics for</span>
        {[[0, "the whole run"], [60, "last minute"], [600, "last 10 min"], [3600, "last hour"]].map(([x, l]) => <button key={x} type="button" data-win={x} onClick={() => setWin(+x)} className="nc2-btn h-8 px-3 rounded-md text-[12px]" style={win === x ? { boxShadow: `inset 0 0 0 1px ${C}`, color: "#fff" } : {}}>{l}</button>)}
        <span className="flex-1" /><button type="button" id="ncfMtrHtml" onClick={exportHtml} className="nc2-btn h-8 px-3 rounded-md inline-flex items-center gap-1.5 text-[12px]"><Download className="w-3.5 h-3.5" />HTML report</button>
        <button type="button" id="ncfMtrPng" onClick={exportPng} className="nc2-btn h-8 px-3 rounded-md inline-flex items-center gap-1.5 text-[12px]"><ImageIcon className="w-3.5 h-3.5" />PNG</button></div>
      <div className="nct-panel rounded-[14px] border border-[#2a2e34] bg-[#1a1d21] overflow-x-auto"><table className="w-full text-[12.5px]" id="ncfMtrTable"><thead><tr style={muted}><th>#</th><th className="text-left">Host</th><th>Loss</th><th>Sent</th><th>Last</th><th>Avg</th><th>Best</th><th>Worst</th><th>Jitter</th><th className="text-left">Latency</th></tr></thead>
        <tbody>{stats.map((s, i) => { const l = s.ip ? part(hist.current[key(s.n, s.ip)]).slice(-60) : [], mx = Math.max(20, ...l.map((x) => x.ms || 0));
          return <tr key={s.n} data-hop={s.n} style={v.hop === s.n ? { background: "#3b1a1a" } : {}}><td className="mono text-center">{s.n}</td>
            <td><div className="mono text-slate-100">{s.name || s.ip || <span style={muted}>* no answer</span>}</div>{s.name && <div className="mono text-[11px]" style={muted}>{s.ip}</div>}</td>
            <td className="mono text-right" style={{ color: s.ip ? lossColor(s.loss) : "#8a919b" }}>{s.ip ? `${Math.round(s.loss * 10) / 10}%` : "-"}</td><td className="mono text-right">{s.sent}</td>
            <td className="mono text-right" style={{ color: msColor(s.last) }}>{s.last ?? "-"}</td><td className="mono text-right">{s.avg ?? "-"}</td><td className="mono text-right">{s.best ?? "-"}</td><td className="mono text-right">{s.worst ?? "-"}</td><td className="mono text-right">{s.jitter ?? "-"}</td>
            <td><span className="inline-flex items-end gap-[1px] h-5">{l.map((x, k) => <span key={k} className="w-[3px] rounded-sm" style={{ height: x.ms == null ? "100%" : `${Math.max(12, (x.ms / mx) * 100)}%`, background: x.ms == null ? "#F87171" : msColor(x.ms) }} />)}</span></td></tr>; })}</tbody></table></div>
      <div className={`${panel} space-y-2`}><h3 className="m-0 text-[14px] font-semibold text-slate-100">Timeline to {last && (last.name || last.ip)}</h3><div id="ncfMtrTimeline" className="overflow-x-auto" dangerouslySetInnerHTML={{ __html: svg }} /></div>
    </>}
    {!route.length && !err && <div className={panel} style={muted}>{job ? "Finding the route… (the first round takes a few seconds)" : "MTR finds every router on the way, then pings each one again and again, so you see where packets are lost or slowed and when. Leave it running while you test a call or the guest Wi-Fi."}</div>}
  </div>;
}
