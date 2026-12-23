// Runs the terminal on this computer from the built app itself (the build checks it, .github/workflows/build.yml):
//   ELECTRON_RUN_AS_NODE=1 <the app's program> scripts/check-packaged-terminal.cjs <path to app.asar>
// It loads electron/localterm.js from inside app.asar, as the app does, opens the usual shell and runs a command. It fails
// unless node-pty gave the shell a real pseudo-terminal (a Mac once fell back to `script`, owner, 23 Dec 2026).
const path = require("path");
// An absolute path: require() takes "release/…" for a package name, not a file (both builds failed so, 23 Dec 2026).
const asar = path.resolve(process.argv[2] || "");
const L = require(path.join(asar, "electron", "localterm.js"));
const list = L.shells();
console.log("shells:", list.map((s) => `${s.id} (${s.path})`).join(", "));
let out = "", end = null;
const r = L.open({ shell: list[0] && list[0].id, cols: 100, rows: 30 }, (d) => { out += d; }, (i) => { end = i; });
console.log("open:", JSON.stringify({ ok: r.ok, mode: r.mode, shell: r.shell, message: r.message }));
if (!r.ok) process.exit(1);
setTimeout(() => r.session.write("echo nc-terminal-ok\r"), 3000);
setTimeout(() => {
  const n = out.split("nc-terminal-ok").length - 1;
  console.log("output:", JSON.stringify(out.slice(-600)));
  const why = L._test.why();
  if (why) console.log("node-pty:", why);
  r.session.close();
  if (r.mode !== "pty" || why) { console.log("FAIL: the built-in terminal (node-pty) didn't start"); process.exit(1); }
  if (n < 2) { console.log("FAIL: the command's output didn't come back"); process.exit(1); }
  console.log("OK: the shell runs in a pseudo-terminal from the built app");
  setTimeout(() => process.exit(0), 300);
}, 7000);
