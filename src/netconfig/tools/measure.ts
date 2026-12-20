// How the speed test turns what it saw into numbers (owner, 20 Dec 2026: "I want my network test for NetConfig accurate
// 99%"). The same rules the well-known speed tests use, so NetConfig's results match theirs:
// - Speed: the first part of a download or upload is the connection speeding up (TCP slow start, TLS, opening the
//   streams), not the line's speed. Counting it made a 500 Mbit/s line read 350. The speed is the data that arrived
//   after that warm-up, over the time after it (Ookla and Cloudflare do the same; iperf3's -O does it too).
// - Latency: the first request also opens the connection (DNS, TCP, TLS), so it is dropped. The latency is the median
//   of the rest (Cloudflare's way): the minimum reads too good and the average is pulled up by one late reply.
// - Jitter: the mean change from one reply to the next (RFC 3550's idea, as Ookla and Cloudflare show it), of the same
//   replies.
// - Bufferbloat: the median latency under load less the median latency idle, the same measure on both sides.

export const median = (xs: number[]) => { const s = (xs || []).filter(x => typeof x === "number" && isFinite(x)).sort((a, b) => a - b); if (!s.length) return null;
  const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const jitterOf = (xs: number[]) => { const v = (xs || []).filter(x => typeof x === "number" && isFinite(x)); if (v.length < 2) return 0;
  let a = 0; for (let i = 1; i < v.length; i++) a += Math.abs(v[i] - v[i - 1]); return a / (v.length - 1); };
// Round trips (ms) in the order they came back to { ping, jitter }; the first is dropped when there are more than 2.
export function latencyOf(xs: number[]) {
  const v = (xs || []).filter(x => typeof x === "number" && isFinite(x) && x >= 0), w = v.length > 2 ? v.slice(1) : v;
  if (!w.length) return null; return { ping: median(w), jitter: jitterOf(w), min: Math.min(...w), n: w.length };
}
// The warm-up a transfer of `ms` is given: a fifth of it, at least 1 s and at most 3 s (shorter tests keep more data).
export const warmMs = (ms: number) => Math.max(1000, Math.min(3000, ms / 5));
// samples: [elapsed ms, total bytes so far], in time order, starting at [0, 0]. The speed (Mbit/s) after the warm-up:
// the bytes from the first sample at or past `warm` to the last, over that time. When too little came after the warm-up
// (under half a second, or under 1/4 of the bytes on a very slow line where one reply is most of it), the whole
// transfer is used instead, so a slow line still gets a speed.
export function steadyMbps(samples: [number, number][], warm: number) {
  const s = (samples || []).filter(x => x && isFinite(x[0]) && isFinite(x[1])); if (s.length < 2) return 0;
  const [tEnd, bEnd] = s[s.length - 1]; if (!(tEnd > 0) || !(bEnd > 0)) return 0;
  const w = s.find(([t]) => t >= warm), whole = (bEnd * 8) / (tEnd * 1000);
  if (!w || tEnd - w[0] < 500 || bEnd - w[1] < bEnd / 4) return whole;
  return ((bEnd - w[1]) * 8) / ((tEnd - w[0]) * 1000);
}
// An upload is only counted once it has all arrived, so its data comes in steps, and the steps of the streams don't
// line up: one window over all of them misreads (a 50 Mbit/s line read 40). Each stream sends one upload after
// another, so its speed is the bytes of its uploads that began after the warm-up over the time from the first of them
// starting to the last ending; the line's speed is the streams' speeds added up. A stream with no upload begun after
// the warm-up (one very slow upload) counts all of its uploads instead.
// reqs: [stream, start ms, end ms, bytes] of every upload that finished.
export function streamsMbps(reqs: [number, number, number, number][], warm: number) {
  const by = new Map<number, [number, number, number, number][]>(); for (const r of reqs || []) { if (!by.has(r[0])) by.set(r[0], []); by.get(r[0]).push(r); }
  let sum = 0; for (const list of by.values()) { const late = list.filter(r => r[1] >= warm), use = late.length ? late : list;
    const t0 = Math.min(...use.map(r => r[1])), t1 = Math.max(...use.map(r => r[2])), b = use.reduce((a, r) => a + r[3], 0);
    if (t1 > t0) sum += (b * 8) / ((t1 - t0) * 1000); }
  return sum;
}
