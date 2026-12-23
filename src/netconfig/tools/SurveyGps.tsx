// Floor heatmap › GPS (23 Dec 2026): for car parks, gardens, pools and sites. The position comes from a USB or Bluetooth
// receiver (serial port), a phone app that sends NMEA over the Wi-Fi, or a GPX track the phone recorded. Survey (Wifi.tsx)
// takes the readings; this panel finds the position, matches the plan to the ground and says when a reading is due.
import { useEffect, useRef, useState } from "react";
import { Satellite, Upload, MapPin, Play, Square, Download } from "lucide-react";
import * as G from "./gps";
import type { Floor, Loose, Point } from "./wifiscan";
import { P, inp, btn, go } from "../theme";

const KEEP = "netconfig.wifi.gps";
const kept = () => { try { return { src: "usb", baud: "9600", host: "", port: "", every: "5", ...(JSON.parse(localStorage.getItem(KEEP) || "{}") || {}) }; } catch (e) { return { src: "usb", baud: "9600", host: "", port: "", every: "5" }; } };
const MAX_ACC = 15;   // a fix worse than this (metres) isn't used for a reading
type Props = { sv: Floor; setSv: (f: (s: Floor) => Floor) => void; api: any; busy: boolean; setNote: (t: string) => void; geo: G.Geo | null;
  onFix: (f: G.Fix | null) => void; pickRef: (at: G.LatLon | null) => void; picking: boolean;
  // Takes one reading; place() is asked before and after the scan and the middle of the two is used. Answers whether it was added.
  read: (place: () => G.LatLon & { acc?: number } | null) => Promise<boolean>; readLoose: () => Promise<Loose | null>; saveKml: () => void };
export function SurveyGps({ sv, setSv, api, busy, setNote, geo, onFix, pickRef, picking, read, readLoose, saveKml }: Props) {
  const [o, setO] = useState(kept), [on, setOn] = useState(false), [fix, setFix] = useState<G.Fix | null>(null), [say, setSay] = useState(""), [auto, setAuto] = useState(false), [rec, setRec] = useState(false), [typed, setTyped] = useState(""), [area, setArea] = useState("200");
  const set = (k: string, v: string) => setO(x => { const n = { ...x, [k]: v }; try { localStorage.setItem(KEEP, JSON.stringify(n)); } catch (e) {} return n; });
  const now = useRef<G.Fix | null>(null), close = useRef<null | (() => void)>(null), gpx = useRef<HTMLInputElement>(null), last = useRef<G.LatLon | null>(null), mine = useRef(false), alive = useRef(true), recOn = useRef(false);
  const L = useRef({ read, readLoose, busy, geo, sv }); L.current = { read, readLoose, busy, geo, sv };
  const got = (f: G.Fix | null) => { now.current = f; setFix(f); onFix(f); };
  const stop = (why = "") => { const c = close.current; close.current = null; if (c) c(); if (!alive.current) return; setOn(false); setAuto(false); got(null); setSay(why); };
  useEffect(() => { alive.current = true; return () => { alive.current = false; recOn.current = false; const c = close.current; close.current = null; if (c) c(); }; }, []);
  // A position older than 5 seconds is no position (the receiver lost the sky, or was unplugged).
  useEffect(() => { if (!on) return; const t = setInterval(() => { if (now.current && Date.now() - now.current.at > 5000) { got(null); setSay("The position stopped coming. Is the receiver under the open sky?"); } }, 1000); return () => clearInterval(t); }, [on]);
  const reader = () => { const r = G.nmeaReader(), t0 = Date.now(); return (text: string) => { const f = r.feed(text); if (f) { got(f); setSay(""); } else if (!now.current) setSay(r.heard ? (r.waiting ? "Looking for satellites. Outdoors this takes up to a few minutes the first time." : "Waiting for a position…") : r.bad > 5 && Date.now() - t0 > 3000 ? "This doesn't read as GPS. Try another speed: 4800, 9600, 38400 or 115200." : "Waiting for the receiver…"); }; };
  const start = async () => { setSay("");
    if (o.src === "net") { if (!api || !api.gps) return setNote("A phone's position needs the NetConfig desktop app."); setSay("Connecting to the phone…"); const feed = reader(), off = api.gps.onEvent((x) => { if (x.end) stop(x.end); else if (x.text) feed(x.text); });
      const r = await api.gps.start({ host: o.host, port: +o.port }); if (!r || !r.ok || !alive.current) { off(); if (r && r.ok) api.gps.stop(); if (alive.current) setSay((r && r.message) || "The phone didn't answer."); return; }
      close.current = () => { off(); api.gps.stop(); }; setOn(true); return; }
    const S = (navigator as any).serial; if (!S) return setSay("This window can't use a serial port. Use a phone instead.");
    let port; try { port = await S.requestPort(); } catch (e) { return; }
    try { await port.open({ baudRate: +o.baud || 9600 }); } catch (e) { return setSay("That port didn't open. Another program may be using it."); }
    const rd = port.readable.getReader(), dec = new TextDecoder("latin1"), feed = reader(); let off = false; setOn(true); setSay("Waiting for the receiver…");
    close.current = () => { off = true; rd.cancel().catch(() => {}); };
    (async () => { try { for (;;) { const { value, done } = await rd.read(); if (done || off) break; feed(dec.decode(value, { stream: true })); } } catch (e) { /* unplugged */ } try { rd.releaseLock(); await port.close(); } catch (e) {} if (!off) stop("The receiver was unplugged."); })(); };

  // While walking: a reading each time the position has moved this many metres since the last one.
  const here = () => now.current && now.current.acc <= MAX_ACC ? now.current : null;
  const readHere = async () => { if (mine.current || L.current.busy) return; const f = here(); if (!f) return setNote(now.current ? `The position is only good to ±${now.current.acc} m. Wait for more satellites.` : "There is no GPS position yet."); mine.current = true; try { const at = { lat: f.lat, lon: f.lon }; await L.current.read(here); last.current = at; } finally { mine.current = false; } };
  useEffect(() => { if (!auto || !fix || mine.current || busy || !geo) return; const f = here(); if (!f) return; if (!last.current || G.metresApart(last.current, f) >= Math.max(2, +o.every || 5)) readHere(); }, [auto, fix, busy, geo]);
  // Readings with only a time, for a phone that records its own track.
  const record = async () => { if (recOn.current) { recOn.current = false; setRec(false); return; } recOn.current = true; setRec(true);
    while (recOn.current && alive.current) { const t0 = Date.now(), p = await L.current.readLoose(); if (!alive.current) return; if (!p) { recOn.current = false; setRec(false); return; } setSv(s => ({ ...s, loose: [...(s.loose || []), p] })); await new Promise(r => setTimeout(r, Math.max(500, 4000 - (Date.now() - t0)))); } };
  const place = (text: string, name: string) => { const tr = G.parseGpx(text), loose = sv.loose || []; if (!tr.length) return setNote(`${name} has no track with times. Record a track (not a route or waypoints) and export it as GPX.`);
    const hits = loose.map(p => ({ p, at: G.atTime(tr, Date.parse(p.at)) })), on = hits.filter(h => h.at) as { p: Loose; at: G.LatLon }[];
    if (!on.length) return setNote(`None of the ${loose.length} readings were taken while ${name} was recorded (${new Date(tr[0].t).toLocaleString("en-GB")} to ${new Date(tr[tr.length - 1].t).toLocaleTimeString("en-GB")}). Check the clocks of the Mac and the phone.`);
    const a = G.areaOf(on.map(h => h.at)), base = geo ? {} : G.openArea(a.centre, a.size), g = geo || G.fitGeo((base as any).refs)!, w = geo ? sv.w : (base as any).w, h = geo ? sv.h : (base as any).h; let out = 0;
    const add: Point[] = []; for (const x of on) { const q = G.toPlan(g, x.at); if (q.x < 0 || q.y < 0 || q.x > w || q.y > h) { out++; continue; } add.push({ ...x.p, x: Math.round(q.x), y: Math.round(q.y), gps: x.at }); }
    const done = new Set(add.map(p => p.id)); setSv(s => ({ ...s, ...base, points: [...s.points, ...add], loose: (s.loose || []).filter(p => !done.has(p.id)) }));
    setNote(`${add.length} reading${add.length === 1 ? "" : "s"} placed from ${name}${out ? `; ${out} outside the plan` : ""}${hits.length > on.length ? `; ${hits.length - on.length} with no position at that time` : ""}.`); };
  const openHere = () => { const f = now.current; if (!f) return setNote("There is no GPS position yet."); setSv(s => ({ ...s, ...G.openArea(f, Math.max(50, Math.min(2000, +area || 200))) })); setNote("The map is ready, with you in the middle and north up."); };
  const typedAt = () => { const m = typed.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/), at = m && { lat: +m[1], lon: +m[2] }; if (!at || Math.abs(at.lat) > 90 || Math.abs(at.lon) > 180) return setNote("Type the latitude and longitude, such as 17.96310, 102.61330."); pickRef(at); setTyped(""); };
  const refs = sv.refs || [], loose = sv.loose || [];
  return <details className="rounded-xl p-3 border border-slate-700" style={{ background: P.panel }} id="ncfGps"><summary className="cursor-pointer font-bold text-sm">GPS, for outdoors{fix ? <span className="font-normal text-emerald-300"> · ±{fix.acc} m</span> : ""}</summary><div className="space-y-2.5 mt-2">
    <div className="space-y-1.5"><label className="block space-y-1"><span className="text-slate-400">Position from</span><select id="ncfGpsSrc" className={`${inp} w-full`} value={o.src} disabled={on} onChange={(e) => set("src", e.target.value)}><option value="usb">A GPS receiver on USB or Bluetooth</option><option value="net">A phone, live over the Wi-Fi</option><option value="gpx">A phone's recorded track (GPX)</option></select></label>
      {o.src === "usb" && <label className="flex items-center gap-1.5 text-slate-400">Speed<select aria-label="GPS receiver speed" className={inp} value={o.baud} disabled={on} onChange={(e) => set("baud", e.target.value)}>{["4800", "9600", "38400", "115200"].map(b => <option key={b}>{b}</option>)}</select>most use 9600 or 4800</label>}
      {o.src === "net" && <><div className="flex gap-1.5"><input aria-label="Phone address" id="ncfGpsHost" placeholder="192.168.1.20" className={`${inp} flex-1 min-w-0`} value={o.host} disabled={on} onChange={(e) => set("host", e.target.value)} /><input aria-label="Phone port" id="ncfGpsPort" placeholder="port" className={`${inp} w-20`} value={o.port} disabled={on} onChange={(e) => set("port", e.target.value)} /></div><p className="text-slate-500">Use an app that sends NMEA over TCP, such as GPS 2 IP on an iPhone. It shows its address and port. The phone and this Mac must be on the same network.</p></>}
      {o.src !== "gpx" && <div className="flex flex-wrap items-center gap-1.5">{!on ? <button type="button" id="ncfGpsStart" className={btn} onClick={start}><Satellite className="w-3.5 h-3.5" />Connect</button> : <button type="button" id="ncfGpsStop" className={btn} onClick={() => stop()}>Disconnect</button>}
        {fix && <span id="ncfGpsFix" className="mono" style={{ color: fix.acc <= MAX_ACC ? "#6EE7B7" : "#FBBF24" }}>{fix.lat.toFixed(5)}, {fix.lon.toFixed(5)} · {fix.sats} satellites · ±{fix.acc} m</span>}</div>}
      {say && <p className="text-amber-300" role="status" id="ncfGpsSay">{say}</p>}</div>
    {o.src === "gpx" ? <div className="space-y-1.5"><p className="text-slate-400">Start recording a track on the phone, press Start, and walk with both. Then export the track as GPX and open it here.</p>
      <div className="flex flex-wrap items-center gap-1.5"><button type="button" id="ncfGpsRec" className={rec ? btn : go} disabled={busy && !rec} onClick={record}>{rec ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}{rec ? "Stop" : "Start"}</button>
        <input ref={gpx} type="file" accept=".gpx" className="hidden" id="ncfGpsGpx" onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) f.text().then(t => place(t, f.name)); }} />
        <button type="button" className={btn} disabled={!loose.length || rec} onClick={() => gpx.current!.click()}><Upload className="w-3.5 h-3.5" />Open the GPX track</button></div>
      <p id="ncfGpsLoose" className="text-slate-300">{loose.length} reading{loose.length === 1 ? "" : "s"} waiting for a position{loose.length > 0 && !rec && <button type="button" className="ml-2 text-red-300" onClick={() => { if (confirm(`Delete ${loose.length} readings that have no position yet?`)) setSv(s => ({ ...s, loose: [] })); }}>Delete</button>}</p></div>
      : geo && <div className="space-y-1.5"><button type="button" id="ncfGpsRead" className={`${go} w-full justify-center`} disabled={!fix || busy} onClick={readHere}><MapPin className="w-3.5 h-3.5" />Take a reading where I am</button>
        <label className="flex items-center gap-1.5 text-slate-300"><input type="checkbox" id="ncfGpsAuto" checked={auto} disabled={!on} onChange={(e) => { last.current = null; setAuto(e.target.checked); }} />By itself, every<input aria-label="Metres between readings" type="number" min="2" className={`${inp} w-14`} value={o.every} onChange={(e) => set("every", e.target.value)} />m walked</label></div>}
    <div className="space-y-1.5 border-t border-slate-700 pt-2"><b>{sv.image ? "Match the plan to the ground" : "The map"}</b>
      {!sv.image ? (o.src === "gpx" ? <p className="text-slate-400">With no plan loaded, the GPX track makes its own map.</p> : <div className="flex flex-wrap items-center gap-1.5"><button type="button" id="ncfGpsArea" className={btn} disabled={!fix} onClick={openHere}>Make a map around me</button><input aria-label="Map width in metres" type="number" min="50" className={`${inp} w-20`} value={area} onChange={(e) => setArea(e.target.value)} />m wide</div>)
        : <><p className="text-slate-400" id="ncfGpsGeo">{geo ? `Matched${geo.err ? `, to ±${geo.err} m` : ""}. Scale from GPS: 1 m = ${(1 / geo.mPerPx).toFixed(1)} pixels.` : `Stand at a corner you can find on the plan, press Match this spot and click it. Do this at 2 or more corners, far apart (${refs.length} done).`}</p>
          <div className="flex flex-wrap items-center gap-1.5">{o.src !== "gpx" && <button type="button" id="ncfGpsRef" className={btn} disabled={!fix} onClick={() => fix && pickRef({ lat: fix.lat, lon: fix.lon })}><MapPin className="w-3.5 h-3.5" />Match this spot</button>}
            {refs.length > 0 && <button type="button" className={btn} id="ncfGpsRefClear" onClick={() => setSv(s => ({ ...s, refs: [] }))}>Start the match again</button>}</div>
          <div className="flex gap-1.5"><input aria-label="Latitude, longitude" id="ncfGpsTyped" className={`${inp} flex-1 min-w-0`} placeholder="or type 17.96310, 102.61330" value={typed} onChange={(e) => setTyped(e.target.value)} /><button type="button" className={btn} id="ncfGpsTypedOk" disabled={!typed.trim()} onClick={typedAt}>Match</button></div></>}
      {picking && <p className="text-sky-200" id="ncfGpsPick">Now click that spot on the plan. <button type="button" className="underline" onClick={() => pickRef(null)}>Cancel</button></p>}</div>
    <button type="button" id="ncfGpsKml" className={btn} disabled={!sv.points.length || !(geo || sv.points.some(p => p.gps))} onClick={saveKml}><Download className="w-3.5 h-3.5" />Google Earth file (KML)</button>
  </div></details>;
}
