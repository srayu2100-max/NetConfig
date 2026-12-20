// The Wi-Fi and LAN test reports (owner, 6 Dec 2026: "Full report of WiFi test and analysis with graphs", "have
// summary report, report each room each location, make sure that WiFi and LAN testing have the function support").
// - Summary: the grade, Wi-Fi and LAN averages, a speed graph for every place, speed, websites and video by place, the
//   findings with what to do, and every test.
// - Place report: one page for each room or location (or only the one chosen): its Wi-Fi and its LAN results side by
//   side, the websites (Time, PR), the video table (performance rate, initial loading, buffering, data used) and
//   what was found there.
// The findings come from fixed rules (analyse below), so every report checks the same things.
import { pr } from "./WifiTest";
import { qLabel } from "./streamTest";

export const TARGET = { down: 25, up: 10, ping: 50, video: "1080p", rate: 90 };
const VQ = ["720p", "1080p", "2160p"];
const f1 = (n) => n == null || isNaN(n) ? "-" : n >= 100 ? String(Math.round(n)) : Number(n).toFixed(1);
const kindOf = (r) => (r.kind || "wifi") === "lan" ? "lan" : "wifi";
const when = (iso) => new Date(iso).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" });
const avg = (xs) => { const v = xs.filter(x => x != null && !isNaN(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

// The latest Wi-Fi and LAN result of each place.
export function byPlace(rows) {
  const m = new Map();
  for (const r of [...rows].sort((a, b) => String(b.at).localeCompare(String(a.at)))) { const k = (r.place || "Not named").trim() || "Not named", e = m.get(k) || { place: k, wifi: null, lan: null, all: [] };
    e.all.push(r); if (!e[kindOf(r)]) e[kindOf(r)] = r; m.set(k, e); }
  return [...m.values()].sort((a, b) => a.place.localeCompare(b.place, undefined, { numeric: true }));
}
export const passes = (r) => !!r && r.down != null && r.down >= TARGET.down && (r.up == null || r.up >= TARGET.up) && (r.ping == null || r.ping <= TARGET.ping)
  && (!r.video || !r.video[TARGET.video] || r.video[TARGET.video].rate == null || r.video[TARGET.video].rate >= TARGET.rate);

// What was found at one place: [level, title, what to do].
export function analyse(p) {
  const out = [], w = p.wifi, l = p.lan;
  if (w && w.down != null && w.down < TARGET.down) {
    if (l && l.down != null && l.down >= TARGET.down) out.push(["Urgent", `Wi-Fi is slow (${f1(w.down)} of ${TARGET.down} Mbit/s) but the LAN cable here is fast (${f1(l.down)}): the cause is Wi-Fi, not the internet line.`, "Check the nearest access point (signal, channel, number of guests), or add one."]);
    else if (l && l.down != null) out.push(["Urgent", `Wi-Fi and LAN are both slow (${f1(w.down)} and ${f1(l.down)} Mbit/s).`, "Check the switch port, the uplink and the internet line before the Wi-Fi."]);
    else out.push(["Urgent", `Wi-Fi download is under target (${f1(w.down)} of ${TARGET.down} Mbit/s).`, "Test the LAN port in the same place to see whether the Wi-Fi or the line is the cause."]); }
  if (l && l.down != null && l.down < TARGET.down && !(w && w.down != null && w.down < TARGET.down)) out.push(["Urgent", `LAN download is under target (${f1(l.down)} Mbit/s).`, "Check the port speed (100 Mbit/s or 1 Gbit/s), the cable and the switch uplink."]);
  for (const [k, r] of [["Wi-Fi", w], ["LAN", l]] as any) { if (!r) continue;
    if (r.up != null && r.up < TARGET.up) out.push(["Check", `${k} upload is low (${f1(r.up)} of ${TARGET.up} Mbit/s); video calls will struggle.`, "Check the upload limit set for this network."]);
    if (r.ping != null && r.ping > TARGET.ping) out.push(["Check", `${k} latency is high (${f1(r.ping)} ms${r.jitter != null ? `, jitter ${f1(r.jitter)} ms` : ""}).`, "Look for a crowded channel or a busy uplink."]);
    const v = r.video && r.video[TARGET.video]; if (v && v.rate != null && v.rate < TARGET.rate) out.push(["Check", `${k}: ${TARGET.video} video is not smooth (${Number(v.rate).toFixed(2)} %).`, "Guests will see buffering on HD video here."]);
    const y = r.stream; if (y && y.err) out.push(["Check", `${k}: the streaming video didn't play (${y.err})`, "Check that video sites aren't blocked by the content filter."]);
    else if (y && y.stalls) out.push(["Check", `${k}: the streaming video stopped to load ${y.stalls} time${y.stalls === 1 ? "" : "s"} (${(y.buffering / 1000).toFixed(1)} s).`, "Guests will see buffering on video here; check the signal and the uplink."]);
    const slow = (r.web || []).filter(x => x.ms != null && x.ms > 3000); if (slow.length) out.push(["Check", `${k}: ${slow.length} website${slow.length === 1 ? "" : "s"} took over 3 s.`, "Check DNS and the content filter."]); }
  if (!out.length && (w || l)) out.push(["Good", "Everything tested here meets the targets.", "Nothing; keep this result to compare with the next test."]);
  if (!w) out.push(["Info", "No Wi-Fi test here yet.", "Run the test on a phone or laptop on the guest Wi-Fi."]);
  if (!l) out.push(["Info", "No LAN test here yet.", "Plug a laptop into the room's LAN port and run the test, to tell Wi-Fi problems from line problems."]);
  return out;
}
export function grade(places) { const n = places.filter(p => (p.wifi || p.lan) && !passes(p.wifi || p.lan) || (p.wifi && !passes(p.wifi)) || (p.lan && !passes(p.lan))).length;
  return { fail: n, letter: n === 0 ? "A" : n === 1 ? "B" : n <= 3 ? "C" : "D" }; }

// ---------- drawing ----------
function pdf(): any { const w: any = window; if (!(w.jspdf && w.jspdf.jsPDF)) throw new Error("The PDF maker isn't loaded. Reload the page and try again."); return new w.jspdf.jsPDF({ orientation: "portrait", unit: "pt", format: "a4" }); }
const TEAL = [15, 118, 110], AMBER = [245, 158, 11], RED = [220, 38, 38], GREY = [107, 114, 128];
function ctx(doc, meta, info: any = {}) {
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), L = 40, R = W - 40; const c: any = { doc, W, H, L, R, y: 0 }; const m = info;
  c.page = (title) => { if (c.y) doc.addPage(); c.y = 46; doc.setTextColor(...TEAL); doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.text("NETCONFIG · WI-FI AND LAN TEST", L, c.y);
    doc.setTextColor(0); doc.setFontSize(17); c.y += 20; doc.text(title, L, c.y); doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...GREY); c.y += 14; doc.text(meta, L, c.y);
    doc.setDrawColor(...TEAL); doc.setLineWidth(2); c.y += 8; doc.line(L, c.y, R, c.y); doc.setLineWidth(0.5); doc.setDrawColor(210); doc.setTextColor(0); c.y += 22; };
  c.need = (h, title) => { if (c.y + h > H - 40) c.page(title); };
  c.h2 = (t) => { doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(0); doc.text(t, L, c.y); c.y += 14; doc.setFont("helvetica", "normal"); doc.setFontSize(9); };
  c.note = (t) => { doc.setFontSize(8); doc.setTextColor(...GREY); const ls = doc.splitTextToSize(t, R - L); doc.text(ls, L, c.y); c.y += ls.length * 10 + 4; doc.setTextColor(0); doc.setFontSize(9); };
  c.table = (head, rows, xs, title) => { doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(...GREY); head.forEach((h, i) => doc.text(h, xs[i], c.y)); c.y += 4; doc.line(L, c.y, R, c.y); c.y += 11; doc.setFont("helvetica", "normal"); doc.setTextColor(0);
    for (const r of rows) { c.need(14, title); r.forEach((t, i) => doc.text(String(t ?? "-"), xs[i], c.y)); c.y += 13; } c.y += 6; };
  c.finding = ([lvl, t, todo], title) => { const ls = doc.splitTextToSize(t, R - L - 70), td = doc.splitTextToSize(`What to do: ${todo}`, R - L - 70), h = (ls.length + td.length) * 11 + 10; c.need(h, title);
    const col = lvl === "Urgent" ? RED : lvl === "Check" ? AMBER : lvl === "Good" ? TEAL : GREY; doc.setFillColor(...col); doc.roundedRect(L, c.y - 9, 56, 14, 3, 3, "F"); doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.text(lvl, L + 28, c.y, { align: "center" });
    doc.setTextColor(0); doc.setFontSize(9); doc.text(ls, L + 66, c.y); doc.setFont("helvetica", "normal"); doc.setTextColor(...TEAL); doc.text(td, L + 66, c.y + ls.length * 11); doc.setTextColor(0); c.y += h; };
  // Horizontal bars: [label, value, colour][] on a scale to max, with a dashed target line.
  c.bars = (items, max, target, unit, title) => { const x0 = L + 130, x1 = R - 70, sc = (v) => x0 + Math.max(0, Math.min(1, (v || 0) / max)) * (x1 - x0);
    for (const [label, v, col] of items) { c.need(16, title); doc.setFontSize(8); doc.text(String(label).slice(0, 28), L, c.y); doc.setFillColor(...col); if (v) doc.rect(x0, c.y - 7, Math.max(1, sc(v) - x0), 8, "F"); doc.text(`${f1(v)} ${unit}`, x1 + 6, c.y); c.y += 13; }
    if (target) { const tx = sc(target); doc.setDrawColor(...RED); doc.setLineDashPattern([2, 2], 0); doc.line(tx, c.y - 13 * items.length - 9, tx, c.y - 4); doc.setLineDashPattern([], 0); doc.setDrawColor(210); } c.y += 6; };
  // The certification note at the bottom of the report (or of each place's page): a short box, not a page.
  c.cert = (subject, lines, ok, no, date, title) => { const txt = doc.splitTextToSize(`This certifies that the network at ${subject} was tested with NetConfig on ${date} and ${ok ? "meets" : "does not meet"} the targets. ${lines.map(([k, v]) => `${k}: ${v}`).join(" · ")}.`, c.R - c.L - 190), h = Math.max(txt.length * 11 + 34, 58);
    c.need(h + 10, title); const y0 = c.y + 4;
    doc.setDrawColor(...TEAL); doc.setLineWidth(1); doc.roundedRect(c.L, y0, c.R - c.L, h, 4, 4); doc.setLineWidth(0.5);
    doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...TEAL); doc.text("CERTIFIED BY NETCONFIG", c.L + 10, y0 + 15);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...GREY); doc.text(`Certificate no. ${no}`, c.L + 140, y0 + 15);
    doc.setFillColor(...(ok ? TEAL : RED)); doc.roundedRect(c.R - 130, y0 + 6, 120, 14, 3, 3, "F"); doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.text(ok ? "MEETS THE TARGETS" : "DOES NOT MEET TARGETS", c.R - 70, y0 + 16, { align: "center" });
    doc.setFont("helvetica", "normal"); doc.setTextColor(0); doc.setFontSize(9); doc.text(txt, c.L + 10, y0 + 30);
    doc.setFontSize(8); doc.setTextColor(...GREY); doc.text(`Tested by${m.by ? `: ${m.by}` : ""}  ______________`, c.R - 10, y0 + 30, { align: "right" }); doc.text("Checked by  ______________", c.R - 10, y0 + 44, { align: "right" });
    doc.setTextColor(0); c.y = y0 + h + 10; };
  return c;
}
const webRows = (r) => (r && r.web || []).map(w => [String(w.url).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "").slice(0, 34), String(w.where || "-").slice(0, 16), w.ms == null ? (w.why || "-") : `${(w.ms / 1000).toFixed(2)} s`, w.ms == null ? "-" : `${pr(w.ms).toFixed(2)} %`]);
const videoRows = (r) => !r || !r.video ? [] : ([["Performance rate", (v) => v.rate == null ? "-" : `${Number(v.rate).toFixed(2)} %`], ["Initial loading", (v) => v.initial == null ? "-" : `${(v.initial / 1000).toFixed(2)} s`],
  ["Buffering total time", (v) => v.buffering == null ? "-" : v.buffering ? `${(v.buffering / 1000).toFixed(2)} s` : "-"], ["Data used", (v) => v.data == null ? "-" : `${(v.data / 1048576).toFixed(2)} MB`]] as any).map(([l, fn]) => [l, ...VQ.map(k => r.video[k] && !r.video[k].err ? fn(r.video[k]) : "-")]);

// mode: "summary" | "places"; only: a place name for its page alone. Returns the PDF as a Blob.
export function makeReport(rows, { mode = "summary", only = "", hotel = "", by = "" } = {}) {
  const doc = pdf(), places = byPlace(rows), meta = `${hotel ? `${hotel} · ` : ""}${rows.length} test${rows.length === 1 ? "" : "s"} from ${when(rows[rows.length - 1].at)} to ${when(rows[0].at)} · made ${when(new Date().toISOString())}${by ? ` by ${by}` : ""}`;
  const c = ctx(doc, meta, { by });
  const no = (k) => { let h = 7; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return `NC-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${h.toString(36).toUpperCase().slice(-5).padStart(5, "0")}`; };
  const tested = (rs) => when(rs.reduce((a, r) => r.at > a ? r.at : a, rs[0].at));
  const fails = (p) => (p.wifi && !passes(p.wifi)) || (p.lan && !passes(p.lan));
  if (mode === "summary") {
    const T = "Summary report"; c.page(T); const g = grade(places), wifi = rows.filter(r => kindOf(r) === "wifi"), lan = rows.filter(r => kindOf(r) === "lan");
    doc.setFillColor(...(g.letter === "A" ? TEAL : g.letter === "D" ? RED : AMBER)); doc.circle(c.L + 22, c.y + 4, 22, "F"); doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(22); doc.text(g.letter, c.L + 22, c.y + 12, { align: "center" });
    doc.setTextColor(0); doc.setFontSize(11); doc.text(`Grade ${g.letter}: ${places.length - g.fail} of ${places.length} places meet the targets.`, c.L + 56, c.y); doc.setFont("helvetica", "normal"); doc.setFontSize(9);
    doc.text(`Wi-Fi: ${wifi.length} tests, average ${f1(avg(wifi.map(r => r.down)))} down / ${f1(avg(wifi.map(r => r.up)))} up Mbit/s, ${f1(avg(wifi.map(r => r.ping)))} ms.`, c.L + 56, c.y + 14);
    doc.text(`LAN: ${lan.length} tests, average ${f1(avg(lan.map(r => r.down)))} down / ${f1(avg(lan.map(r => r.up)))} up Mbit/s, ${f1(avg(lan.map(r => r.ping)))} ms.`, c.L + 56, c.y + 27); c.y += 50;
    c.note(`Targets: download ${TARGET.down} Mbit/s, upload ${TARGET.up} Mbit/s, latency up to ${TARGET.ping} ms, ${TARGET.video} video ${TARGET.rate} % or better. Grade A: every location passes; B: one fails; C: two or three; D: more.`);
    const max = Math.max(100, ...rows.map(r => r.down || 0)) * 1.05;
    c.h2("Download by location"); c.bars(places.flatMap(p => [...(p.wifi ? [[`${p.place} · Wi-Fi`, p.wifi.down, passes(p.wifi) ? TEAL : RED]] : []), ...(p.lan ? [[`${p.place} · LAN`, p.lan.down, passes(p.lan) ? TEAL : RED]] : [])]), max, TARGET.down, "Mbit/s", T);
    c.need(60, T); c.h2("Upload by location"); c.bars(places.flatMap(p => [...(p.wifi ? [[`${p.place} · Wi-Fi`, p.wifi.up, AMBER]] : []), ...(p.lan ? [[`${p.place} · LAN`, p.lan.up, AMBER]] : [])]), Math.max(50, ...rows.map(r => r.up || 0)) * 1.05, TARGET.up, "Mbit/s", T);
    c.need(60, T); c.h2("Latency by location"); c.bars(places.flatMap(p => [...(p.wifi ? [[`${p.place} · Wi-Fi`, p.wifi.ping, (p.wifi.ping || 0) > TARGET.ping ? RED : TEAL]] : []), ...(p.lan ? [[`${p.place} · LAN`, p.lan.ping, (p.lan.ping || 0) > TARGET.ping ? RED : TEAL]] : [])]), Math.max(100, ...rows.map(r => r.ping || 0)) * 1.05, TARGET.ping, "ms", T);
    c.need(80, T); c.h2("Locations at a glance");
    c.table(["Location", "Wi-Fi down", "LAN down", `Wi-Fi ${TARGET.video}`, "Result"], places.map(p => [p.place.slice(0, 26), f1(p.wifi && p.wifi.down), f1(p.lan && p.lan.down), p.wifi && p.wifi.video && p.wifi.video[TARGET.video] && p.wifi.video[TARGET.video].rate != null ? `${Number(p.wifi.video[TARGET.video].rate).toFixed(2)} %` : "-",
      ((p.wifi && !passes(p.wifi)) || (p.lan && !passes(p.lan))) ? "Fails" : "Passes"]), [c.L, c.L + 170, c.L + 250, c.L + 330, c.L + 420], T);
    // Every test's results, not only the speed (owner, 20 Dec 2026: "summary report need to have all test, speed and
    // Web, video test result"): the latest Wi-Fi and LAN test of each place.
    const latest = places.flatMap(p => [...(p.wifi ? [[`${p.place.slice(0, 20)} · Wi-Fi`, p.wifi]] : []), ...(p.lan ? [[`${p.place.slice(0, 20)} · LAN`, p.lan]] : [])]) as [string, any][];
    c.need(80, T); c.h2("Speed by location");
    c.table(["Location", "Download", "Upload", "Latency", "Jitter", "Bufferbloat"], latest.map(([k, r]) => [k, `${f1(r.down)} Mbit/s`, r.up != null ? `${f1(r.up)} Mbit/s` : "-", r.ping != null ? `${f1(r.ping)} ms` : "-", r.jitter != null ? `${f1(r.jitter)} ms` : "-", r.bloat ? `Grade ${r.bloat}` : "-"]), [c.L, c.L + 150, c.L + 225, c.L + 300, c.L + 360, c.L + 420], T);
    const webbed = latest.filter(([, r]) => r.web && r.web.length);
    c.need(80, T); c.h2("Websites by location");
    if (!webbed.length) c.note("No website test was saved yet.");
    else c.table(["Location", "Sites", "Average time", "Average PR", "Slowest"], webbed.map(([k, r]) => { const ok = r.web.filter(w => w.ms != null), slow = ok.slice().sort((a, b) => b.ms - a.ms)[0];
      return [k, `${ok.length} of ${r.web.length}`, ok.length ? `${(avg(ok.map(w => w.ms)) / 1000).toFixed(2)} s` : "-", ok.length ? `${avg(ok.map(w => pr(w.ms))).toFixed(2)} %` : "-", slow ? `${slow.where || String(slow.url).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "").slice(0, 22)} ${(slow.ms / 1000).toFixed(2)} s` : "-"]; }), [c.L, c.L + 150, c.L + 210, c.L + 290, c.L + 365], T);
    const vids = latest.filter(([, r]) => r.video || r.stream);
    c.need(80, T); c.h2("Video by location");
    if (!vids.length) c.note("No video test was saved yet.");
    else { c.table(["Location", "720p", "1080p", "4K", "Streamed at", "Stops", "Start"], vids.map(([k, r]) => { const y = r.stream, vr = (q) => r.video && r.video[q] && r.video[q].rate != null ? `${Number(r.video[q].rate).toFixed(1)} %` : "-";
        return [k, vr("720p"), vr("1080p"), vr("2160p"), y ? y.err ? "didn't play" : qLabel(y.top) : "-", y && !y.err ? (y.stalls ? `${y.stalls} (${(y.buffering / 1000).toFixed(1)} s)` : "None") : "-", y && !y.err && y.initial != null ? `${(y.initial / 1000).toFixed(2)} s` : "-"]; }), [c.L, c.L + 150, c.L + 200, c.L + 250, c.L + 300, c.L + 380, c.L + 440], T);
      c.note("720p, 1080p and 4K: performance rate of each quality, worked out from a download. Streamed at: the quality a real video streamed at (the highest held 2 s or more), with its stops to load and its time to start."); }
    c.need(60, T); c.h2("Findings and what to do");
    for (const p of places) for (const f of analyse(p).filter(f => f[0] === "Urgent" || f[0] === "Check")) c.finding([f[0], `${p.place}: ${f[1]}`, f[2]], T);
    if (!places.some(p => analyse(p).some(f => f[0] === "Urgent" || f[0] === "Check"))) c.finding(["Good", "Every location meets the targets.", "Nothing; keep this report to compare with the next one."], T);
    c.need(60, T); c.h2("Every test");
    c.table(["When", "Type", "Location", "Network", "Down", "Up", "Latency", "Jitter", "1080p"], rows.map(r => [when(r.at), kindOf(r) === "lan" ? "LAN" : "Wi-Fi", String(r.place || "-").slice(0, 16), String(r.network || "-").slice(0, 16), f1(r.down), f1(r.up), f1(r.ping), f1(r.jitter),
      r.video && r.video["1080p"] && r.video["1080p"].rate != null ? `${Number(r.video["1080p"].rate).toFixed(2)} %` : "-"]), [c.L, c.L + 70, c.L + 105, c.L + 190, c.L + 275, c.L + 315, c.L + 355, c.L + 400, c.L + 440], T);
    c.cert(hotel || "this site", [["Locations tested", places.length], ["Locations that meet the targets", `${places.length - g.fail} of ${places.length}`], ["Grade", g.letter], ["Wi-Fi tests", wifi.length], ["LAN tests", lan.length]], g.fail === 0, no(rows.map(r => r.at).join()), tested(rows), T);
  } else {
    for (const p of places.filter(x => !only || x.place === only)) { const T = `Location report: ${p.place}`; c.page(T);
      c.h2("Wi-Fi and LAN side by side");
      c.table(["", "Wi-Fi", "LAN cable"], [["Tested", p.wifi ? when(p.wifi.at) : "not tested", p.lan ? when(p.lan.at) : "not tested"], ["Network / port", p.wifi && p.wifi.network || "-", p.lan && p.lan.network || "-"],
        ["Download", p.wifi ? `${f1(p.wifi.down)} Mbit/s` : "-", p.lan ? `${f1(p.lan.down)} Mbit/s` : "-"], ["Upload", p.wifi ? `${f1(p.wifi.up)} Mbit/s` : "-", p.lan ? `${f1(p.lan.up)} Mbit/s` : "-"],
        ["Latency", p.wifi ? `${f1(p.wifi.ping)} ms` : "-", p.lan ? `${f1(p.lan.ping)} ms` : "-"], ["Jitter", p.wifi ? `${f1(p.wifi.jitter)} ms` : "-", p.lan ? `${f1(p.lan.jitter)} ms` : "-"],
        ["Meets the targets", p.wifi ? (passes(p.wifi) ? "Yes" : "No") : "-", p.lan ? (passes(p.lan) ? "Yes" : "No") : "-"]], [c.L, c.L + 170, c.L + 330], T);
      const max = Math.max(100, p.wifi && p.wifi.down || 0, p.lan && p.lan.down || 0) * 1.05;
      c.bars([...(p.wifi ? [["Wi-Fi download", p.wifi.down, TEAL], ["Wi-Fi upload", p.wifi.up, AMBER]] : []), ...(p.lan ? [["LAN download", p.lan.down, TEAL], ["LAN upload", p.lan.up, AMBER]] : [])], max, TARGET.down, "Mbit/s", T);
      for (const [k, r] of [["Wi-Fi", p.wifi], ["LAN", p.lan]] as any) { if (!r) continue;
        const wr = webRows(r), vr = videoRows(r);
        if (wr.length) { c.need(40 + wr.length * 13, T); c.h2(`${k}: websites`); c.table(["Browsed URLs", "Country", "Time", "PR"], wr, [c.L, c.L + 220, c.L + 330, c.L + 400], T); }
        if (vr.length) { c.need(100, T); c.h2(`${k}: video streaming`); c.table(["", ...VQ], vr, [c.L, c.L + 170, c.L + 260, c.L + 350], T); }
        const y = r.stream; if (y) { c.need(110, T); c.h2(`${k}: streaming a real video`);
          c.table(["", "Result"], y.err ? [["Video", String(y.title || "-").slice(0, 60)], ["Result", String(y.err).slice(0, 70)]] : [["Video", String(y.title || "-").slice(0, 60)], ["Quality it streamed at", `${qLabel(y.top)}${y.main && y.main !== y.top ? ` (mostly ${qLabel(y.main)})` : ""}`],
            ["Time to start", y.initial == null ? "-" : `${(y.initial / 1000).toFixed(2)} s`], ["Stops to load", y.stalls ? `${y.stalls} (${(y.buffering / 1000).toFixed(2)} s)` : "None"], ["Performance rate", y.rate == null ? "-" : `${Number(y.rate).toFixed(2)} %`], ["Speed while streaming", y.mbps == null ? "-" : `${f1(y.mbps)} Mbit/s`]], [c.L, c.L + 170], T); } }
      c.need(60, T); c.h2("Findings and what to do"); for (const f of analyse(p)) c.finding(f, T);
      if (p.all.length > 2) { c.need(60, T); c.h2("Earlier tests here"); c.table(["When", "Type", "Down", "Up", "Latency"], p.all.slice(0, 20).map(r => [when(r.at), kindOf(r) === "lan" ? "LAN" : "Wi-Fi", f1(r.down), f1(r.up), f1(r.ping)]), [c.L, c.L + 110, c.L + 170, c.L + 230, c.L + 290], T); }
      c.cert(`${p.place}${hotel ? `, ${hotel}` : ""}`, [["Wi-Fi", p.wifi ? `${f1(p.wifi.down)} down / ${f1(p.wifi.up)} up Mbit/s, ${f1(p.wifi.ping)} ms` : "not tested"], ["LAN cable", p.lan ? `${f1(p.lan.down)} down / ${f1(p.lan.up)} up Mbit/s, ${f1(p.lan.ping)} ms` : "not tested"],
        ["Network / port", [p.wifi && p.wifi.network, p.lan && p.lan.network].filter(Boolean).join(" · ") || "-"]], !fails(p), no(p.place + p.all.map(r => r.at).join()), tested(p.all), T); }
  }
  const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(...GREY); doc.text(`Page ${i} of ${n}`, c.R, c.H - 12, { align: "right" });
    doc.text("Tested and reported with NetConfig", c.L, c.H - 12); }
  return doc.output("blob");
}
