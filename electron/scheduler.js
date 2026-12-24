// The background scheduler (roadmap engine E1, 21 Dec 2026): jobs that run by themselves, every N minutes or each day
// at a set time, while NetConfig is open or kept running in the tray (main.js: "Keep running in the background").
// Each part of NetConfig that needs something repeated defines a kind of job once, in the main process:
//
//   const sch = require("./scheduler");
//   sch.define("ip-rescan", { label: "IP scanner rescan", run: async (job, ctx) => ({ ok: true, summary: "3 new devices" }) });
//   sch.upsert({ id, kind: "ip-rescan", name: "Office LAN", everyMinutes: 60, params: { ... }, enabled: true })  // answers the job
//   sch.upsert({ kind: "config-backup", name: "Nightly", dailyAt: "02:00", params: { ... } })
//   sch.remove(id); sch.list(kind?); sch.runNow(id)
//
// run(job, ctx) gets ctx.notify(event) (the alert hub's notify with source set to the kind), ctx.log(text) (a line in
// the run's history), ctx.secret(name) / ctx.setSecret(name, value) (kept encrypted per job, like passwords for a
// scheduled backup) and ctx.signal (aborted when the run takes longer than the job's timeout).
// Jobs are kept in scheduler.json in the app's data folder; each keeps its last 20 runs. A job doesn't run twice at once.
// The page sees the same through window.netconfigDesktop.scheduler (preload.js) and hears "sched:event".
const { app, ipcMain, safeStorage, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");
const trouble = require("./trouble");

const FILE = () => path.join(app.getPath("userData"), "scheduler.json");
const kinds = new Map();     // kind -> { label, run, editable }
const running = new Map();   // job id -> Promise
let jobs = null, timer = null, alerts = null;
const newId = () => "j" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const clip = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, n);

function load() {
  if (jobs) return jobs;
  try { jobs = JSON.parse(fs.readFileSync(FILE(), "utf8")).jobs; } catch (e) { jobs = null; }
  if (!Array.isArray(jobs)) jobs = [];
  for (const j of jobs) { if (j.running) j.running = false; if (!j.nextRun) j.nextRun = nextAfter(j, Date.now()); }
  return jobs;
}
let saveT = null;
function save(now = false) {
  const write = () => { try { fs.mkdirSync(path.dirname(FILE()), { recursive: true }); const tmp = FILE() + ".tmp"; fs.writeFileSync(tmp, JSON.stringify({ v: 1, jobs }, null, 1)); fs.renameSync(tmp, FILE()); } catch (e) {} };
  clearTimeout(saveT); if (now) write(); else saveT = setTimeout(write, 200);
}

// When a job runs next, after the time t (ms): every N minutes from its last run, or the next HH:MM (on the chosen
// weekdays, 0 = Sunday) in this computer's time zone.
function nextAfter(j, t) {
  if (j.dailyAt && /^\d{1,2}:\d{2}$/.test(j.dailyAt)) {
    const [h, m] = j.dailyAt.split(":").map(Number), days = Array.isArray(j.days) && j.days.length ? j.days : [0, 1, 2, 3, 4, 5, 6];
    const d = new Date(t); d.setSeconds(0, 0); d.setHours(h, m);
    for (let i = 0; i < 8; i++) { if (d.getTime() > t && days.includes(d.getDay())) return d.toISOString(); d.setDate(d.getDate() + 1); d.setHours(h, m); }
    return new Date(t + 864e5).toISOString();
  }
  const every = Math.max(1, +j.everyMinutes || 60);
  return new Date(t + every * 60000).toISOString();
}
const describe = (j) => j.dailyAt ? `each ${Array.isArray(j.days) && j.days.length && j.days.length < 7 ? j.days.map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]).join(", ") : "day"} at ${j.dailyAt}`
  : (+j.everyMinutes % 1440 === 0 ? `every ${j.everyMinutes / 1440} day${j.everyMinutes === 1440 ? "" : "s"}` : +j.everyMinutes % 60 === 0 ? `every ${j.everyMinutes / 60} hour${j.everyMinutes === 60 ? "" : "s"}` : `every ${j.everyMinutes} minutes`);
const view = (j) => { const { secrets, ...rest } = j; const k = kinds.get(j.kind); return { ...rest, label: k ? k.label : j.kind, available: !!k, when: describe(j), running: running.has(j.id), secretNames: Object.keys(secrets || {}) }; };

function define(kind, def) { if (!kind || !def || typeof def.run !== "function") throw new Error("define(kind, { label, run })"); kinds.set(String(kind), { label: def.label || kind, run: def.run }); broadcast({ kind: "defined", job: null }); }
function list(kind) { return load().filter((j) => !kind || j.kind === kind).map(view); }
function get(id) { return load().find((j) => j.id === id) || null; }

// Adds or changes a job; answers it (as the page sees it). params are the kind's own settings.
function upsert(o) {
  o = o || {}; load();
  if (!o.kind) throw new Error("A job needs a kind.");
  const old = o.id ? get(o.id) : null;
  const j = old || { id: o.id ? clip(o.id, 60) : newId(), kind: clip(o.kind, 40), created: new Date().toISOString(), runs: [], secrets: {} };
  j.name = clip(o.name != null ? o.name : j.name || o.kind, 80);
  j.enabled = o.enabled != null ? !!o.enabled : j.enabled !== false;
  if (o.dailyAt) { j.dailyAt = String(o.dailyAt).trim(); if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(j.dailyAt)) throw new Error("The time is HH:MM, like 02:30."); j.days = Array.isArray(o.days) ? o.days.map(Number).filter((d) => d >= 0 && d <= 6) : j.days || []; delete j.everyMinutes; }
  else if (o.everyMinutes != null) { j.everyMinutes = Math.max(1, Math.min(60 * 24 * 31, Math.round(+o.everyMinutes) || 60)); delete j.dailyAt; delete j.days; }
  else if (!j.dailyAt && !j.everyMinutes) j.everyMinutes = 60;
  if (o.params !== undefined) j.params = o.params && typeof o.params === "object" ? JSON.parse(JSON.stringify(o.params)) : {};
  if (!j.params) j.params = {};
  j.timeoutMinutes = Math.max(1, Math.min(240, +o.timeoutMinutes || j.timeoutMinutes || 15));
  if (o.secrets && typeof o.secrets === "object") for (const [k, v] of Object.entries(o.secrets)) { if (v === null) delete j.secrets[k]; else if (v !== "") j.secrets[k] = seal(String(v)); }
  j.nextRun = nextAfter(j, Date.now());
  if (!old) jobs.push(j);
  save(); broadcast({ kind: "saved", job: view(j) }); return view(j);
}
function remove(id) { load(); const n = jobs.length; jobs = jobs.filter((j) => j.id !== id); save(); broadcast({ kind: "removed", id }); return { ok: jobs.length < n }; }

const seal = (s) => (safeStorage && safeStorage.isEncryptionAvailable() ? "e:" + safeStorage.encryptString(s).toString("base64") : "p:" + Buffer.from(s, "utf8").toString("base64"));
const unseal = (s) => { s = String(s || ""); try { if (s.startsWith("e:")) return safeStorage.decryptString(Buffer.from(s.slice(2), "base64")); if (s.startsWith("p:")) return Buffer.from(s.slice(2), "base64").toString("utf8"); } catch (e) {} return ""; };

function broadcast(ev) { for (const w of (BrowserWindow.getAllWindows ? BrowserWindow.getAllWindows() : [])) { try { if (!w.isDestroyed()) w.webContents.send("sched:event", ev); } catch (e) {} } }

// Runs a job now (also when it is paused, if asked from the screen). Answers the run's record.
async function runJob(j, why = "schedule") {
  if (running.has(j.id)) return running.get(j.id);
  const k = kinds.get(j.kind);
  const p = (async () => {
    const t0 = Date.now(), log = [], ac = new AbortController();
    const rec = { at: new Date(t0).toISOString(), why, ok: false, summary: "", ms: 0, log };
    broadcast({ kind: "started", job: view(j) });
    if (!k) { rec.summary = "This kind of job isn't part of this NetConfig version."; }
    else {
      const ctx = { signal: ac.signal, log: (t) => { if (log.length < 400) log.push(`${new Date().toISOString().slice(11, 19)} ${clip(t, 1000)}`); },
        notify: (ev) => (alerts ? alerts.notify({ source: j.kind, ...ev }) : Promise.resolve({ ok: false, skipped: "no hub" })),
        secret: (name) => unseal((j.secrets || {})[name]), setSecret: (name, v) => { j.secrets = j.secrets || {}; if (v == null) delete j.secrets[name]; else j.secrets[name] = seal(String(v)); save(); },
        job: view(j) };
      const to = setTimeout(() => ac.abort(), j.timeoutMinutes * 60000);
      try {
        const r = await Promise.race([Promise.resolve(k.run(j, ctx)), new Promise((_, rej) => ac.signal.addEventListener("abort", () => rej(new Error(`It took longer than ${j.timeoutMinutes} minutes and was stopped.`))))]);
        rec.ok = !r || r.ok !== false; rec.summary = clip(r && r.summary, 500) || (rec.ok ? "done" : "failed"); if (r && r.data !== undefined) rec.data = r.data;
      } catch (e) { rec.ok = false; rec.summary = clip(e && e.message ? e.message : e, 500); ac.abort(); }
      finally { clearTimeout(to); }
    }
    rec.ms = Date.now() - t0;
    if (!rec.ok) trouble.add({ level: "warning", area: "Schedules", text: `The job "${j.name}" didn't work: ${rec.summary}`, detail: log.slice(-20).join("\n") }, Object.values(j.secrets || {}).map(unseal));
    j.lastRun = rec.at; j.lastOk = rec.ok; j.lastSummary = rec.summary;
    j.runs = [rec, ...(j.runs || [])].slice(0, 20);
    j.nextRun = nextAfter(j, Date.now());
    save(); running.delete(j.id); broadcast({ kind: "finished", job: view(j), run: rec });
    return rec;
  })();
  running.set(j.id, p);
  return p;
}
async function runNow(id) { const j = get(id); if (!j) return { ok: false, summary: "That job is gone." }; return runJob(j, "run now"); }

// Every 20 seconds: the jobs whose time has come. A job missed while NetConfig was closed runs once soon after it starts.
function tick() {
  const now = Date.now();
  for (const j of load()) if (j.enabled !== false && kinds.has(j.kind) && !running.has(j.id) && Date.parse(j.nextRun) <= now) runJob(j);
}
function start(hub) { alerts = hub || alerts; load(); if (!timer) { timer = setInterval(tick, 20000); if (timer.unref) timer.unref(); setTimeout(tick, 5000); } }
function stop() { clearInterval(timer); timer = null; save(true); }
const count = () => load().filter((j) => j.enabled !== false).length;

function register(isApp, hub) {
  const fromApp = (e) => { try { return isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL()); } catch (x) { return false; } };
  const h = (ch, f) => ipcMain.handle(ch, async (e, ...a) => { if (!fromApp(e)) return { ok: false }; try { return await f(...a); } catch (x) { return { ok: false, message: x.message }; } });
  h("sched:list", (kind) => ({ ok: true, jobs: list(kind ? String(kind) : ""), kinds: [...kinds].map(([kind, d]) => ({ kind, label: d.label })) }));
  h("sched:save", (o) => ({ ok: true, job: upsert(o) }));
  h("sched:remove", (id) => remove(String(id)));
  h("sched:runNow", (id) => runNow(String(id)));
  start(hub);
}

// A job's own secret, for the main process only (office.js sends a backup job's sign-ins to the office server).
const secret = (id, name) => { const j = get(id); return j ? unseal((j.secrets || {})[name]) : ""; };
module.exports = { define, upsert, remove, list, get, secret, runNow, register, start, stop, count, _test: { nextAfter, describe, tick, reset: () => { jobs = null; running.clear(); kinds.clear(); } } };
