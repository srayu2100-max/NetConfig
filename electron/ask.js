// One question to a company's own server (password vaults, ticket systems, Batfish, RESTCONF): JSON in and out over HTTPS.
// Certificates are checked against the usual list, this Mac's own keychain and, if given, the company's CA file. A redirect is
// never followed, because the sign-in would go with it. Plain http only works to this computer, unless the caller allows it.
const http = require("http"), https = require("https"), tls = require("tls"), fs = require("fs");
let system = null;
const systemCas = () => { if (system === null) { try { system = [...tls.getCACertificates("default"), ...tls.getCACertificates("system")]; } catch (e) { system = []; } } return system; };
const local = (h) => /^(localhost|127(\.\d+){3}|\[::1\])$/i.test(h);

// The address without its last slash, or an Error with what is wrong.
function base(url, { http: plain = false } = {}) {
  let u; try { u = new URL(String(url || "").trim()); } catch (e) { throw new Error("Type the whole address, like https://server.example.com."); }
  if (u.username || u.password) throw new Error("Leave the user name and password out of the address.");
  if (u.protocol !== "https:" && !(u.protocol === "http:" && (plain || local(u.hostname)))) throw new Error("The address must start with https://, because a password or token goes with it.");
  return (u.origin + u.pathname).replace(/\/+$/, "");
}
// ask({ method, url, headers, body, ca, cert, key, pfx, passphrase, reject, ms, max }) answers { status, headers, text, json }.
function ask(o) {
  return new Promise((res, rej) => {
    const u = new URL(o.url), body = o.body == null ? null : Buffer.isBuffer(o.body) || typeof o.body === "string" ? Buffer.from(o.body) : Buffer.from(JSON.stringify(o.body));
    const headers = { Accept: "application/json", "User-Agent": "NetConfig", ...(body ? { "Content-Type": "application/json", "Content-Length": body.length } : {}), ...(o.headers || {}) };
    const opt = { method: o.method || "GET", headers, agent: false, ...(u.protocol === "https:" ? { ...(systemCas().length || o.ca ? { ca: [...systemCas(), ...(systemCas().length ? [] : tls.rootCertificates), ...(o.ca ? [o.ca] : [])] } : {}), cert: o.cert, key: o.key, pfx: o.pfx, passphrase: o.passphrase, ...(o.checkServerIdentity ? { checkServerIdentity: o.checkServerIdentity } : {}), ...(o.pin ? { rejectUnauthorized: false } : {}) } : {}) };
    const req = (u.protocol === "https:" ? https : http).request(u, opt, (r) => {
      const parts = []; let n = 0; const max = o.max || 20e6;
      r.on("data", (d) => { n += d.length; if (n > max) { req.destroy(new Error("The answer is too long.")); return; } parts.push(d); });
      r.on("end", () => { const text = Buffer.concat(parts).toString("utf8"); let json = null; try { json = JSON.parse(text); } catch (e) {} res({ status: r.statusCode, headers: r.headers, text, json }); });
      r.on("error", rej);
    });
    // A device's own self-signed certificate: the caller compares its fingerprint before anything is sent.
    if (o.pin && u.protocol === "https:") req.on("socket", (s) => s.once("secureConnect", () => { const c = s.getPeerCertificate(), m = o.pin(c && c.fingerprint256, s.authorized); if (m) req.destroy(new Error(m)); else send(); }));
    const send = () => { if (body) req.write(body); req.end(); };
    req.setTimeout(o.ms || 20000, () => req.destroy(Object.assign(new Error("It didn't answer in time."), { code: "ETIMEDOUT" }))); req.on("error", rej);
    if (!(o.pin && u.protocol === "https:")) send();
  });
}
function why(e, who) {
  const c = (e && e.code) || "", m = String((e && e.message) || e);
  if (c === "ETIMEDOUT") return `${who} didn't answer in time.`;
  if (c === "ECONNREFUSED") return `${who} refused the connection: check the address and port.`;
  if (c === "ENOTFOUND" || c === "EAI_AGAIN") return `${who}'s name couldn't be found: check the address.`;
  if (/CERT|SELF_SIGNED|UNABLE_TO|ERR_TLS/.test(c)) return `${who}'s certificate isn't trusted here (${m}). If your company has its own CA, choose its certificate file (PEM).`;
  return `${who}: ${m}`;
}
const readPem = (file) => { if (!file) return undefined; let b; try { if (fs.statSync(file).size > 1e6) throw 0; b = fs.readFileSync(file); } catch (e) { throw new Error(`The file ${file} couldn't be opened.`); } return b; };
// For a TLS connection that isn't HTTPS (gnmi.js): the same list of trusted issuers.
const rootCas = () => { const s = systemCas(); return s.length ? s : undefined; };
module.exports = { ask, base, why, readPem, rootCas };
