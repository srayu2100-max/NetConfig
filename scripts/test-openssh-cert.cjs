// SSH certificate sign-in against a real OpenSSH server started here (roadmap Must 7): a CA signs the user's key, sshd
// trusts only the CA (no authorized_keys), and NetConfig signs in with the key and its -cert.pub through this
// computer's OpenSSH. A key without a certificate must be refused. Skipped when ssh or sshd is not installed.
const Module = require("module"), os = require("os"), fs = require("fs"), path = require("path"), { execFileSync, spawn } = require("child_process");
const has = (p) => { try { execFileSync(p, ["-V"], { stdio: "ignore" }); return true; } catch (e) { return false; } };
const SSHD = ["/usr/sbin/sshd", "/usr/local/sbin/sshd"].find((p) => fs.existsSync(p));
if (!SSHD || !has("ssh") || process.platform === "win32") { console.log("  - ssh or sshd is not installed: the certificate check is skipped\nOK"); process.exit(0); }
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "cert-")), handlers = {};
const fake = { ipcMain: { handle: (ch, f) => { handlers[ch] = f; } }, app: { getPath: () => DATA } };
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
const T = require("../electron/terminal.js"); T.register(() => true);
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const kg = (...a) => execFileSync("ssh-keygen", ["-q", ...a], { stdio: "ignore" });
const user = os.userInfo().username, port = 20000 + Math.floor(Math.random() * 20000);
kg("-t", "ed25519", "-N", "", "-f", path.join(DATA, "ca")); kg("-t", "ed25519", "-N", "", "-f", path.join(DATA, "host"));
kg("-t", "ed25519", "-N", "", "-f", path.join(DATA, "user")); kg("-t", "ed25519", "-N", "", "-f", path.join(DATA, "plain"));
kg("-s", path.join(DATA, "ca"), "-I", "netconfig-test", "-n", user, "-V", "+10m", path.join(DATA, "user.pub"));
fs.writeFileSync(path.join(DATA, "sshd_config"), [`Port ${port}`, "ListenAddress 127.0.0.1", `HostKey ${path.join(DATA, "host")}`, `TrustedUserCAKeys ${path.join(DATA, "ca.pub")}`,
  "AuthorizedKeysFile none", "PasswordAuthentication no", "KbdInteractiveAuthentication no", "PubkeyAuthentication yes", "UsePAM no", "StrictModes no", `PidFile ${path.join(DATA, "pid")}`].join("\n") + "\n");
try { fs.mkdirSync("/run/sshd", { recursive: true }); } catch (e) {}   // sshd wants it; a non-root run may not be able to make it
const d = spawn(SSHD, ["-D", "-e", "-f", path.join(DATA, "sshd_config")], { stdio: ["ignore", "ignore", "pipe"] }); let dlog = ""; d.stderr.on("data", (x) => { dlog += x; });
const term = async (id, extra) => { const got = [], w = { isDestroyed: () => false, send: (ch, i, x) => { if (ch === "term:data") got.push(String(x)); if (ch === "term:prompt") handlers["term:answer"]({ senderFrame: { url: "https://netconfig.invalid/" } }, i, null); } };
  const r = await handlers["term:open"]({ sender: w, senderFrame: { url: "https://netconfig.invalid/" } }, id, { proto: "ssh", host: "127.0.0.1", port, user, ...extra });
  await wait(2500); if (r.ok) handlers["term:write"]({ sender: w }, id, "echo cert-$((40+2)); exit\n"); await wait(2000); return { r, txt: got.join("") }; };
(async () => {
  await wait(800);
  // sshd that can't start here (no privilege-separation folder or no rights, as on some CI runners) is reported, not failed.
  if (d.exitCode !== null) { console.log(`  - sshd couldn't start here, the certificate check is skipped: ${dlog.trim().split("\n").pop()}\nOK`); process.exit(0); }
  let x = await term("cert", { auth: "cert", keyPath: path.join(DATA, "user") });
  ok(x.r.ok && /cert-42/.test(x.txt), `signed in to OpenSSH with a CA-signed certificate${/cert-42/.test(x.txt) ? "" : ": " + JSON.stringify(x.txt.slice(-300)) + dlog.slice(-300)}`);
  x = await term("plain", { auth: "cert", keyPath: path.join(DATA, "plain") });
  ok(!/cert-42/.test(x.txt), "a key without a certificate is refused by the same server");
  d.kill(); console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
})();
