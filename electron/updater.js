// Automatic updates (electron-updater). NetConfig looks for a newer version on the GitHub Releases page named in
// package.json (build.publish) a little after it starts and then every 6 hours, downloads it in the background, and
// asks to restart when it is ready. Choosing Later installs it the next time NetConfig closes.
//   - Only the installed app checks (not `npm start`), and only when "Check for updates by itself" is on (Settings).
//   - Windows (.exe) and Linux (.AppImage) update themselves. A Mac can only install an update when the app is signed
//     with an Apple Developer ID; until then NetConfig offers to open the download page instead.
//   - The Releases page must be public: a private repository answers "not found" to the app.
const { app, dialog, ipcMain, shell, BrowserWindow } = require("electron");
const path = require("path");
const fs = require("fs");

const pkg = require("../package.json");
const pub = [].concat((pkg.build && pkg.build.publish) || [])[0] || {};
const PAGE = pub.owner && pub.repo ? `https://github.com/${pub.owner}/${pub.repo}/releases/latest` : "";
const EVERY = 6 * 60 * 60 * 1000;

let updater = null, state = { state: "idle", version: "" }, manual = false, timer = null, asked = false;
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
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.logger = null;
  updater.on("checking-for-update", () => tell({ state: "checking" }));
  updater.on("update-not-available", (i) => {
    tell({ state: "none", version: (i && i.version) || "" });
    if (manual) dialog.showMessageBox(win(), { type: "info", message: "NetConfig is up to date.", detail: `You have version ${app.getVersion()}, the newest.` });
    manual = false;
  });
  updater.on("update-available", (i) => tell({ state: "downloading", version: (i && i.version) || "", percent: 0 }));
  updater.on("download-progress", (p) => tell({ state: "downloading", percent: Math.round((p && p.percent) || 0) }));
  updater.on("update-downloaded", async (i) => {
    tell({ state: "ready", version: (i && i.version) || state.version });
    manual = false;
    if (asked) return; asked = true;
    const r = await dialog.showMessageBox(win(), { type: "info", buttons: ["Restart now", "Later"], defaultId: 0, cancelId: 1,
      message: `NetConfig ${(i && i.version) || ""} is ready to install.`.replace("  ", " "),
      detail: "Restart now to use it, or choose Later and it is installed the next time you close NetConfig. Open sessions are closed when NetConfig restarts." });
    if (r.response === 0) setImmediate(() => updater.quitAndInstall());
  });
  updater.on("error", async (e) => {
    const was = state.state;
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

async function check(byHand) {
  if (!app.isPackaged) {
    if (byHand) dialog.showMessageBox(win(), { type: "info", message: "Updates are checked only in the installed app." });
    return { ok: false, code: "dev" };
  }
  const u = load(); if (!u) return { ok: false, code: "missing" };
  if (state.state === "ready") { if (byHand) { asked = false; u.emit("update-downloaded", { version: state.version }); } return { ok: true }; }
  manual = !!byHand;
  try { await u.checkForUpdates(); return { ok: true }; } catch (e) { return { ok: false, message: String((e && e.message) || e) }; }
}

function schedule() {
  clearInterval(timer); timer = null;
  if (!app.isPackaged || !prefs().auto) return;
  setTimeout(() => check(false), 15000);
  timer = setInterval(() => check(false), EVERY);
}

function register(isApp) {
  const fromApp = (e) => { try { return isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL()); } catch (x) { return false; } };
  ipcMain.handle("app:info", (e) => (fromApp(e) ? { version: app.getVersion(), packaged: app.isPackaged, page: PAGE, auto: prefs().auto, update: state } : {}));
  ipcMain.handle("app:updateCheck", (e) => (fromApp(e) ? check(true) : { ok: false }));
  ipcMain.handle("app:updateAuto", (e, on) => { if (!fromApp(e)) return { ok: false }; savePrefs({ ...prefs(), auto: !!on }); schedule(); return { ok: true, auto: !!on }; });
  schedule();
}

module.exports = { register };
