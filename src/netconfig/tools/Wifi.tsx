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
import { S } from "../../lib/live";
import * as C from "../nc";
import * as W from "./wifiscan";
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
  try { onLive("Download"); const d = await T.pull(src, ms, many ? 4 : 1, (b, t) => t > 300 && onLive("Download", bps(b, t)), stop); down = bps(d.bytes, d.ms); }
  catch (e) { return { err: "The download test stopped. Try again in a moment." }; }
  try { onLive("Upload"); const u = await T.upload(src, ms, (b, t) => t > 300 && onLive("Upload", bps(b, t)), stop, many ? 3 : 1); up = bps(u.bytes, u.ms); } catch (e) { /* download and ping still count */ }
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
// Who and where this computer is on the internet: the provider and public IP (desktop app), or the IP and the
// Cloudflare city it reaches (a browser, from Cloudflare's trace page).
async function whoAmI(): Promise<{ ip?: string; isp?: string; colo?: string } | null> {
  const A = wifiApi(); if (A && A.whoami) { try { const r = await A.whoami(); if (r && r.ok) return r; } catch (e) {} }
  try { const t = await (await fetch(`${CF}/cdn-cgi/trace`, { cache: "no-store" })).text(), g = (k) => (t.match(new RegExp(`^${k}=(.*)$`, "m")) || [])[1] || "";
    return g("ip") ? { ip: g("ip"), isp: "", colo: g("colo") } : null; } catch (e) { return null; }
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
  const [hist, setHist] = useState(() => kept().hist || []);
  const addHist = (row) => setHist(h => { const n = [row, ...h].slice(0, 200); keep({ ...kept(), hist: n }); return n; });
  const desk = !!wifiApi(), testing = view === "test" || view === "speed";
  // Clean-up (20 Dec 2026): the Floor heatmap is its own tool in Tools (no second way in here), and the Speed test is a
  // mode of the Room test (the speed step alone, to any server, iperf3 too) instead of a view of its own.
  const seg = (on) => on ? { background: "#37373d", color: "#fff", fontWeight: 600 } : { color: "#CBD5E1" };
  return <div className="px-6 pb-6 space-y-3 text-xs" id="ncfWifiAn">
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex gap-1 rounded-lg p-0.5 border border-slate-700" role="tablist" aria-label="Wi-Fi and LAN views" style={{ background: P.panel }}>
        {[["test", "Room test"], ["networks", "Networks around you"], ["roaming", "Roaming and capture"]].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={k === "test" ? testing : view === k} data-wview={k} onClick={() => setView(k)} className="px-3 py-1.5 rounded-md" style={seg(k === "test" ? testing : view === k)}>{l}</button>)}</div>
      {testing && <div className="flex gap-1 rounded-lg p-0.5 border border-slate-700" role="radiogroup" aria-label="Room test or speed only" style={{ background: P.panel }}>
        <button type="button" role="radio" aria-checked={view === "test"} data-wmode="test" onClick={() => setView("test")} className="px-3 py-1.5 rounded-md" style={seg(view === "test")}>Speed, websites and video</button>
        <button type="button" role="radio" aria-checked={view === "speed"} data-wview="speed" onClick={() => setView("speed")} className="px-3 py-1.5 rounded-md" style={seg(view === "speed")}>Speed only, any server (iperf3)</button></div>}
      <span className="flex-1" /><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${desk ? "bg-emerald-900 text-emerald-200" : "bg-amber-950 text-amber-300"}`} id="ncfWifiMode">{desk ? "Desktop app: reads this computer's Wi-Fi" : "Browser: paste a scan (the desktop app scans by itself)"}</span></div>
    <div style={{ display: view === "test" ? "" : "none" }} className="-mx-4 -mt-1"><T.WifiTest cfg={cfg || {}} saveCfg={saveCfg} setNote={setNote} /></div>
    <div style={{ display: view === "networks" ? "" : "none" }}><Networks aps={aps} setAps={setAps} setNote={setNote} /></div>
    <div style={{ display: view === "roaming" ? "" : "none" }}><Roaming setNote={setNote} /></div>
    <div style={{ display: view === "speed" ? "" : "none" }}><Speed setNote={setNote} hist={hist} addHist={addHist} clear={() => { setHist([]); keep({ ...kept(), hist: [] }); }} /></div>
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
  const tips = useMemo(() => W.advice(aps || []), [aps]), bands = ["2.4 GHz", "5 GHz", "6 GHz"].filter(b => (aps || []).some(a => a.band === b));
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
      <section className="rounded-xl p-3 border space-y-1.5" style={{ background: "#2a2113", borderColor: "#92400E" }} id="ncfWifiFix"><h3 className="font-bold text-sm text-amber-300">What to fix</h3>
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
type Survey = { name: string; image: string; w: number; h: number; mPerPx: number | null; points: W.Point[]; plan?: { aps: W.PlanAp[]; walls: W.Wall[] } };
const METRICS: [W.Metric, string][] = [["signal", "Signal"], ["second", "Second AP"], ["snr", "SNR"], ["fast", "5/6 GHz"], ["down", "Download"], ["up", "Upload"], ["ping", "Ping"], ["jitter", "Jitter"], ["overlap", "Overlap"], ["count", "Access points heard"], ["pass", "Pass / fail"]];
const PLAN_METRICS: W.Metric[] = ["signal", "second", "overlap", "count", "pass"];
const CHANS = { "2.4 GHz": [1, 6, 11], "5 GHz": [36, 52, 100, 116, 132, 149], "6 GHz": [5, 21, 37, 53, 69, 85] };
function Survey({ setNote, addHist }) {
  const [sv, setSv] = useState<Survey>({ name: "Floor survey", image: "", w: 0, h: 0, mPerPx: null, points: [] });
  const [ssid, setSsid] = useState(""), [metric, setMetric] = useState<W.Metric>("signal"), [speed, setSpeed] = useState(false), [busy, setBusy] = useState(""), [pending, setPending] = useState<{ x: number; y: number } | null>(null);
  const [scaleStep, setScaleStep] = useState<{ x: number; y: number }[] | null>(null), [scaleM, setScaleM] = useState(""), [label, setLabel] = useState("");
  // Pass/fail: the requirement the readings (or the plan) are graded against.
  const [reqKey, setReqKey] = useState(""), req = reqKey ? W.REQS[reqKey] : undefined, graded = useMemo(() => req ? W.gradeAll(sv.points, req, ssid) : null, [sv.points, req, ssid]);
  // Planning: access points and walls placed on the plan; the map shows the predicted signal.
  const [mode, setMode] = useState<"survey" | "plan">("survey"), [tool, setTool] = useState<null | "ap" | "wall">(null), [wallKind, setWallKind] = useState("drywall"), [apBand, setApBand] = useState<W.PlanAp["band"]>("5 GHz"), [apPower, setApPower] = useState(20), [wallA, setWallA] = useState<{ x: number; y: number } | null>(null);
  const plan = sv.plan || { aps: [], walls: [] }, setPlan = (f) => setSv(s => ({ ...s, plan: f(s.plan || { aps: [], walls: [] }) }));
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), imgFile = useRef<HTMLInputElement>(null), svFile = useRef<HTMLInputElement>(null);
  const ssids = useMemo(() => [...new Set(sv.points.flatMap(p => p.aps.map(a => a.ssid)).filter(Boolean))].sort(), [sv.points]);
  const loadImage = (f) => { if (!f) return; const r = new FileReader(); r.onload = () => { const im = new Image(); im.onload = () => setSv(s => ({ ...s, image: String(r.result), w: im.naturalWidth, h: im.naturalHeight, mPerPx: null, points: [] })); im.src = String(r.result); }; r.readAsDataURL(f); };
  const pos = (e) => { const b = box.current!.getBoundingClientRect(); return { x: Math.round(((e.clientX - b.left) / b.width) * sv.w), y: Math.round(((e.clientY - b.top) / b.height) * sv.h) }; };
  const addPoint = async (at, aps, sp = {}) => { const p: W.Point = { id: `p${Date.now().toString(36)}`, x: at.x, y: at.y, at: new Date().toISOString(), label: label.trim() || `Point ${sv.points.length + 1}`, aps, ...sp };
    setSv(s => ({ ...s, points: [...s.points, p] })); setLabel("");
    if ((sp as any).down != null || (sp as any).up != null) { const best = aps.slice().sort((a, b) => b.dbm - a.dbm)[0]; addHist({ at: p.at, where: p.label, ssid: best ? best.ssid : "", bssid: best ? best.bssid : "", dbm: best ? best.dbm : null, ...sp }); } };
  const click = async (e) => { if (!sv.image || busy) return; const at = pos(e);
    if (scaleStep) { const n = [...scaleStep, at]; if (n.length < 2) return setScaleStep(n); setScaleStep(n); return; }
    if (mode === "plan") { if (!sv.mPerPx) return setNote("Set the scale first: the plan needs metres to work out the signal.");
      if (tool === "ap") { const used = plan.aps.filter(a => a.band === apBand).length, ch = CHANS[apBand][used % CHANS[apBand].length];
        setPlan(pl => ({ ...pl, aps: [...pl.aps, { id: `ap${Date.now().toString(36)}`, x: at.x, y: at.y, band: apBand, power: apPower, channel: ch, name: `AP ${pl.aps.length + 1}` }] })); return; }
      if (tool === "wall") { if (!wallA) return setWallA(at); setPlan(pl => ({ ...pl, walls: [...pl.walls, { id: `w${Date.now().toString(36)}`, a: wallA, b: at, kind: wallKind }] })); setWallA(null); return; }
      return setNote("Choose Place access point or Draw wall first."); }
    if (!wifiApi()) { setPending(at); return; }
    setBusy("Scanning the Wi-Fi here…"); const r = await readWifi(); if (r.err && !r.aps.length) { setBusy(""); setNote(r.err); return; }
    let sp = {}; const o = kept(); if (speed) { setBusy("Running the speed test here…"); const s = await runSpeed(o); if (s.err) setNote(s.err); else sp = s; }
    await addPoint(at, r.aps, sp); setBusy(""); };
  const setScale = () => { const [a, b] = scaleStep || [], m = parseFloat(scaleM); if (!a || !b || !(m > 0)) return setNote("Click two points on the plan, then type the distance between them in metres.");
    const px = Math.hypot(a.x - b.x, a.y - b.y); if (px < 5) return setNote("Those two points are too close. Click two points further apart."); setSv(s => ({ ...s, mPerPx: m / px })); setScaleStep(null); setScaleM(""); setNote(`Scale set: ${m} m is ${Math.round(px)} pixels on the plan.`); };
  // Draws the heat over the plan, at a lower resolution, then smooths it.
  useEffect(() => { const c = canvas.current; if (!c || !sv.w) return; const step = Math.max(4, Math.round(Math.max(sv.w, sv.h) / 160)), cw = Math.ceil(sv.w / step), ch = Math.ceil(sv.h / step);
    c.width = cw; c.height = ch; const g = c.getContext("2d")!; const img = g.createImageData(cw, ch);
    if (mode === "plan") { if (sv.mPerPx && plan.aps.length) for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        const v = W.valueAt(W.plannedPoint(plan.aps, x * step + step / 2, y * step + step / 2, sv.mPerPx, plan.walls), metric, "", req); if (v == null) continue;
        const [r, gg, b] = W.colour(W.goodness(v, metric)), i = (y * cw + x) * 4; img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 150; }
      g.putImageData(img, 0, 0); return; }
    const pts = sv.points.map(p => ({ x: p.x, y: p.y, v: W.valueAt(p, metric, ssid, req) })).filter(p => p.v != null) as { x: number; y: number; v: number }[];
    const radius = sv.mPerPx ? 15 / sv.mPerPx : Math.max(sv.w, sv.h) * 0.25;
    if (pts.length) for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const v = W.idw(pts, x * step + step / 2, y * step + step / 2, radius); if (v == null) continue; const [r, gg, b] = W.colour(W.goodness(v, metric)), i = (y * cw + x) * 4; img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 150; }
    g.putImageData(img, 0, 0); }, [sv, metric, ssid, mode, req]);
  // Each access point at the reading where it was strongest.
  const apMarks = useMemo(() => { const best = new Map<string, { a: W.Ap; p: W.Point }>(); for (const p of sv.points) for (const a of p.aps) { if (ssid && a.ssid !== ssid) continue; const k = a.bssid || `${a.ssid}|${a.channel}`, b = best.get(k); if (!b || a.dbm > b.a.dbm) best.set(k, { a, p }); }
    return [...best.values()].filter(x => x.a.dbm >= -60); }, [sv.points, ssid]);
  const saveSurvey = () => saveBlob(`${sv.name || "Wi-Fi survey"} ${stamp()}.wifisurvey.json`, new Blob([JSON.stringify({ kind: "netconfig-wifi-survey", v: 1, ...sv })], { type: "application/json" }), setNote);
  const openSurvey = (f) => { if (!f) return; f.text().then(t => { const j = JSON.parse(t); if (!["netconfig-wifi-survey", "talio-wifi-survey"].includes(j.kind) || !j.image) throw new Error(); setSv({ name: j.name || "", image: j.image, w: j.w, h: j.h, mPerPx: j.mPerPx || null, points: j.points || [], plan: j.plan || { aps: [], walls: [] } }); setNote(`${f.name} is open: ${(j.points || []).length} readings.`); }).catch(() => setNote("That file isn't a NetConfig Wi-Fi survey.")); };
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
    doc.setFontSize(16); doc.text(`${sv.name || "Wi-Fi survey"}${mode === "plan" ? " (plan)" : ""}`, M, 16); doc.setFontSize(9); doc.text(mode === "plan" ? `Predicted ${METRICS.find(m => m[0] === metric)![1].toLowerCase()} · ${plan.aps.length} planned access points · ${plan.walls.length} walls · ${new Date().toLocaleString("en-GB")}` : `${METRICS.find(m => m[0] === metric)![1]}${ssid ? ` · ${ssid}` : " · all networks"} · ${sv.points.length} readings${graded ? ` · ${graded.passed} of ${graded.total} pass ${req!.name} (${graded.pct}%)` : ""} · ${new Date().toLocaleString("en-GB")}`, M, 22);
    const iw = pw - 2 * M, ih = Math.min(ph - 40, iw * c.height / c.width); doc.addImage(c.toDataURL("image/png"), "PNG", M, 26, ih * c.width / c.height, ih);
    doc.text(`${W.LEGEND[metric][0]}  →  ${W.LEGEND[metric][1]}  (red to green)`, M, 30 + ih);
    if (mode === "plan") { doc.addPage(); doc.setFontSize(12); doc.text("Planned access points", M, 16); doc.setFontSize(8); let yy = 24;
      plan.aps.forEach((a) => { doc.text(`${a.name}   ${a.band}   channel ${a.channel}   ${a.power} dBm`, M, yy); yy += 5.5; });
      yy += 4; doc.text(`Model: indoor log-distance, n = ${W.PATH_N}, walls: ${Object.values(W.WALLS).map(([l, d]) => `${l} ${d} dB`).join(", ")} (5 GHz). Check with a walk survey after installing.`, M, yy, { maxWidth: pw - 2 * M });
      await saveBlob(`${sv.name || "Wi-Fi plan"} plan ${stamp()}.pdf`, doc.output("blob"), setNote); return; }
    if (graded) { doc.addPage(); doc.setFontSize(12); doc.text(`Pass / fail: ${req!.name}`, M, 16); doc.setFontSize(9);
      doc.text(`${graded.passed} of ${graded.total} points pass (${graded.pct}%). ${graded.passed === graded.total ? "PASS" : "FAIL"}`, M, 23);
      doc.setFontSize(8); doc.text(`Needs: ${[req!.signal != null && `signal ${req!.signal} dBm or better`, req!.second != null && `second access point ${req!.second} dBm`, req!.snr != null && `SNR ${req!.snr} dB`, req!.overlap != null && `at most ${req!.overlap} on the same channel`, req!.down != null && `download ${req!.down} Mbit/s`, req!.up != null && `upload ${req!.up} Mbit/s`, req!.ping != null && `ping ${req!.ping} ms or less`].filter(Boolean).join(", ")}`, M, 29, { maxWidth: pw - 2 * M });
      let gy = 38; sv.points.forEach((p, i) => { const r = graded.list[i]; if (gy > ph - 12) { doc.addPage(); gy = 16; } doc.text(`${i + 1}. ${p.label || ""}   ${r.pass ? "PASS" : "FAIL: " + r.fails.join("; ")}`, M, gy, { maxWidth: pw - 2 * M }); gy += 5.5; }); }
    doc.addPage(); doc.setFontSize(12); doc.text("Readings", M, 16); doc.setFontSize(8); let y = 24;
    sv.points.forEach((p, i) => { const best = p.aps.filter(a => !ssid || a.ssid === ssid).sort((a, b) => b.dbm - a.dbm)[0]; if (y > ph - 12) { doc.addPage(); y = 16; }
      doc.text(`${i + 1}. ${p.label || ""}   ${best ? `${best.ssid} ${best.dbm} dBm ch ${best.channel} (${best.band})` : "no signal"}${p.down != null ? `   down ${W.mbps(p.down)}` : ""}${p.up != null ? `   up ${W.mbps(p.up)}` : ""}${p.ping != null ? `   ping ${p.ping} ms` : ""}`, M, y); y += 5.5; });
    await saveBlob(`${sv.name || "Wi-Fi survey"} report ${stamp()}.pdf`, doc.output("blob"), setNote); } catch (e) { setNote(`The PDF couldn't be made${e && e.message ? `: ${e.message}` : "."}`); } };
  const csv = () => saveBlob(`${sv.name || "Wi-Fi survey"} ${stamp()}.csv`, new Blob([W.surveyCsv(sv.points)], { type: "text/csv" }), setNote);
  return <div className="flex flex-wrap gap-4 items-start" id="ncfSurvey">
    <aside className="w-[300px] shrink-0 space-y-3">
      <section className="rounded-xl p-3 border border-slate-700 space-y-2" style={{ background: P.panel }}><h3 className="font-bold text-sm">1. Floor plan</h3>
        <label className="block space-y-1"><span className="text-slate-400">Survey name</span><input id="ncfSurveyName" className={`${inp} w-full`} value={sv.name} onChange={(e) => setSv({ ...sv, name: e.target.value })} /></label>
        <input ref={imgFile} type="file" accept="image/*" className="hidden" id="ncfSurveyImg" onChange={(e) => { loadImage(e.target.files && e.target.files[0]); e.target.value = ""; }} />
        <button type="button" className={`${btn} w-full justify-center`} onClick={() => imgFile.current!.click()}><Upload className="w-3.5 h-3.5" />Load floor plan image</button>
        <button type="button" id="ncfSurveyScale" className={`${btn} w-full justify-center`} disabled={!sv.image} onClick={() => setScaleStep([])}><Ruler className="w-3.5 h-3.5" />{sv.mPerPx ? "Set the scale again" : "Set the scale"}</button>
        {scaleStep && <div className="space-y-1.5 rounded p-2 border border-sky-800" style={{ background: "#0c2d48" }} id="ncfSurveyScaleBox"><p className="text-sky-100">{scaleStep.length < 2 ? `Click ${scaleStep.length ? "the second" : "the first"} of two points on the plan.` : "Now type the distance between them."}</p>
          <div className="flex gap-1.5"><input aria-label="Distance in metres" id="ncfSurveyMetres" className={`${inp} w-24`} value={scaleM} placeholder="metres" onChange={(e) => setScaleM(e.target.value)} /><button type="button" className={btn} id="ncfSurveyScaleOk" onClick={setScale}>Set</button><button type="button" className={btn} onClick={() => setScaleStep(null)}>Cancel</button></div></div>}
        <p className="text-slate-500">{sv.mPerPx ? `Scale: 1 m = ${(1 / sv.mPerPx).toFixed(1)} pixels. The map colours up to 15 m from each reading.` : "A PNG or JPG of the floor (a photo of the fire-escape plan works). Set the scale so the map colours only near your readings."}</p></section>
      <div className="flex gap-1" role="tablist" aria-label="Survey or plan">{[["survey", "Walk survey"], ["plan", "Plan access points"]].map(([k, l]) => <button key={k} type="button" role="tab" data-smode={k} aria-selected={mode === k} onClick={() => { setMode(k as any); setTool(null); setWallA(null); if (k === "plan" && !PLAN_METRICS.includes(metric)) setMetric("signal"); }} className="flex-1 h-8 rounded border border-slate-700" style={{ background: mode === k ? "#37373d" : "transparent" }}>{l}</button>)}</div>
      {mode === "plan" && <section className="rounded-xl p-3 border border-sky-800 space-y-2" style={{ background: "#0c2d48" }} id="ncfPlan"><h3 className="font-bold text-sm">Plan</h3>
        <p className="text-sky-100">Place access points and draw the walls; the map shows the signal they would give. {sv.mPerPx ? "" : "Set the scale first."}</p>
        <div className="flex flex-wrap gap-1.5"><button type="button" id="ncfPlanAp" aria-pressed={tool === "ap"} className={btn} style={{ background: tool === "ap" ? "#2563EB" : undefined }} onClick={() => { setTool(tool === "ap" ? null : "ap"); setWallA(null); }}>Place access point</button>
          <button type="button" id="ncfPlanWall" aria-pressed={tool === "wall"} className={btn} style={{ background: tool === "wall" ? "#2563EB" : undefined }} onClick={() => { setTool(tool === "wall" ? null : "wall"); setWallA(null); }}>Draw wall</button></div>
        {tool === "ap" && <div className="flex gap-1.5"><select aria-label="Access point band" className={inp} value={apBand} onChange={(e) => setApBand(e.target.value as any)}>{["2.4 GHz", "5 GHz", "6 GHz"].map(b => <option key={b}>{b}</option>)}</select>
          <select aria-label="Access point power" className={inp} value={apPower} onChange={(e) => setApPower(+e.target.value)}>{[14, 17, 20, 23].map(d => <option key={d} value={d}>{d} dBm</option>)}</select></div>}
        {tool === "wall" && <div className="flex items-center gap-1.5"><select aria-label="Wall material" className={inp} value={wallKind} onChange={(e) => setWallKind(e.target.value)}>{Object.entries(W.WALLS).map(([k, [l, d]]) => <option key={k} value={k}>{l} ({d} dB)</option>)}</select><span className="text-sky-100">{wallA ? "Click the wall's other end." : "Click one end of the wall."}</span></div>}
        <div className="space-y-1 max-h-40 overflow-y-auto" id="ncfPlanList">{plan.aps.map(a => <div key={a.id} data-planap={a.name} className="flex items-center gap-1.5"><span className="flex-1 truncate">{a.name} · {a.band} ch {a.channel} · {a.power} dBm</span>
          <button type="button" aria-label={`Remove ${a.name}`} className="text-red-300" onClick={() => setPlan(pl => ({ ...pl, aps: pl.aps.filter(x => x.id !== a.id) }))}>✕</button></div>)}</div>
        <div className="flex gap-1.5"><span className="text-slate-300 flex-1">{plan.walls.length} wall{plan.walls.length === 1 ? "" : "s"}</span><button type="button" className={btn} disabled={!plan.walls.length} onClick={() => setPlan(pl => ({ ...pl, walls: pl.walls.slice(0, -1) }))}>Undo last wall</button></div></section>}
      <section className="rounded-xl p-3 border border-slate-700 space-y-2" style={{ background: P.panel }}><h3 className="font-bold text-sm">2. What the map shows</h3>
        <label className="block space-y-1"><span className="text-slate-400">Network</span><select id="ncfSurveySsid" className={`${inp} w-full`} value={ssid} onChange={(e) => setSsid(e.target.value)}><option value="">All networks (the strongest)</option>{ssids.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
        <label className="block space-y-1"><span className="text-slate-400">Pass / fail against</span><select id="ncfSurveyReq" aria-label="Requirement" className={`${inp} w-full`} value={reqKey} onChange={(e) => setReqKey(e.target.value)}><option value="">No grading</option>{Object.entries(W.REQS).map(([k, r]) => <option key={k} value={k}>{r.name}</option>)}</select></label>
        {graded && mode === "survey" && <p id="ncfSurveyGrade" className="font-semibold" style={{ color: graded.passed === graded.total ? "#10B981" : "#F87171" }}>{graded.total ? `${graded.passed} of ${graded.total} points pass (${graded.pct}%): ${graded.passed === graded.total ? "PASS" : "FAIL"}` : "No readings to grade yet."}</p>}
        <div className="flex flex-wrap gap-1.5">{METRICS.filter(([k]) => mode === "survey" || PLAN_METRICS.includes(k)).map(([k, l]) => <button key={k} type="button" data-metric={k} aria-pressed={metric === k} onClick={() => { setMetric(k); if (k === "pass" && !reqKey) setReqKey("voice"); }} className="h-7 px-2.5 rounded-full border border-slate-700" style={{ background: metric === k ? "#37373d" : "transparent" }}>{l}</button>)}</div></section>
      <section className="rounded-xl p-3 border border-slate-700 space-y-1.5" style={{ background: P.panel }}><h3 className="font-bold text-sm">3. Readings ({sv.points.length})</h3>
        <label className="block space-y-1"><span className="text-slate-400">Name the next point (optional)</span><input id="ncfSurveyLabel" className={`${inp} w-full`} placeholder="Room 305" value={label} onChange={(e) => setLabel(e.target.value)} /></label>
        <label className="flex items-center gap-1.5 text-slate-300"><input type="checkbox" id="ncfSurveySpeed" checked={speed} onChange={(e) => setSpeed(e.target.checked)} />Run a speed test at each point</label>
        <div className="max-h-56 overflow-y-auto space-y-1" id="ncfSurveyList">{sv.points.map((p, i) => { const v = W.valueAt(p, "signal", ssid); return <div key={p.id} className="grid grid-cols-[22px_1fr_auto] gap-1.5 items-center" data-point={i + 1}>
          <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-900 text-[10px] font-bold grid place-items-center">{i + 1}</span><span className="truncate text-slate-300">{p.label}</span>
          <span className="mono" style={{ color: v == null ? "#94A3B8" : sigCol(v) }}>{v == null ? "–" : `${v} dBm`}{p.down != null ? ` · ${W.mbps(p.down)}` : ""}{graded ? <b data-grade={graded.list[i].pass ? "pass" : "fail"} title={graded.list[i].fails.join("; ")} style={{ color: graded.list[i].pass ? "#10B981" : "#F87171" }}>{graded.list[i].pass ? " ✓" : " ✗"}</b> : null}</span></div>; })}</div></section>
    </aside>
    <div className="flex-1 min-w-[480px] space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="px-3 py-1.5 rounded text-sky-100" style={{ background: "#0c2d48" }} id="ncfSurveyHint">{busy || (!sv.image ? "Load a floor plan to start." : scaleStep ? "Setting the scale: click two points." : mode === "plan" ? (tool === "ap" ? "Click where an access point goes." : tool === "wall" ? "Click both ends of a wall." : "Plan: choose Place access point or Draw wall.") : wifiApi() ? "Click where you are standing. NetConfig scans the Wi-Fi there and adds the point." : "Click where you are standing, then paste a scan from that spot.")}</span>
        <span className="flex-1" />
        <button type="button" className={btn} id="ncfSurveyUndo" disabled={!sv.points.length} onClick={() => setSv(s => ({ ...s, points: s.points.slice(0, -1) }))}><Undo2 className="w-3.5 h-3.5" />Undo last point</button>
        <input ref={svFile} type="file" accept=".json,application/json" className="hidden" id="ncfSurveyOpenFile" onChange={(e) => { openSurvey(e.target.files && e.target.files[0]); e.target.value = ""; }} />
        <button type="button" className={btn} id="ncfSurveyOpen" onClick={() => svFile.current!.click()}><FolderOpen className="w-3.5 h-3.5" />Open survey</button>
        <button type="button" className={btn} id="ncfSurveySave" disabled={!sv.image} onClick={saveSurvey}><Download className="w-3.5 h-3.5" />Save survey</button>
        <button type="button" className={btn} id="ncfSurveyCsv" disabled={!sv.points.length} onClick={csv}><Download className="w-3.5 h-3.5" />CSV</button>
        <button type="button" className={go} id="ncfSurveyPdf" disabled={!sv.points.length && !(mode === "plan" && plan.aps.length)} onClick={report}><FileText className="w-3.5 h-3.5" />Save report (PDF)</button></div>
      {pending && <div id="ncfSurveyPending"><PasteBox id="ncfSurveyBox" cmds={SCAN_CMDS} setNote={setNote} label="Add this point" onRead={(t) => { const l = W.parseWifi(t); if (!l.length) return setNote(W.needsLocation(t) ? LOCATION : "No Wi-Fi networks were found in that text."); addPoint(pending, l); setPending(null); }}>
        <button type="button" className={btn} onClick={() => setPending(null)}>Cancel this point</button></PasteBox></div>}
      {sv.image ? <div className="relative rounded border border-slate-700 overflow-hidden select-none" style={{ background: "#F1F5F9", cursor: busy ? "progress" : "crosshair" }}>
        <div ref={box} className="relative" onClick={click} id="ncfSurveyMap" style={{ aspectRatio: `${sv.w} / ${sv.h}` }}>
          <img src={sv.image} alt="Floor plan" className="absolute inset-0 w-full h-full" draggable={false} />
          <canvas ref={canvas} className="absolute inset-0 w-full h-full" style={{ imageRendering: "auto", filter: "blur(6px)" }} aria-hidden="true" />
          {mode === "survey" && apMarks.map(({ a, p }) => <span key={`${a.bssid}|${a.ssid}`} className="absolute px-1.5 rounded text-[10px] font-bold text-white -translate-x-1/2 -translate-y-[160%] pointer-events-none" style={{ left: `${(p.x / sv.w) * 100}%`, top: `${(p.y / sv.h) * 100}%`, background: "#1E3A8A" }} title={`${a.ssid} ${a.bssid}`}>AP {a.ssid.slice(0, 10)}</span>)}
          {mode === "plan" && <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox={`0 0 ${sv.w} ${sv.h}`} preserveAspectRatio="none">{plan.walls.map(w => <line key={w.id} data-wall={w.kind} x1={w.a.x} y1={w.a.y} x2={w.b.x} y2={w.b.y} stroke={w.kind === "concrete" || w.kind === "metal" ? "#111827" : "#475569"} strokeWidth={Math.max(3, sv.w / 250)} />)}
            {wallA && <circle cx={wallA.x} cy={wallA.y} r={Math.max(4, sv.w / 200)} fill="#0EA5E9" />}</svg>}
          {mode === "plan" && plan.aps.map(a => <span key={a.id} data-planmark={a.name} className="absolute px-1.5 rounded text-[10px] font-bold text-white -translate-x-1/2 -translate-y-1/2 pointer-events-none" style={{ left: `${(a.x / sv.w) * 100}%`, top: `${(a.y / sv.h) * 100}%`, background: "#1E3A8A" }}>{a.name} ch{a.channel}</span>)}
          {mode === "survey" && sv.points.map((p, i) => <span key={p.id} data-dot={i + 1} title={`${p.label}`} className="absolute w-6 h-6 -ml-3 -mt-3 rounded-full grid place-items-center text-[11px] font-bold text-white border-2 border-white pointer-events-none" style={{ left: `${(p.x / sv.w) * 100}%`, top: `${(p.y / sv.h) * 100}%`, background: "#0f172a" }}>{i + 1}</span>)}
          {scaleStep && scaleStep.map((p, i) => <span key={i} className="absolute w-3 h-3 -ml-1.5 -mt-1.5 rounded-full bg-sky-500 border-2 border-white pointer-events-none" style={{ left: `${(p.x / sv.w) * 100}%`, top: `${(p.y / sv.h) * 100}%` }} />)}
        </div></div> : <div className="rounded border border-dashed border-slate-600 h-80 grid place-items-center text-slate-400">No floor plan yet. Load floor plan image, or Open survey.</div>}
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

// ---------- Speed test ----------
function Speed({ setNote, hist, addHist, clear }) {
  const [o, setO] = useState(() => { const k = kept(); return { sv: k.sv, mine: k.mine, seconds: k.seconds, streams: k.streams }; }), [busy, setBusy] = useState(""), [last, setLast] = useState(null), [err, setErr] = useState(""), [code, setCode] = useState(""), [paste, setPaste] = useState(false);
  const [pd, setPd] = useState(""), [pu, setPu] = useState(""), [live, setLive] = useState<{ step: string; bps?: number } | null>(null), stop = useRef({ current: false }).current;
  const [me, setMe] = useState<{ ip?: string; isp?: string; colo?: string } | null>(null), [autoSv, setAutoSv] = useState<Sv | null>(null), [open, setOpen] = useState(false), [add, setAdd] = useState<{ name: string; host: string; port: string } | null>(null);
  useEffect(() => { let on = true; whoAmI().then(r => on && setMe(r)); return () => { on = false; }; }, []);
  // Change server (owner, 20 Dec 2026: servers "around the world", and a list "can typing searching"): a search box,
  // a continent to show, Web only, and the order (the nearest by ping, or by place). Each server is pinged once when the list opens.
  const [fq, setFq] = useState(""), [reg, setReg] = useState("all"), [webOnly, setWebOnly] = useState(false), [byPing, setByPing] = useState(true);
  const list = allServers(o), chosen = o.sv === "auto" ? autoSv || PUBLIC_SERVERS[0] : list.find(x => svKey(x) === o.sv) || PUBLIC_SERVERS[0];
  const net = isWeb(chosen.host), desk = !!wifiApi(), canRun = net || desk, pings = usePings(list);
  useEffect(() => { if (open) pings.start(); }, [open]);
  const msOf = (x: Sv) => { const p = pingOf(x); return p == null ? 1e9 : p; };
  const nearKeys = new Set(list.filter(x => pingOf(x) != null && !x.mine).sort((a, b) => msOf(a) - msOf(b)).slice(0, 5).map(svKey));
  const shownSv = list.filter(x => (!webOnly || isWeb(x.host)) && (reg === "all" || (reg === "near" ? nearKeys.has(svKey(x)) : reg === "mine" ? x.mine : x.region === reg)) && svMatch(x, fq))
    .sort((a, b) => byPing ? msOf(a) - msOf(b) : (a.region || "~").localeCompare(b.region || "~") || a.place.localeCompare(b.place));
  const regCount = (r) => list.filter(x => x.region === r && (!webOnly || isWeb(x.host)) && svMatch(x, fq)).length;
  const placeOf = (x: Sv) => x.host === CF ? (me && me.colo ? `${me.colo}, the nearest to you` : "The nearest city to you") : x.place;
  const save = (n) => { setO(n); keep({ ...kept(), ...n }); if (n.mine !== o.mine) setMyServers(n.mine); };
  // The Room test adds and removes servers in the same list.
  useEffect(() => onMyServers(() => setO(x => ({ ...x, mine: myServers() }))), []);
  const choose = (k) => { setErr(""); setCode(""); setPaste(false); save({ ...o, sv: k }); setOpen(false); };
  const addIt = () => { const h = add.host.trim().replace(/\/+$/, ""); if (!h || !(isWeb(h) || /^[\w.:-]+$/.test(h))) return setErr("Type the server's address, like 10.99.0.5 or https://speed.example.com.");
    const x: Sv = { name: add.name.trim() || h.replace(/^https:\/\//i, ""), place: isWeb(h) ? "Your web speed test" : "Your network", host: h, port: isWeb(h) ? "" : (add.port.replace(/\D/g, "") || "5201") };
    save({ ...o, mine: [...o.mine.filter(y => svKey(y) !== svKey(x)), x], sv: svKey(x) }); setAdd(null); setErr(""); setOpen(false); };
  const remove = (x: Sv) => save({ ...o, mine: o.mine.filter(y => svKey(y) !== svKey(x)), sv: o.sv === svKey(x) ? "auto" : o.sv });
  const run = async () => { if (busy) { stop.current = true; return; } stop.current = false; setBusy(o.sv === "auto" ? "Finding a server" : "Ping"); setErr(""); setCode("");
    let sv = chosen; if (o.sv === "auto") { sv = await autoServer(o); setAutoSv(sv); }
    const r = await runSpeed(o, (step, bps) => { setBusy(step); setLive({ step, bps }); }, stop, sv); setBusy(""); setLive(null); if (r.err) { setErr(r.err === "browser" ? "A web page can't run iperf3. Use the desktop app, or Paste a result." : r.err); setCode(r.code || ""); return; }
    let ssid = "", bssid = "", dbm = null; const w = await readWifi(); if (w.aps.length && w.connected) { const m = w.aps.filter(a => a.ssid === w.connected).sort((a, b) => b.dbm - a.dbm)[0]; if (m) { ssid = m.ssid; bssid = m.bssid; dbm = m.dbm; } }
    const row = { at: new Date().toISOString(), where: "Here", ssid, bssid, dbm, ...r, server: sv.host === CF && me && me.colo ? `Cloudflare, ${me.colo}` : r.server }; setLast(row); addHist(row); };
  const readPasted = () => { const d = W.parseIperf(pd), u = W.parseIperf(pu); if (!d && !u) return setErr("No iperf3 result was found in that text."); if ((d && d.err) || (u && u.err)) return setErr(`iperf3: ${(d && d.err) || (u && u.err)}`);
    const row = { at: new Date().toISOString(), where: "Pasted", server: `${chosen.name}, ${chosen.place}`, ssid: "", bssid: "", dbm: null, down: d ? d.bps : null, up: u ? u.bps : null, ping: null, jitter: null }; setErr(""); setLast(row); addHist(row); setPd(""); setPu(""); };
  const pick = async () => { const A = wifiApi(); if (!A || !A.pickIperf) return; const r = await A.pickIperf(); if (r && r.ok) { setCode(""); setErr(""); setNote(`iperf3 is set: ${r.path}`); } };
  const show = last || hist[0] || null;
  const csv = () => saveBlob(`Wi-Fi speed tests ${stamp()}.csv`, new Blob([["Time,Where,Server,Network,Access point,Signal dBm,Download Mbit/s,Upload Mbit/s,Ping ms,Jitter ms", ...hist.map(h => [h.at, h.where, h.server || "", h.ssid, h.bssid, h.dbm ?? "", h.down == null ? "" : (h.down / 1e6).toFixed(1), h.up == null ? "" : (h.up / 1e6).toFixed(1), h.ping ?? "", h.jitter ?? ""].map(x => `"${String(x).replace(/"/g, '""')}"`).join(","))].join("\r\n")], { type: "text/csv" }), setNote);
  const v = (bps) => bps == null ? "–" : (bps / 1e6).toFixed(bps < 1e7 ? 1 : 0), lv = (k) => live && live.step === k && live.bps != null ? v(live.bps) : null;
  const tiles = [["Download", lv("Download") ?? (show && show.down != null ? v(show.down) : "–"), "Mbit/s", "Server to this computer", "#34D399"], ["Upload", lv("Upload") ?? (show && show.up != null ? v(show.up) : "–"), "Mbit/s", "This computer to the server", "#60A5FA"],
    ["Ping", show && show.ping != null ? String(show.ping) : "–", "ms", show && show.server ? `To ${show.server}` : "", "#E2E8F0"], ["Jitter", show && show.jitter != null ? String(show.jitter) : "–", "ms", show && show.jitter != null ? (show.jitter < 30 ? "Good for calls (under 30 ms)" : "Calls may break up (30 ms or more)") : "", "#E2E8F0"]];
  const ring = "w-11 h-11 rounded-full border border-slate-600 flex items-center justify-center text-slate-300 shrink-0";
  const conn = (k, l) => <button type="button" role="radio" aria-checked={o.streams === k} data-conn={k} disabled={!!busy} onClick={() => save({ ...o, streams: k })} className={`text-sm ${o.streams === k ? "text-sky-400 font-semibold" : "text-slate-400 hover:text-slate-200"}`}>{l}</button>;
  return <div className="space-y-3" id="ncfSpeed">
    <section className="rounded-xl p-5 border border-slate-700 space-y-5" style={{ background: P.panel }}>
      <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-4">
        <div className="flex items-center gap-3" id="ncfSpeedMe"><div className="text-right"><div className="text-base font-semibold text-slate-100">{me ? me.isp || "Your internet" : "Finding your internet…"}</div><div className="mono text-slate-400">{me && me.ip ? me.ip : "–"}</div></div><span className={ring}><User className="w-5 h-5" /></span></div>
        <div className="flex items-center gap-3" id="ncfSpeedSv"><span className={ring}><Server className="w-5 h-5" /></span><div>
          <div className="text-base font-semibold text-slate-100">{chosen.name}{o.sv === "auto" && <span className="ml-2 text-[10px] uppercase tracking-wider text-emerald-400 font-semibold align-middle">Automatic</span>}</div>
          <div className="text-slate-400">{placeOf(chosen)}{!net && " · iperf3"}</div>
          <button type="button" id="ncfSpeedChange" aria-expanded={open} disabled={!!busy} className="text-sky-400 hover:underline" onClick={() => { setOpen(x => !x); setAdd(null); }}>Change server</button></div></div></div>
      <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-3">
        <div className="text-center"><div className="text-slate-400 mb-1">Connections</div><div className="flex items-center gap-3" role="radiogroup" aria-label="Connections" id="ncfSpeedConn">{conn("multi", "Multi")}<span className={ring} style={{ width: 34, height: 34 }}><Shuffle className="w-4 h-4" /></span>{conn("single", "Single")}</div></div>
        {canRun && <button type="button" id="ncfSpeedRun" onClick={run} className={`w-28 h-28 rounded-full border-4 text-white font-bold tracking-wide flex flex-col items-center justify-center gap-1 ${busy ? "border-red-500 bg-red-600/20 hover:bg-red-600/30" : "border-emerald-500 bg-emerald-600/20 hover:bg-emerald-600/30"}`}>
          {busy ? <><span className="text-sm">STOP</span><span className="text-[10px] font-normal text-slate-300">{busy}…</span></> : <><Play className="w-6 h-6" /><span className="text-sm">GO</span></>}</button>}
        <label className="text-center"><span className="text-slate-400 block mb-1">Length</span><select id="ncfSpeedSecs" className="nc2-in h-8 rounded px-2 text-xs w-44" value={o.seconds} disabled={!!busy} onChange={(e) => save({ ...o, seconds: e.target.value })}>{["3", "5", "10", "20"].map(s => <option key={s} value={s}>{s} seconds each way</option>)}</select></label></div>
      {!net && <div className="flex justify-center"><button type="button" id="ncfSpeedPaste" aria-expanded={paste || !desk} className={btn} onClick={() => setPaste(x => !x)}><ClipboardPaste className="w-4 h-4" />Paste an iperf3 result</button></div>}
      {open && <div className="rounded-lg border border-slate-700 overflow-hidden" style={{ background: P.bg }} id="ncfSpeedList">
        <div className="px-3 py-2 text-slate-400 flex items-center gap-2"><b className="text-slate-200 flex-1">Choose a server</b>{!desk && <span>iperf3 servers need the desktop app.</span>}<span>{list.length} servers</span></div>
        <div className="px-3 pb-2 space-y-2"><div className="nc2-in h-8 rounded px-2 flex items-center gap-1.5"><Search className="w-3.5 h-3.5 text-slate-500" />
          <input id="ncfSpeedFind" aria-label="Find a server" autoFocus className="bg-transparent outline-none flex-1 text-xs text-slate-200 placeholder:text-slate-500" style={{ border: "none", boxShadow: "none", outline: "none", padding: 0, height: "100%" }} value={fq} placeholder="Type a city, country, continent or company…" onChange={(e) => setFq(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && shownSv[0]) choose(svKey(shownSv[0])); if (e.key === "Escape") setFq(""); }} />
          {fq && <button type="button" aria-label="Clear the search" className="text-slate-500 hover:text-slate-200" onClick={() => setFq("")}><X className="w-3.5 h-3.5" /></button>}</div>
          <div className="flex flex-wrap gap-1.5" id="ncfSpeedRegions">{[["all", "All"], ["near", "Near me"], ...REGIONS.map(r => [r, r]), ...(o.mine.length ? [["mine", "Yours"]] : [])].map(([k, l]) =>
            <button key={k} type="button" data-reg={k} aria-pressed={reg === k} onClick={() => setReg(k)} style={{ border: `1px solid ${reg === k ? "#059669" : "#475569"}` }} className={`px-2.5 py-0.5 rounded-full border text-xs ${reg === k ? "bg-emerald-800 border-emerald-600 text-white" : "border-slate-600 text-slate-400 hover:text-slate-200"}`}>{l}{REGIONS.includes(k) ? <span className="opacity-70"> · {regCount(k)}</span> : null}</button>)}
            <span className="flex-1" /><button type="button" id="ncfSpeedWebOnly" aria-pressed={webOnly} onClick={() => setWebOnly(x => !x)} style={{ border: `1px solid ${webOnly ? "#0284C7" : "#475569"}` }} className={`px-2.5 py-0.5 rounded-full border text-xs ${webOnly ? "bg-sky-900 border-sky-600 text-white" : "border-slate-600 text-slate-400"}`}>Web only</button>
            <button type="button" id="ncfSpeedSort" style={{ border: "1px solid #475569" }} onClick={() => setByPing(x => !x)} className="px-2.5 py-0.5 rounded-full border border-slate-600 text-xs text-slate-400 hover:text-slate-200">Sort: {byPing ? "fastest ping" : "place"}</button></div></div>
        <div className="max-h-72 overflow-auto border-t border-slate-800"><table className="w-full"><tbody>
          {[...(fq || reg !== "all" ? [] : [{ key: "auto", name: "Automatic", place: "The fastest that answers, found by itself", kind: "", x: null }]), ...shownSv.map(x => ({ key: svKey(x), name: x.name, place: placeOf(x), kind: isWeb(x.host) ? "Web" : "iperf3", x }))].map(r =>
            <tr key={r.key} data-sv={r.key} onClick={() => choose(r.key)} className={`cursor-pointer border-t border-slate-800 hover:bg-slate-800 ${o.sv === r.key ? "bg-emerald-900/30" : ""}`}>
              <td className="px-3 py-1.5 w-5">{o.sv === r.key ? "●" : "○"}</td><td className="py-1.5 w-6">{r.x ? flag(r.x.cc) : ""}</td><td className="py-1.5 font-semibold text-slate-100"><Marked text={r.name} q={fq} /></td><td className="py-1.5 text-slate-400"><Marked text={r.place} q={fq} /></td>
              <td className="py-1.5 pr-3 text-right tabular-nums" style={{ color: pingColor(r.x ? pingOf(r.x) : undefined) }}>{r.x ? pingText(pingOf(r.x), canPing(r.x)) : ""}</td>
              <td className="py-1.5 text-slate-500">{r.kind}{r.kind === "iperf3" && !desk ? " (desktop app)" : ""}</td>
              <td className="px-3 py-1.5 text-right">{r.x && r.x.mine && <button type="button" className="text-slate-500 hover:text-red-400" onClick={(e) => { e.stopPropagation(); remove(r.x); }}>Remove</button>}</td></tr>)}
          {!shownSv.length && <tr><td colSpan={7} className="px-3 py-3 text-slate-500">No server matches{fq ? ` “${fq}”` : ""}. Try a country, a city or a continent.</td></tr>}</tbody></table></div>
        {!add ? <div className="px-3 py-2 border-t border-slate-800 flex flex-wrap items-center gap-2"><button type="button" id="ncfSpeedAddOpen" className={btn} onClick={() => setAdd({ name: "", host: "", port: "5201" })}>+ Add a server</button>
          <button type="button" id="ncfSpeedRePing" className={btn} onClick={() => pings.start(true)}><RefreshCw className="w-3.5 h-3.5" />Ping all again</button>
          <span className="text-slate-500">Pings are measured once when the list opens{desk ? "" : "; iperf3 servers are pinged by the desktop app"}. Public servers from LibreSpeed and iperf3serverlist.net.</span></div>
        : <div className="flex flex-wrap items-end gap-2 p-3 border-t border-slate-800" id="ncfSpeedAdd">
          <label className="block space-y-1"><span className="text-slate-400 block">Name</span><input aria-label="Server name" className="nc2-in h-8 rounded px-2.5 text-xs w-44" value={add.name} placeholder="Hotel server room" onChange={(e) => setAdd({ ...add, name: e.target.value })} /></label>
          <label className="block space-y-1"><span className="text-slate-400 block">Address</span><input id="ncfSpeedHost" aria-label="Server address" className={`${inp} w-64`} value={add.host} placeholder="10.99.0.5 or https://speed.example.com" onChange={(e) => setAdd({ ...add, host: e.target.value.trim() })} /></label>
          {!isWeb(add.host) && <label className="block space-y-1"><span className="text-slate-400 block">Port</span><input id="ncfSpeedPort" aria-label="Server port" className={`${inp} w-20`} value={add.port} onChange={(e) => setAdd({ ...add, port: e.target.value.replace(/\D/g, "") })} /></label>}
          <button type="button" id="ncfSpeedAddSave" className={go} disabled={!add.host.trim()} onClick={addIt}>Add</button><button type="button" className={btn} onClick={() => { setAdd(null); setErr(""); }}>Cancel</button>
          <p className="w-full text-slate-500">A computer on your network: start iperf3 (free, open source) there once with <span className="mono text-slate-300">iperf3 -s</span> and type its address. Your own web speed test (server/speedtest-worker.js): type its https:// address.</p></div>}</div>}</section>
    {err && <div className="text-amber-300 space-y-1.5" role="alert" id="ncfSpeedErr"><p>{err}</p>{code === "noiperf" && <div className="flex flex-wrap gap-2"><button type="button" className={btn} id="ncfSpeedPick" onClick={pick}><FolderOpen className="w-3.5 h-3.5" />Choose iperf3 on this computer</button>
      <a className="underline self-center text-sky-300" href="https://iperf.fr/iperf-download.php" target="_blank" rel="noreferrer">Get iperf3 (free)</a></div>}</div>}
    {!net && (paste || !desk) && <div className="rounded border border-slate-700 p-2 space-y-2" style={{ background: P.bg }} id="ncfSpeedBox">
      <p className="text-slate-400">Run these on your computer, then paste what each printed:</p>
      <div className="flex flex-wrap gap-2">{[["Download", `iperf3 -c ${chosen.host} -p ${chosen.port || 5201} -t ${o.seconds}${o.streams === "single" ? "" : " -P 4"} -R`], ["Upload", `iperf3 -c ${chosen.host} -p ${chosen.port || 5201} -t ${o.seconds}${o.streams === "single" ? "" : " -P 4"}`]].map(([l, c]) => <button key={l} type="button" className="px-2 h-6 rounded bg-slate-700 mono text-[11px]" title="Copy" onClick={() => { navigator.clipboard && navigator.clipboard.writeText(c); setNote(`Copied: ${c}`); }}>{l}: {c}</button>)}</div>
      <div className="grid md:grid-cols-2 gap-2"><textarea aria-label="Download result" id="ncfSpeedDown" className="nc2-in h-24 rounded p-2 mono text-[11px]" placeholder="Download (-R) result" value={pd} onChange={(e) => setPd(e.target.value)} /><textarea aria-label="Upload result" id="ncfSpeedUp" className="nc2-in h-24 rounded p-2 mono text-[11px]" placeholder="Upload result" value={pu} onChange={(e) => setPu(e.target.value)} /></div>
      <button type="button" className={btn} id="ncfSpeedRead" disabled={!pd.trim() && !pu.trim()} onClick={readPasted}>Read it</button></div>}
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" id="ncfSpeedTiles">{tiles.map(([l, v, u, s, c]) => <div key={l} className="rounded-xl p-4 border border-slate-700" style={{ background: P.panel }} data-tile={l}>
      <div className="text-slate-400 text-[11px] font-semibold uppercase tracking-wider">{l}</div><div className="flex items-baseline gap-1.5 mt-1"><span className="text-4xl font-bold" style={{ color: c }}>{v}</span><span className="text-slate-400">{u}</span></div><div className="text-slate-500 mt-1">{s}</div></div>)}</div>
    <section className="rounded-xl border border-slate-700 overflow-hidden"><div className="flex items-center gap-2 px-3 py-2" style={{ background: P.panel }}><h3 className="font-bold text-sm flex-1 flex items-center gap-1.5"><Gauge className="w-4 h-4" />History</h3>
      <button type="button" className={btn} onClick={clear} disabled={!hist.length}>Clear</button><button type="button" className={btn} id="ncfSpeedCsv" disabled={!hist.length} onClick={csv}><Download className="w-3.5 h-3.5" />Save as CSV</button></div>
      {hist.length ? <div className="overflow-auto max-h-80"><table className="w-full text-[11px]" id="ncfSpeedHist"><thead><tr>{["Time", "Where", "Server", "Network", "Access point", "Signal", "Download", "Upload", "Ping", "Jitter"].map(h => <th key={h} className="text-slate-400 font-semibold">{h}</th>)}</tr></thead>
        <tbody>{hist.map((h, i) => <tr key={i} className="mono"><td>{new Date(h.at).toLocaleTimeString("en-GB")}</td><td className="font-sans">{h.where}</td><td className="font-sans">{h.server || ""}</td><td className="font-sans">{h.ssid}</td><td>{h.bssid}</td><td>{h.dbm != null ? `${h.dbm} dBm` : ""}</td>
          <td style={{ color: h.down == null ? undefined : h.down >= 1e8 ? "#34D399" : h.down >= 4e7 ? "#F59E0B" : "#F87171" }}>{W.mbps(h.down)}</td><td>{W.mbps(h.up)}</td><td>{h.ping != null ? `${h.ping} ms` : ""}</td><td>{h.jitter != null ? `${h.jitter} ms` : ""}</td></tr>)}</tbody></table></div>
        : <p className="p-3 text-slate-500">No tests yet. Readings taken on the Floor heatmap with a speed test also appear here, named by the place.</p>}</section>
  </div>;
}
