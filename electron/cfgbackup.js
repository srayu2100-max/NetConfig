// Scheduled config backups (roadmap Must 1, 21 Dec 2026): a scheduler job ("config-backup") that signs in to each
// chosen device by itself over SSH or Telnet, turns paging off, reads the whole configuration, and keeps a new version
// only when it changed (the same cleaning and SHA-256 as Config backups in the page, so clock and uptime lines don't
// count). A change, or a device that couldn't be read, raises an alert through the alert hub (alerts.js).
//
// New versions go to the page, which keeps them with the other config versions (netconfig/d/configs) and applies the
// job's retention. When the window isn't open they wait in config-inbox.json and the page takes them when it starts.
//
// params: { targets: [{ device, name, hotel, vendor, host, port, proto: "ssh" | "telnet", user, auth: "password" |
//           "key" | "agent", keyPath, oldSsh }], keep: versions per device (default 50), alertChange, alertFail }
// secrets (kept encrypted by the scheduler): "pw:<device>", "enable:<device>", "pass:<device>" (a key's passphrase).
const { app, ipcMain, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");
const net = require("net");
const crypto = require("crypto");
const lock = require("./datalock");

const INBOX = () => path.join(app.getPath("userData"), "config-inbox.json");
// The command that turns paging off and the one that prints the whole config, per vendor (as in Backups.tsx).
const SHOWCFG = { ios: ["terminal length 0", "show running-config"], cbs: ["terminal datadump", "show running-config"], aruba: ["no page", "show running-config"], aoss: ["no page", "show running-config"],
  comware: ["screen-length disable", "display current-configuration"], huawei: ["screen-length 0 temporary", "display current-configuration"], junos: ["", "show configuration | display set | no-more"],
  fortios: ["", "show full-configuration"], mikrotik: ["", "/export"] };
// The same as clean() in src/netconfig/nc.ts, so the page and this file agree on "no change".
const clean = (s) => String(s || "").split(/\r?\n/).filter((l) => !/^(! Last configuration change|! NVRAM config last updated|ntp clock-period|Current configuration :|.*uptime is |#\s*\d{4}-\d\d-\d\d \d\d:\d\d:\d\d by RouterOS)/i.test(l.trim())).join("\n").trim();
const sha = (s) => crypto.createHash("sha256").update(s, "utf8").digest("hex");
const strip = (t) => String(t).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\x1b[()][A-Z0-9]/g, "").replace(/\r/g, "");
const MORE = /(--\s?More\s?--|---- More ----|<--- More --->|Press any key to continue)\s*$/i;
const PROMPT = /(^|\n)[^\n]{0,80}[#>$\]]\s?$/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A shell on the device that can be written to, with everything it sent so far.
function shellOf(stream, closeAll) {
  let out = ""; const S = { text: () => out, write: (t) => { try { stream.write(t); } catch (e) {} }, close: closeAll, closed: false };
  stream.on("data", (d) => { out += d.toString("utf8"); if (out.length > 4e6) out = out.slice(-4e6); });
  if (stream.stderr) stream.stderr.on("data", (d) => { out += d.toString("utf8"); });
  stream.on("close", () => { S.closed = true; });
  return S;
}
// Waits until the device is quiet for quietMs (answering --More-- with a space), or the text matches re.
async function settle(S, { quietMs = 1500, maxMs = 120000, re = null, from = 0, signal } = {}) {
  const t0 = Date.now(); let len = -1, still = 0;
  while (Date.now() - t0 < maxMs && !S.closed && !(signal && signal.aborted)) {
    await sleep(250); const T = S.text();
    if (MORE.test(strip(T.slice(-60)))) { S.write(" "); still = 0; continue; }
    if (re && re.test(strip(T.slice(from)))) return true;
    if (T.length === len) { still += 250; if (still >= quietMs && !re) return true; } else { still = 0; len = T.length; }
  }
  return !re;
}

async function openSsh(t, sec, dial) {
  const r = await dial({ host: t.host, port: +t.port || 22, user: t.user, password: sec.pw, auth: t.auth || "password", keyPath: t.keyPath, passphrase: sec.pass, oldSsh: t.oldSsh !== false }, () => {}, () => {});
  if (!r.ok) throw new Error(r.message || "The device refused the sign-in.");
  return new Promise((res, rej) => r.client.shell({ term: "vt100", cols: 200, rows: 50 }, (err, stream) => { if (err) { r.endAll(); return rej(new Error(`No shell: ${err.message}`)); } res(shellOf(stream, r.endAll)); }));
}
// Telnet: answers the device's option questions with "no", then signs in at the Username/Password prompts.
function openTelnet(t, sec, signal) {
  const not = require("./fips").refuse("telnet"); if (not) return Promise.reject(new Error(not.message));
  return new Promise((res, rej) => {
    const sock = net.connect({ host: t.host, port: +t.port || 23 }); let out = "", done = false;
    const S = { text: () => out, write: (s) => { try { sock.write(Buffer.from(String(s).replace(/\r(?!\n)/g, "\r\0"), "utf8")); } catch (e) {} }, close: () => sock.destroy(), closed: false };
    sock.setTimeout(20000, () => { if (!done) { done = true; sock.destroy(); rej(new Error("The device didn't answer in time.")); } });
    sock.on("error", (e) => { if (!done) { done = true; rej(new Error(e.code === "ECONNREFUSED" ? "The device refused the connection (is Telnet on?)." : e.message)); } });
    sock.on("close", () => { S.closed = true; });
    sock.on("data", (buf) => { const keep = []; for (let i = 0; i < buf.length; i++) { const x = buf[i];
      if (x === 255 && i + 1 < buf.length) { const c = buf[i + 1], o = buf[i + 2]; if (c >= 251 && c <= 254) { sock.write(Buffer.from([255, c === 251 ? (o === 1 || o === 3 ? 253 : 254) : 252, o])); i += 2; continue; } if (c === 250) { while (i < buf.length && !(buf[i] === 255 && buf[i + 1] === 240)) i++; i++; continue; } i++; continue; }
      keep.push(x); } out += Buffer.from(keep).toString("utf8"); });
    sock.on("connect", async () => {
      sock.setTimeout(0);
      try {
        if (await settle(S, { re: /(user ?name|login)\s*:\s*$/i, maxMs: 15000, signal })) { S.write(`${t.user || ""}\r`); }
        if (await settle(S, { re: /password\s*:\s*$/i, maxMs: 15000, from: out.length - 200, signal })) { const at = out.length; S.write(`${sec.pw || ""}\r`); await settle(S, { quietMs: 1500, maxMs: 15000, from: at, signal });
          if (/(fail|invalid|incorrect|denied|bad password)/i.test(strip(out.slice(at)))) throw new Error("The user name or password was not accepted."); }
        done = true; res(S);
      } catch (e) { done = true; sock.destroy(); rej(e); }
    });
  });
}

// Reads one device's configuration. Answers the cleaned text.
async function readConfig(t, sec, { dial, signal, log = () => {} }) {
  const S = t.proto === "telnet" ? await openTelnet(t, sec, signal) : await openSsh(t, sec, dial);
  try {
    await settle(S, { quietMs: 1200, maxMs: 15000, signal });
    // Cisco-style devices that sign in at ">" need enable for the whole config.
    if (["ios", "cbs", "aoss"].includes(t.vendor) && />\s*$/.test(strip(S.text()).trimEnd()) && sec.enable) {
      log(`${t.name}: enable`); S.write("enable\r"); await settle(S, { re: /password\s*:\s*$/i, maxMs: 8000, signal }); S.write(`${sec.enable}\r`); await settle(S, { quietMs: 1000, maxMs: 8000, signal });
    }
    const [pg, show] = SHOWCFG[t.vendor] || SHOWCFG.ios;
    if (pg) { S.write(`${pg}\r`); await settle(S, { quietMs: 900, maxMs: 10000, signal }); }
    const start = S.text().length; S.write(`${show}\r`);
    await settle(S, { quietMs: 2500, maxMs: 180000, signal });
    let lines = strip(S.text().slice(start)).replace(/ ?(--\s?More\s?--|---- More ----|<--- More --->)\s*(\x08+\s*\x08+)?/gi, "").replace(/[^\n]\x08/g, "").split("\n");
    if (lines.length && lines[0].includes(show.slice(0, 12))) lines.shift();
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    if (lines.length && PROMPT.test("\n" + lines[lines.length - 1]) && lines[lines.length - 1].length < 80) lines.pop();
    const text = clean(lines.join("\n"));
    if (!text) throw new Error("The device sent nothing back for the config command.");
    if (/^(%\s?Invalid|Invalid input|Unknown command|syntax error)/im.test(text.split("\n").slice(0, 3).join("\n"))) throw new Error(`The device refused "${show}": ${text.split("\n")[0]}`);
    try { S.write(t.vendor === "junos" || t.vendor === "mikrotik" ? "quit\r" : "exit\r"); } catch (e) {}
    return text;
  } finally { await sleep(100); try { S.close(); } catch (e) {} }
}

// Counts lines added and removed (as a multiset) and the first changed lines, for the alert's text.
function lineDiff(a, b) {
  const count = (t) => { const m = new Map(); for (const l of String(t).split("\n")) m.set(l, (m.get(l) || 0) + 1); return m; };
  const A = count(a), B = count(b), added = [], removed = [];
  for (const [l, n] of B) { const k = n - (A.get(l) || 0); for (let i = 0; i < k; i++) added.push(l); }
  for (const [l, n] of A) { const k = n - (B.get(l) || 0); for (let i = 0; i < k; i++) removed.push(l); }
  return { added: added.length, removed: removed.length, sample: [...removed.slice(0, 8).map((l) => `- ${l}`), ...added.slice(0, 8).map((l) => `+ ${l}`)] };
}

// ---------- the inbox of new versions for the page ----------
// Encrypted like the data file when "Encrypt saved data" is on (datalock.js). While that is locked nothing is added, so a
// version waiting here is never written over.
const readInbox = () => { try { const v = JSON.parse(lock.open(fs.readFileSync(INBOX())).text); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
const writeInbox = (v) => { try { fs.mkdirSync(path.dirname(INBOX()), { recursive: true }); fs.writeFileSync(INBOX(), lock.seal(JSON.stringify(v)), { mode: 0o600 }); } catch (e) {} };
function addInbox(rec) { if (lock.isStuck()) throw new Error("NetConfig's data is locked: open NetConfig and type the recovery code"); const v = readInbox(); v.push(rec); writeInbox(v.slice(-2000));
  for (const w of (BrowserWindow.getAllWindows ? BrowserWindow.getAllWindows() : [])) { try { if (!w.isDestroyed()) w.webContents.send("cfg:new", rec); } catch (e) {} } }
function ack(ids) { const s = new Set((Array.isArray(ids) ? ids : []).map(String)); writeInbox(readInbox().filter((r) => !s.has(r.id))); return { ok: true }; }

// The newest version kept for a device: in the page's records or still in the inbox.
function latest(deviceId, loadData) {
  let best = null; const data = loadData ? loadData() : {};
  for (const [k, v] of Object.entries(data || {})) if (k.startsWith("netconfig/d/configs/") && v && v.device === deviceId && (!best || String(v.at) > String(best.at))) best = v;
  for (const v of readInbox()) if (v.device === deviceId && (!best || String(v.at) > String(best.at))) best = v;
  return best;
}

function setup({ scheduler, dial, loadData, isApp }) {
  scheduler.define("config-backup", { label: "Config backup", run: async (job, ctx) => {
    const P = job.params || {}, targets = Array.isArray(P.targets) ? P.targets : [], res = [];
    if (!targets.length) return { ok: false, summary: "No devices are chosen for this backup." };
    for (const t of targets) {
      if (ctx.signal.aborted) break;
      const sec = { pw: ctx.secret(`pw:${t.device}`), enable: ctx.secret(`enable:${t.device}`), pass: ctx.secret(`pass:${t.device}`) };
      ctx.log(`${t.name}: connecting to ${t.host}:${t.port || (t.proto === "telnet" ? 23 : 22)} (${t.proto || "ssh"})`);
      try {
        for (const k of Object.keys(sec)) sec[k] = await require("./extvault").resolve(sec[k]);   // a password kept in the company's own vault is read now
        const text = await readConfig(t, sec, { dial, signal: ctx.signal, log: ctx.log }), h = sha(text), prev = latest(t.device, loadData);
        if (prev && prev.hash === h) { ctx.log(`${t.name}: no change`); res.push({ name: t.name, r: "same" }); continue; }
        const rec = { id: "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), device: t.device, hotel: t.hotel || 0, at: new Date().toISOString(), by: `Scheduled: ${job.name}`,
          text: text.slice(0, 200000), hash: h, lines: text.split("\n").length, keep: Math.max(2, Math.min(1000, +P.keep || 50)), job: job.id };
        addInbox(rec);
        if (!prev) { ctx.log(`${t.name}: first version kept`); res.push({ name: t.name, r: "first" }); continue; }
        const d = lineDiff(prev.text || "", text); ctx.log(`${t.name}: CHANGED +${d.added} −${d.removed}`); res.push({ name: t.name, r: "changed", ...d });
        if (P.alertChange !== false) await ctx.notify({ severity: "warning", key: `cfg-change:${t.device}:${h}`, title: `${t.name}: the config changed`,
          body: `${d.added} line${d.added === 1 ? "" : "s"} added, ${d.removed} removed since ${new Date(prev.at).toLocaleString("en-GB")}.\n${d.sample.join("\n")}${d.added + d.removed > 16 ? "\n…" : ""}\nSee Config backups › What changed.` });
      } catch (e) {
        const m = String(e && e.message || e); ctx.log(`${t.name}: FAILED: ${m}`); res.push({ name: t.name, r: "failed", message: m });
        if (P.alertFail !== false) await ctx.notify({ severity: "critical", key: `cfg-fail:${t.device}`, repeatMinutes: 360, title: `${t.name}: the scheduled backup failed`, body: `${t.host}: ${m}` });
      }
    }
    const n = (r) => res.filter((x) => x.r === r).length, failed = n("failed");
    return { ok: !failed, data: res, summary: [n("changed") && `${n("changed")} changed`, n("first") && `${n("first")} first backup${n("first") === 1 ? "" : "s"}`, n("same") && `${n("same")} no change`, failed && `${failed} failed (${res.filter((x) => x.r === "failed").map((x) => x.name).join(", ")})`].filter(Boolean).join(", ") || "nothing read" };
  } });
  const fromApp = (e) => { try { return isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL()); } catch (x) { return false; } };
  ipcMain.handle("cfg:inbox", (e) => (fromApp(e) ? readInbox() : []));
  ipcMain.handle("cfg:ack", (e, ids) => (fromApp(e) ? ack(ids) : { ok: false }));
}

module.exports = { INBOX, setup, readConfig, inbox: { list: readInbox, add: addInbox }, _test: { clean, sha, lineDiff, readInbox, ack, latest, SHOWCFG } };
