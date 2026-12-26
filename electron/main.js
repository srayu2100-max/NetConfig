// LinkCore for macOS.
//
// The window shows LinkCore (dist/, built from src/ by `vite build`). Its files are served at
// https://netconfig.invalid/ from inside the app, so the page has a fixed secure address (the console cable and the
// MAC vendor list need one) and nothing is downloaded. (".invalid" is a name that never exists on the internet.)
// There is no sign-in and no cloud: LinkCore's records are kept on this computer, in one file in the app's own
// folder (owner, 5 Dec 2026: "No cloud, keep data on each PC"). SSH and Telnet sessions connect for real
// (terminal.js), and the network tools (ping, traceroute, port and LAN scans, TFTP, Syslog, DHCP, DNS and SNTP
// servers, the WiFi analyzer) run from this computer (nettools.js).
require("./identity");   // first: the data folder and the keychain entry keep the app's old name
const { app, BrowserWindow, protocol, net, session, shell, dialog, ipcMain, Tray, Menu, nativeImage, safeStorage } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");
const trouble = require("./trouble");
const terminal = require("./terminal");
const tunnels = require("./tunnels");
const sftp = require("./sftp");
const vnc = require("./vnc");
const team = require("./team");
const fips = require("./fips");
const links = require("./links");
const rdp = require("./rdp");
const audit = require("./audit");
const recording = require("./recording");
const nettools = require("./nettools");
const lookups = require("./lookups");
const snmp = require("./snmp");
const listener = require("./listener");
const diag = require("./diag");
const toolkit = require("./toolkit");
const updater = require("./updater");
const ai = require("./ai");
const license = require("./license");
const mcp = require("./mcp");
const alerts = require("./alerts");
const scheduler = require("./scheduler");
const cfgbackup = require("./cfgbackup");
const cfggit = require("./cfggit");
const netbox = require("./netbox");
const vuln = require("./vuln");
const lock = require("./datalock");

const HOST = "netconfig.invalid";
const START = `https://${HOST}/index.html`;
const ROOT = path.join(__dirname, "..", "dist");

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2", ".ico": "image/x-icon",
};

const RDP_ENGINE = path.join(__dirname, "..", "node_modules", "@devolutions", "iron-remote-desktop-rdp", "iron-remote-desktop-rdp.js");   // 6 MB, so the page loads it only for a Remote Desktop session
async function serveLocal(url) {
  let p = decodeURIComponent(url.pathname);
  if (p === "/" || p === "") p = "/index.html";
  const file = p === "/rdp-engine.js" ? RDP_ENGINE : path.normalize(path.join(ROOT, p));
  if (file !== RDP_ENGINE && !file.startsWith(ROOT + path.sep)) return new Response("Not found", { status: 404 });
  const head = { "X-Content-Type-Options": "nosniff", "Cache-Control": "no-cache" };
  try {
    const st = await fs.promises.stat(file);
    if (!st.isFile()) return new Response("Not found", { status: 404 });
    const data = await fs.promises.readFile(file);
    const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
    return new Response(data, { headers: { ...head, "Content-Type": type, "Content-Length": String(st.size) } });
  } catch (e) {
    return new Response("Not found", { status: 404 });
  }
}

// ---- LinkCore's records on this computer ----
const DATA = () => path.join(app.getPath("userData"), "netconfig-data.json");
function loadData() {
  try { const o = lock.open(fs.readFileSync(DATA())), d = JSON.parse(o.text); lock.follow(o); return d; } catch (e) {
    // Encrypted, and the keychain didn't give the key: not empty and not damaged. Nothing is saved until it is opened.
    if (e.code === "LOCKED") { lock.setStuck(); return {}; }
    if (e.code !== "ENOENT") trouble.problem("Your data", e, { text: `LinkCore's data file couldn't be read, so it opened empty. ${e instanceof SyntaxError ? "The file is damaged; a copy of it is kept beside it." : e.message} Settings › Your data can restore a daily copy.` });
    // A damaged file is kept beside the new one, so nothing is lost.
    try { if (fs.existsSync(DATA())) fs.copyFileSync(DATA(), `${DATA()}.damaged-${Date.now()}`); } catch (x) {}
    return {};
  }
}
let writing = Promise.resolve();
function saveData(obj) {
  if (lock.isStuck()) return Promise.resolve({ ok: false, message: "LinkCore's data is locked." });
  const text = JSON.stringify(obj);
  writing = writing.then(async () => {
    const tmp = `${DATA()}.tmp`;
    await fs.promises.mkdir(path.dirname(DATA()), { recursive: true });
    await fs.promises.writeFile(tmp, lock.seal(text), { mode: 0o600 });
    await fs.promises.rename(tmp, DATA());   // the old file stays whole until the new one is written
    return { ok: true };
  }).catch((e) => { trouble.problem("Your data", e, { text: `LinkCore couldn't save your data: ${e.message}` }); return { ok: false }; });
  return writing;
}

// ---- Backup and restore of all of LinkCore's data ----
// A backup file holds every record (sessions, devices, IP plan, config backups, the vault as it is stored, encrypted
// with its master password, Wi-Fi tests) and the settings kept in the page (language, terminal, servers).
// LinkCore also keeps a copy of its data by itself in the backups folder once a day (the newest 14 are kept), and
// one just before a restore, so a restore can be undone.
const BACKUPS = () => path.join(app.getPath("userData"), "backups");
const KIND = "netconfig-backup";
const day = () => new Date().toISOString().slice(0, 10);
const stamp = () => new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");
async function copyNow(prefix) {
  await writing;
  if (!fs.existsSync(DATA())) return "";
  await fs.promises.mkdir(BACKUPS(), { recursive: true });
  const to = path.join(BACKUPS(), `${prefix}-${prefix === "auto" ? day() : stamp()}.json`);
  await fs.promises.copyFile(DATA(), to);
  return to;
}
async function autoCopy() {
  try {
    if (fs.existsSync(path.join(BACKUPS(), `auto-${day()}.json`))) return;
    await copyNow("auto");
    const old = (await fs.promises.readdir(BACKUPS())).filter((f) => /^auto-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse().slice(14);
    for (const f of old) await fs.promises.unlink(path.join(BACKUPS(), f)).catch(() => {});
  } catch (e) { /* the next start tries again */ }
}
// Records are saved at "collection/id" keys under netconfig/; anything else in a file is not LinkCore's.
const isData = (d) => d && typeof d === "object" && !Array.isArray(d) && Object.entries(d).every(([k, v]) => k.startsWith("netconfig/") && v && typeof v === "object");
async function backup(e, local) {
  await writing; if (lock.isStuck()) return { ok: false };
  const data = loadData(), w = BrowserWindow.fromWebContents(e.sender);
  const keep = {}; for (const [k, v] of Object.entries(local && typeof local === "object" ? local : {})) if (/^netconfig\./.test(k) && typeof v === "string") keep[k] = v;
  const file = { kind: KIND, v: 1, app: app.getVersion(), made: new Date().toISOString(), records: Object.keys(data).length, data, local: keep };
  const r = await dialog.showSaveDialog(w, { title: "Back up all LinkCore data", defaultPath: path.join(app.getPath("documents"), `LinkCore backup ${day()}.json`), filters: [{ name: "LinkCore backup", extensions: ["json"] }] });
  if (r.canceled || !r.filePath) return { ok: false };
  await fs.promises.writeFile(r.filePath, lock.seal(JSON.stringify(file)));
  return { ok: true, name: path.basename(r.filePath), records: file.records, locked: lock.on() };
}
let waitCode = "";   // an encrypted backup chosen on a computer whose keychain can't open it: the page asks for its code
async function restore(e, code) {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (lock.isStuck()) return { ok: false, message: "LinkCore's data is locked." };
  const r = code && waitCode ? { canceled: false, filePaths: [waitCode] } : await dialog.showOpenDialog(w, { title: "Restore LinkCore from a backup", defaultPath: app.getPath("documents"), properties: ["openFile"], filters: [{ name: "LinkCore backup", extensions: ["json"] }] });
  if (r.canceled || !r.filePaths[0]) return { ok: false };
  let file;
  waitCode = "";
  try { file = JSON.parse(lock.open(await fs.promises.readFile(r.filePaths[0]), code).text); } catch (x) {
    if (x.code === "LOCKED") { waitCode = r.filePaths[0]; return { ok: false, needCode: true, message: code ? x.message : "This backup is encrypted. Type its recovery code to open it." }; }
    return { ok: false, message: "That file isn't a LinkCore backup." };
  }
  // A backup made with Back up all data, or one of the copies LinkCore keeps by itself (the data file as it is).
  const data = file && file.kind === KIND ? file.data : file, local = file && file.kind === KIND && file.local && typeof file.local === "object" ? file.local : {};
  if (!isData(data)) return { ok: false, message: "That file isn't a LinkCore backup." };
  const n = Object.keys(data).length, when = file.made ? new Date(file.made).toLocaleString() : "";
  const ask = await dialog.showMessageBox(w, { type: "warning", buttons: ["Replace my data", "Cancel"], defaultId: 1, cancelId: 1,
    message: `Replace all of LinkCore's data with this backup?`,
    detail: `${path.basename(r.filePaths[0])}${when ? `, made ${when}` : ""}: ${n} record${n === 1 ? "" : "s"}.\nWhat LinkCore holds now is saved first in its backups folder, so this can be undone. Open sessions are closed.` });
  if (ask.response !== 0) return { ok: false };
  const before = await copyNow("before-restore");
  await saveData(data); team.afterRestore();
  return { ok: true, records: n, local, before: before ? path.basename(before) : "" };
}

// ---- Encrypt saved data (datalock.js) ----
// Every file that holds configs beside the data file: the daily copies and the scheduled backups waiting for the page.
const lockedFiles = async () => [...await lock.listCopies(BACKUPS()), cfgbackup.INBOX()];
// Turning it on: begin shows the recovery code, confirm (its last part typed back) encrypts. What is on the disk is read
// first and written again, so a page that saves meanwhile only writes the newer records after it.
async function lockOn(last) {
  if (lock.on() || lock.isStuck()) return { ok: false, message: "Encryption is already on." };
  await writing; const data = loadData(), c = lock.confirm(last); if (!c.ok) return c;
  const s = await saveData(data); if (!s.ok) { c.undo(); return { ok: false, message: "The data couldn't be saved, so nothing was changed." }; }
  return { ok: true, left: await lock.sweep(await lockedFiles()) };
}
async function lockOff() {
  if (!lock.on()) return { ok: false, message: "Encryption is not on." };
  await writing; const data = loadData(); if (lock.isStuck()) return { ok: false, message: "LinkCore's data is locked." };
  // The copies first, while their key is still at hand; the data file last, so a stop halfway leaves encryption on.
  const files = await lockedFiles(), back = lock.pause(), left = await lock.sweep(files);
  const s = await saveData(data); if (!s.ok) { back.undo(); return { ok: false, message: "The data couldn't be saved, so encryption is still on." }; }
  back.done(); return { ok: true, left };
}
// The recovery code, when the keychain didn't open the data.
function unlock(code) {
  try { const o = lock.open(fs.readFileSync(DATA()), String(code || "")), d = JSON.parse(o.text); lock.adopt(o); return saveData(d).then((r) => ({ ok: r.ok, message: r.ok ? "" : "The data couldn't be saved." })); }
  catch (e) { return { ok: false, message: e.code === "LOCKED" ? e.message : "The data file is damaged. Settings › Your data can restore a daily copy." }; }
}

// ---- Keep running in the background (the scheduler, 21 Dec 2026) ----
// With "Keep running in the background" on, closing the window hides it and LinkCore stays in the tray (the menu bar
// on a Mac), so scheduled backups, rescans and alerts go on; Quit in the tray menu ends it. "Start with the computer"
// opens it hidden in the tray when the person signs in.
const BG = () => path.join(app.getPath("userData"), "background.json");
const bgGet = () => { try { const v = JSON.parse(fs.readFileSync(BG(), "utf8")); return { keep: !!v.keep, atLogin: !!v.atLogin }; } catch (e) { return { keep: false, atLogin: false }; } };
let tray = null;
function bgSet(o) {
  const v = { ...bgGet(), ...(o && typeof o === "object" ? { ...(typeof o.keep === "boolean" ? { keep: o.keep } : {}), ...(typeof o.atLogin === "boolean" ? { atLogin: o.atLogin } : {}) } : {}) };
  try { fs.writeFileSync(BG(), JSON.stringify(v)); } catch (e) {}
  try { if (process.platform !== "linux") app.setLoginItemSettings({ openAtLogin: v.atLogin, openAsHidden: true, args: ["--hidden"] }); } catch (e) {}
  if (v.keep) makeTray(); else if (tray) { tray.destroy(); tray = null; }
  return { ok: true, ...v, jobs: scheduler.count(), loginSupported: process.platform !== "linux" };
}
const showWin = () => { if (!win || win.isDestroyed()) createWindow(); else { win.show(); if (win.isMinimized()) win.restore(); win.focus(); } };
function makeTray() {
  if (tray) return;
  try {
    let img = nativeImage.createFromPath(path.join(ROOT, "icon.png"));
    if (img.isEmpty()) img = nativeImage.createFromPath(path.join(__dirname, "..", "build", "icon.png"));
    tray = new Tray(img.isEmpty() ? img : img.resize({ width: 18, height: 18 }));
    tray.setToolTip("LinkCore: scheduled jobs and alerts keep running");
    const menu = () => Menu.buildFromTemplate([{ label: "Open LinkCore", click: showWin },
      { label: `${scheduler.count()} scheduled job${scheduler.count() === 1 ? "" : "s"} on`, enabled: false }, { type: "separator" },
      { label: "Quit LinkCore", click: () => { quitting = true; app.quit(); } }]);
    tray.setContextMenu(menu()); tray.on("click", showWin); tray.on("right-click", () => tray.setContextMenu(menu()));
  } catch (e) { tray = null; }
}

// Only one copy of the app runs; opening it again brings the open window forward.
if (!app.requestSingleInstanceLock()) app.quit();
else trouble.start({ isApp, page: updater.PAGE });
let win = null;
app.on("second-instance", () => showWin());

function isApp(u) { try { return new URL(u).hostname === HOST; } catch (e) { return false; } }

function register() {
  const fromApp = (e) => { try { return isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL()); } catch (x) { return false; } };
  // The licence (license.js): first, so every channel registered after this needs the trial or a licence key.
  // The problem log (trouble.js) watches every channel, so it is put around them before that.
  trouble.watch();
  license.guard();
  license.register(fromApp);
  trouble.register(isApp);
  // The page is told when the data is locked, so it asks for the recovery code instead of opening empty (src/lib/store.ts).
  ipcMain.handle("store:load", (e) => { if (!fromApp(e)) return {}; const d = loadData(); return lock.isStuck() ? { "locked!": true } : d; });
  ipcMain.handle("store:lock", async (e, what, v) => { if (!fromApp(e)) return { ok: false };
    if (what === "begin") return lock.begin(); if (what === "on") return lockOn(v); if (what === "off") return lockOff(); if (what === "unlock") return unlock(v);
    return { ok: true, on: lock.on(), stuck: lock.isStuck(), can: lock.hasKeychain() }; });
  ipcMain.handle("store:save", (e, obj) => (fromApp(e) && obj && typeof obj === "object" ? saveData(obj) : { ok: false }));
  // Save a file LinkCore made: the computer's own Save dialog, in Downloads by default.
  ipcMain.handle("file:save", async (e, name, bytes) => {
    if (!fromApp(e)) return { ok: false };
    const safe = String(name || "LinkCore file").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").slice(0, 150);
    const w = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showSaveDialog(w, { defaultPath: path.join(app.getPath("downloads"), safe) });
    if (r.canceled || !r.filePath) return { ok: false };
    await fs.promises.writeFile(r.filePath, Buffer.from(bytes));
    return { ok: true, name: path.basename(r.filePath), path: r.filePath };
  });
  ipcMain.handle("store:backup", (e, local) => (fromApp(e) ? backup(e, local) : { ok: false }));
  ipcMain.handle("store:restore", (e, code) => (fromApp(e) ? restore(e, code) : { ok: false }));
  ipcMain.handle("store:openBackups", async (e) => { if (!fromApp(e)) return { ok: false }; await fs.promises.mkdir(BACKUPS(), { recursive: true }); return { ok: !(await shell.openPath(BACKUPS())) }; });
  ai.setup(fromApp);
  // The local MCP server (mcp.js): off until turned on in Settings. A change it is asked for goes to the page, which
  // keeps it as a draft job; the page answers nothing back, so a closed window means the job can't be added.
  mcp.register(fromApp, {
    dir: () => app.getPath("userData"),
    encrypt: (t) => (safeStorage.isEncryptionAvailable() ? "e:" + safeStorage.encryptString(t).toString("base64") : "p:" + t),
    decrypt: (t) => (t.startsWith("e:") ? safeStorage.decryptString(Buffer.from(t.slice(2), "base64")) : t.replace(/^p:/, "")),
    ctx: { loadData, auditList: (q) => audit._test.list(q), audit: (x) => { try { audit._test.add(x); } catch (e) {} },
      propose: (job) => { if (!win || win.isDestroyed() || win.webContents.isLoading()) return false; win.webContents.send("mcp:propose", job); return true; } },
  });
  ipcMain.handle("bg:get", (e) => (fromApp(e) ? { ok: true, ...bgGet(), jobs: scheduler.count(), loginSupported: process.platform !== "linux" } : { ok: false }));
  ipcMain.handle("bg:set", (e, o) => (fromApp(e) ? bgSet(o) : { ok: false }));
  ipcMain.handle("app:close", (e) => { if (!fromApp(e)) return { ok: false }; const w = BrowserWindow.fromWebContents(e.sender); if (w) w.close(); return { ok: true }; });
  ipcMain.on("app:user", (e) => { let u = ""; try { u = os.userInfo().username; } catch (x) {} e.returnValue = u; });
}

// What is still running (connected sessions, tunnels, servers, a capture, a console cable or file transfer in the
// page): closing LinkCore, or restarting it for an update, would stop these.
async function busyNow(wc) {
  let page = [];
  if (wc && !wc.isDestroyed()) {
    try { page = await Promise.race([wc.executeJavaScript("window.__ncBusy ? window.__ncBusy() : []"), new Promise((r) => setTimeout(() => r([]), 500))]); } catch (x) {}
  }
  return [...(Array.isArray(page) ? page.map(String) : []), ...terminal.busy(), ...tunnels.busy(), ...sftp.busy(), ...nettools.busy(), ...diag.busy(), ...listener.busy(), ...snmp.busy(), ...toolkit.busy()];
}
let quitting = false;   // Cmd+Q / Quit: once the window may close, the app quits too (also on a Mac)
app.on("before-quit", () => { quitting = true; });

function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 900, minHeight: 600, title: "LinkCore", backgroundColor: "#1e1e1e", autoHideMenuBar: true,
    icon: path.join(ROOT, "icon.png"),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, devTools: !app.isPackaged, preload: path.join(__dirname, "preload.js") },
  });
  const wc = win.webContents;
  // Exit (or the window's close button) asks first when something is still running: connected sessions, tunnels,
  // servers, a capture, or a console cable/file transfer in the page (window.__ncBusy). Test, 6 Dec 2026: Exit closed
  // a connected SSH session with no question.
  let asked = false;
  const done = () => { asked = true; win.close(); if (quitting) app.quit(); };
  win.on("close", async (e) => {
    if (asked) return;
    e.preventDefault();   // at once: the answer below comes later
    // Kept running in the background: the window only hides; sessions and servers go on too.
    if (!quitting && bgGet().keep) { makeTray(); win.hide(); return; }
    const list = await busyNow(wc);
    if (!list.length) return done();
    const { response } = await dialog.showMessageBox(win, { type: "warning", message: "Close LinkCore?", detail: `Still running:\n• ${list.join("\n• ")}\n\nClosing LinkCore stops all of them.`, buttons: ["Keep LinkCore open", "Close LinkCore"], defaultId: 0, cancelId: 0, noLink: true });
    if (response === 1) done(); else quitting = false;
  });
  wc.on("destroyed", () => { recording.closeFor(wc); terminal.closeFor(wc); tunnels.closeFor(wc); sftp.closeFor(wc); vnc.closeFor(wc); rdp.closeFor(wc); nettools.closeFor(wc); lookups.closeFor(wc); diag.closeFor(wc); listener.closeFor(wc); snmp.closeFor(wc); toolkit.closeFor(wc); });
  // Pages of the app, print previews (about:blank) and opened files (blob:) stay inside the app;
  // any other address (help links, vendor pages) opens in the computer's own browser.
  wc.setWindowOpenHandler(({ url }) => {
    if (url === "about:blank" || url.startsWith("blob:") || isApp(url)) return { action: "allow" };
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  wc.on("will-navigate", (e, url) => { if (!isApp(url) && !url.startsWith("blob:")) { e.preventDefault(); if (/^(https?|mailto):/i.test(url)) shell.openExternal(url); } });
  win.loadURL(START);
}

app.whenReady().then(() => {
  register();
  terminal.register(isApp);
  tunnels.register(isApp, terminal.dial);
  sftp.register(isApp, terminal.dial);
  vnc.register(isApp);
  rdp.register(isApp);
  audit.register(isApp);
  recording.register(isApp);
  team.register(isApp);
  fips.register(isApp);
  links.register(isApp, () => { showWin(); return win; });
  nettools.register(isApp);
  snmp.register(isApp);
  lookups.register(isApp);
  listener.register(isApp);
  diag.register(isApp);
  toolkit.register(isApp);
  // IP Scanner rescans on a schedule (ipwatch.js) run on the scheduler and alert hub (scheduler.js, alerts.js). Until
  // those are in the app, the job kind isn't defined and the IP Scanner says scheduled rescans need them.
  { let sch = null; try { sch = require("./scheduler"); } catch (e) { sch = null; } try { require("./ipwatch").register(isApp, sch); } catch (e) { trouble.problem("IP Scanner", e); console.error("ipwatch", e); } }
  updater.register(isApp, async () => {
    const list = [];
    for (const w of BrowserWindow.getAllWindows()) list.push(...(await busyNow(w.webContents)));
    return [...new Set(list)];
  });
  // The key of an encrypted data file is known before any scheduled job or the office server writes a config.
  { let b = null; try { const f = fs.openSync(DATA(), "r"); b = Buffer.alloc(64); fs.readSync(f, b, 0, 64, 0); fs.closeSync(f); } catch (e) { b = null; } if (b && lock.isLocked(b)) loadData(); }
  autoCopy().then(async () => { if (lock.on()) await lock.sweep(await lockedFiles()); }).catch(() => {});
  // The alert hub and the scheduler (roadmap E1): jobs run here in the main process, also with the window hidden.
  alerts.register(isApp);
  scheduler.register(isApp, alerts);
  cfgbackup.setup({ scheduler, dial: terminal.dial, loadData, isApp });
  cfggit.register(isApp);
  netbox.register(isApp);
  vuln.register(isApp);
  require("./office").setup(isApp, { scheduler, loadData, inbox: cfgbackup.inbox, may: license.usable });   // the office server (office/)
  for (const m of ["report", "extvault", "tickets", "awake", "devapi", "batfish"]) require(`./${m}`).register(isApp);
  if (bgGet().keep) makeTray();
  // The app's own address is answered from the files inside the app; every other https address goes out as usual.
  protocol.handle("https", (req) => {
    const u = new URL(req.url);
    if (u.hostname === HOST) return serveLocal(u);
    return net.fetch(req, { bypassCustomProtocolHandlers: true });
  });
  // Copy and paste, full screen, the console cable (serial port), and files in a folder the user picked (trzsz). No camera, microphone or location.
  const ses = session.defaultSession, OK = ["clipboard-read", "clipboard-sanitized-write", "fullscreen", "serial", "fileSystem"];
  ses.setPermissionRequestHandler((wc, perm, done) => done(OK.includes(perm)));
  ses.setPermissionCheckHandler((wc, perm) => OK.includes(perm));
  ses.setDevicePermissionHandler((d) => d.deviceType === "serial");
  // A browser shows its own list of serial ports; here the computer's ports are offered in a dialog.
  ses.on("select-serial-port", (event, ports, wc, done) => {
    event.preventDefault();
    if (!ports.length) { dialog.showMessageBox(win, { type: "info", message: "No console cable or USB receiver was found.", detail: "Plug it in, then try again." }).then(() => done("")); return; }
    const names = ports.map((p) => p.displayName || p.portName || p.portId);
    dialog.showMessageBox(win, { type: "question", message: "Choose the console cable or USB receiver", buttons: [...names, "Cancel"], cancelId: names.length, defaultId: 0 })
      .then(({ response }) => done(response < ports.length ? ports[response].portId : ""));
  });
  createWindow();
  if (process.argv.includes("--hidden") && bgGet().keep && win) win.once("ready-to-show", () => win.hide());
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
}).catch((e) => { trouble.problem("LinkCore", e, { text: `LinkCore couldn't start: ${e.message}` }); console.error(e); trouble.tell("LinkCore couldn't start properly.", updater.PAGE); });

app.on("window-all-closed", () => { if (process.platform !== "darwin" && !(bgGet().keep && !quitting)) app.quit(); });
app.on("will-quit", () => { recording.stopAll(); scheduler.stop(); });
