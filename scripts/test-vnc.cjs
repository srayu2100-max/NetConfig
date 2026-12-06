// Checks vnc.js without Electron: node scripts/test-vnc.cjs. A TCP server stands in for the VNC server.
const Module = require("module"), net = require("net"), os = require("os"), fs = require("fs"), path = require("path");
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "vnc-")), handlers = {};
const fake = { ipcMain: { handle: (ch, f) => { handlers[ch] = f; } }, app: { getPath: () => DATA } };
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
require("../electron/vnc.js").register(() => true);
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let got = []; const srv = net.createServer((c) => { c.write(Buffer.from("RFB 003.008\n")); c.on("data", (d) => { got.push(...d); if (d[0] === 0xee) c.end(); }); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const evs = [], wc = { isDestroyed: () => false, send: (ch, id, d) => evs.push([ch, id, d]) }, ev = { sender: wc, senderFrame: { url: "https://netconfig.invalid/" } };
  let r = await handlers["vnc:open"](ev, "v1", { host: "127.0.0.1", port: srv.address().port }); await wait(200);
  ok(r.ok && evs.some(([ch, , d]) => ch === "vnc:data" && Buffer.from(d).toString() === "RFB 003.008\n"), "opens the TCP connection and passes the server's bytes to the page");
  await handlers["vnc:send"](ev, "v1", Uint8Array.from([0, 255, 128])); await wait(200);
  ok(got.join(",") === "0,255,128", "bytes from the page reach the server unchanged");
  await handlers["vnc:send"]({ sender: {}, senderFrame: ev.senderFrame }, "v1", Uint8Array.from([1])); await wait(100);
  ok(got.length === 3, "another window can't send on this connection");
  await handlers["vnc:send"](ev, "v1", Uint8Array.from([0xee])); await wait(300);
  ok(evs.some(([ch]) => ch === "vnc:close"), "the server closing is told to the page");
  r = await handlers["vnc:open"](ev, "v2", { host: "127.0.0.1", port: 1 });
  ok(!r.ok && /refused/.test(r.message), `a closed port says so: ${r.message}`);
  r = await handlers["vnc:open"](ev, "v3", { host: "bad host", port: 5900 });
  ok(!r.ok, "a bad address is refused");
  srv.close(); console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
})();
