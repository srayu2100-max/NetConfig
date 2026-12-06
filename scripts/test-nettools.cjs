const Module = require("module"); const fake = { ipcMain: { handle() {} }, dialog: {}, app: {}, BrowserWindow: {} };
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
// Checks nettools.js without Electron: node scripts/test-nettools.cjs
const { _test: T } = require("../electron/nettools.js");
const ROOT = require("fs").mkdtempSync(require("path").join(require("os").tmpdir(), "tftp-")); require("fs").writeFileSync(ROOT + "/firmware.bin", require("crypto").randomBytes(300000));
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const win = "\r\nInterface: 192.168.0.11 --- 0x5\r\n  Internet Address      Physical Address      Type\r\n  192.168.0.1           a4-2b-b0-11-22-33     dynamic\r\n  192.168.0.255         ff-ff-ff-ff-ff-ff     static\r\n  224.0.0.22            01-00-5e-00-00-16     static\r\n";
const mac = "? (192.168.0.1) at a4:2b:b0:11:22:33 on en0 ifscope [ethernet]\n? (192.168.0.20) at 4a:c:41:7a:96:3e on en0 ifscope [ethernet]\n? (192.168.0.30) (incomplete) on en0 ifscope [ethernet]\n";
const lin = "192.168.0.1 dev eth0 lladdr a4:2b:b0:11:22:33 REACHABLE\n192.168.0.9 dev eth0 FAILED\n";
let m = T.parseArp(win); ok(m.size === 1 && m.get("192.168.0.1") === "a4:2b:b0:11:22:33", "Windows arp -a: real devices, not broadcast or multicast");
m = T.parseArp(mac); ok(m.size === 2 && m.get("192.168.0.20") === "4a:0c:41:7a:96:3e", "Mac arp -a, with the short MAC parts filled out (4a:0c:…)");
m = T.parseArp(lin); ok(m.size === 1, "Linux ip neigh");
ok(T.pingAlive("Reply from 192.168.0.1: bytes=32 time<1ms TTL=64") && T.pingTime("Reply from 192.168.0.1: bytes=32 time<1ms TTL=64") === 1, "Windows ping reply");
ok(!T.pingAlive("Reply from 192.168.0.11: Destination host unreachable."), "Windows 'Destination host unreachable' is not an answer");
ok(T.pingAlive("64 bytes from 192.168.0.1: icmp_seq=0 ttl=64 time=3.104 ms") && T.pingTime("64 bytes from 192.168.0.1: icmp_seq=0 ttl=64 time=3.104 ms") === 3.104, "Mac ping reply");
ok(T.connectedOf("    Name                   : Wi-Fi\r\n    State                  : connected\r\n    SSID                   : Talio-Staff\r\n    BSSID                  : a4:6c:2a:10:01:a1\r\n") === "Talio-Staff", "netsh wlan show interfaces: the network this computer is on (not the BSSID line)");
ok(JSON.stringify(T.parsePorts("22, 80,443 8000-8002")) === "[22,80,443,8000,8001,8002]", "ports like 22, 80,443 8000-8002");
// TFTP with options (blksize / tsize), like most switches use
const dgram = require("dgram"), fs = require("fs");
(async () => {
  const wc = { isDestroyed: () => false, send() {} };
  await T.tftpStart(wc, { root: ROOT, port: 6970 });
  const c = dgram.createSocket("udp4"); const parts = []; let oack = null;
  const req = Buffer.from("\0\x01firmware.bin\0octet\0blksize\x001468\0tsize\x000\0", "latin1");
  await new Promise((res) => { c.on("message", (m, r) => { const op = m.readUInt16BE(0), ack = (n) => { const b = Buffer.alloc(4); b.writeUInt16BE(4, 0); b.writeUInt16BE(n, 2); c.send(b, r.port, r.address); };
    if (op === 6) { oack = m.slice(2).toString("latin1"); ack(0); } else if (op === 3) { const d = m.slice(4); parts.push(d); ack(m.readUInt16BE(2)); if (d.length < 1468) res(); } }); c.send(req, 6970, "127.0.0.1"); });
  c.close(); T.tftpStop();
  const got = Buffer.concat(parts), want = fs.readFileSync(ROOT + "/firmware.bin");
  ok(/blksize\x001468/.test(oack) && /tsize\x00300000/.test(oack), "the server agrees blksize 1468 and tells the size (tsize 300000)");
  ok(got.equals(want) && parts[0].length === 1468, "the file arrives in 1468-byte blocks, byte for byte");
  // The allow-list: a device that isn't on it is refused; one that is gets the file.
  ok(!(await T.tftpStart(wc, { root: ROOT, port: 6971, allow: "10.0.0.5, nonsense" })).ok, "an allow-list entry that isn't an address or range is refused");
  const ask = (port) => new Promise((res) => { const k = dgram.createSocket("udp4"), t = setTimeout(() => { k.close(); res("none"); }, 1500);
    k.on("message", (m, r) => { clearTimeout(t); const op = m.readUInt16BE(0); if (op === 6 || op === 3) { const b = Buffer.alloc(5); b.writeUInt16BE(5, 0); k.send(b, r.port, r.address); } k.close(); res(op === 5 ? "refused" : "sent"); });
    k.send(Buffer.from("\0\x01firmware.bin\0octet\0", "latin1"), port, "127.0.0.1"); });
  await T.tftpStart(wc, { root: ROOT, port: 6971, allow: "10.9.9.0/24 192.168.1.10-192.168.1.20" }); ok(await ask(6971) === "refused", "a device not on the allow-list is refused (Access violation)"); T.tftpStop();
  await T.tftpStart(wc, { root: ROOT, port: 6971, allow: "127.0.0.0/8" }); ok(await ask(6971) === "sent", "a device on the allow-list gets the file"); T.tftpStop();
  console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
})();
