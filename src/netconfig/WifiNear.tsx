// NetConfig › Wi-Fi and LAN › Networks around you (owner, 8 Dec 2026: "on WIFI i still need", with a screenshot of a
// scanner's "Networks around you": every access point heard, with a tick box in its own colour, a small signal graph,
// channel, band, security, maker, 802.11 mode, a level bar, signal / average / strongest / weakest / noise, and when it
// was last heard; "6 of 15 networks selected" are drawn on a chart). The scans are added up in wifiscan.ts › mergeScan.
import { useMemo, useState } from "react";
import { Lock, ChevronDown, ChevronUp } from "lucide-react";
import * as W from "./wifiscan";

const P = { bg: "#1e1e1e", panel: "#252526", line: "#334155", sel: "#1d4ed8" };
// A colour for each access point, the same for as long as the tab is open (the tick box, its line on the chart).
export const COLOURS = ["#6366F1", "#EC4899", "#84CC16", "#0EA5E9", "#F97316", "#EAB308", "#EF4444", "#22D3EE", "#14B8A6", "#A855F7", "#F59E0B", "#D946EF", "#A3E635", "#34D399", "#5EEAD4", "#60A5FA", "#FB7185", "#C084FC"];
export const sigCol = (d: number) => d >= -55 ? "#10B981" : d >= -67 ? "#84CC16" : d >= -75 ? "#F59E0B" : "#EF4444";
const LO = -100, HI = -20;   // the chart's dBm range
const y = (d: number, h: number) => h - ((Math.max(LO, Math.min(HI, d)) - LO) / (HI - LO)) * h;

export type Col = "ssid" | "bssid" | "graph" | "channel" | "band" | "security" | "vendor" | "mode" | "level" | "signal" | "avg" | "max" | "min" | "noise" | "seen";
const COLS: [Col, string, string][] = [["ssid", "SSID", "Network name"], ["bssid", "BSSID", "The access point's radio address"], ["graph", "Graph", "Signal over time"], ["channel", "Channel", ""], ["band", "Band", "GHz"],
  ["security", "Security", ""], ["vendor", "Vendor", "Who made the access point, from its BSSID"], ["mode", "Mode", "802.11 mode"], ["level", "Level", "Signal level"], ["signal", "Signal", "dBm now"],
  ["avg", "Avg", "Average dBm"], ["max", "Max", "Strongest dBm"], ["min", "Min", "Weakest dBm"], ["noise", "Noise", "Noise floor dBm (macOS only)"], ["seen", "Last seen", ""]];

function Spark({ hist, now, colour }: { hist: [number, number][]; now: number; colour: string }) {
  const w = 96, h = 18, span = Math.max(30000, Math.min(5 * 60000, now - (hist.length ? hist[0][0] : now))), t0 = now - span;   // the last 5 minutes, or since it was first heard
  const pts = hist.filter(([t]) => t >= t0).map(([t, d]) => `${(((t - t0) / span) * w).toFixed(1)},${y(d, h).toFixed(1)}`);
  return <svg width={w} height={h} className="block" aria-hidden="true"><line x1="0" x2={w} y1={h - 0.5} y2={h - 0.5} stroke="#475569" />
    {pts.length > 1 ? <polyline points={pts.join(" ")} fill="none" stroke={colour} strokeWidth="1.5" /> : pts.length === 1 ? <circle cx={pts[0].split(",")[0]} cy={pts[0].split(",")[1]} r="1.8" fill={colour} /> : null}</svg>;
}
function Level({ dbm, stale }: { dbm: number; stale: boolean }) {
  const n = 20, on = Math.round((W.dbmToPct(dbm) / 100) * n), c = stale ? "#64748B" : sigCol(dbm);
  return <span className="inline-flex gap-px" title={`${dbm} dBm`} data-level={on}>{Array.from({ length: n }, (_, i) => <span key={i} className="inline-block w-[3px] h-3 rounded-[1px]" style={{ background: i < on ? c : "#3f4654" }} />)}</span>;
}

// The chart of the ticked networks: dBm over the last few minutes.
export function SignalChart({ rows, colourOf, now }: { rows: W.Seen[]; colourOf: (k: string) => string; now: number }) {
  const w = 900, h = 150, padL = 40, span = Math.max(60000, Math.min(30 * 60000, now - Math.min(now, ...rows.map(r => r.first)))), t0 = now - span, iw = w - padL - 8;
  const X = (t: number) => padL + ((t - t0) / span) * iw;
  const mins = Math.round(span / 60000);
  return <svg viewBox={`0 0 ${w} ${h + 20}`} className="w-full h-auto" id="ncfNearChart" role="img" aria-label="Signal of the ticked networks over time">
    {[-30, -50, -67, -80, -90].map(d => <g key={d}><line x1={padL} x2={w - 8} y1={y(d, h)} y2={y(d, h)} stroke={d === -67 ? "#475569" : "#2f3540"} strokeDasharray={d === -67 ? "4 3" : ""} /><text x={padL - 6} y={y(d, h) + 3} textAnchor="end" fontSize="10" fill="#94A3B8">{d}</text></g>)}
    <text x={padL} y={h + 14} fontSize="10" fill="#94A3B8">{mins <= 1 ? "1 minute ago" : `${mins} minutes ago`}</text><text x={w - 8} y={h + 14} fontSize="10" fill="#94A3B8" textAnchor="end">now</text>
    {rows.map(r => { const c = colourOf(r.key), pts = r.hist.filter(([t]) => t >= t0);
      return <g key={r.key} data-line={r.key}>{pts.length > 1 && <polyline points={pts.map(([t, d]) => `${X(t).toFixed(1)},${y(d, h).toFixed(1)}`).join(" ")} fill="none" stroke={c} strokeWidth="2" />}
        {pts.length > 0 && <circle cx={X(pts[pts.length - 1][0])} cy={y(pts[pts.length - 1][1], h)} r="3" fill={c} />}</g>; })}
    {!rows.length && <text x={w / 2} y={h / 2} textAnchor="middle" fontSize="12" fill="#64748B">Tick networks in the table to draw them here.</text>}
  </svg>;
}

// The table. rows: what to show (already filtered); total: how many are heard; picked: the ticked keys.
export function NearTable({ rows, total, picked, setPicked, makers, colourOf, now, lastScan }:
  { rows: W.Seen[]; total: number; picked: Set<string>; setPicked: (f: (s: Set<string>) => Set<string>) => void; makers: Record<string, string>; colourOf: (k: string) => string; now: number; lastScan: number }) {
  const [sort, setSort] = useState<{ c: Col; up: boolean }>({ c: "level", up: false });
  const vendor = (s: W.Seen) => s.ap.bssid && !W.isLocalMac(s.ap.bssid) ? makers[s.ap.bssid] || "" : "";
  const key = (s: W.Seen, c: Col): number | string => {
    const a = s.ap; switch (c) {
      case "ssid": return (a.ssid || "￿").toLowerCase(); case "bssid": return a.bssid; case "channel": return a.channel; case "band": return parseFloat(a.band) || 0;
      case "security": return W.secLabel(a); case "vendor": return vendor(s) || "￿"; case "mode": return W.modeOf(a);
      case "avg": return W.avgOf(s) ?? -999; case "max": return s.max; case "min": return s.min; case "noise": return a.noise ?? -999; case "seen": return s.last;
      default: return s.last === lastScan ? a.dbm : a.dbm - 1000; } };   // level, signal, graph: networks still heard first
  const list = useMemo(() => rows.slice().sort((p, q) => { const a = key(p, sort.c), b = key(q, sort.c), r = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
    return (sort.up ? r : -r) || q.ap.dbm - p.ap.dbm; }), [rows, sort, makers, lastScan]);
  const toggle = (k: string) => setPicked(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const allOn = list.length > 0 && list.every(s => picked.has(s.key));
  const th = "text-left text-slate-400 font-semibold px-1.5 py-1.5 whitespace-nowrap select-none";
  return <div className="overflow-auto rounded border border-slate-700" style={{ maxHeight: "60vh" }}>
    <table className="w-full text-[11px]" id="ncfWifiTable"><thead className="sticky top-0 z-10" style={{ background: P.panel }}><tr>
      <th className={th}><input type="checkbox" aria-label="Tick every network" id="ncfNearAll" checked={allOn} onChange={() => setPicked(s => { const n = new Set(s); list.forEach(r => allOn ? n.delete(r.key) : n.add(r.key)); return n; })} /></th>
      {COLS.map(([c, l, tip]) => <th key={c} className={`${th} ${c === "graph" ? "" : "cursor-pointer hover:text-slate-200"}`} title={tip || undefined} data-sort={c} aria-sort={sort.c === c ? (sort.up ? "ascending" : "descending") : "none"}
        onClick={() => c !== "graph" && setSort(s => ({ c, up: s.c === c ? !s.up : ["ssid", "bssid", "security", "vendor", "mode", "band", "channel"].includes(c) }))}>
        <span className="inline-flex items-center gap-0.5">{l}{sort.c === c && (sort.up ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />)}</span></th>)}</tr></thead>
      <tbody>{list.map((s, i) => { const a = s.ap, on = picked.has(s.key), c = colourOf(s.key), stale = s.last !== lastScan, sec = W.secLabel(a), avg = W.avgOf(s);
        return <tr key={s.key} data-key={s.key} data-bssid={a.bssid} data-ssid={a.ssid} aria-selected={on} onClick={(e) => { if ((e.target as HTMLElement).tagName !== "INPUT") toggle(s.key); }}
          className="cursor-pointer hover:bg-white/5" style={{ background: i % 2 ? "rgba(255,255,255,0.025)" : undefined, opacity: stale ? 0.55 : 1 }}>
          <td className="px-1.5 py-1"><input type="checkbox" aria-label={`Draw ${a.ssid || "the hidden network"} ${a.bssid}`} checked={on} onChange={() => toggle(s.key)} style={{ accentColor: c, outline: on ? "none" : `1.5px solid ${c}`, outlineOffset: -1 }} /></td>
          <td className="px-1.5 font-semibold whitespace-nowrap"><span className="inline-flex items-center gap-1.5">{a.ssid ? a.ssid : <span className="text-slate-400 font-normal">[Hidden SSID]</span>}{sec !== "Open" && <Lock className="w-3 h-3 text-slate-500" aria-label="Has a password" />}</span></td>
          <td className="px-1.5 mono text-slate-300 whitespace-nowrap">{a.bssid ? a.bssid.toUpperCase() : "–"}</td>
          <td className="px-1.5"><Spark hist={s.hist} now={now} colour={stale ? "#64748B" : sigCol(a.dbm)} /></td>
          <td className="px-1.5 mono">{a.channel || ""}</td>
          <td className="px-1.5 mono">{a.band ? a.band.replace(" GHz", "") : ""}</td>
          <td className="px-1.5 whitespace-nowrap" style={{ color: sec === "Open" ? "#F87171" : undefined }} title={[a.auth, a.enc].filter(Boolean).join(" / ")}>{sec}</td>
          <td className="px-1.5 max-w-[150px] truncate" title={vendor(s)}>{vendor(s) || "-"}</td>
          <td className="px-1.5">{W.modeOf(a) || "-"}</td>
          <td className="px-1.5"><Level dbm={a.dbm} stale={stale} /></td>
          <td className="px-1.5 mono" data-cell="signal">{a.dbm}</td><td className="px-1.5 mono">{avg}</td><td className="px-1.5 mono">{s.max}</td><td className="px-1.5 mono">{s.min}</td>
          <td className="px-1.5 mono">{a.noise ?? "-"}</td>
          <td className="px-1.5 whitespace-nowrap" data-cell="seen">{W.agoText(now - s.last)}</td></tr>; })}</tbody></table>
    {!list.length && <p className="p-3 text-slate-500">{total ? "No network matches the filter." : "No networks heard yet."}</p>}
  </div>;
}
