// VNC inside the app (the plan's "every row a Yes", 6 Dec 2026): the page runs noVNC, and this passes its bytes to the
// VNC server over a plain TCP connection made here (noVNC normally needs a WebSocket proxy such as websockify).
const { ipcMain } = require("electron"), net = require("net");
const audit = (o) => { try { require("./audit")._test.add(o); } catch (e) {} };
const conns = new Map();   // id -> { wc, sock }
const send = (wc, ...a) => { if (wc && !wc.isDestroyed()) wc.send(...a); };

function register(isApp) {
  const fromApp = (e) => { try { return isApp(e.senderFrame.url); } catch (x) { return false; } };
  ipcMain.handle("vnc:open", (e, id, o) => new Promise((resolve) => {
    if (!fromApp(e) || typeof id !== "string" || conns.has(id)) return resolve({ ok: false, message: "not allowed" });
    const not = require("./fips").refuse("vnc"); if (not) return resolve(not);
    o = o || {}; const host = String(o.host || "").trim(), port = Number(o.port) || 5900;
    if (!host || host.length > 255 || /\s/.test(host)) return resolve({ ok: false, message: "Enter the address of the computer to view." });
    if (!(port >= 1 && port <= 65535)) return resolve({ ok: false, message: "The port must be 1 to 65535." });
    const sock = net.connect({ host, port }); let done = false; const wc = e.sender;
    sock.setTimeout(15000, () => { if (!done) { done = true; sock.destroy(); resolve({ ok: false, message: `${host}:${port} did not answer.` }); } });
    sock.on("connect", () => { sock.setTimeout(0); done = true; sock.setNoDelay(true); conns.set(id, { wc, sock });
      audit({ session: String(o.session || ""), host, proto: "vnc", kind: "connect", text: `VNC to ${host}:${port}` }); resolve({ ok: true, id }); });
    sock.on("data", (d) => send(wc, "vnc:data", id, new Uint8Array(d)));
    sock.on("error", (err) => { if (!done) { done = true; resolve({ ok: false, message: err.code === "ECONNREFUSED" ? `${host}:${port} refused the connection: is the VNC server running?` : err.message }); } });
    sock.on("close", () => { if (conns.delete(id)) { send(wc, "vnc:close", id); audit({ session: String(o.session || ""), host, proto: "vnc", kind: "disconnect", text: "VNC closed" }); } });
  }));
  ipcMain.handle("vnc:send", (e, id, b) => { const c = conns.get(id); if (c && c.wc === e.sender && b) c.sock.write(Buffer.from(b)); });
  ipcMain.handle("vnc:close", (e, id) => { const c = conns.get(id); if (c && c.wc === e.sender) c.sock.destroy(); });
}
function closeFor(wc) { for (const [id, c] of conns) if (c.wc === wc) { conns.delete(id); try { c.sock.destroy(); } catch (e) {} } }
module.exports = { register, closeFor };
