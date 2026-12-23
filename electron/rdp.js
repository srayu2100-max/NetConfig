// Remote Desktop (RDP) from a session, in two ways:
// 1. Inside the app (23 Dec 2026): the page runs IronRDP (Devolutions' RDP client, as WebAssembly) and draws the screen.
//    A page can't open TCP connections, so this makes the connection and its TLS, then passes the bytes both ways. The
//    first message is IronRDP's RDCleanPath request, answered with the server's certificate: the page checks the sign-in
//    (NLA) against that certificate itself, and the password never comes here.
// 2. In this computer's own RDP client, signed in as the session's user: mstsc on Windows, the Windows App / Microsoft
//    Remote Desktop on macOS, FreeRDP or Remmina on Linux. For sound, drives, printers and smart cards.
const { ipcMain, shell } = require("electron"), { spawn, spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os"), net = require("net"), tls = require("tls"), crypto = require("crypto");
const audit = (o) => { try { require("./audit")._test.add(o); } catch (e) {} };
const has = (cmd) => { try { return spawnSync(process.platform === "win32" ? "where" : "which", [cmd], { stdio: "ignore" }).status === 0; } catch (e) { return false; } };
const run = (cmd, args) => new Promise((res) => { try { const p = spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: false }); p.on("error", (e) => res({ ok: false, message: e.message })); p.on("spawn", () => { p.unref(); res({ ok: true }); }); } catch (e) { res({ ok: false, message: e.message }); } });

// --- DER, as much of it as RDCleanPath uses: each field is [n] EXPLICIT around an INTEGER, OCTET STRING, UTF8String or a list ---
const der = (tag, body) => { const n = body.length, len = n < 128 ? [n] : n < 256 ? [0x81, n] : n < 65536 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255]; return Buffer.concat([Buffer.from([tag, ...len]), body]); };
const int = (v) => { const b = [v & 255]; for (v >>>= 8; v; v >>>= 8) b.unshift(v & 255); if (b[0] & 128) b.unshift(0); return der(2, Buffer.from(b)); };
const field = (n, inner) => der(0xa0 | n, inner);
// One element at `at`: its tag, body and end; null when the bytes for it aren't all here yet.
function el(b, at = 0) {
  if (b.length < at + 2) return null;
  let n = b[at + 1], p = at + 2;
  if (n & 128) { const k = n & 127; if (k < 1 || k > 4) throw new Error("bad length"); if (b.length < p + k) return null; n = b.readUIntBE(p, k); p += k; }
  if (n > 1e6) throw new Error("too long");
  return b.length < p + n ? null : { tag: b[at], body: b.subarray(p, p + n), end: p + n };
}
const VERSION = 3390;
// The page's request: only its X.224 connection request is used. Where to connect is what the session says, not this.
function request(buf) {
  if (buf.length && buf[0] !== 0x30) throw new Error("not an RDCleanPath request");
  const top = el(buf); if (!top) return null;
  let x224 = null, version = 0;
  for (let at = 0; at < top.body.length;) { const f = el(top.body, at); if (!f) throw new Error("cut short"); at = f.end; const v = el(f.body); if (!v) throw new Error("cut short");
    if (f.tag === 0xa0 && v.tag === 2 && v.body.length <= 4) version = v.body.readUIntBE(0, v.body.length); if (f.tag === 0xa6 && v.tag === 4) x224 = Buffer.from(v.body); }
  if (version !== VERSION || !x224) throw new Error("not an RDCleanPath request");
  return { x224, rest: Buffer.from(buf.subarray(top.end)) };
}
const answer = (x224, chain, addr) => der(0x30, Buffer.concat([field(0, int(VERSION)), field(6, der(4, x224)), field(7, der(0x30, Buffer.concat(chain.map((c) => der(4, c))))), field(9, der(12, Buffer.from(addr)))]));

// The server's X.224 answer: which security it picked, or why it refused (MS-RDPBCGR 2.2.1.2).
const REFUSED = { 1: "This computer only takes TLS connections.", 2: "This computer doesn't allow TLS for Remote Desktop.", 3: "This computer has no certificate for Remote Desktop.", 5: "This computer asks for Network Level Authentication (NLA)." };
function picked(cc) {
  if (cc.length < 11 || cc[5] !== 0xd0) throw new Error("That address didn't answer as a Remote Desktop computer.");
  if (cc.length < 19) return 0;
  const v = cc.readUInt32LE(15);
  if (cc[11] === 3) throw new Error(REFUSED[v] || `This computer refused the connection (reason ${v}).`);
  return v;
}
const friendly = (e, host, port) => { const c = e && e.code; return c === "ECONNREFUSED" ? `${host}:${port} refused the connection: is Remote Desktop turned on there?` : c === "ENOTFOUND" || c === "EAI_AGAIN" ? "That host name couldn't be found."
  : c === "EHOSTUNREACH" || c === "ENETUNREACH" ? "This computer has no route to that address." : c === "ECONNRESET" ? "The remote computer closed the connection." : (e && e.message) || "The connection couldn't be opened."; };
const WAIT = 15000;

// One connection. `o`: host, port, known (the saved certificate's fingerprint, or ""). `on`: data(bytes), end(message),
// cert(fingerprint, isNew). Returns { send, close }.
function relay(o, on) {
  let state = "ask", buf = Buffer.alloc(0), out = null, over = false;
  const end = (m) => { if (over) return; over = true; clearTimeout(timer); try { (out || sock).destroy(); } catch (e) {} sock.destroy(); on.end(m || ""); };
  const sock = net.connect({ host: o.host, port: o.port }); sock.setNoDelay(true);
  const timer = setTimeout(() => end(`${o.host}:${o.port} did not answer.`), o.wait || WAIT);
  sock.on("error", (e) => end(friendly(e, o.host, o.port))); sock.on("close", () => end(state === "on" ? "" : "The remote computer closed the connection."));
  const secure = (cc, rest) => {
    if (rest.length) return end("That address didn't answer as a Remote Desktop computer.");
    // The certificate is almost always self-signed, so it is checked the way SSH keys are: the first is saved, a different one is refused.
    const t = tls.connect({ socket: sock, rejectUnauthorized: false, minVersion: "TLSv1.2", ...(net.isIP(o.host) ? {} : { servername: o.host }) }); out = t;
    t.on("error", (e) => end(state === "on" ? friendly(e, o.host, o.port) : `The secure connection couldn't be made: ${e.message}`)); t.on("close", () => end(""));
    t.on("secureConnect", () => {
      const chain = [], seen = new Set(); for (let c = t.getPeerCertificate(true); c && c.raw && !seen.has(c.fingerprint256); c = c.issuerCertificate) { seen.add(c.fingerprint256); chain.push(c.raw); }
      if (!chain.length) return end("The remote computer sent no certificate.");
      const fp = "SHA256:" + crypto.createHash("sha256").update(chain[0]).digest("base64").replace(/=+$/, "");
      if (o.known && o.known !== fp) { on.cert(fp, false); return end("This computer's certificate is not the one saved before."); }
      clearTimeout(timer); if (!o.known) on.cert(fp, true);
      state = "on"; on.data(answer(cc, chain, `${sock.remoteAddress}:${o.port}`)); const early = buf; buf = Buffer.alloc(0); if (early.length) t.write(early);
      t.on("data", (d) => { if (!over) on.data(d); });
    });
  };
  // The server's first answer comes in the clear and is one TPKT: 03 00, then its length.
  let cc = Buffer.alloc(0); const first = (d) => { cc = Buffer.concat([cc, d]); if (cc.length < 4) return; const n = cc.readUInt16BE(2);
    if (cc[0] !== 3 || n < 11 || n > 512) return end("That address didn't answer as a Remote Desktop computer."); if (cc.length < n) return;
    sock.removeListener("data", first); let how; try { how = picked(cc.subarray(0, n)); } catch (e) { return end(e.message); }
    if (!how) return end("This computer only offers the old RDP encryption, which isn't safe. Turn on TLS or NLA for Remote Desktop there.");
    state = "tls"; secure(Buffer.from(cc.subarray(0, n)), cc.subarray(n)); };
  sock.on("data", first);
  return { close: () => end(""), pause: () => (out || sock).pause(), resume: () => (out || sock).resume(), waiting: () => (out ? out.writableLength : 0),
    send: (b) => { if (over) return; if (state === "on") return void out.write(b);
      buf = Buffer.concat([buf, b]); if (state !== "ask") return; if (buf.length > 65536) return end("The request is too long.");
      let r; try { r = request(buf); } catch (e) { return end("The Remote Desktop request couldn't be read."); } if (!r) return; state = "wait"; buf = r.rest; sock.write(r.x224); } };
}

const conns = new Map();   // id -> { wc, r }
const send = (wc, ...a) => { if (wc && !wc.isDestroyed()) wc.send(...a); };
const hostOf = (o) => { const host = String((o && o.host) || "").trim(), port = Number(o && o.port) || 3389;
  return !host || host.length > 255 || /[\s"';&|<>`$]/.test(host) ? { message: "Enter the address of the computer." } : !(port >= 1 && port <= 65535) ? { message: "The port must be 1 to 65535." } : { host, port }; };
const keyOf = (h) => `rdp ${h.host}:${h.port}`;

function register(isApp) {
  const fromApp = (e) => { try { return isApp(e.senderFrame.url); } catch (x) { return false; } };
  ipcMain.handle("rdp:open", async (e, o) => {
    if (!fromApp(e)) return { ok: false, message: "not allowed" };
    o = o || {}; const h = hostOf(o), { host, port } = h, user = String(o.user || "").replace(/[\r\n]/g, ""); if (h.message) return { ok: false, message: h.message };
    const addr = port === 3389 ? host : `${host}:${port}`;
    let r, client;
    if (process.platform === "win32") { client = "Remote Desktop Connection (mstsc)"; r = await run("mstsc", [`/v:${addr}`]); }
    else if (process.platform === "darwin") { client = "the Windows App"; const f = path.join(os.tmpdir(), `netconfig-${Date.now()}.rdp`);
      fs.writeFileSync(f, `full address:s:${addr}\r\nusername:s:${user}\r\nprompt for credentials:i:1\r\n`); const err = await shell.openPath(f);
      r = err ? { ok: false, message: `No RDP app opened the file: ${err}. Install the Windows App from the App Store.` } : { ok: true }; }
    else { const fr = ["xfreerdp3", "xfreerdp", "sdl-freerdp3"].find(has);
      if (fr) { client = fr; r = await run(fr, [`/v:${addr}`, ...(user ? [`/u:${user}`] : []), "/cert:tofu", "/dynamic-resolution"]); }
      else if (has("remmina")) { client = "Remmina"; r = await run("remmina", ["-c", `rdp://${user ? encodeURIComponent(user) + "@" : ""}${addr}`]); }
      else r = { ok: false, message: "This computer has no RDP client. Install FreeRDP (xfreerdp) or Remmina." }; }
    if (r.ok) audit({ session: String(o.session || ""), host, proto: "rdp", kind: "connect", text: `Remote Desktop opened in ${client}` });
    return r.ok ? { ok: true, client } : r;
  });
  const known = require("./terminal");   // known-hosts.json, where SSH keys are kept too
  ipcMain.handle("rdp:connect", (e, id, o) => {
    if (!fromApp(e) || typeof id !== "string" || conns.has(id)) return { ok: false, message: "not allowed" };
    const not = require("./fips").refuse("rdp"); if (not) return not;
    const h = hostOf(o); if (h.message) return { ok: false, message: h.message };
    const wc = e.sender, key = keyOf(h), session = String(o.session || ""), log = (kind, text) => audit({ session, host: h.host, proto: "rdp", kind, text });
    let up = false, held = 0;
    const r = relay({ ...h, known: known.readKnown()[key] || "" }, {
      data: (d) => { if (!up) { up = true; log("connect", `Remote Desktop to ${h.host}:${h.port} inside the app`); } held += d.length; if (held > 8e6) r.pause(); send(wc, "rdp:data", id, new Uint8Array(d)); },
      cert: (fp, isNew) => { if (isNew) { const k = known.readKnown(); k[key] = fp; known.writeKnown(k); } send(wc, "rdp:cert", id, { fp, isNew }); },
      end: (m) => { if (!conns.delete(id)) return; send(wc, "rdp:end", id, m); if (up) log("disconnect", "Remote Desktop closed"); } });
    // The page says how much it has taken, so a fast server can't fill this process's memory.
    conns.set(id, { wc, r, took: (n) => { held -= n; if (held < 2e6) r.resume(); } }); return { ok: true, id };
  });
  const mine = (e, id) => { const c = conns.get(id); return c && c.wc === e.sender ? c : null; };
  ipcMain.on("rdp:send", (e, id, b) => { const c = mine(e, id); if (c && b) c.r.send(Buffer.from(b)); });
  ipcMain.on("rdp:took", (e, id, n) => { const c = mine(e, id); if (c && n > 0) c.took(Number(n)); });
  ipcMain.on("rdp:close", (e, id) => { const c = mine(e, id); if (c) c.r.close(); });
  ipcMain.handle("rdp:forget", (e, o) => { if (!fromApp(e)) return; const h = hostOf(o); if (h.message) return; const k = known.readKnown(); delete k[keyOf(h)]; known.writeKnown(k); });
}
function closeFor(wc) { for (const c of [...conns.values()]) if (c.wc === wc) c.r.close(); }
module.exports = { register, closeFor, relay, _test: { request, answer, picked, el } };
