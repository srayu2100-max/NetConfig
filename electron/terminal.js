// NetConfig's SSH and Telnet sessions in the desktop app (owner, 4 Dec 2026: "on the Talio terminal, it need to proper
// terminal"). A web page can't open these connections; the app does it here and passes the text to and from the
// terminal on the page (preload.js). SSH uses the open-source ssh2 library (MIT).
//
// SSH host keys: the first key a device shows is kept (known-hosts.json in the app's data folder) and its fingerprint
// is shown; if a device later shows a different key the connection is refused until the person trusts the new key.
// Older switches and routers often only offer older SSH methods, so those are allowed after the modern ones.
const { ipcMain, app } = require("electron");
const { Client } = require("ssh2");
const net = require("net");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { StringDecoder } = require("string_decoder");

const sessions = new Map();   // id -> { write(text), resize(cols, rows), close(), wc }
const KNOWN = () => path.join(app.getPath("userData"), "known-hosts.json");
const readKnown = () => { try { return JSON.parse(fs.readFileSync(KNOWN(), "utf8")) || {}; } catch (e) { return {}; } };
const writeKnown = (k) => { try { fs.writeFileSync(KNOWN(), JSON.stringify(k, null, 2)); } catch (e) {} };

const send = (wc, ch, ...a) => { if (!wc.isDestroyed()) wc.send(ch, ...a); };
const ended = (id, info) => { const s = sessions.get(id); if (!s) return; sessions.delete(id); send(s.wc, "term:end", id, info || {}); };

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

function openSsh(wc, id, o) {
  return new Promise((resolve) => {
    const c = new Client(), dec = new StringDecoder("utf8"), dec2 = new StringDecoder("utf8");
    let done = false, keyChanged = false;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    const key = `${o.host}:${o.port}`;
    c.on("keyboard-interactive", (_n, _i, _l, prompts, cb) => cb(prompts.map(() => o.password || "")));
    c.on("ready", () => c.shell({ term: "xterm-256color", cols: o.cols, rows: o.rows }, (err, stream) => {
      if (err) { c.end(); return finish({ ok: false, message: `The device didn't open a shell: ${err.message}` }); }
      sessions.set(id, { wc, write: (t) => stream.write(t), resize: (cols, rows) => { try { stream.setWindow(rows, cols, 0, 0); } catch (e) {} }, close: () => c.end() });
      stream.on("data", (d) => send(wc, "term:data", id, dec.write(d)));
      stream.stderr.on("data", (d) => send(wc, "term:data", id, dec2.write(d)));
      stream.on("close", () => { ended(id, { message: "connection closed" }); c.end(); });
      finish({ ok: true, id });
    }));
    c.on("error", (err) => {
      if (!done) finish(keyChanged ? { ok: false, code: "hostkey_changed", message: `The SSH key of ${key} is not the one saved before. Only trust it if you know the device was replaced or reset.` } : { ok: false, message: friendly(err) });
      else ended(id, { message: friendly(err) });
    });
    c.on("close", () => { if (!done) finish({ ok: false, message: "The device closed the connection." }); else ended(id, { message: "connection closed" }); });
    c.connect({
      host: o.host, port: o.port, username: o.user, password: o.password || undefined, tryKeyboard: true,
      readyTimeout: 20000, keepaliveInterval: 15000,
      hostVerifier: (raw) => {
        const fp = "SHA256:" + crypto.createHash("sha256").update(raw).digest("base64").replace(/=+$/, "");
        const known = readKnown();
        if (!known[key]) { known[key] = fp; writeKnown(known); send(wc, "term:data", id, `[new device: its SSH key ${fp} is saved]\r\n`); return true; }
        if (known[key] === fp) return true;
        keyChanged = true; return false;
      },
      algorithms: {
        kex: { append: ["diffie-hellman-group14-sha1", "diffie-hellman-group-exchange-sha1", "diffie-hellman-group1-sha1"] },
        cipher: { append: ["aes128-cbc", "aes192-cbc", "aes256-cbc", "3des-cbc"] },
        serverHostKey: { append: ["ssh-rsa", "ssh-dss"] },
        hmac: { append: ["hmac-sha1"] },
      },
    });
  });
}

// Telnet with the few options a terminal needs: echo and go-ahead from the device, window size and terminal type from us.
const IAC = 255, DONT = 254, DO = 253, WONT = 252, WILL = 251, SB = 250, SE = 240;
const ECHO = 1, SGA = 3, TTYPE = 24, NAWS = 31;
function openTelnet(wc, id, o) {
  return new Promise((resolve) => {
    const sock = net.connect({ host: o.host, port: o.port }), dec = new StringDecoder("utf8");
    let done = false, size = [o.cols || 80, o.rows || 24], naws = false;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    const raw = (bytes) => { try { sock.write(Buffer.from(bytes)); } catch (e) {} };
    const sendSize = () => { if (!naws) return; const [c, r] = size; raw([IAC, SB, NAWS, c >> 8, c & 255, r >> 8, r & 255, IAC, SE]); };
    sock.setTimeout(20000, () => { if (!done) { sock.destroy(); finish({ ok: false, message: friendly({ code: "ETIMEDOUT" }) }); } });
    sock.on("connect", () => {
      sock.setTimeout(0);
      sessions.set(id, { wc,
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
          if (cmd === WILL) raw([IAC, x === ECHO || x === SGA ? DO : DONT, x]);
          else if (cmd === DO) { if (x === NAWS) { raw([IAC, WILL, NAWS]); naws = true; sendSize(); } else if (x === TTYPE || x === SGA) raw([IAC, WILL, x]); else raw([IAC, WONT, x]); }
          st = 0;
        }
        else if (st === 3) { if (x === IAC) st = 4; else sb.push(x); }
        else if (st === 4) { if (x === SE) { if (sb[0] === TTYPE && sb[1] === 1) raw([IAC, SB, TTYPE, 0, ...Buffer.from("XTERM-256COLOR"), IAC, SE]); st = 0; } else { sb.push(x); st = 3; } }
      }
      if (text.length) send(wc, "term:data", id, dec.write(Buffer.from(text)));
    });
    sock.on("error", (err) => { if (!done) finish({ ok: false, message: friendly(err) }); else ended(id, { message: friendly(err) }); });
    sock.on("close", () => { if (!done) finish({ ok: false, message: "The device closed the connection." }); else ended(id, { message: "connection closed" }); });
  });
}

// Only the app's own page may open connections.
function register(isApp) {
  const fromApp = (e) => { try { return isApp(e.senderFrame.url); } catch (x) { return false; } };
  ipcMain.handle("term:open", async (e, id, o) => {
    if (!fromApp(e)) return { ok: false, message: "not allowed" };
    o = o || {};
    const proto = o.proto === "telnet" ? "telnet" : o.proto === "ssh" ? "ssh" : null;
    const host = String(o.host || "").trim(), port = Number(o.port) || (proto === "telnet" ? 23 : 22);
    if (!proto) return { ok: false, message: "Only SSH and Telnet connect from here." };
    if (!host || host.length > 255 || /\s/.test(host)) return { ok: false, message: "Enter the device's address." };
    if (!(port >= 1 && port <= 65535)) return { ok: false, message: "The port must be 1 to 65535." };
    if (typeof id !== "string" || sessions.has(id)) return { ok: false, message: "not allowed" };
    const opts = { host, port, user: String(o.user || ""), password: o.password == null ? "" : String(o.password), cols: Number(o.cols) || 80, rows: Number(o.rows) || 24 };
    if (proto === "ssh" && !opts.user) return { ok: false, message: "Enter the user name." };
    return proto === "ssh" ? openSsh(e.sender, id, opts) : openTelnet(e.sender, id, opts);
  });
  ipcMain.handle("term:write", (e, id, t) => { const s = sessions.get(id); if (s && s.wc === e.sender) s.write(String(t)); });
  ipcMain.handle("term:resize", (e, id, c, r) => { const s = sessions.get(id); if (s && s.wc === e.sender && c > 0 && r > 0) s.resize(Math.floor(c), Math.floor(r)); });
  ipcMain.handle("term:close", (e, id) => { const s = sessions.get(id); if (s && s.wc === e.sender) { sessions.delete(id); s.close(); } });
  ipcMain.handle("term:forget", (e, host, port) => { if (!fromApp(e)) return; const k = readKnown(); delete k[`${String(host).trim()}:${Number(port) || 22}`]; writeKnown(k); });
}
// A window closed: its connections are closed too.
function closeFor(wc) { for (const [id, s] of sessions) if (s.wc === wc) { sessions.delete(id); try { s.close(); } catch (e) {} } }

module.exports = { register, closeFor };
