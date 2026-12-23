// Checks terminal.js without Electron: node scripts/test-terminal.cjs
// Two small SSH servers on this computer: a jump host that passes connections on, and a "device" with a shell.
const Module = require("module"), os = require("os"), fs = require("fs"), path = require("path"), net = require("net");
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "term-")), handlers = {};
const fake = { ipcMain: { handle: (ch, f) => { handlers[ch] = f; } }, app: { getPath: () => DATA } };
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
const { Server, utils } = require("ssh2");
const T = require("../electron/terminal.js"); T.register(() => true);
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const key = () => utils.generateKeyPairSync("ed25519").private;
// The user's key pair: the device accepts it, like a line in authorized_keys. A second copy is kept with a passphrase.
const USER = utils.generateKeyPairSync("ed25519", { comment: "test" }), USERPUB = utils.parseKey(USER.public);
const ENC = utils.generateKeyPairSync("ed25519", { passphrase: "secret", cipher: "aes256-cbc", rounds: 16 }), ENCPUB = utils.parseKey(ENC.public);
const keyFile = path.join(DATA, "id_ed25519"), encFile = path.join(DATA, "id_enc"), junkFile = path.join(DATA, "not-a-key.txt");
fs.writeFileSync(keyFile, USER.private); fs.writeFileSync(encFile, ENC.private); fs.writeFileSync(junkFile, "hello");
const pubOk = (ctx) => [USERPUB, ENCPUB].some((pk) => ctx.key.algo === pk.type && Buffer.compare(ctx.key.data, pk.getPublicSSH()) === 0
  && (!ctx.signature || pk.verify(ctx.blob, ctx.signature, ctx.hashAlgo) === true));
const auth = (ctx) => (ctx.method === "password" && ctx.password === "pw" ? ctx.accept() : ctx.method === "publickey" && pubOk(ctx) ? ctx.accept() : ctx.reject(["password", "publickey"]));
// The device: a shell that says hello. oldOnly: it offers only an old key exchange (like an old switch).
function device(oldOnly) {
  const srv = new Server({ hostKeys: [utils.generateKeyPairSync("rsa", { bits: 2048 }).private], ...(oldOnly ? { algorithms: { kex: ["diffie-hellman-group14-sha1"] } } : {}) }, (c) => {
    c.on("error", () => {}); c.on("authentication", auth).on("ready", () => c.on("session", (acc) => { const s = acc(); s.on("pty", (a) => a && a()); s.on("shell", (a) => { const st = a(); st.write("hello from the device\r\n"); st.on("data", (d) => { if (d[0] === 0xfe) st.write(d.subarray(1)); }); }); }));
  });
  return new Promise((res) => srv.listen(0, "127.0.0.1", () => res(srv)));
}
// The jump host: lets a signed-in user open a channel to another address (direct-tcpip), like a bastion.
function jump() {
  const srv = new Server({ hostKeys: [key()] }, (c) => {
    c.on("error", () => {}); c.on("authentication", auth).on("ready", () => c.on("tcpip", (acc, _rej, info) => { const sock = net.connect(info.destPort, info.destIP, () => { const ch = acc(); ch.pipe(sock).pipe(ch); }); }));
  });
  return new Promise((res) => srv.listen(0, "127.0.0.1", () => res(srv)));
}
const wc = () => { const got = [], bin = []; return { got, bin, isDestroyed: () => false, send: (ch, id, d) => { if (ch === "term:data") got.push(d); if (ch === "term:bin") bin.push(...d); } }; };
const open = (w, id, opts) => handlers["term:open"]({ sender: w, senderFrame: { url: "https://netconfig.invalid/index.html" } }, id, opts);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const dev = await device(false), old = await device(true), j = await jump();
  const P = (s) => s.address().port;
  let w = wc(), r = await open(w, "a", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", password: "pw" }); await wait(400);
  ok(r.ok && w.got.join("").includes("hello from the device"), "SSH straight to the device");
  ok(/\[key exchange mlkem768x25519-sha256 \(post-quantum\)/.test(w.got.join("")), "the post-quantum hybrid key exchange (ML-KEM-768 + X25519) is used first, and the terminal says so");
  // Binary mode (Zmodem/Xmodem): bytes that are not text come back as they are. The test shell echoes what follows 0xFE.
  const ev = { sender: w }, BYTES = [0x00, 0x80, 0xff, 0x8a, 0x18, 0x11, 0xc3];
  handlers["term:binary"](ev, "a", true); handlers["term:writeBin"](ev, "a", Uint8Array.from([0xfe, ...BYTES])); await wait(300);
  ok(w.bin.length === BYTES.length && w.bin.every((x, i) => x === BYTES[i]), "SSH binary mode: bytes go both ways unchanged");
  handlers["term:binary"](ev, "a", false); w.got.length = 0; handlers["term:writeBin"](ev, "a", Buffer.from("\xfeback to text", "latin1")); await wait(300);
  ok(w.got.join("") === "back to text", "with binary mode off it is text again");
  handlers["term:close"]({ sender: w }, "a");
  // Telnet binary: 0xFF is sent doubled and comes back single.
  { let seen = []; const tsrv = net.createServer((c) => { c.on("data", (d) => { seen.push(...d); if (d.includes(0x41)) c.write(Buffer.from([0x01, 0xff, 0xff, 0x02])); }); });
    await new Promise((res) => tsrv.listen(0, "127.0.0.1", res));
    const tw = wc(); r = await open(tw, "tb", { proto: "telnet", host: "127.0.0.1", port: tsrv.address().port }); await wait(200);
    handlers["term:binary"]({ sender: tw }, "tb", true); handlers["term:writeBin"]({ sender: tw }, "tb", Uint8Array.from([0xff, 0x41])); await wait(300);
    ok(seen.join(",").endsWith("255,255,65") && tw.bin.join(",") === "1,255,2", "Telnet binary mode: 0xFF is escaped going out and comes back once");
    handlers["term:close"]({ sender: tw }, "tb"); tsrv.close(); }
  w = wc(); r = await open(w, "b", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", password: "pw", jump: { host: "127.0.0.1", port: P(j), user: "jumper", password: "pw" } }); await wait(400);
  ok(r.ok && /signed in to the jump host/.test(w.got.join("")) && w.got.join("").includes("hello from the device"), "SSH through the jump host reaches the device");
  handlers["term:close"]({ sender: w }, "b");
  r = await open(wc(), "c", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", password: "pw", jump: { host: "127.0.0.1", port: P(j), user: "jumper", password: "wrong" } });
  ok(!r.ok && /^Jump host .*not accepted/.test(r.message), `a wrong jump host password says so: ${r.message}`);
  r = await open(wc(), "d", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", jump: { host: "127.0.0.1", port: P(j) } });
  ok(!r.ok && /user name for the jump host/.test(r.message), "a jump host needs a user name");
  w = wc(); r = await open(w, "e", { proto: "ssh", host: "127.0.0.1", port: P(old), user: "admin", password: "pw" }); await wait(400);
  ok(r.ok && w.got.join("").includes("hello from the device"), "an old device connects when old SSH methods are on (the default)");
  { const r2 = await open(wc(), "pq", { proto: "ssh", host: "127.0.0.1", port: P(old), user: "admin", password: "pw", pqOnly: true });
    ok(!r2.ok && r2.code === "no_pq", `"Only post-quantum key exchange" refuses a device without it: ${r2.message}`);
    const pw = wc(), r3 = await open(pw, "pq2", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", password: "pw", pqOnly: true }); await wait(300);
    ok(r3.ok && /post-quantum/.test(pw.got.join("")), "and connects to one that has it"); handlers["term:close"]({ sender: pw }, "pq2"); }
  handlers["term:close"]({ sender: w }, "e");
  r = await open(wc(), "f", { proto: "ssh", host: "127.0.0.1", port: P(old), user: "admin", password: "pw", oldSsh: false });
  ok(!r.ok && /couldn't be agreed/.test(r.message), `with old SSH methods off, the old device is refused: ${r.message}`);
  // A changed key on the jump host is refused and names the jump host.
  const known = JSON.parse(fs.readFileSync(path.join(DATA, "known-hosts.json"), "utf8")); known[`127.0.0.1:${P(j)}`] = "SHA256:not-this-one"; fs.writeFileSync(path.join(DATA, "known-hosts.json"), JSON.stringify(known));
  r = await open(wc(), "g", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", password: "pw", jump: { host: "127.0.0.1", port: P(j), user: "jumper", password: "pw" } });
  ok(!r.ok && r.code === "hostkey_changed" && r.host === `127.0.0.1:${P(j)}`, "a changed jump host key is refused, naming the jump host");
  // Sign in with a key file instead of a password.
  w = wc(); r = await open(w, "k1", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", auth: "key", keyPath: keyFile }); await wait(400);
  ok(r.ok && w.got.join("").includes("hello from the device"), "SSH with a key file (no password)");
  handlers["term:close"]({ sender: w }, "k1");
  r = await open(wc(), "k2", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", auth: "key", keyPath: encFile });
  ok(!r.ok && r.code === "need_passphrase", "a key with a passphrase asks for it");
  r = await open(wc(), "k3", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", auth: "key", keyPath: encFile, passphrase: "nope" });
  ok(!r.ok && r.code === "bad_passphrase", `a wrong passphrase says so: ${r.message}`);
  w = wc(); r = await open(w, "k4", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", auth: "key", keyPath: encFile, passphrase: "secret" }); await wait(400);
  ok(r.ok && w.got.join("").includes("hello from the device"), "a key with the right passphrase signs in");
  handlers["term:close"]({ sender: w }, "k4");
  r = await open(wc(), "k5", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", auth: "key", keyPath: junkFile });
  ok(!r.ok && r.code === "key_unreadable", "a file that isn't a key is refused");
  await handlers["term:forget"]({ senderFrame: { url: "https://netconfig.invalid/" } }, "127.0.0.1", P(j));
  w = wc(); r = await open(w, "k6", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", auth: "key", keyPath: keyFile, jump: { host: "127.0.0.1", port: P(j), user: "jumper", password: "pw" } }); await wait(400);
  ok(r.ok && w.got.join("").includes("hello from the device"), "a key file to the device, through a jump host with a password");
  handlers["term:close"]({ sender: w }, "k6");
  // The SSH agent: only when this computer has ssh-agent (it is started for the test, with the key added).
  const { execFileSync } = require("child_process"); let agentOut = "";
  try { agentOut = execFileSync("ssh-agent", ["-s"], { encoding: "utf8" }); } catch (e) {}
  const sock = (agentOut.match(/SSH_AUTH_SOCK=([^;]+)/) || [])[1], apid = (agentOut.match(/SSH_AGENT_PID=(\d+)/) || [])[1];
  if (sock) {
    fs.chmodSync(keyFile, 0o600); execFileSync("ssh-add", [keyFile], { env: { ...process.env, SSH_AUTH_SOCK: sock }, stdio: "ignore" });
    const before = process.env.SSH_AUTH_SOCK; process.env.SSH_AUTH_SOCK = sock;
    w = wc(); r = await open(w, "ag", { proto: "ssh", host: "127.0.0.1", port: P(dev), user: "admin", auth: "agent" }); await wait(400);
    ok(r.ok && w.got.join("").includes("hello from the device"), "SSH with the SSH agent");
    handlers["term:close"]({ sender: w }, "ag");
    if (before === undefined) delete process.env.SSH_AUTH_SOCK; else process.env.SSH_AUTH_SOCK = before; try { process.kill(+apid); } catch (e) {}
  } else console.log("  - ssh-agent is not on this computer: the agent test is skipped");
  // A device that asks for the password and a one-time code (keyboard-interactive, like a jump host with MFA).
  { let seen = null; const mfa = new Server({ hostKeys: [key()] }, (c) => { c.on("error", () => {});
      c.on("authentication", (ctx) => { if (ctx.method !== "keyboard-interactive") return ctx.reject(["keyboard-interactive"]);
        ctx.prompt([{ prompt: "Password: ", echo: false }, { prompt: "Verification code: ", echo: true }], "Two-step sign-in", (ans) => { seen = ans; ans[0] === "pw" && ans[1] === "492039" ? ctx.accept() : ctx.reject(); }); })
      .on("ready", () => c.on("session", (acc) => { const s = acc(); s.on("pty", (a) => a && a()); s.on("shell", (a) => a().write("mfa ok\r\n")); })); });
    await new Promise((res) => mfa.listen(0, "127.0.0.1", res));
    let asked = null; const mw = wc(); const send0 = mw.send; mw.send = (ch, id, d) => { if (ch === "term:prompt") { asked = d; handlers["term:answer"]({ senderFrame: { url: "https://netconfig.invalid/" } }, id, ["492039"]); } else send0(ch, id, d); };
    r = await open(mw, "mfa", { proto: "ssh", host: "127.0.0.1", port: mfa.address().port, user: "admin", password: "pw" }); await wait(300);
    ok(r.ok && asked && asked.prompts.length === 1 && /Verification code/.test(asked.prompts[0].prompt) && asked.prompts[0].echo === true && /Two-step/.test(asked.instructions), "a one-time code prompt is asked in the terminal; the password answers the password prompt");
    ok(r.ok && mw.got.join("").includes("mfa ok") && seen && seen[1] === "492039", "the code typed is sent and the device lets the user in");
    handlers["term:close"]({ sender: mw }, "mfa"); mfa.close(); }
  // A FIDO2 security key goes through this computer's OpenSSH; a stand-in ssh asks for the PIN and shows the touch notice.
  { process.env.NC_SSH_BIN = path.join(__dirname, "fake-ssh.cjs"); let asked = null;
    const fw = wc(); const s0 = fw.send; fw.send = (ch, id, d) => { if (ch === "term:prompt") { asked = d; handlers["term:answer"]({ senderFrame: { url: "https://netconfig.invalid/" } }, id, ["2468"]); } else s0(ch, id, d); };
    r = await open(fw, "fido", { proto: "ssh", host: "10.0.0.9", port: 2200, user: "netops", auth: "fido", keyPath: "/home/me/.ssh/id_ed25519_sk" }); await wait(1500);
    const txt = fw.got.join("");
    ok(r.ok && asked && /Enter PIN for ED25519-SK/.test(asked.prompts[0].prompt), "a security key session asks for the key's PIN in the terminal");
    ok(/Confirm user presence/.test(txt), "the 'touch your key' notice is shown");
    ok(/welcome pin=2468 args=-tt -p 2200 .*-i \/home\/me\/.ssh\/id_ed25519_sk .*-l netops 10.0.0.9/.test(txt), "OpenSSH gets the PIN, the key file, the user, the port and the host");
    handlers["term:write"]({ sender: fw }, "fido", "show clock\r"); await wait(300);
    ok(/echo:show clock/.test(fw.got.join("")), "typing goes to the OpenSSH session");
    handlers["term:close"]({ sender: fw }, "fido"); delete process.env.NC_SSH_BIN; }
  // Enterprise sign-ins (roadmap Must 7) go through the same OpenSSH path, each with its own options.
  { process.env.NC_SSH_BIN = path.join(__dirname, "fake-ssh.cjs");
    const S = require("../electron/sysssh.js"), certKey = path.join(DATA, "id_ca_user"), lib = path.join(DATA, "opensc-pkcs11.so");
    fs.writeFileSync(certKey, "k"); fs.writeFileSync(certKey + "-cert.pub", "ssh-ed25519-cert-v01@openssh.com AAAA test"); fs.writeFileSync(lib, "");
    const run = async (id, extra) => { const w = wc(); const s0 = w.send; w.send = (ch, i, d) => { if (ch === "term:prompt") handlers["term:answer"]({ senderFrame: { url: "https://netconfig.invalid/" } }, i, ["1357"]); else s0(ch, i, d); };
      const r = await open(w, id, { proto: "ssh", host: "10.0.0.9", port: 22, user: "netops", ...extra }); await wait(900); handlers["term:close"]({ sender: w }, id); return { r, txt: w.got.join("") }; };
    let x = await run("cert", { auth: "cert", keyPath: certKey });
    ok(x.r.ok && x.txt.includes(`-i ${certKey} -o CertificateFile=${certKey}-cert.pub -o IdentitiesOnly=yes -o PreferredAuthentications=publickey,keyboard-interactive`), "an SSH certificate session gives OpenSSH the key and its -cert.pub");
    x = await run("cert2", { auth: "cert", keyPath: certKey, certPath: path.join(DATA, "nope-cert.pub") });
    ok(!x.r.ok && x.r.code === "cert_missing", "a certificate file that isn't there is refused before connecting");
    x = await run("card", { auth: "pkcs11", pkcs11: lib });
    ok(x.r.ok && x.txt.includes(`-o PKCS11Provider=${lib}`) && /welcome pin=1357/.test(x.txt), "a smart card session gives OpenSSH the PKCS#11 library, and the card's PIN is asked in the terminal");
    x = await run("card2", { auth: "pkcs11", pkcs11: path.join(DATA, "missing.so") });
    ok(!x.r.ok && x.r.code === "no_pkcs11", "a PKCS#11 library that isn't there is refused with a clear message");
    ok(S.findPkcs11("darwin", (p) => p === "/opt/homebrew/lib/opensc-pkcs11.so") === "/opt/homebrew/lib/opensc-pkcs11.so" && S.findPkcs11("win32", () => false) === "", "OpenSC's library is found where its installer puts it");
    x = await run("krb", { auth: "kerberos", delegate: true });
    ok(x.r.ok && x.txt.includes("-o GSSAPIAuthentication=yes -o GSSAPIDelegateCredentials=yes -o PreferredAuthentications=gssapi-with-mic,keyboard-interactive,password"), "a Kerberos session turns on GSSAPI and passes the ticket on when asked");
    const k1 = S.kerberosStatus(() => "Ticket cache: FILE:/tmp/krb5cc_1000\nDefault principal: max@CORP.EXAMPLE\n\nValid starting  Expires  Service principal\n"), k2 = S.kerberosStatus(() => { const e = new Error("klist: No credentials cache found"); e.status = 1; throw e; });
    ok(k1.ok && k1.principal === "max@CORP.EXAMPLE" && !k2.ok, "Check my ticket reads klist: the principal when there is a ticket, none when there isn't");
    delete process.env.NC_SSH_BIN; }
  // X11 forwarding: the device opens an X11 channel; NetConfig joins it to the local X server (a socket here).
  { const xpath = path.join(DATA, "X:0"); let xgot = ""; const xs = net.createServer((c) => { c.on("data", (d) => { xgot += d; c.write("X server says hi"); }); });
    await new Promise((res) => xs.listen(xpath, res));
    let reqX = null, xback = "";
    const xd = new Server({ hostKeys: [key()] }, (c) => { c.on("error", () => {}); c.on("authentication", auth).on("ready", () => c.on("session", (acc) => { const s = acc(); s.on("pty", (a) => a && a());
      s.on("x11", (a, _r, info) => { reqX = info; a && a(); });
      s.on("shell", (a) => { a().write("x11 ready\r\n"); setTimeout(() => c.x11("127.0.0.1", 40000, (err, ch) => { if (err) return; ch.write("xclock wants a window"); ch.on("data", (d) => { xback += d; }); }), 200); }); })); });
    await new Promise((res) => xd.listen(0, "127.0.0.1", res));
    const xw = wc(); r = await open(xw, "x11", { proto: "ssh", host: "127.0.0.1", port: xd.address().port, user: "admin", password: "pw", x11: true, display: xpath }); await wait(1000);
    ok(r.ok && reqX && /X11 forwarding to/.test(xw.got.join("")), "X11 forwarding is asked for when the session has it on");
    ok(xgot === "xclock wants a window" && xback === "X server says hi", "a graphical program's X11 channel reaches this computer's X server, both ways");
    handlers["term:close"]({ sender: xw }, "x11"); xd.close(); xs.close(); }
  dev.close(); old.close(); j.close();
  console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
})();
