// SSH through this computer's own OpenSSH client (ssh), for the enterprise sign-ins the built-in SSH can't do
// (roadmap Must 7, after SecureCRT's list):
// - fido: FIDO2 security keys (sk-ssh-ed25519@openssh.com and sk-ecdsa keys, OpenSSH 8.2 or later).
// - cert: an OpenSSH user certificate (key-cert.pub signed by the company's SSH CA, as Teleport, Vault, step-ca and
//   Smallstep issue), next to its private key, or in the SSH agent.
// - pkcs11: a smart card or token through its PKCS#11 library (PIV/CAC cards, YubiKey PIV, SafeNet/Thales eToken);
//   OpenSC's library is found by itself. The card's PIN is asked in NetConfig. A certificate for the card's key can go
//   with it.
// - kerberos: GSSAPI with the Kerberos ticket this computer already has (kinit on Mac and Linux, the Windows domain
//   sign-in), optionally passing the ticket on to the device.
// OpenSSH talks to the key, card or ticket itself; every question it has (a PIN, "touch your key", a password, a
// one-time code) goes through SSH_ASKPASS to a small helper that asks NetConfig's terminal. Without a local
// pseudo-terminal the window size is fixed at the start.
const { spawn } = require("child_process"), net = require("net"), fs = require("fs"), path = require("path"), os = require("os");

const HELPER = `// NetConfig's SSH_ASKPASS helper: passes OpenSSH's question to NetConfig and prints the answer.
const net = require("net"), kind = process.env.SSH_ASKPASS_PROMPT || "";
const c = net.connect(process.env.NC_ASKPASS_SOCK, () => c.write(JSON.stringify({ prompt: process.argv[2] || "", kind }) + "\\n"));
let b = ""; c.on("data", (d) => { b += d; }); c.on("error", () => process.exit(1));
c.on("end", () => { try { const r = JSON.parse(b); if (r.cancel) process.exit(1); if (kind !== "none") process.stdout.write(String(r.answer || "") + "\\n"); process.exit(0); } catch (e) { process.exit(1); } });
`;
function helper(dir) {
  const js = path.join(dir, "netconfig-askpass.js"); fs.writeFileSync(js, HELPER);
  if (process.platform === "win32") { const cmd = path.join(dir, "netconfig-askpass.cmd"); fs.writeFileSync(cmd, `@"%NC_NODE%" "%NC_ASKPASS_JS%" %*\r\n`); return { prog: cmd, js }; }
  const sh = path.join(dir, "netconfig-askpass.sh"); fs.writeFileSync(sh, `#!/bin/sh\nexec "$NC_NODE" "$NC_ASKPASS_JS" "$@"\n`); fs.chmodSync(sh, 0o755); return { prog: sh, js };
}
// OpenSC's PKCS#11 library in the places its installers put it.
const PKCS11_PLACES = {
  win32: ["C:\\Program Files\\OpenSC Project\\OpenSC\\pkcs11\\opensc-pkcs11.dll", "C:\\Windows\\System32\\opensc-pkcs11.dll"],
  darwin: ["/Library/OpenSC/lib/opensc-pkcs11.so", "/opt/homebrew/lib/opensc-pkcs11.so", "/usr/local/lib/opensc-pkcs11.so", "/usr/local/lib/libykcs11.dylib", "/opt/homebrew/lib/libykcs11.dylib"],
  linux: ["/usr/lib/x86_64-linux-gnu/opensc-pkcs11.so", "/usr/lib/aarch64-linux-gnu/opensc-pkcs11.so", "/usr/lib64/opensc-pkcs11.so", "/usr/lib/opensc-pkcs11.so", "/usr/lib/x86_64-linux-gnu/pkcs11/opensc-pkcs11.so", "/usr/lib64/pkcs11/opensc-pkcs11.so", "/usr/lib/x86_64-linux-gnu/libykcs11.so"],
};
const findPkcs11 = (platform = process.platform, exists = fs.existsSync) => (PKCS11_PLACES[platform] || PKCS11_PLACES.linux).find((p) => { try { return exists(p); } catch (e) { return false; } }) || "";
// The ssh options for each way of signing in. Answers { args } or { error }.
function authArgs(o, exists = fs.existsSync) {
  const a = o.auth || "fido", key = o.keyPath ? ["-i", o.keyPath] : [];
  // After the key, a device may still ask for a one-time code (AuthenticationMethods publickey,keyboard-interactive).
  const pub = ["-o", "PreferredAuthentications=publickey,keyboard-interactive"];
  if (a === "fido") return { args: [...key, ...(o.keyPath ? ["-o", "IdentitiesOnly=yes"] : [])] };
  if (a === "cert") {
    const cert = o.certPath || (o.keyPath ? `${o.keyPath}-cert.pub` : "");
    if (o.certPath && !exists(o.certPath)) return { error: { code: "cert_missing", message: `The certificate file ${path.basename(o.certPath)} couldn't be found.` } };
    if (!o.keyPath && !o.certPath) return { args: [...pub] };   // the certificate is in the SSH agent (Teleport tsh, Vault, step ssh login)
    return { args: [...key, ...(cert && exists(cert) ? ["-o", `CertificateFile=${cert}`] : []), ...(o.keyPath ? ["-o", "IdentitiesOnly=yes"] : []), ...pub] };
  }
  if (a === "pkcs11") {
    const lib = o.pkcs11 || findPkcs11(process.platform, exists);
    if (!lib) return { error: { code: "no_pkcs11", message: "No PKCS#11 library for the smart card was found. Install OpenSC (or your card's middleware) or choose its library file in the session." } };
    if (!exists(lib)) return { error: { code: "no_pkcs11", message: `The PKCS#11 library ${lib} couldn't be found.` } };
    return { args: ["-o", `PKCS11Provider=${lib}`, ...(o.certPath ? ["-o", `CertificateFile=${o.certPath}`] : []), "-o", "IdentitiesOnly=yes", ...pub] };
  }
  if (a === "kerberos") return { args: ["-o", "GSSAPIAuthentication=yes", "-o", `GSSAPIDelegateCredentials=${o.delegate ? "yes" : "no"}`,
    "-o", "PreferredAuthentications=gssapi-with-mic,keyboard-interactive,password"] };
  return { error: { code: "bad_auth", message: "That way of signing in is not known." } };
}
// The Kerberos tickets this computer has now (klist), for the session window.
function kerberosStatus(run = require("child_process").execFileSync) {
  try { const out = run("klist", [], { encoding: "utf8", timeout: 4000, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const princ = /(?:Default principal|Client):\s*(\S+)/i.exec(out); return { ok: !/No credentials|Cached Tickets: \(0\)/i.test(out), principal: princ ? princ[1] : "", text: out.slice(0, 4000) }; }
  catch (e) { return { ok: false, principal: "", text: String((e && (e.stderr || e.message)) || ""), missing: e && e.code === "ENOENT" }; }
}
const WHAT = { fido: "a FIDO2 security key", cert: "an SSH certificate", pkcs11: "a smart card", kerberos: "Kerberos" };
let seq = 0;
// o: { host, port, user, auth (fido, cert, pkcs11, kerberos), keyPath, certPath, pkcs11, delegate, cols, rows, ask(q) -> answers }, dataDir: where the helper and OpenSSH's known_hosts live.
// Answers { ok, session: { write, resize, close } } once ssh is running; onData(text) and onEnd(info) report the rest.
function open(o, dataDir, onData, onEnd, bin = "ssh") {
  const au = authArgs(o); if (au.error) return Promise.resolve({ ok: false, ...au.error });
  return new Promise((resolve) => {
    const dir = path.join(dataDir, "openssh"); fs.mkdirSync(dir, { recursive: true });
    const h = helper(dir), sock = process.platform === "win32" ? `\\\\.\\pipe\\netconfig-askpass-${process.pid}-${++seq}` : path.join(os.tmpdir(), `nc-askpass-${process.pid}-${++seq}.sock`);
    // OpenSSH's questions: "none" is a notice (touch the key) that stays until OpenSSH closes it; others want an answer.
    const srv = net.createServer((c) => { let b = ""; c.on("error", () => {}); c.on("data", async (d) => { b += d; if (!b.includes("\n")) return;
      let q = {}; try { q = JSON.parse(b); } catch (e) {}
      if (q.kind === "none") { onData(`\r\n\x1b[33m[${String(q.prompt || "Touch your security key").trim()}]\x1b[0m\r\n`); c.end(JSON.stringify({ answer: "" })); return; }
      const a = o.ask ? await o.ask({ instructions: "", prompts: [{ prompt: String(q.prompt || "").trim() + " ", echo: q.kind === "confirm" }] }) : null;
      c.end(JSON.stringify(a && a[0] != null ? { answer: a[0] } : { cancel: true })); }); });
    srv.listen(sock, () => {
      // FIPS mode: a settings file rather than -o, because the ssh that reaches a jump host only gets the file. The first value of a setting wins, so the person's own come after.
      const F = require("./fips"), cfg = path.join(dir, "fips_config"); if (F.on()) fs.writeFileSync(cfg, ["IgnoreUnknown RequiredRSASize,PubkeyAcceptedAlgorithms", ...F.openssh(), "Include ~/.ssh/config", "Include /etc/ssh/ssh_config", ""].join("\n"), { mode: 0o600 });
      const args = [...(F.on() ? ["-F", cfg] : []), "-tt", "-p", String(o.port || 22), "-o", "StrictHostKeyChecking=accept-new", "-o", `UserKnownHostsFile=${path.join(dir, "known_hosts")}`, "-o", "ServerAliveInterval=15",
        ...au.args, ...(o.jump ? ["-J", `${o.jump.user}@${o.jump.host}:${o.jump.port}`] : []), "-l", o.user, o.host];
      let p, done = false;
      const finish = (r) => { if (!done) { done = true; resolve(r); } };
      try { p = spawn(bin, args, { env: { ...process.env, SSH_ASKPASS: h.prog, SSH_ASKPASS_REQUIRE: "force", DISPLAY: process.env.DISPLAY || ":0", NC_NODE: process.execPath, NC_ASKPASS_JS: h.js, NC_ASKPASS_SOCK: sock, ELECTRON_RUN_AS_NODE: "1", COLUMNS: String(o.cols || 80), LINES: String(o.rows || 24) }, windowsHide: true }); }
      catch (e) { srv.close(); return finish({ ok: false, message: `This computer's OpenSSH (ssh) couldn't be started: ${e.message}` }); }
      p.on("error", (e) => { srv.close(); finish({ ok: false, message: e.code === "ENOENT" ? `This computer has no OpenSSH client (ssh). Install OpenSSH (Windows: Settings › Optional features › OpenSSH Client) to sign in with ${WHAT[o.auth || "fido"] || "this method"}.` : `OpenSSH couldn't be started: ${e.message}` }); });
      p.on("spawn", () => finish({ ok: true, session: { write: (t) => { try { p.stdin.write(t); } catch (e) {} }, writeBin: (b) => { try { p.stdin.write(Buffer.from(b)); } catch (e) {} }, resize: () => {}, close: () => { try { p.kill(); } catch (e) {} } } }));
      p.stdout.on("data", (d) => onData(d)); p.stderr.on("data", (d) => onData(d));
      p.on("close", (code) => { srv.close(); try { if (process.platform !== "win32") fs.unlinkSync(sock); } catch (e) {} onEnd(code === 0 ? { message: "connection closed" } : { message: `OpenSSH ended (code ${code})`, lost: code === 255 }); });
    });
  });
}
module.exports = { open, HELPER, authArgs, findPkcs11, kerberosStatus };
