// Remote Desktop (RDP) from a session: opens this computer's own RDP client on the device, signed in as the session's
// user — mstsc on Windows, the Windows App / Microsoft Remote Desktop on macOS, FreeRDP or Remmina on Linux.
// NetConfig doesn't draw RDP itself: the computer's client does the encryption, NLA and smart cards properly.
const { ipcMain, shell } = require("electron"), { spawn, spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
const audit = (o) => { try { require("./audit")._test.add(o); } catch (e) {} };
const has = (cmd) => { try { return spawnSync(process.platform === "win32" ? "where" : "which", [cmd], { stdio: "ignore" }).status === 0; } catch (e) { return false; } };
const run = (cmd, args) => new Promise((res) => { try { const p = spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: false }); p.on("error", (e) => res({ ok: false, message: e.message })); p.on("spawn", () => { p.unref(); res({ ok: true }); }); } catch (e) { res({ ok: false, message: e.message }); } });

function register(isApp) {
  const fromApp = (e) => { try { return isApp(e.senderFrame.url); } catch (x) { return false; } };
  ipcMain.handle("rdp:open", async (e, o) => {
    if (!fromApp(e)) return { ok: false, message: "not allowed" };
    o = o || {}; const host = String(o.host || "").trim(), port = Number(o.port) || 3389, user = String(o.user || "").replace(/[\r\n]/g, "");
    if (!host || host.length > 255 || /[\s"';&|<>`$]/.test(host)) return { ok: false, message: "Enter the address of the computer." };
    if (!(port >= 1 && port <= 65535)) return { ok: false, message: "The port must be 1 to 65535." };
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
}
module.exports = { register };
