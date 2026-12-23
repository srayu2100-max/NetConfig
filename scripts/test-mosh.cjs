// Checks Mosh (electron/mosh.js) against the real mosh-server (Debian/Ubuntu: apt install mosh): node scripts/test-mosh.cjs
// The SSH side is a small server here that runs the command it is asked to; the UDP side goes through a relay that can
// lose, delay, reorder and cut packets, and change this client's address. What arrives is drawn on a real terminal
// (xterm's, without a window) and compared.
const Module = require("module"), os = require("os"), fs = require("fs"), path = require("path"), dgram = require("dgram"), crypto = require("crypto"), { spawn, spawnSync } = require("child_process");
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "mosh-")), handlers = {};
const fake = { ipcMain: { handle: (ch, f) => { handlers[ch] = f; } }, app: { getPath: () => DATA } };
const load = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : load.call(this, r, ...a); };
const { Server } = require("ssh2"), { ed25519 } = require("./_keys.cjs"), { Terminal } = require("@xterm/headless"), M = require("../electron/mosh.js"), T = require("../electron/terminal.js"); T.register(() => true);
let fail = 0; const ok = (c, m, x) => { console.log((c ? "  ✓ " : "  ✗ ") + m + (c || x === undefined ? "" : ": " + JSON.stringify(x))); if (!c) fail++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await wait(40); } return false; };
const pids = [];
// noMosh: a device without the package.
const sshd = (noMosh) => new Promise((res) => { const srv = new Server({ hostKeys: [ed25519().private] }, (c) => { c.on("error", () => {}); c.on("authentication", (x) => x.method === "password" && x.password === "pw" ? x.accept() : x.reject(["password"])).on("ready", () => c.on("session", (acc) => acc().on("exec", (a, _r, i) => { const st = a();
  const p = spawn("/bin/sh", ["-c", noMosh ? i.command.replace("mosh-server", "mosh-server-that-is-not-here") : i.command], { env: { PATH: process.env.PATH, HOME: DATA, SHELL: "/bin/sh", PS1: "$ ", TERM: "xterm-256color", SSH_CONNECTION: "127.0.0.1 1 127.0.0.1 22" } }); p.stdout.on("data", (d) => { const m = String(d).match(/pid = (\d+)/); if (m) pids.push(+m[1]); st.write(d); }); p.stderr.on("data", (d) => { const m = String(d).match(/pid = (\d+)/); if (m) pids.push(+m[1]); st.stderr.write(d); }); p.on("close", (code) => { st.exit(code || 0); st.end(); }); }))); }); srv.listen(0, "127.0.0.1", () => res(srv)); });
// The relay: rule() says what happens to each packet: { drop, delay }.
const relay = (to) => new Promise((res) => { const R = { rule: () => ({}), n: 0, lost: 0 }, a = dgram.createSocket("udp4"); let b = null, client = null; const go = (send) => { R.n++; const r = R.rule(); if (r.drop) { R.lost++; return; } setTimeout(() => { try { send(); } catch (e) {} }, r.delay || 0); };
  R.move = () => { if (b) b.close(); b = dgram.createSocket("udp4"); b.on("message", (m) => go(() => a.send(m, client.port, client.address))); }; R.move();
  a.on("message", (m, r) => { client = r; const out = b; go(() => out.send(m, to, "127.0.0.1")); }); a.bind(0, "127.0.0.1", () => { R.port = a.address().port; R.close = () => { a.close(); b.close(); }; res(R); }); });
const screen = (cols = 80, rows = 24) => { const t = new Terminal({ cols, rows, allowProposedApi: true, scrollback: 500 }); return { t, write: (d) => t.write(d), text: () => { const b = t.buffer.active, o = []; for (let i = 0; i < t.rows; i++) o.push(b.getLine(b.baseY + i).translateToString(true)); return o.join("\n").trimEnd(); } }; };
const dial = (srv) => new Promise((res, rej) => { const { Client } = require("ssh2"), c = new Client(); c.on("ready", () => res(c)).on("error", rej).connect({ host: "127.0.0.1", port: srv.address().port, username: "u", password: "pw" }); });

(async () => {
  // AES-128-OCB: the RFC 7253 example, and OpenSSL's own OCB.
  const k = Buffer.from("000102030405060708090A0B0C0D0E0F", "hex"), n1 = Buffer.from("BBAA99887766554433221106", "hex"), p1 = Buffer.from("0001020304050607", "hex");
  let good = true; for (let i = 0; i < 300; i++) { const key = crypto.randomBytes(16), n = crypto.randomBytes(12), p = crypto.randomBytes(i), e = crypto.createCipheriv("aes-128-ocb", key, n, { authTagLength: 16 }), want = Buffer.concat([e.update(p), e.final(), e.getAuthTag()]), b = M.ocb(key), got = b.seal(n, p); if (!got.equals(want) || !b.open(n, got).equals(p)) good = false; got[i % got.length] ^= 1; if (b.open(n, got)) good = false; }
  ok(good && !!M.ocb(k).open(n1, M.ocb(k).seal(n1, p1)), "the encryption matches OpenSSL's on 300 random messages, and a changed one is refused");
  if (spawnSync("sh", ["-c", "command -v mosh-server"]).status !== 0) { if (process.env.CI) ok(false, "mosh-server is needed in CI"); console.log("mosh-server isn't installed: the rest is left out."); console.log(fail ? "FAIL" : "OK"); process.exit(fail ? 1 : 0); }
  const srv = await sshd(), none = await sshd(true);

  // Through terminal.js, as the app does it.
  const S = screen(), ends = [], notes = [], w = { isDestroyed: () => false, send: (ch, id, d) => { if (ch === "term:data") S.write(d); if (ch === "term:end") ends.push(d); if (ch === "term:note") notes.push(d); } }, ev = { sender: w, senderFrame: { url: "https://netconfig.invalid/index.html" } };
  const open = (id, o) => handlers["term:open"](ev, id, { proto: "ssh", host: "127.0.0.1", user: "u", password: "pw", cols: 80, rows: 24, mosh: true, ...o });
  let r = await open("a", { port: srv.address().port }); ok(r.ok && r.mosh, "SSH signs in, starts mosh-server and hands over", r);
  const type = (t) => handlers["term:write"](ev, "a", t);
  ok(await until(() => /[$#]\s*$/.test(S.text())), "the device's prompt is on the screen", S.text());
  type("echo one $((40+2))\r"); ok(await until(() => /^one 42$/m.test(S.text())), "a command's answer comes back", S.text());
  type("printf '\\033[31mred\\033[0m caf\\303\\251 \\344\\275\\240\\345\\245\\275\\n'\r"); ok(await until(() => /^red café 你好$/m.test(S.text())), "colours and other scripts arrive whole", S.text());
  handlers["term:resize"](ev, "a", 100, 30); S.t.resize(100, 30); type("stty size\r"); ok(await until(() => /^30 100$/m.test(S.text())), "the window's size reaches the device", S.text());
  type("exit\r"); ok(await until(() => ends.length) && ends[0].message === "connection closed" && !ends[0].lost, "typing exit ends it cleanly", ends);
  r = await open("b", { port: none.address().port }); ok(!r.ok && /isn't installed/.test(r.message), "a device without Mosh says so", r);
  r = await open("c", { port: srv.address().port, jump: { host: "127.0.0.1", port: 1, user: "x", password: "" } }); ok(!r.ok && /jump host/.test(r.message), "through a jump host it says why not");

  // Straight to mosh.js, over a bad link.
  const c = await dial(srv), m = await M.start(c); c.end(); const R = await relay(m.port), X = screen(), q = []; let end = null;
  const C = M.connect({ host: "127.0.0.1", port: R.port, key: m.key, cols: 80, rows: 24, onData: (d) => X.write(d), onEnd: (i) => { end = i; }, onQuiet: (s) => q.push(s) });
  await until(() => /[$#]/.test(X.text())); let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  R.rule = () => ({ drop: rnd() < 0.3, delay: rnd() * 80 });
  const line = "echo " + "abcdefghij klmnopqrst ".repeat(3) + "| tr a-z A-Z"; for (const ch of line + "\r") { C.write(ch); await wait(6); }
  ok(await until(() => X.text().includes("ABCDEFGHIJ KLMNOPQRST ABCDEFGHIJ KLMNOPQRST ABCDEFGHIJ KLMNOPQRST")), `with 30% of packets lost and the rest out of order, every key arrives once and in order (${R.lost} of ${R.n} lost)`, X.text());
  C.write("clear; i=1; while [ $i -le 400 ]; do echo \"line $i of 400\"; i=$((i+1)); done; echo finished\r");
  ok(await until(() => { const L = X.text().split("\n"), i = L.indexOf("finished"); return i > 15 && L.slice(i - 15, i).every((l, j) => l === `line ${386 + j} of 400`); }), "a long, fast output ends with the right screen", X.text());
  C.write("cat > /dev/null\r"); await wait(300); C.write("x".repeat(3000)); const xs = () => (X.text().match(/x/g) || []).length; const all = await until(() => xs() >= 24 * 80 - 200); C.write("\x03"); await until(() => /\^C/.test(X.text())); await wait(400);
  C.write("clear; echo after\r"); ok(all && await until(() => /^after$/m.test(X.text())), "a 3,000 character paste gets through, and Ctrl+C after it", X.text().slice(-200));
  R.rule = () => ({}); R.move(); C._hop(); C.write("echo moved\r"); ok(await until(() => /^moved$/m.test(X.text())), "the session goes on from a new address and port");
  R.rule = () => ({ drop: true }); C.write("echo back again\r"); ok(await until(() => q.some((s) => s >= 7), 12000) && end === null, "a cut link is told, and doesn't end the session", q); R.rule = () => ({}); ok(await until(() => /^back again$/m.test(X.text())) && q.at(-1) === 0, "when it is back, what was typed meanwhile has arrived", [X.text().slice(-80), q.at(-1)]);
  const pid = pids.at(-1), alive = () => { try { process.kill(pid, 0); return fs.readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1][0] !== "Z"; } catch (e) { return false; } }; const was = alive();
  C.close(); ok(was && await until(() => !alive(), 6000) && end === null, "Disconnect ends mosh-server on the device too"); R.close();
  for (const p of pids) try { process.kill(p); } catch (e) {}
  console.log(fail ? `FAIL (${fail})` : "OK"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); for (const p of pids) try { process.kill(p); } catch (x) {} process.exit(1); });
