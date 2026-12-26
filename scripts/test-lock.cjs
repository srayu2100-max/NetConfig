// Checks "Encrypt saved data" (electron/datalock.js and main.js) without Electron: node scripts/test-lock.cjs
// main.js itself runs, with a stand-in for Electron whose keychain can be told to say no, as macOS can after an update.
const M = require("module"), fs = require("fs"), os = require("os"), path = require("path"), crypto = require("crypto");
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), "nc-lock-")), H = {}, K = { ok: true, key: crypto.randomBytes(32) };
process.on("exit", () => fs.rmSync(HOME, { recursive: true, force: true }));
const any = () => new Proxy(function () {}, { get: (t, k) => (k === "then" ? undefined : k === Symbol.toPrimitive ? () => "" : any()), apply: () => any(), construct: () => any() });
const xor = (b) => Buffer.from(b.map((x, i) => x ^ K.key[i % 32]));
let saveTo = "", openFrom = "";
class Win { constructor() { this.webContents = { on() {}, send() {}, setWindowOpenHandler() {}, isDestroyed: () => false, executeJavaScript: async () => [] }; } on() {} loadURL() {} isDestroyed() { return false; } static getAllWindows() { return []; } static fromWebContents() { return null; } static getFocusedWindow() { return null; } }
const fake = { app: { getPath: () => HOME, getVersion: () => "0", getName: () => "LinkCore", setName() {}, setPath() {}, prependOnceListener() {}, isPackaged: false, requestSingleInstanceLock: () => true, on() {}, whenReady: () => Promise.resolve(), quit() {}, setLoginItemSettings() {}, setAsDefaultProtocolClient() {}, commandLine: { appendSwitch() {}, hasSwitch: () => false } },
  ipcMain: { handle: (c, f) => { H[c] = f; }, on() {} }, BrowserWindow: Win, Notification: { isSupported: () => false }, powerMonitor: { on() {} },
  safeStorage: { isEncryptionAvailable: () => K.ok, encryptString: (s) => Buffer.concat([Buffer.from("v10"), xor(Buffer.from(s))]), decryptString: (b) => { if (!K.ok) throw new Error("denied"); return xor(b.subarray(3)).toString(); } },
  dialog: { showSaveDialog: async () => ({ filePath: saveTo }), showOpenDialog: async () => ({ filePaths: [openFrom] }), showMessageBox: async () => ({ response: 0 }) } };
const el = new Proxy(fake, { get: (t, k) => (k in t ? t[k] : any()) }), load = M._load; M._load = function (n, ...a) { return n === "electron" ? el : load.call(this, n, ...a); };
let bad = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) bad++; };
const DATA = path.join(HOME, "netconfig-data.json"), INBOX = path.join(HOME, "config-inbox.json"), COPY = path.join(HOME, "backups", "auto-2026-01-01.json");
const SECRET = "enable secret TOPSECRET99", REC = { "netconfig/d/configs/c1": { device: "d1", text: SECRET, at: "2026-12-24T00:00:00Z" } };
const has = (f) => fs.readFileSync(f).includes("TOPSECRET99"), ev = { sender: { getURL: () => "https://netconfig.invalid/", id: 1 }, senderFrame: { url: "https://netconfig.invalid/" } }, call = (c, ...a) => H[c](ev, ...a);
fs.mkdirSync(path.dirname(COPY), { recursive: true }); for (const f of [DATA, COPY]) fs.writeFileSync(f, JSON.stringify(REC)); fs.writeFileSync(INBOX, JSON.stringify([{ id: "x", device: "d1", text: SECRET, at: "2026-12-24T01:00:00Z" }]));
// A fresh start of the app: every file of electron/ is loaded again.
async function start() { for (const k of Object.keys(require.cache)) if (k.startsWith(path.join(__dirname, "..", "electron"))) delete require.cache[k]; for (const k of Object.keys(H)) delete H[k]; delete fake.ipcMain.__ncWatch; fake.ipcMain.handle = (c, f) => { H[c] = f; }; require("../electron/main.js"); for (let i = 0; i < 100 && !H["cfg:inbox"]; i++) await new Promise((r) => setTimeout(r, 20)); await new Promise((r) => setTimeout(r, 150)); }
(async () => {
  await start(); const files = () => [DATA, COPY, INBOX, ...fs.readdirSync(path.dirname(COPY)).map((f) => path.join(HOME, "backups", f))];
  ok((await call("store:lock", "status")).on === false && has(DATA), "off at first: the data file is as before");
  const b = await call("store:lock", "begin"); ok(/^([0-9A-Z]{5}-){4}[0-9A-Z]{5}$/.test(b.code), "a recovery code of 25 characters is shown");
  ok(!(await call("store:lock", "on", "WRONG")).ok && has(DATA), "a wrong last part changes nothing");
  ok((await call("store:lock", "on", b.code.slice(-5).toLowerCase())).ok, "the right one turns it on");
  ok(files().every((f) => !has(f)), "the data, the daily copies and the waiting configs hold no readable secret");
  ok((await call("store:load"))["netconfig/d/configs/c1"].text === SECRET && require("../electron/cfgbackup.js").inbox.list()[0].text === SECRET, "LinkCore still reads them");
  await call("store:save", { ...REC, "netconfig/d/devices/d1": { name: "SW1" } }); ok(!has(DATA) && !fs.readFileSync(DATA).includes("SW1"), "a new save is encrypted too");
  saveTo = path.join(HOME, "out.json"); const bk = await call("store:backup", {}); ok(bk.ok && bk.locked && !has(saveTo), "Back up all data makes an encrypted file");
  await start(); ok((await call("store:load"))["netconfig/d/devices/d1"].name === "SW1", "after a restart it opens by itself with the keychain");

  K.ok = false; await start(); const before = fs.readFileSync(DATA), l = await call("store:load"); ok(l["locked!"] === true && Object.keys(l).length === 1, "keychain says no: the page is told it is locked, not empty");
  ok(!(await call("store:save", {})).ok && fs.readFileSync(DATA).equals(before) && !fs.readdirSync(HOME).some((f) => /damaged/.test(f)), "and nothing is saved over it");
  let threw = false; try { require("../electron/cfgbackup.js").inbox.add({ id: "y", device: "d1", text: "z" }); } catch (e) { threw = true; } ok(threw && !fs.readFileSync(INBOX).includes('"y"'), "a scheduled backup says so, and keeps the waiting ones");
  ok(!(await call("store:lock", "unlock", "AAAAA-AAAAA-AAAAA-AAAAA-AAAAA")).ok, "a wrong recovery code doesn't open it");
  K.ok = true; K.key = crypto.randomBytes(32); await start(); ok((await call("store:load"))["locked!"] === true, "another Mac's keychain doesn't open it either");
  ok((await call("store:lock", "unlock", b.code.toLowerCase())).ok && (await call("store:load"))["netconfig/d/devices/d1"].name === "SW1", "the recovery code does");
  await start(); ok((await call("store:load"))["netconfig/d/devices/d1"], "and from then on this keychain opens it by itself");

  ok((await call("store:lock", "off")).ok && has(DATA) && has(COPY) && has(INBOX), "turned off: everything is plain again, also the copies made under the old keychain");
  ok((await call("store:lock", "status")).on === false, "and it says off");
  openFrom = saveTo; K.key = crypto.randomBytes(32); await start(); const r = await call("store:restore"); ok(!r.ok && r.needCode, "an encrypted backup on another Mac asks for its code");
  const r2 = await call("store:restore", "nope"); ok(!r2.ok && r2.needCode, "a wrong code asks again"); const r3 = await call("store:restore", b.code); ok(r3.ok && r3.records === 2, "the right one restores it");
  { const x = fs.readFileSync(saveTo); x[x.length - 1] ^= 1; fs.writeFileSync(saveTo, x); const r4 = await call("store:restore", b.code); ok(!r4.ok && !r4.needCode, "a changed file is refused"); }
  const log = fs.readdirSync(HOME, { recursive: true }).map((f) => path.join(HOME, f)).filter((f) => fs.statSync(f).isFile()); ok(!log.some((f) => fs.readFileSync(f).toString().includes(b.code.slice(0, 11))), "the recovery code is in no file, also not in the problem log");
  console.log(bad ? `\nFAIL (${bad})` : "\nPASS"); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });
