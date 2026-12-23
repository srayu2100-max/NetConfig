// Diagnostics and built-in servers, part two (owner, 20 Dec 2026: the market report's Must items 13 to 18, "build
// everything more advanced"). Everything here runs in the desktop app's main process, with Node's own modules and the
// ssh2 library NetConfig already ships; nothing to download.
//
//   MTR             a continuous path view like PingPlotter / WinMTR: the route is found with the computer's own
//                   traceroute, then every hop is pinged once a round; the page keeps the history (src/.../mtrStats.ts)
//   TLS grade       the protocols and cipher suites a server accepts, forward secrecy, HSTS, OCSP stapling, chain gaps,
//                   Certificate Transparency, graded with SSL Labs' rules as of March 2025 (no TLS 1.3 or no HSTS: A-)
//   File server     SFTP and SCP (ssh2 Server) plus HTTP and HTTPS (with a self-signed certificate made here) from one
//                   folder, for firmware too big for TFTP
//   Syslog extras   rules (regex, host, severity: highlight, alert, ignore), one file per device, forwarding, and
//                   TCP and TLS input next to the UDP server in nettools.js
//   Status page     the uptime monitor's checks as a web page other people on the network can open
//   Alerts          through the alert hub (electron/alerts.js) when it is there, else a desktop notification
const { ipcMain, app, Notification } = require("electron");
const { execFile, spawn } = require("child_process");
const crypto = require("crypto");
const dgram = require("dgram");
const dns = require("dns");
const fs = require("fs");
const http = require("http");
const https = require("https");
const net = require("net");
const os = require("os");
const path = require("path");
const tls = require("tls");

const WIN = process.platform === "win32", MAC = process.platform === "darwin";
const send = (wc, ch, ...a) => { if (wc && !wc.isDestroyed()) wc.send(ch, ...a); };
const isIp = (s) => net.isIP(String(s || "")) !== 0;
const isHost = (s) => /^[\w.:-]{1,253}$/.test(String(s || "")) && !/^[.-]/.test(String(s));
const jobs = new Map();
const dataDir = () => { try { return app.getPath("userData"); } catch (e) { return os.tmpdir(); } };

// ---------- alerts: the hub when it is there (scheduler and alerts thread), else a desktop notification ----------
let hubMod;
const hub = () => { if (hubMod === undefined) { try { hubMod = require("./alerts"); } catch (e) { hubMod = null; } } return hubMod; };
const lastSent = new Map();
async function notify(o) {
  const h = hub();
  if (h && typeof h.notify === "function") { try { return await h.notify(o); } catch (e) { /* fall back below */ } }
  const key = o.key || `${o.source}:${o.title}`, every = (o.repeatMinutes == null ? 30 : +o.repeatMinutes) * 60000;
  if (lastSent.has(key) && Date.now() - lastSent.get(key) < every) return { ok: true, sent: [], skipped: "repeat" };
  lastSent.set(key, Date.now());
  try { if (Notification && Notification.isSupported()) new Notification({ title: o.title, body: o.body || "" }).show(); } catch (e) {}
  return { ok: true, sent: ["desktop"] };
}

// ======================================================================================================================
// MTR
// ======================================================================================================================
const runCmd = (cmd, args, ms = 15000) => new Promise((r) => execFile(cmd, args, { timeout: ms, windowsHide: true, maxBuffer: 8e6 }, (e, out, err) => r({ e, out: String(out || ""), err: String(err || "") })));
const pingArgs = (host, ms, v6) => WIN ? ["-n", "1", "-w", String(ms), ...(v6 ? ["-6"] : []), host] : MAC ? ["-c", "1", "-W", String(ms), host] : ["-c", "1", "-W", String(Math.max(1, Math.round(ms / 1000))), host];
const pingTimeOf = (out) => { const m = String(out).match(/(?:time|temps|zeit|tiempo|tempo)[=<]\s*([\d.,]+)\s*ms/i) || String(out).match(/[=<]\s*([\d.,]+)\s*ms/i); return m ? +m[1].replace(",", ".") : null; };
async function pingOnce(host, ms = 1000) {
  const v6 = net.isIPv6(host), cmd = v6 && !WIN ? (MAC ? "ping6" : "ping") : "ping", args = pingArgs(host, ms, v6);
  if (v6 && !WIN && !MAC) args.unshift("-6");
  const r = await runCmd(cmd, args, ms + 1500), t = pingTimeOf(r.out);
  return t != null && /ttl[=\s]|hlim|bytes from/i.test(r.out) ? t : null;   // the time the computer's own ping measured
}
// One line of tracert / traceroute -n → { n, ip } (ip "" for a hop that didn't answer).
function parseHop(line) {
  const m = String(line).match(/^\s*(\d{1,2})\s+(.*)$/); if (!m) return null;
  const rest = m[2]; if (/^\s*$/.test(rest)) return null;
  const ips = rest.match(/(?:\d{1,3}\.){3}\d{1,3}|[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}/gi) || [];
  const ip = ips.filter((x) => isIp(x)).pop() || "";
  if (!ip && !/\*/.test(rest) && !/timed out|zeit|délai/i.test(rest)) return null;
  return { n: +m[1], ip };
}
function parseRoute(text) { const hops = []; for (const l of String(text).split(/\r?\n/)) { const h = parseHop(l); if (h && h.n >= 1 && h.n <= 64 && !hops.some((x) => x.n === h.n)) hops.push(h); } return hops.sort((a, b) => a.n - b.n); }
async function discover(host, maxHops) {
  const r = WIN ? await runCmd("tracert", ["-d", "-w", "800", "-h", String(maxHops), host], maxHops * 3000 + 5000)
    : await runCmd(MAC ? "/usr/sbin/traceroute" : "traceroute", ["-n", "-w", "1", "-q", "1", "-m", String(maxHops), host], maxHops * 2000 + 5000);
  const text = r.out || r.err;
  if (r.e && r.e.code === "ENOENT") return { ok: false, message: "This computer has no traceroute. Linux: sudo apt install traceroute." };
  return { ok: true, hops: parseRoute(text) };
}
async function mtr(wc, id, o) {
  const host = String(o.host || "").trim(); if (!isHost(host)) return { ok: false, message: "Type an address or a name, like 1.1.1.1 or portal.hotel.com." };
  let dest = host; if (!isIp(host)) { try { dest = (await dns.promises.lookup(host)).address; } catch (e) { return { ok: false, message: `${host} couldn't be found.` }; } }
  const every = Math.max(500, Math.min(60000, +o.every || 1000)), maxHops = Math.max(1, Math.min(30, +o.maxHops || 30)), timeout = Math.max(300, Math.min(3000, +o.timeout || 1000));
  let stopped = false; jobs.set(id, { stop: () => { stopped = true; } });
  (async () => {
    let route = await discover(dest, maxHops);
    if (!route.ok) { send(wc, "diag:mtr", id, { kind: "error", message: route.message }); send(wc, "diag:mtr", id, { kind: "end" }); jobs.delete(id); return; }
    const fix = (hops) => { const h = hops.slice(); const last = h[h.length - 1]; if (!last || last.ip !== dest) h.push({ n: (last ? last.n : 0) + 1, ip: dest }); return h; };
    let hops = fix(route.hops); const names = {};
    const sendRoute = () => send(wc, "diag:mtr", id, { kind: "route", dest, hops: hops.map((h) => ({ ...h, name: names[h.ip] || "" })) });
    sendRoute();
    for (const h of hops) if (h.ip) dns.promises.reverse(h.ip).then((n) => { if (n && n[0]) { names[h.ip] = n[0]; sendRoute(); } }).catch(() => {});
    let round = 0;
    while (!stopped) {
      const t0 = Date.now(); round++;
      const res = await Promise.all(hops.map(async (h) => ({ n: h.n, ip: h.ip, ms: h.ip ? await pingOnce(h.ip, timeout) : null })));
      if (stopped) break;
      send(wc, "diag:mtr", id, { kind: "round", round, at: t0, hops: res });
      // The route can change (a link fails over): look again every 60 rounds.
      if (round % 60 === 0) { const r2 = await discover(dest, maxHops); if (r2.ok) { const nh = fix(r2.hops); if (nh.map((x) => x.ip).join() !== hops.map((x) => x.ip).join()) { hops = nh; sendRoute(); send(wc, "diag:mtr", id, { kind: "change", at: Date.now() }); } } }
      const wait = every - (Date.now() - t0); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    }
    send(wc, "diag:mtr", id, { kind: "end" }); jobs.delete(id);
  })();
  return { ok: true, dest };
}

// ======================================================================================================================
// TLS grade
// ======================================================================================================================
const PROTOS = ["TLSv1", "TLSv1.1", "TLSv1.2", "TLSv1.3"];
// TLS 1.2 and older cipher suites tried one at a time (OpenSSL names). Those this build of Node can't offer are skipped.
const SUITES12 = ["ECDHE-ECDSA-AES128-GCM-SHA256", "ECDHE-RSA-AES128-GCM-SHA256", "ECDHE-ECDSA-AES256-GCM-SHA384", "ECDHE-RSA-AES256-GCM-SHA384", "ECDHE-ECDSA-CHACHA20-POLY1305", "ECDHE-RSA-CHACHA20-POLY1305",
  "DHE-RSA-AES128-GCM-SHA256", "DHE-RSA-AES256-GCM-SHA384", "ECDHE-ECDSA-AES128-SHA256", "ECDHE-RSA-AES128-SHA256", "ECDHE-ECDSA-AES256-SHA384", "ECDHE-RSA-AES256-SHA384", "ECDHE-ECDSA-AES128-SHA", "ECDHE-RSA-AES128-SHA",
  "ECDHE-ECDSA-AES256-SHA", "ECDHE-RSA-AES256-SHA", "DHE-RSA-AES128-SHA256", "DHE-RSA-AES256-SHA256", "DHE-RSA-AES128-SHA", "DHE-RSA-AES256-SHA",
  "AES128-GCM-SHA256", "AES256-GCM-SHA384", "AES128-SHA256", "AES256-SHA256", "AES128-SHA", "AES256-SHA", "DES-CBC3-SHA", "ECDHE-RSA-DES-CBC3-SHA", "RC4-SHA", "RC4-MD5"];
const SUITES13 = ["TLS_AES_128_GCM_SHA256", "TLS_AES_256_GCM_SHA384", "TLS_CHACHA20_POLY1305_SHA256"];
const cipherInfo = (name) => { const n = String(name); return {
  fs: /^(ECDHE|DHE|EDH)-|^TLS_/.test(n), aead: /GCM|CHACHA20|CCM|^TLS_/.test(n), weak: /RC4|DES-CBC3|3DES|NULL|EXP|anon|MD5|ADH|AECDH/i.test(n), insecure: /RC4|NULL|EXP|anon|ADH|AECDH|MD5/i.test(n), cbc: !/GCM|CHACHA20|CCM|^TLS_|RC4/.test(n) }; };
function tryTls(host, port, opts, ms = 6000) {
  return new Promise((resolve) => {
    let s, done = false; const fin = (r) => { if (done) return; done = true; clearTimeout(t); try { s && s.destroy(); } catch (e) {} resolve(r); };
    const t = setTimeout(() => fin({ ok: false, why: "timeout" }), ms);
    try { s = tls.connect({ host, port, servername: isIp(host) ? undefined : host, rejectUnauthorized: false, ...opts }, () => fin({ ok: true, s, protocol: s.getProtocol(), cipher: (s.getCipher() || {}).name || "" })); }
    catch (e) { return fin({ ok: false, why: "local", message: e.message }); }   // this build can't offer it
    s.on("error", (e) => fin({ ok: false, why: /no cipher|no ciphers|unsupported protocol|NO_SUPPORTED_VERSIONS|no protocols/i.test(e.message) && !/alert/i.test(e.message) ? "local?" : "refused", message: e.message }));
  });
}
const CT_OID = Buffer.from([0x06, 0x0a, 0x2b, 0x06, 0x01, 0x04, 0x01, 0xd6, 0x79, 0x02, 0x04, 0x02]);   // 1.3.6.1.4.1.11129.2.4.2 SCT list
const MUST_STAPLE = Buffer.from([0x06, 0x08, 0x2b, 0x06, 0x01, 0x05, 0x05, 0x07, 0x01, 0x18]);             // 1.3.6.1.5.5.7.1.24 TLS feature
function hsts(host, port) {
  return new Promise((resolve) => {
    const req = https.request({ host, port, path: "/", method: "GET", servername: isIp(host) ? undefined : host, rejectUnauthorized: false, timeout: 7000, headers: { "User-Agent": "NetConfig TLS check" } }, (res) => {
      const h = res.headers["strict-transport-security"]; res.resume();
      if (!h) return resolve({ on: false, status: res.statusCode, redirect: res.headers.location || "" });
      const age = +((String(h).match(/max-age\s*=\s*"?(\d+)/i) || [])[1] || 0);
      resolve({ on: age > 0, header: String(h), maxAge: age, sub: /includesubdomains/i.test(h), preload: /preload/i.test(h), status: res.statusCode });
    });
    req.on("timeout", () => { req.destroy(); resolve({ on: false, error: "no HTTP answer" }); }); req.on("error", (e) => resolve({ on: false, error: e.code || e.message })); req.end();
  });
}
// SSL Labs' rules, as published (SSL Server Rating Guide, the 2018 forward secrecy / AEAD update and the March 2025
// change: no TLS 1.3 caps the grade at A-, no or invalid HSTS takes A to A-). Returns { grade, caps: [why], warnings }.
function gradeTls(r) {
  const caps = [], warn = [], order = ["A+", "A", "A-", "B", "C", "D", "E", "F"];
  let g = "A"; const cap = (to, why) => { caps.push({ to, why }); if (order.indexOf(to) > order.indexOf(g)) g = to; };
  const p = r.protocols || {}, ciphers = r.ciphers || [];
  if (r.expired) return { grade: "T", caps: [{ to: "T", why: "The certificate has expired." }], warnings: warn };
  if (r.selfSigned || r.untrusted) return { grade: "T", caps: [{ to: "T", why: r.selfSigned ? "The certificate is self-signed, so no browser trusts it." : `The certificate isn't trusted: ${r.why || "unknown issuer"}.` }], warnings: warn };
  if (r.mismatch) return { grade: "M", caps: [{ to: "M", why: `The certificate doesn't cover ${r.host}.` }], warnings: warn };
  if (!p["TLSv1.2"] && !p["TLSv1.3"]) cap("F", "Neither TLS 1.2 nor TLS 1.3 is offered.");
  if (r.keyBits && r.keyType === "RSA") { if (r.keyBits < 1024) cap("F", `The RSA key is only ${r.keyBits} bits.`); else if (r.keyBits < 2048) cap("B", `The RSA key is ${r.keyBits} bits (2048 is the minimum).`); }
  if (ciphers.some((c) => cipherInfo(c).insecure)) cap(ciphers.some((c) => /NULL|EXP|anon|ADH|AECDH/i.test(c)) ? "F" : "C", `Insecure cipher suites are accepted: ${ciphers.filter((c) => cipherInfo(c).insecure).join(", ")}.`);
  if (ciphers.some((c) => /DES-CBC3|3DES/.test(c))) cap("C", "3DES (Sweet32) is accepted.");
  if (p.TLSv1 || p["TLSv1.1"]) cap(p["TLSv1.3"] ? "B" : "C", `Old protocols are on: ${[p.TLSv1 && "TLS 1.0", p["TLSv1.1"] && "TLS 1.1"].filter(Boolean).join(" and ")}.`);
  if (ciphers.length && !ciphers.some((c) => cipherInfo(c).fs)) cap("B", "No cipher suite gives forward secrecy (ECDHE or DHE).");
  if (ciphers.length && !ciphers.some((c) => cipherInfo(c).aead)) cap("B", "No AEAD cipher suite (AES-GCM or ChaCha20) is accepted.");
  if (r.chainIncomplete) cap("B", "The server doesn't send the intermediate certificate (incomplete chain).");
  if (!p["TLSv1.3"]) cap("A-", "TLS 1.3 isn't offered (SSL Labs caps the grade at A- since March 2025).");
  if (!r.hsts || !r.hsts.on) cap("A-", "HSTS (Strict-Transport-Security) isn't sent.");
  if (ciphers.some((c) => !cipherInfo(c).fs)) warn.push("Some accepted cipher suites have no forward secrecy (plain RSA key exchange).");
  if (ciphers.some((c) => cipherInfo(c).cbc && !cipherInfo(c).weak)) warn.push("CBC cipher suites are still accepted (SSL Labs calls these weak).");
  if (!r.ocspStapled) warn.push("OCSP stapling is off: browsers must ask the CA if the certificate is revoked.");
  if (r.ct === false) warn.push("No Certificate Transparency (SCT) in the certificate.");
  if (r.days != null && r.days < 30) warn.push(`The certificate expires in ${r.days} day${r.days === 1 ? "" : "s"}.`);
  if (r.hsts && r.hsts.on && r.hsts.maxAge < 15552000) warn.push(`HSTS max-age is ${Math.round(r.hsts.maxAge / 86400)} days; A+ needs at least 180.`);
  if (g === "A" && p["TLSv1.3"] && r.hsts && r.hsts.on && r.hsts.maxAge >= 15552000 && !warn.some((w) => /no forward secrecy|expires/.test(w))) g = "A+";
  return { grade: g, caps, warnings: warn };
}
function splitTarget(q, dflt = 443) {
  let h = String(q || "").trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, ""), port = dflt;
  const b = h.match(/^\[([^\]]+)\](?::(\d+))?$/); if (b) return { host: b[1], port: b[2] ? +b[2] : dflt };
  const m = h.match(/^([^:]+):(\d+)$/); if (m) { h = m[1]; port = +m[2]; }
  return { host: h, port };
}
async function tlsGrade(wc, id, o) {
  const { host, port } = splitTarget(o.host, +o.port || 443);
  if (!host || !isHost(host)) return { ok: false, message: "Type a site or a device, like example.com or 10.0.0.1:8443." };
  const step = (text) => send(wc, "diag:tls", id, { text });
  step("Connecting…");
  const base = await new Promise((resolve) => {
    let ocsp = null, s; const t = setTimeout(() => { try { s.destroy(); } catch (e) {} resolve({ ok: false, message: `${host}:${port} didn't answer in 8 seconds.` }); }, 8000);
    s = tls.connect({ host, port, servername: isIp(host) ? undefined : host, rejectUnauthorized: false, requestOCSP: true }, () => {
      clearTimeout(t); const c = s.getPeerCertificate(true);
      if (!c || !c.subject) { s.destroy(); return resolve({ ok: false, message: "The server sent no certificate." }); }
      setTimeout(() => { s.destroy(); resolve({ ok: true, c, authorized: s.authorized, why: String(s.authorizationError || ""), protocol: s.getProtocol(), cipher: (s.getCipher() || {}).name || "", ocsp, ephemeral: s.getEphemeralKeyInfo ? s.getEphemeralKeyInfo() : null }); }, 150);
    });
    s.on("OCSPResponse", (r) => { ocsp = r && r.length ? r.length : null; });
    s.on("error", (e) => { clearTimeout(t); resolve({ ok: false, message: e.code === "ECONNREFUSED" ? `${host}:${port} refused the connection.` : e.code === "ENOTFOUND" ? `${host} couldn't be found.` : /wrong version|packet length/i.test(e.message) ? `${host}:${port} answered, but not with TLS.` : e.message }); });
  });
  if (!base.ok) return base;
  const c = base.c, days = Math.floor((new Date(c.valid_to).getTime() - Date.now()) / 86400000);
  const chain = []; { let x = c; const seen = new Set(); while (x && x.subject && !seen.has(x.fingerprint256)) { seen.add(x.fingerprint256); chain.push({ subject: x.subject.CN || x.subject.O || "", issuer: x.issuer.CN || x.issuer.O || "", to: x.valid_to }); if (x.issuerCertificate === x) break; x = x.issuerCertificate; } }
  const mismatch = isIp(host) ? !String(c.subjectaltname || "").includes(host) && c.subject.CN !== host : !!tls.checkServerIdentity(host, c);
  const selfSigned = chain.length === 1 && JSON.stringify(c.subject) === JSON.stringify(c.issuer);
  const chainIncomplete = /UNABLE_TO_GET_ISSUER_CERT|UNABLE_TO_VERIFY_LEAF_SIGNATURE/.test(base.why);
  const raw = c.raw || Buffer.alloc(0), ct = raw.includes(CT_OID), mustStaple = raw.includes(MUST_STAPLE);
  step("Trying TLS 1.0, 1.1, 1.2 and 1.3…");
  const protocols = {}, local = [];
  for (const v of PROTOS) {
    const r = await tryTls(host, port, { minVersion: v, maxVersion: v, ...(v === "TLSv1" || v === "TLSv1.1" ? { ciphers: "ALL:@SECLEVEL=0" } : {}) });
    const r2 = !r.ok && r.why === "local" && (v === "TLSv1" || v === "TLSv1.1") ? await tryTls(host, port, { minVersion: v, maxVersion: v }) : r;
    protocols[v] = r2.ok && r2.protocol === v; if (r2.why === "local") local.push(v);
  }
  step("Trying each cipher suite…");
  const ciphers = [], notTested = [];
  if (protocols["TLSv1.3"]) for (const cs of SUITES13) { const r = await tryTls(host, port, { minVersion: "TLSv1.3", maxVersion: "TLSv1.3", ciphersuites: cs, ciphers: cs }); if (r.ok) ciphers.push(r.cipher || cs); }
  const v12 = protocols["TLSv1.2"] ? "TLSv1.2" : protocols["TLSv1.1"] ? "TLSv1.1" : protocols.TLSv1 ? "TLSv1" : "";
  if (v12) {
    const list = SUITES12.slice(); let i = 0;
    await Promise.all(Array.from({ length: 4 }, async () => { while (i < list.length) { const cs = list[i++];
      const r = await tryTls(host, port, { minVersion: "TLSv1", maxVersion: v12, ciphers: /RC4|DES|MD5/.test(cs) ? `${cs}:@SECLEVEL=0` : cs });
      if (r.ok) { if (!ciphers.includes(r.cipher)) ciphers.push(r.cipher || cs); } else if (r.why === "local") notTested.push(cs); } }));
  }
  step("Reading HSTS…");
  const hs = await hsts(host, port);
  const keyType = c.asn1Curve || c.nistCurve ? "EC" : c.bits ? "RSA" : "", res = {
    host, port, protocol: base.protocol, cipher: base.cipher, subject: c.subject.CN || "", issuer: c.issuer.CN || c.issuer.O || "", to: c.valid_to, days, expired: days < 0,
    untrusted: !base.authorized && !chainIncomplete && !selfSigned, why: base.why, selfSigned, mismatch, chainIncomplete, chain, keyType, keyBits: c.bits || null, curve: c.asn1Curve || c.nistCurve || "",
    ct, mustStaple, ocspStapled: !!base.ocsp, protocols, ciphers, notTested, localLimits: local, hsts: hs, ephemeral: base.ephemeral, names: String(c.subjectaltname || "").split(/,\s*/).map((v) => v.replace(/^(DNS|IP Address):/, "")).filter(Boolean),
  };
  return { ok: true, ...res, ...gradeTls(res) };
}

// ======================================================================================================================
// A self-signed certificate made here (HTTPS file server and TLS syslog), with Node's crypto and a little DER.
// ======================================================================================================================
const der = (tag, body) => { const n = body.length; const len = n < 128 ? [n] : n < 256 ? [0x81, n] : n < 65536 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255]; return Buffer.concat([Buffer.from([tag, ...len]), body]); };
const seq = (...x) => der(0x30, Buffer.concat(x)), set = (...x) => der(0x31, Buffer.concat(x));
const oid = (s) => { const p = s.split(".").map(Number), out = [40 * p[0] + p[1]]; for (const n of p.slice(2)) { const b = [n & 127]; let x = Math.floor(n / 128); while (x > 0) { b.unshift((x & 127) | 128); x = Math.floor(x / 128); } out.push(...b); } return der(0x06, Buffer.from(out)); };
const utc = (d) => der(0x17, Buffer.from(d.toISOString().replace(/[-:T]/g, "").slice(2, 14) + "Z"));
const name = (cn) => seq(set(seq(oid("2.5.4.3"), der(0x0c, Buffer.from(cn)))), set(seq(oid("2.5.4.10"), der(0x0c, Buffer.from("NetConfig")))));
function selfSigned(cn, names = [], keyPem = null) {
  const key = keyPem ? crypto.createPrivateKey(keyPem) : crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
  const spki = crypto.createPublicKey(key).export({ type: "spki", format: "der" });
  const alg = seq(oid("1.2.840.113549.1.1.11"), Buffer.from([0x05, 0x00]));
  const san = Buffer.concat([...new Set([cn, ...names])].filter(Boolean).map((n) => isIp(n) && net.isIPv4(n) ? der(0x87, Buffer.from(n.split(".").map(Number))) : der(0x82, Buffer.from(n))));
  const ext = der(0xa3, seq(seq(oid("2.5.29.17"), der(0x04, seq(san))), seq(oid("2.5.29.19"), der(0x04, seq()))));
  const now = new Date(Date.now() - 86400000), until = new Date(Date.now() + 825 * 86400000), serial = crypto.randomBytes(12); serial[0] &= 0x7f;
  const tbs = seq(der(0xa0, der(0x02, Buffer.from([2]))), der(0x02, serial), alg, name(cn), seq(utc(now), utc(until)), name(cn), spki, ext);
  const sig = crypto.sign("sha256", tbs, key), cert = seq(tbs, alg, der(0x03, Buffer.concat([Buffer.from([0]), sig])));
  const pem = `-----BEGIN CERTIFICATE-----\n${cert.toString("base64").match(/.{1,64}/g).join("\n")}\n-----END CERTIFICATE-----\n`;
  return { cert: pem, key: key.export({ type: "pkcs1", format: "pem" }), sha256: crypto.createHash("sha256").update(cert).digest("hex").match(/../g).join(":").toUpperCase() };
}
// One RSA key for this computer, kept in the app's data folder: the SSH host key and the HTTPS / TLS certificate key.
let keyCache = null;
function localKey() {
  if (keyCache) return keyCache; const f = path.join(dataDir(), "netconfig-server-key.pem");
  try { keyCache = fs.readFileSync(f, "utf8"); if (/BEGIN RSA PRIVATE KEY/.test(keyCache)) return keyCache; } catch (e) {}
  keyCache = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs1", format: "pem" });
  try { fs.writeFileSync(f, keyCache, { mode: 0o600 }); } catch (e) {}
  return keyCache;
}
const myAddresses = () => Object.values(os.networkInterfaces()).flat().filter((a) => a && !a.internal && (a.family === "IPv4" || a.family === 4)).map((a) => a.address);
let certCache = null;
const localCert = () => certCache || (certCache = selfSigned(os.hostname() || "netconfig.local", ["localhost", "127.0.0.1", ...myAddresses()], localKey()));

// ======================================================================================================================
// File server: SFTP and SCP (ssh2) plus HTTP and HTTPS, from one folder
// ======================================================================================================================
const fsrv = { root: "", user: "", pass: "", readOnly: false, ssh: null, http: null, https: null, wc: null, sshPort: 0, httpPort: 0, httpsPort: 0, active: 0, sent: 0, recv: 0 };
const flog = (o) => send(fsrv.wc, "diag:fs", { at: Date.now(), ...o });
// A path the client asked for, kept inside the folder.
function inRoot(p) {
  const rel = String(p || "/").replace(/\\/g, "/"), full = path.resolve(fsrv.root, "." + path.posix.normalize("/" + rel));
  return full === fsrv.root || full.startsWith(fsrv.root + path.sep) ? full : null;
}
const fmtBytes = (n) => n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n >= 1e3 ? `${(n / 1e3).toFixed(1)} KB` : `${n} B`;
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
function sshFingerprint(pem) {
  try { const { utils } = require("ssh2"); const k = utils.parseKey(pem); const pub = (Array.isArray(k) ? k[0] : k).getPublicSSH(); return "SHA256:" + crypto.createHash("sha256").update(pub).digest("base64").replace(/=+$/, ""); } catch (e) { return ""; }
}
function startSsh(port, address) {
  const { Server, utils } = require("ssh2"); const { STATUS_CODE: SC, OPEN_MODE: OM } = utils.sftp;
  return new Promise((resolve) => {
    const srv = new Server({ ...(require("./fips").on() ? { algorithms: { ...require("./fips").SSH, serverHostKey: undefined } } : {}), hostKeys: [localKey()], ident: "NetConfig_FileServer" }, (client, info) => {
      const from = info && info.ip ? info.ip : "?";
      client.on("authentication", (ctx) => {
        if (ctx.method === "password" && safeEq(ctx.username, fsrv.user) && safeEq(ctx.password, fsrv.pass)) { flog({ proto: "ssh", from, text: `${ctx.username} signed in` }); return ctx.accept(); }
        if (ctx.method === "password") flog({ proto: "ssh", from, text: `wrong user name or password (${ctx.username})`, level: "warn" });
        ctx.reject(["password"]);
      });
      client.on("error", () => {});
      client.on("ready", () => client.on("session", (accept) => { const session = accept();
        session.on("sftp", (acc) => sftpSession(acc(), from, SC, OM));
        session.on("exec", (acc, rej, i) => { const m = String(i.command || "").match(/^scp\s+((?:-[a-zA-Z]+\s+)*)(.+)$/); if (!m) { const ch = acc(); ch.stderr.write("Only scp and sftp work on this server.\n"); ch.exit(1); ch.end(); return; }
          const flags = m[1], target = m[2].trim().replace(/^['"]|['"]$/g, ""), ch = acc();
          if (/-t/.test(flags)) scpReceive(ch, target, from, /-d/.test(flags)); else if (/-f/.test(flags)) scpSend(ch, target, from); else { ch.stderr.write("scp: -t or -f needed\n"); ch.exit(1); ch.end(); } });
      }));
    });
    srv.on("error", (e) => resolve({ ok: false, message: portErr(e, port) }));
    srv.listen(port, address || "0.0.0.0", () => { srv.removeAllListeners("error"); srv.on("error", () => {}); resolve({ ok: true, srv }); });
  });
}
function sftpSession(sftp, from, SC, OM) {
  const handles = new Map(); let hn = 0; const H = (o) => { const b = Buffer.alloc(4); b.writeUInt32BE(++hn); handles.set(hn, o); return b; }, get = (b) => b && b.length === 4 ? handles.get(b.readUInt32BE(0)) : null;
  const attrs = (st) => ({ mode: st.mode, uid: 0, gid: 0, size: st.size, atime: Math.floor(st.atimeMs / 1000), mtime: Math.floor(st.mtimeMs / 1000) });
  const longname = (n, st) => `${st.isDirectory() ? "d" : "-"}rw-r--r--    1 netconfig netconfig ${String(st.size).padStart(12)} ${new Date(st.mtimeMs).toUTCString().slice(5, 16)} ${n}`;
  const deny = (req) => sftp.status(req, SC.PERMISSION_DENIED);
  sftp.on("REALPATH", (req, p) => { const full = inRoot(p); if (!full) return deny(req); const rel = "/" + path.relative(fsrv.root, full).split(path.sep).join("/"); sftp.name(req, [{ filename: rel.replace(/\/+$/, "") || "/", longname: rel, attrs: {} }]); });
  const statH = (req, p) => { const full = inRoot(p); if (!full) return deny(req); fs.stat(full, (e, st) => e ? sftp.status(req, SC.NO_SUCH_FILE) : sftp.attrs(req, attrs(st))); };
  sftp.on("STAT", statH); sftp.on("LSTAT", statH);
  sftp.on("FSTAT", (req, h) => { const o = get(h); if (!o || o.fd == null) return sftp.status(req, SC.FAILURE); fs.fstat(o.fd, (e, st) => e ? sftp.status(req, SC.FAILURE) : sftp.attrs(req, attrs(st))); });
  sftp.on("OPEN", (req, p, flags) => { const full = inRoot(p); if (!full) return deny(req); const write = !!(flags & (OM.WRITE | OM.APPEND | OM.CREAT | OM.TRUNC));
    if (write && fsrv.readOnly) return deny(req);
    const f = flags & OM.APPEND ? "a" : write ? (flags & OM.READ ? "w+" : (flags & OM.TRUNC || flags & OM.CREAT ? "w" : "r+")) : "r";
    fs.open(full, f, (e, fd) => { if (e) return sftp.status(req, e.code === "ENOENT" ? SC.NO_SUCH_FILE : SC.FAILURE); fsrv.active++; flog({ proto: "sftp", from, text: `${write ? "receiving" : "sending"} ${path.basename(full)}` }); sftp.handle(req, H({ fd, full, write, bytes: 0, t0: Date.now() })); }); });
  sftp.on("READ", (req, h, off, len) => { const o = get(h); if (!o || o.fd == null) return sftp.status(req, SC.FAILURE); const b = Buffer.alloc(Math.min(len, 262144));
    fs.read(o.fd, b, 0, b.length, off, (e, n) => { if (e) return sftp.status(req, SC.FAILURE); if (!n) return sftp.status(req, SC.EOF); o.bytes += n; fsrv.sent += n; sftp.data(req, b.slice(0, n)); }); });
  sftp.on("WRITE", (req, h, off, data) => { const o = get(h); if (!o || o.fd == null || fsrv.readOnly) return sftp.status(req, SC.FAILURE); fs.write(o.fd, data, 0, data.length, off, (e) => { if (!e) { o.bytes += data.length; fsrv.recv += data.length; } sftp.status(req, e ? SC.FAILURE : SC.OK); }); });
  sftp.on("CLOSE", (req, h) => { const o = get(h); if (!o) return sftp.status(req, SC.FAILURE); handles.delete(h.readUInt32BE(0));
    if (o.fd != null) { fs.close(o.fd, () => {}); fsrv.active = Math.max(0, fsrv.active - 1); flog({ proto: "sftp", from, text: `${o.write ? "received" : "sent"} ${path.basename(o.full)} (${fmtBytes(o.bytes)}, ${((Date.now() - o.t0) / 1000).toFixed(1)} s)`, done: true }); }
    sftp.status(req, SC.OK); });
  sftp.on("OPENDIR", (req, p) => { const full = inRoot(p); if (!full) return deny(req); fs.readdir(full, { withFileTypes: true }, (e, list) => e ? sftp.status(req, SC.NO_SUCH_FILE) : sftp.handle(req, H({ dir: full, list, done: false }))); });
  sftp.on("READDIR", (req, h) => { const o = get(h); if (!o || !o.list) return sftp.status(req, SC.FAILURE); if (o.done) return sftp.status(req, SC.EOF); o.done = true;
    const names = o.list.map((d) => { try { const st = fs.statSync(path.join(o.dir, d.name)); return { filename: d.name, longname: longname(d.name, st), attrs: attrs(st) }; } catch (e) { return null; } }).filter(Boolean);
    names.length ? sftp.name(req, names) : sftp.status(req, SC.EOF); });
  const writeOp = (fn) => (req, ...a) => { if (fsrv.readOnly) return deny(req); const fulls = a.slice(0, fn.length - 1).map(inRoot); if (fulls.some((x) => !x)) return deny(req); fn(...fulls, (e) => sftp.status(req, e ? SC.FAILURE : SC.OK)); };
  sftp.on("REMOVE", writeOp((p, cb) => { flog({ proto: "sftp", from, text: `deleted ${path.basename(p)}` }); fs.unlink(p, cb); }));
  sftp.on("RMDIR", writeOp((p, cb) => fs.rmdir(p, cb)));
  sftp.on("MKDIR", writeOp((p, cb) => fs.mkdir(p, cb)));
  sftp.on("RENAME", writeOp((a, b, cb) => fs.rename(a, b, cb)));
  sftp.on("SETSTAT", (req) => sftp.status(req, SC.OK)); sftp.on("FSETSTAT", (req) => sftp.status(req, SC.OK));
  sftp.on("end", () => { for (const [, o] of handles) if (o.fd != null) { try { fs.closeSync(o.fd); } catch (e) {} fsrv.active = Math.max(0, fsrv.active - 1); } handles.clear(); });
}
// SCP, one file each way: "scp -t <target>" (the device sends a file to us) and "scp -f <file>" (the device gets one).
function scpReceive(ch, target, from, isDir) {
  if (fsrv.readOnly) { ch.write(Buffer.from([2])); ch.write("scp: the server is read-only\n"); ch.exit(1); return ch.end(); }
  let buf = Buffer.alloc(0), want = 0, out = null, file = "", got = 0, t0 = 0;
  ch.write(Buffer.from([0]));
  ch.on("data", (d) => { buf = Buffer.concat([buf, d]);
    while (buf.length) {
      if (!out) { const nl = buf.indexOf(10); if (nl < 0) return; const line = buf.slice(0, nl).toString(); buf = buf.slice(nl + 1);
        if (line[0] === "C") { const m = line.match(/^C[0-7]{4} (\d+) (.+)$/); if (!m) { ch.write(Buffer.from([2])); return ch.end(); }
          const tgt = inRoot(target); let full = tgt && (isDir || (fs.existsSync(tgt) && fs.statSync(tgt).isDirectory())) ? inRoot(path.posix.join(target, path.basename(m[2]))) : tgt;
          if (!full) { ch.write(Buffer.from([2])); ch.write("scp: outside the folder\n"); return ch.end(); }
          want = +m[1]; file = full; got = 0; t0 = Date.now(); out = fs.createWriteStream(full); fsrv.active++; flog({ proto: "scp", from, text: `receiving ${path.basename(full)} (${fmtBytes(want)})` }); ch.write(Buffer.from([0])); }
        else { ch.write(Buffer.from([0])); }   // T (times), D / E (folders): accepted, files land in the folder
        continue; }
      const take = Math.min(want - got, buf.length);
      if (take > 0) { out.write(buf.slice(0, take)); got += take; fsrv.recv += take; buf = buf.slice(take); }
      if (got >= want && buf.length) { buf = buf.slice(1); const o = out; out = null; fsrv.active = Math.max(0, fsrv.active - 1);
        o.end(() => { flog({ proto: "scp", from, text: `received ${path.basename(file)} (${fmtBytes(got)}, ${((Date.now() - t0) / 1000).toFixed(1)} s)`, done: true }); ch.write(Buffer.from([0])); }); }
      else return;
    } });
  ch.on("end", () => { if (out) { out.end(); fsrv.active = Math.max(0, fsrv.active - 1); } ch.exit(0); ch.end(); });
}
function scpSend(ch, target, from) {
  const full = inRoot(target); let st; try { st = full && fs.statSync(full); } catch (e) {}
  if (!st || !st.isFile()) { ch.write(Buffer.from([1])); ch.write(`scp: ${target}: No such file\n`); ch.exit(1); return ch.end(); }
  let step = 0; const t0 = Date.now();
  ch.on("data", (d) => { if (d[0] !== 0) { ch.exit(1); return ch.end(); }
    if (step === 0) { step = 1; ch.write(`C0644 ${st.size} ${path.basename(full)}\n`); }
    else if (step === 1) { step = 2; fsrv.active++; flog({ proto: "scp", from, text: `sending ${path.basename(full)} (${fmtBytes(st.size)})` });
      const r = fs.createReadStream(full); r.on("data", (b) => { fsrv.sent += b.length; }); r.pipe(ch, { end: false });
      r.on("end", () => { ch.write(Buffer.from([0])); fsrv.active = Math.max(0, fsrv.active - 1); flog({ proto: "scp", from, text: `sent ${path.basename(full)} (${fmtBytes(st.size)}, ${((Date.now() - t0) / 1000).toFixed(1)} s)`, done: true }); }); }
    else { ch.exit(0); ch.end(); } });
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function listing(dir, rel) {
  const list = fs.readdirSync(dir, { withFileTypes: true }).map((d) => { try { const st = fs.statSync(path.join(dir, d.name)); return { n: d.name, dir: d.isDirectory(), size: st.size, at: st.mtime }; } catch (e) { return null; } }).filter(Boolean).sort((a, b) => (b.dir - a.dir) || a.n.localeCompare(b.n));
  const up = rel !== "/" ? `<tr><td><a href="${esc(path.posix.dirname(rel.replace(/\/$/, "")) || "/")}">..</a></td><td></td><td></td></tr>` : "";
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>NetConfig files ${esc(rel)}</title><style>body{font:14px system-ui;background:#111315;color:#e5e7eb;margin:24px}a{color:#60a5fa}table{border-collapse:collapse;width:100%;max-width:900px}td,th{padding:6px 10px;border-bottom:1px solid #2a2e34;text-align:left}td:nth-child(2){text-align:right;font-family:monospace}.u{margin:16px 0;padding:12px;border:1px dashed #475569;border-radius:10px;max-width:880px}</style></head><body>
<h2>NetConfig file server: ${esc(rel)}</h2><table><tr><th>Name</th><th>Size</th><th>Changed</th></tr>${up}${list.map((f) => `<tr><td><a href="${esc(path.posix.join(rel, encodeURIComponent(f.n)))}${f.dir ? "/" : ""}">${esc(f.n)}${f.dir ? "/" : ""}</a></td><td>${f.dir ? "" : fmtBytes(f.size)}</td><td>${f.at.toISOString().slice(0, 16).replace("T", " ")}</td></tr>`).join("")}</table>
${fsrv.readOnly ? "" : `<div class="u"><input type="file" id="f" multiple> <button onclick="up()">Upload</button> <span id="s"></span></div><script>async function up(){const fl=document.getElementById('f').files,s=document.getElementById('s');for(const f of fl){s.textContent='Sending '+f.name+'…';const r=await fetch(location.pathname.replace(/\\/?$/,'/')+encodeURIComponent(f.name),{method:'PUT',body:f});s.textContent=r.ok?'Sent '+f.name:'Failed: '+r.status;}location.reload();}</script>`}</body></html>`;
}
function httpHandler(proto) {
  return (req, res) => {
    const from = (req.socket.remoteAddress || "").replace(/^::ffff:/, "");
    if (fsrv.pass) { const a = String(req.headers.authorization || ""), m = a.match(/^Basic\s+(.+)$/i), up = m ? Buffer.from(m[1], "base64").toString().split(":") : [];
      if (!(up.length >= 2 && safeEq(up[0], fsrv.user) && safeEq(up.slice(1).join(":"), fsrv.pass))) { res.writeHead(401, { "WWW-Authenticate": 'Basic realm="NetConfig"' }); return res.end("Sign in with the file server's user name and password."); } }
    let rel; try { rel = decodeURIComponent((req.url || "/").split("?")[0]); } catch (e) { res.writeHead(400); return res.end(); }
    const full = inRoot(rel); if (!full) { res.writeHead(403); return res.end(); }
    if (req.method === "PUT" || req.method === "POST") {
      if (fsrv.readOnly) { res.writeHead(403); return res.end("read-only"); }
      const t0 = Date.now(); let n = 0; fsrv.active++; flog({ proto, from, text: `receiving ${path.basename(full)}` });
      const out = fs.createWriteStream(full); req.on("data", (d) => { n += d.length; fsrv.recv += d.length; }); req.pipe(out);
      out.on("finish", () => { fsrv.active = Math.max(0, fsrv.active - 1); flog({ proto, from, text: `received ${path.basename(full)} (${fmtBytes(n)}, ${((Date.now() - t0) / 1000).toFixed(1)} s)`, done: true }); res.writeHead(201); res.end("ok"); });
      out.on("error", (e) => { fsrv.active = Math.max(0, fsrv.active - 1); res.writeHead(500); res.end(e.message); }); return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
    let st; try { st = fs.statSync(full); } catch (e) { res.writeHead(404); return res.end("Not found"); }
    if (st.isDirectory()) { if (!rel.endsWith("/")) { res.writeHead(301, { Location: rel + "/" }); return res.end(); } res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); return res.end(listing(full, rel)); }
    // Range: a device that lost the link part-way can carry on (curl -C -, wget -c).
    let start = 0, end = st.size - 1; const rg = String(req.headers.range || "").match(/^bytes=(\d*)-(\d*)$/);
    if (rg) { if (rg[1]) start = +rg[1]; if (rg[2]) end = Math.min(+rg[2], st.size - 1); if (!rg[1] && rg[2]) { start = Math.max(0, st.size - +rg[2]); end = st.size - 1; } }
    if (start > end || start >= st.size && st.size) { res.writeHead(416, { "Content-Range": `bytes */${st.size}` }); return res.end(); }
    res.writeHead(rg ? 206 : 200, { "Content-Type": "application/octet-stream", "Content-Length": end - start + 1, "Accept-Ranges": "bytes", ...(rg ? { "Content-Range": `bytes ${start}-${end}/${st.size}` } : {}) });
    if (req.method === "HEAD") return res.end();
    const t0 = Date.now(); fsrv.active++; flog({ proto, from, text: `sending ${path.basename(full)} (${fmtBytes(end - start + 1)})` });
    const r = fs.createReadStream(full, { start, end }); r.on("data", (b) => { fsrv.sent += b.length; }); r.pipe(res);
    const done = () => { if (r._done) return; r._done = true; fsrv.active = Math.max(0, fsrv.active - 1); flog({ proto, from, text: `${res.writableFinished ? "sent" : "stopped sending"} ${path.basename(full)} (${((Date.now() - t0) / 1000).toFixed(1)} s)`, done: true }); };
    res.on("finish", done); res.on("close", done);
  };
}
const portErr = (e, port) => e.code === "EADDRINUSE" ? `Port ${port} is already used by another program. Close it, or choose another port.` : e.code === "EACCES" ? `This computer didn't allow port ${port}. Run the app as administrator, or choose a port above 1024.` : e.message;
const listen = (srv, port, address) => new Promise((resolve) => { srv.once("error", (e) => resolve({ ok: false, message: portErr(e, port) })); srv.listen(port, address || "0.0.0.0", () => resolve({ ok: true })); });
async function fsStart(wc, o) {
  await fsStop(); fsrv.wc = wc;
  const root = path.resolve(String(o.root || "")); if (!o.root || !fs.existsSync(root) || !fs.statSync(root).isDirectory()) return { ok: false, message: "Choose the folder to share first." };
  fsrv.root = root; fsrv.readOnly = !!o.readOnly; fsrv.user = String(o.user || "netconfig").trim() || "netconfig"; fsrv.pass = String(o.password || "");
  const address = o.address && isIp(o.address) ? o.address : "";
  if ((o.sftp || o.scp) && fsrv.pass.length < 4) return { ok: false, message: "SFTP and SCP need a password of 4 characters or more." };
  const errs = [], on = [];
  if (o.sftp || o.scp) { const port = +o.sshPort || 2222, r = await startSsh(port, address); if (r.ok) { fsrv.ssh = r.srv; fsrv.sshPort = port; on.push(`SFTP/SCP on ${port}`); } else errs.push(`SFTP/SCP: ${r.message}`); }
  if (o.http) { const port = +o.httpPort || 8080, s = http.createServer(httpHandler("http")), r = await listen(s, port, address); if (r.ok) { fsrv.http = s; fsrv.httpPort = port; on.push(`HTTP on ${port}`); } else errs.push(`HTTP: ${r.message}`); }
  if (o.https) { const port = +o.httpsPort || 8443, c = localCert(), s = https.createServer({ key: c.key, cert: c.cert }, httpHandler("https")), r = await listen(s, port, address); if (r.ok) { fsrv.https = s; fsrv.httpsPort = port; on.push(`HTTPS on ${port}`); } else errs.push(`HTTPS: ${r.message}`); }
  if (!on.length) return { ok: false, message: errs.join(" ") || "Turn on SFTP/SCP, HTTP or HTTPS." };
  flog({ proto: "server", text: `File server started: ${on.join(", ")}, folder ${root}${fsrv.readOnly ? " (read-only)" : ""}` });
  return { ok: true, ...fsStatus(), errors: errs };
}
async function fsStop() {
  const was = !!(fsrv.ssh || fsrv.http || fsrv.https);
  for (const k of ["ssh", "http", "https"]) if (fsrv[k]) { try { fsrv[k].close(); } catch (e) {} if (fsrv[k].closeAllConnections) try { fsrv[k].closeAllConnections(); } catch (e) {} fsrv[k] = null; }
  fsrv.active = 0; if (was) flog({ proto: "server", text: "File server stopped" }); return { ok: true };
}
function fsStatus() {
  let files = []; try { files = fsrv.root ? fs.readdirSync(fsrv.root, { withFileTypes: true }).filter((d) => d.isFile()).map((d) => { const st = fs.statSync(path.join(fsrv.root, d.name)); return { name: d.name, size: st.size, at: st.mtimeMs }; }).sort((a, b) => b.at - a.at).slice(0, 200) : []; } catch (e) {}
  return { ok: true, running: !!(fsrv.ssh || fsrv.http || fsrv.https), root: fsrv.root, user: fsrv.user, readOnly: fsrv.readOnly, ssh: fsrv.ssh ? fsrv.sshPort : 0, http: fsrv.http ? fsrv.httpPort : 0, https: fsrv.https ? fsrv.httpsPort : 0,
    active: fsrv.active, sent: fsrv.sent, recv: fsrv.recv, files, addresses: myAddresses(), sshFingerprint: fsrv.ssh ? sshFingerprint(localKey()) : "", certSha256: fsrv.https ? localCert().sha256 : "" };
}

// ======================================================================================================================
// Syslog: rules, one file per device, forwarding, TCP and TLS input (the UDP server stays in nettools.js)
// ======================================================================================================================
const SEV = ["emerg", "alert", "crit", "err", "warning", "notice", "info", "debug"];
const sx = { rules: [], dir: "", forward: null, fwdSock: null, fwdTcp: null, tcp: null, tls: null, emit: null, counts: {}, sizes: {} };
// <PRI>text → { at, from, facility, severity, sev (0-7), text }. RFC 3164 and RFC 5424 both start with <PRI>.
function parseSyslog(raw, from, proto = "udp") {
  const t = String(raw).replace(/[\r\n\0]+$/, ""), pri = t.match(/^<(\d{1,3})>/), p = pri ? +pri[1] : null;
  return { at: Date.now(), from, proto, facility: p == null ? null : p >> 3, severity: p == null ? null : SEV[p & 7], sev: p == null ? 6 : p & 7, text: pri ? t.slice(pri[0].length) : t, raw: t };
}
// A rule: { id, name, on, pattern, flags, host, minSev (0-7: this severity or worse), action: highlight|alert|ignore, color }
function compileRules(list) {
  return (Array.isArray(list) ? list : []).filter((r) => r && r.on !== false).map((r) => { let re = null, hre = null;
    try { re = r.pattern ? new RegExp(String(r.pattern), /i/.test(r.flags || "i") ? "i" : "") : null; } catch (e) { return null; }
    try { hre = r.host ? new RegExp(String(r.host).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*"), "i") : null; } catch (e) { hre = null; }
    return { ...r, re, hre, minSev: r.minSev == null || r.minSev === "" ? 7 : +r.minSev }; }).filter(Boolean);
}
function matchRules(rules, m) {
  const hits = [];
  for (const r of rules) { if (m.sev > r.minSev) continue; if (r.hre && !r.hre.test(m.from)) continue; if (r.re && !r.re.test(m.text)) continue; if (!r.re && !r.hre && r.minSev === 7) continue; hits.push(r); }
  return hits;
}
function syslogConfig(o = {}) {
  sx.rules = compileRules(o.rules);
  sx.dir = o.perHost && o.dir && fs.existsSync(String(o.dir)) ? path.resolve(String(o.dir)) : "";
  if (sx.fwdSock) { try { sx.fwdSock.close(); } catch (e) {} sx.fwdSock = null; } if (sx.fwdTcp) { try { sx.fwdTcp.destroy(); } catch (e) {} sx.fwdTcp = null; }
  const f = o.forward && String(o.forward.host || "").trim(); sx.forward = f && isHost(f) ? { host: f, port: +o.forward.port || 514, proto: o.forward.proto === "tcp" ? "tcp" : "udp" } : null;
  return { ok: true, rules: sx.rules.length, dir: sx.dir, forward: sx.forward };
}
function writeHostFile(m) {
  if (!sx.dir) return; const safe = String(m.from).replace(/[^\w.:-]/g, "_").replace(/:/g, "-"), f = path.join(sx.dir, `${safe}.log`);
  const line = `${new Date(m.at).toISOString()} ${m.from} ${m.severity || "-"} ${m.text}\n`;
  sx.sizes[f] = (sx.sizes[f] == null ? (() => { try { return fs.statSync(f).size; } catch (e) { return 0; } })() : sx.sizes[f]) + line.length;
  if (sx.sizes[f] > 20 * 1048576) { try { fs.renameSync(f, f.replace(/\.log$/, ".1.log")); } catch (e) {} sx.sizes[f] = line.length; }   // keep one older file
  fs.appendFile(f, line, () => {});
}
function forward(m) {
  const f = sx.forward; if (!f) return; const msg = m.raw || m.text;
  if (f.proto === "udp") { if (!sx.fwdSock) { sx.fwdSock = dgram.createSocket(net.isIPv6(f.host) ? "udp6" : "udp4"); sx.fwdSock.on("error", () => {}); } sx.fwdSock.send(Buffer.from(msg), f.port, f.host); return; }
  if (!sx.fwdTcp || sx.fwdTcp.destroyed) { sx.fwdTcp = net.connect({ host: f.host, port: f.port }); sx.fwdTcp.on("error", () => { sx.fwdTcp = null; }); }
  const b = Buffer.from(msg); sx.fwdTcp.write(`${b.length} ${msg}`);   // RFC 6587 octet counting
}
// Every message (UDP, TCP or TLS) goes through here. Returns the message for the page, with the rules that matched, or
// null when a rule says ignore.
function syslogIn(raw, from, proto = "udp") {
  const m = parseSyslog(raw, from, proto), hits = matchRules(sx.rules, m);
  if (hits.some((r) => r.action === "ignore")) { sx.counts.ignored = (sx.counts.ignored || 0) + 1; return null; }
  const hl = hits.find((r) => r.action === "highlight" || r.color); if (hl) m.color = hl.color || "#FBBF24";
  m.rules = hits.map((r) => r.name || r.pattern);
  for (const r of hits.filter((x) => x.action === "alert")) {
    sx.counts[r.id] = (sx.counts[r.id] || 0) + 1;
    notify({ source: "syslog", severity: m.sev <= 2 ? "critical" : m.sev <= 4 ? "warning" : "info", title: `${r.name || "Syslog rule"}: ${m.from}`, body: `${m.severity || ""} ${m.text}`.trim().slice(0, 400), key: `syslog:${r.id}:${m.from}`, repeatMinutes: r.repeatMinutes == null ? 5 : +r.repeatMinutes });
  }
  writeHostFile(m); forward(m);
  return m;
}
// TCP framing: RFC 6587 octet counting ("123 <34>…") or one message per line.
function tcpReader(sock, proto, from) {
  let buf = "";
  sock.setEncoding("utf8");
  sock.on("data", (d) => { buf += d; if (buf.length > 1e6) buf = buf.slice(-65536);
    for (;;) { const m = buf.match(/^(\d{1,6}) /);
      if (m) { const n = +m[1], st = m[0].length; if (Buffer.byteLength(buf.slice(st)) < n) break; let body = buf.slice(st, st + n); while (Buffer.byteLength(body) > n) body = body.slice(0, -1); buf = buf.slice(st + body.length); deliver(body, from, proto); continue; }
      const nl = buf.search(/\r?\n|\0/); if (nl < 0) break; const line = buf.slice(0, nl); buf = buf.slice(nl + (buf[nl] === "\r" ? 2 : 1)); if (line.trim()) deliver(line, from, proto); } });
  sock.on("error", () => {});
}
const deliver = (raw, from, proto) => { const m = syslogIn(raw, from, proto); if (m && sx.emit) sx.emit(m); };
async function syslogExtrasStart(o, emit) {
  syslogExtrasStop(); sx.emit = emit; syslogConfig(o); const out = { tcp: 0, tls: 0, errors: [] };
  if (o.tcp) { const port = +o.tcpPort || 514, s = net.createServer((c) => tcpReader(c, "tcp", (c.remoteAddress || "").replace(/^::ffff:/, ""))), r = await listen(s, port);
    if (r.ok) { sx.tcp = s; out.tcp = port; } else out.errors.push(`TCP: ${r.message}`); }
  if (o.tls) { const port = +o.tlsPort || 6514, c = localCert(), s = tls.createServer({ key: c.key, cert: c.cert }, (sock) => tcpReader(sock, "tls", (sock.remoteAddress || "").replace(/^::ffff:/, ""))), r = await listen(s, port);
    if (r.ok) { sx.tls = s; out.tls = port; out.certSha256 = c.sha256; } else out.errors.push(`TLS: ${r.message}`); }
  return out;
}
function syslogExtrasStop() { for (const k of ["tcp", "tls"]) if (sx[k]) { try { sx[k].close(); } catch (e) {} sx[k] = null; } if (sx.fwdSock) { try { sx.fwdSock.close(); } catch (e) {} sx.fwdSock = null; } if (sx.fwdTcp) { try { sx.fwdTcp.destroy(); } catch (e) {} sx.fwdTcp = null; } }

// ======================================================================================================================
// Uptime monitor: a status page other people on the network can open, and alerts through the hub
// ======================================================================================================================
const stp = { srv: null, port: 0, snap: { title: "NetConfig status", checks: [], at: 0 } };
function statusHtml(s) {
  const col = { up: "#34D399", down: "#F87171", flaky: "#FBBF24", blocked: "#94A3B8", wait: "#94A3B8", paused: "#94A3B8" }, word = { up: "Up", down: "Down", flaky: "Missed a check", blocked: "Unreachable (parent down)", wait: "Checking", paused: "Paused" };
  const down = s.checks.filter((c) => c.state === "down").length, all = s.checks.length;
  const bars = (h) => (h || []).slice(-60).map((x) => `<i style="background:${x ? "#34D399" : "#F87171"}"></i>`).join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="15"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(s.title)}</title>
<style>body{font:15px system-ui;background:#0f1113;color:#e5e7eb;margin:0}main{max-width:860px;margin:0 auto;padding:28px 18px}.b{padding:16px 18px;border-radius:14px;margin:14px 0 22px;font-weight:600;font-size:17px}.c{display:flex;align-items:center;gap:12px;padding:12px 14px;border:1px solid #2a2e34;border-radius:12px;margin:8px 0;background:#1a1d21}.d{width:11px;height:11px;border-radius:50%;flex:none}.n{flex:1;min-width:0}.n small{display:block;color:#8a919b}.h{display:flex;gap:2px;height:22px;align-items:stretch}.h i{width:4px;border-radius:2px}.u{font-family:monospace;color:#cbd5e1;width:64px;text-align:right}footer{color:#6b7280;font-size:12px;margin-top:20px}</style></head><body><main>
<h1 style="margin:0;font-size:22px">${esc(s.title)}</h1>
<div class="b" style="background:${down ? "#3b1a1a" : "#0f2a1f"};color:${down ? "#fecaca" : "#a7f3d0"}">${down ? `${down} of ${all} ${down === 1 ? "is" : "are"} down` : all ? "Everything is up" : "Nothing is watched yet"}</div>
${s.groups && s.groups.length ? "" : ""}${s.checks.map((c) => `<div class="c"><span class="d" style="background:${col[c.state] || "#94A3B8"}"></span><div class="n"><b>${esc(c.name)}</b><small>${esc(word[c.state] || c.state)}${c.parent ? ` · depends on ${esc(c.parent)}` : ""}${c.detail ? ` · ${esc(c.detail)}` : ""}</small></div><span class="h">${bars(c.hist)}</span><span class="u">${c.uptime == null ? "-" : `${c.uptime}%`}</span></div>`).join("")}
<footer>Updated ${new Date(s.at || Date.now()).toLocaleString()} · refreshes every 15 seconds · NetConfig uptime monitor</footer></main></body></html>`;
}
async function statusStart(o) {
  statusStop(); const port = Math.max(1, Math.min(65535, +o.port || 8099));
  const srv = http.createServer((req, res) => {
    const u = (req.url || "/").split("?")[0];
    if (u === "/status.json") { res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }); return res.end(JSON.stringify(stp.snap)); }
    if (u !== "/" && u !== "/index.html") { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(statusHtml(stp.snap));
  });
  const r = await listen(srv, port, o.address && isIp(o.address) ? o.address : ""); if (!r.ok) return r;
  stp.srv = srv; stp.port = port; if (o.title) stp.snap.title = String(o.title).slice(0, 80);
  return { ok: true, port, urls: myAddresses().map((a) => `http://${a}:${port}/`) };
}
function statusStop() { if (stp.srv) { try { stp.srv.close(); if (stp.srv.closeAllConnections) stp.srv.closeAllConnections(); } catch (e) {} stp.srv = null; } return { ok: true }; }
function statusUpdate(s) { if (!s || !Array.isArray(s.checks)) return { ok: false }; stp.snap = { title: String(s.title || stp.snap.title).slice(0, 80), at: Date.now(), checks: s.checks.slice(0, 500).map((c) => ({ name: String(c.name || "").slice(0, 80), state: String(c.state || ""), detail: String(c.detail || "").slice(0, 120), uptime: c.uptime == null ? null : +c.uptime, parent: c.parent ? String(c.parent).slice(0, 80) : "", hist: Array.isArray(c.hist) ? c.hist.slice(-60).map((x) => !!x) : [] })) }; return { ok: true }; }

function register(isApp) {
  const okFrom = (e) => isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL());
  const h = (ch, fn) => ipcMain.handle(ch, async (e, ...a) => { if (!okFrom(e)) return { ok: false, message: "not allowed" }; try { return await fn(e.sender, ...a); } catch (err) { return { ok: false, message: err.message }; } });
  h("diag:mtr", (wc, id, o) => mtr(wc, String(id), o || {}));
  h("diag:tlsGrade", (wc, id, o) => tlsGrade(wc, String(id), o || {}));
  h("diag:stop", (wc, id) => { const j = jobs.get(String(id)); if (j) j.stop(); return { ok: true }; });
  h("diag:fsStart", (wc, o) => fsStart(wc, o || {})); h("diag:fsStop", () => fsStop()); h("diag:fsStatus", () => fsStatus());
  h("diag:syslogConfig", (wc, o) => syslogConfig(o || {}));
  h("diag:statusStart", (wc, o) => statusStart(o || {})); h("diag:statusStop", () => statusStop()); h("diag:statusUpdate", (wc, s) => statusUpdate(s));
  h("diag:statusState", () => ({ ok: true, running: !!stp.srv, port: stp.port, urls: stp.srv ? myAddresses().map((a) => `http://${a}:${stp.port}/`) : [] }));
  h("diag:notify", (wc, o) => notify({ ...(o || {}), source: String((o && o.source) || "netconfig") }));
}
function closeFor(wc) { for (const [, j] of jobs) { try { j.stop(); } catch (e) {} } if (fsrv.wc === wc) fsStop(); }
const busy = () => [(fsrv.ssh || fsrv.http || fsrv.https) && (fsrv.active ? `File server with ${fsrv.active} transfer${fsrv.active === 1 ? "" : "s"} in progress` : "File server"), stp.srv && "Status page"].filter(Boolean);

module.exports = { register, closeFor, busy, _cert: () => localCert(), syslogIn, syslogExtrasStart, syslogExtrasStop, notify,
  _test: { parseHop, parseRoute, pingTimeOf, gradeTls, cipherInfo, splitTarget, selfSigned, parseSyslog, compileRules, matchRules, syslogConfig, syslogIn, syslogExtrasStart, syslogExtrasStop, tcpReader,
    fsStart, fsStop, fsStatus, fsrv, inRoot, tlsGrade, statusStart, statusStop, statusUpdate, statusHtml, sx, mtr, jobs } };
