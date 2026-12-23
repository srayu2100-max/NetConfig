// Session recording with timed replay (the market report's Should 29, 23 Dec 2026): what a terminal showed, with the
// time of each piece, so it can be played again as it happened, and searched by the commands that were sent.
//
// Recordings can hold secrets, so:
//   - nothing is recorded until the person presses Record, or turns recording on for a session or for all of them;
//   - what is typed is never recorded by itself, only what the device showed and the audit log's own command lines, so a
//     password typed at a password prompt isn't there;
//   - passwords and keys that do show are taken out before anything is written (recmask.js);
//   - each recording is encrypted with a key of its own (AES-256-GCM), and that key is locked by the computer's
//     keychain (Electron safeStorage). Without a keychain NetConfig refuses to record rather than keep it in the open;
//   - they stay on this computer, are not in NetConfig's backups, and can be deleted by hand or after some days.
//
// The audit log (audit.js) has an entry when a recording starts, one with the file's SHA-256 when it ends, one when it
// is deleted or exported, and each command sent meanwhile names its recording. So a recording changed later no longer
// matches the audit log, whose own entries are chained.
//
// Files, in recordings/ in the app's data folder: <id>.ncrec, a header line and then one encrypted line per few seconds
// (each tied to its place, so lines can't be swapped); <id>.json, what the list shows.
const { app, ipcMain, safeStorage, dialog, BrowserWindow } = require("electron");
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const { Masker } = require("./recmask");

const DIR = () => path.join(app.getPath("userData"), "recordings"), SETTINGS = () => path.join(app.getPath("userData"), "recordings.json");
const MAX = Number(process.env.NC_REC_MAX) || 200 * 1024 * 1024;   // one recording's size; it ends there and says so
const live = new Map();   // id -> the recording being made
const fileOf = (id) => path.join(DIR(), `${id}.ncrec`), metaOf = (id) => path.join(DIR(), `${id}.json`);
const isId = (id) => typeof id === "string" && /^r[a-z0-9]{8,40}$/.test(id);
const audit = (o) => { try { return require("./audit")._test.add({ kind: "record", ...o }); } catch (e) { return null; } };
const clip = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, "").slice(0, n);
const canLock = () => { try { return safeStorage.isEncryptionAvailable(); } catch (e) { return false; } };
const send = (wc, ...a) => { if (wc && !wc.isDestroyed()) wc.send(...a); };

const settings = () => { try { const s = JSON.parse(fs.readFileSync(SETTINGS(), "utf8")); return { days: Math.max(0, Math.min(3650, Math.floor(Number(s.days)) || 0)) }; } catch (e) { return { days: 0 }; } };

function seal(key, id, n, obj) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key, iv); c.setAAD(Buffer.from(`${id}:${n}`));
  const body = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}
function unseal(key, id, n, line) {
  const b = Buffer.from(line, "base64"), d = crypto.createDecipheriv("aes-256-gcm", key, b.subarray(0, 12), { authTagLength: 16 }); d.setAAD(Buffer.from(`${id}:${n}`)); d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"));
}

function start(wc, o) {
  if (!canLock()) return { ok: false, message: "This computer's keychain isn't available, so a recording couldn't be encrypted. Nothing is recorded." };
  const id = `r${Date.now().toString(36)}${crypto.randomBytes(5).toString("hex")}`, key = crypto.randomBytes(32), at = Date.now();
  const meta = { id, session: clip(o.session, 80), host: clip(o.host, 120), proto: clip(o.proto, 12), start: new Date(at).toISOString(), cols: Math.max(2, Math.min(1000, Number(o.cols) || 80)), rows: Math.max(1, Math.min(1000, Number(o.rows) || 24)) };
  const R = { wc, id, key, at, meta, n: 0, size: 0, cmds: 0, batch: [], timer: null, hash: crypto.createHash("sha256"), mask: new Masker(Array.isArray(o.hide) ? o.hide.map(String) : []) };
  R.append = (line) => { const b = Buffer.from(line + "\n"); fs.appendFileSync(fileOf(id), b, { mode: 0o600 }); R.hash.update(b); R.size += b.length; };
  try { fs.mkdirSync(DIR(), { recursive: true, mode: 0o700 }); R.append(JSON.stringify({ v: 1, ...meta, key: safeStorage.encryptString(key.toString("base64")).toString("base64") })); fs.writeFileSync(metaOf(id), JSON.stringify(meta), { mode: 0o600 }); }
  catch (e) { return { ok: false, message: `The recording couldn't be started: ${e.message}` }; }
  live.set(id, R); audit({ session: meta.session, host: meta.host, proto: meta.proto, text: "recording started", rec: id });
  return { ok: true, id };
}
const now = (R) => Date.now() - R.at;
function keep(R, events) {
  if (!events.length) return; R.batch.push(...events);
  if (R.batch.length > 2000) return write(R); if (!R.timer) R.timer = setTimeout(() => write(R), 2000);
}
function write(R) {
  clearTimeout(R.timer); R.timer = null; if (!R.batch.length) return;
  const b = R.batch; R.batch = [];
  try { R.append(seal(R.key, R.id, R.n++, b)); } catch (e) { R.batch = []; return stop(R, `the disk couldn't be written: ${e.code || e.message}`); }
  if (R.size > MAX && live.has(R.id)) stop(R, "it reached the largest size");
}
const out = (evs) => evs.map(([t, s]) => [t, "o", s]);
function stop(R, why = "") {
  if (!live.delete(R.id)) return null;
  const ms = now(R); R.batch.push(...out(R.mask.flush()));
  let bad = ""; try { clearTimeout(R.timer); R.batch.push([ms, "end"]); R.append(seal(R.key, R.id, R.n++, R.batch)); } catch (e) { bad = e.code || e.message; }
  const sha = R.hash.digest("hex"), meta = { ...R.meta, end: new Date(R.at + ms).toISOString(), ms, size: R.size, cmds: R.cmds, sha256: sha, ...(why || bad ? { note: why || `the end couldn't be written: ${bad}` } : {}) };
  try { fs.writeFileSync(metaOf(R.id), JSON.stringify(meta), { mode: 0o600 }); } catch (e) {}
  audit({ session: meta.session, host: meta.host, proto: meta.proto, text: `recording saved, ${Math.round(ms / 1000)} s, SHA-256 ${sha}${why ? ` (ended: ${why})` : ""}`, rec: R.id });
  send(R.wc, "rec:end", R.id, { why, ms }); return meta;
}

function list() {
  let fs1 = []; try { fs1 = fs.readdirSync(DIR()).filter((f) => f.endsWith(".ncrec")); } catch (e) {}
  return fs1.map((f) => { const id = f.slice(0, -6); let m = null; try { m = JSON.parse(fs.readFileSync(metaOf(id), "utf8")); } catch (e) {}
    if (!m) { try { const h = JSON.parse(fs.readFileSync(fileOf(id), "utf8").split("\n", 1)[0]); delete h.key; m = h; } catch (e) { m = { id, session: "(unreadable)" }; } }
    return { ...m, id, live: live.has(id), broken: !m.end && !live.has(id) }; }).sort((a, b) => String(b.start || "").localeCompare(String(a.start || "")));
}
// Is the file the one the audit log knows? { ok, message }
function check(id, sha) {
  const A = require("./audit")._test, chain = A.verify(), e = A.list({ limit: 20000, rec: id }).find((x) => /SHA-256 [0-9a-f]{64}/.test(x.text));
  if (!e) return { ok: false, state: "open", message: "NetConfig closed before this recording ended, so the audit log has no fingerprint for it." };
  if (!e.text.includes(sha)) return { ok: false, state: "changed", message: `This recording was changed after it was saved: it doesn't match audit log entry ${e.seq}.` };
  if (!chain.ok) return { ok: false, state: "chain", message: `The recording matches audit log entry ${e.seq}, but the audit log itself was changed: ${chain.message}` };
  return { ok: true, state: "ok", seq: e.seq, message: `Unchanged since it was recorded (audit log entry ${e.seq}).` };
}
// Answers { ok, meta, events, check }: events are [ms, "o", text], [ms, "r", cols, rows], [ms, "c", command, from].
function read(id) {
  if (!isId(id)) return { ok: false, message: "not allowed" };
  if (live.has(id)) return { ok: false, message: "This recording is still being made. Stop it first." };
  let buf; try { buf = fs.readFileSync(fileOf(id)); } catch (e) { return { ok: false, message: "That recording isn't there any more." }; }
  const lines = buf.toString("utf8").split("\n").filter(Boolean), chk = check(id, crypto.createHash("sha256").update(buf).digest("hex"));
  let head, key; try { head = JSON.parse(lines[0]); key = Buffer.from(safeStorage.decryptString(Buffer.from(head.key, "base64")), "base64"); }
  catch (e) { return { ok: false, message: "This recording can't be opened: it was made by another user or on another computer, or its key was damaged." }; }
  const events = []; let bad = "";
  for (let i = 1; i < lines.length; i++) { try { events.push(...unseal(key, id, i - 1, lines[i])); } catch (e) { bad = `Part ${i} of ${lines.length - 1} is damaged; the replay stops there.`; break; } }
  delete head.key; let meta = head; try { meta = { ...head, ...JSON.parse(fs.readFileSync(metaOf(id), "utf8")) }; } catch (e) {}
  return { ok: true, meta, events: events.filter((e) => e[1] !== "end"), check: chk, ...(bad ? { bad } : {}) };
}
function remove(id, why = "") {
  if (!isId(id) || live.has(id)) return { ok: false, message: "Stop this recording first." };
  let m = {}; try { m = JSON.parse(fs.readFileSync(metaOf(id), "utf8")); } catch (e) {}
  try { fs.unlinkSync(fileOf(id)); } catch (e) { return { ok: false, message: "That recording isn't there any more." }; }
  try { fs.unlinkSync(metaOf(id)); } catch (e) {}
  audit({ session: m.session, host: m.host, proto: m.proto, text: `recording deleted${why ? ` (${why})` : ""}`, rec: id }); return { ok: true };
}
// Recordings older than the days chosen are deleted (0: kept until deleted by hand).
function tidy() { const { days } = settings(); if (!days) return 0; let n = 0;
  for (const m of list()) if (!m.live && m.start && Date.now() - Date.parse(m.start) > days * 864e5 && remove(m.id, `older than ${days} days`).ok) n++; return n; }

// asciinema's .cast file (version 2), which other players open, or the plain text.
const cast = (r) => [JSON.stringify({ version: 2, width: r.meta.cols, height: r.meta.rows, timestamp: Math.floor(Date.parse(r.meta.start) / 1000), title: r.meta.session }),
  ...r.events.filter((e) => e[1] !== "c").map((e) => JSON.stringify(e[1] === "r" ? [e[0] / 1000, "r", `${e[2]}x${e[3]}`] : [e[0] / 1000, "o", e[2]]))].join("\n") + "\n";
const plain = (r) => r.events.filter((e) => e[1] === "o").map((e) => e[2]).join("").replace(/\x1b\[[0-9;?<=>]*[ -/]*[@-~]|\x1b[\]P_^][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b./g, "").replace(/[^\n]\x08/g, "").replace(/\r+\n/g, "\n").replace(/[\x00-\x08\x0b-\x1f]/g, "");

let timer = null;
function register(isApp) {
  const fromApp = (e) => { try { return isApp(e.senderFrame.url); } catch (x) { return false; } };
  const mine = (e, id) => { const R = live.get(id); return R && R.wc === e.sender ? R : null; };
  ipcMain.handle("rec:start", (e, o) => fromApp(e) ? start(e.sender, o || {}) : { ok: false, message: "not allowed" });
  ipcMain.handle("rec:stop", (e, id) => { const R = mine(e, id); return R ? { ok: true, meta: stop(R) } : { ok: false }; });
  ipcMain.on("rec:data", (e, id, text) => { const R = mine(e, id); if (R) keep(R, out(R.mask.push(now(R), text))); });
  ipcMain.on("rec:size", (e, id, c, r) => { const R = mine(e, id); if (R && c > 0 && r > 0) keep(R, [...out(R.mask.flush()), [now(R), "r", Math.floor(c), Math.floor(r)]]); });
  ipcMain.on("rec:mark", (e, id, text, via) => { const R = mine(e, id); if (!R) return; R.cmds++; keep(R, [[now(R), "c", R.mask.text(clip(text, 1000)), clip(via, 40)]]); });
  ipcMain.on("rec:hide", (e, id, s) => { const R = mine(e, id); if (R) R.mask.hide(s); });
  ipcMain.handle("rec:list", (e) => fromApp(e) ? { ok: true, rows: list(), canLock: canLock(), ...settings() } : { ok: false });
  ipcMain.handle("rec:read", (e, id) => { if (!fromApp(e)) return { ok: false, message: "not allowed" }; return read(id); });
  ipcMain.handle("rec:remove", (e, id) => fromApp(e) ? remove(id) : { ok: false, message: "not allowed" });
  ipcMain.handle("rec:days", (e, n) => { if (!fromApp(e)) return { ok: false }; const days = Math.max(0, Math.min(3650, Math.floor(Number(n)) || 0)); fs.writeFileSync(SETTINGS(), JSON.stringify({ days })); return { ok: true, days, removed: tidy() }; });
  ipcMain.handle("rec:export", async (e, id, kind) => { if (!fromApp(e)) return { ok: false }; const r = read(id); if (!r.ok) return r;
    const ext = kind === "text" ? "txt" : "cast", name = `${r.meta.session || "Session"} ${String(r.meta.start).slice(0, 16).replace(/[:T]/g, "-")}.${ext}`.replace(/[\\/:*?"<>|]/g, "_");
    const s = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { title: "Export the recording", defaultPath: path.join(app.getPath("documents"), name) }); if (s.canceled || !s.filePath) return { ok: false, cancelled: true };
    try { fs.writeFileSync(s.filePath, ext === "txt" ? plain(r) : cast(r), { mode: 0o600 }); } catch (x) { return { ok: false, message: x.message }; }
    audit({ session: r.meta.session, host: r.meta.host, proto: r.meta.proto, text: `recording exported to ${path.basename(s.filePath)}`, rec: id }); return { ok: true, path: s.filePath }; });
  try { tidy(); } catch (e) {} timer = setInterval(() => { try { tidy(); } catch (e) {} }, 6 * 36e5); if (timer.unref) timer.unref();
}
const closeFor = (wc) => { for (const R of [...live.values()]) if (R.wc === wc) stop(R, "the window closed"); };
const stopAll = () => { for (const R of [...live.values()]) stop(R, "NetConfig closed"); };
module.exports = { register, closeFor, stopAll, _test: { list, read, tidy, fileOf, cast, plain, live } };
