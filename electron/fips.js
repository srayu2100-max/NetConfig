// FIPS mode (23 Dec 2026, Settings): only algorithms NIST approves, and nothing that sends a password in the clear.
//   SSH      ECDH on the NIST curves or Diffie-Hellman 2048 bits and up with SHA-2, AES-GCM or AES-CTR, HMAC-SHA-2, and
//            ECDSA, Ed25519 (FIPS 186-5) or RSA (2048 bits and up, SHA-2) keys. X25519 isn't approved for key exchange, so
//            the post-quantum exchange, which is ML-KEM joined with X25519, isn't offered either.
//   Refused  Telnet, FTP without TLS, VNC, Mosh (AES-OCB), Remote Desktop inside the app (its sign-in uses NTLM: MD4, MD5
//            and RC4), SNMP v1 and v2c, and SNMP v3 with MD5 or DES.
// It chooses algorithms; it doesn't make NetConfig a validated module: the code that runs them (OpenSSL's or BoringSSL's in
// Electron) has no FIPS 140 certificate, and the setting says so.
const { app, ipcMain } = require("electron"), fs = require("fs"), path = require("path"), tls = require("tls");
const FILE = () => path.join(app.getPath("userData"), "fips.json");
let state = null;
const on = () => { if (state === null) { try { state = JSON.parse(fs.readFileSync(FILE(), "utf8")).on === true; } catch (e) { state = false; } } return state; };
const SSH = { kex: ["ecdh-sha2-nistp256", "ecdh-sha2-nistp384", "ecdh-sha2-nistp521", "diffie-hellman-group16-sha512", "diffie-hellman-group18-sha512", "diffie-hellman-group14-sha256"],
  cipher: ["aes256-gcm@openssh.com", "aes128-gcm@openssh.com", "aes256-ctr", "aes192-ctr", "aes128-ctr"], hmac: ["hmac-sha2-256-etm@openssh.com", "hmac-sha2-512-etm@openssh.com", "hmac-sha2-256", "hmac-sha2-512"],
  serverHostKey: ["ecdsa-sha2-nistp256", "ecdsa-sha2-nistp384", "ecdsa-sha2-nistp521", "ssh-ed25519", "rsa-sha2-512", "rsa-sha2-256"] };
// The same for this computer's own OpenSSH (sysssh.js). A jump host is reached by a second ssh, which only reads a settings file.
const KEYS = ["ecdsa-sha2-nistp256-cert-v01@openssh.com", "ecdsa-sha2-nistp384-cert-v01@openssh.com", "ecdsa-sha2-nistp521-cert-v01@openssh.com", "ssh-ed25519-cert-v01@openssh.com", "rsa-sha2-512-cert-v01@openssh.com", "rsa-sha2-256-cert-v01@openssh.com", ...SSH.serverHostKey];
const USER = [...KEYS, "sk-ecdsa-sha2-nistp256-cert-v01@openssh.com", "sk-ecdsa-sha2-nistp256@openssh.com", "sk-ssh-ed25519-cert-v01@openssh.com", "sk-ssh-ed25519@openssh.com"];
const openssh = () => [`KexAlgorithms ${SSH.kex.join()}`, `Ciphers ${SSH.cipher.join()}`, `MACs ${SSH.hmac.join()}`, `HostKeyAlgorithms ${KEYS.join()}`, `PubkeyAcceptedAlgorithms ${USER.join()}`, "RequiredRSASize 2048"];
const FTP_CIPHERS = "ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:DHE-RSA-AES256-GCM-SHA384:DHE-RSA-AES128-GCM-SHA256";
const TLS = { minVersion: "TLSv1.2", maxVersion: "TLSv1.2", ciphers: FTP_CIPHERS, ecdhCurve: "P-256:P-384:P-521" };
const WHY = { telnet: "Telnet sends passwords in the clear", ftp: "this server offers FTP without TLS, which sends passwords in the clear", vnc: "VNC's own encryption isn't approved", mosh: "Mosh encrypts with AES-OCB, which isn't approved",
  rdp: "Remote Desktop inside the app signs in with methods that aren't approved (NTLM)", snmp: "SNMP v1 and v2c send the community in the clear. Use v3 with SHA and AES", snmp3: "SNMP v3 needs SHA for authentication and AES for privacy here", pq: "the post-quantum key exchange includes X25519, which isn't approved" };
const no = (k) => `FIPS mode is on, and ${WHY[k]}. (Settings › Security and links › FIPS mode)`;
// null when `k` may be used, otherwise the answer to give.
const refuse = (k) => on() ? { ok: false, code: "fips", message: no(k) } : null;
// An SSH public key as it goes over the wire: null when it is strong enough, otherwise why not.
function weakKey(raw) { try { let at = 0; const next = () => { const n = raw.readUInt32BE(at), b = raw.subarray(at + 4, at + 4 + n); at += 4 + n; return b; }, type = next().toString("latin1");
  if (type === "ssh-dss") return "it is a DSA key"; if (type !== "ssh-rsa") return null; next(); let n = next(); while (n.length && !n[0]) n = n.subarray(1);
  const bits = n.length * 8 - (n.length ? Math.clz32(n[0]) - 24 : 0); return bits < 2048 ? `it is an RSA key of ${bits} bits, and 2048 is the least` : null; } catch (e) { return "it can't be read"; } }
const plain = { min: tls.DEFAULT_MIN_VERSION };
const use = () => { tls.DEFAULT_MIN_VERSION = on() ? "TLSv1.2" : plain.min; };
function register(isApp) {
  const mine = (e) => { try { return isApp(e.senderFrame.url); } catch (x) { return false; } };
  ipcMain.handle("fips:get", (e) => mine(e) && on());
  ipcMain.handle("fips:set", (e, v) => { if (!mine(e)) return false; const t = `${FILE()}.tmp`; fs.mkdirSync(path.dirname(FILE()), { recursive: true }); fs.writeFileSync(t, JSON.stringify({ on: v === true })); fs.renameSync(t, FILE()); state = v === true; use();
    try { require("./audit")._test.add({ session: "", host: "", proto: "", kind: "change", text: `FIPS mode turned ${state ? "on" : "off"}` }); } catch (x) {} return state; });
  use();
}
module.exports = { on, SSH, TLS, openssh, refuse, no, weakKey, register, _test: { set: (v) => { state = v; } } };
