// Known answers for the speed test's maths (src/netconfig/tools/measure.ts): a simulated line with TCP slow start must
// read within 1 % of its real speed, latency is the median after the first request, jitter the mean change.
// Run: node scripts/test-measure.mjs (Node 22.18 or newer reads the .ts file as it is).
import { steadyMbps, streamsMbps, latencyOf, median, jitterOf, warmMs } from "../src/netconfig/tools/measure.ts";
let bad = 0; const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) bad++; };
const near = (x, want, pct = 1) => Math.abs(x - want) <= want * pct / 100;

// A line of `mbps` whose speed climbs from 0 over `rampMs` (slow start), read every 50 ms for `ms`.
const line = (mbps, rampMs, ms, step = 50) => { const s = [[0, 0]]; let b = 0;
  for (let t = step; t <= ms; t += step) { const f = Math.min(1, t / rampMs); b += (mbps * 1e6 / 8) * f * step / 1000; s.push([t, Math.round(b)]); } return s; };
for (const [mbps, ramp] of [[1, 800], [25, 800], [100, 1000], [500, 1500], [940, 2000]]) {
  const s = line(mbps, ramp, 8000), whole = (s[s.length - 1][1] * 8) / (8000 * 1000), got = steadyMbps(s, warmMs(8000));
  ok(near(got, mbps), `${mbps} Mbit/s line with ${ramp} ms slow start reads ${got.toFixed(1)} (counting the start read ${whole.toFixed(1)})`);
}
// Upload: each upload counted when finished; 3 streams, sizes doubling from 64 KB while an upload takes under 250 ms,
// each stream's first upload slowed by the warm-up, streams starting 120 ms apart.
for (const mbps of [2, 50, 300]) { const per = mbps * 1e6 / 8 / 3, reqs = [];
  for (let n = 0; n < 3; n++) { let t = 120 * n, size = 65536, first = true; while (t < 8000) { const d = size / per * 1000 * (first ? 3 : 1); reqs.push([n, t, t + d, size]); t += d; if (d < 250 && size < 8 << 20) size *= 2; first = false; } }
  const got = streamsMbps(reqs, warmMs(8000)); ok(near(got, mbps), `${mbps} Mbit/s upload in 3 streams reads ${got.toFixed(1)}`); }
// A very slow line: one reply is most of the data, so the whole transfer is used.
ok(near(steadyMbps([[0, 0], [7900, 900000], [8000, 1000000]], 1600), 1), "a slow line where little comes after the warm-up uses the whole transfer");
ok(steadyMbps([[0, 0]], 1000) === 0 && steadyMbps([], 1000) === 0, "no data reads 0");
ok(warmMs(8000) === 1600 && warmMs(2000) === 1000 && warmMs(30000) === 3000, "warm-up is a fifth of the test, 1 to 3 s");

// Latency: the first request opens the connection (DNS, TLS) and is dropped.
const l = latencyOf([180, 20, 22, 21, 25, 20]);
ok(l.ping === 21 && near(l.jitter, (2 + 1 + 4 + 5) / 4), `latency 21 ms, jitter ${l.jitter} ms; the 180 ms first request is left out`);
ok(median([3, 1, 2]) === 2 && median([4, 1, 3, 2]) === 2.5 && median([]) === null, "median of odd, even and empty lists");
ok(jitterOf([10]) === 0 && jitterOf([10, 14, 12]) === 3, "jitter of one reply is 0; of 10, 14, 12 is 3");
ok(latencyOf([]) === null && latencyOf([5, 7]).ping === 6, "no replies is null; with 2 replies both count");

console.log(bad ? `FAIL ${bad} check(s)` : "PASS measure"); process.exit(bad ? 1 : 0);
