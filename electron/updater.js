// Automatic updates (electron-updater). NetConfig looks for a newer version on the GitHub Releases page named in
// package.json (build.publish) a little after it starts, then every 10 minutes while it runs, when the computer wakes up
// and when the network comes back, and downloads it in the background. When it is ready:
//   - nothing is running (no connected session, tunnel, server, capture or transfer): NetConfig says it restarts in 30
//     seconds and does, unless Not now is chosen (then it is installed the next time NetConfig closes);
//   - something is running: it asks Restart now or Later, so no session is cut. Later installs it when NetConfig closes.
// A new release is made by itself each time a change is merged into main (.github/workflows/build.yml).
//   - Only the installed app checks (not `npm start`), and only when "Check for updates by itself" is on (Settings).
//   - Windows (.exe) and Linux (.AppImage) update themselves through electron-updater. So does a Mac signed with an
//     Apple Developer ID. An unsigned Mac app updates itself through macupdate.js instead; when it can't (it runs from
//     the .dmg, or its folder can't be written) NetConfig offers to open the download page.
//   - The Releases page must be public: a private repository answers "not found" to the app.
//   - A copy installed from the Microsoft Store (process.windowsStore) never looks here: the Store updates it (STORE.md).
const { app, dialog, ipcMain, shell, powerMonitor, BrowserWindow } = require("electron");
const trouble = require("./trouble");
const mac = require("./macupdate");
const path = require("path");
const fs = require("fs");

const pkg = require("../package.json");
const pub = [].concat((pkg.build && pkg.build.publish) || [])[0] || {};
const PAGE = pub.owner && pub.repo ? `https://github.com/${pub.owner}/${pub.repo}/releases/latest` : "";
const EVERY = 10 * 60 * 1000, WAIT = 30;
const STORE = process.windowsStore === true;

let busy = async () => [];   // what is still running (main.js); a restart would stop it
let updater = null, state = { state: "idle", version: "" }, manual = false, timer = null, asked = false, self = false, offered = "";
const prefsFile = () => path.join(app.getPath("userData"), "update.json");
const prefs = () => { try { return { auto: true, ...JSON.parse(fs.readFileSync(prefsFile(), "utf8")) }; } catch (e) { return { auto: true }; } };
const savePrefs = (p) => { try { fs.writeFileSync(prefsFile(), JSON.stringify(p)); } catch (e) { /* kept for this run */ } };

function tell(s) {
  state = { ...state, ...s };
  for (const w of BrowserWindow.getAllWindows()) { try { w.webContents.send("app:update", state); } catch (e) {} }
}
const win = () => BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0] || null;

function load() {
  if (updater) return updater;
  try { updater = require("electron-updater").autoUpdater; } catch (e) { return null; }
  // An unsigned Mac app downloads and installs the update itself (macupdate.js), not through Apple's updater.
  self = mac.needed();
  updater.autoDownload = !self;
  updater.autoInstallOnAppQuit = !self;
  updater.logger = null;
  updater.on("checking-for-update", () => tell({ state: "checking" }));
  updater.on("update-not-available", (i) => {
    tell({ state: "none", version: (i && i.version) || "" });
    if (manual) dialog.showMessageBox(win(), { type: "info", message: "NetConfig is up to date.", detail: `You have version ${app.getVersion()}, the newest.` });
    manual = false;
  });
  updater.on("update-available", (i) => {
    tell({ state: "downloading", version: (i && i.version) || "", percent: 0 });
    if (self) macDownload(i);
  });
  updater.on("download-progress", (p) => tell({ state: "downloading", percent: Math.round((p && p.percent) || 0) }));
  updater.on("update-downloaded", (i) => ready((i && i.version) || state.version));
  updater.on("error", async (e) => {
    const was = state.state;
    trouble.problem("Updates", e, { level: "warning" });
    tell({ state: "error", message: String((e && e.message) || e || "").slice(0, 300) });
    // A Mac that isn't signed with a Developer ID can't install updates itself: offer the download page instead.
    if ((manual || was === "downloading") && PAGE) {
      const r = await dialog.showMessageBox(win(), { type: "warning", buttons: ["Open the download page", "Close"], defaultId: 0, cancelId: 1,
        message: was === "downloading" ? "The new version couldn't be installed by itself." : "NetConfig couldn't check for updates.",
        detail: "You can download the newest version from the NetConfig releases page and install it over this one. Your sessions and records are kept." });
      if (r.response === 0) shell.openExternal(PAGE);
    }
    manual = false;
  });
  return updater;
}

function restart() {
  if (self) { if (mac.install(true)) setImmediate(() => app.quit()); }
  else setImmediate(() => updater.quitAndInstall());
}

// The new version is downloaded. With nothing running, NetConfig restarts into it by itself after WAIT seconds (Not now
// stops that); otherwise it asks once. Either way, not restarting now installs it the next time NetConfig closes.
async function ready(version) {
  tell({ state: "ready", version });
  const byHand = manual;
  manual = false;
  if (asked) return; asked = true;
  const name = `NetConfig ${version || ""}`.trim();
  let running = [];
  try { running = await busy(); } catch (e) {}
  if (!running.length && prefs().auto && !byHand) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), WAIT * 1000);
    const r = await dialog.showMessageBox(win(), { type: "info", buttons: ["Restart now", "Not now"], defaultId: 0, cancelId: 1, signal: stop.signal,
      message: `${name} is ready. NetConfig restarts in ${WAIT} seconds to install it.`,
      detail: "It takes a few seconds and opens again by itself. Choose Not now to keep working: it is then installed the next time you close NetConfig." });
    clearTimeout(t);
    if (r.response === 1 && !stop.signal.aborted) return;
    // Something may have started while the question was shown: then ask instead of cutting it.
    try { running = await busy(); } catch (e) { running = []; }
    if (!running.length) return restart();
  }
  const r = await dialog.showMessageBox(win(), { type: "info", buttons: ["Restart now", "Later"], defaultId: 0, cancelId: 1,
    message: `${name} is ready to install.`,
    detail: (running.length ? `Restarting stops what is still running:\n• ${running.join("\n• ")}\n\n` : "") +
      "Restart now to use it, or choose Later and it is installed the next time you close NetConfig." });
  if (r.response === 0) restart();
}

// An unsigned Mac app: download the new version itself. If it can't, offer the download page (once per version).
let macBusy = false;
async function macDownload(info) {
  if (macBusy) return; macBusy = true;
  try {
    const v = await mac.download(info, pub.owner, pub.repo, (p) => tell({ state: "downloading", percent: p }));
    ready(v);
  } catch (e) {
    const v = (info && info.version) || "";
    trouble.problem("Updates", e, { level: "warning" });
    tell({ state: "error", message: String((e && e.message) || e || "").slice(0, 300) });
    if ((manual || offered !== v) && PAGE) {
      offered = v;
      const place = e && e.code === "place";
      const r = await dialog.showMessageBox(win(), { type: "info", buttons: ["Open the download page", "Close"], defaultId: 0, cancelId: 1,
        message: `NetConfig ${v} is available.`.replace("  ", " "),
        detail: place
          ? "NetConfig can install updates by itself once it is in your Applications folder. Download the new version, drag NetConfig into Applications, and replace the old one. Your sessions and records are kept."
          : "It couldn't be downloaded by itself. You can download it from the NetConfig releases page and install it over this one. Your sessions and records are kept." });
      if (r.response === 0) shell.openExternal(PAGE);
    }
    manual = false;
  } finally { macBusy = false; }
}

async function check(byHand) {
  if (STORE) {
    if (byHand) dialog.showMessageBox(win(), { type: "info", message: "The Microsoft Store updates NetConfig.", detail: "This copy came from the Microsoft Store, so the Store installs new versions by itself. To get one now, open the Store › Downloads › Get updates." });
    return { ok: false, code: "store" };
  }
  if (!app.isPackaged) {
    if (byHand) dialog.showMessageBox(win(), { type: "info", message: "Updates are checked only in the installed app." });
    return { ok: false, code: "dev" };
  }
  const u = load(); if (!u) return { ok: false, code: "missing" };
  if (state.state === "ready") { if (byHand) { asked = false; ready(state.version); } return { ok: true }; }
  manual = !!byHand;
  try { await u.checkForUpdates(); return { ok: true }; } catch (e) { return { ok: false, message: String((e && e.message) || e) }; }
}

function schedule() {
  clearInterval(timer); timer = null;
  if (STORE || !app.isPackaged || !prefs().auto) return;
  setTimeout(() => check(false), 15000);
  timer = setInterval(() => check(false), EVERY);
}

// The last Mac self-install (macupdate.js) didn't work: say so once, and offer the download page.
async function afterMacInstall() {
  if (mac.lastResult() !== "failed" || !PAGE) return;
  const r = await dialog.showMessageBox(win(), { type: "warning", buttons: ["Open the download page", "Close"], defaultId: 0, cancelId: 1,
    message: "The update couldn't replace NetConfig.",
    detail: "macOS may have blocked it: in System Settings › Privacy & Security › App Management, turn on NetConfig, and it works next time. Or download the newest version from the releases page and install it over this one. Your sessions and records are kept." });
  if (r.response === 0) shell.openExternal(PAGE);
}

function register(isApp, whatIsBusy) {
  if (typeof whatIsBusy === "function") busy = whatIsBusy;
  const fromApp = (e) => { try { return isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL()); } catch (x) { return false; } };
  ipcMain.handle("app:info", (e) => (fromApp(e) ? { version: app.getVersion(), packaged: app.isPackaged, page: PAGE, auto: prefs().auto, update: state, store: STORE } : {}));
  ipcMain.handle("app:updateCheck", (e) => (fromApp(e) ? check(true) : { ok: false }));
  ipcMain.handle("app:updateAuto", (e, on) => { if (!fromApp(e)) return { ok: false }; savePrefs({ ...prefs(), auto: !!on }); schedule(); return { ok: true, auto: !!on }; });
  schedule();
  // Look again a little after the computer wakes up, and install a downloaded Mac update when NetConfig closes.
  try { powerMonitor.on("resume", () => { if (!STORE && app.isPackaged && prefs().auto) setTimeout(() => check(false), 30000); }); } catch (e) {}
  // And when the network comes back (a laptop joining Wi-Fi): the page tells the main process.
  ipcMain.on("app:online", (e) => { if (fromApp(e) && !STORE && app.isPackaged && prefs().auto && state.state !== "downloading") setTimeout(() => check(false), 5000); });
  app.on("will-quit", () => { if (self && mac.ready()) mac.install(false); });
  if (app.isPackaged) setTimeout(() => afterMacInstall(), 3000);
}

module.exports = { register, PAGE };
