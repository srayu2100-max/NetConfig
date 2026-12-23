// NetConfig: lookups and checks run from this computer (owner, 20 Dec 2026: "do I have these tools?" with lists of
// network engineer tools, then "ok add it"):
//   DNS lookup (nslookup / dig), with any DNS server, and "what is my DNS server"
//   WHOIS / owner of an IP, a domain or an AS number (RDAP, the modern WHOIS), and the AS of an IP (Team Cymru)
//   Mail server test (SMTP): banner, EHLO, STARTTLS or TLS, login, and a test email, every line shown
//   Blacklist check: is an IP on the spam lists mail servers use (DNSBL)
//   Certificate check: an HTTPS (TLS) certificate's dates, issuer, names and chain
//   This computer: adapters, gateway, DNS servers, routes, listening ports and the ARP table (ipconfig, route print, netstat)
//   Uptime monitor probes: ping, TCP port, web page and SNMP (sysName, sysUpTime)
// The page reaches these through window.netconfigDesktop.look (preload.js).
const { ipcMain } = require("electron");
const { execFile } = require("child_process");
const dgram = require("dgram");
const dns = require("dns");
const net = require("net");
const tls = require("tls");
const os = require("os");

const WIN = process.platform === "win32", MAC = process.platform === "darwin";
const isIp4 = (s) => /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/.test(String(s || ""));
const isHost = (s) => /^[\w.:-]{1,253}$/.test(String(s || "")) && !/^[-.]/.test(String(s || ""));
const runCmd = (cmd, args, ms = 15000) => new Promise((r) => execFile(cmd, args, { timeout: ms, windowsHide: true, maxBuffer: 8e6 }, (e, out, err) => r({ e, out: String(out || ""), err: String(err || "") })));
const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error(msg || "No answer in time."), { code: "ETIMEOUT" })), ms))]);
const send = (wc, ch, ...a) => { if (wc && !wc.isDestroyed()) wc.send(ch, ...a); };

// ---------- DNS ----------
const TYPES = ["A", "AAAA", "CNAME", "MX", "NS", "TXT", "SOA", "PTR", "SRV", "CAA"];
const DNS_ERR = { ENOTFOUND: "That name doesn't exist (NXDOMAIN).", ENODATA: "The name exists but has no record of this type.", ETIMEOUT: "The DNS server didn't answer.",
  ECONNREFUSED: "The DNS server refused the question.", ESERVFAIL: "The DNS server failed to answer (SERVFAIL).", EREFUSED: "The DNS server refused the question.", EBADNAME: "That isn't a valid name." };
const dnsErr = (e) => ({ code: (e && e.code) || "ERR", message: DNS_ERR[e && e.code] || (e && e.message) || "The lookup failed." });
const reverseName = (ip) => isIp4(ip) ? `${ip.split(".").reverse().join(".")}.in-addr.arpa` : ip;
// One question: answers [{ type, value, ttl?, ... }] in the same shape as the web page's DNS-over-HTTPS answers.
async function dnsQuery(o) {
  const type = TYPES.includes(String(o.type || "A").toUpperCase()) ? String(o.type || "A").toUpperCase() : "A";
  let name = String(o.name || "").trim().replace(/\.$/, ""); if (!name || name.length > 253) return { ok: false, message: "Type a name or an address." };
  const r = new dns.promises.Resolver({ timeout: 4000, tries: 2 }); const server = String(o.server || "").trim();
  if (server) { if (!isIp4(server) && !net.isIPv6(server)) return { ok: false, message: "The DNS server must be an IP address, like 8.8.8.8." }; r.setServers([server]); }
  const t0 = Date.now();
  try {
    let answers = [];
    if (type === "PTR") { const ip = name.replace(/\.in-addr\.arpa$/i, "").split(".").reverse().join("."); const names = isIp4(name) || net.isIPv6(name) ? await r.reverse(name) : isIp4(ip) ? await r.reverse(ip) : await r.resolvePtr(name);
      answers = names.map((v) => ({ type, value: v })); }
    else if (type === "A" || type === "AAAA") answers = (await (type === "A" ? r.resolve4(name, { ttl: true }) : r.resolve6(name, { ttl: true }))).map((x) => ({ type, value: x.address, ttl: x.ttl }));
    else if (type === "MX") answers = (await r.resolveMx(name)).sort((a, b) => a.priority - b.priority).map((x) => ({ type, value: x.exchange, priority: x.priority }));
    else if (type === "TXT") answers = (await r.resolveTxt(name)).map((x) => ({ type, value: x.join("") }));
    else if (type === "SOA") { const s = await r.resolveSoa(name); answers = [{ type, value: `${s.nsname} ${s.hostmaster} ${s.serial} ${s.refresh} ${s.retry} ${s.expire} ${s.minttl}`, soa: s }]; }
    else if (type === "SRV") answers = (await r.resolveSrv(name)).map((x) => ({ type, value: `${x.priority} ${x.weight} ${x.port} ${x.name}` }));
    else if (type === "CAA") answers = (await r.resolveCaa(name)).map((x) => ({ type, value: Object.entries(x).filter(([k]) => k !== "critical").map(([k, v]) => `${x.critical || 0} ${k} "${v}"`).join(" ") }));
    else if (type === "NS") answers = (await r.resolveNs(name)).map((v) => ({ type, value: v }));
    else if (type === "CNAME") answers = (await r.resolveCname(name)).map((v) => ({ type, value: v }));
    return { ok: true, name, type, server: server || dns.getServers()[0] || "", ms: Date.now() - t0, answers };
  } catch (e) { const d = dnsErr(e); return { ok: d.code === "ENODATA" || d.code === "ENOTFOUND", name, type, server: server || dns.getServers()[0] || "", ms: Date.now() - t0, answers: [], code: d.code, message: d.message }; }
}

// ---------- WHOIS (RDAP) and the AS of an IP ----------
async function getJson(url, ms = 9000) {
  const r = await fetch(url, { headers: { Accept: "application/rdap+json, application/json" }, redirect: "follow", signal: AbortSignal.timeout(ms) });
  if (r.status === 404) return { notFound: true }; if (!r.ok) throw new Error(`The WHOIS server answered ${r.status}.`); return r.json();
}
async function rdap(o) {
  const q = String(o.q || "").trim().replace(/^as/i, (m) => m.toUpperCase()); if (!q || q.length > 255) return { ok: false, message: "Type an IP address, a domain or an AS number." };
  const kind = /^AS\d+$/.test(q) || /^\d+$/.test(q) ? "autnum" : isIp4(q) || net.isIPv6(q) || /\/\d+$/.test(q) ? "ip" : "domain";
  const url = `https://rdap.org/${kind}/${encodeURIComponent(kind === "autnum" ? q.replace(/^AS/, "") : q)}`;
  try { const j = await getJson(url); if (j.notFound) return { ok: false, message: "No WHOIS record was found for that." }; return { ok: true, kind, url, data: j }; }
  catch (e) { return { ok: false, message: e.name === "TimeoutError" ? "The WHOIS server didn't answer." : e.message }; }
}

// ---------- blacklist (DNSBL) ----------
const DNSBL = [["zen.spamhaus.org", "Spamhaus ZEN"], ["bl.spamcop.net", "SpamCop"], ["b.barracudacentral.org", "Barracuda"], ["dnsbl.sorbs.net", "SORBS"],
  ["psbl.surriel.com", "PSBL"], ["bl.mailspike.net", "Mailspike"], ["dnsbl-1.uceprotect.net", "UCEPROTECT 1"], ["dnsbl.dronebl.org", "DroneBL"], ["ix.dnsbl.manitu.net", "NiX Spam"]];
async function blacklist(o) {
  let ip = String(o.ip || "").trim(); if (!ip) return { ok: false, message: "Type an IP address or a mail server's name." };
  if (!isIp4(ip)) { if (!isHost(ip)) return { ok: false, message: "That isn't an IPv4 address or a name." }; try { ip = (await dns.promises.lookup(ip, 4)).address; } catch (e) { return { ok: false, message: `${o.ip} couldn't be found.` }; } }
  const rev = ip.split(".").reverse().join(".");
  const lists = await Promise.all(DNSBL.map(async ([zone, name]) => {
    try { const a = await withTimeout(dns.promises.resolve4(`${rev}.${zone}`), 6000); let why = ""; try { why = (await withTimeout(dns.promises.resolveTxt(`${rev}.${zone}`), 4000)).map((t) => t.join("")).join(" "); } catch (e) {}
      // 127.255.255.x (Spamhaus) and 127.0.0.255 or similar: the list refused the question (public DNS servers aren't served).
      if (a.some((x) => /^127\.255\.255\./.test(x))) return { zone, name, state: "unknown", note: "This list doesn't answer questions coming through public DNS servers (like 8.8.8.8)." };
      return { zone, name, state: "listed", codes: a, note: why }; }
    catch (e) { return e.code === "ENOTFOUND" || e.code === "ENODATA" ? { zone, name, state: "clean" } : { zone, name, state: "unknown", note: e.code === "ETIMEOUT" ? "No answer in time." : e.message }; } }));
  return { ok: true, ip, lists };
}

// ---------- certificate (TLS) ----------
const certName = (o) => o ? (o.CN || o.O || Object.values(o).join(", ")) : "";
function tlsCheck(o) {
  const host = String(o.host || "").trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, ""); let port = +o.port || 443;
  const m = host.match(/^(.+):(\d+)$/); const h = m && !net.isIPv6(host) ? m[1] : host; if (m && !net.isIPv6(host)) port = +m[2];
  if (!h || !isHost(h)) return Promise.resolve({ ok: false, message: "Type a site or a device, like example.com or 10.0.0.1:8443." });
  return new Promise((resolve) => { const t0 = Date.now(); let done = false;
    const fin = (r) => { if (done) return; done = true; try { s.destroy(); } catch (e) {} resolve(r); };
    const s = tls.connect({ host: h, port, servername: net.isIP(h) ? undefined : h, rejectUnauthorized: false, timeout: 8000 }, () => {
      const c = s.getPeerCertificate(true); if (!c || !c.subject) return fin({ ok: false, message: "The server sent no certificate." });
      const chain = []; let x = c; const seen = new Set();
      while (x && x.subject && !seen.has(x.fingerprint256)) { seen.add(x.fingerprint256); chain.push({ subject: certName(x.subject), issuer: certName(x.issuer), from: x.valid_from, to: x.valid_to }); if (x.issuerCertificate === x) break; x = x.issuerCertificate; }
      const to = new Date(c.valid_to), days = Math.floor((to.getTime() - Date.now()) / 86400000);
      const names = String(c.subjectaltname || "").split(/,\s*/).map((v) => v.replace(/^(DNS|IP Address):/, "")).filter(Boolean);
      fin({ ok: true, host: h, port, ms: Date.now() - t0, trusted: s.authorized, why: s.authorized ? "" : String(s.authorizationError || ""), protocol: s.getProtocol(), cipher: (s.getCipher() || {}).name || "",
        subject: certName(c.subject), issuer: certName(c.issuer), issuerOrg: (c.issuer && c.issuer.O) || "", from: c.valid_from, to: c.valid_to, days, names,
        selfSigned: certName(c.subject) === certName(c.issuer) && chain.length === 1, bits: c.bits || null, keyType: c.asn1Curve || c.nistCurve ? "EC" : c.bits ? "RSA" : "", serial: c.serialNumber || "", sha256: c.fingerprint256 || "", chain });
    });
    s.on("timeout", () => fin({ ok: false, message: `${h}:${port} didn't answer in 8 seconds.` }));
    s.on("error", (e) => fin({ ok: false, message: e.code === "ECONNREFUSED" ? `${h}:${port} refused the connection: nothing is listening there.` : e.code === "ENOTFOUND" ? `${h} couldn't be found.` : /wrong version|packet length/i.test(e.message) ? `${h}:${port} answered, but not with TLS (is it plain HTTP?).` : e.message }));
  });
}

// ---------- SMTP ----------
const smtpJobs = new Map();   // id -> socket, so Stop ends it
// Reads one reply (all its "250-" lines up to the "250 " line).
function replies(sock) {
  let buf = "", waiting = null; const queue = [];
  const onData = (d) => { buf += d.toString("utf8"); let i; const lines = [];
    while ((i = buf.indexOf("\n")) >= 0) { lines.push(buf.slice(0, i).replace(/\r$/, "")); buf = buf.slice(i + 1); }
    for (const l of lines) { (onData.cur = onData.cur || []).push(l); if (/^\d{3}(?: |$)/.test(l) || !/^\d{3}-/.test(l)) { queue.push(onData.cur); onData.cur = null; } }
    while (queue.length && waiting) { const w = waiting; waiting = null; w(queue.shift()); } };
  sock.on("data", onData);
  return { next: (ms = 15000) => queue.length ? Promise.resolve(queue.shift()) : withTimeout(new Promise((r) => { waiting = r; }), ms, "The server stopped answering."), off: () => sock.removeListener("data", onData) };
}
async function smtp(wc, id, o) {
  const host = String(o.host || "").trim(), port = Math.max(1, Math.min(65535, +o.port || 587)), sec = ["auto", "starttls", "tls", "none"].includes(o.security) ? o.security : "auto";
  if (!host || !isHost(host)) return { ok: false, message: "Type the mail server, like smtp.gmail.com." };
  const user = String(o.user || ""), pass = String(o.pass || ""), from = String(o.from || user || "").trim(), to = String(o.to || "").trim(), wantSend = !!o.send;
  if (wantSend && (!/^[^\s@<>]+@[^\s@<>]+$/.test(from) || !/^[^\s@<>]+@[^\s@<>]+$/.test(to))) return { ok: false, message: "To send a test email, type the From and To addresses." };
  const log = (dir, text) => send(wc, "look:smtp", id, { at: Date.now(), dir, text });
  const implicit = sec === "tls" || (sec === "auto" && port === 465);
  const sum = { host, port, tls: false, tlsVersion: "", trusted: null, why: "", banner: "", auth: user ? "not tried" : "", sent: false, ext: [] };
  let sock; const t0 = Date.now();
  try {
    log("info", `Connecting to ${host}:${port}${implicit ? " with TLS" : ""}…`);
    sock = await withTimeout(new Promise((res, rej) => { const s = implicit ? tls.connect({ host, port, servername: net.isIP(host) ? undefined : host, rejectUnauthorized: false }, () => res(s)) : net.connect({ host, port }, () => res(s)); s.once("error", rej); }), 10000, `${host}:${port} didn't answer in 10 seconds. A firewall or the ISP may block this port.`);
    smtpJobs.set(id, sock); sock.on("error", () => {});
    if (implicit) { sum.tls = true; sum.tlsVersion = sock.getProtocol(); sum.trusted = sock.authorized; sum.why = sock.authorized ? "" : String(sock.authorizationError || ""); log("info", `TLS is on (${sum.tlsVersion}). Certificate ${sum.trusted ? "is trusted" : `is NOT trusted: ${sum.why}`}.`); }
    log("info", `Connected to ${sock.remoteAddress} in ${Date.now() - t0} ms.`);
    let rd = replies(sock);
    const cmd = async (line, shown) => { log("c", shown || line); sock.write(line + "\r\n"); const r = await rd.next(); for (const l of r) log("s", l); return { code: +r[r.length - 1].slice(0, 3), lines: r }; };
    const expect = (r, ok, what) => { if (!ok.includes(r.code)) throw Object.assign(new Error(`${what}: the server answered ${r.lines[r.lines.length - 1]}`), { smtp: true }); };
    const banner = await rd.next(); for (const l of banner) log("s", l); sum.banner = banner.join(" "); if (+banner[0].slice(0, 3) !== 220) throw new Error(`The server didn't greet us: ${banner.join(" ")}`);
    const me = (os.hostname() || "netconfig").replace(/[^\w.-]/g, "") || "netconfig";
    let ehlo = await cmd(`EHLO ${me}`); if (ehlo.code !== 250) { ehlo = await cmd(`HELO ${me}`); expect(ehlo, [250], "HELO"); }
    sum.ext = ehlo.lines.slice(1).map((l) => l.slice(4).trim());
    if (!sum.tls && sec !== "none") {
      if (sum.ext.some((e) => /^STARTTLS/i.test(e))) { const r = await cmd("STARTTLS"); expect(r, [220], "STARTTLS"); rd.off();
        sock = await withTimeout(new Promise((res, rej) => { const s = tls.connect({ socket: sock, servername: net.isIP(host) ? undefined : host, rejectUnauthorized: false }, () => res(s)); s.once("error", rej); }), 10000, "The TLS handshake didn't finish.");
        smtpJobs.set(id, sock); sock.on("error", () => {}); rd = replies(sock); sum.tls = true; sum.tlsVersion = sock.getProtocol(); sum.trusted = sock.authorized; sum.why = sock.authorized ? "" : String(sock.authorizationError || "");
        log("info", `TLS is on (${sum.tlsVersion}). Certificate ${sum.trusted ? "is trusted" : `is NOT trusted: ${sum.why}`}.`);
        ehlo = await cmd(`EHLO ${me}`); expect(ehlo, [250], "EHLO after STARTTLS"); sum.ext = ehlo.lines.slice(1).map((l) => l.slice(4).trim()); }
      else if (sec === "starttls") throw new Error("The server doesn't offer STARTTLS.");
      else log("info", "The server doesn't offer STARTTLS, so the rest is not encrypted.");
    }
    if (user) {
      const authLine = sum.ext.find((e) => /^AUTH[ =]/i.test(e)) || "", methods = authLine.toUpperCase().split(/[ =]+/).slice(1);
      const b64 = (s) => Buffer.from(s, "utf8").toString("base64");
      let r;
      if (methods.includes("PLAIN") || !methods.includes("LOGIN")) r = await cmd(`AUTH PLAIN ${b64(`\0${user}\0${pass}`)}`, "AUTH PLAIN ******** (your name and password, hidden here)");
      else { r = await cmd("AUTH LOGIN"); if (r.code === 334) r = await cmd(b64(user), `${b64(user)}   (${user})`); if (r.code === 334) r = await cmd(b64(pass), "******** (password, hidden here)"); }
      sum.auth = r.code === 235 ? "ok" : "failed"; if (r.code !== 235) throw Object.assign(new Error(`Login failed: ${r.lines[r.lines.length - 1]}`), { smtp: true });
    }
    if (wantSend) {
      expect(await cmd(`MAIL FROM:<${from}>`), [250], "MAIL FROM"); expect(await cmd(`RCPT TO:<${to}>`), [250, 251], "RCPT TO"); expect(await cmd("DATA"), [354], "DATA");
      const body = [`From: <${from}>`, `To: <${to}>`, `Subject: NetConfig SMTP test`, `Date: ${new Date().toUTCString()}`, `Message-ID: <${Date.now().toString(36)}.netconfig@${me}>`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "",
        `This is a test email sent by NetConfig through ${host}:${port}.`, `If you can read it, the server accepted and delivered it.`].join("\r\n");
      log("c", "(the test email)"); sock.write(body + "\r\n.\r\n"); const r = await rd.next(); for (const l of r) log("s", l); if (+r[r.length - 1].slice(0, 3) !== 250) throw Object.assign(new Error(`The email wasn't accepted: ${r.join(" ")}`), { smtp: true }); sum.sent = true;
    }
    try { await cmd("QUIT"); } catch (e) {}
    log("info", `Done in ${((Date.now() - t0) / 1000).toFixed(1)} s.`);
    return { ok: true, ...sum };
  } catch (e) {
    const msg = e.code === "ECONNREFUSED" ? `${host}:${port} refused the connection: no mail server listens on that port.` : e.code === "ENOTFOUND" ? `${host} couldn't be found.` : e.code === "ECONNRESET" ? "The server closed the connection." : e.message;
    log("err", msg); return { ok: false, message: msg, ...sum };
  } finally { smtpJobs.delete(id); try { sock && sock.end(); } catch (e) {} }
}

// ---------- this computer ----------
function adapters() {
  const out = []; for (const [name, list] of Object.entries(os.networkInterfaces())) {
    const l = list || []; if (!l.length) continue; const mac = (l.find((a) => a.mac && a.mac !== "00:00:00:00:00:00") || {}).mac || "";
    out.push({ name, mac, internal: l.every((a) => a.internal), v4: l.filter((a) => a.family === "IPv4" || a.family === 4).map((a) => ({ ip: a.address, mask: a.netmask, cidr: a.cidr })),
      v6: l.filter((a) => a.family === "IPv6" || a.family === 6).map((a) => ({ ip: a.address, cidr: a.cidr, scope: a.scopeid })) }); }
  return out;
}
// Listening ports, read from netstat (Windows), lsof (Mac) or ss (Linux): [{ proto, addr, port, pid, proc }].
function parseListen(text, plat = process.platform, names = {}) {
  const rows = [], add = (proto, local, pid, proc) => { const m = String(local).match(/^(.*)[:.](\d+|\*)$/); if (!m) return; rows.push({ proto, addr: m[1].replace(/^\[|\]$/g, "") || "*", port: m[2] === "*" ? null : +m[2], pid: pid ? +pid : null, proc: proc || names[pid] || "" }); };
  for (const l of String(text).split(/\r?\n/)) { const f = l.trim().split(/\s+/);
    if (plat === "win32") { if (/^TCP$/i.test(f[0]) && /LISTEN/i.test(f[3] || "")) add("TCP", f[1], f[4]); else if (/^UDP$/i.test(f[0]) && f.length >= 4) add("UDP", f[1], f[f.length - 1]); }
    else if (plat === "darwin") { if (f[0] && f[0] !== "COMMAND" && /\((LISTEN)\)/.test(l)) add(f[7] === "UDP" ? "UDP" : "TCP", f[8], f[1], f[0]); else if (f[0] && f[0] !== "COMMAND" && f[7] === "UDP") add("UDP", f[8], f[1], f[0]); }
    else { if (/^(tcp|udp)/i.test(f[0]) && f.length >= 5) { const p = (l.match(/users:\(\("([^"]+)",pid=(\d+)/) || []); add(f[0].toUpperCase().replace(/6$/, ""), f[4], p[2], p[1]); } } }
  const seen = new Set(); return rows.filter((r) => { const k = `${r.proto}|${r.addr}|${r.port}|${r.pid}`; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => (a.port || 0) - (b.port || 0));
}
function gatewayOf(routes, plat = process.platform) {
  const t = String(routes); let m;
  if (plat === "win32") m = t.match(/^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d+\.\d+\.\d+\.\d+)/m);
  else if (plat === "darwin") m = t.match(/^default\s+(\d+\.\d+\.\d+\.\d+)/m);
  else m = t.match(/^default via (\d+\.\d+\.\d+\.\d+)/m) || t.match(/^0\.0\.0\.0\s+(\d+\.\d+\.\d+\.\d+)/m);
  return m ? m[1] : "";
}
async function thisPc() {
  const routeCmd = WIN ? ["route", ["print", "-4"]] : MAC ? ["netstat", ["-rn", "-f", "inet"]] : ["ip", ["-4", "route"]];
  const listenCmd = WIN ? ["netstat", ["-ano"]] : MAC ? ["lsof", ["-nP", "-iTCP", "-sTCP:LISTEN", "-iUDP"]] : ["ss", ["-tulnpH"]];
  const [routes, listen, arp, tasks] = await Promise.all([runCmd(...routeCmd), runCmd(...listenCmd, 20000), runCmd("arp", ["-a"]), WIN ? runCmd("tasklist", ["/fo", "csv", "/nh"]) : Promise.resolve(null)]);
  let routeText = routes.out; if (!routeText && !WIN && !MAC) routeText = (await runCmd("netstat", ["-rn"])).out;
  let listenText = listen.out; if (!listenText && !WIN && !MAC) listenText = (await runCmd("netstat", ["-tulnp"])).out;
  const names = {}; if (tasks) for (const l of tasks.out.split(/\r?\n/)) { const m = l.match(/^"([^"]+)","(\d+)"/); if (m) names[m[2]] = m[1]; }
  return { ok: true, host: os.hostname(), platform: process.platform, adapters: adapters(), gateway: gatewayOf(routeText), dns: dns.getServers(), routes: routeText.trim() || routes.err.trim(),
    listen: parseListen(listenText, process.platform, names), listenRaw: listenText.trim(), arp: (arp.out || arp.err).trim() };
}

// ---------- uptime probes ----------
const pingArgs = (host) => WIN ? ["-n", "1", "-w", "2000", host] : MAC ? ["-c", "1", "-W", "2000", host] : ["-c", "1", "-W", "2", host];
async function probe(o) {
  const kind = o.kind, host = String(o.host || "").trim(), t0 = Date.now();
  if (kind === "http") { let url = host; if (!/^https?:\/\//i.test(url)) url = `http://${url}`;
    try { const r = await fetch(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(8000) }); return { ok: r.status < 500, ms: Date.now() - t0, detail: `HTTP ${r.status}` }; }
    catch (e) { return { ok: false, ms: null, detail: e.name === "TimeoutError" ? "no answer in 8 s" : (e.cause && e.cause.code) || e.message }; } }
  if (!host || !isHost(host)) return { ok: false, ms: null, detail: "bad address" };
  if (kind === "tcp") { const port = Math.max(1, Math.min(65535, +o.port || 80));
    // The name is looked up first, so the time is the TCP connection alone (it was the DNS lookup plus the connection,
    // which made a far DNS server look like a slow host and put the speed test servers out of order).
    let addr = host; if (!net.isIP(host)) { try { addr = (await dns.promises.lookup(host)).address; } catch (e) { return { ok: false, ms: null, detail: "name not found" }; } }
    return new Promise((res) => { const t1 = performance.now(), s = net.connect({ host: addr, port }); const fin = (ok, d) => { s.destroy(); res({ ok, ms: ok ? Math.round((performance.now() - t1) * 10) / 10 : null, detail: d }); };
      s.setTimeout(4000, () => fin(false, "no answer in 4 s")); s.on("connect", () => fin(true, `port ${port} open`)); s.on("error", (e) => fin(false, e.code === "ECONNREFUSED" ? `port ${port} closed` : e.code || e.message)); }); }
  if (kind === "snmp") { const r = await snmpGet(host, String(o.community || "public"), ["1.3.6.1.2.1.1.5.0", "1.3.6.1.2.1.1.3.0"]);
    if (!r.ok) return { ok: false, ms: null, detail: r.message }; const up = r.values["1.3.6.1.2.1.1.3.0"];
    return { ok: true, ms: Date.now() - t0, detail: `${r.values["1.3.6.1.2.1.1.5.0"] || "?"}, up ${typeof up === "number" ? fmtUp(up) : "?"}`, uptime: up }; }
  const r = await runCmd("ping", pingArgs(host), 5000); const m = r.out.match(/[=<]\s*([\d.]+)\s*ms/i);
  const alive = /ttl[=\s]/i.test(r.out) && !!m; return { ok: alive, ms: alive ? Math.round(+m[1]) : null, detail: alive ? "reply" : /could not find|unknown host|cannot resolve|not known/i.test(r.out + r.err) ? "name not found" : "no reply" };
}
const fmtUp = (ticks) => { const s = Math.floor(ticks / 100), d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60; return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`; };

// ---------- SNMP v2c GET (just enough for the uptime monitor and a quick "what is this device") ----------
const tlv = (tag, body) => { const len = body.length; const l = len < 128 ? Buffer.from([len]) : len < 256 ? Buffer.from([0x81, len]) : Buffer.from([0x82, len >> 8, len & 255]); return Buffer.concat([Buffer.from([tag]), l, body]); };
const berInt = (n) => { const b = []; let x = n; do { b.unshift(x & 255); x = Math.floor(x / 256); } while (x > 0); if (b[0] & 0x80) b.unshift(0); return tlv(0x02, Buffer.from(b)); };
const berOid = (oid) => { const p = oid.split(".").map(Number), out = [40 * p[0] + p[1]];
  for (const n of p.slice(2)) { const s = []; let x = n; s.unshift(x & 127); x = Math.floor(x / 128); while (x > 0) { s.unshift((x & 127) | 128); x = Math.floor(x / 128); } out.push(...s); }
  return tlv(0x06, Buffer.from(out)); };
function snmpPacket(community, reqId, oids, pdu = 0xa0, values = null) {
  const binds = oids.map((o, i) => tlv(0x30, Buffer.concat([berOid(o), values ? values[i] : Buffer.from([0x05, 0x00])])));
  return tlv(0x30, Buffer.concat([berInt(1), tlv(0x04, Buffer.from(community)), tlv(pdu, Buffer.concat([berInt(reqId), berInt(0), berInt(0), tlv(0x30, Buffer.concat(binds))]))]));
}
function readTlv(b, i) { const tag = b[i]; let len = b[i + 1], off = i + 2; if (len & 0x80) { const n = len & 127; len = 0; for (let k = 0; k < n; k++) len = len * 256 + b[off + k]; off += n; } return { tag, start: off, end: off + len }; }
const children = (b, t) => { const out = []; for (let i = t.start; i < t.end;) { const c = readTlv(b, i); out.push(c); i = c.end; } return out; };
const decOid = (b, t) => { const s = b.subarray(t.start, t.end), p = [Math.floor(s[0] / 40), s[0] % 40]; let x = 0; for (const c of s.subarray(1)) { x = x * 128 + (c & 127); if (!(c & 128)) { p.push(x); x = 0; } } return p.join("."); };
const decUint = (b, t) => { let x = 0; for (let i = t.start; i < t.end; i++) x = x * 256 + b[i]; return x; };
function parseSnmp(buf) {
  const top = readTlv(buf, 0), [ver, comm, pdu] = children(buf, top), [rid, est, , vbl] = children(buf, pdu);
  const values = {}; for (const vb of children(buf, vbl)) { const [o, v] = children(buf, vb); const oid = decOid(buf, o);
    values[oid] = v.tag === 0x04 ? buf.subarray(v.start, v.end).toString("utf8").replace(/[^\x20-\x7e\t\r\n\u00a0-\uffff]/g, "") : [0x02, 0x41, 0x42, 0x43, 0x46].includes(v.tag) ? decUint(buf, v) : v.tag === 0x06 ? decOid(buf, v) : v.tag === 0x40 ? [...buf.subarray(v.start, v.end)].join(".") : null; }
  return { version: decUint(buf, ver), community: buf.subarray(comm.start, comm.end).toString(), pdu: pdu.tag, reqId: decUint(buf, rid), error: decUint(buf, est), values };
}
function snmpGet(host, community, oids, ms = 3000, port = 161) {
  const not = require("./fips").refuse("snmp"); if (not) return Promise.resolve(not);
  return new Promise((resolve) => { const s = dgram.createSocket(net.isIPv6(host) ? "udp6" : "udp4"), reqId = Math.floor(Math.random() * 0x7fffffff); let done = false;
    const fin = (r) => { if (done) return; done = true; clearTimeout(t); try { s.close(); } catch (e) {} resolve(r); };
    const t = setTimeout(() => fin({ ok: false, message: "no SNMP answer (wrong community, or SNMP is off)" }), ms);
    s.on("message", (m) => { try { const p = parseSnmp(m); if (p.reqId !== reqId) return; fin(p.error ? { ok: false, message: `SNMP error ${p.error}` } : { ok: true, values: p.values }); } catch (e) { fin({ ok: false, message: "The SNMP answer couldn't be read." }); } });
    s.on("error", (e) => fin({ ok: false, message: e.message }));
    s.send(snmpPacket(community, reqId, oids), port, host, (e) => { if (e) fin({ ok: false, message: e.code === "ENOTFOUND" ? "name not found" : e.message }); }); });
}
const SNMP_SYS = { "1.3.6.1.2.1.1.1.0": "description", "1.3.6.1.2.1.1.3.0": "uptime", "1.3.6.1.2.1.1.4.0": "contact", "1.3.6.1.2.1.1.5.0": "name", "1.3.6.1.2.1.1.6.0": "location" };
async function snmpSys(o) { const host = String(o.host || "").trim(); if (!isHost(host)) return { ok: false, message: "Type the device's address." };
  const r = await snmpGet(host, String(o.community || "public"), Object.keys(SNMP_SYS), 4000); if (!r.ok) return r;
  const out = {}; for (const [k, v] of Object.entries(SNMP_SYS)) out[v] = r.values[k]; if (typeof out.uptime === "number") out.uptimeText = fmtUp(out.uptime); return { ok: true, ...out }; }

function register(isApp) {
  const okFrom = (e) => isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL());
  const h = (ch, fn) => ipcMain.handle(ch, async (e, ...a) => { if (!okFrom(e)) return { ok: false, message: "not allowed" }; try { return await fn(e.sender, ...a); } catch (err) { return { ok: false, message: err.message }; } });
  h("look:dns", (wc, o) => dnsQuery(o || {}));
  h("look:dnsServers", () => ({ ok: true, servers: dns.getServers() }));
  h("look:rdap", (wc, o) => rdap(o || {}));
  h("look:blacklist", (wc, o) => blacklist(o || {}));
  h("look:tls", (wc, o) => tlsCheck(o || {}));
  h("look:smtp", (wc, id, o) => smtp(wc, String(id), o || {}));
  h("look:smtpStop", (wc, id) => { const s = smtpJobs.get(String(id)); if (s) s.destroy(); return { ok: true }; });
  h("look:thisPc", () => thisPc());
  h("look:probe", (wc, o) => probe(o || {}));
  h("look:snmp", (wc, o) => snmpSys(o || {}));
}
function closeFor() { for (const [, s] of smtpJobs) { try { s.destroy(); } catch (e) {} } smtpJobs.clear(); }

module.exports = { register, closeFor, _test: { dnsQuery, rdap, blacklist, tlsCheck, smtp, thisPc, probe, parseListen, gatewayOf, snmpPacket, parseSnmp, snmpGet, snmpSys, berOid, reverseName, adapters } };
