// node scripts/test-toolkit.cjs: the packet sender and listener, the HTTP tester, the flow collector (NetFlow v5, v9,
// IPFIX, sFlow) and TFTP windowsize (electron/toolkit.js, electron/nettools.js), all on this computer.
const Module = require("module"); const os = require("os"), fs = require("fs"), path = require("path");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nc-tk-"));
const fake = { ipcMain: { handle() {} }, app: { getPath: () => tmp }, dialog: {}, BrowserWindow: {}, shell: {}, Notification: { isSupported: () => false } };
const o0 = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o0.call(this, r, ...a); };
const { _test: T } = require("../electron/toolkit.js");
const N = require("../electron/nettools.js")._test;
const net = require("net"), dgram = require("dgram"), http = require("http"), crypto = require("crypto");
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const ev = []; const wc = { isDestroyed: () => false, send: (...a) => ev.push(a) };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  console.log("Packet sender and listener");
  ok(T.payload("48 45 4c 4c 4f", "hex").toString() === "HELLO" && T.payload("show ver\\r\\n", "text").toString() === "show ver\r\n" && T.payload("x", "text", "crlf").toString() === "x\r\n", "hex, escapes and line endings");
  let threw = false; try { T.payload("4g", "hex"); } catch (e) { threw = true; } ok(threw, "bad hex is refused");
  let r = await T.listen(wc, "L1", { proto: "tcp", port: 17001, reply: "OK\\n" }); ok(r.ok, "a TCP listener starts");
  r = await T.sendPacket({ proto: "tcp", host: "127.0.0.1", port: 17001, data: "PING", wait: 300 });
  ok(r.ok && r.replies[0] && r.replies[0].text === "OK\n" && r.connectMs != null, `TCP: the listener's answer comes back (${r.replies[0] && JSON.stringify(r.replies[0].text)})`);
  ok(ev.some((e) => e[0] === "tk:listen" && e[2].kind === "data" && e[2].text === "PING"), "the listener shows what arrived");
  T.unlisten("L1");
  r = await T.listen(wc, "L2", { proto: "udp", port: 17002, reply: "01 02", replyKind: "hex" }); ok(r.ok, "a UDP listener starts");
  r = await T.sendPacket({ proto: "udp", host: "127.0.0.1", port: 17002, data: "ff", kind: "hex", wait: 300 });
  ok(r.ok && r.replies[0] && r.replies[0].hex === "01 02", "UDP: hex out, hex answer back");
  T.unlisten("L2");
  r = await T.listen(wc, "L3", { proto: "tls", port: 17003, reply: "TLS-OK" });
  const t3 = await T.sendPacket({ proto: "tls", host: "127.0.0.1", port: 17003, data: "hi", wait: 300 }); T.unlisten("L3");
  ok(r.ok && t3.ok && t3.tls && t3.replies[0].text === "TLS-OK", `TLS sender and listener (${t3.tls})`);
  r = await T.sendPacket({ proto: "tcp", host: "127.0.0.1", port: 17009, data: "x", wait: 200 }); ok(!r.ok && /refused/.test(r.message), "a closed port says refused");

  console.log("HTTP / REST tester");
  const srv = http.createServer((q, s) => { let b = ""; q.on("data", (d) => b += d); q.on("end", () => { s.writeHead(q.url === "/auth" && q.headers.authorization !== "Basic " + Buffer.from("admin:pw").toString("base64") ? 401 : 200, { "Content-Type": "application/json", "X-Test": "1" }); s.end(JSON.stringify({ method: q.method, got: b, ct: q.headers["content-type"] })); }); });
  await new Promise((res) => srv.listen(17080, "127.0.0.1", res));
  r = await T.httpTest({ method: "POST", url: "127.0.0.1:17080/api", body: '{"vlan":10}', headers: [["X-Key", "abc"]] });
  ok(r.ok && r.status === 200 && JSON.parse(r.body).got === '{"vlan":10}' && JSON.parse(r.body).ct === "application/json" && /"method": "POST"/.test(r.pretty), "POST with a JSON body: the content type is set and the answer is pretty-printed");
  ok(r.timings.connect != null && r.timings.firstByte >= r.timings.connect && r.timings.total >= r.timings.firstByte && r.headers.some(([k]) => k === "X-Test"), "connect, first byte and total times, and the headers");
  r = await T.httpTest({ url: "http://127.0.0.1:17080/auth", user: "admin", password: "pw" }); ok(r.status === 200, "basic sign-in");
  srv.close();

  console.log("Flow collector");
  r = await T.flowStart(wc, { port: 12055 }); ok(r.ok, "listens on UDP 2055 (12055 here)");
  const c = dgram.createSocket("udp4"); const sendU = (b) => new Promise((res) => c.send(b, 12055, "127.0.0.1", res));
  // NetFlow v5: 2 records
  const v5 = Buffer.alloc(24 + 96); v5.writeUInt16BE(5, 0); v5.writeUInt16BE(2, 2);
  const rec5 = (o, src, dst, bytes, sp, dp, pr) => { Buffer.from(src.split(".").map(Number)).copy(v5, o); Buffer.from(dst.split(".").map(Number)).copy(v5, o + 4); v5.writeUInt32BE(10, o + 16); v5.writeUInt32BE(bytes, o + 20); v5.writeUInt16BE(sp, o + 32); v5.writeUInt16BE(dp, o + 34); v5[o + 38] = pr; };
  rec5(24, "10.0.0.5", "142.250.1.1", 5000000, 51000, 443, 6); rec5(72, "10.0.0.6", "8.8.8.8", 2000, 53001, 53, 17);
  await sendU(v5);
  // NetFlow v9: a template (id 256: src, dst, proto, sport, dport, bytes, pkts) then data
  const tpl = [[8, 4], [12, 4], [4, 1], [7, 2], [11, 2], [1, 4], [2, 4]];
  const tset = Buffer.alloc(4 + 4 + tpl.length * 4); tset.writeUInt16BE(0, 0); tset.writeUInt16BE(tset.length, 2); tset.writeUInt16BE(256, 4); tset.writeUInt16BE(tpl.length, 6); tpl.forEach(([t, l], i) => { tset.writeUInt16BE(t, 8 + i * 4); tset.writeUInt16BE(l, 10 + i * 4); });
  const drec = Buffer.alloc(21); Buffer.from([10, 0, 0, 7]).copy(drec, 0); Buffer.from([10, 0, 0, 9]).copy(drec, 4); drec[8] = 6; drec.writeUInt16BE(50000, 9); drec.writeUInt16BE(3389, 11); drec.writeUInt32BE(900000, 13); drec.writeUInt32BE(600, 17);
  const dset = Buffer.concat([Buffer.from([1, 0, 0, 0]), drec, Buffer.alloc(3)]); dset.writeUInt16BE(dset.length, 2);
  const h9 = Buffer.alloc(20); h9.writeUInt16BE(9, 0); h9.writeUInt16BE(2, 2); h9.writeUInt32BE(77, 16);
  const before = Buffer.concat([h9, dset]); await sendU(before);   // data before its template: waits
  await sendU(Buffer.concat([h9, tset, dset]));
  // IPFIX: template 300 with octetDeltaCount (1, 8 bytes) and an enterprise field
  const ih = Buffer.alloc(16); ih.writeUInt16BE(10, 0); ih.writeUInt32BE(9, 12);
  const it = Buffer.alloc(4 + 4 + 5 * 4 + 4); it.writeUInt16BE(2, 0); it.writeUInt16BE(it.length, 2); it.writeUInt16BE(300, 4); it.writeUInt16BE(5, 6);
  [[8, 4], [12, 4], [4, 1], [1, 8]].forEach(([t, l], i) => { it.writeUInt16BE(t, 8 + i * 4); it.writeUInt16BE(l, 10 + i * 4); }); it.writeUInt16BE(0x8000 | 100, 24); it.writeUInt16BE(2, 26); it.writeUInt32BE(9, 28);
  const idr = Buffer.alloc(19); Buffer.from([10, 0, 0, 20]).copy(idr, 0); Buffer.from([1, 1, 1, 1]).copy(idr, 4); idr[8] = 17; idr.writeBigUInt64BE(123456n, 9);
  const ids = Buffer.concat([Buffer.from([1, 44, 0, 0]), idr]); ids.writeUInt16BE(ids.length, 2);
  const ipfix = Buffer.concat([ih, it, ids]); ipfix.writeUInt16BE(ipfix.length, 2); await sendU(ipfix);
  // sFlow v5: one flow sample with a raw Ethernet/IPv4/TCP header, sampling 1 in 100
  const eth = Buffer.alloc(54); eth.writeUInt16BE(0x0800, 12); eth[14] = 0x45; eth[23] = 6; Buffer.from([10, 0, 0, 30]).copy(eth, 26); Buffer.from([10, 0, 0, 31]).copy(eth, 30); eth.writeUInt16BE(445, 34); eth.writeUInt16BE(50001, 36);
  const raw = Buffer.alloc(16 + eth.length + 2); raw.writeUInt32BE(1, 0); raw.writeUInt32BE(1500, 4); raw.writeUInt32BE(4, 8); raw.writeUInt32BE(eth.length, 12); eth.copy(raw, 16);
  const recH = Buffer.alloc(8); recH.writeUInt32BE(1, 0); recH.writeUInt32BE(raw.length, 4);
  const fsHead = Buffer.alloc(32); fsHead.writeUInt32BE(1, 0); fsHead.writeUInt32BE(5, 4); fsHead.writeUInt32BE(100, 8); fsHead.writeUInt32BE(1, 28);
  const sample = Buffer.concat([fsHead, recH, raw]); const sh = Buffer.alloc(8); sh.writeUInt32BE(1, 0); sh.writeUInt32BE(sample.length, 4);
  const dg = Buffer.alloc(28); dg.writeUInt32BE(5, 0); dg.writeUInt32BE(1, 4); Buffer.from([10, 0, 0, 254]).copy(dg, 8); dg.writeUInt32BE(1, 24);
  await sendU(Buffer.concat([dg, sh, sample])); await wait(200); c.close();
  const s = T.flowSummary();
  ok(s.conversations[0].src === "10.0.0.5" && s.conversations[0].bytes === 5000000 && /HTTPS 443/.test(s.conversations[0].app), "NetFlow v5: the biggest conversation is 10.0.0.5 → HTTPS, 5 MB");
  ok(s.conversations.some((x) => x.dport === 3389 && x.bytes === 900000), "NetFlow v9: the record is read with its template (RDP, 900 KB)");
  ok(s.flows === 5 && s.exporters.length === 1 && s.exporters[0].packets === 5, "5 flows from 5 packets: v9 data that came before its template is skipped, the rest counted");
  ok(s.conversations.some((x) => x.src === "10.0.0.20" && x.bytes === 123456), "IPFIX: an 8-byte counter and an enterprise field");
  ok(s.conversations.some((x) => x.src === "10.0.0.30" && x.dport === 50001 && x.bytes === 150000), "sFlow: a sampled packet counts 1500 bytes x 100");
  ok(s.talkers[0].host === "10.0.0.5" && s.apps[0].app.startsWith("HTTPS"), "top talker and top application");
  T.flowStop();

  console.log("TFTP windowsize (RFC 7440)");
  const root = fs.mkdtempSync(path.join(tmp, "tftp-")); const img = crypto.randomBytes(1_000_000); fs.writeFileSync(path.join(root, "big.bin"), img);
  await N.tftpStart(wc, { root, port: 16969 });
  const get = (opts) => new Promise((res) => { const cl = dgram.createSocket("udp4"), parts = []; let acks = 0, blk = 512, win = 1, last = 0;
    const rq = Buffer.from(`\0\x01big.bin\0octet\0${Object.entries(opts).map(([k, v]) => `${k}\0${v}\0`).join("")}`, "latin1");
    cl.on("message", (m, r) => { const op = m.readUInt16BE(0);
      if (op === 6) { const p = m.slice(2).toString("latin1").split("\0"); for (let i = 0; i + 1 < p.length; i += 2) { if (p[i] === "blksize") blk = +p[i + 1]; if (p[i] === "windowsize") win = +p[i + 1]; } const a = Buffer.alloc(4); a.writeUInt16BE(4, 0); cl.send(a, r.port, r.address); acks++; return; }
      if (op !== 3) return; const n = m.readUInt16BE(2); if (n !== ((last + 1) & 0xffff)) return; last++; const d = m.slice(4); parts.push(d);
      if (last % win === 0 || d.length < blk) { const a = Buffer.alloc(4); a.writeUInt16BE(4, 0); a.writeUInt16BE(n, 2); cl.send(a, r.port, r.address); acks++; }
      if (d.length < blk) { cl.close(); res({ data: Buffer.concat(parts), acks, win }); } });
    cl.send(rq, 16969, "127.0.0.1"); });
  const a = await get({ blksize: 1428 }), b = await get({ blksize: 1428, windowsize: 16 });
  ok(a.data.equals(img) && b.data.equals(img), "both downloads arrive whole (1 MB)");
  ok(b.win === 16 && b.acks < a.acks / 10, `windowsize 16 is agreed, and needs ${b.acks} ACKs instead of ${a.acks}`);
  N.tftpStop();

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fail ? `\n${fail} FAILED` : "\nAll toolkit tests passed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
