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
  // Receiving (a device sends its config): the folder for received files, and the rule for a name already there.
  const put = (port, name, text) => new Promise((res) => { const k = dgram.createSocket("udp4"), t = setTimeout(() => { k.close(); res("none"); }, 1500);
    k.on("message", (m, r) => { const op = m.readUInt16BE(0);
      if (op === 5) { clearTimeout(t); k.close(); return res("refused"); }
      if (op === 4 && m.readUInt16BE(2) === 0) { const d = Buffer.from(text), b = Buffer.alloc(4 + d.length); b.writeUInt16BE(3, 0); b.writeUInt16BE(1, 2); d.copy(b, 4); k.send(b, r.port, r.address); }
      else if (op === 4 && m.readUInt16BE(2) === 1) { clearTimeout(t); k.close(); setTimeout(() => res("ok"), 100); } });
    k.send(Buffer.from(`\0\x02${name}\0octet\0`, "latin1"), port, "127.0.0.1"); });
  const RECV = fs.mkdtempSync(require("path").join(require("os").tmpdir(), "recv-")), logs = [], wl = { isDestroyed: () => false, send: (_c, ev) => logs.push(ev) };
  ok(!(await T.tftpStart(wc, { root: ROOT, recv: ROOT + "/nope", port: 6972 })).ok, "a folder for received files that isn't there is refused");
  await T.tftpStart(wl, { root: ROOT, recv: RECV, port: 6972 });
  ok(await put(6972, "core.cfg", "hostname core") === "ok" && fs.readFileSync(RECV + "/core.cfg", "utf8") === "hostname core" && !fs.existsSync(ROOT + "/core.cfg"), "a received file goes to the folder for received files");
  ok(await put(6972, "core.cfg", "hostname core 2") === "ok" && fs.readFileSync(RECV + "/core-1.cfg", "utf8") === "hostname core 2" && fs.readFileSync(RECV + "/core.cfg", "utf8") === "hostname core", "the same name again keeps both (core-1.cfg) by default");
  ok(logs.some((e) => e.kind === "done" && e.savedAs === "core-1.cfg"), "the transfer list says the new name");
  T.tftpStop(); await T.tftpStart(wl, { root: ROOT, recv: RECV, port: 6972, exists: "refuse" });
  ok(await put(6972, "core.cfg", "x") === "refused" && fs.readFileSync(RECV + "/core.cfg", "utf8") === "hostname core", "with Refuse, a name already there is refused and the file kept");
  T.tftpStop(); await T.tftpStart(wl, { root: ROOT, recv: RECV, port: 6972, exists: "overwrite" });
  ok(await put(6972, "core.cfg", "new") === "ok" && fs.readFileSync(RECV + "/core.cfg", "utf8") === "new", "with Overwrite, the file is replaced");
  T.tftpStop();
  // Stops by itself when idle (0.02 minutes here), and not while a transfer runs.
  logs.length = 0; await T.tftpStart(wl, { root: ROOT, port: 6973, idleMin: 0.02 });
  await new Promise((r) => setTimeout(r, 4500));
  ok(!T.tftp.sock && logs.some((e) => e.kind === "stopped"), "the server stops by itself after the idle time");
  ok((await T.tftpStart(wl, { root: ROOT, port: 6973, address: "not-an-ip" })).ok === false, "a network card address that isn't an address is refused");
  const r1 = await T.tftpStart(wl, { root: ROOT, port: 6973, address: "127.0.0.1" });
  ok(r1.ok && r1.addresses.join() === "127.0.0.1" && await ask(6973) === "sent", "the server can listen on one network card only");
  T.tftpStop();
  // Packet capture: the command for each computer, and a friendly answer when tcpdump is missing or not allowed.
  { const [w, wa] = T.captureCmd("win32", "", "C:\\x\\c.pcapng", false), [m, ma] = T.captureCmd("darwin", "en0", "/d/c.pcapng", true), [l, la] = T.captureCmd("linux", "wlan0", "/d/c.pcapng", false);
    ok(w === "pktmon" && wa.includes("--file-name") && wa.at(-1).endsWith(".etl") && m === "tcpdump" && ma.join(" ") === "-i en0 -I -y IEEE802_11_RADIO -w /d/c.pcapng" && la.join(" ") === "-i wlan0 -w /d/c.pcapng", "capture commands: pktmon on Windows, tcpdump -I (monitor mode) on a Mac, tcpdump on Linux");
    const fs = require("fs"), path = require("path"), os = require("os"), dl = fs.mkdtempSync(path.join(os.tmpdir(), "cap-")); fake.app.getPath = () => dl;
    const r = await T.captureStart({ iface: "lo" });
    if (r.ok) { await new Promise((x) => setTimeout(x, 800)); const st = await T.captureStop(); ok(st.ok && fs.existsSync(st.file), `a capture runs and is saved: ${st.file}`); }
    else ok(/tcpdump|permission|setcap/i.test(r.message), `without tcpdump or permission it says what to do: ${r.message}`); }
  console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
})();
