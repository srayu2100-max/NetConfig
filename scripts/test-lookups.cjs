const Module = require("module"); const fake = { ipcMain: { handle() {} } };
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
// Checks lookups.js without Electron or the internet: node scripts/test-lookups.cjs
const { _test: T } = require("../electron/lookups.js");
const net = require("net"), tls = require("tls"), dgram = require("dgram"), { execFileSync } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path");
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };

// listening ports and the gateway, as each system prints them
const win = "  Proto  Local Address          Foreign Address        State           PID\r\n  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1044\r\n  TCP    10.0.0.5:52000         1.2.3.4:443            ESTABLISHED     900\r\n  TCP    [::]:445               [::]:0                 LISTENING       4\r\n  UDP    0.0.0.0:69             *:*                                    3120\r\n";
let L = T.parseListen(win, "win32", { 1044: "svchost.exe", 3120: "NetConfig.exe" });
ok(L.length === 3 && L[0].port === 69 && L[0].proto === "UDP" && L[0].proc === "NetConfig.exe" && L.some(r => r.port === 445 && r.addr === "::") && !L.some(r => r.port === 52000), "Windows netstat -ano: listening TCP and UDP with the program, not open connections");
const mac = "COMMAND   PID USER   FD   TYPE DEVICE SIZE/OFF NODE NAME\nrapportd  512 max    4u  IPv4 0x1      0t0  TCP *:49152 (LISTEN)\nsshd      90  root   3u  IPv6 0x2      0t0  TCP [::1]:22 (LISTEN)\nmDNSRespo 300 root   5u  IPv4 0x3      0t0  UDP *:5353\n";
L = T.parseListen(mac, "darwin"); ok(L.length === 3 && L.find(r => r.port === 22).proc === "sshd" && L.find(r => r.port === 5353).proto === "UDP", "Mac lsof: TCP listening and UDP ports with the program");
const lin = 'tcp   LISTEN 0      128          0.0.0.0:22        0.0.0.0:*    users:(("sshd",pid=812,fd=3))\nudp   UNCONN 0      0            0.0.0.0:68        0.0.0.0:*\n';
L = T.parseListen(lin, "linux"); ok(L.length === 2 && L.find(r => r.port === 22).proc === "sshd" && L.find(r => r.port === 22).pid === 812, "Linux ss -tulnp");
ok(T.gatewayOf("===\nIPv4 Route Table\n  Network Destination        Netmask          Gateway       Interface  Metric\n          0.0.0.0          0.0.0.0      192.168.1.1    192.168.1.20     25\n", "win32") === "192.168.1.1", "Windows route print: the default gateway");
ok(T.gatewayOf("Destination        Gateway            Flags\ndefault            10.0.0.1           UGScg\n", "darwin") === "10.0.0.1", "Mac netstat -rn: the default gateway");
ok(T.gatewayOf("default via 172.16.0.1 dev eth0 proto dhcp\n", "linux") === "172.16.0.1", "Linux ip route: the default gateway");
ok(T.reverseName("10.1.2.3") === "3.2.1.10.in-addr.arpa", "reverse name of an IP");

(async () => {
  // SNMP: a fake agent answers sysName and sysUpTime
  const ag = dgram.createSocket("udp4"); await new Promise(r => ag.bind(0, "127.0.0.1", r));
  ag.on("message", (m, ri) => { const q = T.parseSnmp(m); if (q.community !== "hotel") return;
    const str = (s) => Buffer.concat([Buffer.from([0x04, Buffer.byteLength(s)]), Buffer.from(s)]), ticks = (n) => Buffer.from([0x43, 4, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
    const oids = Object.keys(q.values), vals = oids.map(x => x.endsWith("1.5.0") ? str("SW-Lobby") : x.endsWith("1.3.0") ? ticks(9000000) : x.endsWith("1.1.0") ? str("Cisco IOS Software, C2960") : str(""));
    ag.send(T.snmpPacket("hotel", q.reqId, oids, 0xa2, vals), ri.port, ri.address); });
  const port = ag.address().port;
  let s = await T.snmpGet("127.0.0.1", "hotel", ["1.3.6.1.2.1.1.5.0", "1.3.6.1.2.1.1.3.0"], 2000, port);
  ok(s.ok && s.values["1.3.6.1.2.1.1.5.0"] === "SW-Lobby" && s.values["1.3.6.1.2.1.1.3.0"] === 9000000, "SNMP v2c GET: reads sysName and sysUpTime from an agent");
  s = await T.snmpGet("127.0.0.1", "wrong", ["1.3.6.1.2.1.1.5.0"], 800, port); ok(!s.ok && /community/.test(s.message), "SNMP with the wrong community: says so after the wait");
  ok(T.berOid("1.3.6.1.4.1.9.1.1208").toString("hex") === "06092b0601040109018938", "OID with numbers over 127 is encoded right");
  ag.close();

  // SMTP: a fake server with AUTH LOGIN that accepts a test email
  const got = []; const srv = net.createServer((c) => { c.write("220 mail.test ESMTP ready\r\n"); let buf = "", data = false, st = "";
    c.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\r\n")) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 2); got.push(l);
      if (data) { if (l === ".") { data = false; c.write("250 2.0.0 queued as ABC123\r\n"); } continue; }
      if (st === "u") { st = "p"; c.write("334 UGFzc3dvcmQ6\r\n"); continue; } if (st === "p") { st = ""; c.write(Buffer.from(l, "base64").toString() === "secret" ? "235 2.7.0 ok\r\n" : "535 5.7.8 bad\r\n"); continue; }
      if (/^EHLO/.test(l)) c.write("250-mail.test\r\n250-SIZE 1000000\r\n250 AUTH LOGIN\r\n"); else if (l === "AUTH LOGIN") { st = "u"; c.write("334 VXNlcm5hbWU6\r\n"); }
      else if (/^MAIL FROM/.test(l) || /^RCPT TO/.test(l)) c.write("250 ok\r\n"); else if (l === "DATA") { data = true; c.write("354 go\r\n"); } else if (l === "QUIT") { c.end("221 bye\r\n"); } else c.write("500 what\r\n"); } }); });
  await new Promise(r => srv.listen(0, "127.0.0.1", r)); const sp = srv.address().port, lines = [], wc = { isDestroyed: () => false, send: (ch, id, x) => lines.push(x) };
  let r = await T.smtp(wc, "j1", { host: "127.0.0.1", port: sp, security: "auto", user: "ops@hotel.test", pass: "secret", send: true, to: "it@hotel.test" });
  ok(r.ok && r.auth === "ok" && r.sent && !r.tls, "SMTP: greeting, EHLO, AUTH LOGIN and a test email accepted (no STARTTLS offered)");
  ok(!lines.some(l => /secret|c2VjcmV0/.test(l.text)) && lines.some(l => l.dir === "s" && /queued/.test(l.text)), "the password is never shown in the log; the server's lines are");
  ok(got.includes("Subject: NetConfig SMTP test"), "the test email has its subject");
  r = await T.smtp(wc, "j2", { host: "127.0.0.1", port: sp, security: "auto", user: "ops@hotel.test", pass: "nope" }); ok(!r.ok && r.auth === "failed" && /Login failed/.test(r.message), "SMTP: a wrong password says Login failed with the server's answer");
  r = await T.smtp(wc, "j3", { host: "127.0.0.1", port: sp, security: "starttls" }); ok(!r.ok && /STARTTLS/.test(r.message), "SMTP: STARTTLS asked for but not offered is an error");
  srv.close(); const closed = net.createServer(); await new Promise(r => closed.listen(0, "127.0.0.1", r)); const cp = closed.address().port; closed.close();
  r = await T.smtp(wc, "j4", { host: "127.0.0.1", port: cp }); ok(!r.ok && /refused/.test(r.message), "SMTP: a closed port says nothing listens there");

  // TLS certificate: a local server with a self-signed certificate
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tls-"));
  try { execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", dir + "/k.pem", "-out", dir + "/c.pem", "-days", "30", "-subj", "/CN=printer.hotel.test", "-addext", "subjectAltName=DNS:printer.hotel.test,IP:127.0.0.1"], { stdio: "ignore" });
    const ts = tls.createServer({ key: fs.readFileSync(dir + "/k.pem"), cert: fs.readFileSync(dir + "/c.pem") }, (c) => c.end()); await new Promise(r => ts.listen(0, "127.0.0.1", r));
    r = await T.tlsCheck({ host: `127.0.0.1:${ts.address().port}` });
    ok(r.ok && r.subject === "printer.hotel.test" && r.selfSigned && !r.trusted && r.days >= 28 && r.days <= 30 && r.names.includes("printer.hotel.test") && /TLS/.test(r.protocol), "Certificate check: name, days left, self-signed and not trusted, names, TLS version");
    ts.close();
    // SMTP with STARTTLS: the rest of the talk is encrypted
    const ctx = tls.createSecureContext({ key: fs.readFileSync(dir + "/k.pem"), cert: fs.readFileSync(dir + "/c.pem") });
    const st = net.createServer((raw) => { raw.write("220 tls.test ready\r\n"); let up = false;
      const talk = (c) => { let b = ""; c.on("data", (d) => { b += d; let i; while ((i = b.indexOf("\r\n")) >= 0) { const l = b.slice(0, i); b = b.slice(i + 2);
        if (/^EHLO/.test(l)) c.write(up ? "250-tls.test\r\n250 AUTH PLAIN\r\n" : "250-tls.test\r\n250 STARTTLS\r\n");
        else if (l === "STARTTLS" && !up) { c.write("220 go ahead\r\n"); c.removeAllListeners("data"); const s = new tls.TLSSocket(c, { isServer: true, secureContext: ctx }); up = true; talk(s); return; }
        else if (/^AUTH PLAIN /.test(l)) c.write(Buffer.from(l.slice(11), "base64").toString() === "\0ops\0pw" ? "235 ok\r\n" : "535 no\r\n"); else if (l === "QUIT") c.end("221 bye\r\n"); } }); };
      talk(raw); });
    await new Promise(r => st.listen(0, "127.0.0.1", r));
    const tl = [], twc = { isDestroyed: () => false, send: (ch, id, x) => tl.push(x) };
    r = await T.smtp(twc, "t1", { host: "127.0.0.1", port: st.address().port, user: "ops", pass: "pw" });
    ok(r.ok && r.tls && /TLS/.test(r.tlsVersion) && r.trusted === false && r.auth === "ok", "SMTP STARTTLS: upgrades to TLS, reports the untrusted certificate, then logs in with AUTH PLAIN");
    ok(tl.some(l => /AUTH PLAIN \*+/.test(l.text)) && !tl.some(l => /AG9wcwBwdw/.test(l.text)), "AUTH PLAIN is shown hidden in the log");
    st.close();
    const plain = net.createServer((c) => c.end("HTTP/1.1 400 Bad Request\r\n\r\n")); await new Promise(r => plain.listen(0, "127.0.0.1", r));
    r = await T.tlsCheck({ host: "127.0.0.1", port: plain.address().port }); ok(!r.ok, "Certificate check on a plain (non-TLS) port is an error: " + r.message); plain.close();
  } catch (e) { ok(false, "TLS test couldn't run: " + e.message); }
  r = await T.tlsCheck({ host: "bad host!" }); ok(!r.ok, "Certificate check refuses a bad name");

  // probes
  const tcp = net.createServer((c) => c.end()); await new Promise(r => tcp.listen(0, "127.0.0.1", r));
  r = await T.probe({ kind: "tcp", host: "127.0.0.1", port: tcp.address().port }); ok(r.ok && r.ms != null, "Monitor TCP probe: an open port is up"); tcp.close();
  r = await T.probe({ kind: "tcp", host: "127.0.0.1", port: cp }); ok(!r.ok && /closed/.test(r.detail), "Monitor TCP probe: a closed port is down");
  const pc = await T.thisPc(); ok(pc.ok && Array.isArray(pc.adapters) && pc.adapters.length > 0 && Array.isArray(pc.dns), "This computer: adapters and DNS servers are read");
  r = await T.dnsQuery({ name: "localhost", type: "A", server: "not-an-ip" }); ok(!r.ok && /IP address/.test(r.message), "DNS lookup refuses a DNS server that isn't an IP");
  console.log(fail ? `\n${fail} failed` : "\nall passed"); process.exit(fail ? 1 : 0);
})();
