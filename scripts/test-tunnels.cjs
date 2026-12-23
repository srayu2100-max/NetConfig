// Checks tunnels.js without Electron: node scripts/test-tunnels.cjs
// A small SSH server that allows port forwarding both ways, a web-like echo server behind it, and the three tunnel types.
const Module = require("module"), os = require("os"), fs = require("fs"), path = require("path"), net = require("net");
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "tun-")), handlers = {};
const sent = [];
const fake = { ipcMain: { handle: (ch, f) => { handlers[ch] = f; } }, app: { getPath: () => DATA } };
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
const { Server, utils } = require("ssh2"); const { ed25519 } = require("./_keys.cjs");
const T = require("../electron/terminal.js"); T.register(() => true);
const U = require("../electron/tunnels.js"); U.register(() => true, T.dial);
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const wc = { isDestroyed: () => false, send: (ch, ev) => sent.push(ev) };
const ev = { sender: wc, senderFrame: { url: "https://netconfig.invalid/" } };
// The echo server: answers "echo:" + what it got.
const echo = () => new Promise((res) => { const s = net.createServer((c) => c.on("data", (d) => c.write("echo:" + d))); s.listen(0, "127.0.0.1", () => res(s)); });
// The SSH server: direct-tcpip (for -L and -D) and tcpip-forward (for -R).
function sshd() {
  const srv = new Server({ hostKeys: [ed25519().private] }, (c) => {
    c.on("error", () => {});
    c.on("authentication", (ctx) => ctx.method === "password" && ctx.password === "pw" ? ctx.accept() : ctx.reject(["password"]));
    c.on("ready", () => {
      c.on("tcpip", (acc, _rej, info) => { const s = net.connect(info.destPort, info.destIP, () => { const ch = acc(); ch.pipe(s).pipe(ch); }); s.on("error", () => {}); });
      c.on("request", (accept, reject, name, info) => {
        if (name !== "tcpip-forward") return reject && reject();
        const l = net.createServer((sock) => c.forwardOut(info.bindAddr, info.bindPort, sock.remoteAddress, sock.remotePort, (err, ch) => { if (err) return sock.destroy(); ch.pipe(sock).pipe(ch); }));
        l.listen(info.bindPort, "127.0.0.1", () => accept && accept());
        c.on("close", () => l.close());
      });
    });
  });
  return new Promise((res) => srv.listen(0, "127.0.0.1", () => res(srv)));
}
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const talk = (port, msg, pre) => new Promise((res) => { const c = net.connect(port, "127.0.0.1"); let got = Buffer.alloc(0);
  c.on("connect", () => { if (pre) pre(c); else c.write(msg); });
  c.on("data", (d) => { got = Buffer.concat([got, d]); if (got.includes(Buffer.from("echo:"))) { c.end(); res(got); } });
  c.on("error", () => res(Buffer.from(""))); setTimeout(() => { c.destroy(); res(got); }, 3000); });

(async () => {
  const e1 = await echo(), sd = await sshd(), P = (s) => s.address().port;
  const base = { host: "127.0.0.1", port: P(sd), user: "admin", password: "pw" };
  // -L
  let lp = await freePort(), r = await handlers["tun:start"](ev, "L1", { ...base, type: "L", lport: lp, target: "127.0.0.1", tport: P(e1) });
  ok(r.ok, `a local tunnel starts on port ${lp}: ${r.message || ""}`);
  let got = await talk(lp, "hi");
  ok(got.toString() === "echo:hi", "the local port reaches the target through SSH");
  let list = await handlers["tun:list"](ev);
  ok(list.length === 1 && list[0].conns >= 1 && list[0].bytes > 0, "the list shows the running tunnel with its connections and bytes");
  r = await handlers["tun:start"](ev, "L2", { ...base, type: "L", lport: lp, target: "127.0.0.1", tport: P(e1) });
  ok(!r.ok && /already in use/.test(r.message), "a local port already in use is refused");
  await handlers["tun:stop"](ev, "L1"); await wait(200);
  got = await talk(lp, "hi");
  ok(got.length === 0 && (await handlers["tun:list"](ev)).length === 0, "Stop closes the local port");
  // -D (SOCKS5)
  lp = await freePort(); r = await handlers["tun:start"](ev, "D1", { ...base, type: "D", lport: lp });
  ok(r.ok, "a SOCKS proxy starts");
  got = await talk(lp, "", (c) => { let st = 0; c.write(Buffer.from([5, 1, 0]));
    c.on("data", (d) => { if (st === 0 && d[0] === 5 && d[1] === 0) { st = 1; const pb = Buffer.alloc(2); pb.writeUInt16BE(P(e1)); c.write(Buffer.concat([Buffer.from([5, 1, 0, 1, 127, 0, 0, 1]), pb])); }
      else if (st === 1 && d[0] === 5 && d[1] === 0) { st = 2; c.write("socks"); } }); });
  ok(got.includes(Buffer.from("echo:socks")), "a SOCKS5 client reaches the target through SSH");
  await handlers["tun:stop"](ev, "D1");
  // -R
  const rp = await freePort(); r = await handlers["tun:start"](ev, "R1", { ...base, type: "R", lport: rp, tport: P(e1) });
  ok(r.ok, `a remote tunnel opens port ${rp} on the SSH server: ${r.message || ""}`); await wait(200);
  got = await talk(rp, "back");
  ok(got.toString() === "echo:back", "the SSH server's port reaches this computer's port");
  await handlers["tun:stop"](ev, "R1");
  // Wrong password, bad input
  r = await handlers["tun:start"](ev, "X1", { ...base, password: "no", type: "L", lport: await freePort(), tport: 80 });
  ok(!r.ok && /not accepted/.test(r.message), `a wrong password is refused: ${r.message}`);
  r = await handlers["tun:start"](ev, "X2", { ...base, type: "L", lport: 0, tport: 80 });
  ok(!r.ok && /local port/.test(r.message), "a bad local port is refused");
  // Stop sends the tunnel's end to the screen, so the list there stays right.
  lp = await freePort(); r = await handlers["tun:start"](ev, "L3", { ...base, type: "L", lport: lp, target: "127.0.0.1", tport: P(e1) });
  sent.length = 0; await handlers["tun:stop"](ev, "L3"); await wait(200);
  ok(sent.some((x) => x.id === "L3" && x.kind === "end"), "a stopped tunnel sends its end to the screen");
  sd.close();
  e1.close();
  console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
})();
