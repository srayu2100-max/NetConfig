// MTR statistics (owner, 20 Dec 2026, market report item 14: "Continuous MTR path view with timeline, jitter/MOS and
// HTML/PNG export", PingPlotter Pro's core). The desktop app (electron/diag.js) pings every hop once a round; this keeps
// the history and works out loss, latency, jitter and the call quality (MOS) a VoIP call on this path would get.

export type Sample = { at: number; ms: number | null };
export type HopStat = { n: number; ip: string; name: string; sent: number; lost: number; loss: number; last: number | null; avg: number | null; best: number | null; worst: number | null; stdev: number | null; jitter: number | null };

export function hopStats(n: number, ip: string, name: string, s: Sample[]): HopStat {
  const ok = s.filter((x) => x.ms != null).map((x) => x.ms as number), sent = s.length, lost = sent - ok.length;
  const avg = ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : null;
  const stdev = ok.length > 1 && avg != null ? Math.sqrt(ok.reduce((a, b) => a + (b - avg) ** 2, 0) / (ok.length - 1)) : null;
  // Jitter as RFC 3550 counts it, the mean difference between one reply and the next.
  let jd = 0, jn = 0; for (let i = 1; i < s.length; i++) { const a = s[i - 1].ms, b = s[i].ms; if (a != null && b != null) { jd += Math.abs(b - a); jn++; } }
  const last = s.length ? s[s.length - 1].ms : null;
  return { n, ip, name, sent, lost, loss: sent ? lost / sent * 100 : 0, last, avg: avg == null ? null : r1(avg), best: ok.length ? Math.min(...ok) : null, worst: ok.length ? Math.max(...ok) : null, stdev: stdev == null ? null : r1(stdev), jitter: jn ? r1(jd / jn) : null };
}
const r1 = (x: number) => Math.round(x * 10) / 10;

// The simplified ITU-T G.107 E-model PingPlotter and most VoIP tools use: effective latency, then R, then MOS (1 to 4.5).
export function mos(avg: number | null, jitter: number | null, lossPct: number): number | null {
  if (avg == null) return lossPct >= 100 ? 1 : null;
  const eff = avg + 2 * (jitter || 0) + 10;
  let R = eff < 160 ? 93.2 - eff / 40 : 93.2 - (eff - 120) / 10;
  R -= 2.5 * lossPct; R = Math.max(0, Math.min(100, R));
  return Math.round((1 + 0.035 * R + 0.000007 * R * (R - 60) * (100 - R)) * 100) / 100;
}
export const mosWord = (m: number | null) => m == null ? "-" : m >= 4.3 ? "Excellent" : m >= 4 ? "Good" : m >= 3.6 ? "Fair" : m >= 3.1 ? "Poor" : "Bad";
export const lossColor = (p: number) => p >= 10 ? "#F87171" : p >= 2 ? "#FBBF24" : p > 0 ? "#FDE68A" : "#34D399";
export const msColor = (ms: number | null) => ms == null ? "#F87171" : ms >= 200 ? "#F87171" : ms >= 100 ? "#FBBF24" : "#34D399";

// Where the trouble starts: the first hop whose loss carries on to the destination (loss at one router only, that the
// later hops don't show, is the router not answering pings, not a problem: the "ICMP rate limit" every guide warns about).
export function verdict(stats: HopStat[]): { hop: number | null; text: string; level: "ok" | "warn" | "bad" } {
  const dest = stats[stats.length - 1]; if (!dest || !dest.sent) return { hop: null, text: "Collecting…", level: "ok" };
  if (dest.loss >= 100) return { hop: null, text: "The destination doesn't answer pings at all (it may block them).", level: "bad" };
  const bad = dest.loss >= 2 || (dest.avg || 0) >= 150 || (dest.jitter || 0) >= 30;
  if (!bad) return { hop: null, text: `The path is healthy: ${r1(dest.loss)}% loss, ${dest.avg} ms, jitter ${dest.jitter ?? 0} ms.`, level: "ok" };
  let start: HopStat | null = null;
  for (let i = 0; i < stats.length; i++) { const h = stats[i]; if (!h.sent || !h.ip) continue;
    if (h.loss >= Math.max(1, dest.loss * 0.6) && stats.slice(i).filter((x) => x.ip && x.sent).every((x) => x.loss >= Math.max(1, dest.loss * 0.5))) { start = h; break; } }
  const why = [dest.loss >= 2 && `${r1(dest.loss)}% packet loss`, (dest.avg || 0) >= 150 && `${dest.avg} ms latency`, (dest.jitter || 0) >= 30 && `${dest.jitter} ms jitter`].filter(Boolean).join(", ");
  return { hop: start ? start.n : null, text: start ? `${why} at the destination, starting at hop ${start.n} (${start.name || start.ip}) and carried on to the end.` : `${why} at the destination.`, level: dest.loss >= 10 || (dest.avg || 0) >= 300 ? "bad" : "warn" };
}

const esc = (s: any) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
// The final hop's latency over time, with lost replies as red marks: an SVG the page shows and the reports carry.
export function timelineSvg(s: Sample[], w = 900, h = 180): string {
  const xs = s.slice(-600), max = Math.max(50, ...xs.map((x) => x.ms || 0)) * 1.15, pad = 34, iw = w - pad - 8, ih = h - 26;
  const X = (i: number) => pad + (xs.length < 2 ? iw : (i / (xs.length - 1)) * iw), Y = (ms: number) => 6 + ih - (ms / max) * ih;
  let d = "", pen = false; xs.forEach((x, i) => { if (x.ms == null) { pen = false; return; } d += `${pen ? "L" : "M"}${X(i).toFixed(1)},${Y(x.ms).toFixed(1)}`; pen = true; });
  const grid = [0, .25, .5, .75, 1].map((f) => { const v = Math.round(max * f); return `<line x1="${pad}" x2="${w - 8}" y1="${Y(v)}" y2="${Y(v)}" stroke="#2a2e34"/><text x="${pad - 4}" y="${Y(v) + 4}" fill="#8a919b" font-size="10" text-anchor="end">${v}</text>`; }).join("");
  const loss = xs.map((x, i) => x.ms == null ? `<rect x="${X(i) - 1.5}" y="6" width="3" height="${ih}" fill="#F87171" opacity=".55"/>` : "").join("");
  const t0 = xs[0] ? new Date(xs[0].at).toLocaleTimeString() : "", t1 = xs.length ? new Date(xs[xs.length - 1].at).toLocaleTimeString() : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="system-ui,sans-serif"><rect width="${w}" height="${h}" fill="#0f1113"/>${grid}${loss}<path d="${d}" fill="none" stroke="#60A5FA" stroke-width="1.6"/><text x="${pad}" y="${h - 4}" fill="#8a919b" font-size="10">${esc(t0)}</text><text x="${w - 8}" y="${h - 4}" fill="#8a919b" font-size="10" text-anchor="end">${esc(t1)}</text><text x="${w - 8}" y="16" fill="#8a919b" font-size="10" text-anchor="end">ms · red: lost</text></svg>`;
}
export function reportHtml(target: string, dest: string, stats: HopStat[], s: Sample[], started: number): string {
  const d = stats[stats.length - 1], m = d ? mos(d.avg, d.jitter, d.loss) : null, v = verdict(stats);
  const row = (h: HopStat) => `<tr><td>${h.n}</td><td>${esc(h.name || h.ip || "* no answer")}${h.name && h.ip ? `<br><small>${esc(h.ip)}</small>` : ""}</td><td style="color:${lossColor(h.loss)}">${h.ip ? `${r1(h.loss)}%` : "-"}</td><td>${h.sent}</td><td>${h.last ?? "-"}</td><td>${h.avg ?? "-"}</td><td>${h.best ?? "-"}</td><td>${h.worst ?? "-"}</td><td>${h.jitter ?? "-"}</td></tr>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>MTR ${esc(target)}</title><style>body{font:14px system-ui;background:#111315;color:#e5e7eb;margin:28px}table{border-collapse:collapse;width:100%}th,td{padding:6px 9px;border-bottom:1px solid #2a2e34;text-align:right}th:nth-child(2),td:nth-child(2){text-align:left}small{color:#8a919b}.k{display:flex;gap:28px;margin:14px 0}.k b{display:block;font-size:22px}</style></head><body>
<h1 style="margin:0">MTR to ${esc(target)}${dest && dest !== target ? ` (${esc(dest)})` : ""}</h1><p style="color:#8a919b">From ${new Date(started).toLocaleString()} to ${new Date().toLocaleString()} · NetConfig</p>
<div class="k"><div>Loss<b style="color:${lossColor(d ? d.loss : 0)}">${d ? r1(d.loss) : 0}%</b></div><div>Latency<b>${d && d.avg != null ? `${d.avg} ms` : "-"}</b></div><div>Jitter<b>${d && d.jitter != null ? `${d.jitter} ms` : "-"}</b></div><div>MOS (call quality)<b>${m ?? "-"} <small>${mosWord(m)}</small></b></div></div>
<p>${esc(v.text)}</p>${timelineSvg(s)}<h3>Hops</h3><table><tr><th>#</th><th>Host</th><th>Loss</th><th>Sent</th><th>Last</th><th>Avg</th><th>Best</th><th>Worst</th><th>Jitter</th></tr>${stats.map(row).join("")}</table></body></html>`;
}
