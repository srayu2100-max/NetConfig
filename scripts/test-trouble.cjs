// Checks trouble.js (the problem log and the daily text files) without Electron: node scripts/test-trouble.cjs
const Module = require("module"), os = require("os"), fs = require("fs"), path = require("path"), { EventEmitter } = require("events");
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "trouble-")), HOME = path.join(DATA, "home"), handlers = {}, ons = {}; fs.mkdirSync(HOME);
const app = Object.assign(new EventEmitter(), { getPath: (n) => (n === "home" ? HOME : DATA), getVersion: () => "1.2.3", isPackaged: true });
let asked = null, opened = "";
const fake = { app, ipcMain: { handle: (ch, f) => { handlers[ch] = f; }, on: (ch, f) => { ons[ch] = f; } }, shell: { openPath: async (p) => { opened = p; return ""; }, openExternal() {} }, BrowserWindow: { fromWebContents: () => null },
  dialog: { showSaveDialog: async () => ({ canceled: false, filePath: path.join(DATA, "report.txt") }), showMessageBox: async (o) => { asked = o; return { response: o.cancelId }; } } };
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
const T = require("../electron/trouble.js"), X = T._test;
let fail = 0; const ok = (c, m, got) => { console.log((c ? "  ✓ " : "  ✗ ") + m + (c || got === undefined ? "" : ": " + JSON.stringify(got))); if (!c) fail++; };
const ev = { sender: {}, senderFrame: { url: "app" } }, isApp = (u) => u === "app", txt = () => fs.readFileSync(X.TXT(), "utf8");
(async () => {
  fs.writeFileSync(X.OPEN(), JSON.stringify({ at: "2026-12-22T10:00:00Z", v: "1.2.2" }));
  const OLD = path.join(HOME, "NetConfig Log"), recent = `NetConfig Log ${new Date().toISOString().slice(0, 10)}.txt`; fs.mkdirSync(OLD);   // the folder of the app's old name
  fs.writeFileSync(path.join(OLD, "NetConfig Log 2020-01-01.txt"), "old"); fs.writeFileSync(path.join(OLD, "LinkCore Log 2020-01-02.txt"), "old"); fs.writeFileSync(path.join(OLD, recent), "recent"); fs.writeFileSync(path.join(OLD, "my notes.txt"), "mine");
  T.start({ isApp, page: "https://example.invalid" }); T.watch(); T.register(isApp);
  ok(X.list()[0].level === "warning" && /stopped last time/.test(X.list()[0].text), "a last run that ended badly is noted at the start");
  ok(!fs.existsSync(OLD) && fs.existsSync(path.join(X.LOGS(), recent)), "the NetConfig Log folder becomes LinkCore Log, with its files");
  ok(!fs.readdirSync(X.LOGS()).some((f) => / 2020-/.test(f)) && fs.existsSync(path.join(X.LOGS(), "my notes.txt")), "text files older than 30 days go; other files in the folder stay");
  ok(/START +LinkCore 1\.2\.3 opened/.test(txt()) && /Node \d+/.test(txt()) && /^\d\d:\d\d:\d\d\.\d{3}  /m.test(txt()), "the day's text file starts with the version and the computer, with times to the millisecond");

  ons["trouble:step"](ev, 'Button "Connect"', "CLICK", "<button#ncfGo> in #ncfEdit");
  fake.ipcMain.handle("term:open", async () => ({ ok: false, code: "auth", message: "The device refused Hunter22! for admin (ECONNREFUSED)." }));
  fake.ipcMain.handle("snmp:get", async () => { throw new Error("community lab-ro-77 is bad"); });
  fake.ipcMain.handle("ai:setKey", async () => ({ ok: false, message: "sk-ant-zzz999 isn't a key" }));
  fake.ipcMain.handle("net:ping", async () => ({ ok: true }));
  fake.ipcMain.handle("file:save", async () => ({ ok: false }));
  const r = await handlers["term:open"](ev, "t1", { proto: "ssh", host: "10.0.0.1", port: 22, user: "admin", password: "Hunter22!", jump: { host: "10.0.0.9", password: "Jump#33x" }, note: "free words here" });
  ok(r.code === "auth" && /Hunter22!/.test(r.message), "the page still gets the answer unchanged");
  let l = X.list();
  ok(l[0].area === "Session" && l[0].code === "auth" && /\[hidden\]/.test(l[0].text) && /nothing listens/.test(l[0].fix), "a call that didn't work is logged, with what to try", l[0]);
  ok(l[0].before.some((s) => /Button "Connect"/.test(s)), "with what was done just before");
  let threw = false; try { await handlers["snmp:get"](ev, { host: "10.0.0.2", community: "lab-ro-77" }, ["1.3"]); } catch (e) { threw = /lab-ro-77/.test(e.message); }
  ok(threw && X.list()[0].level === "error" && /Call: snmp:get/.test(X.list()[0].detail), "a call that throws is an error with its stack, and still throws");
  await handlers["ai:setKey"](ev, "sk-ant-zzz999", "claude"); await handlers["net:ping"](ev, "n1", { host: "10.0.0.3" });
  const n = X.list().length; await handlers["file:save"](ev, "x", new Uint8Array(3)); ok(X.list().length === n, "a Save dialog that was cancelled is not a problem");
  T.add({ level: "error", area: "A", text: "% Invalid: enable secret Topsecret9\nusername bob password Bobpw777" }); T.add({ level: "warning", area: "B", text: "The password was refused." });
  const all = fs.readFileSync(X.FILE(), "utf8") + txt();
  const leaked = ["Hunter22", "Jump#33x", "lab-ro-77", "zzz999", "Topsecret9", "Bobpw777", "free words here"].filter((s) => all.includes(s));
  ok(!leaked.length, "no password, key, community or free text is in either file", leaked);
  ok(X.list()[0].text === "The password was refused.", "an ordinary sentence about a password stays readable", X.list()[0].text);
  ok(/CALL +Session \(term:open\)  text\(2\), \{ proto: "ssh", host: "10\.0\.0\.1", port: 22, user: text\(5\), password: \[hidden\]/.test(txt()) && /RESULT +net:ping \d+ ms: ok/.test(txt()) && /RESULT +term:open \d+ ms: not ok \[auth\]/.test(txt()), "the text file has each call: what it was given, how long it took and how it ended", txt());
  ok(/CLICK +Button "Connect"  <button#ncfGo> in #ncfEdit/.test(txt()) && /PROBLEM /.test(txt()) && /Try: /.test(txt()), "and each click with its element, and the problems in between");

  for (let i = 0; i < 50; i++) T.add({ area: "Loop", text: "again and again" }); ok(X.list().filter((e) => e.area === "Loop").length === 1, "the same problem 50 times is written once"); X.flush();
  ok(X.list()[0].area === "Loop" && X.list()[0].again === 49, "then once more with how many times it came back");
  const wc = new EventEmitter(); app.emit("web-contents-created", {}, wc);
  wc.emit("preload-error", {}, "/x/preload.js", new SyntaxError("Unexpected token ')'")); await new Promise((d) => setTimeout(d, 20));
  ok(/connecting the screens.*Unexpected token/.test(X.list()[0].text) && /newest LinkCore/.test(X.list()[0].fix) && asked && /couldn't start properly/.test(asked.message), "a preload.js that doesn't load (as in 1.0.22) is logged and shown to the person");
  wc.emit("console-message", { level: "error", message: "boom", sourceId: "https://x/index.js", lineNumber: 7 }); ok(/CONSOLE +error: boom \(index\.js:7\)/.test(txt()), "the page's console errors are in the text file");

  const s = await handlers["trouble:save"](ev), rep = fs.readFileSync(s.path, "utf8"); ok(s.ok && /LinkCore 1\.2\.3/.test(rep) && /Just before/.test(rep) && /Try: /.test(rep), "Save report writes the versions, the problems and what to try");
  await handlers["trouble:open"](ev); ok(opened === path.join(HOME, "LinkCore Log"), "Open the folder opens LinkCore Log in the home folder");
  await handlers["trouble:text"](ev, false); const size = txt().length; T.step("not kept", "CLICK"); ok(txt().length === size, "with recording off, clicks are not written"); X.newDay(); T.step("still not", "CLICK"); ok(txt().length === size, "and it stays off after a restart");
  await handlers["trouble:text"](ev, true); T.step("kept", "CLICK"); ok(/CLICK +kept/.test(txt()), "and on again");
  fs.rmSync(X.LOGS(), { recursive: true }); T.step("one", "CLICK"); T.step("two", "CLICK"); ok(/two/.test(txt()), "a deleted folder is made again");
  ok(!(await handlers["trouble:list"]({ senderFrame: { url: "other" } })).ok, "a page that isn't LinkCore can't read it");
  fs.appendFileSync(X.FILE(), "x".repeat(X.MAX + 1) + "\n"); T.add({ area: "Big", text: "after" }); ok(fs.existsSync(X.OLD()) && fs.statSync(X.FILE()).size < 5000 && X.list().some((e) => e.area === "Loop"), "a full log starts a new file and keeps the last one");
  await handlers["trouble:clear"](ev); ok(!X.list().length, "Empty the log empties it");
  app.emit("will-quit"); ok(!fs.existsSync(X.OPEN()) && /STOP +LinkCore closed/.test(txt()), "closing properly is noted");
  fs.rmSync(DATA, { recursive: true, force: true }); console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
