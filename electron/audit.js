// The audit log (the plan's Phase 2, 6 Dec 2026): who sent what to which device, and when. One line per event in
// audit-log.jsonl in the app's data folder, only ever added to. Each line carries the hash of the line before it
// (SHA-256), so a line changed or removed later breaks the chain and Check the log says where.
// Passwords are never written: the page marks what it typed from the vault, and lines typed at a password prompt, as
// hidden before they reach here.
const { ipcMain, app, dialog, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");

const FILE = () => path.join(app.getPath("userData"), "audit-log.jsonl");
const KINDS = new Set(["connect", "disconnect", "command", "send", "transfer", "change", "record", "mcp"]);
const hashOf = (prev, e) => crypto.createHash("sha256").update(prev + "\n" + JSON.stringify(e)).digest("hex");
let last = null;   // { seq, hash } of the newest line, read once
const user = () => { try { return os.userInfo().username; } catch (e) { return ""; } };
const lines = () => { try { return fs.readFileSync(FILE(), "utf8").split("\n").filter(Boolean); } catch (e) { return []; } };
function tail() {
  if (last) return last;
  const ls = lines(); last = { seq: 0, hash: "" };
  for (let i = ls.length - 1; i >= 0; i--) { try { const e = JSON.parse(ls[i]); last = { seq: e.seq, hash: e.hash }; break; } catch (x) {} }
  return last;
}
const clip = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").slice(0, n);
function add(o) {
  const t = tail();
  const e = { seq: t.seq + 1, at: new Date().toISOString(), user: user(), computer: os.hostname(), kind: KINDS.has(o.kind) ? o.kind : "command",
    session: clip(o.session, 80), host: clip(o.host, 120), proto: clip(o.proto, 12), text: clip(o.text, 4000), ...(o.via ? { via: clip(o.via, 40) } : {}), ...(o.rec ? { rec: clip(o.rec, 48) } : {}) };   // rec: the session recording it is in (recording.js)
  const line = { ...e, prev: t.hash, hash: hashOf(t.hash, e) };
  fs.mkdirSync(path.dirname(FILE()), { recursive: true });
  fs.appendFileSync(FILE(), JSON.stringify(line) + "\n");
  last = { seq: line.seq, hash: line.hash };
  return line;
}
// Walks the chain: answers { ok, count } or { ok: false, at: seq, message }.
function verify() {
  let prev = "", n = 0;
  for (const l of lines()) {
    let e; try { e = JSON.parse(l); } catch (x) { return { ok: false, at: n + 1, count: n, message: `Line ${n + 1} is not readable.` }; }
    const { prev: p, hash, ...body } = e;
    if (p !== prev) return { ok: false, at: e.seq, count: n, message: `Before entry ${e.seq}, an entry was removed or changed.` };
    if (hashOf(prev, body) !== hash) return { ok: false, at: e.seq, count: n, message: `Entry ${e.seq} was changed after it was written.` };
    prev = hash; n++;
  }
  return { ok: true, count: n };
}
function list(q) {
  q = q || {}; const text = String(q.q || "").toLowerCase(), from = q.from ? Date.parse(q.from) : 0, to = q.to ? Date.parse(q.to) : Infinity, max = Math.min(Number(q.limit) || 2000, 20000);
  const out = [];
  for (const l of lines().reverse()) {
    let e; try { e = JSON.parse(l); } catch (x) { continue; }
    const t = Date.parse(e.at); if (t < from || t > to) continue;
    if (q.session && e.session !== q.session) continue;
    if (q.rec && e.rec !== q.rec) continue;
    if (text && !`${e.session} ${e.host} ${e.text} ${e.user} ${e.kind}`.toLowerCase().includes(text)) continue;
    out.push(e); if (out.length >= max) break;
  }
  return out;
}
const csvCell = (v) => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);

function register(isApp) {
  const fromApp = (e) => { try { return isApp(e.senderFrame.url); } catch (x) { return false; } };
  ipcMain.handle("audit:add", (e, o) => { if (!fromApp(e) || !o || typeof o !== "object") return { ok: false }; try { add(o); return { ok: true }; } catch (x) { return { ok: false, message: x.message }; } });
  ipcMain.handle("audit:list", (e, q) => fromApp(e) ? list(q) : []);
  ipcMain.handle("audit:verify", (e) => fromApp(e) ? verify() : { ok: false });
  ipcMain.handle("audit:export", async (e, q) => {
    if (!fromApp(e)) return { ok: false };
    const rows = list({ ...(q || {}), limit: 20000 }).reverse(), v = verify();
    const w = BrowserWindow.fromWebContents(e.sender), day = new Date().toISOString().slice(0, 10);
    const r = await dialog.showSaveDialog(w, { title: "Export the audit log", defaultPath: path.join(app.getPath("documents"), `NetConfig audit log ${day}.csv`), filters: [{ name: "CSV", extensions: ["csv"] }] });
    if (r.canceled || !r.filePath) return { ok: false, cancelled: true };
    const head = ["seq", "at", "user", "computer", "kind", "session", "host", "proto", "via", "text", "hash"];
    const csv = [`# NetConfig audit log, exported ${new Date().toISOString()}, chain ${v.ok ? `checked: ${v.count} entries unchanged` : `BROKEN: ${v.message}`}`, head.join(","),
      ...rows.map((x) => head.map((k) => csvCell(x[k] ?? "")).join(","))].join("\r\n");
    fs.writeFileSync(r.filePath, csv);
    return { ok: true, path: r.filePath, count: rows.length };
  });
  ipcMain.handle("audit:open", (e) => { if (!fromApp(e)) return; require("electron").shell.showItemInFolder(FILE()); });
}

module.exports = { register, _test: { add, verify, list, reset: () => { last = null; }, FILE } };
