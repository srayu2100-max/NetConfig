// Checks terminal.js without Electron: node scripts/test-terminal.cjs
// Two small SSH servers on this computer: a jump host that passes connections on, and a "device" with a shell.
const Module = require("module"), os = require("os"), fs = require("fs"), path = require("path"), net = require("net");
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "term-")), handlers = {};
const fake = { ipcMain: { handle: (ch, f) => { handlers[ch] = f; } }, app: { getPath: () => DATA } };
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
const { Server, utils } = require("ssh2");
const T = require("../electron/terminal.js"); T.register(() => true);
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const key = () => utils.generateKeyPairSync("ed25519").private;
const auth = (ctx) => (ctx.method === "password" && ctx.password === "pw" ? ctx.accept() : ctx.reject(["password"]));
// The device: a shell that says hello. oldOnly: it offers only an old key exchange (like an old switch).
function device(oldOnly) {
  const srv = new Server({ hostKeys: [utils.generateKeyPairSync("rsa", { bits: 2048 }).private], ...(oldOnly ? { algorithms: { kex: ["diffie-hellman-group14-sha1"] } } : {}) }, (c) => {
    c.on("error", () => {}); c.on("authentication", auth).on("ready", () => c.on("session", (acc) => { const s = acc(); s.on("pty", (a) => a && a()); s.on("shell", (a) => { const st = a(); st.write("hello from the device\r\n"); }); }));
  });
  return new Promise((res) => srv.listen(0, "127.0.0.1", () => res(srv)));
}
// The jump host: lets a signed-in user open a channel to another address (direct-tcpip), like a bastion.
function jump() {
  const srv = new Server({ hostKeys: [key()] }, (c) => {
    c.on("error", () => {}); c.on("authentication", auth).on("ready", () => c.on("tcpip", (acc, _rej, info) => { const sock = net.connect(info.destPort, info.destIP, () => { const ch = acc(); ch.pipe(sock).pipe(ch); }); }));
  });
  return new Promise((res) => srv.listen(0, "127.0.0.1", () => res(srv)));
}
const wc = () => { const got = []; return { got, isDestroyed: () => false, send: (ch, id, d) => { if (ch === "term:data") got.push(d); } }; };
const open = (w, id, opts) => handlers["term:open"]({ sender: w, senderFrame: { url: "https://netconfig.invalid/index.html" } }, id, opts);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const dev = await device(false), old = await device(true), j = await jump();
  const P = (s) => s.address().port;
  let w = wc(), r = await open(w, "a", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", password: "pw" }); await wait(400);
  ok(r.ok && w.got.join("").includes("hello from the device"), "SSH straight to the device");
  handlers["term:close"]({ sender: w }, "a");
  w = wc(); r = await open(w, "b", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", password: "pw", jump: { host: "127.0.0.1", port: P(j), user: "jumper", password: "pw" } }); await wait(400);
  ok(r.ok && /signed in to the jump host/.test(w.got.join("")) && w.got.join("").includes("hello from the device"), "SSH through the jump host reaches the device");
  handlers["term:close"]({ sender: w }, "b");
  r = await open(wc(), "c", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", password: "pw", jump: { host: "127.0.0.1", port: P(j), user: "jumper", password: "wrong" } });
  ok(!r.ok && /^Jump host .*not accepted/.test(r.message), `a wrong jump host password says so: ${r.message}`);
  r = await open(wc(), "d", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", jump: { host: "127.0.0.1", port: P(j) } });
  ok(!r.ok && /user name for the jump host/.test(r.message), "a jump host needs a user name");
  w = wc(); r = await open(w, "e", { proto: "ssh", host: "127.0.0.1", port: P(old), user: "admin", password: "pw" }); await wait(400);
  ok(r.ok && w.got.join("").includes("hello from the device"), "an old device connects when old SSH methods are on (the default)");
  handlers["term:close"]({ sender: w }, "e");
  r = await open(wc(), "f", { proto: "ssh", host: "127.0.0.1", port: P(old), user: "admin", password: "pw", oldSsh: false });
  ok(!r.ok && /couldn't be agreed/.test(r.message), `with old SSH methods off, the old device is refused: ${r.message}`);
  // A changed key on the jump host is refused and names the jump host.
  const known = JSON.parse(fs.readFileSync(path.join(DATA, "known-hosts.json"), "utf8")); known[`127.0.0.1:${P(j)}`] = "SHA256:not-this-one"; fs.writeFileSync(path.join(DATA, "known-hosts.json"), JSON.stringify(known));
  r = await open(wc(), "g", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", password: "pw", jump: { host: "127.0.0.1", port: P(j), user: "jumper", password: "pw" } });
  ok(!r.ok && r.code === "hostkey_changed" && r.host === `127.0.0.1:${P(j)}`, "a changed jump host key is refused, naming the jump host");
  dev.close(); old.close(); j.close();
  console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
})();
