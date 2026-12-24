// NetConfig's SSH and Telnet sessions in the desktop app (owner, 4 Dec 2026: "on the Talio terminal, it need to proper
// terminal"). A web page can't open these connections; the app does it here and passes the text to and from the
// terminal on the page (preload.js). SSH uses the open-source ssh2 library (MIT).
//
// SSH host keys: the first key a device shows is kept (known-hosts.json in the app's data folder) and its fingerprint
// is shown; if a device later shows a different key the connection is refused until the person trusts the new key.
// Older switches and routers often only offer older SSH methods: each session chooses whether those are allowed after
// the modern ones (oldSsh, on unless the session turns it off).
// Jump host (like ssh -J): the app signs in to the jump host first, then reaches the device through it.
const { ipcMain, app } = require("electron");
const { Client, utils } = require("ssh2"), fips = require("./fips");
const net = require("net");
const trouble = require("./trouble");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { StringDecoder } = require("string_decoder");

const sessions = new Map();   // id -> { write(text), resize(cols, rows), close(), wc }
const KNOWN = () => path.join(app.getPath("userData"), "known-hosts.json");
const readKnown = () => { try { return JSON.parse(fs.readFileSync(KNOWN(), "utf8")) || {}; } catch (e) { return {}; } };
const writeKnown = (k) => { try { fs.writeFileSync(KNOWN(), JSON.stringify(k, null, 2)); } catch (e) {} };

const send = (wc, ch, ...a) => { if (!wc.isDestroyed()) wc.send(ch, ...a); };
const ended = (id, info) => { const s = sessions.get(id); if (!s) return; sessions.delete(id); if (info && info.lost) trouble.add({ level: "warning", area: "Session", text: `A session ended by itself: ${info.message}` }); send(s.wc, "term:end", id, info || {}); };

function friendly(err) {
  const c = err && err.code, m = String((err && err.message) || err || "");
  if (c === "ECONNREFUSED") return "The device refused the connection: check the address and port, and that SSH or Telnet is on.";
  if (c === "ETIMEDOUT" || /timed out/i.test(m)) return "The device didn't answer in time: check the address and that this computer can reach it.";
  if (c === "ENOTFOUND" || c === "EAI_AGAIN") return "That host name couldn't be found.";
  if (c === "EHOSTUNREACH" || c === "ENETUNREACH") return "This computer has no route to that address.";
  if (/All configured authentication methods failed/i.test(m)) return "The user name or password was not accepted.";
  if (/handshake|no matching/i.test(m)) return `The device's SSH methods couldn't be agreed: ${m}`;
  return m || "The connection couldn't be opened.";
}

const OLD = { kex: { append: ["diffie-hellman-group14-sha1", "diffie-hellman-group-exchange-sha1", "diffie-hellman-group1-sha1"] },
  cipher: { append: ["aes128-cbc", "aes192-cbc", "aes256-cbc", "3des-cbc"] }, serverHostKey: { append: ["ssh-rsa", "ssh-dss"] }, hmac: { append: ["hmac-sha1"] } };
const fingerprint = (raw) => "SHA256:" + crypto.createHash("sha256").update(raw).digest("base64").replace(/=+$/, "");
// The first key a device shows is saved; a different one later is refused. onNew tells the terminal about a new key.
const verifier = (key, onNew, changed, weak) => (raw) => { const bad = fips.on() && fips.weakKey(raw); if (bad) { if (weak) weak(bad); return false; } const fp = fingerprint(raw), known = readKnown();
  if (!known[key]) { known[key] = fp; writeKnown(known); onNew(fp); return true; }
  if (known[key] === fp) return true; changed(); return false; };
// How to sign in: a password (also answers keyboard-interactive prompts), a private key file (OpenSSH, PuTTY .ppk or PEM;
// the passphrase, if any, comes from the vault or is asked), or the SSH agent already running on this computer
// (ssh-agent / the OpenSSH agent on Windows / Pageant). The key file is read here and never sent to the page.
const agentPath = () => {
  if (process.env.SSH_AUTH_SOCK) return process.env.SSH_AUTH_SOCK;
  if (process.platform === "win32") { const pipe = "\\\\.\\pipe\\openssh-ssh-agent"; try { if (fs.existsSync(pipe)) return pipe; } catch (e) {} return "pageant"; }
  return null;
};
// Answers { privateKey, passphrase } or { error: { code, message } }.
function readKey(file, passphrase) {
  let buf; try { const st = fs.statSync(file); if (!st.isFile() || st.size > 64 * 1024) throw new Error("size"); buf = fs.readFileSync(file); }
  catch (e) { return { error: { code: "key_unreadable", message: `The key file ${path.basename(String(file))} couldn't be opened.` } }; }
  const k = utils.parseKey(buf, passphrase || undefined);
  if (k instanceof Error) {
    if (/encrypted|passphrase/i.test(k.message) && !passphrase) return { error: { code: "need_passphrase", message: "This key file has a passphrase." } };
    if (/bad decrypt|integrity|passphrase/i.test(k.message)) return { error: { code: "bad_passphrase", message: "The passphrase for the key file is not right." } };
    return { error: { code: "key_unreadable", message: `That file is not a private key NetConfig can use: ${k.message}` } };
  }
  const bad = fips.on() && fips.weakKey((Array.isArray(k) ? k[0] : k).getPublicSSH()); if (bad) return { error: { code: "fips", message: `FIPS mode is on, and this key file can't be used: ${bad}. (Settings › Security and links › FIPS mode)` } };
  return { privateKey: buf, passphrase: passphrase || undefined };
}
const authOf = (o) => {
  if (o.auth === "agent") { const a = agentPath(); if (!a) return { error: { code: "no_agent", message: "No SSH agent is running on this computer (SSH_AUTH_SOCK is not set)." } }; return { agent: a }; }
  if (o.auth === "key") { if (!o.keyPath) return { error: { code: "key_unreadable", message: "Choose the key file for this session." } }; return readKey(o.keyPath, o.passphrase); }
  return {};
};
// pqOnly: only the post-quantum hybrid key exchange (ML-KEM-768 with X25519, as OpenSSH 9.9+ offers); a device without it is refused.
const PQ = "mlkem768x25519-sha256", SHA2 = require("ssh2/lib/protocol/constants.js").COMPAT.IMPLY_RSA_SHA2_SIGALGS;
const sshOpts = (o, extra) => ({ username: o.user, password: o.password || undefined, tryKeyboard: true, readyTimeout: 20000, keepaliveInterval: 15000,
  ...(fips.on() ? { algorithms: fips.SSH } : o.pqOnly ? { algorithms: { kex: [PQ] } } : o.oldSsh !== false ? { algorithms: OLD } : {}), ...o.authOpts, ...extra });

// Signs in to a device (through the jump host when there is one). Answers { ok, client, endAll } or { ok: false, ... }.
// note(text) shows progress in the terminal; onLost(message) is called when an open connection drops later.
function dial(o, note, onLost) {
  return new Promise((resolve) => {
    if (o.pqOnly && fips.on()) return resolve(fips.refuse("pq"));
    const c = new Client();
    let done = false, keyChanged = "", jumpC = null, weak = "";
    // With an RSA key, ssh2 signs with SHA-1 for a server that doesn't say what it takes; in FIPS mode it is SHA-2 or nothing.
    const sha2 = (x) => { if (fips.on() && x._protocol) x._protocol._compatFlags |= SHA2; };
    const weakMsg = () => ({ ok: false, code: "fips", message: `FIPS mode is on, and the SSH key of ${weak}. (Settings › Security and links › FIPS mode)` });
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    const key = `${o.host}:${o.port}`;
    const endAll = () => { try { c.end(); } catch (e) {} if (jumpC) try { jumpC.end(); } catch (e) {} };
    const a = authOf(o); if (a.error) return finish({ ok: false, ...a.error });
    o = { ...o, authOpts: a };
    // Keyboard-interactive: the password answers the first password prompt; anything else (a one-time code, a token,
    // a second password) is asked in the terminal through o.ask, when the caller gives one.
    let pwUsed = false;
    c.on("keyboard-interactive", async (name, instr, _l, prompts, cb) => {
      const isPw = (p) => /pass(word|phrase)?\b/i.test(p.prompt) && !/one.?time|otp|token|verification|code|pin\b/i.test(p.prompt);
      const ans = prompts.map((p) => (isPw(p) && !pwUsed && o.password ? o.password : null));
      if (ans.some((a) => a !== null)) pwUsed = true;
      const need = prompts.map((p, i) => [p, i]).filter(([, i]) => ans[i] === null);
      if (need.length && o.ask) { try { const got = await o.ask({ instructions: [name, instr].filter(Boolean).join("\n"), prompts: need.map(([p]) => ({ prompt: p.prompt, echo: !!p.echo })) });
        need.forEach(([, i], k) => { ans[i] = got && got[k] != null ? String(got[k]) : ""; }); } catch (e) {} }
      cb(ans.map((a) => a == null ? (prompts.length === 1 && !pwUsed ? o.password || "" : "") : a));
    });
    c.on("ready", () => finish({ ok: true, client: c, endAll }));
    c.on("handshake", (n) => { sha2(c); if (!done) note(`[key exchange ${n.kex}${n.kex === PQ ? " (post-quantum)" : ""}, cipher ${n.cs && n.cs.cipher}]\r\n`); });
    const changedMsg = (k) => ({ ok: false, code: "hostkey_changed", host: k, message: `The SSH key of ${k} is not the one saved before. Only trust it if you know the device was replaced or reset.` });
    c.on("error", (err) => {
      if (!done) { endAll(); finish(weak ? weakMsg() : keyChanged ? changedMsg(keyChanged) : fips.on() && /no matching/i.test(err.message || "") ? { ok: false, code: "fips", message: `FIPS mode is on, and the device offers no approved SSH method: ${err.message}. (Settings › Security and links › FIPS mode)` } : o.pqOnly && /key exchange|kex/i.test(err.message || "") ? { ok: false, code: "no_pq", message: "The device doesn't offer post-quantum key exchange (ML-KEM, OpenSSH 9.9 or later). Turn off \"Only post-quantum key exchange\" for this session to connect." } : { ok: false, message: friendly(err) }); }
      else onLost(friendly(err));
    });
    c.on("close", () => { if (!done) { endAll(); finish({ ok: false, message: "The device closed the connection." }); } else onLost("connection closed"); });
    const device = (sock) => c.connect(sshOpts(o, { ...(sock ? { sock } : { host: o.host, port: o.port }),
      hostVerifier: verifier(key, (fp) => note(`[new device: its SSH key ${fp} is saved]\r\n`), () => { keyChanged = key; }, (w) => { weak = `${key} isn't allowed: ${w}`; }) }));
    if (!o.jump) return device(null);
    // Through a jump host: sign in there, then open a channel from it to the device and run SSH over that channel.
    // The jump host uses the agent when the session does; otherwise its own password.
    const j = o.jump, jkey = `${j.host}:${j.port}`; jumpC = new Client(); let jChanged = false; jumpC.on("handshake", () => sha2(jumpC));
    jumpC.on("keyboard-interactive", (_n, _i, _l, prompts, cb) => cb(prompts.map(() => j.password || "")));
    jumpC.on("ready", () => { note(`[signed in to the jump host ${jkey}; connecting to ${key}…]\r\n`);
      jumpC.forwardOut("127.0.0.1", 0, o.host, o.port, (err, ch) => { if (err) { endAll(); return finish({ ok: false, message: `The jump host couldn't reach ${key}: ${err.message}` }); } device(ch); }); });
    jumpC.on("error", (err) => { if (!done) { endAll(); finish(weak ? weakMsg() : jChanged ? changedMsg(jkey) : { ok: false, message: `Jump host ${jkey}: ${friendly(err)}` }); } else onLost(`Jump host: ${friendly(err)}`); });
    jumpC.on("close", () => { if (!done) finish({ ok: false, message: `The jump host ${jkey} closed the connection.` }); else onLost("the jump host closed the connection"); });
    jumpC.connect(sshOpts({ ...j, oldSsh: o.oldSsh, authOpts: o.auth === "agent" ? a : {} }, { host: j.host, port: j.port,
      hostVerifier: verifier(jkey, (fp) => note(`[new jump host: its SSH key ${fp} is saved]\r\n`), () => { jChanged = true; }, (w) => { weak = `${jkey} isn't allowed: ${w}`; }) }));
  });
}

// DISPLAY as a socket: ":0" is /tmp/.X11-unix/X0; "host:N" is TCP 6000+N; a path ending in ":N" is that socket (XQuartz).
function x11Display(display) {
  const name = display || process.env.DISPLAY || (process.platform === "win32" ? "localhost:0.0" : "");
  if (!name) return null;
  const m = /^(.*):(\d+)(?:\.\d+)?$/.exec(name); if (!m) return null;
  const host = m[1], n = Number(m[2]);
  if (host.startsWith("/")) return { name, path: name.replace(/\.\d+$/, "") };
  if (!host || host === "unix") return { name, path: `/tmp/.X11-unix/X${n}` };
  return { name, host, port: 6000 + n };
}
// The local X server's cookie (xauth list), so the device's programs are let in; none means the X server allows all.
function xauthCookie(display) {
  try { const out = require("child_process").execFileSync("xauth", ["list", display], { encoding: "utf8", timeout: 3000, stdio: ["ignore", "pipe", "ignore"] });
    const m = /\s(MIT-MAGIC-COOKIE-1)\s+([0-9a-f]+)/i.exec(out); if (m) return { protocol: m[1], cookie: m[2] }; } catch (e) {}
  return {};
}

async function openSsh(wc, id, o) {
  const dec = new StringDecoder("utf8"), dec2 = new StringDecoder("utf8");
  const r = await dial(o, (t) => send(wc, "term:data", id, t), (m) => ended(id, { message: m, lost: true }));
  if (!r.ok) return r;
  // X11 forwarding: the device's graphical programs open on this computer's X server (Xorg/XWayland, XQuartz, VcXsrv/X410).
  let x11 = null;
  if (o.x11) { const d = x11Display(o.display); if (!d) send(wc, "term:data", id, "[X11: no X server is set (DISPLAY). Start XQuartz, VcXsrv or X410, or set the display in the session.]\r\n");
    else { x11 = { ...xauthCookie(d.name) };
      r.client.on("x11", (_info, accept, reject) => { const sock = net.connect(d.path ? { path: d.path } : { host: d.host, port: d.port }); let ch = null;
        sock.on("connect", () => { ch = accept(); ch.pipe(sock).pipe(ch); ch.on("close", () => sock.destroy()); });
        sock.on("error", () => { if (!ch) reject(); else ch.close(); }); });
      send(wc, "term:data", id, `[X11 forwarding to ${d.name}: graphical programs on the device open here]\r\n`); } }
  return new Promise((resolve) => r.client.shell({ term: "xterm-256color", cols: o.cols, rows: o.rows }, x11 ? { x11 } : {}, (err, stream) => {
    if (err) { r.endAll(); return resolve({ ok: false, message: `The device didn't open a shell: ${err.message}` }); }
    const S = { wc, bin: false, write: (t) => stream.write(t), writeBin: (b) => stream.write(Buffer.from(b)), resize: (cols, rows) => { try { stream.setWindow(rows, cols, 0, 0); } catch (e) {} }, close: r.endAll };
    sessions.set(id, S);
    // Binary mode (a Zmodem/Xmodem transfer): the bytes go to the page as they are, not as text.
    stream.on("data", (d) => S.bin ? send(wc, "term:bin", id, new Uint8Array(d)) : send(wc, "term:data", id, dec.write(d)));
    stream.stderr.on("data", (d) => send(wc, "term:data", id, dec2.write(d)));
    // "exit": the shell ended (the person typed exit); otherwise a closed channel means the link dropped.
    let clean = false; stream.on("exit", () => { clean = true; });
    stream.on("close", () => { ended(id, clean ? { message: "connection closed" } : { message: "the connection dropped", lost: true }); r.endAll(); });
    resolve({ ok: true, id });
  }));
}

// Mosh: SSH signs in and starts mosh-server on the device, then the terminal runs over UDP (mosh.js) and SSH is closed.
async function openMosh(wc, id, o) {
  const M = require("./mosh.js"), note = (t) => send(wc, "term:data", id, t), r = await dial(o, note, () => {});
  if (!r.ok) return r;
  // The address SSH reached, so a name with several addresses goes to the same machine.
  const host = String((r.client._sock && r.client._sock.remoteAddress) || o.host).replace(/^::ffff:(?=\d+\.)/i, ""), m = await M.start(r.client); r.endAll();
  if (!m.ok) return m;
  note(`[Mosh on UDP port ${m.port}: this session goes on when the network changes or the computer sleeps]\r\n`);
  const dec = new StringDecoder("utf8"); let first = true;
  const S = M.connect({ host, port: m.port, key: m.key, cols: o.cols, rows: o.rows,
    // Mosh sends changes to a screen that starts empty: what is on it now goes up into the scrollback first.
    onData: (d) => { if (first) { first = false; note("\r\n".repeat(o.rows) + "\x1b[0m\x1b[H\x1b[2J"); } send(wc, "term:data", id, dec.write(d)); },
    onEnd: (info) => ended(id, info), onQuiet: (s) => send(wc, "term:note", id, s ? `No answer from the device for ${s} seconds. Mosh goes on by itself when the network is back.` : "") });
  sessions.set(id, { wc, bin: false, write: S.write, writeBin: () => {}, resize: S.resize, close: S.close });
  return { ok: true, id, mosh: true };
}

// Telnet with the few options a terminal needs: echo and go-ahead from the device, window size and terminal type from us.
const IAC = 255, DONT = 254, DO = 253, WONT = 252, WILL = 251, SB = 250, SE = 240;
const BINARY = 0, ECHO = 1, SGA = 3, TTYPE = 24, NAWS = 31;
function openTelnet(wc, id, o) {
  return new Promise((resolve) => {
    const sock = net.connect({ host: o.host, port: o.port }), dec = new StringDecoder("utf8");
    let done = false, size = [o.cols || 80, o.rows || 24], naws = false, S = null;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    const raw = (bytes) => { try { sock.write(Buffer.from(bytes)); } catch (e) {} };
    const sendSize = () => { if (!naws) return; const [c, r] = size; raw([IAC, SB, NAWS, c >> 8, c & 255, r >> 8, r & 255, IAC, SE]); };
    sock.setTimeout(20000, () => { if (!done) { sock.destroy(); finish({ ok: false, message: friendly({ code: "ETIMEDOUT" }) }); } });
    sock.on("connect", () => {
      sock.setTimeout(0);
      sessions.set(id, S = { wc, bin: false,
        writeBin: (b) => { const out = []; for (const x of b) { out.push(x); if (x === IAC) out.push(IAC); } raw(out); },
        write: (t) => { const b = Buffer.from(t.replace(/\r(?!\n)/g, "\r\0"), "utf8"), out = []; for (const x of b) { out.push(x); if (x === IAC) out.push(IAC); } raw(out); },
        resize: (c, r) => { size = [c, r]; sendSize(); },
        close: () => sock.end() });
      finish({ ok: true, id });
    });
    // The bytes from the device: Telnet commands are answered and taken out, the rest goes to the terminal.
    let st = 0, cmd = 0, sb = [];
    sock.on("data", (buf) => {
      const text = [];
      for (const x of buf) {
        if (st === 0) { if (x === IAC) st = 1; else text.push(x); }
        else if (st === 1) { if (x === IAC) { text.push(IAC); st = 0; } else if (x === SB) { st = 3; sb = []; } else if (x >= WILL && x <= DONT) { cmd = x; st = 2; } else st = 0; }
        else if (st === 2) {
          if (cmd === WILL) raw([IAC, x === ECHO || x === SGA || x === BINARY ? DO : DONT, x]);
          else if (cmd === DO) { if (x === NAWS) { raw([IAC, WILL, NAWS]); naws = true; sendSize(); } else if (x === TTYPE || x === SGA || x === BINARY) raw([IAC, WILL, x]); else raw([IAC, WONT, x]); }
          st = 0;
        }
        else if (st === 3) { if (x === IAC) st = 4; else sb.push(x); }
        else if (st === 4) { if (x === SE) { if (sb[0] === TTYPE && sb[1] === 1) raw([IAC, SB, TTYPE, 0, ...Buffer.from("XTERM-256COLOR"), IAC, SE]); st = 0; } else { sb.push(x); st = 3; } }
      }
      if (text.length) { if (S && S.bin) send(wc, "term:bin", id, new Uint8Array(text)); else send(wc, "term:data", id, dec.write(Buffer.from(text))); }
    });
    sock.on("error", (err) => { if (!done) finish({ ok: false, message: friendly(err) }); else ended(id, { message: friendly(err) }); });
    sock.on("close", () => { if (!done) finish({ ok: false, message: "The device closed the connection." }); else ended(id, { message: "connection closed" }); });
  });
}

// A FIDO2 security key, an SSH certificate, a smart card (PKCS#11) or Kerberos: this computer's OpenSSH does the
// sign-in (sysssh.js).
const SYS = new Set(["fido", "cert", "pkcs11", "kerberos"]);
const SYSNOTE = { fido: ": touch the security key when it blinks", cert: " and the SSH certificate", pkcs11: ": NetConfig asks for the smart card's PIN", kerberos: " and this computer's Kerberos ticket" };
async function openSys(wc, id, o) {
  const dec = new StringDecoder("utf8"); let S = null;
  const r = await require("./sysssh.js").open(o, app.getPath("userData"), (d) => { if (typeof d === "string") return send(wc, "term:data", id, d); S && S.bin ? send(wc, "term:bin", id, new Uint8Array(d)) : send(wc, "term:data", id, dec.write(d)); },
    (info) => ended(id, info), process.env.NC_SSH_BIN || "ssh");
  if (!r.ok) return r;
  sessions.set(id, S = { wc, bin: false, ...r.session });
  send(wc, "term:data", id, `[signing in with this computer's OpenSSH${SYSNOTE[o.auth] || ""}]\r\n`);
  return { ok: true, id };
}

// A terminal on this computer (localterm.js): the shell's text comes and goes like a device's.
function openLocal(wc, id, o) {
  const r = require("./localterm.js").open(o, (d) => send(wc, "term:data", id, d), (info) => ended(id, info));
  if (!r.ok) return r;
  sessions.set(id, { wc, bin: false, local: true, ...r.session });
  return { ok: true, id, mode: r.mode, shell: r.shell };
}

const asks = new Map();   // session id -> answer for a sign-in prompt
// Only the app's own page may open connections.
function register(isApp) {
  const fromApp = (e) => { try { return isApp(e.senderFrame.url); } catch (x) { return false; } };
  ipcMain.handle("term:open", async (e, id, o) => {
    if (!fromApp(e)) return { ok: false, message: "not allowed" };
    o = o || {};
    if (o.proto === "local") { if (typeof id !== "string" || sessions.has(id)) return { ok: false, message: "not allowed" };
      return openLocal(e.sender, id, { shell: String(o.shell || ""), cwd: o.cwd ? String(o.cwd).slice(0, 1000) : "", cols: Number(o.cols) || 80, rows: Number(o.rows) || 24 }); }
    const proto = o.proto === "telnet" ? "telnet" : o.proto === "ssh" ? "ssh" : null;
    const host = String(o.host || "").trim(), port = Number(o.port) || (proto === "telnet" ? 23 : 22);
    if (!proto) return { ok: false, message: "Only SSH and Telnet connect from here." };
    const not = proto === "telnet" ? fips.refuse("telnet") : o.mosh ? fips.refuse("mosh") : null; if (not) return not;
    if (!host || host.length > 255 || /\s/.test(host)) return { ok: false, message: "Enter the device's address." };
    if (!(port >= 1 && port <= 65535)) return { ok: false, message: "The port must be 1 to 65535." };
    if (typeof id !== "string" || sessions.has(id)) return { ok: false, message: "not allowed" };
    const opts = { host, port, user: String(o.user || ""), password: o.password == null ? "" : String(o.password), cols: Number(o.cols) || 80, rows: Number(o.rows) || 24, oldSsh: o.oldSsh !== false, pqOnly: !!o.pqOnly, x11: !!o.x11, display: o.display ? String(o.display).slice(0, 200) : "",
      auth: o.auth === "key" || o.auth === "agent" || SYS.has(o.auth) ? o.auth : "password", keyPath: o.keyPath ? String(o.keyPath) : "", passphrase: o.passphrase == null ? "" : String(o.passphrase),
      certPath: o.certPath ? String(o.certPath).slice(0, 1000) : "", pkcs11: o.pkcs11 ? String(o.pkcs11).slice(0, 1000) : "", delegate: !!o.delegate };
    if (proto === "ssh" && !opts.user) return { ok: false, message: "Enter the user name." };
    if (o.mosh && proto === "ssh" && (o.jump || SYS.has(opts.auth))) return { ok: false, message: o.jump ? "Mosh can't go through a jump host: it needs UDP straight to the device. Turn Mosh off for this session." : "Mosh works with a password, a key file or the SSH agent. Turn Mosh off to use this sign-in." };
    // Jump host: { host, port, user, password } (SSH only).
    if (o.jump && proto === "ssh") { const j = o.jump, jh = String(j.host || "").trim(), jp = Number(j.port) || 22;
      if (!jh || jh.length > 255 || /\s/.test(jh)) return { ok: false, message: "Enter the jump host's address." };
      if (!(jp >= 1 && jp <= 65535)) return { ok: false, message: "The jump host's port must be 1 to 65535." };
      if (!j.user) return { ok: false, message: "Enter the user name for the jump host." };
      opts.jump = { host: jh, port: jp, user: String(j.user), password: j.password == null ? "" : String(j.password) }; }
    // A one-time code or other prompt during sign-in: asked in the page's terminal, answered with term:answer.
    const wc = e.sender; opts.ask = (q) => new Promise((res) => { asks.set(id, res); send(wc, "term:prompt", id, q); setTimeout(() => { if (asks.get(id) === res) { asks.delete(id); res(null); } }, 180000); });
    if (proto === "ssh" && SYS.has(opts.auth)) return openSys(e.sender, id, opts);
    return proto === "ssh" ? (o.mosh ? openMosh : openSsh)(e.sender, id, opts) : openTelnet(e.sender, id, opts);
  });
  ipcMain.handle("term:write", (e, id, t) => { const s = sessions.get(id); if (s && s.wc === e.sender) s.write(String(t)); });
  ipcMain.handle("term:answer", (e, id, answers) => { if (!fromApp(e)) return; const r = asks.get(id); if (r) { asks.delete(id); r(Array.isArray(answers) ? answers.map(String) : null); } });
  ipcMain.handle("term:binary", (e, id, on) => { const s = sessions.get(id); if (s && s.wc === e.sender) s.bin = !!on; });
  ipcMain.handle("term:writeBin", (e, id, b) => { const s = sessions.get(id); if (s && s.wc === e.sender && b && b.length != null) s.writeBin(b); });
  ipcMain.handle("term:resize", (e, id, c, r) => { const s = sessions.get(id); if (s && s.wc === e.sender && c > 0 && r > 0) s.resize(Math.floor(c), Math.floor(r)); });
  ipcMain.handle("term:close", (e, id) => { const s = sessions.get(id); if (s && s.wc === e.sender) { sessions.delete(id); s.close(); } });
  // Choose a private key file with the computer's own dialog; answers its path, or null.
  ipcMain.handle("term:pickKey", async (e) => { if (!fromApp(e)) return null; const { dialog, BrowserWindow } = require("electron");
    const home = require("os").homedir(), ssh = path.join(home, ".ssh");
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: "Choose the private key file", defaultPath: fs.existsSync(ssh) ? ssh : home, properties: ["openFile", "showHiddenFiles"] });
    if (r.canceled || !r.filePaths[0]) return null; const k = readKey(r.filePaths[0], "");
    return k.error && k.error.code === "key_unreadable" ? { ok: false, message: k.error.message } : { ok: true, path: r.filePaths[0], locked: !!(k.error && k.error.code === "need_passphrase") }; });
  // The shells on this computer, for a terminal session: [{ id, name, path }], and where it starts (the home folder).
  ipcMain.handle("term:shells", (e) => fromApp(e) ? { shells: require("./localterm.js").shells().map(({ id, name, path: p }) => ({ id, name, path: p })), home: require("os").homedir(), platform: process.platform } : null);
  ipcMain.handle("term:pickDir", async (e) => { if (!fromApp(e)) return null; const { dialog, BrowserWindow } = require("electron");
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: "Start the terminal in this folder", defaultPath: require("os").homedir(), properties: ["openDirectory"] });
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0]; });
  // Choose a certificate (…-cert.pub) or a smart card's PKCS#11 library with the computer's own dialog; answers its path, or null.
  ipcMain.handle("term:pickFile", async (e, kind) => { if (!fromApp(e)) return null; const { dialog, BrowserWindow } = require("electron"), home = require("os").homedir(), ssh = path.join(home, ".ssh");
    const lib = kind === "pkcs11", r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: lib ? "Choose the smart card's PKCS#11 library" : "Choose the SSH certificate (…-cert.pub)",
      defaultPath: lib ? (process.platform === "win32" ? "C:\\Program Files" : "/usr/lib") : fs.existsSync(ssh) ? ssh : home, properties: ["openFile", "showHiddenFiles"],
      filters: lib ? [{ name: "PKCS#11 library", extensions: ["so", "dylib", "dll"] }, { name: "All files", extensions: ["*"] }] : [{ name: "SSH certificate", extensions: ["pub"] }, { name: "All files", extensions: ["*"] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    if (!lib) { let t = ""; try { t = fs.readFileSync(r.filePaths[0], "utf8").slice(0, 20000); } catch (x) {} if (!/-cert-v01@openssh\.com\s/.test(t)) return { ok: false, message: "That file is not an OpenSSH certificate (it should start with ssh-ed25519-cert-v01@openssh.com or similar)." }; }
    return { ok: true, path: r.filePaths[0] }; });
  // The PKCS#11 library found on this computer, and the Kerberos tickets it has (klist).
  ipcMain.handle("term:pkcs11", (e) => fromApp(e) ? { path: require("./sysssh.js").findPkcs11() } : null);
  ipcMain.handle("term:kerberos", (e) => fromApp(e) ? require("./sysssh.js").kerberosStatus() : null);
  ipcMain.handle("term:agent", (e) => fromApp(e) ? { ok: !!agentPath(), path: agentPath() } : null);
  ipcMain.handle("term:forget", (e, host, port) => { if (!fromApp(e)) return; const k = readKnown(); delete k[`${String(host).trim()}:${Number(port) || 22}`]; writeKnown(k); });
}
// A window closed: its connections are closed too.
function closeFor(wc) { for (const [id, s] of sessions) if (s.wc === wc) { sessions.delete(id); try { s.close(); } catch (e) {} } }

// What is open now, for the question before NetConfig closes (main.js).
const busy = () => { const all = [...sessions.values()], loc = all.filter((s) => s.local).length, rem = all.length - loc;
  return [...(rem ? [`${rem} SSH/Telnet session${rem === 1 ? "" : "s"} connected`] : []), ...(loc ? [`${loc} terminal${loc === 1 ? "" : "s"} running`] : [])]; };

module.exports = { register, closeFor, dial, readKey, busy, readKnown, writeKnown };
