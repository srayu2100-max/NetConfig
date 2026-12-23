// NetConfig › IP Scanner rescans on a schedule (roadmap Must 10, 21 Dec 2026): the scheduler (scheduler.js) runs an
// "ip-rescan" job every so many minutes, even with the window closed when NetConfig keeps running in the tray. Each run
// scans the job's ranges with the same scan as the IP Scanner (nettools.scanRange), compares it with the job's last
// run, and sends one alert through the alert hub (alerts.js) for the devices that joined, left, changed MAC address or
// moved to another address, and for any address answered by two MAC addresses. The last 30 runs are kept per job in
// the app's data folder; the IP Scanner shows them (ipwatch:history).
const { ipcMain, app } = require("electron");
const fs = require("fs");
const path = require("path");
const nettools = require("./nettools");

const ipNum = (ip) => String(ip).split(".").reduce((n, x) => n * 256 + (+x || 0), 0);
const normMac = (m) => { const s = String(m || "").toLowerCase().replace(/[^0-9a-f]/g, ""); return s.length === 12 ? s.match(/../g).join(":") : ""; };
const dir = () => path.join(app.getPath("userData"), "ipwatch");
const file = (id) => path.join(dir(), `${String(id).replace(/[^\w.-]/g, "_")}.json`);
function history(id) { try { const v = JSON.parse(fs.readFileSync(file(id), "utf8")); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
function keep(id, entry) { const h = [entry, ...history(id)].slice(0, 30); try { fs.mkdirSync(dir(), { recursive: true }); fs.writeFileSync(file(id), JSON.stringify(h)); } catch (e) {} return h; }

const slim = (rows) => (rows || []).map((r) => ({ ip: r.ip, mac: normMac(r.mac), host: r.mdns || r.netbios || (r.dns || "").replace(/\.$/, "") || r.upnp || "", vendor: r.vendor || "" }));
// The same comparison as src/netconfig/ipplan.ts diffScans, for the main process.
function diff(prev, cur) {
  const first = (l) => { const m = new Map(); for (const r of l) if (r.ip && !m.has(r.ip)) m.set(r.ip, r); return m; }, P = first(prev), C = first(cur), macAt = new Map(prev.filter((r) => r.mac).map((r) => [r.mac, r.ip]));
  const out = { joined: [], left: [], macChanged: [], moved: [] };
  for (const [ip, r] of C) { const o = P.get(ip);
    if (!o) { const was = r.mac && macAt.get(r.mac); if (was && was !== ip && !C.has(was)) out.moved.push({ ...r, from: was }); else out.joined.push(r); continue; }
    if (o.mac && r.mac && o.mac !== r.mac) out.macChanged.push({ ...r, was: o.mac }); }
  for (const [ip, o] of P) if (!C.has(ip) && !out.moved.some((m) => m.from === ip)) out.left.push(o);
  for (const k of Object.keys(out)) out[k].sort((a, b) => ipNum(a.ip) - ipNum(b.ip));
  return out;
}
function dups(rows) { const m = new Map(); for (const r of rows) { if (!r.ip || !r.mac) continue; if (!m.has(r.ip)) m.set(r.ip, new Set()); m.get(r.ip).add(r.mac); } return [...m].filter(([, s]) => s.size > 1).map(([ip, s]) => ({ ip, macs: [...s] })); }
const who = (r) => `${r.ip}${r.host ? ` (${r.host})` : ""}`;
function message(d, dup, want, where, known = []) {
  // An unknown device (its MAC isn't in the IP plan, Devices or the scanner's known list) that joined is a warning.
  const K = new Set((known || []).map(normMac).filter(Boolean)), unk = K.size && want.unknown !== false ? d.joined.filter((r) => r.mac && !K.has(r.mac)) : [];
  const pick = { joined: want.joined !== false ? d.joined : [], left: want.left !== false ? d.left : [], macChanged: want.mac !== false ? d.macChanged : [], moved: want.mac !== false ? d.moved : [] };
  const lines = [...unk.map((r) => `Unknown device joined: ${who(r)} ${r.mac}`), ...pick.joined.filter((r) => !unk.includes(r)).map((r) => `Joined: ${who(r)}${r.mac ? ` ${r.mac}` : ""}`), ...pick.left.map((r) => `Left: ${who(r)}`),
    ...pick.macChanged.map((r) => `MAC changed: ${r.ip} was ${r.was}, now ${r.mac}`), ...pick.moved.map((r) => `Moved: ${r.mac} from ${r.from} to ${r.ip}`), ...dup.map((x) => `Duplicate IP: ${x.ip} answered from ${x.macs.join(" and ")}`)];
  if (!lines.length) return null;
  const part = [unk.length && `${unk.length} unknown`, pick.joined.length && `${pick.joined.length} joined`, pick.left.length && `${pick.left.length} left`, pick.macChanged.length && `${pick.macChanged.length} MAC changed`, pick.moved.length && `${pick.moved.length} moved`, dup.length && `${dup.length} duplicate IP`].filter(Boolean).join(", ");
  return { title: `${where}: ${part}`, body: lines.slice(0, 40).join("\n") + (lines.length > 40 ? `\n…and ${lines.length - 40} more` : ""), severity: dup.length || pick.macChanged.length || unk.length ? "warning" : "info" };
}

// One run: params { ranges: ["10.10.0.0/24", …] (empty: this computer's networks), ports, alerts: { joined, left, mac } }.
async function run(job, ctx = {}) {
  const p = job.params || {}, log = (t) => { try { if (ctx.log) ctx.log(t); } catch (e) {} };
  const ranges = (p.ranges || []).filter(Boolean).length ? p.ranges.filter(Boolean).map((cidr) => ({ cidr })) : nettools.interfaces().map((n) => ({ from: n.from, to: n.to, cidr: n.cidr }));
  if (!ranges.length) return { ok: false, summary: "This computer is on no network, so nothing was scanned." };
  const rows = [], fails = [];
  for (const r of ranges) { const x = await nettools.scanRange({ ...r, ports: p.ports || undefined }); if (!x.ok) fails.push(`${r.cidr}: ${x.message}`); else rows.push(...x.rows); }
  if (fails.length === ranges.length) return { ok: false, summary: fails.join(" ") };
  const cur = slim(rows), prev = history(job.id)[0], where = job.name || `IP scan ${ranges.map((r) => r.cidr).join(", ")}`;
  keep(job.id, { at: new Date().toISOString(), from: ranges.map((r) => r.cidr).join(", "), rows: cur });
  const d = prev ? diff(prev.rows || [], cur) : { joined: [], left: [], macChanged: [], moved: [] }, dup = dups(cur);
  const msg = prev ? message(d, dup, p.alerts || {}, where, p.known) : dup.length ? message(d, dup, {}, where) : null;
  if (msg && ctx.notify) { try { await ctx.notify({ severity: msg.severity, title: msg.title, body: msg.body, key: `ip-rescan:${job.id}:${msg.body.length}:${msg.title}` }); } catch (e) { log(`Alert not sent: ${e.message}`); } }
  const summary = `${cur.length} device${cur.length === 1 ? "" : "s"} found${prev ? `; ${d.joined.length} joined, ${d.left.length} left, ${d.macChanged.length + d.moved.length} changed` : " (first scan, kept to compare with the next)"}${dup.length ? `; ${dup.length} duplicate IP` : ""}${fails.length ? `. Not scanned: ${fails.join(" ")}` : ""}`;
  log(summary);
  return { ok: true, summary };
}

// Called from main.js once the scheduler is there (guarded until the scheduler is merged).
function register(isApp, sch) {
  if (sch && sch.define) sch.define("ip-rescan", { label: "IP scanner rescan", run });
  ipcMain.handle("ipwatch:history", (e, id) => { const u = e.senderFrame ? e.senderFrame.url : e.sender.getURL(); if (!isApp(u)) return []; return history(String(id || "")); });
  ipcMain.handle("ipwatch:available", () => !!(sch && sch.define));
}

module.exports = { register, run, _test: { diff, dups, message, slim } };
