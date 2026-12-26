// The problem log (owner, 23 Dec 2026: "keep tracking log use for the way to fix the issue when use application").
// What went wrong inside LinkCore itself, what was done just before, and what to try. (The audit log is something else:
// it says who sent what to which device.) One JSON line per problem in problem-log.jsonl in the app's data folder; at
// 2 MB the file becomes problem-log.old.jsonl and a new one starts, and entries older than 30 days are not shown.
// The text files have the detail a developer needs (same message, edited: "deep detail for the development"): times to the
// millisecond, the element clicked, each call with what it was given, how long it took and how it ended, the computer,
// and the page's console warnings.
// What reaches the problem log:
//   - errors and crashes of the app, of a window, and of the page (also a preload.js that doesn't load, as in 1.0.22)
//   - every call from the page that throws or answers { ok: false, message } (watch(), around ipcMain.handle)
//   - a session whose link dropped, a scheduled job that failed, an update that failed
// Every click, page opened and call is also written as plain text, one file a day, in the folder "LinkCore Log" in the
// person's home folder (owner, 23 Dec 2026: "Tracking every click every move keep in the txt file folder"), with the
// problems in between, so the file reads as what happened. Not in Documents: macOS asks before an app may write there,
// again after each update of an app that isn't signed. Files older than 30 days are deleted; it can be turned off.
// Nothing is sent anywhere. What was typed is never written, and of what a call was given only the values named in SHOW;
// passwords, keys and communities given to that call are taken out of the message, and so is what recmask.js knows.
const { app, ipcMain, dialog, shell, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { Masker } = require("./recmask");

const FILE = () => path.join(app.getPath("userData"), "problem-log.jsonl");
const OLD = () => path.join(app.getPath("userData"), "problem-log.old.jsonl");
const OPEN = () => path.join(app.getPath("userData"), "running.json");   // there while LinkCore runs: found at the start, the last run ended badly
const MAX = 2 * 1024 * 1024, DAYS = 30, SAME = 60000, STEPS = 12;
const LEVELS = new Set(["error", "warning", "info"]);

// ---- Taking secrets out ----
const SECRET = /pass|secret|token|community|api_?key|^key$|psk|^pin$|credential/i;
// The secret values in a call's arguments, by the names they have there. For these channels every word given is one.
const ALL_SECRET = /^(ai:setKey|license:activate|rec:hide|term:answer)$/;
function secretsIn(channel, args) {
  const out = [], all = ALL_SECRET.test(channel);
  (function walk(v, named, deep) {
    if (typeof v === "string") { if (named && v.length > 2) out.push(v); return; }
    if (!v || typeof v !== "object" || deep > 5 || ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return;
    for (const [k, x] of Object.entries(v).slice(0, 200)) walk(x, named || (!Array.isArray(v) && SECRET.test(k)), deep + 1);
  })(args, all, 0);
  return out;
}
// What a call was given, for the text file: a value is shown only when its name is known to be harmless (SHOW). Of
// anything else, only its kind and size, so a config, a command, a prompt or a password can't get in.
const SHOW = new Set(["host", "port", "proto", "ip", "mac", "iface", "type", "version", "timeout", "retries", "seconds", "streams", "cols", "rows", "auth", "oldSsh", "x11", "mode", "kind", "server", "lport", "tport", "target", "targets", "level",
  "enabled", "keep", "atLogin", "provider", "everyMinutes", "dailyAt", "count", "limit", "size", "from", "to", "range", "ports", "authProto", "privProto", "monitor", "shell", "baud", "session", "name"]);
function shape(channel, args) {
  if (!args.length) return "";
  if (ALL_SECRET.test(channel)) return "[hidden]";
  const one = (v, name, deep) => {
    if (v == null || typeof v === "boolean") return String(v);
    if (v !== "" && SECRET.test(name)) return "[hidden]";
    const show = SHOW.has(name);
    if (typeof v === "number") return show ? String(v) : "number";
    if (typeof v === "string") return !v ? '""' : show ? JSON.stringify(v.slice(0, 80)) : `text(${v.length})`;
    if (ArrayBuffer.isView(v)) return `bytes(${v.byteLength})`;
    if (Array.isArray(v)) return show && v.length <= 6 && deep < 3 ? `[${v.map((x) => one(x, name, deep + 1)).join(", ")}]` : `list(${v.length})`;
    if (typeof v !== "object") return typeof v;
    const k = Object.keys(v); return deep > 2 || k.length > 40 ? `object(${k.length})` : `{ ${k.map((x) => `${x}: ${one(v[x], x, deep + 1)}`).join(", ")} }`;
  };
  return args.map((a) => one(a, "", 0)).join(", ").slice(0, 600);
}
const home = os.homedir();
function clean(text, max, secrets = []) {
  let s = String(text == null ? "" : text).slice(0, max * 2).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
  for (const x of [...secrets].sort((a, b) => b.length - a.length)) s = s.split(x).join("[hidden]");
  // "The password was refused" is a sentence, not a password: its next word stays.
  s = s.replace(/\b(password|passphrase|secret|key|token|community)\s+(?=(?:is|was|isn't|wasn't|has|for|or|and|to|not|needs|must|can't|didn't|doesn't|file|exchange)\b)/gi, "$1\u0001");
  s = new Masker().text(s).replace(/\u0001/g, " ");
  if (home && home.length > 3) s = s.split(home).join("~");
  return s.trim().slice(0, max);
}

// ---- The text files, one a day ----
const LOGS = () => path.join(app.getPath("home"), "LinkCore Log");
// The folder was "NetConfig Log" up to 1.0.34: it takes the new name, with what is in it.
function takeOldFolder() { const old = path.join(app.getPath("home"), "NetConfig Log"); try { if (fs.existsSync(old) && !fs.existsSync(LOGS())) fs.renameSync(old, LOGS()); } catch (e) { /* it stays where it is */ } }
const PREFS = () => path.join(app.getPath("userData"), "problem-log.json");
const NAME = /^(?:LinkCore|NetConfig) Log (\d{4}-\d{2}-\d{2})\.txt$/, DAYMAX = 20 * 1024 * 1024;
const two = (n) => String(n).padStart(2, "0");
const day = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;   // the person's own day, not UTC's
const TXT = () => path.join(LOGS(), `LinkCore Log ${day()}.txt`);
let on = null, today = "";
const textOn = () => { if (on === null) { try { on = JSON.parse(fs.readFileSync(PREFS(), "utf8")).text !== false; } catch (e) { on = true; } } return on; };
function setText(v) { if (!v) line("NOTE", "Recording clicks was turned off."); on = !!v; fs.writeFileSync(PREFS(), JSON.stringify({ text: on })); if (on) line("NOTE", "Recording clicks was turned on."); return { ok: true, on }; }
function line(kind, text) {
  if (!textOn()) return;
  try {
    const f = TXT();
    if (today !== day()) {   // the first line of a day: a new file, and the old ones go
      today = day(); takeOldFolder(); fs.mkdirSync(LOGS(), { recursive: true });
      const oldest = day(new Date(Date.now() - DAYS * 86400000));
      for (const x of fs.readdirSync(LOGS())) if (NAME.test(x) && NAME.exec(x)[1] < oldest) fs.unlinkSync(path.join(LOGS(), x));
    }
    try { if (fs.statSync(f).size > DAYMAX) return; } catch (e) { /* no file yet */ }
    fs.appendFileSync(f, `${clock()}.${String(new Date().getMilliseconds()).padStart(3, "0")}  ${kind.padEnd(8)}${text.replace(/\n/g, "\n                      ")}\n`, { mode: 0o600 });
  } catch (e) { today = ""; /* the folder was deleted or the disk is full: made again next time */ }
}

// ---- Writing ----
const steps = [];   // what was done lately, kept with each problem
const clock = () => new Date().toTimeString().slice(0, 8);
const KINDS = new Set(["CLICK", "OPEN", "CHANGE", "KEY", "CALL", "NOTE"]);
// more: detail for the text file only (the element, what a call was given).
function step(text, kind = "NOTE", more = "", secrets = []) { const flat = (t, n) => clean(t, n, secrets).replace(/\s*\n\s*/g, " "), s = flat(text, 200); if (!s) return; const m = flat(more, 700); line(KINDS.has(kind) ? kind : "NOTE", m ? `${s}  ${m}` : s); steps.push(`${clock()} ${s}`); if (steps.length > STEPS) steps.shift(); }

function write(e) {
  try {
    const f = FILE(); fs.mkdirSync(path.dirname(f), { recursive: true });
    try { if (fs.statSync(f).size > MAX) fs.renameSync(f, OLD()); } catch (x) { /* no file yet */ }
    fs.appendFileSync(f, JSON.stringify(e) + "\n", { mode: 0o600 });
  } catch (x) { /* a full disk: the log must never be what stops LinkCore */ }
}
// The same problem again within a minute is counted, not written again (a failing monitor would fill the log).
const seen = new Map();   // key -> { n, entry, timer }
function flush(key) { const s = seen.get(key); if (!s) return; seen.delete(key); clearTimeout(s.timer); if (s.n) write({ ...s.entry, at: new Date().toISOString(), again: s.n }); }
function add(o, secrets = []) {
  try {
    const entry = { at: new Date().toISOString(), v: app.getVersion(), level: LEVELS.has(o.level) ? o.level : "error", area: clean(o.area || "LinkCore", 60), text: clean(o.text, 1000, secrets) || "Something went wrong, with no message." };
    if (o.code) entry.code = clean(o.code, 60, secrets);
    if (o.detail) { const d = clean(o.detail, 4000, secrets); if (d && d !== entry.text) entry.detail = d; }
    const key = `${entry.level}|${entry.area}|${entry.text}`, s = seen.get(key);
    if (s) { s.n++; return; }
    if (steps.length) entry.before = [...steps];
    const timer = setTimeout(() => flush(key), SAME); if (timer.unref) timer.unref();
    seen.set(key, { n: 0, entry, timer });
    write(entry);
    line(entry.level === "info" ? "NOTE" : "PROBLEM", [`${entry.area}: ${entry.text}${entry.code ? ` [${entry.code}]` : ""}`, fixFor(entry) && `Try: ${fixFor(entry)}`, entry.level === "error" && entry.detail].filter(Boolean).join("\n"));
  } catch (x) { /* never stops LinkCore */ }
}
const problem = (area, err, extra = {}, secrets) => add({ level: "error", area, text: (err && err.message) || String(err), code: err && err.code, detail: err && err.stack, ...extra }, secrets);

// ---- Reading ----
const rows = (f) => { try { return fs.readFileSync(f, "utf8").split("\n").filter(Boolean); } catch (e) { return []; } };
// What to try, by what the message says. The first that fits; none is better than a wrong one.
const FIXES = [
  [/preload|connecting the screens/i, "Install the newest LinkCore over this one from the releases page. Your sessions and records are kept."],
  [/EADDRINUSE|address already in use|port .*(?:in use|is taken)/i, "Another program already uses that port. Stop it, or choose another port."],
  [/EACCES|EPERM|permission denied|operation not permitted|administrator/i, "This computer didn't allow it. Ports below 1024 and packet capture need an administrator, and folders need permission in System Settings › Privacy & Security."],
  [/ENOSPC|no space left/i, "This computer's disk is full. Free some space, then try again."],
  [/ENOTFOUND|EAI_AGAIN|getaddrinfo/i, "The name wasn't found. Check its spelling and this computer's DNS server, or use the IP address."],
  [/ECONNREFUSED|connection refused/i, "The device answered, but nothing listens on that port. Check that SSH or Telnet is turned on there, and the port number."],
  [/ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|timed? ?out|didn't answer|no answer|unreachable/i, "Nothing answered. Check the address, that the device is on, and that no firewall or VPN is in the way. Tools › Check a host pings it."],
  [/host key|key (?:has )?changed|fingerprint/i, "The device's key is not the one LinkCore knows. If the device was replaced or reset, forget the old key and connect again. If not, find out why first."],
  [/no matching|key exchange|handshake|old ssh|algorithm/i, "The device offers only older SSH methods. Turn on old SSH in the session's settings, or upgrade the device."],
  [/authentication|sign-in|login|password|passphrase|401|403/i, "The sign-in was refused. Check the user name and password in the vault, and that this user may sign in from this computer."],
  [/ECONNRESET|EPIPE|connection dropped|connection lost|socket hang up/i, "The connection was cut. Check the cable or Wi-Fi and the device's session limit, then connect again."],
  [/certificate|self.signed|CERT_/i, "The certificate isn't trusted by this computer. Check its expiry date and who issued it."],
  [/trial has ended|licen[cs]e/i, "Enter a licence key in Settings › General › Licence."],
  [/ENOENT|no such file|isn't installed|not installed|not found/i, "A file or program it needs isn't there. Check the folder or program chosen in that tool."],
];
const fixFor = (e) => { if (e.level === "info") return ""; const t = `${e.code || ""} ${e.text}`; const f = FIXES.find(([re]) => re.test(t)); return f ? f[1] : ""; };
function list(q) {
  q = q || {}; const from = Date.now() - DAYS * 86400000, text = String(q.q || "").toLowerCase(), max = Math.min(Number(q.limit) || 500, 5000), out = [];
  for (const l of [...rows(OLD()), ...rows(FILE())].reverse()) {
    let e; try { e = JSON.parse(l); } catch (x) { continue; }
    if (!(Date.parse(e.at) >= from)) continue;
    if (q.level && e.level !== q.level) continue;
    if (text && !`${e.area} ${e.text} ${e.code || ""} ${e.detail || ""}`.toLowerCase().includes(text)) continue;
    const fix = fixFor(e); out.push(fix ? { ...e, fix } : e); if (out.length >= max) break;
  }
  return out;
}
function clear() { for (const s of seen.values()) clearTimeout(s.timer); seen.clear(); for (const f of [FILE(), OLD()]) { try { fs.unlinkSync(f); } catch (e) { if (e.code !== "ENOENT") return { ok: false, message: e.message }; } } return { ok: true }; }
// The text to send to whoever fixes LinkCore: the versions first, then the problems, newest first.
function report(q) {
  const l = list({ limit: 200, ...(q || {}) }), m = process.versions;
  return [`LinkCore problem report, made ${new Date().toISOString()}`,
    `LinkCore ${app.getVersion()}${app.isPackaged ? "" : " (not the installed app)"}, ${process.platform} ${process.getSystemVersion ? process.getSystemVersion() : os.release()} ${process.arch}, Electron ${m.electron || "?"}, Chrome ${m.chrome || "?"}`,
    `${l.length} ${l.length === 1 ? "entry" : "entries"}, newest first. Passwords and keys LinkCore recognises are hidden. Device names and addresses can be in it.`, "",
    ...l.map((e) => [`${e.at}  ${e.level.toUpperCase()}  ${e.area}${e.code ? `  [${e.code}]` : ""}  (version ${e.v})${e.again ? `  happened ${e.again} more time${e.again === 1 ? "" : "s"}` : ""}`,
      `  ${e.text}`, ...(e.fix ? [`  Try: ${e.fix}`] : []), ...(e.before ? [`  Just before (local time):`, ...e.before.map((s) => `    ${s}`)] : []),
      ...(e.detail ? ["  Details:", ...e.detail.split("\n").map((s) => `    ${s}`)] : []), ""].join("\n"))].join("\n");
}
async function save(w) {
  const o = { title: "Save the problem report", defaultPath: path.join(app.getPath("documents"), `LinkCore problem report ${new Date().toISOString().slice(0, 10)}.txt`), filters: [{ name: "Text", extensions: ["txt"] }] };
  const r = await (w ? dialog.showSaveDialog(w, o) : dialog.showSaveDialog(o));
  if (r.canceled || !r.filePath) return { ok: false };
  await fs.promises.writeFile(r.filePath, report(), "utf8");
  return { ok: true, path: r.filePath };
}

// ---- Hearing about problems ----
const AREA = { store: "Your data", file: "Saving a file", term: "Session", sftp: "File browser", tun: "Tunnel", vnc: "VNC", rdp: "Remote Desktop", net: "Network tools", look: "Lookups and mail test", snmp: "SNMP", lis: "Port finder and capture",
  diag: "Diagnostics and servers", tk: "Toolkit", ai: "AI", mcp: "Local MCP server", license: "Licence", app: "Window and updates", sched: "Schedules", alerts: "Alerts", cfg: "Config backups", nb: "NetBox", ipwatch: "IP Scanner", audit: "Audit log", rec: "Session recording", bg: "Running in the background" };
const areaOf = (ch) => AREA[ch.split(":")[0]] || ch;
// store:lock and store:restore are called with a recovery code, so what they are called with is never written.
// Answers that are part of normal use, and calls made many times a second: not problems, and not steps.
const NORMAL = new Set(["need_passphrase", "dev", "store"]);
const QUIET = /^(trouble:|rec:|audit:|store:(load|save|lock|restore)$|app:info$|term:(write|writeBin|resize|binary|answer|shells|agent|kerberos|pkcs11)$|vnc:send$|license:status$|look:probe$|sched:list$|cfg:inbox$|bg:get$|ai:status$|alerts:(settings|history)$|.*[sS]tatus$|.*:ifaces$|net:interfaces$|tk:flowSummary$)/;
// Wraps ipcMain.handle, so every channel registered after this is watched. Its answer and its error reach the page as before.
function watch() {
  if (ipcMain.__ncWatch) return; ipcMain.__ncWatch = true;
  const handle = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (ch, fn) => handle(ch, async (e, ...a) => {
    const quiet = QUIET.test(ch);
    const secrets = secretsIn(ch, a), t0 = Date.now(), took = () => `${ch} ${Date.now() - t0} ms`;
    if (!quiet) step(`${areaOf(ch)} (${ch})`, "CALL", shape(ch, a), secrets);
    try {
      const r = await fn(e, ...a);
      if (quiet && r && r.code === "license") return r;   // the page asking by itself before the trial is started
      const no = r && r.ok === false;
      if (!quiet || (no && r.message)) line("RESULT", `${took()}: ${no ? `not ok${r.code ? ` [${clean(r.code, 60, secrets)}]` : ""}${r.message ? `, ${clean(r.message, 600, secrets)}` : ""}` : "ok"}`);
      // A scheduled job says so itself (scheduler.js), also when it ran by itself.
      if (r && r.ok === false && r.message && !NORMAL.has(r.code) && !r.cancelled && !/^(trouble:|sched:runNow$)/.test(ch)) add({ level: "warning", area: areaOf(ch), text: r.message, code: r.code, detail: `Call: ${took()}` }, secrets);
      return r;
    } catch (x) { line("RESULT", `${took()}: threw an error`); problem(areaOf(ch), x, { detail: `Call: ${ch}\n${(x && x.stack) || ""}` }, secrets); throw x; }
  });
}

// The page couldn't get its connection to the computer, or LinkCore couldn't start: say so, instead of an empty window.
let told = false;
async function tell(message, page) {
  if (told) return; told = true;
  const buttons = ["Save the problem report", ...(page ? ["Open the download page"] : []), "Close"];
  const r = await dialog.showMessageBox({ type: "error", buttons, defaultId: 0, cancelId: buttons.length - 1, message,
    detail: "Your sessions and records are still on this computer. Installing the newest version over this one usually fixes it. The problem report says what went wrong, for whoever fixes LinkCore." });
  if (buttons[r.response] === "Open the download page") shell.openExternal(page);
  if (r.response === 0) await save().catch((e) => problem("Problem log", e));
}

const machine = () => { const c = os.cpus(), m = process.versions, gb = (n) => `${(n / 1073741824).toFixed(1)} GB`;
  return `${process.platform} ${process.getSystemVersion ? process.getSystemVersion() : os.release()} ${process.arch}, ${c.length} x ${c[0] ? c[0].model.trim() : "?"}, ${gb(os.freemem())} free of ${gb(os.totalmem())}\nElectron ${m.electron || "?"}, Chrome ${m.chrome || "?"}, Node ${m.node}, ${app.isPackaged ? "installed app" : "not the installed app"}, time zone ${Intl.DateTimeFormat().resolvedOptions().timeZone}`; };
// Before anything else is started, in the one copy of LinkCore that runs.
function start({ isApp, page }) {
  // The "monitor" event leaves Electron's own handling as it is.
  process.on("uncaughtExceptionMonitor", (e) => problem("LinkCore", e));
  process.on("unhandledRejection", (e) => { problem("LinkCore", e); console.error(e); });
  try { const was = JSON.parse(fs.readFileSync(OPEN(), "utf8")); add({ level: "warning", area: "LinkCore", text: "LinkCore or this computer stopped last time without closing properly.", detail: `It was opened ${was.at}, version ${was.v}.` }); } catch (e) { /* it closed as it should */ }
  try { fs.mkdirSync(path.dirname(OPEN()), { recursive: true }); fs.writeFileSync(OPEN(), JSON.stringify({ at: new Date().toISOString(), v: app.getVersion() })); } catch (e) {}
  line("START", `LinkCore ${app.getVersion()} opened\n${machine()}`);
  app.on("will-quit", () => { line("STOP", "LinkCore closed"); for (const k of [...seen.keys()]) flush(k); try { fs.unlinkSync(OPEN()); } catch (e) {} });
  app.on("child-process-gone", (_e, d) => { if (d.reason !== "clean-exit" && d.reason !== "killed") add({ area: "LinkCore", text: `A part of LinkCore stopped: ${d.name || d.type} (${d.reason}).`, code: String(d.exitCode) }); });
  app.on("web-contents-created", (_e, wc) => {
    wc.on("preload-error", (_x, file, err) => { problem("LinkCore", err, { text: `The part connecting the screens to this computer didn't load (${path.basename(file)}): ${err && err.message}` });
      tell("LinkCore couldn't start properly, so sessions, saved data and network tools don't work.", page); });
    wc.on("render-process-gone", (_x, d) => { if (d.reason !== "clean-exit") add({ area: "LinkCore", text: `The LinkCore window stopped (${d.reason}).`, code: String(d.exitCode) }); });
    wc.on("did-fail-load", (_x, code, desc, url, main) => { if (main && code !== -3 && isApp(url)) add({ area: "LinkCore", text: `The LinkCore window didn't load: ${desc}`, code: String(code) }); });
    wc.on("console-message", (d) => { if (d.level === "warning" || d.level === "error") line("CONSOLE", `${d.level}: ${clean(d.message, 2000)}${d.sourceId ? ` (${clean(path.basename(d.sourceId), 80)}:${d.lineNumber})` : ""}`); });
    wc.on("unresponsive", () => add({ level: "warning", area: "LinkCore", text: "The LinkCore window stopped answering." }));
    wc.on("responsive", () => add({ level: "info", area: "LinkCore", text: "The LinkCore window answers again." }));
  });
}
function register(isApp) {
  const fromApp = (e) => { try { return isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL()); } catch (x) { return false; } };
  const h = (ch, f) => ipcMain.handle(ch, async (e, ...a) => { if (!fromApp(e)) return { ok: false }; try { return await f(e, ...a); } catch (x) { return { ok: false, message: x.message }; } });
  ipcMain.on("trouble:add", (e, o) => { if (fromApp(e) && o && typeof o === "object") add(o); });
  ipcMain.on("trouble:step", (e, t, kind, more) => { if (fromApp(e)) step(String(t), String(kind || ""), String(more || "")); });
  h("trouble:list", (_e, q) => ({ ok: true, rows: list(q), text: { on: textOn(), folder: clean(LOGS(), 300) } }));
  h("trouble:report", (_e, q) => ({ ok: true, text: report(q) }));
  h("trouble:save", (e) => save(BrowserWindow.fromWebContents(e.sender)));
  h("trouble:clear", () => clear());
  h("trouble:text", (_e, v) => setText(!!v));
  h("trouble:open", async () => { fs.mkdirSync(LOGS(), { recursive: true }); const m = await shell.openPath(LOGS()); return m ? { ok: false, message: m } : { ok: true }; });
}

module.exports = { start, watch, register, add, problem, step, tell, _test: { list, report, clear, clean, secretsIn, shape, flush: () => { for (const k of [...seen.keys()]) flush(k); }, steps, setText, FILE, OLD, OPEN, TXT, LOGS, MAX, newDay: () => { today = ""; on = null; } } };
