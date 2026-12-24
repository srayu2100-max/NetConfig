// Keeps the computer awake while a long job runs, such as a firmware upgrade (24 Dec 2026). The page asks for it and gives it back;
// a page that closes or reloads gives it back by itself.
const { ipcMain, powerSaveBlocker } = require("electron");
const held = new Map();
const drop = (id) => { const b = held.get(id); if (b == null) return; held.delete(id); try { powerSaveBlocker.stop(b); } catch (e) {} };
function register(isApp) {
  ipcMain.handle("awake:set", (e, on) => { let ok = false; try { ok = isApp(e.senderFrame.url); } catch (x) {} if (!ok) return { ok: false }; const w = e.sender;
    if (!on) { drop(w.id); return { ok: true }; }
    if (!held.has(w.id)) { held.set(w.id, powerSaveBlocker.start("prevent-app-suspension")); const id = w.id; w.once("destroyed", () => drop(id)); w.once("did-navigate", () => drop(id)); } return { ok: true }; });
}
module.exports = { register };
