// ssh://, telnet:// and sftp:// links (23 Dec 2026): a link clicked in a browser, a wiki or a ticket opens in NetConfig.
// Anyone can put a link on a page, so a link never connects by itself: the page shows the address and asks. Only the
// user, host and port are taken from it; a password, a path or options in a link are left out. Being the computer's own
// choice for these links is off until it is turned on in Settings.
const { app, ipcMain } = require("electron");
const SCHEMES = ["ssh", "telnet", "sftp"], PORT = { ssh: "22", telnet: "23", sftp: "22" };
// { proto, user, host, port } or { error }.
function parse(url) {
  const t = String(url || ""), bad = (error) => ({ error }); if (t.length > 500) return bad("the link is too long");
  const m = /^(ssh|telnet|sftp):\/\/(?:([^@/?#]*)@)?(\[[0-9a-f:.]+\]|[^:/?#@[\]]+)(?::(\d{1,5}))?(?:[/?#].*)?$/i.exec(t); if (!m) return bad("the address in the link can't be read");
  const proto = m[1].toLowerCase(), host = m[3].replace(/^\[|\]$/g, ""), port = m[4] || PORT[proto]; let user = "";
  // user;fingerprint=… and user:password are both allowed in ssh links; only the name is used.
  try { user = decodeURIComponent((m[2] || "").split(/[:;]/)[0]); } catch (e) { return bad("the user name in the link can't be read"); }
  if (!m[3].startsWith("[") && !/^[a-z0-9_](?:[a-z0-9._-]{0,251}[a-z0-9_])?\.?$/i.test(host)) return bad("the host name in the link isn't valid");
  if (user && !/^[\w.@\\+$][\w.@\\+$ -]{0,63}$/.test(user)) return bad("the user name in the link isn't valid");
  if (!(+port > 0 && +port < 65536)) return bad("the port in the link isn't valid");
  return { proto, user, host, port: String(+port) };
}
let waiting = null, tell = () => {};
function open(url) { const r = parse(url); waiting = { ...r, link: String(url).replace(/^([a-z]+:\/\/[^@/:]*):[^@/]*@/i, "$1@").slice(0, 200) }; tell(); }
// macOS sends the link as an event, also before the app is ready, so this is set up as soon as the file is loaded.
app.on("open-url", (e, url) => { e.preventDefault(); open(url); });
function register(isApp, show) {
  const mine = (e) => { try { return isApp(e.senderFrame.url); } catch (x) { return false; } };
  tell = () => { const w = show(); if (w && !w.isDestroyed()) w.webContents.send("links:new"); };
  ipcMain.handle("links:take", (e) => { if (!mine(e)) return null; const w = waiting; waiting = null; return w; });
  const is = () => SCHEMES.filter((s) => { try { return app.isDefaultProtocolClient(s); } catch (x) { return false; } });
  ipcMain.handle("links:get", (e) => mine(e) ? is() : []);
  ipcMain.handle("links:set", (e, s, v) => { if (!mine(e) || !SCHEMES.includes(s)) return is(); if (v) app.setAsDefaultProtocolClient(s); else app.removeAsDefaultProtocolClient(s); return is(); });
}
module.exports = { register, parse, open, SCHEMES };
