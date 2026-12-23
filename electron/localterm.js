// A terminal on this computer inside NetConfig (owner, 20 Dec 2026: "can add terminal in ?", "terminal with AI"):
// PowerShell, Command Prompt, Git Bash or WSL on Windows; zsh, bash or fish on a Mac or Linux. The shell runs here and
// its text goes to the same terminal on the page as SSH and Telnet (terminal.js passes it on).
//
// A real terminal needs a pseudo-terminal (so the shell shows its prompt, edits the line, colours, Ctrl+C, full-screen
// programs). Three ways, the first that works:
//   1. node-pty (Microsoft, MIT): ConPTY on Windows, forkpty on a Mac. Its ready-made builds come in the installer.
//   2. On Linux without it: the computer's own `script` command makes the pseudo-terminal; the window size is
//      set with `stty` on that terminal, which also tells the programs in it the size changed.
//   3. On Windows or a Mac without it: the shell's text through pipes. Lines are typed on the page and sent with Enter
//      ("lines" mode); full-screen programs don't work there.
const { spawn, execFile } = require("child_process");
const fs = require("fs"), path = require("path"), os = require("os");

let ptyLib;   // undefined: not tried yet; null: not available
let ptyWhy = "";   // why node-pty couldn't be used, shown in the terminal when another way is used
function pty() {
  if (ptyLib !== undefined) return ptyLib;
  if (process.env.NC_NO_PTY) return (ptyLib = null);
  // In the installed app node-pty sits beside app.asar (asarUnpack, package.json), so its helper programs and the
  // Windows ConPTY worker are real files. On Windows it is loaded from there by its real path (its ConPTY worker only
  // looks beside node_modules.asar). On a Mac it is loaded through app.asar like any module: node-pty itself turns
  // "app.asar" into "app.asar.unpacked" for spawn-helper, so a path that already says app.asar.unpacked became
  // app.asar.unpacked.unpacked, spawn-helper wasn't found and the terminal fell back to `script` (owner, 23 Dec 2026:
  // "script: tcgetattr/ioctl: Operation not supported on socket").
  const unpacked = path.join(__dirname, "..", "node_modules", "node-pty").replace(/app\.asar(?=[\\/])/, "app.asar.unpacked");
  ptyWhy = "";
  for (const m of process.platform === "win32" ? [unpacked, "node-pty"] : ["node-pty", unpacked]) { try { ptyLib = require(m); break; } catch (e) { ptyWhy = (e && e.message) || String(e); } }
  // Its Mac helper must be a program (scripts/fix-pty.cjs sets that when installing; this is for a copy without it).
  if (ptyLib && process.platform === "darwin") { try { const f = path.join(path.dirname(require.resolve(unpacked)), "..", "prebuilds", `darwin-${process.arch}`, "spawn-helper"); if (!(fs.statSync(f).mode & 0o111)) fs.chmodSync(f, 0o755); } catch (e) {} }
  if (ptyLib) return ptyLib;
  ptyLib = null;
  return ptyLib;
}

const exists = (f) => { try { return fs.statSync(f).isFile(); } catch (e) { return false; } };
const onPath = (name) => { for (const d of String(process.env.PATH || "").split(path.delimiter)) { if (!d) continue; const f = path.join(d, name); if (exists(f)) return f; } return null; };

// The shells on this computer: [{ id, name, path, args }], the usual one first.
function shells() {
  const out = [], add = (id, name, file, args = []) => { if (file && exists(file) && !out.some((s) => s.path.toLowerCase() === file.toLowerCase())) out.push({ id, name, path: file, args }); };
  if (process.platform === "win32") {
    const root = process.env.SystemRoot || "C:\\Windows", pf = process.env.ProgramFiles || "C:\\Program Files";
    add("pwsh", "PowerShell 7", onPath("pwsh.exe") || path.join(pf, "PowerShell", "7", "pwsh.exe"), ["-NoLogo"]);
    add("powershell", "Windows PowerShell", path.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), ["-NoLogo"]);
    add("cmd", "Command Prompt", process.env.ComSpec || path.join(root, "System32", "cmd.exe"));
    add("gitbash", "Git Bash", path.join(pf, "Git", "bin", "bash.exe"), ["--login", "-i"]);
    add("wsl", "WSL (Linux)", path.join(root, "System32", "wsl.exe"));
    return out;
  }
  const names = { zsh: "zsh", bash: "bash", fish: "fish", sh: "sh", dash: "dash", ksh: "ksh", tcsh: "tcsh", csh: "csh", nu: "Nushell" };
  const list = [process.env.SHELL || ""];
  try { list.push(...fs.readFileSync("/etc/shells", "utf8").split("\n").map((l) => l.trim()).filter((l) => l.startsWith("/"))); } catch (e) {}
  list.push("/bin/zsh", "/bin/bash", "/bin/sh");
  for (const f of list) { if (!f) continue; const b = path.basename(f); if (!names[b] || out.some((s) => s.id === b)) continue; add(b, names[b], f, ["-l"]); }
  return out;
}

const env = () => { const e = { ...process.env, TERM: "xterm-256color", COLORTERM: "truecolor", TERM_PROGRAM: "NetConfig" };
  delete e.ELECTRON_RUN_AS_NODE; delete e.ELECTRON_NO_ATTACH_CONSOLE; return e; };
const dirOf = (d) => { try { if (d) { const x = String(d).replace(/^~(?=$|[\\/])/, os.homedir()); if (fs.statSync(x).isDirectory()) return x; } } catch (e) {} return os.homedir(); };
const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

// o: { shell (an id from shells()), cwd, cols, rows }. onData(text), onEnd({ message, code }).
// Answers { ok, shell, mode: "pty" | "lines", session: { write, resize, close } } or { ok: false, message }.
function open(o, onData, onEnd, list = shells()) {
  const sh = list.find((s) => s.id === o.shell) || list[0];
  if (!sh) return { ok: false, message: "No shell was found on this computer." };
  const cols = Math.max(10, Math.min(1000, Number(o.cols) || 80)), rows = Math.max(4, Math.min(500, Number(o.rows) || 24)), cwd = dirOf(o.cwd);
  const info = { name: sh.name, path: sh.path, cwd };
  let ended = false; const end = (code) => { if (ended) return; ended = true; onEnd({ message: code ? `${sh.name} ended (code ${code})` : `${sh.name} ended`, code }); };

  const P = pty();
  if (P) {
    try {
      const p = P.spawn(sh.path, sh.args, { name: "xterm-256color", cols, rows, cwd, env: env(), ...(process.platform === "win32" ? { useConpty: true } : {}) });
      p.onData((d) => onData(d)); p.onExit(({ exitCode }) => end(exitCode));
      return { ok: true, mode: "pty", shell: info, session: { write: (t) => { try { p.write(t); } catch (e) {} }, writeBin: (b) => { try { p.write(Buffer.from(b).toString("latin1")); } catch (e) {} },
        resize: (c, r) => { try { p.resize(c, r); } catch (e) {} }, close: () => { try { p.kill(); } catch (e) {} } } };
    } catch (e) { ptyWhy = (e && e.message) || String(e); /* fall through to the other ways */ }
  }

  const why = () => (ptyWhy ? `\x1b[90m[the built-in terminal couldn't start (${ptyWhy.split("\n")[0].slice(0, 200)}), so ${process.platform === "linux" ? "the computer's own script command is used" : "lines are sent with Enter"}]\x1b[0m\r\n` : "");
  // Linux's `script` (util-linux) works with pipes. The Mac's needs a real terminal on its input
  // ("tcgetattr/ioctl: Operation not supported on socket"), so a Mac without node-pty uses pipes below.
  if (process.platform === "linux" && !process.env.NC_FORCE_PIPES) {
    setTimeout(() => { const w = why(); if (w) onData(w); }, 0);
    // `script` gives the shell a pseudo-terminal. A small sh first writes which terminal it is (for stty later) and
    // sets the size, then becomes the shell.
    const ttyFile = path.join(os.tmpdir(), `nc-tty-${process.pid}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`);
    const inner = `SHELL=${q(sh.path)}; export SHELL; tty > ${q(ttyFile)}; stty rows ${rows} cols ${cols} 2>/dev/null; exec ${[sh.path, ...sh.args].map(q).join(" ")}`;
    const args = ["-q", "-f", "-e", "-c", `/bin/sh -c ${q(inner)}`, "/dev/null"];
    let p; try { p = spawn("script", args, { cwd, env: { ...env(), SHELL: "/bin/sh" }, stdio: ["pipe", "pipe", "pipe"] }); } catch (e) { return { ok: false, message: `The terminal couldn't be started: ${e.message}` }; }
    let tty = "";
    const ttyName = () => { if (!tty) { try { tty = fs.readFileSync(ttyFile, "utf8").trim(); if (tty) fs.unlinkSync(ttyFile); } catch (e) {} } return /^\/dev\//.test(tty) ? tty : ""; };
    const { StringDecoder } = require("string_decoder"), dec = new StringDecoder("utf8");
    p.stdout.on("data", (d) => onData(dec.write(d))); p.stderr.on("data", (d) => onData(dec.write(d)));
    p.on("error", (e) => { onData(`\r\n[the terminal couldn't be started: ${e.code === "ENOENT" ? "this computer has no `script` command" : e.message}]\r\n`); end(1); });
    p.on("close", (code) => { try { fs.unlinkSync(ttyFile); } catch (e) {} end(code); });
    return { ok: true, mode: "pty", shell: info, session: {
      write: (t) => { try { p.stdin.write(t); } catch (e) {} }, writeBin: (b) => { try { p.stdin.write(Buffer.from(b)); } catch (e) {} },
      resize: (c, r) => { const t = ttyName(); if (t) execFile("stty", [process.platform === "darwin" ? "-f" : "-F", t, "rows", String(r), "cols", String(c)], () => {}); },
      close: () => { try { p.kill("SIGHUP"); } catch (e) {} } } };
  }

  // Windows or a Mac without node-pty: pipes. cmd.exe is switched to UTF-8 so names with accents come through; a Mac
  // shell is started as an interactive login shell, so it still shows its prompt.
  setTimeout(() => { const w = why(); if (w) onData(w); }, 0);
  const args = sh.id === "cmd" ? ["/Q", "/K", "chcp 65001>nul"] : sh.id === "pwsh" || sh.id === "powershell" ? ["-NoLogo", "-NoExit", "-Command", "-"] : process.platform === "win32" ? sh.args : ["-i", "-l"];
  let p; try { p = spawn(sh.path, args, { cwd, env: env(), windowsHide: true, stdio: ["pipe", "pipe", "pipe"] }); } catch (e) { return { ok: false, message: `${sh.name} couldn't be started: ${e.message}` }; }
  const { StringDecoder } = require("string_decoder"), d1 = new StringDecoder("utf8"), d2 = new StringDecoder("utf8");
  const nl = (s) => s.replace(/\r?\n/g, "\r\n");
  p.stdout.on("data", (d) => onData(nl(d1.write(d)))); p.stderr.on("data", (d) => onData(nl(d2.write(d))));
  p.on("error", (e) => { onData(`\r\n[${sh.name} couldn't be started: ${e.message}]\r\n`); end(1); });
  p.on("close", (code) => end(code));
  return { ok: true, mode: "lines", shell: info, session: {
    write: (t) => { try { p.stdin.write(String(t).replace(/\r\n?/g, "\r\n")); } catch (e) {} }, writeBin: (b) => { try { p.stdin.write(Buffer.from(b)); } catch (e) {} },
    resize: () => {}, close: () => { if (process.platform !== "win32") { try { p.kill("SIGHUP"); } catch (e) {} return; } try { execFile("taskkill", ["/pid", String(p.pid), "/T", "/F"], () => {}); } catch (e) { try { p.kill(); } catch (x) {} } } } };
}

module.exports = { shells, open, _test: { reset: () => { ptyLib = undefined; }, why: () => ptyWhy } };
