// Talio Secure Office for Windows and Mac, working offline.
//
// The window shows the copy of Talio kept inside the app (folder "talio", copied from the Talio-Enterprise-Suite
// repository by scripts/copy-talio.mjs). Its files are served at https://secure-office.talio.invalid/ from inside
// the app: nothing goes over the network, but the page still gets a fixed https address, so its own storage and
// the office apps' engine cache work as they do in a browser. (".invalid" is a name that never exists on the
// internet.) The records are kept on this computer by host.js; nothing is sent to Supabase or Cloudflare.
const { app, BrowserWindow, protocol, net, session, shell, dialog } = require("electron");
const path = require("path");
const fs = require("fs");

const HOST = "secure-office.talio.invalid";
const START = `https://${HOST}/index.html`;
const ROOT = app.isPackaged ? path.join(process.resourcesPath, "talio") : path.join(__dirname, "talio");
const HOST_JS = fs.readFileSync(path.join(__dirname, "host.js"), "utf8");

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".wasm": "application/wasm",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".webp": "image/webp", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf",
  ".otf": "font/otf", ".txt": "text/plain; charset=utf-8", ".gz": "application/gzip", ".onnx": "application/octet-stream",
  ".traineddata": "application/octet-stream", ".data": "application/octet-stream", ".bin": "application/octet-stream",
};

// index.html is Talio's bundle.html with host.js put first, so the local store is there before Talio starts.
let indexHtml = null;
function readIndex() {
  if (indexHtml == null) {
    const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    indexHtml = html.replace(/<head>/i, () => `<head><script>${HOST_JS.replace(/<\/script/gi, "<\\/script")}</script>`);
  }
  return indexHtml;
}

async function serveLocal(url) {
  let p = decodeURIComponent(url.pathname);
  if (p === "/" || p === "") p = "/index.html";
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT + path.sep)) return new Response("Not found", { status: 404 });
  const head = { "X-Content-Type-Options": "nosniff", "Cache-Control": "no-cache" };
  if (p === "/index.html") return new Response(readIndex(), { headers: { ...head, "Content-Type": TYPES[".html"] } });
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

// Only one copy of the app runs; opening it again brings the open window forward.
if (!app.requestSingleInstanceLock()) app.quit();
let win = null;
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function isApp(u) { try { return new URL(u).hostname === HOST; } catch (e) { return false; } }

function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 900, minHeight: 600, title: "Talio Secure Office", backgroundColor: "#0A1020",
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true },
  });
  const wc = win.webContents;
  // Pages of the app, print previews (about:blank) and opened files (blob:) stay inside the app;
  // any other address (help links, GitHub) opens in the computer's own browser.
  wc.setWindowOpenHandler(({ url }) => {
    if (url === "about:blank" || url.startsWith("blob:") || isApp(url)) return { action: "allow" };
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  wc.on("will-navigate", (e, url) => { if (!isApp(url) && !url.startsWith("blob:")) { e.preventDefault(); if (/^(https?|mailto):/i.test(url)) shell.openExternal(url); } });
  win.loadURL(START);
}

app.whenReady().then(() => {
  // The app's own address is answered from the files inside the app; every other https address goes out as usual.
  protocol.handle("https", (req) => {
    const u = new URL(req.url);
    if (u.hostname === HOST) return serveLocal(u);
    return net.fetch(req, { bypassCustomProtocolHandlers: true });
  });
  // Copy and paste, full screen, and NetConfig's console cable (serial port). No camera, microphone or location.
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
