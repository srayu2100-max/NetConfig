// Wi-Fi and LAN test (owner, 6 Dec 2026, with screenshots of a phone speed-test app: "Can we have this test on WIFI testing",
// then chose "Yes, add a Speed test tool"). Three tests, as in those screenshots, run from this computer or phone over
// its Wi-Fi:
// - Speed: download, upload, latency and jitter, with a gauge.
// - Websites: how long each site takes to answer.
// - Video: whether the connection can play a 720p, 1080p and 4K video: time to start, time spent buffering, data used.
// Each result is kept with the place (room, floor) and the Wi-Fi name, so a hotel's Wi-Fi can be checked room by room.
// Owner, 7 Dec 2026: "when testing need to be the step: test speed, web, video; wifi name auto detecting current wifi
// or LAN connecting", and "where the report? I cannot find": the three tests show as steps 1, 2, 3 and Test everything walks
// through them in order; the desktop app finds the connection used now (the Wi-Fi's name, or the cable adapter); when a run ends, a bar offers to save
// it and make the PDF report there and then.
//
// Where the data comes from: with no test server set, the test downloads this app's own page again (no server needed,
// nothing to pay); upload needs a server that accepts data, so it says so. With your own test server (Settings › Test
// server: the small Cloudflare Worker in server/speedtest-worker.js, free on your own Cloudflare account) download,
// upload and latency all use it.
import { useEffect, useRef, useState } from "react";
import { Gauge, Globe, Film, Play, Square, Trash2, Wifi, Cable, FileText, ChevronRight, Check, RefreshCw } from "lucide-react";
import { desktopNet } from "./DesktopNet";
import { saveDocAsk } from "../../pdf/store";
import { makeReport } from "./wifiReport"
import { myServers, addMyServer, removeMyServer, onMyServers, moveOldServers, isWeb, PUBLIC_SERVERS, webPaths, pingAll, pingOf, CF, svKey, setChosenSv } from "./speedServers";
import { parseIperf, pingStats } from "./wifiscan";
import { latencyOf, median, steadyMbps, streamsMbps, warmMs } from "./measure";
import ServerPicker from "./ServerPicker";
import { S } from "../../lib/live";
import { useCol, newId, put, del, me } from "../../suite/data";
import { P, btn } from "../theme";
import { streamRun, STREAM_DEFAULT, watchMs, qLabel, qColor, streamGrade } from "./streamTest";

export const WIFITESTS = "netconfig/d/wifitests";
// Ten websites hosted in ten countries (owner, 20 Dec 2026: "make test web 10 web different server location in different
// country"), near to far from Laos, so the times show how far away the connection still answers quickly. Each line is
// the address, then where it is. Big sites can also answer from a nearby copy (a CDN), so a far one may still be fast.
export const SITES = [["https://www.bcel.com.la/", "Laos"], ["https://www.sanook.com/", "Thailand"], ["https://www.straitstimes.com/", "Singapore"], ["https://www.baidu.com/", "China"],
  ["https://www.yahoo.co.jp/", "Japan"], ["https://www.abc.net.au/", "Australia"], ["https://www.spiegel.de/", "Germany"], ["https://www.bbc.co.uk/", "United Kingdom"],
  ["https://www.craigslist.org/", "United States"], ["https://www.uol.com.br/", "Brazil"]];
// "https://… Country" on each line: the address and, if given, where it is.
export const siteList = (text: string) => String(text || "").split(/\n+/).map(l => l.trim().match(/^(https?:\/\/\S+)\s*(.*)$/)).filter(Boolean).map(m => ({ url: m[1], where: m[2].trim() })).slice(0, 10);
// Bitrates a streaming service asks for (Mbit/s): 720p, 1080p, 4K.
export const VIDEO = [["720p", 5], ["1080p", 8], ["2160p", 25]] as const;
const CLIP = 10, START = 2;   // a 10-second clip; playing starts once 2 seconds are loaded
const now = () => performance.now();
const mbps = (bytes, ms) => ms > 0 ? (bytes * 8) / (ms * 1000) : 0;
const f1 = (n) => n == null || isNaN(n) ? "-" : n >= 100 ? Math.round(n).toString() : n.toFixed(1);
const fmtB = (n) => n == null ? "-" : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`;
// Performance rate of a website (owner's screenshot: 0.63 s 93.7%, 0.93 s 90.7%, 2.09 s 79.1%, 2.64 s 73.6%):
// 100% less 10 points for each second it takes to answer.
export const pr = (ms) => ms == null ? null : Math.max(0, Math.round((100 - ms / 100) * 100) / 100);
const fmtS = (ms) => ms == null ? "-" : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;

// ---------- the test servers (owner: "WiFi test can choose server") ----------
// Cloudflare's public speed test answers the same paths as server/speedtest-worker.js (/__down and /__up) and is free.
// Your own servers are added in the list and kept with NetConfig's settings. There is no "This app" server: in the
// desktop app the page is read from this computer's disk, so it measured the disk, not the network (test, 6 Dec 2026).
export const BUILTIN = [{ name: "Cloudflare speed test (public, free)", url: CF, sv: { ...PUBLIC_SERVERS[0], name: "Cloudflare speed test (public, free)" } }];
// The public web speed test servers around the world (LibreSpeed's, speedServerList.ts; owner, 20 Dec 2026: "test server
// seem to have all server around the world"). They work from a browser too.
export const WORLD = PUBLIC_SERVERS.filter(x => x.paths).map(x => ({ name: `${x.name}, ${x.city}`, url: x.host, sv: x }));
// The iperf3 servers (owner, 20 Dec 2026: the Speed only mode overlapped this test, "I don't want to see overlap"):
// the public ones around the world, and a computer of yours running `iperf3 -s`. The desktop app runs iperf3 for the
// Speed step; Websites and Video still go over the internet (Cloudflare). Keyed iperf3://host:port.
export const WORLD_IPERF = PUBLIC_SERVERS.filter(x => !isWeb(x.host)).map(x => ({ name: `${x.name}, ${x.city}`, url: `iperf3://${svKey(x)}`, sv: x }));
export const isIperf = (x) => !!(x && String(x.url || "").startsWith("iperf3://"));
// Your servers: the one list the Floor heatmap uses too (speedServers.ts), web (https://) and iperf3.
export const yourServers = () => myServers().map(x => ({ name: x.name, url: isWeb(x.host) ? x.host : `iperf3://${svKey(x)}`, sv: x }));
export const serversOf = (cfg?) => [...BUILTIN, ...WORLD, ...WORLD_IPERF, ...yourServers()];
// Automatic: the server that answers fastest, of those that answer (3 tries each, all at once; speedServers.ts pingAll).
export async function pickServer(list) {
  const svs = list.map(x => x.sv || { name: x.name, place: "", host: x.url }); await pingAll(svs); if (svs.some(x => pingOf(x) === undefined)) await pingAll(svs);
  let best = null; list.forEach((x, i) => { const p = pingOf(svs[i]); if (p != null && (!best || p < best.ping)) best = { ...x, ping: p }; });
  return best; }

// ---------- where the test data comes from ----------
export function source(server: string) {
  const s = String(server || "").trim().replace(/\/+$/, "");
  const self = () => { try { return location.href.split("#")[0]; } catch (e) { return ""; } };
  const bust = (u) => `${u}${u.includes("?") ? "&" : "?"}t=${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
  const lib = webPaths(s);
  return {
    server: s,
    // A LibreSpeed server: garbage.php sends ckSize megabytes, empty.php answers pings and takes uploads; ?cors=true lets a page read them.
    down: () => !s ? bust(self()) : lib ? bust(`${s}/${lib[0]}?cors=true&ckSize=25`) : bust(`${s}/__down?bytes=25000000`),
    ping: () => !s ? bust(self()) : lib ? bust(`${s}/${lib[2]}?cors=true`) : bust(`${s}/__down?bytes=0`),
    pingMethod: s ? "GET" : "HEAD",
    up: !s ? null : lib ? `${s}/${lib[1]}?cors=true` : `${s}/__up`,
  };
}

// Reads from the source again and again for `ms`, `streams` at a time; onBytes(total, elapsed) as data comes in.
// The speed is worked out after the warm-up (measure.ts): mbps in the answer, and the live gauge follows the same rule.
export async function pull(src, ms, streams, onBytes, stop) {
  const t0 = now(), samples: [number, number][] = [[0, 0]], warm = warmMs(ms); let total = 0, err = null;
  const one = async () => { while (now() - t0 < ms && !stop.current) {
    try { const r = await fetch(src.down(), { cache: "no-store" }); if (!r.ok || !r.body) throw new Error(`The test server answered ${r.status}.`); const rd = r.body.getReader();
      for (;;) { const { value, done } = await rd.read(); if (done) break; total += value.length; const t = now() - t0; samples.push([t, total]); onBytes(total, t, steadyMbps(samples, warm)); if (now() - t0 >= ms || stop.current) { try { await rd.cancel(); } catch (e) {} break; } } }
    catch (e) { err = e; break; } } };
  await Promise.all(Array.from({ length: streams }, one));
  if (!total && err) throw err; return { bytes: total, ms: now() - t0, mbps: steadyMbps(samples, warm) };
}

// 1 request to open the connection, then n more; latency and jitter from those n (measure.ts latencyOf).
export async function latency(src, n = 20) {
  const xs = [];
  for (let i = 0; i <= n; i++) { const t = now(); try { const r = await fetch(src.ping(), { method: src.pingMethod, cache: "no-store" }); await r.arrayBuffer().catch(() => {}); xs.push(now() - t); } catch (e) { if (!xs.length && i > 2) throw e; } }
  const l = latencyOf(xs); if (!l) throw new Error("No answer from the test server.");
  return { ping: l.ping, jitter: l.jitter };
}

// Bufferbloat (owner, 20 Dec 2026, from an online tools list: "Bufferbloat Test"): the latency while the line is busy.
// A router with big queues keeps the speed high but makes every packet wait behind the download, so video calls and
// games lag although the speed test looks fine. Pings run beside the download and the upload; the grade is how much
// latency the load added (the median), on the scale bufferbloat tests use: under 5 ms A+, 30 A, 60 B, 200 C, 400 D, else F.
export function loadedPings(src, stop, busy: { current: boolean }) {
  const xs: number[] = [];
  const run = (async () => { await new Promise(r => setTimeout(r, 600));
    while (busy.current && !stop.current) { const t = now(); try { const r = await fetch(src.ping(), { method: src.pingMethod, cache: "no-store" }); await r.arrayBuffer().catch(() => {}); xs.push(now() - t); } catch (e) {} await new Promise(r => setTimeout(r, 150)); } })();
  return { done: async () => { busy.current = false; await run; return median(xs); } };
}
export const bloatGrade = (added: number | null) => added == null ? "" : added < 5 ? "A+" : added < 30 ? "A" : added < 60 ? "B" : added < 200 ? "C" : added < 400 ? "D" : "F";
export const BLOAT_SAYS = { "A+": "No bufferbloat: calls and games stay smooth while the line is busy.", A: "Very little bufferbloat: calls stay smooth while someone downloads.",
  B: "Some bufferbloat: video calls may stutter a little during big downloads.", C: "Bufferbloat: calls and games lag when the line is busy. Turn on SQM / Smart Queue (fq_codel or CAKE) on the router, set a little under the line speed.",
  D: "Bad bufferbloat: calls break up whenever someone downloads. Turn on SQM / Smart Queue on the router.", F: "Severe bufferbloat: the line is close to unusable for calls while busy. Turn on SQM / Smart Queue on the router." };

// Each upload counts only once the server has said it got all of it, so no byte is counted that didn't arrive. Each
// stream starts with 64 KB and doubles (up to 8 MB) while an upload takes under a quarter second: a slow line gets
// small uploads (a 2 MB one took 16 s at 1 Mbit/s, longer than the test) and a fast one isn't slowed by asking again
// and again. The speed leaves out the warm-up and adds up the streams (measure.ts streamsMbps).
export async function upload(src, ms, onBytes, stop, streams = 3) {
  const chunk = new Uint8Array(1 << 16); crypto.getRandomValues(chunk);
  const t0 = now(), samples: [number, number][] = [[0, 0]], reqs: [number, number, number, number][] = [], warm = warmMs(ms); let total = 0;
  const one = async (n) => { let k = 1; while (now() - t0 < ms && !stop.current) { const body = new Blob(Array.from({ length: k }, () => chunk)), ts = now() - t0;
    const r = await fetch(src.up, { method: "POST", body, cache: "no-store" }); if (!r.ok) throw new Error(`The test server answered ${r.status}.`); await r.arrayBuffer().catch(() => {});
    total += body.size; const t = now() - t0; samples.push([t, total]); reqs.push([n, ts, t, body.size]); onBytes(total, t, steadyMbps(samples, warm)); if (t - ts < 250 && k < 128) k *= 2; } };
  await Promise.all(Array.from({ length: streams }, (_, n) => one(n))); return { bytes: total, ms: now() - t0, mbps: streamsMbps(reqs, warm) };
}

// ---------- the video test: plays a clip at the given bitrate from what arrives, and counts the waiting ----------
// samples: [elapsed ms, total bytes] as the download went. Returns time to start, buffering after the start, a rate
// (the clip's length over the time it took to watch it), and track: [wall ms, "load" | "play" | "stall", seconds
// played] at each change, which the player below replays. done: the download has ended (otherwise, while the test is
// still running, a stall at the end of the samples only means "not yet").
export function playback(samples: [number, number][], rateMbps: number, clip = CLIP, start = START, done = true) {
  const need = (sec) => (rateMbps * 1e6 / 8) * sec, at = (bytes) => { const s = samples.find(([, b]) => b >= bytes); return s ? s[0] : null; };
  const track: [number, string, number][] = [[0, "load", 0]];
  const first = at(need(start)); if (first == null) return { initial: null, buffering: null, rate: 0, track, pending: !done };
  let t = first, played = 0, stall = 0, step = 50, state = "play", i = 0, have = 0; track.push([first, "play", 0]);
  while (played < clip) { while (i < samples.length && samples[i][0] <= t) have = samples[i++][1];
    const bufferedSec = have / need(1);
    if (bufferedSec > played + 0.05 || bufferedSec >= clip) { if (state !== "play") track.push([t, state = "play", played]); played = Math.min(clip, played + step / 1000); }
    else { if (state !== "stall") track.push([t, state = "stall", played]); stall += step; if (t > samples[samples.length - 1][0] + 1) { stall += 1e9; break; } }
    t += step; }
  if (stall >= 1e9) return { initial: first, buffering: null, rate: 0, track, pending: !done };
  track.push([t, "end", clip]);
  return { initial: first, buffering: stall, rate: Math.round((clip * 1000) / (clip * 1000 + first + stall) * 10000) / 100, track, pending: false };
}

// One download for every quality (owner, 7 Dec 2026: 1080p and 4K came back "-" while each quality took its own 30 s
// download in turn): two streams at once, as a video app uses, until 4K's 10 seconds have arrived or 25 s pass.
// onTick(samples) every quarter second, so the table and the player follow it live ("need to have real time update").
async function videoDownload(src, stop, onTick) {
  const bytes = (VIDEO[VIDEO.length - 1][1] * 1e6 / 8) * CLIP, samples: [number, number][] = [[0, 0]], t0 = now(); let total = 0, err = null, last = 0;
  const one = async () => { while (total < bytes && now() - t0 < 25000 && !stop.current) {
    try { const r = await fetch(src.down(), { cache: "no-store" }); if (!r.ok || !r.body) throw new Error(`The test server answered ${r.status}.`); const rd = r.body.getReader();
      for (;;) { const { value, done } = await rd.read(); if (done) break; total += value.length; samples.push([now() - t0, total]);
        if (now() - last > 250) { last = now(); onTick(samples.slice()); }
        if (total >= bytes || now() - t0 >= 25000 || stop.current) { try { await rd.cancel(); } catch (e) {} break; } } }
    catch (e) { err = e; break; } } };
  await Promise.all([one(), one()]); if (total <= 0 && err) throw err; return samples;
}
// The download stops at 25 s. On a connection slower than about 12 Mbit/s, 4K's 10 seconds haven't all arrived by
// then, and 4K came back "didn't finish", 0 % (owner, 8 Dec 2026: "4K video test have issue not run"). So when the
// download ended at the time limit, the rest arrives at the speed of its last 5 seconds: every quality gets its time to
// start, its waiting and its rate, and the player plays to the end. est: the speed used, when the rest was worked out.
export function extend(samples: [number, number][], upto: number) {
  const n = samples.length - 1, [tEnd, bEnd] = samples[n]; if (bEnd >= upto) return { samples, est: null };
  const back = samples.find(([t]) => t >= tEnd - 5000) || samples[0], perMs = tEnd - back[0] > 500 ? (bEnd - back[1]) / (tEnd - back[0]) : bEnd / Math.max(1, tEnd);
  if (!(perMs > 0)) return { samples, est: null };
  const out = samples.slice(); for (let t = tEnd + 250, b = bEnd; b < upto; t += 250) { b = Math.min(upto, b + perMs * 250); out.push([t, b]); }
  return { samples: out, est: perMs * 8 / 1000 };
}
const videoOf = (samples, rate, done) => { const need = (rate * 1e6 / 8) * CLIP, total = samples.length ? samples[samples.length - 1][1] : 0; return { ...playback(samples, rate, CLIP, START, done), data: Math.min(need, total) }; };
// How a quality plays: smoothly (it never stops after starting, and starts within 5 s), stops now and then (under 2 s
// of waiting in all), or a lot. The highest quality that plays smoothly is the one to name.
export const smooth = (v) => !!v && !v.err && !v.pending && v.buffering === 0 && v.initial != null && v.initial < 5000;
export const grade = (v) => !v || v.err || v.pending ? "" : smooth(v) ? "good" : v.buffering != null && v.buffering < 2000 ? "some" : "bad";
export const bestQuality = (video) => { let best = null; for (const [k] of VIDEO) if (video && smooth(video[k])) best = k; return best; };
const QLABEL = { "720p": "HD 720p", "1080p": "Full HD 1080p", "2160p": "4K 2160p" };

// ---------- the gauge ----------
function Dial({ value, label, busy }) {
  // 0 to 1000 Mbit/s on a log scale, as speed-test gauges do (a few Mbit/s still moves the needle).
  const pct = Math.max(0, Math.min(1, Math.log10(1 + (value || 0)) / 3)), a0 = -225, a1 = 45, ang = a0 + (a1 - a0) * pct, r = 80, cx = 100, cy = 100;
  const pt = (deg, rr) => [cx + rr * Math.cos(deg * Math.PI / 180), cy + rr * Math.sin(deg * Math.PI / 180)];
  const arc = (from, to) => { const [x0, y0] = pt(from, r), [x1, y1] = pt(to, r); return `M${x0} ${y0} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
  return <svg viewBox="0 0 200 170" className="w-64 h-56" role="img" aria-label={`${label}: ${f1(value)} megabits per second`}>
    <path d={arc(a0, a1)} stroke="#334155" strokeWidth="14" fill="none" strokeLinecap="round" />
    {pct > 0 && <path d={arc(a0, ang)} stroke="#22C55E" strokeWidth="14" fill="none" strokeLinecap="round" />}
    {[[0, "0"], [1, "10"], [2, "100"], [3, "1G"]].map(([k, t]: any) => { const [x, y] = pt(a0 + (a1 - a0) * (k / 3), 104); return <text key={t} x={x} y={y} fill="#94A3B8" fontSize="10" textAnchor="middle">{t}</text>; })}
    <text x="100" y="98" fill="#fff" fontSize="30" fontWeight="700" textAnchor="middle" data-dial>{busy && value == null ? "…" : f1(value)}</text>
    <text x="100" y="116" fill="#94A3B8" fontSize="11" textAnchor="middle">Mbit/s · {label}</text></svg>;
}

export function WifiTest({ cfg, saveCfg, setNote }) {
  const rows = (useCol(WIFITESTS) || []).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const [tab, setTab] = useState("speed"), [busy, setBusy] = useState(""), [live, setLive] = useState({ v: null, label: "Download" });
  const [kind, setKind] = useState("wifi"), [res, setRes] = useState<any>({}), [place, setPlace] = useState(""), [net, setNet] = useState(""), [sites, setSites] = useState(SITES.map(([u, w]) => `${u} ${w}`).join("\n")), stop = useRef(false), all = useRef(false);
  const [liveV, setLiveV] = useState(null), [stLive, setStLive] = useState(null), [stUrl, setStUrl] = useState(cfg.streamUrl || STREAM_DEFAULT), stVideo = useRef<HTMLVideoElement>(null);
  const [detected, setDetected] = useState(""), [done, setDone] = useState(false), picked = useRef(false);
  // The connection this computer uses now (desktop app): the Wi-Fi it is on, or else a cable (LAN) adapter with an
  // address. Fills in Connection and the name, unless something else was chosen or typed.
  const detect = async (force = false) => { const N = desktopNet(); if (!N) return;
    let ssid = ""; try { const r = N.wifi && N.wifi.scan ? await N.wifi.scan() : null; ssid = r && r.ok && r.connected ? String(r.connected) : ""; } catch (e) {}
    let lan = ""; if (!ssid) { try { const ifs = (N.interfaces ? await N.interfaces() : []) || [];
      const x = ifs.find(i => i && i.ip && !/^169\.254\./.test(i.ip) && !/wi-?fi|wlan|wlp|wireless|airport|awdl|utun|tun|tap|vethernet|vmnet|vbox|virtual|docker|br-|bridge|tailscale|zerotier|zt|wg|ppp|loopback|^lo/i.test(i.name));
      lan = x ? `${x.name} (${x.ip})` : ""; } catch (e) {} }
    const k = ssid ? "wifi" : lan ? "lan" : "", name = ssid || lan; setDetected(name);
    if (!k) { if (force) setNote("No Wi-Fi or cable connection was found on this computer."); return; }
    if (force || !picked.current) { setKind(k); setNet(n => force || !n.trim() || n === detected ? name : n); } };
  useEffect(() => { detect(); }, []);
  const [, setSvTick] = useState(0);
  useEffect(() => { const moved = moveOldServers(cfg); if (moved) saveCfg(moved); return onMyServers(() => setSvTick(t => t + 1)); }, []);
  const servers = serversOf(cfg), choice = servers.some(x => x.url && x.url === cfg.speedChoice) ? cfg.speedChoice : "auto", [auto, setAuto] = useState(null), [addSv, setAddSv] = useState(null);
  const chosen = choice === "auto" ? auto : servers.find(x => x.url === choice) || BUILTIN[0], src = source(chosen && !isIperf(chosen) ? chosen.url : BUILTIN[0].url);
  // An iperf3 server: the desktop app runs iperf3 both ways and 10 pings (as the Floor heatmap does). A public one busy on
  // one port is tried on the next (3 ports at most).
  const runIperf = async (r, sv) => { const N = desktopNet(), A = N && N.wifi; r.downData = null; r.bloat = "";
    if (!A || !A.speed) { r.err = "An iperf3 server needs the NetConfig desktop app, which runs iperf3. In a browser, choose a web server (Automatic, Cloudflare or one around the world)."; return r; }
    const n = sv.ports ? sv.ports[1] - sv.ports[0] + 1 : 1, s0 = Math.floor(Math.random() * n), ports = sv.ports ? [0, 1, 2].slice(0, Math.min(3, n)).map(i => sv.ports[0] + (s0 + i) % n) : [+sv.port || 5201];
    for (const port of ports) { setBusy("Download"); setLive({ v: null, label: "Download" });
      const x = await A.speed({ host: sv.host, port, seconds: 8, streams: 4 });
      if (!x || !x.ok) { r.err = (x && x.message) || "The iperf3 test didn't run."; return r; }
      const d = parseIperf(x.down), u = parseIperf(x.up), ps = pingStats(x.pings || []), e = (d && d.err) || (u && u.err);
      if (e && /busy/i.test(e)) continue;
      if (e) { r.err = `iperf3: ${e}`; return r; }
      Object.assign(r, { down: d ? d.bps / 1e6 : null, up: u ? u.bps / 1e6 : null, ping: ps.avg, jitter: ps.jitter, upErr: u ? null : "not tested" }); setRes({ ...r }); return r; }
    r.err = `${sv.name} is busy with someone else's test. Choose another server, or try again in a minute.`; return r; };
  const runSpeed = async (r) => { if (all.current) setTab("speed"); if (isIperf(chosen)) return runIperf(r, chosen.sv);
    setBusy("Latency"); setLive({ v: null, label: "Latency" }); try { Object.assign(r, await latency(src)); } catch (e) { r.err = (e && e.message) || "No answer."; return r; } setRes({ ...r });
    setBusy("Download"); setLive({ v: null, label: "Download" });
    const lp = loadedPings(src, stop, { current: true });
    const d = await pull(src, 8000, 3, (b, ms, v) => ms > 300 && setLive({ v, label: "Download" }), stop); r.down = d.mbps; r.downData = d.bytes; r.downPing = await lp.done(); setRes({ ...r });
    if (src.up) { setBusy("Upload"); setLive({ v: null, label: "Upload" }); const lu = loadedPings(src, stop, { current: true });
      try { const u = await upload(src, 8000, (b, ms, v) => ms > 300 && setLive({ v, label: "Upload" }), stop); r.up = u.mbps; } catch (e) { r.upErr = (e && e.message) || "Upload failed."; } r.upPing = r.up != null ? await lu.done() : (await lu.done(), null); }
    else r.upErr = "Upload needs your own test server (Settings › Test server).";
    const worst = Math.max(r.downPing ?? -1, r.upPing ?? -1); r.bloat = worst >= 0 && r.ping != null ? bloatGrade(Math.max(0, worst - r.ping)) : "";
    setRes({ ...r }); return r; };
  const runSites = async (r) => { if (all.current) setTab("web"); setBusy("Websites"); r.web = [];
    for (const { url: u, where } of siteList(sites)) { if (stop.current) break; const t = now();
      try { await fetch(u, { mode: "no-cors", cache: "no-store" }); r.web.push({ url: u, where, ms: now() - t }); } catch (e) { r.web.push({ url: u, where, ms: null, why: now() - t < 50 ? "blocked by this page" : "no answer" }); }
      setRes({ ...r }); } return r; };
  // The video test: one download, every quality worked out from it as it arrives (live), then the player replays it.
  // First the real streaming video, then the download that works out each quality.
  const runVideo = async (r) => { if (all.current) setTab("video"); r.video = {}; r.stream = null; setBusy("Video"); setLiveV(null); setRes({ ...r });
    setStLive({ initial: null, played: 0, stalls: 0, waiting: true, est: null, ahead: 0 });
    const u = /^https?:\/\/\S+$/.test(stUrl.trim()) ? stUrl.trim() : STREAM_DEFAULT;
    try { if (!stVideo.current) throw new Error("The video player isn't on the page."); r.stream = await streamRun(stVideo.current, u, stop, (x) => setStLive(x), r.down ?? null); } catch (e) { r.stream = { err: (e && e.message) || "The video didn't play." }; }
    setStLive(null); setRes({ ...r }); if (stop.current) return r;
    const show = (got, done) => { const v: any = {}, top = (VIDEO[VIDEO.length - 1][1] * 1e6 / 8) * CLIP, x = done && !stop.current ? extend(got, top) : { samples: got, est: null }, samples = x.samples;
      for (const [k, rate] of VIDEO) { v[k] = videoOf(samples, rate, done); if (x.est != null && (rate * 1e6 / 8) * CLIP > got[got.length - 1][1]) v[k].est = x.est; } r.video = v;
      // live: the quality a video app would pick from the last second's speed, and whether it would be waiting
      const n = samples.length - 1, tEnd = samples[n][0], back = samples.find(([t]) => t >= tEnd - 1000) || samples[0], mb = tEnd - back[0] > 200 ? ((samples[n][1] - back[1]) * 8) / ((tEnd - back[0]) * 1000) : 0;
      const q = done ? null : mb >= 25 * 1.2 ? "2160p" : mb >= 8 * 1.2 ? "1080p" : mb >= 5 * 1.2 ? "720p" : "360p";
      setLiveV(done ? null : { q, mbps: mb, stall: mb < 1.5, t: tEnd }); setRes({ ...r }); };
    try { const samples = await videoDownload(src, stop, (sm) => show(sm, false)); show(samples, true); }
    catch (e) { for (const [k] of VIDEO) r.video[k] = { err: (e && e.message) || "failed" }; setLiveV(null); setRes({ ...r }); }
    return r; };
  const go = async (which) => { if (busy) return; stop.current = false; all.current = which === "all"; setDone(false); let r: any = { ...(which === "all" ? {} : res) };
    try { if (choice === "auto" && !auto && which !== "web") { setBusy("Choosing a server"); const b = await pickServer(servers.filter(x => !isIperf(x))); if (!b) throw new Error("No test server answered."); setAuto(b); Object.assign(src, source(b.url)); r.server = b.name; }
      else r.server = chosen ? chosen.name : BUILTIN[0].name; if (which === "all" || which === "speed") r = await runSpeed(r); if ((which === "all" || which === "web") && !stop.current) r = await runSites(r); if ((which === "all" || which === "video") && !stop.current) r = await runVideo(r); }
    catch (e) { r.err = (e && e.message) || "The test stopped."; }
    setRes({ ...r }); setBusy(""); setLive({ v: r.down ?? null, label: "Download" }); if (!r.err && !stop.current) setDone(true); all.current = false; };
  const save = async (quiet = false) => { if (!res.down && !res.web && !res.video && !res.stream) { setNote("Run a test first."); return null; }
    const rec = { hotel: S.adminScope ?? 0, kind, place: place.trim(), network: net.trim(), at: new Date().toISOString(), by: me(), server: res.server || (chosen ? chosen.name : BUILTIN[0].name),
      down: res.down ?? null, up: res.up ?? null, ping: res.ping ?? null, jitter: res.jitter ?? null, bloat: res.bloat || null, downPing: res.downPing ?? null, upPing: res.upPing ?? null, web: res.web || null, video: res.video ? Object.fromEntries(Object.entries(res.video).map(([k, v]: any) => [k, v && !v.err ? { rate: v.rate, initial: v.initial, buffering: v.buffering, data: v.data } : v])) : null,
      stream: res.stream ? (({ title, url, initial, buffering, stalls, played, rate, top, main, mbps, data, err }) => ({ title, url, initial, buffering, stalls, played, rate, top, main, mbps: mbps ?? null, data, err: err || null }))(res.stream) : null }; await put(WIFITESTS, newId(), rec, `NetConfig ${kind === "lan" ? "LAN" : "Wi-Fi"} test ${place || ""}`.trim()); setDone(false); if (!quiet) setNote("The result is saved in the history below."); return rec; };
  // The reports (wifiReport.ts): the summary, or a page for each place (or only the chosen one), saved in My Documents.
  const places: string[] = [...new Set<string>(rows.map(r => String((r.place || "Not named")).trim() || "Not named"))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const [rp, setRp] = useState("summary");
  const report = async (extra = null, pick = rp) => { const all = extra ? [extra, ...rows] : rows; if (!all.length) return setNote("Save at least one result first.");
    const mode = pick === "summary" ? "summary" : "places", only = pick.startsWith("p:") ? pick.slice(2) : "";
    const name = `${mode === "summary" ? "Wi-Fi and LAN summary report" : only ? `Wi-Fi and LAN report ${only}` : "Wi-Fi and LAN report by location"} ${new Date().toISOString().slice(0, 10)}.pdf`.replace(/[\\/:*?"<>|]/g, "_");
    try { const blob = makeReport(all, { mode, only, hotel: (S.HOTELS || [])[S.adminScope ?? 0] || "", by: me() });
      const r = await saveDocAsk(new File([blob], name, { type: "application/pdf" }), { tool: "NetConfig" }); setNote(r ? `${r.name} is saved in your Downloads folder.` : `${name} wasn't saved.`); }
    catch (e) { setNote((e && e.message) || "The report couldn't be made."); } };
  const saveAndReport = async () => { const rec = await save(true); if (rec) await report(rec, rec.place ? `p:${rec.place}` : "summary"); };
  const Tab = ({ k, I, l }) => <button type="button" data-wt={k} onClick={() => setTab(k)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-t text-xs" style={tab === k ? { background: P.panel, border: `1px solid ${P.line}`, borderBottom: "none", color: "#4ADE80", fontWeight: 600 } : { color: "#94A3B8" }}><I className="w-3.5 h-3.5" />{l}</button>;
  const cell = "px-2 py-1.5";
  return <div className="p-4 space-y-4 text-xs text-slate-200" id="ncfWifi">
    <div className="flex flex-wrap items-end gap-3">
      <div className="space-y-1" role="radiogroup" aria-label="Connection"><span className="block text-slate-400">Connection</span><div className="flex">
        {[["wifi", "Wi-Fi", Wifi], ["lan", "LAN cable", Cable]].map(([k, l, I]: any, i) => <button key={k} type="button" role="radio" aria-checked={kind === k} data-kind={k} onClick={() => { picked.current = true; setKind(k); }} className={`h-8 px-3 inline-flex items-center gap-1.5 border border-slate-600 ${i ? "rounded-r" : "rounded-l"} ${kind === k ? "bg-emerald-700 text-white" : "text-slate-300"}`}><I className="w-3.5 h-3.5" />{l}</button>)}</div></div>
      <label className="space-y-1"><span className="block text-slate-400">Location</span><input aria-label="Location" className="nc2-in h-8 rounded px-2.5 w-48" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Room 305, Lobby, 3rd floor" /></label>
      <label className="space-y-1"><span className="block text-slate-400">{kind === "lan" ? "Switch and port" : "Wi-Fi name"}</span><span className="flex gap-1"><input aria-label="Network name" className="nc2-in h-8 rounded px-2.5 w-48" value={net} onChange={(e) => setNet(e.target.value)} placeholder={kind === "lan" ? "SW-FL3-1 Gi1/0/12" : desktopNet() ? "Finding the Wi-Fi…" : "Guest-WiFi"} />
        {desktopNet() && <button type="button" id="ncfWifiDetect" title="Find the connection this computer uses now (Wi-Fi or cable)" aria-label="Find the connection this computer uses now" className={`${btn} px-2`} onClick={() => detect(true)}><RefreshCw className="w-3.5 h-3.5" /></button>}</span>
        {detected && net === detected && <span className="block text-[10px] text-emerald-400" id="ncfWifiDetected">Found by itself: {kind === "lan" ? "the cable connection" : "the Wi-Fi"} this computer uses now</span>}</label>
      <div className="space-y-1"><span className="block text-slate-400">Test server</span><ServerPicker id="ncfWifiServer" showKind rows={servers.map(x => ({ key: x.url, sv: x.sv || { name: x.name, place: "Your web speed test", host: x.url, mine: true }, label: x.url === CF ? "Cloudflare" : x.sv && x.sv.city ? x.sv.name : x.name }))} value={choice} disabled={!!busy}
        autoText={`the fastest that answers${auto ? ` (${auto.name})` : ""}`} onPick={(k) => { setAuto(null); setChosenSv(k); saveCfg({ ...cfg, speedChoice: k }); }} onAdd={() => setAddSv({ name: "", url: "" })} /></div>
      <span className="flex gap-2 ml-auto">{!busy ? <button type="button" id="ncfWifiAll" onClick={() => go("all")} className="h-8 px-4 rounded text-white font-semibold bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5"><Play className="w-3.5 h-3.5" />Test everything</button>
        : <button type="button" id="ncfWifiStop" onClick={() => { stop.current = true; }} className="h-8 px-4 rounded text-white font-semibold bg-red-600 hover:bg-red-500 inline-flex items-center gap-1.5"><Square className="w-3.5 h-3.5" />Stop ({busy})</button>}
        <button type="button" id="ncfWifiSave" className={btn} disabled={!!busy} onClick={() => save()}>Save result</button>
        <button type="button" id="ncfWifiReportTop" className={btn} disabled={!!busy || !rows.length} onClick={() => report()} title="The report of the saved results (choose which in History below)"><FileText className="w-3.5 h-3.5" />Report (PDF)</button></span></div>
    {addSv && <div className="flex flex-wrap items-end gap-2 rounded p-3 border border-slate-700" style={{ background: P.bg }} id="ncfWifiAdd">
      <label className="space-y-1"><span className="block text-slate-400">Name</span><input aria-label="Server name" className="nc2-in h-8 rounded px-2.5 w-48" value={addSv.name} onChange={(e) => setAddSv({ ...addSv, name: e.target.value })} placeholder="Our Cloudflare" /></label>
      <label className="space-y-1"><span className="block text-slate-400">Address</span><input aria-label="Server address" className="nc2-in h-8 rounded px-2.5 w-80 mono" value={addSv.url} onChange={(e) => setAddSv({ ...addSv, url: e.target.value })} placeholder="10.99.0.5 or https://speed.example.com" /></label>
      {addSv.url.trim() && !isWeb(addSv.url.trim()) && <label className="space-y-1"><span className="block text-slate-400">iperf3 port</span><input aria-label="Server port" className="nc2-in h-8 rounded px-2.5 w-20 mono" value={addSv.port ?? "5201"} onChange={(e) => setAddSv({ ...addSv, port: e.target.value.replace(/\D/g, "") })} /></label>}
      <button type="button" id="ncfWifiAddSave" className={`${btn} nc2-pri`} disabled={!(/^https:\/\/[^\s/]+/.test(addSv.url.trim()) || /^[\w.:-]+$/.test(addSv.url.trim()))} onClick={() => { const h = addSv.url.trim().replace(/\/+$/, ""), web = isWeb(h);
        const x = { name: addSv.name.trim() || h.replace(/^https:\/\//, ""), place: web ? "Your web speed test" : "Your network (iperf3)", host: h, port: web ? "" : (String(addSv.port || "").replace(/\D/g, "") || "5201") };
        const k = web ? h : `iperf3://${svKey(x)}`; addMyServer(x); setChosenSv(k); saveCfg({ ...cfg, speedChoice: k }); setAddSv(null); setAuto(null); }}>Add</button>
      <button type="button" className={btn} onClick={() => setAddSv(null)}>Cancel</button>
      {yourServers().length > 0 && <span className="w-full text-slate-500">Yours: {yourServers().map(x => <button key={x.url} type="button" className="ml-2 text-slate-300 hover:text-red-400" title="Remove" onClick={() => { removeMyServer(x.sv); if (cfg.speedChoice === x.url) { setChosenSv("auto"); saveCfg({ ...cfg, speedChoice: "auto" }); } }}>{x.name} ×</button>)}</span>}
      <span className="w-full text-slate-500">A web server answers /__down and /__up (server/speedtest-worker.js deploys free on your own Cloudflare). An address with no https:// is an iperf3 server: a computer in the building running <span className="mono">iperf3 -s</span>, tested by the desktop app.</span></div>}
    <p className="text-slate-500">{choice === "auto" && !auto ? "Automatic tries every server in the list and uses the one that answers fastest." : `Uses ${chosen ? chosen.name : src.server}.`} {isIperf(chosen) ? " Websites and Video still go over the internet (Cloudflare)." : ""} Run it on the laptop connected to the Wi-Fi, or plugged into the LAN port, that you want to check. For a test inside your own network with no internet, choose an iperf3 server in Test server (desktop app).</p>
    <div className="flex items-center gap-1 flex-wrap" id="ncfWifiSteps" style={{ borderBottom: `1px solid ${P.line}` }}>{([["speed", Gauge, "Speed", res.down != null], ["web", Globe, "Websites", !!res.web], ["video", Film, "Video", !!(res.video && Object.keys(res.video).length) || !!res.stream]] as any[]).map(([k, I, l, ok], i) => {
      const run = busy && (k === "speed" ? ["Latency", "Download", "Upload", "Choosing a server"].includes(busy) : k === "web" ? busy === "Websites" : busy === "Video");
      return <span key={k} className="flex items-center gap-1">{i > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-600" />}
        <button type="button" data-wt={k} data-step={ok ? "done" : run ? "running" : "waiting"} onClick={() => setTab(k)} className="flex items-center gap-2 px-3 py-1.5 rounded-t text-xs" style={tab === k ? { background: P.panel, border: `1px solid ${P.line}`, borderBottom: "none", color: "#4ADE80", fontWeight: 600 } : { color: "#94A3B8" }}>
          <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${ok ? "bg-emerald-600 text-white" : run ? "bg-sky-600 text-white animate-pulse" : "bg-slate-700 text-slate-300"}`}>{ok ? <Check className="w-3 h-3" /> : i + 1}</span><I className="w-3.5 h-3.5" />{l}</button></span>; })}
      <span className="ml-auto text-slate-500 pb-1">Test everything runs 1, 2 and 3 in order.</span></div>
    {done && <div className="flex flex-wrap items-center gap-3 rounded p-3 border border-emerald-700" style={{ background: "#052e1a" }} id="ncfWifiDone">
      <Check className="w-4 h-4 text-emerald-400" /><span className="text-emerald-200 font-semibold">Test finished{place.trim() ? ` for ${place.trim()}` : ""}.</span><span className="text-slate-300">Save it to the history, and make the PDF report:</span>
      <button type="button" id="ncfWifiSaveReport" className={`${btn} nc2-pri`} onClick={saveAndReport}><FileText className="w-3.5 h-3.5" />Save and make the report (PDF)</button>
      <button type="button" className={btn} onClick={() => save()}>Save only</button></div>}
    {res.err && <p role="alert" className="text-red-400 font-semibold">{res.err}</p>}
    {tab === "speed" && <div className="flex flex-wrap items-center gap-6">
      <Dial value={busy === "Download" || busy === "Upload" ? live.v : res.down ?? null} label={busy === "Upload" ? "Upload" : "Download"} busy={!!busy} />
      <div className="grid grid-cols-2 gap-3 min-w-[280px]" id="ncfWifiSpeed">
        {[["Download", res.down != null ? `${f1(res.down)} Mbit/s` : "-"], ["Upload", res.up != null ? `${f1(res.up)} Mbit/s` : res.upErr ? "not tested" : "-"], ["Latency", res.ping != null ? `${f1(res.ping)} ms` : "-"], ["Jitter", res.jitter != null ? `${f1(res.jitter)} ms` : "-"]].map(([k, v]) =>
          <div key={k} className="rounded p-3 border border-slate-700" style={{ background: P.bg }}><div className="text-slate-400">{k}</div><div className="text-lg font-bold text-white" data-wv={k}>{v}</div></div>)}
        {res.bloat && (() => { const c = /^A/.test(res.bloat) ? "#34D399" : res.bloat === "B" ? "#A3E635" : res.bloat === "C" ? "#FBBF24" : "#F87171", add = (x) => x == null || res.ping == null ? "-" : `+${Math.max(0, Math.round(x - res.ping))} ms`;
          return <div className="col-span-2 rounded p-3 border flex items-center gap-3" style={{ background: P.bg, borderColor: c + "66" }} id="ncfBloat"><span className="grid place-items-center w-12 h-12 rounded-xl text-xl font-black flex-none" style={{ background: c + "22", color: c }} data-wv="Bufferbloat">{res.bloat}</span>
            <div className="min-w-0"><div className="font-semibold text-white">Bufferbloat: latency while busy</div><div className="text-slate-400">Download {add(res.downPing)} · Upload {add(res.upPing)} over the {f1(res.ping)} ms at rest</div><div className="text-slate-300 mt-0.5">{BLOAT_SAYS[res.bloat]}</div></div></div>; })()}
        {res.upErr && <p className="col-span-2 text-amber-400">{res.upErr}</p>}
        <button type="button" data-wrun="speed" disabled={!!busy} onClick={() => go("speed")} className={`${btn} col-span-2 justify-center`}><Play className="w-3.5 h-3.5" />Test speed only</button></div></div>}
    {tab === "web" && <div className="grid gap-4 md:grid-cols-2">
      <label className="space-y-1"><span className="block text-slate-400">Websites to load, up to 10 (one per line: the address, then the country)</span><textarea aria-label="Websites" rows={10} className="w-full nc2-in rounded px-2.5 py-1.5 mono" value={sites} onChange={(e) => setSites(e.target.value)} /></label>
      <div className="space-y-2"><table className="w-full" id="ncfWifiWeb"><thead><tr className="text-slate-400"><th className={cell}>Website</th><th className={cell}>Country</th><th className={cell}>Time</th><th className={cell} title="Performance rate: 100% less 10 points for each second">PR</th></tr></thead>
        <tbody>{(res.web || []).map(w => <tr key={w.url}><td className={`${cell} mono`}>{w.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</td><td className={cell} data-where={w.url}>{w.where || "-"}</td><td className={`${cell} ${w.ms == null ? "text-amber-400" : w.ms < 1000 ? "text-emerald-400" : w.ms < 3000 ? "text-amber-300" : "text-red-400"}`}>{w.ms == null ? w.why : `${(w.ms / 1000).toFixed(2)} s`}</td><td className={`${cell} font-semibold`} data-pr={w.url}>{w.ms == null ? "-" : `${pr(w.ms).toFixed(2)} %`}</td></tr>)}
          {!res.web && <tr><td colSpan={4} className={`${cell} text-slate-500`}>Not tested yet.</td></tr>}</tbody></table>
        <button type="button" data-wrun="web" disabled={!!busy} onClick={() => go("web")} className={btn}><Play className="w-3.5 h-3.5" />Test websites only</button>
        <p className="text-slate-500">Under 1 s is good, 1 to 3 s is slow, over 3 s is poor. PR (performance rate) starts at 100% and loses 10 points for each second. A browser page may not be allowed to reach every site; the desktop app can.</p></div></div>}
    {(() => { const best = bestQuality(res.video), running = busy === "Video", y = res.stream, yl = stLive, onTab = tab === "video";
      const verdict = (v) => !v ? "-" : v.err ? v.err : v.pending ? "Testing…" : grade(v) === "good" ? "Plays smoothly" : grade(v) === "some" ? "Stops to load now and then" : v.initial == null ? "Can't start" : "Stops to load a lot";
      const gc = (g) => g === "good" ? "text-emerald-400" : g === "some" ? "text-amber-300" : "text-red-400";
      const qs = y && y.q ? (Object.entries(y.q) as [string, number][]).sort((a, b) => +a[0] - +b[0]) : [], qAll = qs.reduce((a, [, ms]) => a + ms, 0);
      const badge = yl ? (yl.initial == null ? "Loading…" : yl.waiting ? "Buffering…" : qLabel(yl.quality)) : "";
      // Always on the page (off to the side on the other steps), so the video keeps playing while Test everything
      // or a click moves to another step.
      return <div className="space-y-3" id="ncfVideoTab" aria-hidden={!onTab} inert={!onTab} style={onTab ? undefined : { position: "absolute", left: -20000, top: 0, width: 1100 }}>
      <div className="flex flex-wrap gap-4 items-start">
        <div className="space-y-2 flex-1 min-w-[300px] max-w-[640px]">
          <div className="relative w-full aspect-video overflow-hidden rounded-lg border border-slate-700 bg-black">
            <video ref={stVideo} id="ncfStVideo" className="absolute inset-0 w-full h-full" muted playsInline />
            {!yl && !y && <div className="absolute inset-0 flex items-center justify-center text-slate-400 text-center px-6 pointer-events-none">Run the test: a real video streams here, and the test watches how it plays on this connection.</div>}
            {yl && <div className="absolute left-2 top-2 px-2 py-1 rounded bg-black/70 text-white font-semibold pointer-events-none" id="ncfStBadge">{badge}</div>}</div>
          <label className="flex flex-wrap items-center gap-2"><span className="text-slate-400">Video stream</span>
            <input aria-label="Video stream" id="ncfStUrl" className="nc2-in h-8 rounded px-2.5 flex-1 min-w-[260px] mono" value={stUrl} disabled={!!busy} onChange={(e) => setStUrl(e.target.value)}
              onBlur={() => saveCfg({ ...cfg, streamUrl: stUrl.trim() || STREAM_DEFAULT })} placeholder={STREAM_DEFAULT} />
            {stUrl.trim() !== STREAM_DEFAULT && <button type="button" className={btn} disabled={!!busy} onClick={() => { setStUrl(STREAM_DEFAULT); saveCfg({ ...cfg, streamUrl: STREAM_DEFAULT }); }}>Use the 4K test stream</button>}</label>
          {!/^https?:\/\/\S+$/.test(stUrl.trim()) && <p className="text-amber-300">Type a DASH stream address (ending in .mpd); until then the test uses the 4K test stream.</p>}</div>
        <div className="space-y-2 min-w-[240px]" id="ncfVideoBest">
          {running && yl ? <><div className="text-slate-400">Live, streaming the video</div><div className="text-2xl font-bold text-white" data-live-q>{badge}</div>
              <div className="text-slate-400">{(yl.played / 1000).toFixed(1)} of {Math.round(watchMs() / 1000)} s watched · {yl.stalls ? `stopped to load ${yl.stalls} time${yl.stalls > 1 ? "s" : ""}` : "no stops yet"}</div>
              {yl.est != null && <div className="text-slate-400">{f1(yl.est)} Mbit/s arriving · {f1(yl.ahead)} s loaded ahead</div>}
              <div className="text-slate-500">Before each 4-second piece, the player picks the best quality this speed can carry, as YouTube and Netflix do.</div></>
          : running && liveV ? <><div className="text-slate-400">Live, each quality's bitrate</div><div className="text-2xl font-bold text-white" data-live-q>{liveV.q === "360p" ? "Below HD" : QLABEL[liveV.q]}</div><div className="text-slate-400">{f1(liveV.mbps)} Mbit/s arriving now · {(liveV.t / 1000).toFixed(1)} s</div>
              <div className="text-slate-500">A video app would pick this quality now.</div></>
          : y && !running ? y.err ? <><div className="text-slate-400">Streaming video</div><div className="text-lg font-bold text-red-400" data-st-err>{y.err}</div>
              <div className="text-slate-500">The table below still gives each quality, worked out from a download.</div></>
            : <><div className="text-slate-400">The video streamed at</div><div className={`text-2xl font-bold ${gc(streamGrade(y))}`} data-st-top>{qLabel(y.top)}</div>
              <div className={gc(streamGrade(y))} data-st-verdict>{streamGrade(y) === "good" ? "Played smoothly" : streamGrade(y) === "some" ? "Stopped to load now and then" : "Stopped to load a lot"}{y.main && y.main !== y.top ? `, ${qLabel(y.main)} most of the time` : ""}</div>
              {!!best && <div className="text-slate-500">Best quality that plays smoothly, from the download: {QLABEL[best]}</div>}</>
          : <div className="text-slate-500">Run the test: a real video streams, then each quality is checked from a download.</div>}</div></div>
      {y && !y.err && !running && <div className="space-y-1.5" id="ncfStResult">
        <table className="w-full max-w-[880px]"><tbody>
          {[["Video", y.title],
            ["Quality it streamed at", `${qLabel(y.top)}${y.main && y.main !== y.top ? ` (most of the time ${qLabel(y.main)})` : ""}`],
            ["Time to start", y.initial == null ? "-" : `${(y.initial / 1000).toFixed(2)} s`],
            ["Stops to load", y.stalls ? `${y.stalls} (${(y.buffering / 1000).toFixed(2)} s in all)` : "None"],
            ["Performance rate", `${y.rate.toFixed(2)} %`],
            ["Speed while streaming", y.mbps == null ? "-" : `${f1(y.mbps)} Mbit/s`],
            ["Data used", `${(y.data / 1048576).toFixed(1)} MB`],
            ["Watched", `${(y.played / 1000).toFixed(1)} s of the video${y.stopped ? " (stopped)" : y.unfinished ? ` (it took too long; the test gives up ${Math.round(watchMs() / 1000) + 60} s in)` : ""}`]].map(([l, v]: any) =>
            <tr key={l}><td className={`${cell} text-slate-400 w-48`}>{l}</td><td className={`${cell} ${l === "Performance rate" ? `font-semibold ${gc(streamGrade(y))}` : ""}`} data-st={l}>{v}</td></tr>)}</tbody></table>
        {qAll > 0 && <div className="space-y-1 max-w-[880px]"><div className="flex h-3 rounded overflow-hidden" id="ncfStBar" title="The quality played, as a share of the time watched">{qs.map(([q, ms]) => <span key={q} style={{ width: `${(ms / qAll) * 100}%`, background: qColor(q) }} />)}</div>
          <div className="flex flex-wrap gap-3 text-slate-400">{qs.map(([q, ms]) => <span key={q} className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: qColor(q) }} />{qLabel(q)} {Math.round((ms / qAll) * 100)} %</span>)}</div></div>}</div>}
      <table className="w-full" id="ncfWifiVideo"><thead><tr className="text-slate-400"><th className={cell}>Each quality, from a download ({CLIP}-second clip)</th>{VIDEO.map(([k, r]) => <th key={k} className={cell}>{QLABEL[k]} <span className="text-slate-500 font-normal">({r} Mbit/s)</span></th>)}</tr></thead>
      <tbody>{[["Video quality", (v) => verdict(v)], ["Performance rate", (v) => v.err ? v.err : v.pending ? "…" : `${v.rate.toFixed(2)} %`], ["Initial loading", (v) => v.initial == null ? v.pending ? "…" : "-" : `${(v.initial / 1000).toFixed(2)} s`], ["Buffering total time", (v) => v.buffering == null ? v.pending ? "…" : "didn't finish" : v.buffering ? `${(v.buffering / 1000).toFixed(2)} s` : "-"], ["Data used", (v) => v.data == null ? "-" : `${(v.data / 1048576).toFixed(2)} MB`]].map(([l, fn]: any) =>
        <tr key={l}><td className={`${cell} text-slate-400`}>{l}</td>{VIDEO.map(([k]) => { const v = res.video && res.video[k]; return <td key={k} className={`${cell} ${(l === "Performance rate" || l === "Video quality") && v && grade(v) ? grade(v) === "good" ? "text-emerald-400" : grade(v) === "some" ? "text-amber-300" : "text-red-400" : ""} ${l === "Video quality" ? "font-semibold" : ""}`} data-vv={`${k}-${l}`}>{v ? fn(v) : "-"}</td>; })}</tr>)}</tbody></table>
      {!running && res.video && VIDEO.some(([k]) => res.video[k] && res.video[k].est != null) && <p className="text-amber-300" id="ncfVideoEst">{VIDEO.filter(([k]) => res.video[k] && res.video[k].est != null).map(([k]) => QLABEL[k]).join(", ")}: the test stops at 25 s, before all 10 seconds had arrived, so the rest is worked out from the speed at the end ({f1(VIDEO.map(([k]) => res.video[k] && res.video[k].est).find(e => e != null))} Mbit/s).</p>}
      <button type="button" data-wrun="video" disabled={!!busy} onClick={() => go("video")} className={btn}><Play className="w-3.5 h-3.5" />Test video only</button>
      <p className="text-slate-500">First a real video streams for {Math.round(watchMs() / 1000)} s (muted) the way YouTube and Netflix stream: in 4-second pieces, and before each piece the player picks the best quality the speed so far can carry, from 180p up to 4K. The test notes the time to start, every stop to load and the quality played. Then one download, two streams at once, until 4K's 10 seconds have arrived (25 s at most), works out each quality in the table. Plays smoothly: it starts within 5 s and never stops to load. Performance rate: the time watched over the time it took, waiting included.</p></div>; })()}
    <div className="space-y-2 pt-2" style={{ borderTop: `1px solid ${P.line}` }}>
      <div className="flex items-center justify-between"><b className="text-slate-100">History</b><span className="flex flex-wrap gap-2"><select aria-label="Report" id="ncfWifiRp" className="nc2-in h-8 rounded px-2" value={rp} onChange={(e) => setRp(e.target.value)}>
          <option value="summary">Summary report</option><option value="places">Report for each location</option>{places.map(x => <option key={x} value={`p:${x}`}>Report for {x} only</option>)}</select>
        <button type="button" id="ncfWifiReport" className={`${btn} nc2-pri`} onClick={() => report()} disabled={!rows.length} title={rows.length ? undefined : "Run a test and press Save result first"}><FileText className="w-3.5 h-3.5" />Export report (PDF)</button></span></div>
      <div className="overflow-x-auto"><table className="w-full" id="ncfWifiHistory"><thead><tr className="text-slate-400">{["When", "Type", "Location", "Network", "Down", "Up", "Latency", "720p", "1080p", "4K", "Streaming", ""].map(h => <th key={h} className={cell}>{h}</th>)}</tr></thead>
        <tbody>{!rows.length && <tr><td colSpan={12} className={`${cell} text-slate-500`}>No saved results yet. Run a test in each location, then Save result.</td></tr>}
          {rows.map(r => <tr key={r.id}><td className={cell}>{new Date(r.at).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}</td><td className={cell}>{(r.kind || "wifi") === "lan" ? "LAN" : "Wi-Fi"}</td><td className={cell}>{r.place || "-"}</td><td className={cell}>{r.network || "-"}</td>
            <td className={cell}>{f1(r.down)}</td><td className={cell}>{f1(r.up)}</td><td className={cell}>{r.ping != null ? `${f1(r.ping)} ms` : "-"}</td>
            {VIDEO.map(([k]) => <td key={k} className={cell}>{r.video && r.video[k] && r.video[k].rate != null ? `${r.video[k].rate}%` : "-"}</td>)}
            <td className={cell} title={r.stream && r.stream.title || ""}>{r.stream ? r.stream.err ? "didn't play" : `${qLabel(r.stream.top)}${r.stream.stalls ? `, ${r.stream.stalls} stop${r.stream.stalls > 1 ? "s" : ""}` : ""}` : "-"}</td>
            <td className={cell}><button type="button" aria-label="Delete this result" onClick={() => del(WIFITESTS, r.id, "NetConfig Wi-Fi test")} className="text-slate-500 hover:text-red-400"><Trash2 className="w-3.5 h-3.5" /></button></td></tr>)}</tbody></table></div></div>
  </div>;
}
