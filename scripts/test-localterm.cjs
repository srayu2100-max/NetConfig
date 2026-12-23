// Checks localterm.js (the terminal on this computer) without Electron: node scripts/test-localterm.cjs
// Both ways on a Mac or Linux: node-pty when it is installed, and the computer's own `script` command (NC_NO_PTY).
const L = require("../electron/localterm.js");
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function run(label) {
  L._test.reset(); let out = "", end = null;
  const r = L.open({ shell: L.shells().some((s) => s.id === "bash") ? "bash" : "", cols: 100, rows: 30, cwd: require("os").tmpdir() }, (d) => { out += d; }, (i) => { end = i; });
  ok(r.ok && r.mode === "pty", `${label}: the shell starts with a pseudo-terminal (${r.mode})`);
  if (!r.ok) return;
  await wait(500); r.session.write("echo hi-$((40+2)); stty size\r"); await wait(500);
  ok(/hi-42/.test(out) && /30 100/.test(out), `${label}: a command runs, at the terminal's size`);
  r.session.resize(120, 40); await wait(300); r.session.write("stty size\r"); await wait(500);
  ok(/40 120/.test(out), `${label}: a new window size reaches the shell`);
  r.session.write("sleep 20\r"); await wait(300); r.session.write("\x03echo after-ctrl-c\r"); await wait(500);
  ok(/\rafter-ctrl-c\r?\n/.test(out), `${label}: Ctrl+C stops the running command`);
  r.session.write("exit\r"); await wait(600);
  ok(end && end.code === 0, `${label}: exit ends it`);
}
(async () => {
  if (process.platform === "win32") { console.log("OK (Windows: checked in the app)"); return; }
  ok(L.shells().length > 0 && L.shells().every((s) => s.path.startsWith("/")), `the shells on this computer are found: ${L.shells().map((s) => s.id).join(", ")}`);
  let hasPty = false; try { require("node-pty"); hasPty = true; } catch (e) {}
  if (hasPty) await run("node-pty");
  process.env.NC_NO_PTY = "1"; await run("script");
  // Pipes, as on a Mac without node-pty (NC_FORCE_PIPES): the shell still answers, line by line, and says why.
  { process.env.NC_FORCE_PIPES = "1"; L._test.reset(); let out = "", end = null;
    const r = L.open({ shell: "bash", cols: 80, rows: 24 }, (d) => { out += d; }, (i) => { end = i; });
    ok(r.ok && r.mode === "lines", `pipes: the shell starts line by line (${r.mode})`);
    await wait(600); r.session.write("echo piped-$((6*7))\r"); await wait(600);
    ok(/piped-42/.test(out), "pipes: a command runs and its output shows");
    r.session.close(); await wait(400); ok(!!end, "pipes: Close ends the shell"); delete process.env.NC_FORCE_PIPES; }
  console.log(fail ? `\nFAIL — ${fail} problem(s)` : "\nOK"); process.exit(fail ? 1 : 0);
})();
