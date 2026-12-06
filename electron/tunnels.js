// SSH port-forwarding tunnels that run inside the app (the plan's Phase 1, 6 Dec 2026), like ssh -L, -R and -D:
//   L  this computer's port (on 127.0.0.1) reaches target host:port, as seen from the SSH server
//   R  the SSH server's port reaches this computer's port
//   D  a SOCKS5 proxy on this computer's port: any address, reached from the SSH server
// The SSH sign-in is the same as a session's (terminal.js dial: password, key file, agent, jump host).
// Tunnels keep running while NetConfig is open, whichever screen is shown; closing the window stops them.
const { ipcMain } = require("electron");
const net = require("net");

const audit = (o) => { try { require("./audit")._test.add(o); } catch (e) {} };
const tunnels = new Map();   // id -> { id, wc, type, lport, target, tport, via, started, conns, bytes, stop() }
const send = (wc, ...a) => { if (wc && !wc.isDestroyed()) wc.send("tun:event", ...a); };
const info = (t) => ({ id: t.id, type: t.type, lport: t.lport, target: t.target, tport: t.tport, via: t.via, started: t.started, conns: t.conns, bytes: t.bytes });

const pipe = (t, a, b) => { t.conns++; send(t.wc, { id: t.id, kind: "conn", conns: t.conns });
  const count = (d) => { t.bytes += d.length; };
  a.on("data", count); b.on("data", count);
  const end = () => { try { a.destroy(); } catch (e) {} try { b.destroy ? b.destroy() : b.end(); } catch (e) {} };
  a.on("error", end); b.on("error", end); a.on("close", end); b.on("close", end);
  a.pipe(b); b.pipe(a); };

// SOCKS5 without a password, CONNECT only: enough for a browser or curl to reach a device's web page.
function socks(t, client, sock) {
  let st = 0, buf = Buffer.alloc(0);
  const fail = (code) => { try { sock.end(Buffer.from([5, code, 0, 1, 0, 0, 0, 0, 0, 0])); } catch (e) {} };
  const onData = (d) => {
    buf = Buffer.concat([buf, d]);
    if (st === 0) { if (buf.length < 2 || buf.length < 2 + buf[1]) return; if (buf[0] !== 5) return sock.destroy();
      const methods = buf.subarray(2, 2 + buf[1]); buf = buf.subarray(2 + buf[1]);
      if (!methods.includes(0)) { sock.end(Buffer.from([5, 0xff])); return; } sock.write(Buffer.from([5, 0])); st = 1; }
    if (st === 1) { if (buf.length < 5) return; const [v, cmd, , at] = buf; let host, i;
      if (v !== 5) return sock.destroy(); if (cmd !== 1) return fail(7);
      if (at === 1) { if (buf.length < 10) return; host = [...buf.subarray(4, 8)].join("."); i = 8; }
      else if (at === 3) { const n = buf[4]; if (buf.length < 5 + n + 2) return; host = buf.subarray(5, 5 + n).toString(); i = 5 + n; }
      else if (at === 4) { if (buf.length < 22) return; host = buf.subarray(4, 20).toString("hex").match(/.{4}/g).join(":"); i = 20; }
      else return fail(8);
      const port = buf.readUInt16BE(i), rest = buf.subarray(i + 2); st = 2; sock.removeListener("data", onData); sock.pause();
      client.forwardOut("127.0.0.1", 0, host, port, (err, ch) => {
        if (err) return fail(5);
        sock.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0])); if (rest.length) ch.write(rest); pipe(t, sock, ch); sock.resume(); });
    }
  };
  sock.on("data", onData); sock.on("error", () => {});
}

function register(isApp, dial) {
  const fromApp = (e) => { try { return isApp(e.senderFrame.url); } catch (x) { return false; } };
  const portOk = (p) => Number.isInteger(p) && p >= 1 && p <= 65535;
  ipcMain.handle("tun:start", async (e, id, o) => {
    if (!fromApp(e)) return { ok: false, message: "not allowed" };
    o = o || {}; const type = ["L", "R", "D"].includes(o.type) ? o.type : null;
    const lport = Number(o.lport), tport = Number(o.tport), host = String(o.host || "").trim(), port = Number(o.port) || 22, target = String(o.target || "").trim() || "localhost";
    if (!type) return { ok: false, message: "Choose Local, Remote or Dynamic." };
    if (typeof id !== "string" || tunnels.has(id)) return { ok: false, message: "not allowed" };
    if (!portOk(lport)) return { ok: false, message: "The local port must be 1 to 65535." };
    if (type !== "D" && !portOk(tport)) return { ok: false, message: "The remote port must be 1 to 65535." };
    if (!host || host.length > 255 || /\s/.test(host)) return { ok: false, message: "Enter the SSH server's address." };
    if (!o.user) return { ok: false, message: "Enter the SSH user name." };
    if (/\s/.test(target) || target.length > 255) return { ok: false, message: "The target host is not valid." };
    const t = { id, wc: e.sender, type, lport, target, tport: type === "D" ? null : tport, via: `${o.user}@${host}:${port}`, started: Date.now(), conns: 0, bytes: 0, stop: () => {} };
    let server = null, stopped = false;
    const lost = (m) => { if (stopped) return; stopped = true; try { server && server.close(); } catch (x) {} tunnels.delete(id); send(t.wc, { id, kind: "end", message: m }); };
    const r = await dial({ host, port, user: String(o.user), password: o.password == null ? "" : String(o.password), oldSsh: o.oldSsh !== false, pqOnly: !!o.pqOnly,
      auth: o.auth === "key" || o.auth === "agent" ? o.auth : "password", keyPath: o.keyPath ? String(o.keyPath) : "", passphrase: o.passphrase ? String(o.passphrase) : "",
      ...(o.jump && o.jump.host ? { jump: { host: String(o.jump.host), port: Number(o.jump.port) || 22, user: String(o.jump.user || ""), password: String(o.jump.password || "") } } : {}) },
      () => {}, (m) => lost(`the SSH connection ended: ${m}`));
    if (!r.ok) return r;
    const client = r.client;
    t.stop = () => { stopped = true; try { server && server.close(); } catch (x) {} if (type === "R") try { client.unforwardIn("127.0.0.1", lport, () => {}); } catch (x) {} r.endAll(); };
    if (type === "R") {
      const okR = await new Promise((res) => client.forwardIn("127.0.0.1", lport, (err) => res(err ? err.message : "")));
      if (okR) { r.endAll(); return { ok: false, message: `The SSH server didn't open its port ${lport}: ${okR}` }; }
      client.on("tcp connection", (_info, accept, reject) => { const s = net.connect(tport, "127.0.0.1");
        s.once("connect", () => { const ch = accept(); pipe(t, s, ch); }); s.once("error", () => { try { reject(); } catch (x) {} }); });
    } else {
      server = net.createServer((sock) => {
        if (type === "D") return socks(t, client, sock);
        sock.pause();
        client.forwardOut(sock.remoteAddress || "127.0.0.1", sock.remotePort || 0, target, tport, (err, ch) => {
          if (err) { send(t.wc, { id, kind: "error", message: `${target}:${tport} couldn't be reached from the SSH server: ${err.message}` }); return sock.destroy(); }
          pipe(t, sock, ch); sock.resume(); });
      });
      const listen = await new Promise((res) => { server.once("error", (err) => res(err.code === "EADDRINUSE" ? `Port ${lport} on this computer is already in use.` : err.message)); server.listen(lport, "127.0.0.1", () => res("")); });
      if (listen) { r.endAll(); return { ok: false, message: listen }; }
    }
    tunnels.set(id, t);
    audit({ kind: "connect", session: "Tunnel", host, proto: "ssh", text: `tunnel -${type} ${lport}${type === "D" ? " (SOCKS)" : ` to ${type === "L" ? target : "this computer"}:${tport}`} through ${t.via}` });
    return { ok: true, ...info(t) };
  });
  ipcMain.handle("tun:stop", (e, id) => { const t = tunnels.get(id); if (!t || !fromApp(e)) return; tunnels.delete(id); t.stop(); audit({ kind: "disconnect", session: "Tunnel", host: t.via, proto: "ssh", text: `tunnel -${t.type} ${t.lport} stopped` }); send(t.wc, { id, kind: "end", message: "stopped" }); });
  ipcMain.handle("tun:list", (e) => fromApp(e) ? [...tunnels.values()].filter(t => t.wc === e.sender).map(info) : []);
}
function closeFor(wc) { for (const [id, t] of tunnels) if (t.wc === wc) { tunnels.delete(id); try { t.stop(); } catch (e) {} } }

const busy = () => (tunnels.size ? [`${tunnels.size} tunnel${tunnels.size === 1 ? "" : "s"} running`] : []);

module.exports = { register, closeFor, busy };
