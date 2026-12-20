// The video test's real video (owner, 20 Dec 2026: "Video Test test from real video from you tube", then "not woking
// the video stremming testing, can we find other way?": YouTube's player stayed black inside the app, as YouTube decides
// where its player may run). This plays a real streaming video the way YouTube and Netflix do, in this app's own player:
// a DASH stream (a list of the video at several qualities, each cut into 4-second pieces) is fetched piece by piece
// from a public CDN, and before each piece the player picks the best quality the speed measured so far can carry. It
// plays, muted, until 30 s have been watched, and notes the time to start, every stop to load and the quality played.
// The default stream is Akamai's public test stream (Big Buck Bunny, 180p to 4K); any DASH .mpd that uses a
// SegmentTemplate (the usual layout) can be typed in instead.
export const STREAM_DEFAULT = "https://dash.akamaized.net/akamai/bbb_30fps/bbb_30fps.mpd";
export const watchMs = () => ((window as any).__NCF_STREAM_PLAY || 30) * 1000;
const now = () => performance.now(), sleep = (ms) => new Promise(r => setTimeout(r, ms));
const AHEAD = 12;   // seconds of video kept loaded ahead, as video apps do

export const qLabel = (h) => { h = +h; return !h ? "-" : h >= 2160 ? "4K 2160p" : h >= 1440 ? "2K 1440p" : h >= 1080 ? "Full HD 1080p" : h >= 720 ? "HD 720p" : `${h}p`; };
export const qColor = (h) => { h = +h; return h >= 2160 ? "#0EA5E9" : h >= 1440 ? "#14B8A6" : h >= 1080 ? "#22C55E" : h >= 720 ? "#A3E635" : h >= 480 ? "#F59E0B" : h >= 360 ? "#EA580C" : "#B91C1C"; };

const secs = (d) => { const m = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(String(d || "").trim()); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };
export const fillTpl = (t, rep, n = 0) => t.replace(/\$RepresentationID\$/g, rep.id).replace(/\$Bandwidth\$/g, String(rep.bw)).replace(/\$Number(?:%0(\d+)d)?\$/g, (_, w) => String(n).padStart(+w || 0, "0"));
// The video qualities of a DASH stream: each with its bitrate, size, codec and where its pieces are.
export function parseMpd(text: string, url: string) {
  const x = new DOMParser().parseFromString(text, "application/xml"), mpd = x.getElementsByTagName("MPD")[0];
  if (!mpd) throw new Error("That address isn't a DASH stream (.mpd).");
  if ((mpd.getAttribute("type") || "static") !== "static") throw new Error("That is a live stream; use a stream of a recorded video.");
  const kids = (el, tag) => Array.from(el.children as HTMLCollection).filter((c: any) => c.localName === tag) as Element[];
  const period = kids(mpd, "Period")[0]; if (!period) throw new Error("The stream lists no video.");
  let base = url; for (const el of [mpd, period]) { const b = kids(el, "BaseURL")[0]; if (b && b.textContent.trim()) base = new URL(b.textContent.trim(), base).href; }
  const sets = kids(period, "AdaptationSet"), isVideo = (a) => /video/.test(`${a.getAttribute("contentType")} ${a.getAttribute("mimeType")} ${kids(a, "Representation").map(r => r.getAttribute("mimeType")).join(" ")}`) || kids(a, "Representation").some(r => r.getAttribute("height"));
  const set = sets.find(isVideo); if (!set) throw new Error("The stream has no video.");
  const at = (el, k) => el.getAttribute(k), dur = secs(at(mpd, "mediaPresentationDuration")) || secs(at(period, "duration"));
  const reps = kids(set, "Representation").map(r => { const tpl = kids(r, "SegmentTemplate")[0] || kids(set, "SegmentTemplate")[0];
    if (!tpl || !at(tpl, "media") || !at(tpl, "duration") || kids(tpl, "SegmentTimeline").length) return null;
    const ts = +at(tpl, "timescale") || 1, seg = +at(tpl, "duration") / ts;
    return { id: at(r, "id"), bw: +at(r, "bandwidth") || 0, w: +(at(r, "width") || at(set, "width")) || 0, h: +(at(r, "height") || at(set, "height")) || 0,
      type: `${at(r, "mimeType") || at(set, "mimeType") || "video/mp4"}; codecs="${at(r, "codecs") || at(set, "codecs") || ""}"`,
      init: at(tpl, "initialization"), media: at(tpl, "media"), start: +(at(tpl, "startNumber") ?? 1), seg, base }; }).filter(Boolean);
  if (!reps.length) throw new Error("This stream's layout isn't supported: it needs a SegmentTemplate with a duration.");
  return { dur, reps: reps.sort((a, b) => a.bw - b.bw) };
}

// Plays the stream in video and resolves with what happened. onTick(live) every quarter second. hint: a download
// speed already measured (Mbit/s), to start at a fitting quality; with none it starts low and climbs, as players do.
export async function streamRun(video: HTMLVideoElement, url: string, stop, onTick, hint: number | null = null): Promise<any> {
  const t0 = now(), r: any = { url, title: url === STREAM_DEFAULT ? "Big Buck Bunny, Akamai's public test stream (up to 4K)" : new URL(url).hostname, initial: null, buffering: 0, stalls: 0, played: 0, q: {}, data: 0, fetchMs: 0, est: null, top: null, main: null };
  const get = async (u) => { let last = null; for (let i = 0; i < 2; i++) { try { const t = now(), res = await fetch(u, { cache: "no-store" }); if (!res.ok) throw new Error(`The stream answered ${res.status}.`); const b = await res.arrayBuffer(); return { b, ms: Math.max(1, now() - t) }; } catch (e) { last = e; } } throw last; };
  const finish = (err = null, extra = {}) => { const qs = Object.entries(r.q) as [string, number][];
    r.main = qs.length ? qs.slice().sort((a, b) => b[1] - a[1])[0][0] : null; r.top = qs.filter(([, ms]) => ms >= 2000).map(([h]) => +h).sort((a, b) => b - a)[0] ?? (r.main != null ? +r.main : null); if (r.main != null) r.main = +r.main;
    r.rate = r.initial == null || !r.played ? 0 : Math.round(r.played / (r.played + r.initial + r.buffering) * 10000) / 100;
    r.mbps = r.fetchMs ? r.data * 8 / r.fetchMs / 1000 : null; return { ...r, err, ...extra }; };
  let m; try { const { b } = await get(url); m = parseMpd(new TextDecoder().decode(b), url); }
  catch (e) { return finish(e && e.message ? (/Failed to fetch|NetworkError|Load failed/i.test(e.message) ? "The stream didn't answer (is the CDN blocked on this network?)." : e.message) : "The stream didn't load."); }
  const MS: any = (window as any).ManagedMediaSource || window.MediaSource;
  const reps = m.reps.filter(x => MS && MS.isTypeSupported(x.type)); if (!reps.length) return finish("This computer can't play the stream's video format.");
  r.levels = reps.map(x => x.h);
  const ms = new MS(); try { URL.revokeObjectURL(video.src); } catch (e) {}
  video.muted = true; video.playsInline = true; (video as any).disableRemotePlayback = true; video.src = URL.createObjectURL(ms);
  await new Promise(res => ms.addEventListener("sourceopen", res, { once: true }));
  if (m.dur) try { ms.duration = m.dur; } catch (e) {}
  const pick = (mbps) => { let k = 0; for (let i = 0; i < reps.length; i++) if (reps[i].bw * 1.25 <= mbps * 1e6) k = i; return k; };
  let cur = hint ? pick(hint * 0.7) : Math.max(0, reps.findIndex(x => x.bw > 1.1e6) - 1), sb = ms.addSourceBuffer(reps[cur].type), inited = -1, done = false, err = null, ended = false;
  const segRep: number[] = [], seg = reps[0].seg, count = m.dur ? Math.ceil(m.dur / seg - 1e-6) : 1e9;
  const append = (buf) => new Promise<void>((res, rej) => { const ok = () => { sb.removeEventListener("error", bad); res(); }, bad = () => { sb.removeEventListener("updateend", ok); rej(new Error("The player couldn't use a piece of the video.")); };
    sb.addEventListener("updateend", ok, { once: true }); sb.addEventListener("error", bad, { once: true }); sb.appendBuffer(buf); });
  const ahead = () => { const b = video.buffered, t = video.currentTime; for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 0.3 && b.end(i) > t) return b.end(i) - t; return 0; };
  // the loader: one piece at a time, each at the quality the measured speed allows
  const loader = (async () => { for (let i = 0; i < count && !done; i++) {
      while (!done && ahead() > AHEAD) await sleep(200); if (done) break;
      if (r.est != null) cur = pick(r.est);
      const rep = reps[cur];
      try { if (inited !== cur) { if (inited >= 0 && rep.type !== reps[inited].type && sb.changeType) sb.changeType(rep.type); const x = await get(new URL(fillTpl(rep.init, rep), rep.base).href); r.data += x.b.byteLength; await append(x.b); inited = cur; }
        const x = await get(new URL(fillTpl(rep.media, rep, rep.start + i), rep.base).href); r.data += x.b.byteLength; r.fetchMs += x.ms;
        const mb = x.b.byteLength * 8 / x.ms / 1000; r.est = r.est == null ? mb : 0.6 * r.est + 0.4 * mb;
        segRep[i] = rep.h; if (done) break; await append(x.b); }
      catch (e) { if (!done) err = (e && e.message) || "A piece of the video didn't arrive."; break; } }
    if (!done && !err) { try { if (ms.readyState === "open") ms.endOfStream(); } catch (e) {} ended = true; } })();
  let waiting = true, last = now();
  const onWait = () => { if (r.initial != null && !waiting) r.stalls++; waiting = true; }, onPlay = () => { if (r.initial == null) r.initial = now() - t0; waiting = false; };
  video.addEventListener("waiting", onWait); video.addEventListener("playing", onPlay);
  video.play().catch(() => {});
  const result = await new Promise<any>((done2) => { const iv = setInterval(() => { const t = now(), dt = t - last; last = t;
      if (video.paused && !video.ended && t - t0 > 500) video.play().catch(() => {});
      const h = segRep[Math.floor(video.currentTime / seg + 1e-6)] || null;
      if (r.initial != null) { if (!waiting && !video.paused) { r.played += dt; if (h) r.q[h] = (r.q[h] || 0) + dt; } else if (waiting) r.buffering += dt; }
      onTick({ ...r, waiting, quality: h, elapsed: t - t0, ahead: ahead() });
      const why = err ? "err" : stop.current ? "stopped" : r.played >= watchMs() || video.ended || (ended && video.currentTime >= (m.dur || 0) - 0.1) ? "done" : r.initial == null && t - t0 > 20000 ? "nostart" : t - t0 > watchMs() + 60000 ? "slow" : "";
      if (!why) return; clearInterval(iv); done2(why); }, 250); });
  done = true; video.pause(); video.removeEventListener("waiting", onWait); video.removeEventListener("playing", onPlay); await loader.catch(() => {});
  return finish(result === "nostart" ? "The video didn't start within 20 s." : err, { stopped: result === "stopped", unfinished: result === "slow" });
}
export const streamGrade = (y) => !y || y.err || y.initial == null ? "bad" : y.buffering === 0 && y.initial < 5000 ? "good" : y.buffering < 2000 ? "some" : "bad";
