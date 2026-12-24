// Reads one device's config in a process of its own (24 Dec 2026), with the same code the NetConfig app uses for scheduled backups
// (electron/cfgbackup.js). Alone in a process, one customer's device can't disturb another's. It is told the SSH key the device
// had before, and answers { ok, text, hostkey } or { ok: false, message }.
const M = require("module"), fs = require("fs"), os = require("os"), path = require("path");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "nc-office-")), gone = () => { try { fs.rmSync(home, { recursive: true, force: true }); } catch (e) {} }; process.on("exit", gone);
const none = { app: { getPath: () => home, getVersion: () => "office" }, ipcMain: { handle() {}, on() {} }, safeStorage: { isEncryptionAvailable: () => false }, BrowserWindow: { getAllWindows: () => [] }, dialog: {}, shell: {} }, load = M._load;
M._load = function (n, ...a) { return n === "electron" ? none : load.call(this, n, ...a); };
process.once("message", async ({ t, sec }) => {
  const known = path.join(home, "known-hosts.json"), at = `${t.host}:${+t.port || 22}`; let r;
  try { if (t.hostkey) fs.writeFileSync(known, JSON.stringify({ [at]: t.hostkey })); const o = { name: t.name, host: t.host, port: t.port, proto: t.proto, vendor: t.vendor, user: t.user, auth: "password" };
    if (sec.key) { o.auth = "key"; o.keyPath = path.join(home, "key"); fs.writeFileSync(o.keyPath, sec.key.replace(/\r/g, "").replace(/\n?$/, "\n"), { mode: 0o600 }); }
    const text = await require("../electron/cfgbackup.js").readConfig(o, sec, { dial: require("../electron/terminal.js").dial }); let hostkey = ""; try { hostkey = JSON.parse(fs.readFileSync(known, "utf8"))[at] || ""; } catch (e) {} r = { ok: true, text, hostkey }; }
  catch (e) { r = { ok: false, message: String((e && e.message) || e).slice(0, 500) }; }
  process.send(r, () => { gone(); process.exit(0); });
});
