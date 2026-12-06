const Module = require("module"); const fake = { ipcMain: { handle() {} }, dialog: {}, app: {}, BrowserWindow: {} };
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
// node scripts/test-services.cjs (as administrator / root: it uses ports 53 and 67-68)
const { _test: T } = require("../electron/nettools.js");
const dgram = require("dgram"), dns = require("dns");
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const ev = []; const wc = { isDestroyed: () => false, send: (...a) => ev.push(a) };
(async () => {
  // SNTP
  let r = await T.sntpStart(wc, { port: 1123 }); ok(r.ok, "SNTP server starts");
  const c = dgram.createSocket("udp4"); const q = Buffer.alloc(48); q[0] = 0x23; q.writeUInt32BE(0xdeadbeef, 40);
  const ans = await new Promise(res => { c.on("message", res); c.send(q, 1123, "127.0.0.1"); }); c.close();
  const secs = ans.readUInt32BE(40) - 2208988800;
  ok((ans[0] & 7) === 4 && Math.abs(secs - Date.now() / 1000) < 2 && ans.readUInt32BE(24) === 0xdeadbeef, "an NTP client gets this computer's time (server mode, its own stamp echoed)");
  T.sntpStop();
  // DNS: own names, and forwarding to an upstream DNS server (a stand-in on 127.0.0.2:53)
  const up = dgram.createSocket("udp4"); up.on("message", (m, rr) => { const a = Buffer.from(m); a[2] |= 0x80; up.send(a, rr.port, rr.address); }); await new Promise(res => up.bind(53, "127.0.0.2", res));
  r = await T.dnsStart(wc, { port: 1053, upstream: "127.0.0.2", records: [{ name: "core-sw1.hotel.lan", ip: "10.99.0.1" }] }); ok(r.ok && r.upstream === "127.0.0.2", "DNS server starts");
  const R = new dns.promises.Resolver(); R.setServers(["127.0.0.1:1053"]);
  const a = await R.resolve4("core-sw1.hotel.lan").catch(e => e.code); ok(JSON.stringify(a) === '["10.99.0.1"]', "a name from your list answers: core-sw1.hotel.lan → " + a);
  const f = await R.resolve4("example.com").catch(e => e.code);
  ok(ev.some(e => e[1] && e[1].svc === "dns" && /example\.com .* asked 127\.0\.0\.2/.test(e[1].text)), "other names are asked from the computer's DNS and the answer passed back (" + f + ")");
  T.dnsStop(); up.close();
  // DHCP: a full DISCOVER / OFFER / REQUEST / ACK, then RELEASE
  r = await T.dhcpStart(wc, { start: "10.0.0.50", count: 10, mask: "255.255.255.0", router: "10.0.0.1", server: "10.0.0.2", dns: "10.0.0.2", leaseHours: 8 });
  ok(!r.ok && /doesn't have the address 10.0.0.2/.test(r.message), "an address that isn't this computer's is refused: " + r.message);
  { const me0 = T.interfaces()[0]; r = await T.dhcpStart(wc, { start: "10.0.0.50", count: 10, mask: "255.255.255.0", server: me0.ip }); ok(!r.ok && /not in this computer's network/.test(r.message), "a pool outside this computer's network is refused"); }
  T.dhcpStop();
  const me = T.interfaces()[0]; const base = me.ip.split(".").slice(0, 3).join(".");
  r = await T.dhcpStart(wc, { start: `${base}.100`, count: 20, mask: "255.255.255.0", router: `${base}.1`, server: me.ip, dns: me.ip, leaseHours: 8, tftp: me.ip });
  ok(r.ok, "DHCP server starts: pool " + r.pool);
  const cl = dgram.createSocket({ type: "udp4", reuseAddr: true }); await new Promise(res => cl.bind(68, res)); cl.setBroadcast(true);
  const mac = [0x00, 0x1a, 0x2b, 0x3c, 0x4d, 0x5e];
  const pkt = (type, extra = []) => { const b = Buffer.alloc(300); b[0] = 1; b[1] = 1; b[2] = 6; b.writeUInt32BE(0x12345678, 4); b.writeUInt16BE(0x8000, 10); Buffer.from(mac).copy(b, 28); b.writeUInt32BE(0x63825363, 236);
    const opts = [53, 1, type, 12, 4, ...Buffer.from("cam1"), ...extra, 255]; Buffer.from(opts).copy(b, 240); return b; };
  const next = () => new Promise(res => { const t = setTimeout(() => res(null), 3000); cl.once("message", (m) => { clearTimeout(t); res(m); }); });
  const opt = (m, code) => { let i = 240; while (i < m.length && m[i] !== 255) { if (m[i] === 0) { i++; continue; } if (m[i] === code) return m.slice(i + 2, i + 2 + m[i + 1]); i += 2 + m[i + 1]; } return null; };
  let w = next(); cl.send(pkt(1), 67, "127.0.0.1"); let m = await w;
  const offer = m && [...m.slice(16, 20)].join(".");
  ok(m && opt(m, 53)[0] === 2 && offer === `${base}.100`, "DISCOVER gets an OFFER of the first free address: " + offer);
  ok(m && [...opt(m, 3)].join(".") === `${base}.1` && [...opt(m, 1)].join(".") === "255.255.255.0" && opt(m, 66).toString() === me.ip, "the offer carries the mask, gateway and TFTP server");
  const ipb = offer.split(".").map(Number), sid = me.ip.split(".").map(Number);
  w = next(); cl.send(pkt(3, [50, 4, ...ipb, 54, 4, ...sid]), 67, "127.0.0.1"); m = await w;
  ok(m && opt(m, 53)[0] === 5 && [...m.slice(16, 20)].join(".") === offer, "REQUEST gets an ACK for that address");
  ok(JSON.stringify(T.dhcpLeases().map(l => [l.mac, l.ip, l.host])) === JSON.stringify([["00:1a:2b:3c:4d:5e", offer, "cam1"]]), "the lease is listed with the device's MAC and name");
  cl.send(pkt(7), 67, "127.0.0.1"); await new Promise(r => setTimeout(r, 300));
  ok(T.dhcpLeases().length === 0, "RELEASE frees it");
  cl.close(); T.dhcpStop();
  console.log(fail ? `FAIL ${fail}` : "OK — DHCP, DNS, SNTP"); process.exit(fail ? 1 : 0);
})();
