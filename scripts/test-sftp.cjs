// Checks sftp.js without Electron: node scripts/test-sftp.cjs
// A small SSH server whose SFTP side serves a temporary folder; the computer's Save and Open dialogs are stood in for.
const Module = require("module"), os = require("os"), fs = require("fs"), path = require("path");
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "sftp-")), REMOTE = path.join(DATA, "device"), LOCAL = path.join(DATA, "pc");
fs.mkdirSync(REMOTE); fs.mkdirSync(LOCAL); fs.mkdirSync(path.join(REMOTE, "configs")); fs.writeFileSync(path.join(REMOTE, "configs", "core.cfg"), "hostname core\n".repeat(5000));
fs.writeFileSync(path.join(LOCAL, "image.bin"), Buffer.alloc(300000, 7));
const handlers = {}, events = []; let saveTo = null, openFiles = [];
const fake = { ipcMain: { handle: (ch, f) => { handlers[ch] = f; } }, app: { getPath: () => DATA },
  BrowserWindow: { fromWebContents: () => null },
  dialog: { showSaveDialog: async () => (saveTo ? { canceled: false, filePath: saveTo } : { canceled: true }), showOpenDialog: async () => ({ canceled: !openFiles.length, filePaths: openFiles }) } };
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
const { Server, utils } = require("ssh2"); const { ed25519 } = require("./_keys.cjs"); const { STATUS_CODE, OPEN_MODE } = utils.sftp;
const T = require("../electron/terminal.js"); T.register(() => true);
const F = require("../electron/sftp.js"); F.register(() => true, T.dial);
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const wc = { isDestroyed: () => false, send: (_ch, ev) => events.push(ev) };
const ev = { sender: wc, senderFrame: { url: "https://netconfig.invalid/" } };

// The SFTP server: paths are taken inside REMOTE ("/" is REMOTE).
const real = (p) => { const r = path.posix.normalize("/" + String(p || ".").replace(/^\.$/, "")); return { r: r === "/." ? "/" : r, fs: path.join(REMOTE, r) }; };
const attrsOf = (st) => ({ mode: st.mode, uid: 0, gid: 0, size: st.size, atime: st.atime / 1000 | 0, mtime: st.mtime / 1000 | 0 });
function sftpd() {
  const srv = new Server({ hostKeys: [ed25519().private] }, (c) => {
    c.on("error", () => {});
    c.on("authentication", (ctx) => ctx.method === "password" && ctx.password === "pw" ? ctx.accept() : ctx.reject(["password"]));
    c.on("ready", () => c.on("session", (accept) => accept().on("sftp", (acc) => {
      const s = acc(), handles = new Map(); let hn = 0;
      const H = (v) => { const b = Buffer.alloc(4); b.writeUInt32BE(++hn); handles.set(hn, v); return b; };
      const G = (b) => handles.get(b.readUInt32BE(0));
      const st = (id, err) => s.status(id, err ? (err.code === "ENOENT" ? STATUS_CODE.NO_SUCH_FILE : err.code === "EACCES" ? STATUS_CODE.PERMISSION_DENIED : STATUS_CODE.FAILURE) : STATUS_CODE.OK, err && err.message);
      s.on("REALPATH", (id, p) => s.name(id, [{ filename: real(p).r, longname: real(p).r, attrs: {} }]));
      s.on("STAT", (id, p) => { try { s.attrs(id, attrsOf(fs.statSync(real(p).fs))); } catch (e) { st(id, e); } });
      s.on("LSTAT", (id, p) => { try { s.attrs(id, attrsOf(fs.lstatSync(real(p).fs))); } catch (e) { st(id, e); } });
      s.on("OPENDIR", (id, p) => { try { const names = fs.readdirSync(real(p).fs); s.handle(id, H({ dir: real(p).fs, names, sent: false })); } catch (e) { st(id, e); } });
      s.on("READDIR", (id, h) => { const d = G(h); if (!d || d.sent) return s.status(id, STATUS_CODE.EOF); d.sent = true;
        s.name(id, d.names.map((n) => ({ filename: n, longname: n, attrs: attrsOf(fs.statSync(path.join(d.dir, n))) }))); });
      s.on("OPEN", (id, p, flags) => { try { const fd = fs.openSync(real(p).fs, flags & OPEN_MODE.WRITE ? "w" : "r"); s.handle(id, H({ fd })); } catch (e) { st(id, e); } });
      s.on("FSTAT", (id, h) => { try { s.attrs(id, attrsOf(fs.fstatSync(G(h).fd))); } catch (e) { st(id, e); } });
      s.on("READ", (id, h, off, len) => { const b = Buffer.alloc(len), n = fs.readSync(G(h).fd, b, 0, len, off); if (!n) return s.status(id, STATUS_CODE.EOF); s.data(id, b.subarray(0, n)); });
      s.on("WRITE", (id, h, off, data) => { fs.writeSync(G(h).fd, data, 0, data.length, off); s.status(id, STATUS_CODE.OK); });
      s.on("CLOSE", (id, h) => { const v = G(h); if (v && v.fd != null) fs.closeSync(v.fd); handles.delete(h.readUInt32BE(0)); s.status(id, STATUS_CODE.OK); });
      s.on("MKDIR", (id, p) => { try { fs.mkdirSync(real(p).fs); st(id); } catch (e) { st(id, e); } });
      s.on("RMDIR", (id, p) => { try { fs.rmdirSync(real(p).fs); st(id); } catch (e) { st(id, e); } });
      s.on("REMOVE", (id, p) => { try { fs.unlinkSync(real(p).fs); st(id); } catch (e) { st(id, e); } });
      s.on("RENAME", (id, a, b) => { try { fs.renameSync(real(a).fs, real(b).fs); st(id); } catch (e) { st(id, e); } });
    })));
  });
  return new Promise((res) => srv.listen(0, "127.0.0.1", () => res(srv)));
}

(async () => {
  const sd = await sftpd(), base = { host: "127.0.0.1", port: sd.address().port, user: "admin", password: "pw" };
  let r = await handlers["sftp:open"](ev, "f1", base);
  ok(r.ok && r.home === "/", `SFTP opens with the session's sign-in: ${r.message || r.home}`);
  r = await handlers["sftp:list"](ev, "f1", "/");
  ok(r.ok && r.items.length === 1 && r.items[0].name === "configs" && r.items[0].dir, "the device's folder is listed, folders first");
  r = await handlers["sftp:list"](ev, "f1", "/configs");
  ok(r.ok && r.items[0].name === "core.cfg" && r.items[0].size === 70000, "a sub-folder lists its files with their size");
  saveTo = path.join(LOCAL, "core.cfg"); events.length = 0;
  r = await handlers["sftp:download"](ev, "f1", "/configs/core.cfg");
  ok(r.ok && fs.readFileSync(saveTo, "utf8") === "hostname core\n".repeat(5000), "Download saves the file where the Save dialog said");
  ok(events.some((x) => x.kind === "progress" && x.total === 70000), "download progress is sent to the screen");
  saveTo = null; r = await handlers["sftp:download"](ev, "f1", "/configs/core.cfg");
  ok(!r.ok && r.cancelled, "cancelling the Save dialog saves nothing");
  openFiles = [path.join(LOCAL, "image.bin")];
  r = await handlers["sftp:upload"](ev, "f1", "/configs");
  ok(r.ok && fs.readFileSync(path.join(REMOTE, "configs", "image.bin")).length === 300000, "Upload sends the chosen files into the folder shown");
  r = await handlers["sftp:mkdir"](ev, "f1", "/backups");
  ok(r.ok && fs.statSync(path.join(REMOTE, "backups")).isDirectory(), "New folder");
  r = await handlers["sftp:rename"](ev, "f1", "/configs/image.bin", "/backups/image-old.bin");
  ok(r.ok && fs.existsSync(path.join(REMOTE, "backups", "image-old.bin")), "Rename moves a file");
  r = await handlers["sftp:remove"](ev, "f1", "/backups", true);
  ok(!r.ok, `a folder that isn't empty is not deleted: ${r.message}`);
  r = await handlers["sftp:remove"](ev, "f1", "/backups/image-old.bin", false);
  ok(r.ok && !fs.existsSync(path.join(REMOTE, "backups", "image-old.bin")), "Delete removes a file");
  r = await handlers["sftp:list"](ev, "f1", "/nothing-here");
  ok(!r.ok && /not there/.test(r.message), `a missing folder says so: ${r.message}`);
  r = await handlers["sftp:list"]({ ...ev, sender: { ...wc } }, "f1", "/");
  ok(!r.ok, "another window can't use this file browser");
  await handlers["sftp:close"](ev, "f1");
  r = await handlers["sftp:list"](ev, "f1", "/");
  ok(!r.ok, "after Close the browser is gone");
  r = await handlers["sftp:open"](ev, "f2", { ...base, password: "no" });
  ok(!r.ok && /not accepted/.test(r.message), "a wrong password is refused");
  sd.close();
  // FTP: the same calls against a small FTP server (ftp-srv) serving another folder; it has no TLS, so plain FTP is used.
  { const { FtpSrv } = require("ftp-srv"), FROOT = path.join(DATA, "ftproot"); fs.mkdirSync(path.join(FROOT, "pub"), { recursive: true }); fs.writeFileSync(path.join(FROOT, "pub", "readme.txt"), "ftp file\n".repeat(1000));
    const fport = 20000 + Math.floor(Math.random() * 20000);
    const fsrv = new FtpSrv({ url: `ftp://127.0.0.1:${fport}`, pasv_url: "127.0.0.1", pasv_min: fport + 1, pasv_max: fport + 50, anonymous: false, log: { info() {}, debug() {}, trace() {}, warn() {}, error() {}, child() { return this; } } });
    fsrv.on("login", ({ username, password }, resolve, reject) => username === "ftpuser" && password === "fpw" ? resolve({ root: FROOT }) : reject(new Error("bad login")));
    await fsrv.listen();
    const fb = { proto: "ftp", host: "127.0.0.1", port: fport, user: "ftpuser", session: "FTP box" };
    let x = await handlers["sftp:open"](ev, "ftp1", { ...fb, password: "nope" });
    ok(!x.ok && /did not accept|FTP/.test(x.message), `FTP: a wrong password is refused: ${x.message}`);
    x = await handlers["sftp:open"](ev, "ftp1", { ...fb, password: "fpw" });
    ok(x.ok && x.tls === false, `FTP: signs in (no TLS on this server, so plain FTP)${x.ok ? "" : ": " + x.message}`);
    x = await handlers["sftp:list"](ev, "ftp1", "/pub");
    ok(x.ok && x.items.some((i) => i.name === "readme.txt" && i.size === 9000), "FTP: lists a folder with sizes");
    saveTo = path.join(LOCAL, "readme-copy.txt"); x = await handlers["sftp:download"](ev, "ftp1", "/pub/readme.txt");
    ok(x.ok && fs.readFileSync(saveTo, "utf8") === "ftp file\n".repeat(1000), "FTP: downloads a file");
    openFiles = [path.join(LOCAL, "image.bin")]; x = await handlers["sftp:upload"](ev, "ftp1", "/pub");
    ok(x.ok && fs.statSync(path.join(FROOT, "pub", "image.bin")).size === 300000, "FTP: uploads a file");
    x = await handlers["sftp:mkdir"](ev, "ftp1", "/pub/new"); const y = await handlers["sftp:rename"](ev, "ftp1", "/pub/image.bin", "/pub/new/image2.bin");
    ok(x.ok && y.ok && fs.existsSync(path.join(FROOT, "pub", "new", "image2.bin")), "FTP: new folder and rename");
    x = await handlers["sftp:remove"](ev, "ftp1", "/pub/new/image2.bin", false); const z = await handlers["sftp:remove"](ev, "ftp1", "/pub/new", true);
    ok(x.ok && z.ok && !fs.existsSync(path.join(FROOT, "pub", "new")), "FTP: delete a file and an empty folder");
    await handlers["sftp:close"](ev, "ftp1"); await fsrv.close(); }
  console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
})();
