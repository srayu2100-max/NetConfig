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
import { saveDocAsk } from "../pdf/store";
import { makeReport } from "./wifiReport"
import { myServers, addMyServer, removeMyServer, onMyServers, moveOldServers, isWeb } from "./speedServers";
import { S } from "../lib/live";
import { useCol, newId, put, del, me } from "../suite/data";

export const WIFITESTS = "netconfig/d/wifitests";
const P = { bg: "#1e1e1e", panel: "#252526", line: "#334155" };
const btn = "nc2-btn inline-flex items-center gap-1.5 h-8 px-3 rounded text-xs font-medium";
const SITES = ["https://www.google.com/", "https://www.facebook.com/", "https://www.amazon.com/", "https://www.chatgpt.com/", "https://www.wikipedia.org/"];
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
export const BUILTIN = [{ name: "Cloudflare speed test (public, free)", url: "https://speed.cloudflare.com" }];
// Your servers are the web ones (https://) of the one list the Speed test uses too (speedServers.ts); an iperf3
// server needs the Speed test, which runs iperf3.
export const yourWebServers = () => myServers().filter(x => isWeb(x.host)).map(x => ({ name: x.name, url: x.host, sv: x }));
export const serversOf = (cfg?) => [...BUILTIN, ...yourWebServers()];
// Automatic: the server that answers fastest, of those that answer (3 tries each).
export async function pickServer(list) { let best = null;
  for (const sv of list) { try { const r = await latency(source(sv.url), 3); if (!best || r.ping < best.ping) best = { ...sv, ping: r.ping }; } catch (e) {} }
  return best; }

// ---------- where the test data comes from ----------
export function source(server: string) {
  const s = String(server || "").trim().replace(/\/+$/, "");
  const self = () => { try { return location.href.split("#")[0]; } catch (e) { return ""; } };
  const bust = (u) => `${u}${u.includes("?") ? "&" : "?"}t=${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
  return {
    server: s,
    down: () => s ? bust(`${s}/__down?bytes=25000000`) : bust(self()),
    ping: () => s ? bust(`${s}/__down?bytes=0`) : bust(self()),
    pingMethod: s ? "GET" : "HEAD",
    up: s ? `${s}/__up` : null,
  };
}

// Reads from the source again and again for `ms`, `streams` at a time; onBytes(total, elapsed) as data comes in.
export async function pull(src, ms, streams, onBytes, stop) {
  const t0 = now(); let total = 0, err = null;
  const one = async () => { while (now() - t0 < ms && !stop.current) {
    try { const r = await fetch(src.down(), { cache: "no-store" }); if (!r.ok || !r.body) throw new Error(`The test server answered ${r.status}.`); const rd = r.body.getReader();
      for (;;) { const { value, done } = await rd.read(); if (done) break; total += value.length; onBytes(total, now() - t0); if (now() - t0 >= ms || stop.current) { try { await rd.cancel(); } catch (e) {} break; } } }
    catch (e) { err = e; break; } } };
  await Promise.all(Array.from({ length: streams }, one));
  if (!total && err) throw err; return { bytes: total, ms: now() - t0 };
}

export async function latency(src, n = 10) {
  const xs = [];
  for (let i = 0; i < n; i++) { const t = now(); try { const r = await fetch(src.ping(), { method: src.pingMethod, cache: "no-store" }); await r.arrayBuffer().catch(() => {}); xs.push(now() - t); } catch (e) { if (!xs.length && i > 2) throw e; } }
  if (!xs.length) throw new Error("No answer from the test server.");
  const ping = Math.min(...xs), jitter = xs.length > 1 ? xs.slice(1).reduce((a, x, i) => a + Math.abs(x - xs[i]), 0) / (xs.length - 1) : 0;
  return { ping, jitter };
}

// Bufferbloat (owner, 20 Dec 2026, from an online tools list: "Bufferbloat Test"): the latency while the line is busy.
// A router with big queues keeps the speed high but makes every packet wait behind the download, so video calls and
// games lag although the speed test looks fine. Pings run beside the download and the upload; the grade is how much
// latency the load added (the median), on the scale bufferbloat tests use: under 5 ms A+, 30 A, 60 B, 200 C, 400 D, else F.
export function loadedPings(src, stop, busy: { current: boolean }) {
  const xs: number[] = [];
  const run = (async () => { await new Promise(r => setTimeout(r, 600));
    while (busy.current && !stop.current) { const t = now(); try { const r = await fetch(src.ping(), { method: src.pingMethod, cache: "no-store" }); await r.arrayBuffer().catch(() => {}); xs.push(now() - t); } catch (e) {} await new Promise(r => setTimeout(r, 150)); } })();
  return { done: async () => { busy.current = false; await run; const s = xs.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; } };
}
export const bloatGrade = (added: number | null) => added == null ? "" : added < 5 ? "A+" : added < 30 ? "A" : added < 60 ? "B" : added < 200 ? "C" : added < 400 ? "D" : "F";
export const BLOAT_SAYS = { "A+": "No bufferbloat: calls and games stay smooth while the line is busy.", A: "Very little bufferbloat: calls stay smooth while someone downloads.",
  B: "Some bufferbloat: video calls may stutter a little during big downloads.", C: "Bufferbloat: calls and games lag when the line is busy. Turn on SQM / Smart Queue (fq_codel or CAKE) on the router, set a little under the line speed.",
  D: "Bad bufferbloat: calls break up whenever someone downloads. Turn on SQM / Smart Queue on the router.", F: "Severe bufferbloat: the line is close to unusable for calls while busy. Turn on SQM / Smart Queue on the router." };

export async function upload(src, ms, onBytes, stop, streams = 2) {
  const chunk = new Uint8Array(1 << 20); for (let i = 0; i < chunk.length; i += 65536) crypto.getRandomValues(chunk.subarray(i, i + 65536));
  const body = new Blob([chunk, chunk]); const t0 = now(); let total = 0;
  const one = async () => { while (now() - t0 < ms && !stop.current) { const r = await fetch(src.up, { method: "POST", body, cache: "no-store" }); if (!r.ok) throw new Error(`The test server answered ${r.status}.`); total += body.size; onBytes(total, now() - t0); } };
  await Promise.all(Array.from({ length: streams }, one)); return { bytes: total, ms: now() - t0 };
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

// ---------- the video: a real YouTube video (owner, 20 Dec 2026: "Video Test test from real video from you tube") ----------
// The Video step plays a real YouTube video in YouTube's own player and watches what YouTube does on this connection:
// how long it takes to start, every stop to load, and the quality YouTube picks as it goes (it picks from the speed it
// gets, so the quality it settles on is what this Wi-Fi can carry). The player is laid out 3840 x 2160 and shown scaled
// down: YouTube never offers more than the player's size, so a small player would stop at 480p however fast the Wi-Fi.
// It talks to the player with YouTube's postMessage commands (the ones its iframe API script sends), so no script from
// YouTube runs inside this app's page; the player stays in its own frame.
export const YT_DEFAULT = "https://www.youtube.com/watch?v=LXb3EKWsInQ";   // "Costa Rica in 4K 60fps HDR": 4K, embeddable
const YT_HOST = "https://www.youtube-nocookie.com", YT_W = 3840, YT_H = 2160;
const ytPlay = () => ((window as any).__NCF_YT_PLAY || 30) * 1000;   // seconds of video to watch (tests make it short)
export const ytId = (s) => { const t = String(s || "").trim(), m = t.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})(?![\w-])/) || t.match(/^([\w-]{11})$/); return m ? m[1] : null; };
const YTQ = { tiny: 144, small: 240, medium: 360, large: 480, hd720: 720, hd1080: 1080, hd1440: 1440, hd2160: 2160, highres: 4320 };
export const ytLabel = (q) => !q || !YTQ[q] ? "-" : q === "hd2160" ? "4K 2160p" : q === "hd1440" ? "2K 1440p" : q === "hd1080" ? "Full HD 1080p" : q === "hd720" ? "HD 720p" : `${YTQ[q]}p`;
const YTCOL = { tiny: "#7F1D1D", small: "#B91C1C", medium: "#EA580C", large: "#F59E0B", hd720: "#A3E635", hd1080: "#22C55E", hd1440: "#14B8A6", hd2160: "#0EA5E9", highres: "#6366F1" };
const YT_ERR = { 2: "the video link isn't right", 5: "this player can't play the video", 100: "the video was removed or is private", 101: "its owner doesn't allow it to play in other apps", 150: "its owner doesn't allow it to play in other apps", 153: "YouTube didn't accept this app's address" };
// From what the player did: time to start, stops after the start, and the quality held longest and the highest held
// 2 s or more. Performance rate as for the clip below: the time watched over the time it took, waiting included.
export function ytSummary(r) { const qs = Object.entries(r.q || {}) as [string, number][];
  const main = qs.length ? qs.sort((a, b) => b[1] - a[1])[0][0] : null, top = qs.filter(([, ms]) => ms >= 2000).map(([q]) => q).sort((a, b) => YTQ[b] - YTQ[a])[0] || main;
  const rate = r.initial == null || !r.played ? 0 : Math.round(r.played / (r.played + r.initial + r.buffering) * 10000) / 100;
  return { ...r, main, top, rate }; }
export const ytGrade = (y) => !y || y.err || y.initial == null ? "bad" : y.buffering === 0 && y.initial < 5000 ? "good" : y.buffering < 2000 ? "some" : "bad";
// Plays the video in a new player inside host and resolves with what happened. onTick(live) every quarter second.
export function ytRun(host: HTMLElement, id: string, stop, onTick): Promise<any> {
  host.innerHTML = ""; const f = document.createElement("iframe");
  f.src = `${YT_HOST}/embed/${id}?enablejsapi=1&autoplay=1&mute=1&controls=1&playsinline=1&rel=0&iv_load_policy=3&origin=${encodeURIComponent(location.origin)}`;
  f.width = String(YT_W); f.height = String(YT_H); f.title = "YouTube video"; f.id = "ncfYtFrame";
  f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen"; f.referrerPolicy = "strict-origin-when-cross-origin";
  f.style.cssText = `border:0;position:absolute;left:0;top:0;transform-origin:0 0;transform:scale(${host.clientWidth / YT_W || 1 / 6})`;
  host.appendChild(f);
  const t0 = now(), info: any = {}, r: any = { id, title: "", initial: null, buffering: 0, stalls: 0, played: 0, q: {}, timeline: [] };
  let err = null, ready = false, last = t0, prev = null, prevQ = null, kick = 0;
  const send = (m) => { try { f.contentWindow.postMessage(JSON.stringify({ ...m, id: 1, channel: "widget" }), YT_HOST); } catch (e) {} };
  const cmd = (func, args = []) => send({ event: "command", func, args });
  const onMsg = (e) => { if (e.source !== f.contentWindow || e.origin !== YT_HOST) return; let d; try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch (x) { return; } if (!d || !d.event) return;
    if (d.event === "onReady") { ready = true; for (const ev of ["onStateChange", "onPlaybackQualityChange", "onError"]) cmd("addEventListener", [ev]); cmd("mute"); cmd("playVideo"); }
    else if ((d.event === "infoDelivery" || d.event === "initialDelivery") && d.info) { Object.assign(info, d.info); const ec = d.info.videoData && d.info.videoData.errorCode; if (ec && r.initial == null) err = ec === "auth" ? "YouTube asked to sign in before it would play the video" : `YouTube couldn't play the video (${ec})`; }
    else if (d.event === "onStateChange") info.playerState = d.info;
    else if (d.event === "onPlaybackQualityChange") info.playbackQuality = d.info;
    else if (d.event === "onError") err = `YouTube couldn't play the video: ${YT_ERR[d.info] || `error ${d.info}`}`; };
  addEventListener("message", onMsg);
  f.addEventListener("load", () => send({ event: "listening" }));
  return new Promise((done) => { const iv = setInterval(() => { const t = now(), dt = t - last; last = t; const st = info.playerState, q = info.playbackQuality && YTQ[info.playbackQuality] ? info.playbackQuality : null;
      if (!ready) send({ event: "listening" });   // as YouTube's own script does, until the player answers
      if (info.videoData && info.videoData.title) r.title = info.videoData.title;
      if (r.initial == null && st === 1) r.initial = t - t0;
      if (r.initial != null) { if (st === 1) { r.played += dt; if (q) r.q[q] = (r.q[q] || 0) + dt; } else if (st === 3) { r.buffering += dt; if (prev !== 3) r.stalls++; } }
      // not playing yet (or paused by the page losing focus): ask again every 2 s
      if (ready && st !== 1 && st !== 3 && t - kick > 2000) { kick = t; cmd("playVideo"); }
      if (st !== prev || q !== prevQ) r.timeline.push([Math.round(t - t0), st, q]); prev = st; prevQ = q;
      const why = err ? "err" : stop.current ? "stopped" : r.played >= ytPlay() ? "done" : r.initial == null && t - t0 > 20000 ? "nostart" : t - t0 > ytPlay() + 60000 ? "slow" : "";
      onTick({ ...r, state: st, quality: q, elapsed: t - t0, ready });
      if (!why) return;
      clearInterval(iv); removeEventListener("message", onMsg); cmd("pauseVideo");
      if (why === "nostart") err = ready ? "The video didn't start within 20 s." : "YouTube didn't answer (is youtube.com blocked on this network?).";
      done(ytSummary({ ...r, err, stopped: why === "stopped", unfinished: why === "slow", watch: Math.round(ytPlay() / 1000) })); }, 250); });
}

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
  const [kind, setKind] = useState("wifi"), [res, setRes] = useState<any>({}), [place, setPlace] = useState(""), [net, setNet] = useState(""), [sites, setSites] = useState(SITES.join("\n")), stop = useRef(false), all = useRef(false);
  const [liveV, setLiveV] = useState(null), [ytLive, setYtLive] = useState(null), [ytUrl, setYtUrl] = useState(cfg.ytVideo || YT_DEFAULT), ytHost = useRef<HTMLDivElement>(null);
  // The YouTube player is laid out at 3840 x 2160 and scaled to the box it is shown in.
  useEffect(() => { const h = ytHost.current; if (!h || typeof ResizeObserver === "undefined") return; const ro = new ResizeObserver(() => { const f = h.querySelector("iframe"); if (f && h.clientWidth) f.style.transform = `scale(${h.clientWidth / YT_W})`; }); ro.observe(h); return () => ro.disconnect(); }, []);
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
  const chosen = choice === "auto" ? auto : servers.find(x => x.url === choice) || BUILTIN[0], src = source(chosen ? chosen.url : BUILTIN[0].url);
  const runSpeed = async (r) => { if (all.current) setTab("speed");
    setBusy("Latency"); setLive({ v: null, label: "Latency" }); try { Object.assign(r, await latency(src)); } catch (e) { r.err = (e && e.message) || "No answer."; return r; } setRes({ ...r });
    setBusy("Download"); setLive({ v: null, label: "Download" });
    const lp = loadedPings(src, stop, { current: true });
    const d = await pull(src, 8000, 3, (b, ms) => ms > 300 && setLive({ v: mbps(b, ms), label: "Download" }), stop); r.down = mbps(d.bytes, d.ms); r.downData = d.bytes; r.downPing = await lp.done(); setRes({ ...r });
    if (src.up) { setBusy("Upload"); setLive({ v: null, label: "Upload" }); const lu = loadedPings(src, stop, { current: true });
      try { const u = await upload(src, 8000, (b, ms) => ms > 300 && setLive({ v: mbps(b, ms), label: "Upload" }), stop); r.up = mbps(u.bytes, u.ms); } catch (e) { r.upErr = (e && e.message) || "Upload failed."; } r.upPing = r.up != null ? await lu.done() : (await lu.done(), null); }
    else r.upErr = "Upload needs your own test server (Settings › Test server).";
    const worst = Math.max(r.downPing ?? -1, r.upPing ?? -1); r.bloat = worst >= 0 && r.ping != null ? bloatGrade(Math.max(0, worst - r.ping)) : "";
    setRes({ ...r }); return r; };
  const runSites = async (r) => { if (all.current) setTab("web"); setBusy("Websites"); r.web = [];
    for (const u of sites.split(/\s+/).filter(x => /^https?:\/\//.test(x)).slice(0, 10)) { if (stop.current) break; const t = now();
      try { await fetch(u, { mode: "no-cors", cache: "no-store" }); r.web.push({ url: u, ms: now() - t }); } catch (e) { r.web.push({ url: u, ms: null, why: now() - t < 50 ? "blocked by this page" : "no answer" }); }
      setRes({ ...r }); } return r; };
  // The video test: one download, every quality worked out from it as it arrives (live), then the player replays it.
  // First the real YouTube video, then the download that works out each quality.
  const runVideo = async (r) => { if (all.current) setTab("video"); r.video = {}; r.youtube = null; setBusy("Video"); setLiveV(null); setRes({ ...r });
    setYtLive({ state: null, played: 0, stalls: 0, ready: false });
    try { if (!ytHost.current) throw new Error("The video player isn't on the page."); r.youtube = await ytRun(ytHost.current, ytId(ytUrl) || ytId(YT_DEFAULT), stop, (x) => setYtLive(x)); } catch (e) { r.youtube = { err: (e && e.message) || "The YouTube video didn't play." }; }
    setYtLive(null); setRes({ ...r }); if (stop.current) return r;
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
    try { if (choice === "auto" && !auto && which !== "web") { setBusy("Choosing a server"); const b = await pickServer(servers); if (!b) throw new Error("No test server answered."); setAuto(b); Object.assign(src, source(b.url)); r.server = b.name; }
      else r.server = chosen ? chosen.name : BUILTIN[0].name; if (which === "all" || which === "speed") r = await runSpeed(r); if ((which === "all" || which === "web") && !stop.current) r = await runSites(r); if ((which === "all" || which === "video") && !stop.current) r = await runVideo(r); }
    catch (e) { r.err = (e && e.message) || "The test stopped."; }
    setRes({ ...r }); setBusy(""); setLive({ v: r.down ?? null, label: "Download" }); if (!r.err && !stop.current) setDone(true); all.current = false; };
  const save = async (quiet = false) => { if (!res.down && !res.web && !res.video && !res.youtube) { setNote("Run a test first."); return null; }
    const rec = { hotel: S.adminScope ?? 0, kind, place: place.trim(), network: net.trim(), at: new Date().toISOString(), by: me(), server: res.server || (chosen ? chosen.name : BUILTIN[0].name),
      down: res.down ?? null, up: res.up ?? null, ping: res.ping ?? null, jitter: res.jitter ?? null, bloat: res.bloat || null, downPing: res.downPing ?? null, upPing: res.upPing ?? null, web: res.web || null, video: res.video ? Object.fromEntries(Object.entries(res.video).map(([k, v]: any) => [k, v && !v.err ? { rate: v.rate, initial: v.initial, buffering: v.buffering, data: v.data } : v])) : null,
      youtube: res.youtube ? (({ id, title, initial, buffering, stalls, played, rate, top, main, err }) => ({ id, title, initial, buffering, stalls, played, rate, top, main, err: err || null }))(res.youtube) : null }; await put(WIFITESTS, newId(), rec, `NetConfig ${kind === "lan" ? "LAN" : "Wi-Fi"} test ${place || ""}`.trim()); setDone(false); if (!quiet) setNote("The result is saved in the history below."); return rec; };
  // The reports (wifiReport.ts): the summary, or a page for each place (or only the chosen one), saved in My Documents.
  const places: string[] = [...new Set<string>(rows.map(r => String((r.place || "Not named")).trim() || "Not named"))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const [rp, setRp] = useState("summary");
  const report = async (extra = null, pick = rp) => { const all = extra ? [extra, ...rows] : rows; if (!all.length) return setNote("Save at least one result first.");
    const mode = pick === "summary" ? "summary" : "places", only = pick.startsWith("p:") ? pick.slice(2) : "";
    const name = `${mode === "summary" ? "Wi-Fi and LAN summary report" : only ? `Wi-Fi and LAN report ${only}` : "Wi-Fi and LAN report by place"} ${new Date().toISOString().slice(0, 10)}.pdf`.replace(/[\\/:*?"<>|]/g, "_");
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
      <label className="space-y-1"><span className="block text-slate-400">Place (room, floor, area)</span><input aria-label="Place" className="nc2-in h-8 rounded px-2.5 w-48" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Room 305" /></label>
      <label className="space-y-1"><span className="block text-slate-400">{kind === "lan" ? "Switch and port" : "Wi-Fi name"}</span><span className="flex gap-1"><input aria-label="Network name" className="nc2-in h-8 rounded px-2.5 w-48" value={net} onChange={(e) => setNet(e.target.value)} placeholder={kind === "lan" ? "SW-FL3-1 Gi1/0/12" : desktopNet() ? "Finding the Wi-Fi…" : "Guest-WiFi"} />
        {desktopNet() && <button type="button" id="ncfWifiDetect" title="Find the connection this computer uses now (Wi-Fi or cable)" aria-label="Find the connection this computer uses now" className={`${btn} px-2`} onClick={() => detect(true)}><RefreshCw className="w-3.5 h-3.5" /></button>}</span>
        {detected && net === detected && <span className="block text-[10px] text-emerald-400" id="ncfWifiDetected">Found by itself: {kind === "lan" ? "the cable connection" : "the Wi-Fi"} this computer uses now</span>}</label>
      <label className="space-y-1"><span className="block text-slate-400">Test server</span><select aria-label="Test server" id="ncfWifiServer" className="nc2-in h-8 rounded px-2 w-72" value={choice} disabled={!!busy}
        onChange={(e) => { if (e.target.value === "+") { setAddSv({ name: "", url: "" }); return; } setAuto(null); saveCfg({ ...cfg, speedChoice: e.target.value }); }}>
        <option value="auto">Automatic: the fastest that answers{auto ? ` (${auto.name})` : ""}</option>{servers.map(x => <option key={x.url || "self"} value={x.url}>{x.name}</option>)}<option value="+">Add a server…</option></select></label>
      <span className="flex gap-2 ml-auto">{!busy ? <button type="button" id="ncfWifiAll" onClick={() => go("all")} className="h-8 px-4 rounded text-white font-semibold bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5"><Play className="w-3.5 h-3.5" />Test everything</button>
        : <button type="button" id="ncfWifiStop" onClick={() => { stop.current = true; }} className="h-8 px-4 rounded text-white font-semibold bg-red-600 hover:bg-red-500 inline-flex items-center gap-1.5"><Square className="w-3.5 h-3.5" />Stop ({busy})</button>}
        <button type="button" id="ncfWifiSave" className={btn} disabled={!!busy} onClick={() => save()}>Save result</button>
        <button type="button" id="ncfWifiReportTop" className={btn} disabled={!!busy || !rows.length} onClick={() => report()} title="The report of the saved results (choose which in History below)"><FileText className="w-3.5 h-3.5" />Report (PDF)</button></span></div>
    {addSv && <div className="flex flex-wrap items-end gap-2 rounded p-3 border border-slate-700" style={{ background: P.bg }} id="ncfWifiAdd">
      <label className="space-y-1"><span className="block text-slate-400">Name</span><input aria-label="Server name" className="nc2-in h-8 rounded px-2.5 w-48" value={addSv.name} onChange={(e) => setAddSv({ ...addSv, name: e.target.value })} placeholder="Our Cloudflare" /></label>
      <label className="space-y-1"><span className="block text-slate-400">Address</span><input aria-label="Server address" className="nc2-in h-8 rounded px-2.5 w-80 mono" value={addSv.url} onChange={(e) => setAddSv({ ...addSv, url: e.target.value })} placeholder="https://speed.your-account.workers.dev" /></label>
      <button type="button" id="ncfWifiAddSave" className={`${btn} nc2-pri`} disabled={!/^https:\/\/[^\s/]+/.test(addSv.url.trim())} onClick={() => { const url = addSv.url.trim().replace(/\/+$/, ""), sv = { name: addSv.name.trim() || url.replace(/^https:\/\//, ""), url };
        addMyServer({ name: sv.name, place: "Your web speed test", host: url, port: "" }); saveCfg({ ...cfg, speedChoice: url }); setAddSv(null); setAuto(null); }}>Add</button>
      <button type="button" className={btn} onClick={() => setAddSv(null)}>Cancel</button>
      {yourWebServers().length > 0 && <span className="w-full text-slate-500">Yours: {yourWebServers().map(x => <button key={x.url} type="button" className="ml-2 text-slate-300 hover:text-red-400" title="Remove" onClick={() => { removeMyServer(x.sv); if (cfg.speedChoice === x.url) saveCfg({ ...cfg, speedChoice: "auto" }); }}>{x.name} ×</button>)}</span>}
      <span className="w-full text-slate-500">Any server that answers /__down and /__up works: server/speedtest-worker.js deploys free on your own Cloudflare.</span></div>}
    <p className="text-slate-500">{choice === "auto" && !auto ? "Automatic tries every server in the list and uses the one that answers fastest." : `Uses ${chosen ? chosen.name : src.server}.`} Run it on the laptop connected to the Wi-Fi, or plugged into the LAN port, that you want to check. For a test inside your own network with no internet, choose Speed only above and an iperf3 server.</p>
    <div className="flex items-center gap-1 flex-wrap" id="ncfWifiSteps" style={{ borderBottom: `1px solid ${P.line}` }}>{([["speed", Gauge, "Speed", res.down != null], ["web", Globe, "Websites", !!res.web], ["video", Film, "Video", !!(res.video && Object.keys(res.video).length) || !!res.youtube]] as any[]).map(([k, I, l, ok], i) => {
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
      <label className="space-y-1"><span className="block text-slate-400">Websites to load (one per line)</span><textarea aria-label="Websites" rows={6} className="w-full nc2-in rounded px-2.5 py-1.5 mono" value={sites} onChange={(e) => setSites(e.target.value)} /></label>
      <div className="space-y-2"><table className="w-full" id="ncfWifiWeb"><thead><tr className="text-slate-400"><th className={cell}>Website</th><th className={cell}>Time</th><th className={cell} title="Performance rate: 100% less 10 points for each second">PR</th></tr></thead>
        <tbody>{(res.web || []).map(w => <tr key={w.url}><td className={`${cell} mono`}>{w.url}</td><td className={`${cell} ${w.ms == null ? "text-amber-400" : w.ms < 1000 ? "text-emerald-400" : w.ms < 3000 ? "text-amber-300" : "text-red-400"}`}>{w.ms == null ? w.why : `${(w.ms / 1000).toFixed(2)} s`}</td><td className={`${cell} font-semibold`} data-pr={w.url}>{w.ms == null ? "-" : `${pr(w.ms).toFixed(2)} %`}</td></tr>)}
          {!res.web && <tr><td colSpan={3} className={`${cell} text-slate-500`}>Not tested yet.</td></tr>}</tbody></table>
        <button type="button" data-wrun="web" disabled={!!busy} onClick={() => go("web")} className={btn}><Play className="w-3.5 h-3.5" />Test websites only</button>
        <p className="text-slate-500">Under 1 s is good, 1 to 3 s is slow, over 3 s is poor. PR (performance rate) starts at 100% and loses 10 points for each second. A browser page may not be allowed to reach every site; the desktop app can.</p></div></div>}
    {(() => { const best = bestQuality(res.video), running = busy === "Video", y = res.youtube, yl = ytLive, onTab = tab === "video";
      const verdict = (v) => !v ? "-" : v.err ? v.err : v.pending ? "Testing…" : grade(v) === "good" ? "Plays smoothly" : grade(v) === "some" ? "Stops to load now and then" : v.initial == null ? "Can't start" : "Stops to load a lot";
      const ST = { "-1": "Starting…", 0: "Ended", 1: "Playing", 2: "Paused", 3: "Buffering…", 5: "Loading…" }, gc = (g) => g === "good" ? "text-emerald-400" : g === "some" ? "text-amber-300" : "text-red-400";
      const qs = y && y.q ? (Object.entries(y.q) as [string, number][]).sort((a, b) => (YTQ[a[0]] || 0) - (YTQ[b[0]] || 0)) : [], qAll = qs.reduce((a, [, ms]) => a + ms, 0);
      const badge = yl ? (yl.state === 1 ? ytLabel(yl.quality) : ST[yl.state] || (yl.ready ? "Starting…" : "Opening YouTube…")) : "";
      // Always on the page (off to the side on the other steps), so the video keeps playing while Test everything
      // or a click moves to another step.
      return <div className="space-y-3" id="ncfVideoTab" aria-hidden={!onTab} inert={!onTab} style={onTab ? undefined : { position: "absolute", left: -20000, top: 0, width: 1100 }}>
      <div className="flex flex-wrap gap-4 items-start">
        <div className="space-y-2 flex-1 min-w-[300px] max-w-[640px]">
          <div className="relative w-full aspect-video overflow-hidden rounded-lg border border-slate-700 bg-black">
            <div ref={ytHost} id="ncfYt" className="absolute inset-0 overflow-hidden" />
            {!yl && !y && <div className="absolute inset-0 flex items-center justify-center text-slate-400 text-center px-6 pointer-events-none">Run the test: a real YouTube video plays here, and the test watches how it plays on this connection.</div>}
            {yl && <div className="absolute left-2 top-2 px-2 py-1 rounded bg-black/70 text-white font-semibold pointer-events-none" id="ncfYtBadge">{badge}</div>}</div>
          <label className="flex flex-wrap items-center gap-2"><span className="text-slate-400">YouTube video</span>
            <input aria-label="YouTube video" id="ncfYtUrl" className="nc2-in h-8 rounded px-2.5 flex-1 min-w-[260px] mono" value={ytUrl} disabled={!!busy} onChange={(e) => setYtUrl(e.target.value)}
              onBlur={() => saveCfg({ ...cfg, ytVideo: ytUrl.trim() || YT_DEFAULT })} placeholder={YT_DEFAULT} />
            {ytUrl.trim() !== YT_DEFAULT && <button type="button" className={btn} disabled={!!busy} onClick={() => { setYtUrl(YT_DEFAULT); saveCfg({ ...cfg, ytVideo: YT_DEFAULT }); }}>Use the 4K video</button>}</label>
          {!ytId(ytUrl) && <p className="text-amber-300">Paste a YouTube video link (youtube.com/watch?v=… or youtu.be/…); until then the test uses the 4K video.</p>}</div>
        <div className="space-y-2 min-w-[240px]" id="ncfVideoBest">
          {running && yl ? <><div className="text-slate-400">Live, from YouTube's player</div><div className="text-2xl font-bold text-white" data-live-q>{badge}</div>
              <div className="text-slate-400">{(yl.played / 1000).toFixed(1)} of {Math.round(ytPlay() / 1000)} s watched · {yl.stalls ? `stopped to load ${yl.stalls} time${yl.stalls > 1 ? "s" : ""}` : "no stops yet"}</div>
              <div className="text-slate-500">YouTube picks the quality from the speed it gets, as it would for anyone watching here.</div></>
          : running && liveV ? <><div className="text-slate-400">Live, each quality's bitrate</div><div className="text-2xl font-bold text-white" data-live-q>{liveV.q === "360p" ? "Below HD" : QLABEL[liveV.q]}</div><div className="text-slate-400">{f1(liveV.mbps)} Mbit/s arriving now · {(liveV.t / 1000).toFixed(1)} s</div>
              <div className="text-slate-500">A video app would pick this quality now.</div></>
          : y && !running ? y.err ? <><div className="text-slate-400">YouTube video</div><div className="text-lg font-bold text-red-400" data-yt-err>{y.err}</div>
              <div className="text-slate-500">The table below still gives each quality, worked out from a download.</div></>
            : <><div className="text-slate-400">YouTube played it at</div><div className={`text-2xl font-bold ${gc(ytGrade(y))}`} data-yt-top>{ytLabel(y.top)}</div>
              <div className={gc(ytGrade(y))} data-yt-verdict>{ytGrade(y) === "good" ? "Played smoothly" : ytGrade(y) === "some" ? "Stopped to load now and then" : "Stopped to load a lot"}{y.main && y.main !== y.top ? `, ${ytLabel(y.main)} most of the time` : ""}</div>
              {!!best && <div className="text-slate-500">Best quality that plays smoothly, from the download: {QLABEL[best]}</div>}</>
          : <div className="text-slate-500">Run the test: a real YouTube video plays, then each quality is checked from a download.</div>}</div></div>
      {y && !y.err && !running && <div className="space-y-1.5" id="ncfYtResult">
        <table className="w-full max-w-[880px]"><tbody>
          {[["Video", y.title ? <a href={`https://www.youtube.com/watch?v=${y.id}`} target="_blank" rel="noreferrer" className="text-sky-300 hover:underline">{y.title}</a> : y.id],
            ["Quality YouTube played", `${ytLabel(y.top)}${y.main && y.main !== y.top ? ` (most of the time ${ytLabel(y.main)})` : ""}`],
            ["Time to start", y.initial == null ? "-" : `${(y.initial / 1000).toFixed(2)} s`],
            ["Stops to load", y.stalls ? `${y.stalls} (${(y.buffering / 1000).toFixed(2)} s in all)` : "None"],
            ["Performance rate", `${y.rate.toFixed(2)} %`],
            ["Watched", `${(y.played / 1000).toFixed(1)} s of the video${y.stopped ? " (stopped)" : y.unfinished ? ` (it took too long; the test gives up ${Math.round(ytPlay() / 1000) + 60} s in)` : ""}`]].map(([l, v]: any) =>
            <tr key={l}><td className={`${cell} text-slate-400 w-48`}>{l}</td><td className={`${cell} ${l === "Performance rate" ? `font-semibold ${gc(ytGrade(y))}` : ""}`} data-yt={l}>{v}</td></tr>)}</tbody></table>
        {qAll > 0 && <div className="space-y-1 max-w-[880px]"><div className="flex h-3 rounded overflow-hidden" id="ncfYtBar" title="The quality YouTube played, as a share of the time watched">{qs.map(([q, ms]) => <span key={q} style={{ width: `${(ms / qAll) * 100}%`, background: YTCOL[q] }} />)}</div>
          <div className="flex flex-wrap gap-3 text-slate-400">{qs.map(([q, ms]) => <span key={q} className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: YTCOL[q] }} />{ytLabel(q)} {Math.round((ms / qAll) * 100)} %</span>)}</div></div>}</div>}
      <table className="w-full" id="ncfWifiVideo"><thead><tr className="text-slate-400"><th className={cell}>Each quality, from a download ({CLIP}-second clip)</th>{VIDEO.map(([k, r]) => <th key={k} className={cell}>{QLABEL[k]} <span className="text-slate-500 font-normal">({r} Mbit/s)</span></th>)}</tr></thead>
      <tbody>{[["Video quality", (v) => verdict(v)], ["Performance rate", (v) => v.err ? v.err : v.pending ? "…" : `${v.rate.toFixed(2)} %`], ["Initial loading", (v) => v.initial == null ? v.pending ? "…" : "-" : `${(v.initial / 1000).toFixed(2)} s`], ["Buffering total time", (v) => v.buffering == null ? v.pending ? "…" : "didn't finish" : v.buffering ? `${(v.buffering / 1000).toFixed(2)} s` : "-"], ["Data used", (v) => v.data == null ? "-" : `${(v.data / 1048576).toFixed(2)} MB`]].map(([l, fn]: any) =>
        <tr key={l}><td className={`${cell} text-slate-400`}>{l}</td>{VIDEO.map(([k]) => { const v = res.video && res.video[k]; return <td key={k} className={`${cell} ${(l === "Performance rate" || l === "Video quality") && v && grade(v) ? grade(v) === "good" ? "text-emerald-400" : grade(v) === "some" ? "text-amber-300" : "text-red-400" : ""} ${l === "Video quality" ? "font-semibold" : ""}`} data-vv={`${k}-${l}`}>{v ? fn(v) : "-"}</td>; })}</tr>)}</tbody></table>
      {!running && res.video && VIDEO.some(([k]) => res.video[k] && res.video[k].est != null) && <p className="text-amber-300" id="ncfVideoEst">{VIDEO.filter(([k]) => res.video[k] && res.video[k].est != null).map(([k]) => QLABEL[k]).join(", ")}: the test stops at 25 s, before all 10 seconds had arrived, so the rest is worked out from the speed at the end ({f1(VIDEO.map(([k]) => res.video[k] && res.video[k].est).find(e => e != null))} Mbit/s).</p>}
      <button type="button" data-wrun="video" disabled={!!busy} onClick={() => go("video")} className={btn}><Play className="w-3.5 h-3.5" />Test video only</button>
      <p className="text-slate-500">First a real YouTube video plays for {Math.round(ytPlay() / 1000)} s in YouTube's own player (muted), and the test notes the time to start, every stop to load and the quality YouTube picks; YouTube picks it from the speed it gets, so it is what people watching here will see. Then one download, two streams at once as a video app uses, until 4K's 10 seconds have arrived (25 s at most), works out each quality in the table. Plays smoothly: it starts within 5 s and never stops to load. Performance rate: the time watched over the time it took, waiting included.</p></div>; })()}
    <div className="space-y-2 pt-2" style={{ borderTop: `1px solid ${P.line}` }}>
      <div className="flex items-center justify-between"><b className="text-slate-100">History</b><span className="flex flex-wrap gap-2"><select aria-label="Report" id="ncfWifiRp" className="nc2-in h-8 rounded px-2" value={rp} onChange={(e) => setRp(e.target.value)}>
          <option value="summary">Summary report</option><option value="places">Report for each room and place</option>{places.map(x => <option key={x} value={`p:${x}`}>Report for {x} only</option>)}</select>
        <button type="button" id="ncfWifiReport" className={`${btn} nc2-pri`} onClick={() => report()} disabled={!rows.length}><FileText className="w-3.5 h-3.5" />Export report (PDF)</button></span></div>
      <div className="overflow-x-auto"><table className="w-full" id="ncfWifiHistory"><thead><tr className="text-slate-400">{["When", "Type", "Place", "Network", "Down", "Up", "Latency", "720p", "1080p", "4K", "YouTube", ""].map(h => <th key={h} className={cell}>{h}</th>)}</tr></thead>
        <tbody>{!rows.length && <tr><td colSpan={12} className={`${cell} text-slate-500`}>No saved results yet. Run a test in each room, then Save result.</td></tr>}
          {rows.map(r => <tr key={r.id}><td className={cell}>{new Date(r.at).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}</td><td className={cell}>{(r.kind || "wifi") === "lan" ? "LAN" : "Wi-Fi"}</td><td className={cell}>{r.place || "-"}</td><td className={cell}>{r.network || "-"}</td>
            <td className={cell}>{f1(r.down)}</td><td className={cell}>{f1(r.up)}</td><td className={cell}>{r.ping != null ? `${f1(r.ping)} ms` : "-"}</td>
            {VIDEO.map(([k]) => <td key={k} className={cell}>{r.video && r.video[k] && r.video[k].rate != null ? `${r.video[k].rate}%` : "-"}</td>)}
            <td className={cell} title={r.youtube && r.youtube.title || ""}>{r.youtube ? r.youtube.err ? "didn't play" : `${ytLabel(r.youtube.top)}${r.youtube.stalls ? `, ${r.youtube.stalls} stop${r.youtube.stalls > 1 ? "s" : ""}` : ""}` : "-"}</td>
            <td className={cell}><button type="button" aria-label="Delete this result" onClick={() => del(WIFITESTS, r.id, "NetConfig Wi-Fi test")} className="text-slate-500 hover:text-red-400"><Trash2 className="w-3.5 h-3.5" /></button></td></tr>)}</tbody></table></div></div>
  </div>;
}
