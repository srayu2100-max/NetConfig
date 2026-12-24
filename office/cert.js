// A certificate the office server makes for itself when it isn't given one (24 Dec 2026): ECDSA P-256, two years, signed by
// itself. NetConfig and the collectors remember its fingerprint, and a browser warns once. A company certificate is better.
const crypto = require("crypto"), fs = require("fs"), path = require("path"), os = require("os"), net = require("net");
const tlv = (t, ...b) => { const c = Buffer.concat(b), n = c.length; return Buffer.concat([Buffer.from(n < 128 ? [t, n] : n < 256 ? [t, 0x81, n] : [t, 0x82, n >> 8, n & 255]), c]); }, seq = (...b) => tlv(0x30, ...b);
const oid = (s) => { const [a, b, ...r] = s.split(".").map(Number), o = [a * 40 + b]; for (let v of r) { const p = [v & 127]; while ((v >>= 7)) p.unshift((v & 127) | 128); o.push(...p); } return tlv(6, Buffer.from(o)); };
const time = (d) => tlv(0x18, Buffer.from(d.toISOString().replace(/[-:T]|\.\d+/g, ""))), ext = (o, crit, v) => seq(oid(o), ...(crit ? [Buffer.from([1, 1, 255])] : []), tlv(4, v));
function make(names) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }), alg = seq(oid("1.2.840.10045.4.3.2")), who = seq(tlv(0x31, seq(oid("2.5.4.3"), tlv(12, Buffer.from("NetConfig office server"))))), from = new Date(Date.now() - 864e5), to = new Date(Date.now() + 730 * 864e5), sn = crypto.randomBytes(16); sn[0] = (sn[0] & 0x7f) | 1;
  const ip = (n) => net.isIPv4(n) ? Buffer.from(n.split(".").map(Number)) : null, alt = seq(...names.map((n) => ip(n) ? tlv(0x87, ip(n)) : tlv(0x82, Buffer.from(n))));
  const tbs = seq(tlv(0xa0, Buffer.from([2, 1, 2])), tlv(2, sn), alg, who, seq(time(from), time(to)), who, publicKey.export({ type: "spki", format: "der" }), tlv(0xa3, seq(ext("2.5.29.19", true, seq()), ext("2.5.29.15", true, Buffer.from([3, 2, 7, 0x80])), ext("2.5.29.37", false, seq(oid("1.3.6.1.5.5.7.3.1"))), ext("2.5.29.17", false, alt))));
  const der = seq(tbs, alg, tlv(3, Buffer.from([0]), crypto.sign("sha256", tbs, privateKey)));
  return { cert: `-----BEGIN CERTIFICATE-----\n${der.toString("base64").match(/.{1,64}/g).join("\n")}\n-----END CERTIFICATE-----\n`, key: privateKey.export({ type: "pkcs8", format: "pem" }) };
}
// The certificate in the data folder; made when there is none, and again a month before it ends.
function own(dir, host) { const c = path.join(dir, "tls.crt"), k = path.join(dir, "tls.key"); try { const cert = fs.readFileSync(c, "utf8"); if (Date.parse(new crypto.X509Certificate(cert).validTo) > Date.now() + 30 * 864e5) return { cert, key: fs.readFileSync(k, "utf8") }; } catch (e) {}
  const ips = Object.values(os.networkInterfaces()).flat().filter((x) => x.family === "IPv4").map((x) => x.address), r = make([...new Set([host, os.hostname(), "localhost", "127.0.0.1", ...ips].filter((n) => n && /^[\w.-]+$/.test(n)))]); fs.writeFileSync(k, r.key, { mode: 0o600 }); fs.writeFileSync(c, r.cert); return r; }
module.exports = { make, own };
