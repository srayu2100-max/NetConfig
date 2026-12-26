// The app is called LinkCore; until 1.0.34 it was called NetConfig. What people saved under the old name must open
// under the new one, so two things keep the old name, out of sight:
//   - the data folder (~/Library/Application Support/NetConfig), which Electron would otherwise name after the app;
//   - the keychain entry ("NetConfig Safe Storage") that locks saved passwords, AI keys and encrypted data. Electron
//     reads the app's name for it once, after this file has run and before the app finishes launching, so the name is
//     put right again just before the menus are made.
// The app id (app.netconfig.desktop), the "netconfig" keys in the records and the licence product name stay too.
// main.js loads this file first. scripts/check-mac-keychain.cjs checks it on a Mac.
const { app } = require("electron");
const path = require("path");

const NAME = "LinkCore", SAVED_AS = "NetConfig";

app.setName(SAVED_AS);
if (!app.commandLine.hasSwitch("user-data-dir")) app.setPath("userData", path.join(app.getPath("appData"), SAVED_AS));
// Before Electron's own listener, which makes the menu bar ("About LinkCore", "Quit LinkCore").
app.prependOnceListener("will-finish-launching", () => app.setName(NAME));

module.exports = { NAME, SAVED_AS };
