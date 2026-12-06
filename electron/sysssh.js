// SSH through this computer's own OpenSSH client (ssh), for sign-ins the built-in SSH can't do: FIDO2 security keys
// (sk-ssh-ed25519@openssh.com and sk-ecdsa keys, OpenSSH 8.2 or later on Windows 10/11, macOS and Linux). OpenSSH talks
// to the key itself; every question it has (the key's PIN, "touch your key", a password) goes through SSH_ASKPASS to a
// small helper that asks NetConfig's terminal. Without a local pseudo-terminal the window size is fixed at the start.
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
let seq = 0;
// o: { host, port, user, keyPath, cols, rows, ask(q) -> answers }, dataDir: where the helper and OpenSSH's known_hosts live.
// Answers { ok, session: { write, resize, close } } once ssh is running; onData(text) and onEnd(info) report the rest.
function open(o, dataDir, onData, onEnd, bin = "ssh") {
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
      const args = ["-tt", "-p", String(o.port || 22), "-o", "StrictHostKeyChecking=accept-new", "-o", `UserKnownHostsFile=${path.join(dir, "known_hosts")}`, "-o", "ServerAliveInterval=15",
        ...(o.keyPath ? ["-i", o.keyPath, "-o", "IdentitiesOnly=yes"] : []), ...(o.jump ? ["-J", `${o.jump.user}@${o.jump.host}:${o.jump.port}`] : []), "-l", o.user, o.host];
      let p, done = false;
      const finish = (r) => { if (!done) { done = true; resolve(r); } };
      try { p = spawn(bin, args, { env: { ...process.env, SSH_ASKPASS: h.prog, SSH_ASKPASS_REQUIRE: "force", DISPLAY: process.env.DISPLAY || ":0", NC_NODE: process.execPath, NC_ASKPASS_JS: h.js, NC_ASKPASS_SOCK: sock, ELECTRON_RUN_AS_NODE: "1", COLUMNS: String(o.cols || 80), LINES: String(o.rows || 24) }, windowsHide: true }); }
      catch (e) { srv.close(); return finish({ ok: false, message: `This computer's OpenSSH (ssh) couldn't be started: ${e.message}` }); }
      p.on("error", (e) => { srv.close(); finish({ ok: false, message: e.code === "ENOENT" ? "This computer has no OpenSSH client (ssh). Install OpenSSH (Windows: Settings › Optional features › OpenSSH Client) to sign in with a security key." : `OpenSSH couldn't be started: ${e.message}` }); });
      p.on("spawn", () => finish({ ok: true, session: { write: (t) => { try { p.stdin.write(t); } catch (e) {} }, writeBin: (b) => { try { p.stdin.write(Buffer.from(b)); } catch (e) {} }, resize: () => {}, close: () => { try { p.kill(); } catch (e) {} } } }));
      p.stdout.on("data", (d) => onData(d)); p.stderr.on("data", (d) => onData(d));
      p.on("close", (code) => { srv.close(); try { if (process.platform !== "win32") fs.unlinkSync(sock); } catch (e) {} onEnd(code === 0 ? { message: "connection closed" } : { message: `OpenSSH ended (code ${code})`, lost: code === 255 }); });
    });
  });
}
module.exports = { open, HELPER };
