// Post-quantum SSH against a real OpenSSH server (CI starts one in Docker: Alpine's OpenSSH 10 offers
// mlkem768x25519-sha256). Skipped when PQ_SSH_PORT is not set. Run: PQ_SSH_PORT=2222 node scripts/test-pq-openssh.cjs
const Module = require("module"), os = require("os"), fs = require("fs"), path = require("path");
const port = Number(process.env.PQ_SSH_PORT);
if (!port) { console.log("  - PQ_SSH_PORT is not set: the OpenSSH check is skipped\nOK"); process.exit(0); }
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "pq-")), handlers = {};
const fake = { ipcMain: { handle: (ch, f) => { handlers[ch] = f; } }, app: { getPath: () => DATA } };
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
const T = require("../electron/terminal.js"); T.register(() => true);
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const got = [], bin = [], w = { isDestroyed: () => false, send: (ch, id, d) => { if (ch === "term:data") got.push(d); if (ch === "term:bin") bin.push(...d); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const r = await handlers["term:open"]({ sender: w, senderFrame: { url: "https://netconfig.invalid/" } }, "pq", { proto: "ssh", host: "127.0.0.1", port, user: "netconfig", password: "pqtest", pqOnly: true });
  await wait(1500);
  ok(r.ok, `signed in to OpenSSH with only the post-quantum key exchange${r.ok ? "" : ": " + r.message}`);
  ok(/\[key exchange mlkem768x25519-sha256 \(post-quantum\)/.test(got.join("")), "OpenSSH agreed mlkem768x25519-sha256");
  handlers["term:write"]({ sender: w }, "pq", "echo pq-$((40+2))\n"); await wait(800);
  ok(/pq-42/.test(got.join("")), "the shell answers over the post-quantum connection");
  handlers["term:close"]({ sender: w }, "pq");
  // The security key path runs this computer's real OpenSSH client; without a key it falls back to the password, which
  // OpenSSH asks through NetConfig's SSH_ASKPASS helper. That checks the helper, -tt and the pipes for real.
  const g2 = [], w2 = { isDestroyed: () => false, send: (ch, id, d) => { if (ch === "term:data") g2.push(d);
    if (ch === "term:prompt") handlers["term:answer"]({ senderFrame: { url: "https://netconfig.invalid/" } }, id, /password/i.test(d.prompts[0].prompt) ? ["pqtest"] : null); } };
  const r2 = await handlers["term:open"]({ sender: w2, senderFrame: { url: "https://netconfig.invalid/" } }, "sys", { proto: "ssh", host: "127.0.0.1", port, user: "netconfig", auth: "fido" });
  await wait(4000); handlers["term:write"]({ sender: w2 }, "sys", "echo sys-$((40+2))\n"); await wait(1500);
  ok(r2.ok && /sys-42/.test(g2.join("")), `this computer's OpenSSH signs in through NetConfig's askpass helper${/sys-42/.test(g2.join("")) ? "" : ": " + JSON.stringify(g2.join("").slice(-400))}`);
  handlers["term:close"]({ sender: w2 }, "sys");
  console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
})();
