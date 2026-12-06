// The SFTP file browser beside an SSH terminal (the plan's Phase 1, 6 Dec 2026), like MobaXterm's: list folders,
// download, upload, new folder, rename and delete on the device. It signs in with the same details as the terminal
// (terminal.js dial) on a connection of its own. Files are only read or written where the person chose with the
// computer's own Open and Save dialogs.
const { ipcMain, dialog, BrowserWindow, app } = require("electron");
const path = require("path").posix, lpath = require("path");

const audit = (o) => { try { require("./audit")._test.add(o); } catch (e) {} };
const conns = new Map();   // id -> { wc, client, sftp, endAll }
const send = (wc, ...a) => { if (wc && !wc.isDestroyed()) wc.send("sftp:event", ...a); };
const msg = (err) => { const c = err && err.code; if (c === 2) return "That file or folder is not there."; if (c === 3) return "The device did not allow that (permission denied).";
  if (c === 4 && /not empty|directory/i.test(err.message || "")) return "Only an empty folder can be deleted."; return (err && err.message) || "The device refused that."; };
const call = (fn) => new Promise((res) => fn((err, v) => res(err ? { ok: false, message: msg(err) } : { ok: true, value: v })));
const clean = (p) => { p = String(p || "."); if (p.length > 4096 || p.includes("\0")) return null; return p; };

function register(isApp, dial) {
  const fromApp = (e) => { try { return isApp(e.senderFrame.url); } catch (x) { return false; } };
  const get = (e, id) => { const c = conns.get(id); return c && c.wc === e.sender ? c : null; };
  ipcMain.handle("sftp:open", async (e, id, o) => {
    if (!fromApp(e) || typeof id !== "string" || conns.has(id)) return { ok: false, message: "not allowed" };
    o = o || {}; const host = String(o.host || "").trim();
    if (!host || /\s/.test(host) || !o.user) return { ok: false, message: "The session needs a host and a user name." };
    const r = await dial({ host, port: Number(o.port) || 22, user: String(o.user), password: o.password == null ? "" : String(o.password), oldSsh: o.oldSsh !== false, pqOnly: !!o.pqOnly,
      auth: o.auth === "key" || o.auth === "agent" ? o.auth : "password", keyPath: o.keyPath ? String(o.keyPath) : "", passphrase: o.passphrase ? String(o.passphrase) : "",
      ...(o.jump && o.jump.host ? { jump: { host: String(o.jump.host), port: Number(o.jump.port) || 22, user: String(o.jump.user || ""), password: String(o.jump.password || "") } } : {}) },
      () => {}, (m) => { if (conns.delete(id)) send(e.sender, { id, kind: "end", message: m }); });
    if (!r.ok) return r;
    const s = await call((cb) => r.client.sftp(cb));
    if (!s.ok) { r.endAll(); return { ok: false, message: `This device has no SFTP: ${s.message}` }; }
    conns.set(id, { wc: e.sender, client: r.client, sftp: s.value, endAll: r.endAll, who: { session: String(o.session || ""), host, proto: "sftp" } });
    const home = await call((cb) => s.value.realpath(".", cb));
    return { ok: true, id, home: home.ok ? home.value : "/" };
  });
  ipcMain.handle("sftp:list", async (e, id, dir) => {
    const c = get(e, id), d = clean(dir); if (!c || !d) return { ok: false, message: "not connected" };
    const real = await call((cb) => c.sftp.realpath(d, cb)); if (!real.ok) return real;
    const r = await call((cb) => c.sftp.readdir(real.value, cb)); if (!r.ok) return r;
    const items = r.value.filter((x) => x.filename !== "." && x.filename !== "..").map((x) => ({ name: x.filename, dir: x.attrs.isDirectory(), link: x.attrs.isSymbolicLink(),
      size: x.attrs.size, mtime: x.attrs.mtime * 1000, mode: x.attrs.mode }))
      .sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name));
    return { ok: true, path: real.value, items };
  });
  // Download: the computer's Save dialog, then the file comes in pieces with progress events.
  ipcMain.handle("sftp:download", async (e, id, file) => {
    const c = get(e, id), f = clean(file); if (!c || !f) return { ok: false, message: "not connected" };
    const w = BrowserWindow.fromWebContents(e.sender);
    const to = await dialog.showSaveDialog(w, { title: "Save the file from the device", defaultPath: lpath.join(app.getPath("downloads"), path.basename(f)) });
    if (to.canceled || !to.filePath) return { ok: false, cancelled: true };
    const r = await call((cb) => c.sftp.fastGet(f, to.filePath, { step: (got, _n, total) => send(e.sender, { id, kind: "progress", name: path.basename(f), got, total }) }, cb));
    if (r.ok) audit({ ...c.who, kind: "transfer", text: `downloaded ${f} to ${to.filePath}` });
    return r.ok ? { ok: true, saved: to.filePath } : r;
  });
  // Upload: the computer's Open dialog (several files), into the folder shown.
  ipcMain.handle("sftp:upload", async (e, id, dir) => {
    const c = get(e, id), d = clean(dir); if (!c || !d) return { ok: false, message: "not connected" };
    const w = BrowserWindow.fromWebContents(e.sender);
    const from = await dialog.showOpenDialog(w, { title: "Choose files to send to the device", properties: ["openFile", "multiSelections"] });
    if (from.canceled || !from.filePaths.length) return { ok: false, cancelled: true };
    const sent = [];
    for (const lf of from.filePaths) {
      const name = lpath.basename(lf);
      const r = await call((cb) => c.sftp.fastPut(lf, path.join(d, name), { step: (got, _n, total) => send(e.sender, { id, kind: "progress", name, got, total }) }, cb));
      if (!r.ok) return { ok: false, message: `${name}: ${r.message}`, sent };
      sent.push(name); audit({ ...c.who, kind: "transfer", text: `uploaded ${lf} to ${path.join(d, name)}` });
    }
    return { ok: true, sent };
  });
  const logged = async (c, text, p) => { const r = await p; if (r.ok) audit({ ...c.who, kind: "change", text }); return r; };
  ipcMain.handle("sftp:mkdir", async (e, id, p) => { const c = get(e, id), d = clean(p); if (!c || !d) return { ok: false, message: "not connected" }; return logged(c, `made folder ${d}`, call((cb) => c.sftp.mkdir(d, cb))); });
  ipcMain.handle("sftp:rename", async (e, id, a, b) => { const c = get(e, id), x = clean(a), y = clean(b); if (!c || !x || !y) return { ok: false, message: "not connected" }; return logged(c, `renamed ${x} to ${y}`, call((cb) => c.sftp.rename(x, y, cb))); });
  ipcMain.handle("sftp:remove", async (e, id, p, isDir) => { const c = get(e, id), d = clean(p); if (!c || !d) return { ok: false, message: "not connected" };
    return logged(c, `deleted ${isDir ? "folder " : ""}${d}`, call((cb) => isDir ? c.sftp.rmdir(d, cb) : c.sftp.unlink(d, cb))); });
  ipcMain.handle("sftp:close", (e, id) => { const c = get(e, id); if (!c) return; conns.delete(id); try { c.endAll(); } catch (x) {} });
}
function closeFor(wc) { for (const [id, c] of conns) if (c.wc === wc) { conns.delete(id); try { c.endAll(); } catch (e) {} } }

module.exports = { register, closeFor };
