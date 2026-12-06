// NetConfig for Windows, Mac and Linux.
//
// The window shows NetConfig (dist/, built from src/ by `vite build`). Its files are served at
// https://netconfig.invalid/ from inside the app, so the page has a fixed secure address (the console cable and the
// MAC vendor list need one) and nothing is downloaded. (".invalid" is a name that never exists on the internet.)
// There is no sign-in and no cloud: NetConfig's records are kept on this computer, in one file in the app's own
// folder (owner, 5 Dec 2026: "No cloud, keep data on each PC"). SSH and Telnet sessions connect for real
// (terminal.js), and the network tools (ping, traceroute, port and LAN scans, TFTP, Syslog, DHCP, DNS and SNTP
// servers, the WiFi analyzer) run from this computer (nettools.js).
const { app, BrowserWindow, protocol, net, session, shell, dialog, ipcMain } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");
const terminal = require("./terminal");
const nettools = require("./nettools");

const HOST = "netconfig.invalid";
const START = `https://${HOST}/index.html`;
const ROOT = path.join(__dirname, "..", "dist");

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2", ".ico": "image/x-icon",
};

async function serveLocal(url) {
  let p = decodeURIComponent(url.pathname);
  if (p === "/" || p === "") p = "/index.html";
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT + path.sep)) return new Response("Not found", { status: 404 });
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

// ---- NetConfig's records on this computer ----
const DATA = () => path.join(app.getPath("userData"), "netconfig-data.json");
function loadData() {
  try { return JSON.parse(fs.readFileSync(DATA(), "utf8")); } catch (e) {
    // A damaged file is kept beside the new one, so nothing is lost.
    try { if (fs.existsSync(DATA())) fs.copyFileSync(DATA(), `${DATA()}.damaged-${Date.now()}`); } catch (x) {}
    return {};
  }
}
let writing = Promise.resolve();
function saveData(obj) {
  const text = JSON.stringify(obj);
  writing = writing.then(async () => {
    const tmp = `${DATA()}.tmp`;
    await fs.promises.mkdir(path.dirname(DATA()), { recursive: true });
    await fs.promises.writeFile(tmp, text, "utf8");
    await fs.promises.rename(tmp, DATA());   // the old file stays whole until the new one is written
  }).catch(() => {});
  return writing.then(() => ({ ok: true }));
}

// Only one copy of the app runs; opening it again brings the open window forward.
if (!app.requestSingleInstanceLock()) app.quit();
let win = null;
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function isApp(u) { try { return new URL(u).hostname === HOST; } catch (e) { return false; } }

function register() {
  const fromApp = (e) => { try { return isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL()); } catch (x) { return false; } };
  ipcMain.handle("store:load", (e) => (fromApp(e) ? loadData() : {}));
  ipcMain.handle("store:save", (e, obj) => (fromApp(e) && obj && typeof obj === "object" ? saveData(obj) : { ok: false }));
  // Save a file NetConfig made: the computer's own Save dialog, in Downloads by default.
  ipcMain.handle("file:save", async (e, name, bytes) => {
    if (!fromApp(e)) return { ok: false };
    const safe = String(name || "NetConfig file").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").slice(0, 150);
    const w = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showSaveDialog(w, { defaultPath: path.join(app.getPath("downloads"), safe) });
    if (r.canceled || !r.filePath) return { ok: false };
    await fs.promises.writeFile(r.filePath, Buffer.from(bytes));
    return { ok: true, name: path.basename(r.filePath), path: r.filePath };
  });
  ipcMain.on("app:user", (e) => { let u = ""; try { u = os.userInfo().username; } catch (x) {} e.returnValue = u; });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 900, minHeight: 600, title: "NetConfig", backgroundColor: "#1e1e1e", autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, preload: path.join(__dirname, "preload.js") },
  });
  const wc = win.webContents;
  wc.on("destroyed", () => { terminal.closeFor(wc); nettools.closeFor(wc); });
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
  nettools.register(isApp);
  // The app's own address is answered from the files inside the app; every other https address goes out as usual.
  protocol.handle("https", (req) => {
    const u = new URL(req.url);
    if (u.hostname === HOST) return serveLocal(u);
    return net.fetch(req, { bypassCustomProtocolHandlers: true });
  });
  // Copy and paste, full screen, and the console cable (serial port). No camera, microphone or location.
  const ses = session.defaultSession, OK = ["clipboard-read", "clipboard-sanitized-write", "fullscreen", "serial"];
  ses.setPermissionRequestHandler((wc, perm, done) => done(OK.includes(perm)));
  ses.setPermissionCheckHandler((wc, perm) => OK.includes(perm));
  ses.setDevicePermissionHandler((d) => d.deviceType === "serial");
  // A browser shows its own list of serial ports; here the computer's ports are offered in a dialog.
  ses.on("select-serial-port", (event, ports, wc, done) => {
    event.preventDefault();
    if (!ports.length) { dialog.showMessageBox(win, { type: "info", message: "No console cable was found.", detail: "Plug in the USB console cable, then try again." }).then(() => done("")); return; }
    const names = ports.map((p) => p.displayName || p.portName || p.portId);
    dialog.showMessageBox(win, { type: "question", message: "Choose the console cable", buttons: [...names, "Cancel"], cancelId: names.length, defaultId: 0 })
      .then(({ response }) => done(response < ports.length ? ports[response].portId : ""));
  });
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
