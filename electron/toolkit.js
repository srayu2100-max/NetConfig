// Toolkit, the market report's Should and Nice items for diagnostics and servers (owner, 23 Dec 2026: "build the
// Should and Nice items after the Must items"):
//   Packet sender     send text or hex over TCP, UDP or TLS and see the answer (Packet Sender), item 37
//   Listener          a TCP, UDP or TLS port that shows what arrives, and can answer (Packet Sender's server side)
//   HTTP / REST       any method, headers and body, with DNS, connect, TLS and first-byte times (Postman for device APIs)
//   iperf3 server     iperf3 -s on this computer, for the Wi-Fi test or anyone's client, item 39
//   Flow collector    NetFlow v5 / v9, IPFIX and sFlow v5: top talkers, conversations and applications, item 48
// Node's own modules only, plus the iperf3 NetConfig already ships.
const { ipcMain } = require("electron");
const { spawn } = require("child_process");
const dgram = require("dgram");
const dns = require("dns");
const http = require("http");
const https = require("https");
const net = require("net");
const tls = require("tls");

const send = (wc, ch, ...a) => { if (wc && !wc.isDestroyed()) wc.send(ch, ...a); };
const isHost = (s) => /^[\w.:-]{1,253}$/.test(String(s || "")) && !/^[.-]/.test(String(s));
const portErr = (e, port) => e.code === "EADDRINUSE" ? `Port ${port} is already used by another program.` : e.code === "EACCES" ? `This computer didn't allow port ${port}. Run the app as administrator, or choose a port above 1024.` : e.message;
const clean = (a) => String(a || "").replace(/^::ffff:/, "");

// ---------- payloads: text with \r \n \t \xNN escapes, or hex ----------
function payload(data, kind, eol) {
  if (kind === "hex") { const h = String(data || "").replace(/^0x/i, "").replace(/[\s:,-]|0x/gi, ""); if (!/^([0-9a-f]{2})*$/i.test(h)) throw new Error("The hex has to be pairs of 0-9 and a-f, like 48 45 4c 4c 4f."); return Buffer.from(h, "hex"); }
  const t = String(data || "").replace(/\\r/g, "\r").replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\x([0-9a-f]{2})/gi, (m, x) => String.fromCharCode(parseInt(x, 16))).replace(/\\0/g, "\0");
  return Buffer.from(t + (eol === "crlf" ? "\r\n" : eol === "lf" ? "\n" : ""), "latin1");
}
const view = (b) => ({ hex: b.toString("hex").match(/.{1,2}/g)?.join(" ") || "", text: b.toString("latin1").replace(/[^\x20-\x7e\r\n\t]/g, "."), size: b.length });

// ======================================================================================================================
// Packet sender
// ======================================================================================================================
async function sendPacket(o) {
  const host = String(o.host || "").trim(), port = +o.port, proto = ["tcp", "udp", "tls"].includes(o.proto) ? o.proto : "tcp", wait = Math.max(100, Math.min(30000, +o.wait || 2000));
  if (!isHost(host)) return { ok: false, message: "Type the address to send to." }; if (!(port > 0 && port < 65536)) return { ok: false, message: "Type a port from 1 to 65535." };
  let data; try { data = payload(o.data, o.kind, o.eol); } catch (e) { return { ok: false, message: e.message }; }
  const t0 = performance.now(), ms = () => Math.round((performance.now() - t0) * 10) / 10;
  if (proto === "udp") {
    let addr = host; if (!net.isIP(host)) { try { addr = (await dns.promises.lookup(host)).address; } catch (e) { return { ok: false, message: `${host} couldn't be found.` }; } }
    return new Promise((resolve) => { const s = dgram.createSocket(net.isIPv6(addr) ? "udp6" : "udp4"), got = []; let done = false;
      const fin = () => { if (done) return; done = true; try { s.close(); } catch (e) {} resolve({ ok: true, proto, sent: data.length, ms: got.length ? got[0].ms : null, replies: got }); };
      s.on("message", (m, r) => { got.push({ from: `${r.address}:${r.port}`, ms: ms(), ...view(m) }); });
      s.on("error", (e) => { if (!done) { done = true; try { s.close(); } catch (x) {} resolve({ ok: false, message: e.message }); } });
      s.send(data, port, addr, (e) => { if (e) { done = true; try { s.close(); } catch (x) {} return resolve({ ok: false, message: e.message }); } setTimeout(fin, wait); }); });
  }
  return new Promise((resolve) => {
    const chunks = []; let done = false, connected = null, s, first = null;
    const fin = (err) => { if (done) return; done = true; clearTimeout(t); const tv = s.getProtocol ? s.getProtocol() : null, cn = tv && s.getPeerCertificate ? ((s.getPeerCertificate() || {}).subject || {}).CN || "" : ""; try { s.destroy(); } catch (e) {} const b = Buffer.concat(chunks);
      resolve(err && !connected ? { ok: false, message: err } : { ok: true, proto, sent: data.length, connectMs: connected, ms: first, replies: b.length ? [{ from: `${host}:${port}`, ms: first, ...view(b) }] : [], closedByPeer: err === "closed", ...(tv ? { tls: tv, cert: cn } : {}) }); };
    const t = setTimeout(() => fin(connected ? null : `${host}:${port} didn't answer.`), wait + 3000);
    const onConnect = () => { connected = ms(); if (data.length) s.write(data); setTimeout(() => fin(null), wait); };
    s = proto === "tls" ? tls.connect({ host, port, servername: net.isIP(host) ? undefined : host, rejectUnauthorized: false }, onConnect) : net.connect({ host, port }, onConnect);
    s.on("data", (d) => { if (first == null) first = ms(); chunks.push(d); if (Buffer.concat(chunks).length > 1048576) fin(null); });
    s.on("end", () => fin("closed")); s.on("error", (e) => fin(e.code === "ECONNREFUSED" ? `${host}:${port} refused the connection: nothing is listening there.` : e.code === "ENOTFOUND" ? `${host} couldn't be found.` : e.message));
  });
}

// ======================================================================================================================
// Listener: what arrives on a port, with an optional answer
// ======================================================================================================================
let certFn = null; const cert = () => { if (!certFn) certFn = require("./diag")._cert; return certFn(); };
const lis = new Map();   // id -> { close(), wc, info }
async function listen(wc, id, o) {
  const port = +o.port, proto = ["tcp", "udp", "tls"].includes(o.proto) ? o.proto : "tcp";
  if (!(port > 0 && port < 65536)) return { ok: false, message: "Type a port from 1 to 65535." };
  let answer = null; if (String(o.reply || "").length) { try { answer = payload(o.reply, o.replyKind, o.replyEol); } catch (e) { return { ok: false, message: e.message }; } }
  const ev = (x) => send(wc, "tk:listen", id, { at: Date.now(), proto, ...x });
  if (proto === "udp") return new Promise((resolve) => { const s = dgram.createSocket("udp4");
    s.on("message", (m, r) => { ev({ kind: "data", from: `${clean(r.address)}:${r.port}`, ...view(m) }); if (answer) s.send(answer, r.port, r.address); });
    s.once("error", (e) => resolve({ ok: false, message: portErr(e, port) }));
    s.bind(port, () => { lis.set(id, { wc, close: () => { try { s.close(); } catch (e) {} }, info: `UDP ${port}` }); resolve({ ok: true, port }); }); });
  const socks = new Set();
  const onSock = (c) => { socks.add(c); const from = `${clean(c.remoteAddress)}:${c.remotePort}`; ev({ kind: "connect", from });
    if (answer && o.replyOn === "connect") c.write(answer);
    c.on("data", (d) => { ev({ kind: "data", from, ...view(d) }); if (answer && o.replyOn !== "connect") c.write(answer); });
    c.on("close", () => { socks.delete(c); ev({ kind: "close", from }); }); c.on("error", () => {}); };
  const srv = proto === "tls" ? tls.createServer({ key: cert().key, cert: cert().cert }, onSock) : net.createServer(onSock);
  return new Promise((resolve) => { srv.once("error", (e) => resolve({ ok: false, message: portErr(e, port) }));
    srv.listen(port, () => { lis.set(id, { wc, close: () => { for (const c of socks) c.destroy(); try { srv.close(); } catch (e) {} }, info: `${proto.toUpperCase()} ${port}` }); resolve({ ok: true, port, ...(proto === "tls" ? { certSha256: cert().sha256 } : {}) }); }); });
}
const unlisten = (id) => { const l = lis.get(id); if (l) { l.close(); lis.delete(id); } return { ok: true }; };

// ======================================================================================================================
// HTTP / REST tester
// ======================================================================================================================
function httpTest(o) {
  let u; try { u = new URL(/^https?:\/\//i.test(String(o.url || "").trim()) ? String(o.url).trim() : `http://${String(o.url || "").trim()}`); } catch (e) { return Promise.resolve({ ok: false, message: "Type a web address, like https://10.0.0.1/api/v1/status." }); }
  const method = String(o.method || "GET").toUpperCase(), mod = u.protocol === "https:" ? https : http, timeout = Math.max(1000, Math.min(120000, +o.timeout || 15000));
  const headers = {}; for (const [k, v] of Array.isArray(o.headers) ? o.headers : []) if (String(k || "").trim()) headers[String(k).trim()] = String(v ?? "");
  if (o.user) headers.Authorization = "Basic " + Buffer.from(`${o.user}:${o.password || ""}`).toString("base64");
  if (o.bearer) headers.Authorization = `Bearer ${o.bearer}`;
  const body = o.body != null && String(o.body).length && !["GET", "HEAD"].includes(method) ? Buffer.from(String(o.body)) : null;
  if (body && !Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) headers["Content-Type"] = /^\s*[[{]/.test(String(o.body)) ? "application/json" : "text/plain";
  return new Promise((resolve) => {
    const t0 = performance.now(), T = {}, at = () => Math.round((performance.now() - t0) * 10) / 10;
    const req = mod.request(u, { method, headers, rejectUnauthorized: !o.insecure, timeout, servername: net.isIP(u.hostname) ? undefined : u.hostname }, (res) => {
      T.firstByte = at(); const chunks = []; let size = 0;
      res.on("data", (d) => { size += d.length; if (size <= 2 * 1048576) chunks.push(d); });
      res.on("end", () => { T.total = at(); const b = Buffer.concat(chunks), sock = res.socket, peer = sock && sock.getPeerCertificate ? sock.getPeerCertificate() : null;
        let text = b.toString("utf8"), pretty = ""; if (/json/i.test(res.headers["content-type"] || "") || /^\s*[[{]/.test(text)) { try { pretty = JSON.stringify(JSON.parse(text), null, 2); } catch (e) {} }
        resolve({ ok: true, status: res.statusCode, statusText: res.statusMessage, httpVersion: res.httpVersion, headers: res.rawHeaders.reduce((a, v, i, l) => (i % 2 ? a : [...a, [v, l[i + 1]]]), []), size, truncated: size > 2 * 1048576, body: text.slice(0, 2 * 1048576), pretty,
          timings: T, remote: sock ? `${clean(sock.remoteAddress)}:${sock.remotePort}` : "", tls: sock && sock.getProtocol ? sock.getProtocol() : "", cert: peer && peer.subject ? { subject: peer.subject.CN || "", issuer: (peer.issuer && (peer.issuer.CN || peer.issuer.O)) || "", to: peer.valid_to } : null,
          redirect: res.headers.location || "" }); });
    });
    req.on("socket", (s) => { s.on("lookup", () => { T.dns = at(); }); s.on("connect", () => { T.connect = at(); }); s.on("secureConnect", () => { T.tls = at(); }); });
    req.on("timeout", () => { req.destroy(new Error(`No answer in ${timeout / 1000} s.`)); });
    req.on("error", (e) => resolve({ ok: false, message: /self.signed|unable to verify|certificate/i.test(e.message) ? `${e.message}. Tick "Ignore certificate errors" for a device's own certificate.` : e.code === "ECONNREFUSED" ? `${u.host} refused the connection.` : e.code === "ENOTFOUND" ? `${u.hostname} couldn't be found.` : e.message, timings: T }));
    if (body) req.write(body); req.end();
  });
}

// ======================================================================================================================
// iperf3 server
// ======================================================================================================================
const ip3 = { p: null, port: 0, wc: null };
function iperfStart(wc, o) {
  iperfStop(); const port = Math.max(1, Math.min(65535, +o.port || 5201)), bin = require("./nettools").iperfBin();
  return new Promise((resolve) => { let done = false, buf = "";
    const p = spawn(bin, ["-s", "-p", String(port), "--forceflush"], { windowsHide: true });
    const line = (l) => send(wc, "tk:iperf", { at: Date.now(), text: l });
    p.stdout.on("data", (d) => { buf += d; const ls = buf.split(/\r?\n/); buf = ls.pop(); for (const l of ls) if (l.trim()) { line(l); if (!done && /Server listening/i.test(l)) { done = true; ip3.p = p; ip3.port = port; ip3.wc = wc; resolve({ ok: true, port }); } } });
    p.stderr.on("data", (d) => { const t = String(d).trim(); if (t) line(t); if (!done && /error|unable|in use/i.test(t)) { done = true; resolve({ ok: false, message: /in use/i.test(t) ? `Port ${port} is already used (another iperf3 server?).` : t }); } });
    p.on("error", (e) => { if (!done) { done = true; resolve({ ok: false, code: e.code === "ENOENT" ? "noiperf" : "", message: e.code === "ENOENT" ? "iperf3 isn't on this computer. Get it free from iperf.fr, then choose it in the Wi-Fi speed test." : e.message }); } });
    p.on("close", (c) => { if (ip3.p === p) { ip3.p = null; send(wc, "tk:iperf", { at: Date.now(), text: `iperf3 server stopped (${c})`, end: true }); } if (!done) { done = true; resolve({ ok: false, message: `iperf3 stopped at once (code ${c}).` }); } });
    setTimeout(() => { if (!done) { done = true; ip3.p = p; ip3.port = port; ip3.wc = wc; resolve({ ok: true, port }); } }, 2500); });
}
function iperfStop() { if (ip3.p) { const p = ip3.p; ip3.p = null; try { p.kill(); } catch (e) {} } return { ok: true }; }

// ======================================================================================================================
// Flow collector: NetFlow v5 / v9, IPFIX (v10) and sFlow v5
// ======================================================================================================================
const PROTO = { 1: "ICMP", 6: "TCP", 17: "UDP", 47: "GRE", 50: "ESP", 58: "ICMPv6", 89: "OSPF", 112: "VRRP", 132: "SCTP" };
const APP = { 20: "FTP data", 21: "FTP", 22: "SSH", 23: "Telnet", 25: "SMTP", 53: "DNS", 67: "DHCP", 68: "DHCP", 69: "TFTP", 80: "HTTP", 110: "POP3", 123: "NTP", 137: "NetBIOS", 143: "IMAP", 161: "SNMP", 389: "LDAP", 443: "HTTPS", 445: "SMB", 465: "SMTPS", 514: "Syslog", 587: "SMTP", 636: "LDAPS", 993: "IMAPS", 1194: "OpenVPN", 1433: "SQL Server", 1812: "RADIUS", 3306: "MySQL", 3389: "RDP", 3478: "STUN/Teams", 5060: "SIP", 5061: "SIP TLS", 5201: "iperf3", 5353: "mDNS", 8080: "HTTP alt", 8443: "HTTPS alt", 51820: "WireGuard" };
const ip4 = (b, o) => `${b[o]}.${b[o + 1]}.${b[o + 2]}.${b[o + 3]}`;
const ip6 = (b, o) => { const p = []; for (let i = 0; i < 16; i += 2) p.push(b.readUInt16BE(o + i).toString(16)); return p.join(":").replace(/(^|:)0(:0)+(:|$)/, "::"); };
const uint = (b, o, l) => { let n = 0; for (let i = 0; i < l; i++) n = n * 256 + b[o + i]; return n; };
const templates = new Map();   // exporter|domain|template id -> [{ type, len, ent }]
// Turns one record's fields into a flow { src, dst, proto, sport, dport, bytes, pkts }.
function fromFields(b, off, fields) {
  const f = { bytes: 0, pkts: 0 }; let o = off;
  for (const fd of fields) { let len = fd.len;
    if (len === 65535) { len = b[o]; o++; if (len === 255) { len = b.readUInt16BE(o); o += 2; } }
    if (o + len > b.length) return null;
    if (!fd.ent) switch (fd.type) {
      case 1: case 85: f.bytes += uint(b, o, len); break; case 23: if (!f.bytes) f.bytes = uint(b, o, len); break;
      case 2: case 86: f.pkts += uint(b, o, len); break; case 24: if (!f.pkts) f.pkts = uint(b, o, len); break;
      case 4: f.proto = b[o]; break; case 7: f.sport = uint(b, o, len); break; case 11: f.dport = uint(b, o, len); break;
      case 8: if (len === 4) f.src = ip4(b, o); break; case 12: if (len === 4) f.dst = ip4(b, o); break;
      case 27: if (len === 16) f.src = ip6(b, o); break; case 28: if (len === 16) f.dst = ip6(b, o); break;
      case 10: f.inIf = uint(b, o, len); break; case 14: f.outIf = uint(b, o, len); break; }
    o += len; }
  return { flow: f.src && f.dst ? f : null, end: o };
}
function readTemplates(b, o, end, key, ipfix, optionsSet) {
  while (o + 4 <= end) {
    const tid = b.readUInt16BE(o), count = b.readUInt16BE(o + 2); let p = o + 4, scope = 0;
    if (optionsSet) { if (ipfix) { scope = b.readUInt16BE(p); p += 2; } else { const sl = b.readUInt16BE(o + 2), ol = b.readUInt16BE(o + 4); p = o + 6 + sl + ol; templates.set(`${key}|${tid}`, { opt: true }); o = p; continue; } }
    if (tid < 256 || !count) break;
    const fields = []; for (let i = 0; i < count && p + 4 <= end; i++) { let type = b.readUInt16BE(p), len = b.readUInt16BE(p + 2), ent = 0; p += 4; if (ipfix && type & 0x8000) { type &= 0x7fff; ent = b.readUInt32BE(p); p += 4; } fields.push({ type, len, ent }); }
    templates.set(`${key}|${tid}`, optionsSet ? { opt: true, fields } : { fields }); o = p;
  }
}
// One datagram → { version, flows: [...], exporter } (flows are what could be read; v9/IPFIX data needs its template first).
function parseFlowPacket(b, from) {
  if (b.length < 4) return null; const v = b.readUInt16BE(0), flows = [];
  if (v === 5) { const n = b.readUInt16BE(2), rate = b.length >= 24 ? (b.readUInt16BE(22) & 0x3fff) || 1 : 1;
    for (let i = 0; i < n && 24 + i * 48 + 48 <= b.length; i++) { const o = 24 + i * 48;
      flows.push({ src: ip4(b, o), dst: ip4(b, o + 4), inIf: b.readUInt16BE(o + 12), outIf: b.readUInt16BE(o + 14), pkts: b.readUInt32BE(o + 16) * rate, bytes: b.readUInt32BE(o + 20) * rate, sport: b.readUInt16BE(o + 32), dport: b.readUInt16BE(o + 34), proto: b[o + 38] }); }
    return { version: 5, flows }; }
  if (v === 9 || v === 10) { const ipfix = v === 10, hdr = ipfix ? 16 : 20, domain = ipfix ? b.readUInt32BE(12) : b.readUInt32BE(16), key = `${from}|${domain}`, total = ipfix ? Math.min(b.readUInt16BE(2), b.length) : b.length;
    let o = hdr, missing = 0;
    while (o + 4 <= total) { const id = b.readUInt16BE(o), len = b.readUInt16BE(o + 2); if (len < 4) break; const end = Math.min(o + len, total);
      if (id === (ipfix ? 2 : 0)) readTemplates(b, o + 4, end, key, ipfix, false);
      else if (id === (ipfix ? 3 : 1)) readTemplates(b, o + 4, end, key, ipfix, true);
      else if (id >= 256) { const t = templates.get(`${key}|${id}`); if (!t) missing++; else if (t.fields && !t.opt) { let p = o + 4; while (p < end) { const r = fromFields(b, p, t.fields); if (!r || r.end <= p) break; if (r.flow) flows.push(r.flow); p = r.end; if (end - p < 4) break; } } }
      o += len; }
    return { version: v, flows, missing }; }
  // sFlow v5: the version is a 32-bit 5 at the start.
  if (b.length >= 28 && b.readUInt32BE(0) === 5) return parseSflow(b);
  return null;
}
function parseSflow(b) {
  const flows = []; let o = 4; const at = b.readUInt32BE(o); o += 4; o += at === 2 ? 16 : 4; o += 12; const n = b.readUInt32BE(o); o += 4;
  for (let i = 0; i < n && o + 8 <= b.length; i++) {
    const fmt = b.readUInt32BE(o) & 0xfff, len = b.readUInt32BE(o + 4), s = o + 8, end = Math.min(s + len, b.length); o = end;
    if (fmt !== 1 && fmt !== 3) continue;   // flow samples (counter samples are skipped)
    let p = s + 4; p += fmt === 3 ? 8 : 4; const rate = b.readUInt32BE(p) || 1; p += 12; p += fmt === 3 ? 16 : 8; const nr = b.readUInt32BE(p); p += 4;
    for (let r = 0; r < nr && p + 8 <= end; r++) { const rf = b.readUInt32BE(p) & 0xfff, rl = b.readUInt32BE(p + 4), rs = p + 8; p = rs + rl;
      if (rf !== 1) continue; const proto = b.readUInt32BE(rs), frame = b.readUInt32BE(rs + 4), hl = b.readUInt32BE(rs + 12), h = b.slice(rs + 16, rs + 16 + hl);
      if (proto !== 1 || h.length < 34) continue; let e = 12, et = h.readUInt16BE(e); e += 2; while ((et === 0x8100 || et === 0x88a8) && h.length >= e + 4) { et = h.readUInt16BE(e + 2); e += 4; }
      const f = { bytes: frame * rate, pkts: rate };
      if (et === 0x0800 && h.length >= e + 20) { const ihl = (h[e] & 15) * 4; f.proto = h[e + 9]; f.src = ip4(h, e + 12); f.dst = ip4(h, e + 16); const l4 = e + ihl; if ((f.proto === 6 || f.proto === 17) && h.length >= l4 + 4) { f.sport = h.readUInt16BE(l4); f.dport = h.readUInt16BE(l4 + 2); } }
      else if (et === 0x86dd && h.length >= e + 40) { f.proto = h[e + 6]; f.src = ip6(h, e + 8); f.dst = ip6(h, e + 24); const l4 = e + 40; if ((f.proto === 6 || f.proto === 17) && h.length >= l4 + 4) { f.sport = h.readUInt16BE(l4); f.dport = h.readUInt16BE(l4 + 2); } }
      if (f.src) flows.push(f); } }
  return { version: "sflow", flows };
}
const appOf = (f) => { const lo = Math.min(f.sport || 99999, f.dport || 99999), p = APP[f.dport] ? f.dport : APP[f.sport] ? f.sport : lo < 1024 ? lo : null; return p ? `${APP[p] || "port"} ${p}/${PROTO[f.proto] || f.proto}` : PROTO[f.proto] || `proto ${f.proto}`; };
const fc = { sock: null, port: 0, wc: null, conv: new Map(), hosts: new Map(), apps: new Map(), exporters: new Map(), sec: [], bytes: 0, flows: 0, started: 0, timer: null };
function account(f, from) {
  const k = `${f.src}|${f.dst}|${f.proto}|${f.sport || 0}|${f.dport || 0}`, c = fc.conv.get(k) || { src: f.src, dst: f.dst, proto: f.proto, sport: f.sport || 0, dport: f.dport || 0, bytes: 0, pkts: 0, app: appOf(f) };
  c.bytes += f.bytes; c.pkts += f.pkts; fc.conv.set(k, c);
  for (const [h, dir] of [[f.src, "out"], [f.dst, "in"]]) { const x = fc.hosts.get(h) || { host: h, in: 0, out: 0 }; x[dir] += f.bytes; fc.hosts.set(h, x); }
  const app = appOf(f); fc.apps.set(app, (fc.apps.get(app) || 0) + f.bytes);
  const s = Math.floor(Date.now() / 1000), last = fc.sec[fc.sec.length - 1]; if (last && last.s === s) last.b += f.bytes; else { fc.sec.push({ s, b: f.bytes }); if (fc.sec.length > 600) fc.sec.shift(); }
  fc.bytes += f.bytes; fc.flows++;
  if (fc.conv.size > 50000) { const small = [...fc.conv].sort((a, b) => a[1].bytes - b[1].bytes).slice(0, 10000); for (const [kk] of small) fc.conv.delete(kk); }
}
function flowSummary(top = 25) {
  const now = Math.floor(Date.now() / 1000), w = fc.sec.filter((x) => x.s > now - 10 && x.s < now), bps = w.length ? w.reduce((a, x) => a + x.b, 0) * 8 / 10 : 0;
  return { running: !!fc.sock, port: fc.port, bytes: fc.bytes, flows: fc.flows, bps, since: fc.started, rate: fc.sec.slice(-120).map((x) => ({ s: x.s, bps: x.b * 8 })),
    conversations: [...fc.conv.values()].sort((a, b) => b.bytes - a.bytes).slice(0, top),
    talkers: [...fc.hosts.values()].map((h) => ({ ...h, total: h.in + h.out })).sort((a, b) => b.total - a.total).slice(0, top),
    apps: [...fc.apps].map(([app, bytes]) => ({ app, bytes })).sort((a, b) => b.bytes - a.bytes).slice(0, top),
    exporters: [...fc.exporters].map(([ip, x]) => ({ ip, ...x })) };
}
function flowStart(wc, o) {
  flowStop(); fc.wc = wc; const port = Math.max(1, Math.min(65535, +o.port || 2055));
  Object.assign(fc, { conv: new Map(), hosts: new Map(), apps: new Map(), exporters: new Map(), sec: [], bytes: 0, flows: 0, started: Date.now() });
  return new Promise((resolve) => { const s = dgram.createSocket("udp4");
    s.on("message", (m, r) => { const from = clean(r.address); let p = null; try { p = parseFlowPacket(m, from); } catch (e) { p = null; }
      const ex = fc.exporters.get(from) || { packets: 0, flows: 0, version: "", waiting: 0 }; ex.packets++; ex.last = Date.now();
      if (p) { ex.version = String(p.version); ex.flows += p.flows.length; ex.waiting = p.missing || 0; for (const f of p.flows) account(f, from); } else ex.version = "unknown"; fc.exporters.set(from, ex); });
    s.once("error", (e) => resolve({ ok: false, message: portErr(e, port) }));
    s.bind(port, () => { fc.sock = s; fc.port = port; fc.timer = setInterval(() => send(fc.wc, "tk:flow", flowSummary()), 2000); resolve({ ok: true, port }); }); });
}
function flowStop() { clearInterval(fc.timer); fc.timer = null; if (fc.sock) { try { fc.sock.close(); } catch (e) {} fc.sock = null; } return { ok: true }; }

function register(isApp) {
  const okFrom = (e) => isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL());
  const h = (ch, fn) => ipcMain.handle(ch, async (e, ...a) => { if (!okFrom(e)) return { ok: false, message: "not allowed" }; try { return await fn(e.sender, ...a); } catch (err) { return { ok: false, message: err.message }; } });
  h("tk:send", (wc, o) => sendPacket(o || {}));
  h("tk:listen", (wc, id, o) => listen(wc, String(id), o || {})); h("tk:unlisten", (wc, id) => unlisten(String(id)));
  h("tk:http", (wc, o) => httpTest(o || {}));
  h("tk:iperfStart", (wc, o) => iperfStart(wc, o || {})); h("tk:iperfStop", () => iperfStop()); h("tk:iperfStatus", () => ({ ok: true, running: !!ip3.p, port: ip3.port }));
  h("tk:flowStart", (wc, o) => flowStart(wc, o || {})); h("tk:flowStop", () => flowStop()); h("tk:flowSummary", (wc, o) => ({ ok: true, ...flowSummary(+((o || {}).top) || 25) }));
}
function closeFor(wc) { for (const [id, l] of lis) if (l.wc === wc) unlisten(id); if (ip3.wc === wc) iperfStop(); if (fc.wc === wc) flowStop(); }
const busy = () => [...[...lis.values()].map((l) => `Listener on ${l.info}`), ip3.p && "iperf3 server", fc.sock && "Flow collector"].filter(Boolean);
module.exports = { register, closeFor, busy, _test: { payload, view, sendPacket, listen, unlisten, httpTest, parseFlowPacket, parseSflow, flowStart, flowStop, flowSummary, account, fc, templates, appOf, iperfStart, iperfStop } };
