// NetConfig › Wi-Fi analyzer (owner, 6 Dec 2026: NetSpot's features in our own tool, "I choose all": the Wi-Fi scan,
// a floor heatmap from a walk survey, and a speed test at each point). Three views, as drafted on the design canvas:
//   Networks       every access point: network, BSSID, maker, band, channel, signal, security; channel charts; what to fix
//   Floor heatmap  load a floor plan, click where you stand: the Wi-Fi there (and a speed test) becomes a point; the map
//                  is coloured by signal, download, upload, overlap or access points heard; survey file, CSV and PDF
//   Speed test     the server is chosen from a list (owner, 7 Dec 2026, on the screen that asked to type an iperf3
//                  server: "why need to add server, it need to chose with dropdown, and add the server"): Cloudflare's
//                  free public speed test (the default, nothing to set up), public iperf3 servers, and your own
//                  (a computer in the hotel running `iperf3 -s`, or your own speed-test Worker); with ping and jitter
// The desktop app reads the Wi-Fi and runs iperf3 (electron/nettools.js › netconfigDesktop.net.wifi). A web
// page cannot, so in a browser each view takes the pasted output of the same command instead.
import { useEffect, useMemo, useRef, useState } from "react";
import { Wifi as WifiIcon, Radar, ClipboardPaste, Download, Upload, FolderOpen, Undo2, Gauge, Ruler, FileText, Play, Server, User, Shuffle, Grid3x3, Search, X, RefreshCw } from "lucide-react";
import * as T from "./WifiTest";
import { CF, PUBLIC_SERVERS, isWeb, svKey, KEEP, onMyServers, myServers, setMyServers, type Sv, REGIONS, flag, svMatch, pingOf, canPing } from "./speedServers";
import { Marked, usePings, pingColor, pingText } from "./ServerPicker";
export { CF, PUBLIC_SERVERS, svKey };
import * as N from "./WifiNear";
import { Beacons } from "./WifiBeacons";
import { S } from "../../lib/live";
import * as C from "../nc";
import * as W from "./wifiscan";
import * as G from "./gps";
import { readBleList, bleSeen } from "./ble";
import { paintHeat, reachM, type HeatOpts } from "./heat";
import { Survey3D } from "./Survey3D";
import { SurveyGps } from "./SurveyGps";
import { desktopNet } from "./DesktopNet";
import { P, inp, btn, go } from "../theme";

// sv: the server chosen ("auto" finds one by itself); mine: the servers you added; streams: "multi" or "single".
// Someone who typed an iperf3 server before this list keeps it, as one of theirs, chosen.
const kept = () => { let v: any = {}; try { v = JSON.parse(localStorage.getItem(KEEP) || "{}") || {}; } catch (e) {} const k = { seconds: "5", hist: [], mine: [], sv: "auto", streams: "multi", ...v };
  if (v.host && !v.sv) { const x = { name: v.host, place: "Your network", host: v.host, port: v.port || "5201", mine: true }; if (!k.mine.some(y => svKey(y) === svKey(x))) k.mine = [...k.mine, x]; k.sv = svKey(x); }
  return k; };
const allServers = (o) => [...PUBLIC_SERVERS, ...(o.mine || []).map(x => ({ ...x, mine: true }))];
// The server "auto" means: of the web speed tests (Cloudflare, and any of yours), the one that answers fastest.
async function autoServer(o): Promise<Sv> { const web = allServers(o).filter(x => isWeb(x.host)); if (web.length < 2) return PUBLIC_SERVERS[0];
  const b = await T.pickServer(web.map(x => ({ ...x, url: x.host }))); return b ? web.find(x => x.host === b.url) || PUBLIC_SERVERS[0] : PUBLIC_SERVERS[0]; }
const keep = (v) => { try { localStorage.setItem(KEEP, JSON.stringify(v)); } catch (e) {} };
const wifiApi = () => { const N = desktopNet(); return N && N.wifi ? N.wifi : null; };
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
const sigCol = (d) => d >= -55 ? "#10B981" : d >= -67 ? "#84CC16" : d >= -75 ? "#F59E0B" : "#EF4444";
async function saveBlob(filename, data, setNote) {
  try { if (S.downloads) await S.downloads.save({ filename, data }); else { const a = document.createElement("a"); a.href = URL.createObjectURL(data); a.download = filename; a.click(); } setNote(`${filename} is in your downloads.`); }
  catch (e) { setNote(`${filename} wasn't saved.`); }
}
const SCAN_CMDS = [["Windows", "netsh wlan show networks mode=bssid"], ["Linux", "nmcli -t -f SSID,BSSID,CHAN,FREQ,SIGNAL,SECURITY dev wifi list"], ["macOS", "system_profiler SPAirPortDataType -json"]];
const LOCATION = "Windows lists Wi-Fi networks only when Location is on: Settings › Privacy & security › Location › Location services, and Let desktop apps access your location. Then scan again.";

// Reads the Wi-Fi once: from the desktop app, or null in a browser (the views then ask for pasted text).
async function readWifi(): Promise<{ aps: W.Ap[]; err?: string; connected?: string }> {
  const A = wifiApi(); if (!A) return { aps: [], err: "browser" };
  const r = await A.scan(); if (!r || !r.ok) return { aps: [], err: (r && r.message) || "The Wi-Fi scan didn't run." };
  if (W.needsLocation(r.text)) return { aps: [], err: LOCATION };
  const aps = W.parseWifi(r.text); return aps.length ? { aps, connected: r.connected || "" } : { aps, err: r.text && /no wireless|not running|There is no wireless interface/i.test(r.text) ? "This computer has no Wi-Fi adapter switched on." : "No Wi-Fi networks were found. Is Wi-Fi switched on?" };
}
const r1 = (n) => n == null ? null : Math.round(n * 10) / 10;
// A web speed test: Cloudflare's free public one (as Wi-Fi and LAN test uses) or your own Worker. Works in a browser too.
// onLive(step, bits per second so far) shows the progress. Answers bits per second, as iperf3 does.
async function runWeb(sv: Sv, o, onLive = (step: string, bps?: number) => {}, stop = { current: false }) {
  const src = T.source(sv.host), ms = Math.max(2, Math.min(30, +o.seconds || 5)) * 1000, bps = (b, t) => t > 0 ? (b * 8) / (t / 1000) : 0, many = o.streams !== "single";
  let l; try { onLive("Ping"); l = await T.latency(src, 10); } catch (e) { return { err: `${sv.name} didn't answer. Is this computer connected to the internet?` }; }
  let down = null, up = null;
  try { onLive("Download"); const d = await T.pull(src, ms, many ? 4 : 1, (b, t, v) => t > 300 && onLive("Download", v * 1e6), stop); down = d.mbps * 1e6; }
  catch (e) { return { err: "The download test stopped. Try again in a moment." }; }
  try { onLive("Upload"); const u = await T.upload(src, ms, (b, t, v) => t > 300 && onLive("Upload", v * 1e6), stop, many ? 3 : 1); up = u.mbps * 1e6; } catch (e) { /* download and ping still count */ }
  return { down, up, ping: r1(l.ping), jitter: r1(l.jitter) };
}
// Runs the speed test to the server chosen (o.sv, or the one given): a web speed test, or iperf3 both ways plus ping
// from the desktop app. A public iperf3 server busy on one port is tried on the next (3 ports at most).
async function runSpeed(o, onLive?, stop?, given?: Sv): Promise<{ down?: number | null; up?: number | null; ping?: number | null; jitter?: number | null; err?: string; code?: string; server?: string }> {
  const sv = given || (o.sv === "auto" ? await autoServer(o) : allServers(o).find(x => svKey(x) === o.sv)) || PUBLIC_SERVERS[0], name = sv.host === CF ? sv.name : `${sv.name}, ${sv.place}`;
  if (isWeb(sv.host)) return { ...(await runWeb(sv, o, onLive, stop)), server: name };
  const A = wifiApi(); if (!A || !A.speed) return { err: "browser" };
  const n = sv.ports ? sv.ports[1] - sv.ports[0] + 1 : 1, s0 = Math.floor(Math.random() * n);
  const ports = sv.ports ? [0, 1, 2].slice(0, Math.min(3, n)).map(i => sv.ports[0] + (s0 + i) % n) : [+sv.port || 5201];
  for (const port of ports) { onLive && onLive("Testing");
    const r = await A.speed({ host: sv.host, port, seconds: Math.max(2, Math.min(30, +o.seconds || 5)), streams: o.streams === "single" ? 1 : 4 });
    if (!r || !r.ok) return { err: (r && r.message) || "The speed test didn't run.", code: r && r.code };
    const d = W.parseIperf(r.down), u = W.parseIperf(r.up), ps = W.pingStats(r.pings || []), e = (d && d.err) || (u && u.err);
    if (e && /busy/i.test(e)) continue;
    if (e) return { err: `iperf3: ${e}` };
    return { down: d ? d.bps : null, up: u ? u.bps : null, ping: ps.avg, jitter: ps.jitter, server: name }; }
  return { err: `${name} is busy with someone else's test. Choose another server, or try again in a minute.` };
}
// The paste box used when there is no desktop app.
function PasteBox({ id, cmds, onRead, setNote, label = "Read it", children = null }) {
  const [t, setT] = useState("");
  return <div className="rounded border border-slate-700 p-2 space-y-2" style={{ background: P.bg }} id={id}>
    <div className="flex flex-wrap items-center gap-2 text-xs"><span className="text-slate-400">1. Run this on the computer you are standing with:</span>
      {cmds.map(([l, c]) => <button key={l} type="button" title={`${c} (copy)`} className="px-2 h-6 rounded bg-slate-700 mono text-[11px]" onClick={() => { navigator.clipboard && navigator.clipboard.writeText(c); setNote(`Copied: ${c}`); }}>{l}</button>)}</div>
    <textarea aria-label="Paste the output here" id={`${id}Text`} className="nc2-in w-full h-24 rounded p-2 mono text-[11px]" value={t} onChange={(e) => setT(e.target.value)} placeholder="2. Paste what it printed here." />
    {children}
    <button type="button" id={`${id}Read`} className={btn} disabled={!t.trim()} onClick={() => onRead(t)}>{label}</button></div>;
}

// Wi-Fi and LAN (owner, 7 Dec 2026: "Merge WIFI analyzer with the WIFI and LAN TEST"): one tool, the room test
// (WifiTest.tsx: speed, websites, video, PDF report) first, then the analyzer's views. go: { v: view, n } from the
// Tools page or the ribbon picks the view to show, also when the tab is already open.
// Floor heatmap is its own tool in Tools (owner, 20 Dec 2026: "FloorHeat Map make this function on the tools").
export function WifiAnalyzer({ setNote, start = "test", go = null, cfg = {}, saveCfg = (c) => {} }) {
  const [view, setView] = useState(start), [aps, setAps] = useState<W.Ap[] | null>(null);
  useEffect(() => { if (go && go.v) setView(go.v); }, [go && go.n]);
  const desk = !!wifiApi(), testing = view === "test" || view === "speed";
  // Clean-up (20 Dec 2026): the Floor heatmap is its own tool in Tools (no second way in here). The Speed only mode is
  // gone too (owner, 20 Dec 2026: "I don't want to see overlap"): the Room test's server list has the iperf3 servers, so
  // one test covers both; an old link to the "speed" view opens the Room test.
  const seg = (on) => on ? { background: "#37373d", color: "#fff", fontWeight: 600 } : { color: "#CBD5E1" };
  return <div className="px-6 pb-6 space-y-3 text-xs" id="ncfWifiAn">
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex gap-1 rounded-lg p-0.5 border border-slate-700" role="tablist" aria-label="Wi-Fi and LAN views" style={{ background: P.panel }}>
        {[["test", "Location test"], ["networks", "Networks around you"], ["beacons", "Beacon details"], ["roaming", "Roaming and capture"]].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={k === "test" ? testing : view === k} data-wview={k} onClick={() => setView(k)} className="px-3 py-1.5 rounded-md" style={seg(k === "test" ? testing : view === k)}>{l}</button>)}</div>
      <span className="flex-1" /><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${desk ? "bg-emerald-900 text-emerald-200" : "bg-amber-950 text-amber-300"}`} id="ncfWifiMode">{desk ? "Desktop app: reads this computer's Wi-Fi" : "Browser: paste a scan (the desktop app scans by itself)"}</span></div>
    <div style={{ display: testing ? "" : "none" }} className="-mx-4 -mt-1"><T.WifiTest cfg={cfg || {}} saveCfg={saveCfg} setNote={setNote} /></div>
    <div style={{ display: view === "networks" ? "" : "none" }}><Networks aps={aps} setAps={setAps} setNote={setNote} /></div>
    <div style={{ display: view === "beacons" ? "" : "none" }}><Beacons setNote={setNote} save={(n, b) => saveBlob(n, b, setNote)} /></div>
    <div style={{ display: view === "roaming" ? "" : "none" }}><Roaming setNote={setNote} /></div>
  </div>;
}

// ---------- Networks around you ----------
// Every scan is added to what was heard before (wifiscan.ts › mergeScan), so each access point has its signal over time,
// average, strongest and weakest, and when it was last heard. The desktop app scans by itself every few seconds; tick
// networks to draw them on the chart. In a browser each pasted scan is added the same way.
function Networks({ aps, setAps, setNote }) {
  const desk = !!wifiApi();
  const [busy, setBusy] = useState(false), [auto, setAuto] = useState(desk), [band, setBand] = useState("All"), [q, setQ] = useState(""), [paste, setPaste] = useState(!desk), [at, setAt] = useState(""), [err, setErr] = useState(""), [makers, setMakers] = useState({});
  const [seen, setSeen] = useState<Record<string, W.Seen>>({}), [lastScan, setLastScan] = useState(0), [picked, setPicked] = useState<Set<string>>(new Set()), [now, setNow] = useState(Date.now());
  const colours = useRef<Record<string, string>>({}), colourOf = (k) => colours.current[k] || (colours.current[k] = N.COLOURS[Object.keys(colours.current).length % N.COLOURS.length]);
  const busyRef = useRef(false);
  const scan = async () => { if (busyRef.current) return; busyRef.current = true; setBusy(true); const r = await readWifi(); busyRef.current = false; setBusy(false); if (r.err && r.err !== "browser") { setErr(r.err); if (!r.aps.length) return; } else setErr(""); got(r.aps); };
  const got = (list: W.Ap[]) => { const t = Date.now(); setAps(list); setAt(new Date(t).toLocaleTimeString("en-GB")); setLastScan(t); setNow(t);
    setSeen(prev => { const next = W.mergeScan(prev, list, t);
      // The first time: the five strongest are ticked, so the chart shows something straight away.
      if (!Object.keys(prev).length) setPicked(new Set(Object.values(next).sort((x, y) => y.ap.dbm - x.ap.dbm).slice(0, 5).map(x => x.key)));
      return next; }); };
  // Live: one scan after another, 4 seconds apart (a Mac takes a few seconds to answer, so they never overlap).
  useEffect(() => { if (!auto) return; let off = false, t: any; const loop = async () => { await scan(); if (!off) t = setTimeout(loop, 4000); }; t = setTimeout(loop, lastScan ? 4000 : 0); return () => { off = true; clearTimeout(t); }; }, [auto]);
  useEffect(() => { if (desk && !auto && !aps) scan(); }, []);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { let off = false; (async () => { const want: string[] = [...new Set<string>(Object.values(seen).map(s => s.ap.bssid).filter(b => b && !W.isLocalMac(b) && !(b in makers)))]; if (!want.length) return; const add = {};
    for (const b of want) { try { const v = (await C.macVendor(b)).vendor || ""; add[b] = /^Not in the IEEE|^Locally administered/.test(v) ? "" : v; } catch (e) { add[b] = ""; } } if (!off) setMakers(m => ({ ...m, ...add })); })(); return () => { off = true; }; }, [seen]);
  const all = Object.values(seen), match = (a: W.Ap) => (band === "All" || a.band === band) && (!q.trim() || `${a.ssid || "[hidden ssid]"} ${a.bssid} ${makers[a.bssid] || ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  const rows = all.filter(s => match(s.ap)), list = (aps || []).filter(match), nPicked = all.filter(s => picked.has(s.key)).length;
  // Approved access points (roadmap 41): BSSIDs, vendor prefixes and network names; anything else heard is listed.
  const [approved, setApproved] = useState(() => { try { return localStorage.getItem("netconfig.wifi.approved") || ""; } catch (e) { return ""; } }), [showAppr, setShowAppr] = useState(false);
  const saveAppr = (v: string) => { setApproved(v); try { localStorage.setItem("netconfig.wifi.approved", v); } catch (e) {} };
  const rog = useMemo(() => W.rogues(Object.values(seen).map(x => x.ap), approved), [seen, approved]);
  const tips = useMemo(() => [...rog.twins.map(a => `Evil twin? ${a.ssid} is on ${a.bssid}, which is not one of your approved access points (${a.band} ch ${a.channel}, ${a.dbm} dBm). Find it and check it.`),
    ...(rog.unknown.length ? [`${rog.unknown.length} access point${rog.unknown.length === 1 ? " is" : "s are"} not on your approved list: ${[...new Set(rog.unknown.map(a => a.ssid || "[Hidden SSID]"))].slice(0, 6).join(", ")}${rog.unknown.length > 6 ? "…" : ""}.`] : []), ...W.advice(aps || [])], [aps, rog]), bands = ["2.4 GHz", "5 GHz", "6 GHz"].filter(b => (aps || []).some(a => a.band === b));
  const clear = () => { setSeen({}); setPicked(new Set()); colours.current = {}; setAps(null); setAt(""); setLastScan(0); };
  const csv = () => saveBlob(`Wi-Fi scan ${stamp()}.csv`, new Blob([["SSID,BSSID,Vendor,Band,Channel,Security,Mode,Signal dBm,Avg dBm,Max dBm,Min dBm,Noise dBm,Last seen", ...rows.sort((x, y) => y.ap.dbm - x.ap.dbm).map(s => { const a = s.ap;
    return [a.ssid || "[Hidden SSID]", a.bssid, W.isLocalMac(a.bssid) ? "" : makers[a.bssid] || "", a.band, a.channel, W.secLabel(a), W.modeOf(a), a.dbm, W.avgOf(s), s.max, s.min, a.noise ?? "", new Date(s.last).toISOString()].map(x => `"${String(x).replace(/"/g, '""')}"`).join(","); })].join("\r\n")], { type: "text/csv" }), setNote);
  return <div className="space-y-3">
    <div className="flex flex-wrap items-end gap-3"><div><h3 className="font-bold text-lg leading-tight">Networks around you</h3>
      <p className="text-slate-400" id="ncfNearPicked">{all.length ? `${nPicked} of ${all.length} network${all.length === 1 ? "" : "s"} selected` : "Nothing heard yet"}</p></div><span className="flex-1" />
      {desk && <><button type="button" id="ncfWifiScan" className={go} disabled={busy} onClick={scan}><Radar className="w-4 h-4" />{busy ? "Scanning…" : "Scan now"}</button>
        <label className="flex items-center gap-1.5 text-slate-300 h-8"><input type="checkbox" id="ncfWifiAuto" checked={auto} onChange={(e) => setAuto(e.target.checked)} />Live (scan every few seconds)</label></>}
      <button type="button" id="ncfWifiPaste" aria-expanded={paste} className={btn} onClick={() => setPaste(x => !x)}><ClipboardPaste className="w-4 h-4" />Paste a scan</button>
      <button type="button" id="ncfNearClear" className={btn} disabled={!all.length} onClick={clear}><Undo2 className="w-3.5 h-3.5" />Start again</button></div>
    {paste && <PasteBox id="ncfWifiBox" cmds={SCAN_CMDS} setNote={setNote} onRead={(t) => { const l = W.parseWifi(t); if (W.needsLocation(t)) setErr(LOCATION); else setErr(l.length ? "" : "No Wi-Fi networks were found in that text. Paste the whole output of the command."); if (l.length) { got(l); setPaste(false); } }} />}
    {err && <p className="text-amber-300" role="alert" id="ncfWifiErr">{err}</p>}
    {all.length > 0 && <section className="rounded-xl p-3 border border-slate-700" style={{ background: P.panel }}>
      <N.SignalChart rows={all.filter(s => picked.has(s.key))} colourOf={colourOf} now={now} />
      <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1" id="ncfNearLegend">{all.filter(s => picked.has(s.key)).sort((x, y) => y.ap.dbm - x.ap.dbm).map(s => <span key={s.key} className="inline-flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: colourOf(s.key) }} />{s.ap.ssid || "[Hidden SSID]"} <span className="mono text-slate-500">{s.ap.bssid ? s.ap.bssid.slice(-5).toUpperCase() : `ch ${s.ap.channel}`}</span></span>)}</div></section>}
    <div className="flex flex-wrap items-center gap-2">
      {["All", "2.4 GHz", "5 GHz", "6 GHz"].map(b => <button key={b} type="button" data-band={b} aria-pressed={band === b} onClick={() => setBand(b)} className="h-7 px-3 rounded-full border border-slate-700" style={{ background: band === b ? "#37373d" : "transparent" }}>{b}</button>)}
      {aps && <p className="text-slate-400 ml-2" id="ncfWifiSum"><b className="text-slate-200">{list.length}</b> access point{list.length === 1 ? "" : "s"} · {new Set(list.map(a => a.ssid)).size} network{new Set(list.map(a => a.ssid)).size === 1 ? "" : "s"}{at ? ` · scanned at ${at}` : ""}</p>}
      <span className="flex-1" /><input aria-label="Filter by name, BSSID or vendor" className={`${inp} w-56`} placeholder="Filter by name, BSSID or vendor" value={q} onChange={(e) => setQ(e.target.value)} />
      <button type="button" id="ncfWifiCsv" className={btn} disabled={!rows.length} onClick={csv}><Download className="w-3.5 h-3.5" />Save as CSV</button></div>
    {!all.length && !paste && <p className="text-slate-400">Press Scan now.</p>}
    {all.length > 0 && <N.NearTable rows={rows} total={all.length} picked={picked} setPicked={setPicked} makers={makers} colourOf={colourOf} now={now} lastScan={lastScan} />}
    {all.length > 0 && desk && all.every(s => !s.ap.bssid) && <p className="text-slate-500" id="ncfNearMacNote">macOS gives apps the BSSID only with Location permission, so BSSID and Vendor are empty here. Each row is one network name on one channel.</p>}
    {all.length > 0 && !desk && <p className="text-slate-500">Paste another scan to add to the history (the graph, Avg, Max and Min). The desktop app does this by itself every few seconds.</p>}
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
      {(bands.length ? bands : ["2.4 GHz", "5 GHz"]).map(b => { const use = W.channelUse(aps || [], b), max = Math.max(1, ...use.map(c => c.n));
        return <section key={b} className="rounded-xl p-3 border border-slate-700" style={{ background: P.panel }} data-chart={b}><h3 className="font-bold text-sm mb-2">{b} channels</h3>
          {use.length ? <><div className="flex items-end gap-1 h-24 border-b border-slate-600">{use.map(c => <div key={c.ch} className="flex-1 flex flex-col items-center justify-end h-full gap-0.5" title={`Channel ${c.ch}: ${c.n} access point${c.n === 1 ? "" : "s"}${c.best != null ? `, strongest ${c.best} dBm` : ""}`}><span className="text-[10px] text-slate-300">{c.n || ""}</span><span className="w-full rounded-t" data-ch={c.ch} data-n={c.n} style={{ height: `${(c.n / max) * 80}%`, background: b !== "2.4 GHz" || W.NON_OVERLAP.includes(c.ch) ? "#60A5FA" : "#F59E0B" }} /></div>)}</div>
            <div className="flex gap-1 mt-0.5">{use.map(c => <span key={c.ch} className="flex-1 text-center text-[10px] text-slate-400">{c.ch}</span>)}</div></> : <p className="text-slate-500">Nothing heard on {b}.</p>}
          {b === "2.4 GHz" && <p className="text-slate-500 mt-1.5">Blue: 1, 6 and 11 (they do not overlap). Orange: overlaps its neighbours.</p>}</section>; })}
      <section className="rounded-xl p-3 border space-y-1.5" style={{ background: "#2a2113", borderColor: "#92400E" }} id="ncfWifiFix"><h3 className="font-bold text-sm text-amber-300 flex items-center gap-2">What to fix<span className="flex-1" /><button type="button" id="ncfApprovedBtn" aria-expanded={showAppr} className="text-[11px] font-normal text-sky-300 underline" onClick={() => setShowAppr(x => !x)}>Approved access points{approved.trim() ? ` (${rog.approved} heard)` : ""}</button></h3>
        {showAppr && <div className="space-y-1"><textarea id="ncfApproved" aria-label="Approved access points" className="nc2-in w-full h-20 rounded p-2 mono text-[11px]" value={approved} onChange={(e) => saveAppr(e.target.value)} placeholder={"One per line: a BSSID (aa:bb:cc:dd:ee:ff), a prefix for all your access points (aa:bb:cc), or a network name"} />
          <p className="text-slate-400">Anything heard that isn't on this list is called out; your network name on a BSSID that isn't yours is a possible evil twin. Kept on this computer.</p></div>}
        {!aps ? <p className="text-slate-400">Scan first.</p> : tips.length ? tips.map((t, i) => <p key={i} className="text-slate-200 leading-relaxed">{t}</p>) : <p className="text-emerald-300">Nothing to fix from here.</p>}</section>
    </div>
  </div>;
}

// ---------- Floor heatmap ----------
// Its own tool tab: the same walk survey and access-point planning. A speed test taken at a point is kept in the
// Wi-Fi speed test's history too, as it was when the heatmap was a view of the Wi-Fi tool.
export function FloorHeatmap({ setNote }) {
  const addHist = (row) => { const o = kept(); keep({ ...o, hist: [row, ...(o.hist || [])].slice(0, 200) }); };
  const desk = !!wifiApi();
  return <div className="px-6 pb-6 space-y-3 text-xs" id="ncfHeatmap">
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-slate-400">Load a floor plan, then click where you stand. Each click becomes a reading, and the map colours by signal or speed.</span>
      <span className="flex-1" /><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${desk ? "bg-emerald-900 text-emerald-200" : "bg-amber-950 text-amber-300"}`} id="ncfHeatMode">{desk ? "Desktop app: scans the Wi-Fi at each click" : "Browser: paste a scan at each point (the desktop app scans by itself)"}</span></div>
    <Survey setNote={setNote} addHist={addHist} />
  </div>;
}
type Survey = W.Floor;
// The wall materials and antenna patterns you add are kept on this computer too, for the next project.
const LIB = "netconfig.wifi.library";
const readLib = (): { mats: Record<string, W.Material>; ants: Record<string, W.Antenna> } => { try { const j = JSON.parse(localStorage.getItem(LIB) || "{}") || {}; return { mats: j.mats || {}, ants: j.ants || {} }; } catch (e) { return { mats: {}, ants: {} }; } };
const writeLib = (mats, ants) => { try { localStorage.setItem(LIB, JSON.stringify({ mats, ants })); } catch (e) {} };
const newFloor = (n: number): Survey => ({ id: `f${Date.now().toString(36)}${n}`, name: `Floor ${n + 1}`, image: "", w: 0, h: 0, mPerPx: null, points: [], plan: { aps: [], walls: [] }, height: W.FLOOR_H, slab: "floor", dx: 0, dy: 0 });
const AZ = [0, 45, 90, 135, 180, 225, 270, 315], AZ_NAME = ["up", "up-right", "right", "down-right", "down", "down-left", "left", "up-left"];
const METRICS: [W.Metric, string][] = [["signal", "Signal"], ["second", "Second AP"], ["snr", "SNR"], ["fast", "5/6 GHz"], ["down", "Download"], ["up", "Upload"], ["ping", "Ping"], ["jitter", "Jitter"], ["overlap", "Overlap"], ["count", "Access points heard"], ["ble", "Bluetooth"], ["blecount", "Bluetooth devices"], ["pass", "Pass / fail"]];
const PLAN_METRICS: W.Metric[] = ["signal", "second", "overlap", "count", "pass"];
const CHANS = { "2.4 GHz": [1, 6, 11], "5 GHz": [36, 52, 100, 116, 132, 149], "6 GHz": [5, 21, 37, 53, 69, 85] };
function Survey({ setNote, addHist }) {
  // A project: its floors (lowest first), the floor shown, and the materials and antennas it uses.
  const [proj, setProj] = useState<W.Project>(() => { const l = readLib(); return { name: "Floor survey", floors: [newFloor(0)], cur: 0, mats: l.mats, ants: l.ants }; });
  const sv = proj.floors[proj.cur], setSv = (f: Survey | ((s: Survey) => Survey)) => setProj(p => ({ ...p, floors: p.floors.map((x, i) => i === p.cur ? (typeof f === "function" ? f(x) : f) : x) }));
  const mats = { ...W.MATERIALS, ...proj.mats }, ants = { ...W.ANTENNAS, ...proj.ants }, popts = { mats: proj.mats, ants: proj.ants, calib: proj.calib || null };
  const setLib = (m: Record<string, W.Material>, a: Record<string, W.Antenna>) => { setProj(p => ({ ...p, mats: m, ants: a })); writeLib(m, a); };
  const [others, setOthers] = useState(true), [antKind, setAntKind] = useState("omni"), [apAz, setApAz] = useState(0), antFile = useRef<HTMLInputElement>(null);
  const [newMat, setNewMat] = useState({ name: "", a: "", b: "", c: "" });
  const [zoneA, setZoneA] = useState<{ x: number; y: number } | null>(null), [zoneClients, setZoneClients] = useState("50"), [zoneName, setZoneName] = useState("");
  const [ssid, setSsid] = useState(""), [metric, setMetric] = useState<W.Metric>("signal"), [speed, setSpeed] = useState(false), [busy, setBusy] = useState(""), [pending, setPending] = useState<{ x: number; y: number; gps?: W.Point["gps"] } | null>(null);
  const [scaleStep, setScaleStep] = useState<{ x: number; y: number }[] | null>(null), [scaleM, setScaleM] = useState(""), [label, setLabel] = useState("");
  // Bluetooth at each point, the 3D view and GPS (23 Dec 2026).
  const [bleOn, setBleOn] = useState(false), [ble, setBle] = useState(""), [three, setThree] = useState(false), [fix, setFix] = useState<G.Fix | null>(null), [refAt, setRefAt] = useState<G.LatLon | null>(null);
  const geo = useMemo(() => G.fitGeo(sv.refs || []), [sv.refs]), bles = useMemo(() => bleSeen(sv.points), [sv.points]), heatOpts: HeatOpts = { mode: "survey", metric, ssid, ble, others: true, popts: {} };
  useEffect(() => { if (ble && !proj.floors.some(f => f.points.some(p => (p.ble || []).some(b => b.key === ble)))) setBle(""); }, [proj]);
  // Pass/fail: the requirement the readings (or the plan) are graded against.
  const [reqKey, setReqKey] = useState(""), req = reqKey ? W.REQS[reqKey] : undefined, graded = useMemo(() => req ? W.gradeAll(sv.points, req, ssid) : null, [sv.points, req, ssid]);
  // Planning: access points and walls placed on the plan; the map shows the predicted signal.
  const [mode, setMode] = useState<"survey" | "plan">("survey"), [tool, setTool] = useState<null | "ap" | "wall" | "zone">(null), [wallKind, setWallKind] = useState("drywall"), [apBand, setApBand] = useState<W.PlanAp["band"]>("5 GHz"), [apPower, setApPower] = useState(20), [wallA, setWallA] = useState<{ x: number; y: number } | null>(null);
  const plan = sv.plan || { aps: [], walls: [] }, setPlan = (f) => setSv(s => ({ ...s, plan: f(s.plan || { aps: [], walls: [] }) }));
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), imgFile = useRef<HTMLInputElement>(null), svFile = useRef<HTMLInputElement>(null);
  const ssids = useMemo(() => [...new Set(sv.points.flatMap(p => p.aps.map(a => a.ssid)).filter(Boolean))].sort(), [sv.points]);
  const loadImage = (f) => { if (!f) return; const r = new FileReader(); r.onload = () => { const im = new Image(); im.onload = () => setSv(s => ({ ...s, image: String(r.result), w: im.naturalWidth, h: im.naturalHeight, mPerPx: null, points: [], refs: [] })); im.src = String(r.result); }; r.readAsDataURL(f); };
  const pos = (e) => { const b = box.current!.getBoundingClientRect(); return { x: Math.round(((e.clientX - b.left) / b.width) * sv.w), y: Math.round(((e.clientY - b.top) / b.height) * sv.h) }; };
  const addPoint = async (at, aps, sp = {}) => { const p: W.Point = { id: `p${Date.now().toString(36)}`, x: at.x, y: at.y, at: new Date().toISOString(), label: label.trim() || `Point ${sv.points.length + 1}`, aps, ...sp };
    setSv(s => ({ ...s, points: [...s.points, p] })); setLabel("");
    if ((sp as any).down != null || (sp as any).up != null) { const best = aps.slice().sort((a, b) => b.dbm - a.dbm)[0]; addHist({ at: p.at, where: p.label, ssid: best ? best.ssid : "", bssid: best ? best.bssid : "", dbm: best ? best.dbm : null, ...sp }); } };
  const click = async (e) => { if (!sv.image || busy) return; const at = pos(e);
    if (refAt) { const n = [...(sv.refs || []), { ...refAt, ...at }], g = G.fitGeo(n); setRefAt(null);
      if (n.length > 1 && (!g || n.slice(0, -1).some(q => G.metresApart(q, refAt) < 5))) return setNote("That spot is too close to one already matched. Choose one further away.");
      setSv(s => ({ ...s, refs: n, ...(g ? { mPerPx: g.mPerPx } : {}) })); return setNote(g ? `The plan is matched to the ground from ${n.length} spots${g.err > 5 ? `, but they disagree by ${g.err} m. Start the match again if one was wrong` : ""}.` : "First spot matched. Now go to another corner, far from this one."); }
    if (scaleStep) { const n = [...scaleStep, at]; if (n.length < 2) return setScaleStep(n); setScaleStep(n); return; }
    if (mode === "plan") { if (!sv.mPerPx) return setNote("Set the scale first: the plan needs metres to work out the signal.");
      if (tool === "ap") { const used = plan.aps.filter(a => a.band === apBand).length, ch = CHANS[apBand][used % CHANS[apBand].length];
        setPlan(pl => ({ ...pl, aps: [...pl.aps, { id: `ap${Date.now().toString(36)}`, x: at.x, y: at.y, band: apBand, power: apPower, channel: ch, name: `AP ${proj.floors.reduce((n, f) => n + (f.plan ? f.plan.aps.length : 0), 0) + 1}`, antenna: antKind, azimuth: apAz }] })); return; }
      if (tool === "wall") { if (!wallA) return setWallA(at); setPlan(pl => ({ ...pl, walls: [...pl.walls, { id: `w${Date.now().toString(36)}`, a: wallA, b: at, kind: wallKind }] })); setWallA(null); return; }
      if (tool === "zone") { if (!zoneA) return setZoneA(at); const n = Math.max(1, parseInt(zoneClients, 10) || 1), k = (plan.zones || []).length + 1;
        setPlan(pl => ({ ...pl, zones: [...(pl.zones || []), { id: `z${Date.now().toString(36)}`, a: zoneA, b: at, name: zoneName.trim() || `Zone ${k}`, clients: n }] })); setZoneA(null); setZoneName(""); return; }
      return setNote("Choose Place access point or Draw wall first."); }
    if (!wifiApi()) { setPending(at); return; }
    await readAt(() => at); };
  // What is on the air here: the Wi-Fi, and Bluetooth when it is ticked. null when the Wi-Fi couldn't be read.
  const scanHere = async (): Promise<{ aps: W.Ap[]; ble?: W.Point["ble"] } | null> => { setBusy(bleOn ? "Scanning the Wi-Fi and Bluetooth here…" : "Scanning the Wi-Fi here…"); const A = wifiApi();
    const [r, b] = await Promise.all([readWifi(), bleOn && A && A.ble ? A.ble({ seconds: 4 }).catch(() => null) : null]);
    if (r.err && !r.aps.length) { setNote(r.err); return null; }
    if (bleOn && !(b && b.ok)) setNote(`${(b && b.message) || "The Bluetooth scan didn't run."} The Wi-Fi reading was kept.`);
    return { aps: r.aps, ...(b && b.ok ? { ble: readBleList(b.list) } : {}) }; };
  // place() is asked before and after the scan: someone walking has moved a few metres, so the middle is used.
  const readAt = async (place: () => { x: number; y: number; gps?: W.Point["gps"] } | null): Promise<boolean> => { const a = place(); if (!a) return false;
    try { const r = await scanHere(); if (!r) return false; const b = place() || a, at = { x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2) }, gps = a.gps && b.gps ? { lat: (a.gps.lat + b.gps.lat) / 2, lon: (a.gps.lon + b.gps.lon) / 2, acc: Math.max(a.gps.acc || 0, b.gps.acc || 0) } : a.gps;
      let sp = {}; if (speed) { setBusy("Running the speed test here…"); const s = await runSpeed(kept()); if (s.err) setNote(s.err); else sp = s; }
      await addPoint(at, r.aps, { ...(r.ble ? { ble: r.ble } : {}), ...(gps ? { gps } : {}), ...sp }); return true; } finally { setBusy(""); } };
  const readGps = async (where: () => (G.LatLon & { acc?: number }) | null) => { if (!geo) { setNote("Match the plan to the ground first."); return false; }
    const place = () => { const f = where(); return f ? { ...G.toPlan(geo, f), gps: { lat: f.lat, lon: f.lon, acc: f.acc } } : null; }, p = place(); if (!p) return false;
    if (p.x < 0 || p.y < 0 || p.x > sv.w || p.y > sv.h) { setNote("You are outside the map, so no reading was taken."); return false; }
    if (!wifiApi()) { setPending({ x: Math.round(p.x), y: Math.round(p.y), gps: p.gps }); return true; }
    return readAt(place); };
  const looseN = useRef(0);
  const readLoose = async (): Promise<W.Loose | null> => { if (!wifiApi()) { setNote("Readings by themselves need the NetConfig desktop app."); return null; } const t0 = Date.now();
    try { const r = await scanHere(); return r ? { id: `p${Date.now().toString(36)}${looseN.current++}`, at: new Date((t0 + Date.now()) / 2).toISOString(), label: `Walk ${new Date(t0).toLocaleTimeString("en-GB")}`, ...r } : null; } finally { setBusy(""); } };
  const saveKml = () => { const k = G.toKml(`${proj.name}${proj.floors.length > 1 ? ` ${sv.name}` : ""}`, sv.points, geo, metric, METRICS.find(m => m[0] === metric)![1], ssid, ble); saveBlob(`${proj.name || "Wi-Fi survey"} ${stamp()}.kml`, new Blob([k.text], { type: "application/vnd.google-earth.kml+xml" }), setNote); };
  const save3d = (c: HTMLCanvasElement) => c.toBlob(b => { if (b) saveBlob(`${proj.name || "Wi-Fi survey"} 3D ${stamp()}.png`, b, setNote); }, "image/png");
  const setScale = () => { const [a, b] = scaleStep || [], m = parseFloat(scaleM); if (!a || !b || !(m > 0)) return setNote("Click two points on the plan, then type the distance between them in metres.");
    const px = Math.hypot(a.x - b.x, a.y - b.y); if (px < 5) return setNote("Those two points are too close. Click two points further apart."); setSv(s => ({ ...s, mPerPx: m / px })); setScaleStep(null); setScaleM(""); setNote(`Scale set: ${m} m is ${Math.round(px)} pixels on the plan.`); };
  // Coverage of this floor at the requirement's signal (or −67 dBm), and a second access point for voice.
  const covMin = req && req.signal != null ? req.signal : -67, covSecond = req && req.second != null ? req.second : null;
  const cov = useMemo(() => mode !== "plan" || !sv.mPerPx ? null : W.coverage(proj.floors, proj.cur, covMin, { ...popts, others }, Math.max(0.5, Math.max(sv.w, sv.h) * sv.mPerPx / 60), covSecond), [proj, mode, others, covMin, covSecond]);
  const nameAll = (fl: W.Floor[]) => { let k = 0; return fl.map(f => ({ ...f, plan: f.plan ? { ...f.plan, aps: f.plan.aps.map(a => ({ ...a, name: a.name || `AP ${++k}` })) } : f.plan })); };
  const withChannels = (fl: W.Floor[]) => { const ch = W.planChannels(fl, popts); return fl.map(f => ({ ...f, plan: f.plan ? { ...f.plan, aps: f.plan.aps.map(a => ch[a.id] ? { ...a, channel: ch[a.id] } : a) } : f.plan })); };
  const autoPlace = () => { if (!sv.mPerPx) return setNote("Set the scale first.");
    const add = W.autoPlace(proj.floors, proj.cur, { ...popts, others, band: apBand, power: apPower, min: covMin, second: covSecond, goal: 95, antenna: "omni" });
    if (!add.length) return setNote(`This floor is already covered at ${covMin} dBm or better on ${apBand}.`);
    const n0 = proj.floors.reduce((n, f) => n + (f.plan ? f.plan.aps.length : 0), 0); add.forEach((a, i) => { a.name = `AP ${n0 + i + 1}`; });
    setProj(p => ({ ...p, floors: withChannels(nameAll(p.floors.map((f, i) => i === p.cur ? { ...f, plan: { ...(f.plan || { aps: [], walls: [] }), aps: [...(f.plan ? f.plan.aps : []), ...add] } } : f))) }));
    setNote(`${add.length} access point${add.length === 1 ? "" : "s"} added on ${apBand} for ${covMin} dBm or better${covSecond != null ? ` and a second at ${covSecond} dBm` : ""}, with channels planned. Move any of them by removing it and placing it again.`); };
  const planCh = () => { setProj(p => ({ ...p, floors: withChannels(p.floors) })); setNote("Channels planned: each access point takes the channel its neighbours are heard on least."); };
  const calibrate = () => { const c = W.calibrate(proj.floors, { mats: proj.mats, ants: proj.ants }, ssid); if (!c) return setNote("Calibration needs 3 or more walk-survey readings on a floor that also has its access points placed in Plan.");
    setProj(p => ({ ...p, calib: c })); setNote(`Calibrated from ${c.points} readings: n = ${c.n}, ${c.offset >= 0 ? "+" : ""}${c.offset} dB. The prediction was ${c.before} dB off on average, now ${c.rmse} dB.`); };
  const anyAps = plan.aps.length > 0 || (others && proj.floors.some((f, i) => i !== proj.cur && f.plan && f.plan.aps.length && f.mPerPx));
  // Access points of the other floors, shown faintly where they are above or below this one.
  const ghosts = useMemo(() => mode !== "plan" || !others ? [] : proj.floors.flatMap((f, i) => i === proj.cur || !f.plan ? [] : f.plan.aps.map(a => ({ a, f, at: W.onFloor(proj.floors, i, proj.cur, a) })).filter(g => g.at)), [proj, mode, others]);
  // Draws the heat over the plan, at a lower resolution, then smooths it.
  Object.assign(heatOpts, { mode, req, others, popts });
  useEffect(() => { const c = canvas.current; if (c && sv.w) paintHeat(c, proj, proj.cur, heatOpts); }, [proj, metric, ssid, ble, mode, req, others]);
  // Each access point at the reading where it was strongest.
  const apMarks = useMemo(() => { const best = new Map<string, { a: W.Ap; p: W.Point }>(); for (const p of sv.points) for (const a of p.aps) { if (ssid && a.ssid !== ssid) continue; const k = a.bssid || `${a.ssid}|${a.channel}`, b = best.get(k); if (!b || a.dbm > b.a.dbm) best.set(k, { a, p }); }
    return [...best.values()].filter(x => x.a.dbm >= -60); }, [sv.points, ssid]);
  const saveSurvey = () => saveBlob(`${proj.name || "Wi-Fi survey"} ${stamp()}.wifisurvey.json`, new Blob([JSON.stringify({ kind: "netconfig-wifi-survey", v: 2, name: proj.name, cur: proj.cur, floors: proj.floors, mats: proj.mats, ants: proj.ants, calib: proj.calib || null })], { type: "application/json" }), setNote);
  const openSurvey = (f) => { if (!f) return; f.text().then(t => { const pr = W.readProject(JSON.parse(t)); if (!pr) throw new Error(); const l = readLib(), m = { ...l.mats, ...pr.mats }, a = { ...l.ants, ...pr.ants };
    setProj({ ...pr, mats: m, ants: a }); writeLib(m, a); const n = pr.floors.reduce((k, x) => k + x.points.length, 0); setNote(`${f.name} is open: ${pr.floors.length > 1 ? `${pr.floors.length} floors, ` : ""}${n} readings.`); }).catch(() => setNote("That file isn't a NetConfig Wi-Fi survey.")); };
  // The plan, the heat and the numbered points as one picture (for the PDF).
  const picture = async () => { const im = new Image(); im.src = sv.image; await im.decode(); const c = document.createElement("canvas"), k = Math.min(1, 1600 / sv.w); c.width = Math.round(sv.w * k); c.height = Math.round(sv.h * k);
    const g = c.getContext("2d")!; g.drawImage(im, 0, 0, c.width, c.height); g.imageSmoothingEnabled = true; g.drawImage(canvas.current!, 0, 0, c.width, c.height);
    if (mode === "plan") { g.lineWidth = 4; for (const w of plan.walls) { g.strokeStyle = "#475569"; g.beginPath(); g.moveTo(w.a.x * k, w.a.y * k); g.lineTo(w.b.x * k, w.b.y * k); g.stroke(); }
      for (const a of plan.aps) { g.fillStyle = "#1E3A8A"; g.fillRect(a.x * k - 30, a.y * k - 9, 60, 18); g.fillStyle = "#fff"; g.font = "bold 10px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(`${a.name} ch${a.channel}`, a.x * k, a.y * k); } }
    if (mode !== "plan") sv.points.forEach((p, i) => { const x = p.x * k, y = p.y * k; g.fillStyle = "#0f172a"; g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); g.stroke(); g.fillStyle = "#fff"; g.font = "bold 11px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(i + 1), x, y); });
    return c; };
  const report = async () => { if (!sv.points.length && !(mode === "plan" && plan.aps.length)) return setNote("Take some readings first."); try {
    const w: any = window; if (!(w.jspdf && w.jspdf.jsPDF)) throw new Error("the PDF maker isn't loaded"); const c = await picture(), doc = new w.jspdf.jsPDF({ unit: "mm", format: "a4", orientation: c.width > c.height ? "landscape" : "portrait" });
    const pw = doc.internal.pageSize.getWidth(), ph = doc.internal.pageSize.getHeight(), M = 12;
    doc.setFontSize(16); doc.text(`${proj.name || "Wi-Fi survey"}${proj.floors.length > 1 ? ` · ${sv.name}` : ""}${mode === "plan" ? " (plan)" : ""}`, M, 16); doc.setFontSize(9); doc.text(mode === "plan" ? `Predicted ${METRICS.find(m => m[0] === metric)![1].toLowerCase()} · ${plan.aps.length} planned access points · ${plan.walls.length} walls · ${new Date().toLocaleString("en-GB")}` : `${METRICS.find(m => m[0] === metric)![1]}${(metric === "ble" || metric === "blecount") ? (metric === "ble" ? ` · ${ble ? (bles.find(x => x.b.key === ble) || { b: { name: ble } }).b.name : "the strongest device"}` : "") : ssid ? ` · ${ssid}` : " · all networks"} · ${sv.points.length} readings${graded ? ` · ${graded.passed} of ${graded.total} pass ${req!.name} (${graded.pct}%)` : ""} · ${new Date().toLocaleString("en-GB")}`, M, 22);
    const iw = pw - 2 * M, ih = Math.min(ph - 40, iw * c.height / c.width); doc.addImage(c.toDataURL("image/png"), "PNG", M, 26, ih * c.width / c.height, ih);
    doc.text(`${W.LEGEND[metric][0]}  →  ${W.LEGEND[metric][1]}  (red to green)`, M, 30 + ih);
    if (mode === "plan") { doc.addPage(); doc.setFontSize(12); doc.text("Install sheet", M, 16); doc.setFontSize(8); let yy = 22;
      if (cov) { doc.text(`Coverage on ${sv.name}: ${cov.pct}% at ${covMin} dBm or better${covSecond != null ? `, with a second access point at ${covSecond} dBm` : ""}.`, M, yy); yy += 5.5; }
      const cols = [0, 22, 38, 60, 78, 96, 114, 150], head = ["Access point", "Floor", "Position (m)", "Band", "Channel", "Power", "Antenna", "Mount and notes"];
      head.forEach((h, i) => doc.text(h, M + cols[i], yy)); yy += 2; doc.line(M, yy, pw - M, yy); yy += 4;
      proj.floors.forEach((f) => (f.plan ? f.plan.aps : []).forEach((a) => { if (yy > ph - 12) { doc.addPage(); yy = 16; } const an = W.antennaOf(a.antenna, proj.ants), mp = f.mPerPx || 0;
        [a.name, f.name, mp ? `${(a.x * mp).toFixed(1)}, ${(a.y * mp).toFixed(1)}` : "–", a.band, String(a.channel), `${a.power} dBm`, an.name, an.hpbw < 360 ? `wall or pole, pointing ${AZ_NAME[AZ.indexOf(a.azimuth || 0)] || `${a.azimuth}°`}` : "ceiling, centre of the room"].forEach((v, i) => doc.text(String(v), M + cols[i], yy, { maxWidth: (cols[i + 1] || pw - 2 * M) - cols[i] - 2 })); yy += 5.5; }));
      doc.text("Position: metres from the plan's top-left corner, right then down. Tick each access point when it is mounted and labelled.", M, yy + 2); yy += 8;
      const zs = proj.floors.flatMap(f => (f.plan && f.plan.zones || []).map(z => ({ f, z }))); if (zs.length) { doc.text("Capacity zones", M, yy); yy += 5; zs.forEach(({ f, z }) => { const r = W.zoneCheck(f, z); doc.text(`${f.name}   ${z.name}   ${z.clients} clients: needs ${r.need} access points, has ${r.has}${r.ok ? "" : "  (ADD MORE)"}`, M, yy); yy += 5.5; }); }
      if (proj.calib) { doc.text(`Calibrated from ${proj.calib.points} walk-survey readings: n = ${proj.calib.n}, offset ${proj.calib.offset} dB, average error ${proj.calib.rmse} dB.`, M, yy); yy += 5.5; }
      const used = [...new Set(proj.floors.flatMap(f => (f.plan ? f.plan.walls : []).map(w => w.kind).concat(proj.floors.length > 1 ? [f.slab || "floor"] : [])))];
      yy += 4; doc.text(`Model: indoor log-distance, n = ${proj.calib ? proj.calib.n : W.PATH_N}; walls and floors (dB at 2.4 / 5 / 6 GHz): ${used.map(k => { const m = W.materialOf(k, proj.mats); return `${m.name} ${m.db.join(" / ")}`; }).join(", ") || "none"}${proj.floors.length > 1 ? `; ${proj.floors.length} floors, ${others ? "access points on other floors included" : "this floor only"}` : ""}. Check with a walk survey after installing.`, M, yy, { maxWidth: pw - 2 * M });
      await saveBlob(`${proj.name || "Wi-Fi plan"} plan ${stamp()}.pdf`, doc.output("blob"), setNote); return; }
    if (graded) { doc.addPage(); doc.setFontSize(12); doc.text(`Pass / fail: ${req!.name}`, M, 16); doc.setFontSize(9);
      doc.text(`${graded.passed} of ${graded.total} points pass (${graded.pct}%). ${graded.passed === graded.total ? "PASS" : "FAIL"}`, M, 23);
      doc.setFontSize(8); doc.text(`Needs: ${[req!.signal != null && `signal ${req!.signal} dBm or better`, req!.second != null && `second access point ${req!.second} dBm`, req!.snr != null && `SNR ${req!.snr} dB`, req!.overlap != null && `at most ${req!.overlap} on the same channel`, req!.down != null && `download ${req!.down} Mbit/s`, req!.up != null && `upload ${req!.up} Mbit/s`, req!.ping != null && `ping ${req!.ping} ms or less`].filter(Boolean).join(", ")}`, M, 29, { maxWidth: pw - 2 * M });
      let gy = 38; sv.points.forEach((p, i) => { const r = graded.list[i]; if (gy > ph - 12) { doc.addPage(); gy = 16; } doc.text(`${i + 1}. ${p.label || ""}   ${r.pass ? "PASS" : "FAIL: " + r.fails.join("; ")}`, M, gy, { maxWidth: pw - 2 * M }); gy += 5.5; }); }
    doc.addPage(); doc.setFontSize(12); doc.text("Readings", M, 16); doc.setFontSize(8); let y = 24;
    sv.points.forEach((p, i) => { const best = p.aps.filter(a => !ssid || a.ssid === ssid).sort((a, b) => b.dbm - a.dbm)[0]; if (y > ph - 12) { doc.addPage(); y = 16; }
      doc.text(`${i + 1}. ${p.label || ""}   ${best ? `${best.ssid} ${best.dbm} dBm ch ${best.channel} (${best.band})` : "no signal"}${p.down != null ? `   down ${W.mbps(p.down)}` : ""}${p.up != null ? `   up ${W.mbps(p.up)}` : ""}${p.ping != null ? `   ping ${p.ping} ms` : ""}`, M, y); y += 5.5; });
    await saveBlob(`${proj.name || "Wi-Fi survey"} report ${stamp()}.pdf`, doc.output("blob"), setNote); } catch (e) { setNote(`The PDF couldn't be made${e && e.message ? `: ${e.message}` : "."}`); } };
  const csv = () => saveBlob(`${proj.name || "Wi-Fi survey"} ${stamp()}.csv`, new Blob([W.surveyCsv(sv.points)], { type: "text/csv" }), setNote);
  const desk3 = !!(wifiApi() && wifiApi().ble), me = fix && geo && mode === "survey" ? G.toPlan(geo, fix) : null;
  return <div className="flex flex-wrap gap-4 items-start" id="ncfSurvey">
    <aside className="w-[300px] shrink-0 space-y-3">
      <section className="rounded-xl p-3 border border-slate-700 space-y-2" style={{ background: P.panel }}><h3 className="font-bold text-sm">1. Floor plan</h3>
        <label className="block space-y-1"><span className="text-slate-400">Project name</span><input id="ncfSurveyName" className={`${inp} w-full`} value={proj.name} onChange={(e) => setProj(p => ({ ...p, name: e.target.value }))} /></label>
        <input ref={imgFile} type="file" accept="image/*" className="hidden" id="ncfSurveyImg" onChange={(e) => { loadImage(e.target.files && e.target.files[0]); e.target.value = ""; }} />
        <button type="button" className={`${btn} w-full justify-center`} onClick={() => imgFile.current!.click()}><Upload className="w-3.5 h-3.5" />Load floor plan image</button>
        <button type="button" id="ncfSurveyScale" className={`${btn} w-full justify-center`} disabled={!sv.image} title={sv.image ? undefined : "Load a floor plan image first"} onClick={() => { setScaleStep([]); setThree(false); setRefAt(null); }}><Ruler className="w-3.5 h-3.5" />{sv.mPerPx ? "Set the scale again" : "Set the scale"}</button>
        {scaleStep && <div className="space-y-1.5 rounded p-2 border border-sky-800" style={{ background: "#0c2d48" }} id="ncfSurveyScaleBox"><p className="text-sky-100">{scaleStep.length < 2 ? `Click ${scaleStep.length ? "the second" : "the first"} of two points on the plan.` : "Now type the distance between them."}</p>
          <div className="flex gap-1.5"><input aria-label="Distance in metres" id="ncfSurveyMetres" className={`${inp} w-24`} value={scaleM} placeholder="metres" onChange={(e) => setScaleM(e.target.value)} /><button type="button" className={btn} id="ncfSurveyScaleOk" onClick={setScale}>Set</button><button type="button" className={btn} onClick={() => setScaleStep(null)}>Cancel</button></div></div>}
        <p className="text-slate-500">{sv.mPerPx ? `Scale: 1 m = ${(1 / sv.mPerPx).toFixed(1)} pixels. The map colours up to ${reachM(sv)} m from each reading.` : "A PNG or JPG of the floor (a photo of the fire-escape plan works). Set the scale so the map colours only near your readings."}</p></section>
      <div className="flex gap-1" role="tablist" aria-label="Survey or plan">{[["survey", "Walk survey"], ["plan", "Plan access points"]].map(([k, l]) => <button key={k} type="button" role="tab" data-smode={k} aria-selected={mode === k} onClick={() => { setMode(k as any); setTool(null); setWallA(null); if (k === "plan" && !PLAN_METRICS.includes(metric)) setMetric("signal"); }} className="flex-1 h-8 rounded border border-slate-700" style={{ background: mode === k ? "#37373d" : "transparent" }}>{l}</button>)}</div>
      {mode === "plan" && <section className="rounded-xl p-3 border border-sky-800 space-y-2" style={{ background: "#0c2d48" }} id="ncfPlan"><h3 className="font-bold text-sm">Plan</h3>
        <p className="text-sky-100">Place access points and draw the walls; the map shows the signal they would give. {sv.mPerPx ? "" : "Set the scale first."}</p>
        <div className="flex flex-wrap gap-1.5"><button type="button" id="ncfPlanAp" aria-pressed={tool === "ap"} className={btn} style={{ background: tool === "ap" ? "#2563EB" : undefined }} onClick={() => { setTool(tool === "ap" ? null : "ap"); setWallA(null); }}>Place access point</button>
          <button type="button" id="ncfPlanWall" aria-pressed={tool === "wall"} className={btn} style={{ background: tool === "wall" ? "#2563EB" : undefined }} onClick={() => { setTool(tool === "wall" ? null : "wall"); setWallA(null); }}>Draw wall</button></div>
        {tool === "ap" && <div className="flex gap-1.5"><select aria-label="Access point band" className={inp} value={apBand} onChange={(e) => setApBand(e.target.value as any)}>{["2.4 GHz", "5 GHz", "6 GHz"].map(b => <option key={b}>{b}</option>)}</select>
          <select aria-label="Access point power" className={inp} value={apPower} onChange={(e) => setApPower(+e.target.value)}>{[14, 17, 20, 23].map(d => <option key={d} value={d}>{d} dBm</option>)}</select></div>}
        {tool === "ap" && <div className="flex flex-wrap gap-1.5"><select aria-label="Antenna" id="ncfPlanAnt" className={`${inp} flex-1`} value={antKind} onChange={(e) => setAntKind(e.target.value)}>{Object.entries(ants).map(([k, a]) => <option key={k} value={k}>{a.name}{a.gain ? ` (+${a.gain} dB)` : ""}</option>)}</select>
          {W.antennaOf(antKind, proj.ants).hpbw < 360 && <select aria-label="Antenna points" className={inp} value={apAz} onChange={(e) => setApAz(+e.target.value)}>{AZ.map((d, i) => <option key={d} value={d}>points {AZ_NAME[i]}</option>)}</select>}
          <input ref={antFile} type="file" accept=".msi,.pln,.ant,.txt" className="hidden" id="ncfPlanAntFile" onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (!f) return; f.text().then(t => { const a = W.parsePlanet(t, f.name.replace(/\.[^.]+$/, "")); if (!a) return setNote("That file isn't an antenna pattern (MSI Planet .msi, .pln or .ant with a HORIZONTAL table)."); const k = `ant${Date.now().toString(36)}`; setLib(proj.mats, { ...proj.ants, [k]: a }); setAntKind(k); setNote(`${a.name} is added: ${a.hpbw >= 360 ? "omni" : `${a.hpbw}° beam`}, ${a.gain >= 0 ? "+" : ""}${a.gain} dB over a built-in antenna.`); }); }} />
          <button type="button" className={btn} id="ncfPlanAntImport" onClick={() => antFile.current!.click()}>Import vendor pattern</button></div>}
        {tool === "wall" && <div className="flex flex-wrap items-center gap-1.5"><select aria-label="Wall material" className={`${inp} w-full min-w-0`} value={wallKind} onChange={(e) => setWallKind(e.target.value)}>{Object.entries(mats).map(([k, m]) => <option key={k} value={k}>{m.name} ({m.db.join("/")} dB)</option>)}</select><span className="text-sky-100">{wallA ? "Click the wall's other end." : "Click one end of the wall."}</span></div>}
        <div className="flex flex-wrap gap-1.5"><button type="button" id="ncfPlanZone" aria-pressed={tool === "zone"} className={btn} style={{ background: tool === "zone" ? "#2563EB" : undefined }} onClick={() => { setTool(tool === "zone" ? null : "zone"); setZoneA(null); setWallA(null); }}>Capacity zone</button>
          <button type="button" id="ncfPlanAuto" className={btn} disabled={!sv.mPerPx} onClick={autoPlace} title="Adds access points (band and power as chosen under Place access point) until 95% of the floor is covered">Auto-place</button>
          <button type="button" id="ncfPlanChannels" className={btn} disabled={!anyAps} onClick={planCh}>Plan channels</button></div>
        {tool === "zone" && <div className="flex flex-wrap items-center gap-1.5"><input aria-label="Zone name" placeholder="Ballroom" className={`${inp} flex-1 min-w-0`} value={zoneName} onChange={(e) => setZoneName(e.target.value)} /><input aria-label="Clients in the zone" type="number" min="1" className={`${inp} w-16`} value={zoneClients} onChange={(e) => setZoneClients(e.target.value)} /><span className="text-sky-100">clients · {zoneA ? "click the opposite corner" : "click one corner"}</span></div>}
        {cov && <p id="ncfPlanCoverage" className="font-semibold" style={{ color: cov.pct >= 95 ? "#10B981" : cov.pct >= 80 ? "#F59E0B" : "#F87171" }}>Coverage: {cov.pct}% of {sv.name} at {covMin} dBm or better{covSecond != null ? ` (second AP ${covSecond} dBm)` : ""}</p>}
        <div className="flex flex-wrap items-center gap-1.5" id="ncfCalib"><button type="button" id="ncfCalibrate" className={btn} onClick={calibrate}>Calibrate from walk survey</button>
          {proj.calib && <><span className="text-sky-100" id="ncfCalibText">n = {proj.calib.n}, {proj.calib.offset >= 0 ? "+" : ""}{proj.calib.offset} dB · error {proj.calib.before} → {proj.calib.rmse} dB</span><button type="button" className="text-red-300" aria-label="Stop using the calibration" onClick={() => setProj(p => ({ ...p, calib: null }))}>✕</button></>}</div>
        <div className="space-y-1 max-h-40 overflow-y-auto" id="ncfPlanList">{plan.aps.map(a => <div key={a.id} data-planap={a.name} className="flex flex-wrap items-center gap-1.5 pb-1 border-b border-sky-900"><span className="w-full truncate">{a.name} · {a.band} ch {a.channel} · {a.power} dBm</span>
          <select aria-label={`${a.name} antenna`} className={`${inp} h-6 flex-1 min-w-0`} value={a.antenna || "omni"} onChange={(e) => setPlan(pl => ({ ...pl, aps: pl.aps.map(x => x.id === a.id ? { ...x, antenna: e.target.value } : x) }))}>{Object.entries(ants).map(([k, t]) => <option key={k} value={k}>{t.name}</option>)}</select>
          {W.antennaOf(a.antenna, proj.ants).hpbw < 360 && <select aria-label={`${a.name} points`} className={`${inp} h-6 w-20`} value={a.azimuth || 0} onChange={(e) => setPlan(pl => ({ ...pl, aps: pl.aps.map(x => x.id === a.id ? { ...x, azimuth: +e.target.value } : x) }))}>{AZ.map((d, i) => <option key={d} value={d}>{AZ_NAME[i]}</option>)}</select>}
          <button type="button" aria-label={`Remove ${a.name}`} className="text-red-300" onClick={() => setPlan(pl => ({ ...pl, aps: pl.aps.filter(x => x.id !== a.id) }))}>✕</button></div>)}</div>
        <div className="flex gap-1.5"><span className="text-slate-300 flex-1">{plan.walls.length} wall{plan.walls.length === 1 ? "" : "s"}</span><button type="button" className={btn} disabled={!plan.walls.length} onClick={() => setPlan(pl => ({ ...pl, walls: pl.walls.slice(0, -1) }))}>Undo last wall</button></div>
        {(plan.zones || []).length > 0 && <div className="space-y-1" id="ncfZoneList">{(plan.zones || []).map(z => { const r = W.zoneCheck(sv, z); return <div key={z.id} className="flex items-center gap-1.5"><span className="flex-1 truncate" style={{ color: r.ok ? "#6EE7B7" : "#FCA5A5" }}>{z.name}: {z.clients} clients, needs {r.need}, has {r.has}</span><button type="button" aria-label={`Remove ${z.name}`} className="text-red-300" onClick={() => setPlan(pl => ({ ...pl, zones: (pl.zones || []).filter(x => x.id !== z.id) }))}>✕</button></div>; })}</div>}
        {proj.floors.length > 1 && <label className="flex items-center gap-1.5 text-sky-100"><input type="checkbox" id="ncfPlanOthers" checked={others} onChange={(e) => setOthers(e.target.checked)} />Include access points on the other floors</label>}
        <details id="ncfMaterials"><summary className="cursor-pointer text-sky-100">Wall materials (dB at 2.4 / 5 / 6 GHz)</summary>
          <table className="w-full text-[11px] mt-1"><tbody>{Object.entries(mats).map(([k, m]) => <tr key={k} data-material={k} className="border-t border-sky-900"><td className="py-0.5">{m.name}</td>{m.db.map((d, i) => <td key={i} className="text-right mono w-9">{m.custom ? <input aria-label={`${m.name} ${["2.4", "5", "6"][i]} GHz`} type="number" className="nc2-in w-9 rounded text-right" value={d} onChange={(e) => setLib({ ...proj.mats, [k]: { ...m, db: m.db.map((x, j) => j === i ? +e.target.value || 0 : x) as [number, number, number] } }, proj.ants)} /> : d}</td>)}
            <td className="w-5 text-right">{m.custom && <button type="button" aria-label={`Remove ${m.name}`} className="text-red-300" onClick={() => { const n = { ...proj.mats }; delete n[k]; setLib(n, proj.ants); }}>✕</button>}</td></tr>)}</tbody></table>
          <div className="flex gap-1 mt-1.5" id="ncfMatAdd"><input aria-label="New material name" placeholder="Your material" className={`${inp} flex-1 min-w-0`} value={newMat.name} onChange={(e) => setNewMat({ ...newMat, name: e.target.value })} />
            {(["a", "b", "c"] as const).map((f, i) => <input key={f} aria-label={`New material ${["2.4", "5", "6"][i]} GHz dB`} placeholder={["2.4", "5", "6"][i]} type="number" className={`${inp} w-11 px-1`} value={newMat[f]} onChange={(e) => setNewMat({ ...newMat, [f]: e.target.value })} />)}
            <button type="button" className={btn} disabled={!newMat.name.trim() || newMat.b === ""} onClick={() => { const b5 = +newMat.b || 0, k = `m${Date.now().toString(36)}`; setLib({ ...proj.mats, [k]: { name: newMat.name.trim(), db: [newMat.a === "" ? Math.round(b5 * 0.7) : +newMat.a, b5, newMat.c === "" ? Math.round(b5 * 1.15) : +newMat.c], custom: true } }, proj.ants); setWallKind(k); setNewMat({ name: "", a: "", b: "", c: "" }); }}>Add</button></div>
          <p className="text-slate-400 mt-1">Typical values; measure one wall in your building (signal on each side) to set your own. Saved with the project and on this computer.</p></details></section>}
      <section className="rounded-xl p-3 border border-slate-700 space-y-2" style={{ background: P.panel }}><h3 className="font-bold text-sm">2. What the map shows</h3>
        <label className="block space-y-1"><span className="text-slate-400">Network</span><select id="ncfSurveySsid" className={`${inp} w-full`} value={ssid} onChange={(e) => setSsid(e.target.value)}><option value="">All networks (the strongest)</option>{ssids.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
        <label className="block space-y-1"><span className="text-slate-400">Pass / fail against</span><select id="ncfSurveyReq" aria-label="Requirement" className={`${inp} w-full`} value={reqKey} onChange={(e) => setReqKey(e.target.value)}><option value="">No grading</option>{Object.entries(W.REQS).map(([k, r]) => <option key={k} value={k}>{r.name}</option>)}</select></label>
        {graded && mode === "survey" && <p id="ncfSurveyGrade" className="font-semibold" style={{ color: graded.passed === graded.total ? "#10B981" : "#F87171" }}>{graded.total ? `${graded.passed} of ${graded.total} points pass (${graded.pct}%): ${graded.passed === graded.total ? "PASS" : "FAIL"}` : "No readings to grade yet."}</p>}
        <div className="flex flex-wrap gap-1.5">{METRICS.filter(([k]) => mode === "survey" ? !(k === "ble" || k === "blecount") || bles.length > 0 || bleOn || metric === k : PLAN_METRICS.includes(k)).map(([k, l]) => <button key={k} type="button" data-metric={k} aria-pressed={metric === k} onClick={() => { setMetric(k); if (k === "pass" && !reqKey) setReqKey("voice"); }} className="h-7 px-2.5 rounded-full border border-slate-700" style={{ background: metric === k ? "#37373d" : "transparent" }}>{l}</button>)}</div>
        {mode === "survey" && metric === "ble" && <label className="block space-y-1"><span className="text-slate-400">Bluetooth device</span><select id="ncfSurveyBle" className={`${inp} w-full`} value={ble} onChange={(e) => setBle(e.target.value)}><option value="">All devices (the strongest)</option>{bles.map(({ b, n }) => <option key={b.key} value={b.key}>{b.name}{b.kind && !b.name.startsWith(b.kind) ? ` · ${b.kind}` : ""} · {n} of {sv.points.length} readings</option>)}</select>
          <span className="block text-slate-500">Beacons, sensors and locks keep their identity. Phones and watches change theirs, so they show up as new devices.</span></label>}</section>
      <section className="rounded-xl p-3 border border-slate-700 space-y-1.5" style={{ background: P.panel }}><h3 className="font-bold text-sm">3. Readings ({sv.points.length})</h3>
        <label className="block space-y-1"><span className="text-slate-400">Name the next point (optional)</span><input id="ncfSurveyLabel" className={`${inp} w-full`} placeholder="Room 305" value={label} onChange={(e) => setLabel(e.target.value)} /></label>
        <label className="flex items-center gap-1.5 text-slate-300"><input type="checkbox" id="ncfSurveySpeed" checked={speed} onChange={(e) => setSpeed(e.target.checked)} />Run a speed test at each point</label>
        {desk3 && <label className="flex items-center gap-1.5 text-slate-300"><input type="checkbox" id="ncfSurveyBleOn" checked={bleOn} onChange={(e) => setBleOn(e.target.checked)} />Scan Bluetooth at each point too</label>}
        <div className="max-h-56 overflow-y-auto space-y-1" id="ncfSurveyList">{sv.points.map((p, i) => { const v = W.valueAt(p, "signal", ssid); return <div key={p.id} className="grid grid-cols-[22px_1fr_auto] gap-1.5 items-center" data-point={i + 1}>
          <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-900 text-[10px] font-bold grid place-items-center">{i + 1}</span><span className="truncate text-slate-300">{p.label}</span>
          <span className="mono" style={{ color: v == null ? "#94A3B8" : sigCol(v) }}>{v == null ? "–" : `${v} dBm`}{p.down != null ? ` · ${W.mbps(p.down)}` : ""}{p.ble ? ` · ${p.ble.length} BT` : ""}{graded ? <b data-grade={graded.list[i].pass ? "pass" : "fail"} title={graded.list[i].fails.join("; ")} style={{ color: graded.list[i].pass ? "#10B981" : "#F87171" }}>{graded.list[i].pass ? " ✓" : " ✗"}</b> : null}</span></div>; })}</div></section>
      <div style={{ display: mode === "survey" ? undefined : "none" }}><SurveyGps sv={sv} setSv={setSv as any} api={wifiApi()} busy={!!busy || mode !== "survey"} setNote={setNote} geo={geo} onFix={setFix} pickRef={(x) => { setRefAt(x); if (x) { setThree(false); setScaleStep(null); } }} picking={!!refAt} read={readGps} readLoose={readLoose} saveKml={saveKml} /></div>
    </aside>
    <div className="flex-1 min-w-[480px] space-y-2">
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg px-2 py-1.5 border border-slate-700" style={{ background: P.panel }} id="ncfFloors"><span className="font-bold mr-1">Floors</span>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Floors">{proj.floors.map((f, i) => <button key={f.id} type="button" role="tab" data-floor={i} aria-selected={i === proj.cur} onClick={() => { setProj(p => ({ ...p, cur: i })); setPending(null); setWallA(null); setScaleStep(null); setRefAt(null); }} className="h-7 px-2.5 rounded border border-slate-700" style={{ background: i === proj.cur ? "#37373d" : "transparent" }}>{f.name || `Floor ${i + 1}`}</button>)}</div>
        <button type="button" id="ncfFloorAdd" className={btn} onClick={() => setProj(p => ({ ...p, floors: [...p.floors, newFloor(p.floors.length)], cur: p.floors.length }))}>+ Add floor</button>
        <details className="relative" id="ncfFloorSet"><summary className="cursor-pointer text-slate-300 px-2">This floor…</summary>
          <div className="absolute z-20 mt-1 w-[320px] rounded-lg p-2.5 border border-slate-600 space-y-1.5 shadow-xl" style={{ background: P.panel }}>
          <label className="block space-y-0.5"><span className="text-slate-400">Name</span><input id="ncfFloorName" className={`${inp} w-full`} value={sv.name} onChange={(e) => setSv(s => ({ ...s, name: e.target.value }))} /></label>
          <div className="grid grid-cols-2 gap-1.5"><label className="space-y-0.5"><span className="text-slate-400">Floor to floor (m)</span><input id="ncfFloorHeight" type="number" min="2" max="10" step="0.1" className={`${inp} w-full`} value={sv.height || W.FLOOR_H} onChange={(e) => setSv(s => ({ ...s, height: Math.max(1, +e.target.value || W.FLOOR_H) }))} /></label>
            <label className="space-y-0.5"><span className="text-slate-400">Floor under it</span><select id="ncfFloorSlab" className={`${inp} w-full`} value={sv.slab || "floor"} onChange={(e) => setSv(s => ({ ...s, slab: e.target.value }))}>{Object.entries(mats).map(([k, m]) => <option key={k} value={k}>{m.name} ({m.db.join("/")} dB)</option>)}</select></label></div>
          <p className="text-slate-500">Plans line up at their top-left corner. If this one is cropped differently, move it (metres):</p>
          <div className="flex gap-1.5"><input aria-label="Move right (m)" type="number" step="0.5" className={`${inp} w-20`} value={sv.dx || 0} onChange={(e) => setSv(s => ({ ...s, dx: +e.target.value || 0 }))} /><input aria-label="Move down (m)" type="number" step="0.5" className={`${inp} w-20`} value={sv.dy || 0} onChange={(e) => setSv(s => ({ ...s, dy: +e.target.value || 0 }))} /><span className="text-slate-500 self-center">right, down</span></div>
          {proj.floors.length > 1 && <button type="button" id="ncfFloorRemove" className={btn} onClick={() => { if (!confirm(`Remove ${sv.name}, with its readings and access points?`)) return; setProj(p => ({ ...p, floors: p.floors.filter((_, i) => i !== p.cur), cur: Math.max(0, p.cur - 1) })); }}>Remove this floor</button>}</div></details>
        <span className="text-slate-500">{proj.floors.length > 1 ? "Lowest floor first. Access points on other floors reach this one through the floors between." : "Add a floor for a building with several; each has its own plan."}</span></div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1" role="tablist" aria-label="Map or 3D">{[["map", "Map"], ["3d", "3D"]].map(([k, l]) => <button key={k} type="button" role="tab" data-mapview={k} aria-selected={three === (k === "3d")} onClick={() => setThree(k === "3d")} className="h-8 px-3 rounded border border-slate-700" style={{ background: three === (k === "3d") ? "#37373d" : "transparent" }}>{l}</button>)}</div>
        <span className="px-3 py-1.5 rounded text-sky-100" style={{ background: "#0c2d48" }} id="ncfSurveyHint">{busy || (three ? "All floors in 3D. Go back to Map to add readings or access points." : !sv.image ? "Load a floor plan to start." : refAt ? "Matching to GPS: click the spot you mean." : scaleStep ? "Setting the scale: click two points." : mode === "plan" ? (tool === "ap" ? "Click where an access point goes." : tool === "wall" ? "Click both ends of a wall." : tool === "zone" ? "Click two opposite corners of the zone." : "Plan: choose Place access point or Draw wall.") : wifiApi() ? "Click where you are standing. NetConfig scans the Wi-Fi there and adds the point." : "Click where you are standing, then paste a scan from that spot.")}</span>
        <span className="flex-1" />
        <button type="button" className={btn} id="ncfSurveyUndo" disabled={!sv.points.length} title={sv.points.length ? undefined : "No reading on the map yet"} onClick={() => setSv(s => ({ ...s, points: s.points.slice(0, -1) }))}><Undo2 className="w-3.5 h-3.5" />Undo last point</button>
        <input ref={svFile} type="file" accept=".json,application/json" className="hidden" id="ncfSurveyOpenFile" onChange={(e) => { openSurvey(e.target.files && e.target.files[0]); e.target.value = ""; }} />
        <button type="button" className={btn} id="ncfSurveyOpen" onClick={() => svFile.current!.click()}><FolderOpen className="w-3.5 h-3.5" />Open survey</button>
        <button type="button" className={btn} id="ncfSurveySave" disabled={!sv.image && !(sv.loose || []).length} title={!sv.image && !(sv.loose || []).length ? "Load a floor plan image first" : undefined} onClick={saveSurvey}><Download className="w-3.5 h-3.5" />Save survey</button>
        <button type="button" className={btn} id="ncfSurveyCsv" disabled={!sv.points.length} title={sv.points.length ? undefined : "No reading on the map yet"} onClick={csv}><Download className="w-3.5 h-3.5" />CSV</button>
        <button type="button" className={go} id="ncfSurveyPdf" disabled={!sv.points.length && !(mode === "plan" && plan.aps.length)} title={!sv.points.length && !(mode === "plan" && plan.aps.length) ? "Click the map where you stand to add a reading first" : undefined} onClick={report}><FileText className="w-3.5 h-3.5" />Save report (PDF)</button></div>
      {pending && <div id="ncfSurveyPending"><PasteBox id="ncfSurveyBox" cmds={SCAN_CMDS} setNote={setNote} label="Add this point" onRead={(t) => { const l = W.parseWifi(t); if (!l.length) return setNote(W.needsLocation(t) ? LOCATION : "No Wi-Fi networks were found in that text."); addPoint(pending, l, pending.gps ? { gps: pending.gps } : {}); setPending(null); }}>
        <button type="button" className={btn} onClick={() => setPending(null)}>Cancel this point</button></PasteBox></div>}
      {three && <Survey3D proj={proj} heat={heatOpts} save={save3d} />}
      {sv.image ? <div className="relative rounded border border-slate-700 overflow-hidden select-none" style={{ display: three ? "none" : undefined, background: "#F1F5F9", cursor: busy ? "progress" : "crosshair" }}>
        <div ref={box} className="relative" onClick={click} id="ncfSurveyMap" style={{ aspectRatio: `${sv.w} / ${sv.h}` }}>
          <img src={sv.image} alt="Floor plan" className="absolute inset-0 w-full h-full" draggable={false} />
          <canvas ref={canvas} className="absolute inset-0 w-full h-full" style={{ imageRendering: "auto", filter: "blur(6px)" }} aria-hidden="true" />
          {mode === "survey" && apMarks.map(({ a, p }) => <span key={`${a.bssid}|${a.ssid}`} className="absolute px-1.5 rounded text-[10px] font-bold text-white -translate-x-1/2 -translate-y-[160%] pointer-events-none" style={{ left: `${(p.x / sv.w) * 100}%`, top: `${(p.y / sv.h) * 100}%`, background: "#1E3A8A" }} title={`${a.ssid} ${a.bssid}`}>AP {a.ssid.slice(0, 10)}</span>)}
          {mode === "plan" && <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox={`0 0 ${sv.w} ${sv.h}`} preserveAspectRatio="none">{plan.walls.map(w => <line key={w.id} data-wall={w.kind} x1={w.a.x} y1={w.a.y} x2={w.b.x} y2={w.b.y} stroke={w.kind === "concrete" || w.kind === "metal" ? "#111827" : "#475569"} strokeWidth={Math.max(3, sv.w / 250)} />)}
            {wallA && <circle cx={wallA.x} cy={wallA.y} r={Math.max(4, sv.w / 200)} fill="#0EA5E9" />}
            {zoneA && <circle cx={zoneA.x} cy={zoneA.y} r={Math.max(4, sv.w / 200)} fill="#A855F7" />}
            {(plan.zones || []).map(z => { const r = W.zoneCheck(sv, z), x = Math.min(z.a.x, z.b.x), y = Math.min(z.a.y, z.b.y); return <g key={z.id} data-zone={z.name} data-zoneok={r.ok ? "yes" : "no"}><rect x={x} y={y} width={Math.abs(z.a.x - z.b.x)} height={Math.abs(z.a.y - z.b.y)} fill={r.ok ? "rgba(16,185,129,0.12)" : "rgba(239,68,68,0.15)"} stroke={r.ok ? "#10B981" : "#EF4444"} strokeWidth={Math.max(2, sv.w / 400)} strokeDasharray="8 5" />
              <text x={x + 6} y={y + Math.max(14, sv.h / 35)} fontSize={Math.max(12, sv.h / 40)} fontWeight="bold" fill={r.ok ? "#047857" : "#B91C1C"}>{z.name}: {z.clients} clients, {r.has} of {r.need} APs</text></g>; })}
            {plan.aps.filter(a => W.antennaOf(a.antenna, proj.ants).hpbw < 360).map(a => { const L = Math.max(sv.w, sv.h) / 18, r = ((a.azimuth || 0) * Math.PI) / 180; return <line key={a.id} data-aim={a.name} x1={a.x} y1={a.y} x2={a.x + L * Math.sin(r)} y2={a.y - L * Math.cos(r)} stroke="#2563EB" strokeWidth={Math.max(3, sv.w / 300)} strokeDasharray="6 4" />; })}</svg>}
          {ghosts.map(({ a, f, at }) => <span key={`g${a.id}`} data-ghost={a.name} className="absolute px-1.5 rounded text-[10px] font-bold text-white -translate-x-1/2 -translate-y-1/2 pointer-events-none opacity-60 border border-dashed border-white" style={{ left: `${(at!.x / sv.w) * 100}%`, top: `${(at!.y / sv.h) * 100}%`, background: "#475569" }} title={`${a.name} on ${f.name}`}>{a.name} · {f.name}</span>)}
          {mode === "plan" && plan.aps.map(a => <span key={a.id} data-planmark={a.name} className="absolute px-1.5 rounded text-[10px] font-bold text-white -translate-x-1/2 -translate-y-1/2 pointer-events-none" style={{ left: `${(a.x / sv.w) * 100}%`, top: `${(a.y / sv.h) * 100}%`, background: "#1E3A8A" }}>{a.name} ch{a.channel}</span>)}
          {mode === "survey" && sv.points.map((p, i) => <span key={p.id} data-dot={i + 1} title={`${p.label}`} className="absolute w-6 h-6 -ml-3 -mt-3 rounded-full grid place-items-center text-[11px] font-bold text-white border-2 border-white pointer-events-none" style={{ left: `${(p.x / sv.w) * 100}%`, top: `${(p.y / sv.h) * 100}%`, background: "#0f172a" }}>{i + 1}</span>)}
          {me && <span id="ncfGpsMe" title={`You are here, ±${fix!.acc} m`} className="absolute w-4 h-4 -ml-2 -mt-2 rounded-full border-2 border-white pointer-events-none" style={{ left: `${(me.x / sv.w) * 100}%`, top: `${(me.y / sv.h) * 100}%`, background: "#2563EB", boxShadow: "0 0 0 6px rgba(37,99,235,0.25)" }} />}
          {scaleStep && scaleStep.map((p, i) => <span key={i} className="absolute w-3 h-3 -ml-1.5 -mt-1.5 rounded-full bg-sky-500 border-2 border-white pointer-events-none" style={{ left: `${(p.x / sv.w) * 100}%`, top: `${(p.y / sv.h) * 100}%` }} />)}
        </div></div> : !three && <div className="rounded border border-dashed border-slate-600 h-80 grid place-items-center text-slate-400">No floor plan yet. Load floor plan image, or Open survey.</div>}
      <div className="flex flex-wrap items-center gap-2 text-slate-400"><span id="ncfSurveyLegendL">{W.LEGEND[metric][0]}</span><span className="w-64 h-3 rounded-full" style={{ background: "linear-gradient(90deg,#EF4444,#F59E0B,#84CC16,#10B981)" }} /><span>{W.LEGEND[metric][1]}</span>
        <span className="flex-1" /><span>AP = an access point, placed at the reading where it was strongest.</span></div>
    </div>
  </div>;
}

// ---------- Roaming history and packet capture ----------
// Watches the access point this computer is joined to while you walk: every roam (another access point), every drop
// (no Wi-Fi) and how long it took, with the signal over time. A capture saves the packets as a file for Wireshark.
function Roaming({ setNote }) {
  const A = wifiApi(), [on, setOn] = useState(false), [samples, setSamples] = useState<W.Sample[]>([]), timer = useRef<any>(null), busy = useRef(false);
  const [capOn, setCapOn] = useState<null | { file: string; at: number }>(null), [iface, setIface] = useState(""), [monitor, setMonitor] = useState(false), [capDone, setCapDone] = useState<any>(null), [, tick] = useState(0);
  const poll = async () => { if (busy.current || !A || !A.link) return; busy.current = true; try { const r = await A.link(); const link = r && r.ok ? W.parseLink(r.text) : null; setSamples(x => [...x, { t: Date.now(), link }].slice(-5000)); } finally { busy.current = false; } };
  const start = () => { if (!A || !A.link) return setNote("Roaming history needs the NetConfig desktop app."); setOn(true); poll(); timer.current = setInterval(poll, /Mac/i.test(navigator.userAgent) ? 6000 : 2000); };
  const stop = () => { setOn(false); clearInterval(timer.current); };
  useEffect(() => () => clearInterval(timer.current), []);
  useEffect(() => { if (!capOn) return; const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, [capOn]);
  const ev = useMemo(() => W.roamEvents(samples), [samples]), cur = samples.length ? samples[samples.length - 1].link : null;
  const fmtT = (t) => new Date(t).toLocaleTimeString("en-GB"), apName = (l) => l ? `${l.bssid || l.ssid} · ch ${l.channel}${l.dbm != null ? ` · ${l.dbm} dBm` : ""}` : "–";
  const pts = samples.filter(x => x.link && x.link.dbm != null), t0 = samples.length ? samples[0].t : 0, t1 = samples.length ? samples[samples.length - 1].t : 1;
  const C = A && A.capture;
  const capStart = async () => { if (!C) return setNote("Packet capture needs the NetConfig desktop app."); setCapDone(null); const r = await C.start({ iface, monitor }); if (!r || !r.ok) return setNote((r && r.message) || "The capture didn't start."); setCapOn({ file: r.file, at: Date.now() }); };
  const capStop = async () => { const r = await C.stop(); setCapOn(null); if (!r || !r.ok) return setNote((r && r.message) || "The capture couldn't be saved."); setCapDone(r); setNote(`The capture is saved: ${r.file}. Open it with Wireshark.`); };
  return <div className="space-y-3" id="ncfRoam">
    <section className="rounded-xl p-3 border border-slate-700 space-y-2" style={{ background: P.panel }}>
      <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-sm">Roaming history</h3>
        {!on ? <button type="button" id="ncfRoamStart" className={go} onClick={start}><Play className="w-3.5 h-3.5" />Start watching</button> : <button type="button" id="ncfRoamStop" className={btn} onClick={stop}>Stop</button>}
        <button type="button" className={btn} disabled={!samples.length} onClick={() => saveBlob(`Wi-Fi roaming ${stamp()}.csv`, new Blob([W.roamCsv(samples)], { type: "text/csv" }), setNote)}><Download className="w-3.5 h-3.5" />CSV</button>
        <button type="button" className={btn} disabled={!samples.length || on} onClick={() => setSamples([])}>Clear</button>
        <span className="text-slate-400" id="ncfRoamNow">{on ? (cur ? `Joined to ${cur.ssid}: ${apName(cur)}${cur.rate ? ` · ${cur.rate} Mbit/s` : ""}` : "No Wi-Fi link right now") : "Walk the building with the laptop; NetConfig notes every change of access point."}</span></div>
      {pts.length > 1 && <svg viewBox="0 0 600 80" className="w-full h-20 rounded" style={{ background: P.bg }} id="ncfRoamChart" aria-label="Signal over time">
        <polyline fill="none" stroke="#38BDF8" strokeWidth="1.5" points={pts.map(x => `${(600 * (x.t - t0)) / Math.max(1, t1 - t0)},${80 - ((x.link!.dbm! + 95) / 60) * 80}`).join(" ")} />
        {ev.map((e, i) => <line key={i} x1={(600 * (e.t - t0)) / Math.max(1, t1 - t0)} x2={(600 * (e.t - t0)) / Math.max(1, t1 - t0)} y1="0" y2="80" stroke={e.kind === "roam" ? "#FBBF24" : "#EF4444"} strokeDasharray="3 2" />)}</svg>}
      <p className="text-slate-400">{samples.length} readings · {ev.filter(e => e.kind === "roam").length} roams · {ev.filter(e => e.kind === "drop").length} drops{ev.length ? ` · longest gap ${(Math.max(...ev.map(e => e.gapMs)) / 1000).toFixed(1)} s` : ""}</p>
      <table className="w-full mono text-[11px]" id="ncfRoamTable"><thead><tr className="text-left text-slate-400"><th>When</th><th>What</th><th>From</th><th>To</th><th>Gap</th></tr></thead>
        <tbody>{ev.slice().reverse().map((e, i) => <tr key={i} data-roam={e.kind} className="border-t border-slate-700"><td>{fmtT(e.t)}</td><td style={{ color: e.kind === "roam" ? "#FBBF24" : "#F87171" }}>{e.kind === "roam" ? "Roamed" : "Dropped"}</td><td>{apName(e.from)}</td><td>{apName(e.to)}</td><td>{e.gapMs ? `${(e.gapMs / 1000).toFixed(1)} s` : "none"}</td></tr>)}</tbody></table>
      {!ev.length && <p className="text-slate-500">No roams yet.</p>}</section>
    <section className="rounded-xl p-3 border border-slate-700 space-y-2" style={{ background: P.panel }} id="ncfCapture">
      <h3 className="font-bold text-sm">Packet capture</h3>
      <p className="text-slate-400">Saves the packets to a .pcapng file in Downloads for Wireshark. Windows uses its own pktmon (run NetConfig as administrator). Mac and Linux use tcpdump; on a Mac, Monitor mode captures the Wi-Fi frames themselves (beacons, probes, roaming) and leaves the network while it runs.</p>
      <div className="flex flex-wrap items-center gap-2"><input aria-label="Network card" className={`${inp} w-32`} value={iface} placeholder={/Mac/i.test(navigator.userAgent) ? "en0" : "wlan0"} onChange={(e) => setIface(e.target.value)} disabled={!!capOn} />
        <label className="flex items-center gap-1 text-slate-300"><input type="checkbox" aria-label="Monitor mode" checked={monitor} disabled={!!capOn} onChange={(e) => setMonitor(e.target.checked)} />Monitor mode (Wi-Fi frames)</label>
        {!capOn ? <button type="button" id="ncfCapStart" className={go} onClick={capStart}><Play className="w-3.5 h-3.5" />Start capture</button>
          : <button type="button" id="ncfCapStop" className={btn} onClick={capStop}>Stop and save ({Math.round((Date.now() - capOn.at) / 1000)} s)</button>}
        {capDone && <button type="button" className={btn} onClick={() => C.show(capDone.file)}><FolderOpen className="w-3.5 h-3.5" />Show the file</button>}</div>
      {capDone && <p className="text-emerald-300" id="ncfCapDone">Saved {capDone.file}{capDone.size ? ` (${Math.round(capDone.size / 1024)} KB)` : ""}, {capDone.seconds} s.</p>}</section>
  </div>;
}
