// node scripts/test-diag.cjs: MTR parsing, TLS grading, the self-signed certificate, syslog rules with TCP input and
// per-host files, the SFTP / SCP / HTTP file server and the status page (electron/diag.js), all on this computer.
const Module = require("module"); const os = require("os"), fs = require("fs"), path = require("path");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nc-diag-"));
const fake = { ipcMain: { handle() {} }, app: { getPath: () => tmp }, Notification: { isSupported: () => false } };
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
const { _test: T, syslogIn } = require("../electron/diag.js");
const net = require("net"), tls = require("tls"), http = require("http"), https = require("https");
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const ev = []; const wc = { isDestroyed: () => false, send: (...a) => ev.push(a) };
const get = (mod, url, opts = {}) => new Promise((res, rej) => { const rq = mod.request(url, { rejectUnauthorized: false, ...opts }, (r) => { const b = []; r.on("data", (d) => b.push(d)); r.on("end", () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(b) })); }); rq.on("error", rej); if (opts.body) rq.write(opts.body); rq.end(); });

(async () => {
  console.log("MTR");
  const win = "Tracing route to 1.1.1.1 over a maximum of 30 hops\r\n\r\n  1    <1 ms    <1 ms    <1 ms  192.168.1.1\r\n  2     *        *        *     Request timed out.\r\n  3     9 ms     8 ms     9 ms  10.20.0.1\r\n  4    12 ms    11 ms    12 ms  1.1.1.1\r\n\r\nTrace complete.";
  const r1 = T.parseRoute(win); ok(r1.length === 4 && r1[0].ip === "192.168.1.1" && r1[1].ip === "" && r1[3].ip === "1.1.1.1", "Windows tracert: 4 hops, the silent one kept");
  const lin = "traceroute to 8.8.8.8 (8.8.8.8), 30 hops max, 60 byte packets\n 1  10.0.0.1  0.412 ms\n 2  *\n 3  72.14.0.1  4.1 ms\n 4  8.8.8.8  5.2 ms";
  const r2 = T.parseRoute(lin); ok(r2.length === 4 && r2[2].ip === "72.14.0.1" && r2[1].ip === "", "Linux / macOS traceroute -n: 4 hops");
  ok(T.pingTimeOf("Reply from 1.1.1.1: bytes=32 time=12ms TTL=57") === 12 && T.pingTimeOf("64 bytes from 1.1.1.1: icmp_seq=1 ttl=57 time=11.4 ms") === 11.4 && T.pingTimeOf("Reply from 10.0.0.1: bytes=32 time<1ms TTL=64") === 1, "ping times read on Windows, Linux and macOS");

  console.log("TLS grade (SSL Labs rules, March 2025)");
  const good = { host: "x", protocols: { TLSv1: false, "TLSv1.1": false, "TLSv1.2": true, "TLSv1.3": true }, ciphers: ["TLS_AES_128_GCM_SHA256", "ECDHE-RSA-AES128-GCM-SHA256"], keyType: "RSA", keyBits: 2048, hsts: { on: true, maxAge: 31536000 }, ocspStapled: true, ct: true, days: 200 };
  ok(T.gradeTls(good).grade === "A+", "TLS 1.2 + 1.3, forward secrecy, AEAD, HSTS a year: A+");
  ok(T.gradeTls({ ...good, hsts: { on: false } }).grade === "A-", "no HSTS: A-");
  ok(T.gradeTls({ ...good, protocols: { ...good.protocols, "TLSv1.3": false } }).grade === "A-", "no TLS 1.3: A- (capped since 2025)");
  ok(T.gradeTls({ ...good, protocols: { ...good.protocols, TLSv1: true } }).grade === "B", "TLS 1.0 still on: B");
  ok(T.gradeTls({ ...good, protocols: { ...good.protocols, TLSv1: true, "TLSv1.3": false } }).grade === "C", "TLS 1.0 and no TLS 1.3: C");
  ok(T.gradeTls({ ...good, ciphers: [...good.ciphers, "RC4-SHA"] }).grade === "C", "RC4 accepted: C");
  ok(T.gradeTls({ ...good, ciphers: ["AES128-SHA"] }).grade === "B", "no forward secrecy, no AEAD: B");
  ok(T.gradeTls({ ...good, chainIncomplete: true }).grade === "B", "incomplete chain: B");
  ok(T.gradeTls({ ...good, expired: true }).grade === "T" && T.gradeTls({ ...good, selfSigned: true }).grade === "T" && T.gradeTls({ ...good, mismatch: true }).grade === "M", "expired or self-signed: T; wrong name: M");
  ok(T.gradeTls({ ...good, keyBits: 1024 }).grade === "B", "RSA 1024-bit key: B");
  ok(T.gradeTls({ ...good, ocspStapled: false, ct: false }).warnings.length === 2, "no OCSP stapling and no CT are warnings");
  ok(JSON.stringify(T.splitTarget("https://10.0.0.1:8443/login")) === '{"host":"10.0.0.1","port":8443}', "https://10.0.0.1:8443/login → 10.0.0.1 port 8443");

  console.log("Self-signed certificate");
  const c = T.selfSigned("netconfig.test", ["127.0.0.1", "localhost"]);
  const x = new (require("crypto").X509Certificate)(c.cert);
  ok(/CN=netconfig.test/.test(x.subject) && /IP Address:127.0.0.1/.test(x.subjectAltName) && /DNS:localhost/.test(x.subjectAltName), "Node reads it: CN and the names it covers");
  ok(x.verify(x.publicKey), "its signature checks out");
  const ts = tls.createServer({ key: c.key, cert: c.cert }, (s) => s.end()); await new Promise((r) => ts.listen(0, "127.0.0.1", r));
  const g = await T.tlsGrade(wc, "g1", { host: `127.0.0.1:${ts.address().port}` }); ts.close();
  ok(g.ok && g.protocols["TLSv1.2"] && g.protocols["TLSv1.3"] && g.ciphers.length > 0, `a live TLS server is probed: TLS 1.2 and 1.3, ${g.ciphers.length} cipher suites`);
  ok(g.ok && g.grade === "T" && g.selfSigned, "a self-signed server gets T, like SSL Labs");

  console.log("Syslog rules, TCP input and per-host files");
  const dir = fs.mkdtempSync(path.join(tmp, "logs-"));
  T.syslogConfig({ perHost: true, dir, rules: [{ id: "r1", name: "Link down", pattern: "%LINK-3-UPDOWN.*down", action: "alert" }, { id: "r2", name: "Noise", pattern: "LINEPROTO", action: "ignore" }, { id: "r3", name: "Core", host: "10.9.9.*", minSev: 4, action: "highlight", color: "#f00" }, { id: "r4", pattern: "(", action: "alert" }] });
  ok(T.sx.rules.length === 3, "a rule with a broken regex is left out, the other three kept");
  const m1 = syslogIn("<187>Dec 21 10:00:00 sw1 %LINK-3-UPDOWN: Interface Gi1/0/1, changed state to down", "10.1.1.1");
  ok(m1 && m1.rules.includes("Link down") && m1.severity === "err", "a link-down message matches the alert rule (severity err)");
  ok(syslogIn("<189>%LINEPROTO-5-UPDOWN: Line protocol on Interface Gi1/0/1, changed state to down", "10.1.1.1") === null, "an ignore rule drops LINEPROTO noise");
  const m3 = syslogIn("<188>%SYS-4-CONFIG: something", "10.9.9.5"), m4 = syslogIn("<190>%SYS-6-LOGOUT: bye", "10.9.9.5");
  ok(m3.color === "#f00" && !m4.color, "the host rule highlights warning or worse from 10.9.9.*, not info");
  await new Promise((r) => setTimeout(r, 100));
  const hostFile = path.join(dir, "10.1.1.1.log");
  ok(fs.existsSync(hostFile) && /UPDOWN/.test(fs.readFileSync(hostFile, "utf8")) && !/LINEPROTO/.test(fs.readFileSync(hostFile, "utf8")), "10.1.1.1 has its own log file, without the ignored line");
  const got = [], x2 = await T.syslogExtrasStart({ tcp: true, tcpPort: 15140, tls: true, tlsPort: 16514, perHost: false, rules: [] }, (m) => got.push(m));
  ok(x2.tcp === 15140 && x2.tls === 16514, "TCP and TLS input listen");
  await new Promise((r) => { const s = net.connect(15140, "127.0.0.1", () => { const m = "<13>octet counted hello"; s.write(`${m.length} ${m}`); s.end("<14>line framed one\n<14>line framed two\n"); }); s.on("close", r); });
  await new Promise((r) => { const s = tls.connect({ port: 16514, host: "127.0.0.1", rejectUnauthorized: false }, () => { const m = "<11>over TLS (RFC 5425) hello"; s.end(`${m.length} ${m}`); }); s.on("close", r); });
  await new Promise((r) => setTimeout(r, 200));
  ok(got.length === 4 && got[0].text === "octet counted hello" && got[2].text === "line framed two" && got[3].proto === "tls" && got[3].severity === "err", `TCP octet counting, newline framing and TLS all arrive (${got.map((m) => m.text).join(" | ")})`);
  T.syslogExtrasStop();

  console.log("File server: HTTP, HTTPS, SFTP, SCP");
  const root = fs.mkdtempSync(path.join(tmp, "files-")); fs.writeFileSync(path.join(root, "cat9k.bin"), Buffer.alloc(300000, 7));
  let r = await T.fsStart(wc, { root, sftp: true, sshPort: 12222, http: true, httpPort: 18080, https: true, httpsPort: 18443, user: "admin", password: "secret1" });
  ok(r.ok && r.ssh === 12222 && r.http === 18080 && r.https === 18443, "SFTP/SCP, HTTP and HTTPS start on one folder");
  let h = await get(http, "http://127.0.0.1:18080/cat9k.bin"); ok(h.status === 401, "HTTP asks for the user name and password");
  const auth = { headers: { Authorization: "Basic " + Buffer.from("admin:secret1").toString("base64") } };
  h = await get(http, "http://127.0.0.1:18080/cat9k.bin", auth); ok(h.status === 200 && h.body.length === 300000, "HTTP sends the firmware (300 KB)");
  h = await get(http, "http://127.0.0.1:18080/cat9k.bin", { headers: { ...auth.headers, Range: "bytes=1000-" } }); ok(h.status === 206 && h.body.length === 299000, "a range request resumes part-way (206)");
  h = await get(http, "http://127.0.0.1:18080/../../etc/passwd", auth); ok(h.status === 404 || h.status === 403, "a path outside the folder is refused");
  h = await get(http, "http://127.0.0.1:18080/up.cfg", { method: "PUT", ...auth, body: "hostname sw1\n" }); ok(h.status === 201 && fs.readFileSync(path.join(root, "up.cfg"), "utf8") === "hostname sw1\n", "a device uploads its config with HTTP PUT");
  h = await get(https, "https://127.0.0.1:18443/", auth); ok(h.status === 200 && /cat9k\.bin/.test(h.body.toString()), "HTTPS lists the folder with the self-signed certificate");
  const { Client } = require("ssh2");
  const conn = new Client(); await new Promise((res, rej) => { conn.on("ready", res).on("error", rej).connect({ host: "127.0.0.1", port: 12222, username: "admin", password: "secret1" }); });
  const sftp = await new Promise((res, rej) => conn.sftp((e, s) => e ? rej(e) : res(s)));
  const list = await new Promise((res, rej) => sftp.readdir("/", (e, l) => e ? rej(e) : res(l))); ok(list.some((f) => f.filename === "cat9k.bin"), "SFTP lists the folder");
  const dl = path.join(tmp, "dl.bin"); await new Promise((res, rej) => sftp.fastGet("/cat9k.bin", dl, (e) => e ? rej(e) : res())); ok(fs.statSync(dl).size === 300000, "SFTP download (300 KB)");
  await new Promise((res, rej) => sftp.writeFile("/from-sftp.txt", "hello", (e) => e ? rej(e) : res())); ok(fs.readFileSync(path.join(root, "from-sftp.txt"), "utf8") === "hello", "SFTP upload");
  const esc = await new Promise((res) => sftp.readdir("/../..", (e, l) => res(e ? "refused" : l.map((f) => f.filename))));
  ok(esc === "refused" || (Array.isArray(esc) && esc.includes("cat9k.bin")), "SFTP stays inside the folder");
  // SCP from a device: "copy flash:run.cfg scp://…" runs "scp -t run.cfg" on the server.
  const scpUp = await new Promise((res) => conn.exec("scp -t run.cfg", (e, ch) => { const body = "interface Gi1/0/1\n", steps = [() => ch.write(`C0644 ${body.length} run.cfg\n`), () => { ch.write(body); ch.write(Buffer.from([0])); }, () => ch.end()]; let k = 0;
    ch.on("data", (d) => { if (d[0] === 0 && steps[k]) steps[k++](); }); ch.on("close", () => res(fs.existsSync(path.join(root, "run.cfg")) && fs.readFileSync(path.join(root, "run.cfg"), "utf8"))); }));
  ok(scpUp === "interface Gi1/0/1\n", "SCP upload (scp -t), as a switch's copy … scp:// does");
  const scpDown = await new Promise((res) => conn.exec("scp -f cat9k.bin", (e, ch) => { let buf = Buffer.alloc(0), hdr = null; ch.write(Buffer.from([0]));
    ch.on("data", (d) => { buf = Buffer.concat([buf, d]); if (!hdr) { const nl = buf.indexOf(10); if (nl < 0) return; hdr = buf.slice(0, nl).toString(); buf = buf.slice(nl + 1); ch.write(Buffer.from([0])); }
      if (hdr && buf.length >= +hdr.split(" ")[1] + 1) { ch.write(Buffer.from([0])); ch.end(); res({ hdr, n: buf.length - 1 }); } }); }));
  ok(/^C0644 300000 cat9k\.bin$/.test(scpDown.hdr) && scpDown.n === 300000, "SCP download (scp -f), as copy scp://… flash: does");
  conn.end();
  const bad = new Client(); const denied = await new Promise((res) => { bad.on("ready", () => res(false)).on("error", () => res(true)).connect({ host: "127.0.0.1", port: 12222, username: "admin", password: "nope" }); });
  ok(denied, "a wrong SSH password is refused");
  ok(T.fsStatus().sshFingerprint.startsWith("SHA256:") && /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(T.fsStatus().certSha256), "the SSH host key and HTTPS certificate fingerprints are shown to check");
  await T.fsStop();
  r = await T.fsStart(wc, { root, http: true, httpPort: 18081, readOnly: true }); h = await get(http, "http://127.0.0.1:18081/x.cfg", { method: "PUT", body: "x" }); ok(h.status === 403, "read-only: uploads refused"); await T.fsStop();
  r = await T.fsStart(wc, { root, sftp: true, sshPort: 12223, password: "" }); ok(!r.ok && /password/.test(r.message), "SFTP without a password is refused");

  console.log("DHCP provisioning (nettools.js)");
  { const N = require("../electron/nettools.js")._test;
    N.dhcp.cfg = { start: "10.0.0.100", count: 10, mask: "255.255.255.0", router: "10.0.0.1", dns: ["10.0.0.2"], domain: "", leaseSec: 3600, server: "10.0.0.2", tftp: "10.0.0.5", bootfile: "pxelinux.0", exclude: new Set(), reserved: { "aa:bb:cc:00:00:01": "10.0.0.50" },
      reservations: { "aa:bb:cc:00:00:01": { ip: "10.0.0.50", bootfile: "special.cfg" } }, extra: [{ code: 43, hex: "f1 04 0a 00 00 0a", vc: "Cisco AP" }, { code: 150, hex: "0a000005" }], archBoot: { "7": "ipxe.efi" } };
    const req = (mac, opts) => { const b = Buffer.alloc(300); b[0] = 1; Buffer.from(mac.split(":").map((x) => parseInt(x, 16))).copy(b, 28); b.writeUInt32BE(0x63825363, 236); let i = 240; for (const [c, v] of opts) { b[i++] = c; b[i++] = v.length; Buffer.from(v).copy(b, i); i += v.length; } b[i] = 255; return b; };
    const ap = N.dhcpOptions(N.dhcpReply(req("aa:bb:cc:00:00:09", [[53, [1]], [60, Buffer.from("Cisco AP c9120")]]), 2, "10.0.0.101"));
    ok(ap[43] && ap[43].toString("hex") === "f1040a00000a" && ap[150].toString("hex") === "0a000005", "a Cisco AP (vendor class Cisco AP) gets option 43 with the WLC address, and option 150");
    const pc = N.dhcpOptions(N.dhcpReply(req("aa:bb:cc:00:00:08", [[53, [1]], [60, Buffer.from("PXEClient:Arch:00007")], [93, [0, 7]]]), 2, "10.0.0.102"));
    ok(!pc[43] && pc[67].toString() === "ipxe.efi", "a UEFI x64 PXE client (arch 7) gets ipxe.efi and no AP option");
    const bios = N.dhcpOptions(N.dhcpReply(req("aa:bb:cc:00:00:07", [[53, [1]], [93, [0, 0]]]), 2, "10.0.0.103"));
    ok(bios[67].toString() === "pxelinux.0", "a BIOS PXE client gets the default boot file");
    const rs = N.dhcpOptions(N.dhcpReply(req("aa:bb:cc:00:00:01", [[53, [1]]]), 2, "10.0.0.50"));
    ok(rs[67].toString() === "special.cfg", "a reservation's own boot file wins"); }

  console.log("Uptime status page");
  r = await T.statusStart({ port: 18099, title: "Hotel status" }); ok(r.ok && r.urls.length >= 0, "status page starts");
  T.statusUpdate({ checks: [{ name: "Core switch", state: "up", uptime: 100, hist: [true, true] }, { name: "AP lobby", state: "blocked", parent: "Core switch" }, { name: "Firewall", state: "down", detail: "no reply" }] });
  h = await get(http, "http://127.0.0.1:18099/"); ok(h.status === 200 && /1 of 3 is down/.test(h.body) && /Unreachable \(parent down\)/.test(h.body) && /depends on Core switch/.test(h.body), "the page shows down, and the child behind a down parent");
  h = await get(http, "http://127.0.0.1:18099/status.json"); ok(JSON.parse(h.body).checks.length === 3, "status.json for other tools");
  T.statusStop();

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fail ? `\n${fail} FAILED` : "\nAll diag tests passed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
