// NetConfig's SNMP engine (market report, Dec 2026, roadmap E2 and Must #8: "SNMP suite: MIB browser, walker, trap
// receiver, live interface and CPU graphs"). Only Node's own modules: nothing to buy or download.
//
//   Versions      v1, v2c and v3 (USM: MD5, SHA-1, SHA-224/256/384/512; DES, AES-128, AES-192/256 as Net-SNMP
//                 does them and as Cisco does them)
//   Requests      get, get next, get bulk, set, and walk (bulk on v2c/v3, get next on v1)
//   Traps         a listener for v1 and v2c traps and informs (an inform is answered), and v3 traps from the users
//                 typed in the Trap receiver
//
// The page (src/netconfig/tools/Snmp.tsx) gets numbers back and names them with its own MIB tree (mib.ts), so a MIB
// file loaded there names what this engine reads. It reaches the engine through window.netconfigDesktop.snmp (preload.js).
const { ipcMain } = require("electron");
const dgram = require("dgram");
const net = require("net");
const dns = require("dns");
const crypto = require("crypto");

const send = (wc, ch, ...a) => { if (wc && !wc.isDestroyed()) wc.send(ch, ...a); };

// ======================================================================================================================
// BER (the way SNMP writes numbers, text and names on the wire)
// ======================================================================================================================
const T = { INT: 0x02, OCTETS: 0x04, NULL: 0x05, OID: 0x06, SEQ: 0x30, IP: 0x40, COUNTER: 0x41, GAUGE: 0x42, TICKS: 0x43, OPAQUE: 0x44, COUNTER64: 0x46,
  NOSUCHOBJECT: 0x80, NOSUCHINSTANCE: 0x81, ENDOFMIB: 0x82 };
const PDU = { GET: 0xa0, NEXT: 0xa1, RESPONSE: 0xa2, SET: 0xa3, TRAP1: 0xa4, BULK: 0xa5, INFORM: 0xa6, TRAP2: 0xa7, REPORT: 0xa8 };
const TYPE_NAME = { 0x02: "Integer", 0x04: "OctetString", 0x05: "Null", 0x06: "OID", 0x40: "IpAddress", 0x41: "Counter32", 0x42: "Gauge32", 0x43: "TimeTicks", 0x44: "Opaque",
  0x46: "Counter64", 0x80: "NoSuchObject", 0x81: "NoSuchInstance", 0x82: "EndOfMibView" };

const lenBytes = (n) => { if (n < 128) return Buffer.from([n]); const b = []; while (n > 0) { b.unshift(n & 255); n = Math.floor(n / 256); } return Buffer.from([0x80 | b.length, ...b]); };
const tlv = (tag, body) => Buffer.concat([Buffer.from([tag]), lenBytes(body.length), body]);
const seq = (...parts) => tlv(T.SEQ, Buffer.concat(parts));
// Two's complement, shortest form. Unsigned types get a leading 0 when their top bit is set, as BER wants.
function intBody(v) { let n = BigInt(v); const out = [];
  for (;;) { const b = Number(n & 0xffn); out.unshift(b); n >>= 8n; if ((n === 0n && !(b & 0x80)) || (n === -1n && (b & 0x80))) break; }
  return Buffer.from(out); }
const encInt = (v, tag = T.INT) => tlv(tag, intBody(v));
const encStr = (s) => tlv(T.OCTETS, Buffer.isBuffer(s) ? s : Buffer.from(String(s)));
function encOid(oid) {
  const p = String(oid).replace(/^\./, "").split(".").map(Number);
  if (p.length < 2 || p.some((x) => !Number.isInteger(x) || x < 0)) throw new Error(`"${oid}" isn't an OID like 1.3.6.1.2.1.1.5.0.`);
  const out = [40 * p[0] + p[1]];
  for (const n of p.slice(2)) { const s = [n & 127]; let x = Math.floor(n / 128); while (x > 0) { s.unshift((x & 127) | 128); x = Math.floor(x / 128); } out.push(...s); }
  return tlv(T.OID, Buffer.from(out));
}

function readTlv(b, i) {
  if (i + 2 > b.length) throw new Error("short packet");
  const tag = b[i]; let len = b[i + 1], off = i + 2;
  if (len & 0x80) { const n = len & 127; if (n > 4) throw new Error("bad length"); len = 0; for (let k = 0; k < n; k++) len = len * 256 + b[off + k]; off += n; }
  if (off + len > b.length) throw new Error("short packet");
  return { tag, start: off, end: off + len };
}
const kids = (b, t) => { const out = []; for (let i = t.start; i < t.end;) { const c = readTlv(b, i); out.push(c); i = c.end; } return out; };
const body = (b, t) => b.subarray(t.start, t.end);
function decOid(b, t) { const s = body(b, t); if (!s.length) return ""; const p = s[0] >= 80 ? [2, s[0] - 80] : [Math.floor(s[0] / 40), s[0] % 40]; let x = 0;
  for (const c of s.subarray(1)) { x = x * 128 + (c & 127); if (!(c & 128)) { p.push(x); x = 0; } } return p.join("."); }
function decBig(b, t, signed) { const s = body(b, t); let n = 0n; for (const c of s) n = (n << 8n) | BigInt(c); if (signed && s.length && (s[0] & 0x80)) n -= 1n << BigInt(8 * s.length); return n; }
const decNum = (b, t, signed = false) => Number(decBig(b, t, signed));
const hexOf = (buf) => [...buf].map((x) => x.toString(16).padStart(2, "0")).join(":");
// Text when it reads as text (a trailing NUL, which some agents add, is dropped); otherwise hex, like 00:1a:2b:3c:4d:5e.
function octets(buf) {
  let s = buf; while (s.length && s[s.length - 1] === 0) s = s.subarray(0, s.length - 1);
  const txt = s.toString("utf8");
  const text = s.length > 0 && !txt.includes("\ufffd") && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(txt);
  return { value: text ? txt : hexOf(buf), hex: hexOf(buf), text };
}
// One value as the page gets it: { type, value } (+ hex for octet strings). Counter64 is a decimal string, as it can be
// bigger than a JavaScript number holds exactly.
function decValue(b, v) {
  const type = TYPE_NAME[v.tag] || `0x${v.tag.toString(16)}`;
  switch (v.tag) {
    case T.INT: return { type, value: decNum(b, v, true) };
    case T.OCTETS: { const o = octets(body(b, v)); return { type, value: o.value, hex: o.hex, text: o.text }; }
    case T.OID: return { type, value: decOid(b, v) };
    case T.IP: return { type, value: [...body(b, v)].join(".") };
    case T.COUNTER: case T.GAUGE: case T.TICKS: return { type, value: decNum(b, v) };
    case T.COUNTER64: return { type, value: decBig(b, v, false).toString() };
    case T.OPAQUE: return { type, value: hexOf(body(b, v)), hex: hexOf(body(b, v)) };
    default: return { type, value: null };
  }
}
// A value to send with a set: [type, value] as the page gives it.
function encValue(type, value) {
  const t = String(type || "").toLowerCase();
  if (t === "integer" || t === "i") { if (!/^-?\d+$/.test(String(value).trim())) throw new Error("An Integer is a whole number."); return encInt(String(value).trim()); }
  if (t === "unsigned" || t === "gauge32" || t === "u") return encInt(String(value).trim(), T.GAUGE);
  if (t === "counter32" || t === "c") return encInt(String(value).trim(), T.COUNTER);
  if (t === "timeticks" || t === "t") return encInt(String(value).trim(), T.TICKS);
  if (t === "counter64") return encInt(String(value).trim(), T.COUNTER64);
  if (t === "octetstring" || t === "string" || t === "s") return encStr(String(value));
  if (t === "hex" || t === "x") { const h = String(value).replace(/[^0-9a-f]/gi, ""); if (h.length % 2) throw new Error("Hex needs two digits per byte."); return encStr(Buffer.from(h, "hex")); }
  if (t === "oid" || t === "o") return encOid(String(value).trim());
  if (t === "ipaddress" || t === "a") { if (!net.isIPv4(String(value).trim())) throw new Error("An IpAddress is like 10.0.0.1."); return tlv(T.IP, Buffer.from(String(value).trim().split(".").map(Number))); }
  if (t === "null") return tlv(T.NULL, Buffer.alloc(0));
  throw new Error(`Unknown type "${type}".`);
}
const NULLV = tlv(T.NULL, Buffer.alloc(0));
const encBinds = (binds) => seq(...binds.map(([oid, val]) => seq(encOid(oid), val || NULLV)));
function decBinds(b, t) { return kids(b, t).map((vb) => { const [o, v] = kids(b, vb); return { oid: decOid(b, o), ...decValue(b, v) }; }); }

function encPdu(tag, reqId, binds, a = 0, c = 0) { return tlv(tag, Buffer.concat([encInt(reqId), encInt(a), encInt(c), encBinds(binds)])); }
// A PDU: a request or response, a v2 trap or inform, a report, or a v1 trap with its own fields.
function decPdu(b, t) {
  const k = kids(b, t);
  if (t.tag === PDU.TRAP1) {
    const [ent, addr, gen, spec, ts, vbl] = k;
    return { tag: t.tag, enterprise: decOid(b, ent), agent: [...body(b, addr)].join("."), generic: decNum(b, gen, true), specific: decNum(b, spec, true), uptime: decNum(b, ts), binds: decBinds(b, vbl) };
  }
  const [rid, est, eix, vbl] = k;
  return { tag: t.tag, reqId: decNum(b, rid, true), errorStatus: decNum(b, est, true), errorIndex: decNum(b, eix, true), binds: decBinds(b, vbl) };
}

// ======================================================================================================================
// v3: the user-based security model (RFC 3414, RFC 3826, RFC 7860)
// ======================================================================================================================
const AUTH = { MD5: ["md5", 12], SHA: ["sha1", 12], "SHA-224": ["sha224", 16], "SHA-256": ["sha256", 24], "SHA-384": ["sha384", 32], "SHA-512": ["sha512", 48] };
// [cipher, key length, block, how a short key is lengthened]
const PRIV = { DES: ["des", 16, 8], AES: ["aes-128-cfb", 16, 16], "AES-192": ["aes-192-cfb", 24, 16, "blumenthal"], "AES-256": ["aes-256-cfb", 32, 16, "blumenthal"],
  "AES-192-C": ["aes-192-cfb", 24, 16, "reeder"], "AES-256-C": ["aes-256-cfb", 32, 16, "reeder"] };
const authOf = (p) => AUTH[String(p || "SHA").toUpperCase().replace(/^SHA1$/, "SHA").replace(/^SHA(\d{3})$/, "SHA-$1")];
const privOf = (p) => PRIV[String(p || "AES").toUpperCase().replace(/^AES-?128$/, "AES").replace(/^AES(\d{3})/, "AES-$1")];
const kuCache = new Map();
// The password made into a key (1 MB of the password, hashed), then tied to one agent's engine ID.
function passwordToKey(hash, pass) {
  const id = `${hash}\0${pass}`; if (kuCache.has(id)) return kuCache.get(id);
  const pb = Buffer.from(String(pass)); if (!pb.length) throw new Error("The v3 password is empty.");
  const ku = crypto.createHash(hash).update(Buffer.alloc(1048576, pb)).digest(); kuCache.set(id, ku); return ku;
}
const localize = (hash, ku, engineId) => crypto.createHash(hash).update(Buffer.concat([ku, engineId, ku])).digest();
function privKey(authHash, pass, engineId, priv) {
  let k = localize(authHash, passwordToKey(authHash, pass), engineId);
  const need = priv[0] === "des" ? 16 : priv[1];
  while (k.length < need) {
    // Net-SNMP (Blumenthal draft): Kul || H(Kul). Cisco (Reeder draft): Kul || localize(password-to-key(Kul)).
    k = Buffer.concat([k, priv[3] === "reeder" ? localize(authHash, passwordToKey(authHash, k.toString("latin1")), engineId) : crypto.createHash(authHash).update(k).digest()]);
  }
  return k;
}
// Single DES is not in OpenSSL 3's default set; triple DES with one key three times is the same cipher.
const desCipher = (enc, key, iv) => (enc ? crypto.createCipheriv : crypto.createDecipheriv)("des-ede3-cbc", Buffer.concat([key, key, key]), iv).setAutoPadding(false);
let saltDes = crypto.randomInt(0, 0xffffffff), saltAes = BigInt("0x" + crypto.randomBytes(8).toString("hex"));
function encrypt(priv, key, boots, time, data) {
  if (priv[0] === "des") {
    const salt = Buffer.alloc(8); salt.writeUInt32BE(boots >>> 0, 0); salt.writeUInt32BE((saltDes = (saltDes + 1) >>> 0), 4);
    const iv = Buffer.from(key.subarray(8, 16).map((x, i) => x ^ salt[i]));
    const pad = (8 - (data.length % 8)) % 8, d = Buffer.concat([data, Buffer.alloc(pad)]);
    const c = desCipher(true, key.subarray(0, 8), iv); return { data: Buffer.concat([c.update(d), c.final()]), salt };
  }
  saltAes = (saltAes + 1n) & 0xffffffffffffffffn; const salt = Buffer.alloc(8); salt.writeBigUInt64BE(saltAes);
  const iv = Buffer.alloc(16); iv.writeUInt32BE(boots >>> 0, 0); iv.writeUInt32BE(time >>> 0, 4); salt.copy(iv, 8);
  const c = crypto.createCipheriv(priv[0], key.subarray(0, priv[1]), iv); return { data: Buffer.concat([c.update(data), c.final()]), salt };
}
function decrypt(priv, key, boots, time, salt, data) {
  if (salt.length !== 8) throw new Error("bad privacy parameters");
  if (priv[0] === "des") { if (data.length % 8) throw new Error("bad DES length");
    const iv = Buffer.from(key.subarray(8, 16).map((x, i) => x ^ salt[i])), c = desCipher(false, key.subarray(0, 8), iv); return Buffer.concat([c.update(data), c.final()]); }
  const iv = Buffer.alloc(16); iv.writeUInt32BE(boots >>> 0, 0); iv.writeUInt32BE(time >>> 0, 4); salt.copy(iv, 8);
  const c = crypto.createDecipheriv(priv[0], key.subarray(0, priv[1]), iv); return Buffer.concat([c.update(data), c.final()]);
}

// A v3 user, ready for one engine ID: { name, level, auth: [hash, macLen], authKey, priv, privKey }.
function v3Keys(u, engineId) {
  const level = u.level || (u.privPass ? "authPriv" : u.authPass ? "authNoPriv" : "noAuthNoPriv"), k = { name: String(u.user || u.name || ""), level, auth: null, authKey: null, priv: null, privKey: null };
  if (level !== "noAuthNoPriv") { k.auth = authOf(u.authProto); if (!k.auth) throw new Error(`Unknown authentication "${u.authProto}".`); k.authKey = localize(k.auth[0], passwordToKey(k.auth[0], u.authPass || ""), engineId); }
  if (level === "authPriv") { k.priv = privOf(u.privProto); if (!k.priv) throw new Error(`Unknown privacy "${u.privProto}".`); k.privKey = privKey(k.auth[0], u.privPass || "", engineId, k.priv); }
  return k;
}
// A whole v3 message. flags: 1 auth, 2 priv, 4 reportable.
function encV3({ msgId, engineId, boots, time, keys, pdu, reportable = true, contextEngineId = null, contextName = "" }) {
  const auth = !!(keys && keys.authKey), priv = !!(keys && keys.privKey);
  const scoped = seq(encStr(contextEngineId || engineId), encStr(contextName), pdu);
  let data = scoped, privParams = Buffer.alloc(0);
  if (priv) { const e = encrypt(keys.priv, keys.privKey, boots, time, scoped); data = encStr(e.data); privParams = e.salt; }
  const macLen = auth ? keys.auth[1] : 0;
  const usm = (mac) => encStr(seq(encStr(engineId), encInt(boots), encInt(time), encStr(keys ? keys.name : ""), encStr(mac), encStr(privParams)));
  const head = seq(encInt(msgId), encInt(65507), encStr(Buffer.from([(auth ? 1 : 0) | (priv ? 2 : 0) | (reportable ? 4 : 0)])), encInt(3));
  let msg = seq(encInt(3), head, usm(Buffer.alloc(macLen)), data);
  if (auth) {
    const mac = crypto.createHmac(keys.auth[0], keys.authKey).update(msg).digest().subarray(0, macLen);
    const at = msg.indexOf(Buffer.concat([Buffer.from([0x04, macLen]), Buffer.alloc(macLen)])); mac.copy(msg, at + 2);
  }
  return msg;
}
// The outer parts of a v3 message, before any key is needed.
function decV3Head(b) {
  const top = readTlv(b, 0), [ver, head, sp, data] = kids(b, top);
  if (decNum(b, ver) !== 3) throw new Error("not v3");
  const [mid, , flags, model] = kids(b, head);
  if (decNum(b, model) !== 3) throw new Error("not USM");
  const usmT = readTlv(body(b, sp), 0), ub = body(b, sp), [eid, boots, time, user, ap, pp] = kids(ub, usmT);
  return { msgId: decNum(b, mid), flags: body(b, flags)[0] || 0, engineId: Buffer.from(body(ub, eid)), boots: decNum(ub, boots), time: decNum(ub, time), user: body(ub, user).toString(),
    authParams: Buffer.from(body(ub, ap)), privParams: Buffer.from(body(ub, pp)), apOffset: sp.start + ap.start, data, b };
}
// Checks the MAC (when the message says it has one), decrypts, and gives the PDU.
function decV3Body(h, keys) {
  const b = h.b;
  if (h.flags & 1) {
    if (!keys || !keys.authKey) throw Object.assign(new Error("The message is signed, but no password is set for that user."), { code: "nokey" });
    const copy = Buffer.from(b); copy.fill(0, h.apOffset, h.apOffset + h.authParams.length);
    const mac = crypto.createHmac(keys.auth[0], keys.authKey).update(copy).digest().subarray(0, keys.auth[1]);
    if (h.authParams.length !== mac.length || !crypto.timingSafeEqual(mac, h.authParams)) throw Object.assign(new Error("The signature doesn't match (wrong authentication password or protocol)."), { code: "badmac" });
  }
  let sb = b, st = h.data;
  if (h.flags & 2) {
    if (!keys || !keys.privKey) throw Object.assign(new Error("The message is encrypted, but no privacy password is set for that user."), { code: "nokey" });
    sb = decrypt(keys.priv, keys.privKey, h.boots, h.time, h.privParams, Buffer.from(body(b, h.data)));
    try { st = readTlv(sb, 0); } catch (e) { throw Object.assign(new Error("It couldn't be decrypted (wrong privacy password or protocol)."), { code: "baddecrypt" }); }
  }
  const [ceid, cname, pdu] = kids(sb, st);
  return { contextEngineId: Buffer.from(body(sb, ceid)), contextName: body(sb, cname).toString(), pdu: decPdu(sb, pdu) };
}
// v1 / v2c messages.
const encCommunity = (version, community, pdu) => seq(encInt(version), encStr(community), pdu);
function decCommunity(b) { const top = readTlv(b, 0), [ver, comm, pdu] = kids(b, top); return { version: decNum(b, ver), community: body(b, comm).toString(), pdu: decPdu(b, pdu) }; }
const versionOf = (b) => { const top = readTlv(b, 0), [ver] = kids(b, top); return decNum(b, ver); };

// What the reports and error codes mean, in words.
const REPORTS = { "1.3.6.1.6.3.15.1.1.1.0": "The agent doesn't allow that security level for this user.", "1.3.6.1.6.3.15.1.1.2.0": "notInTimeWindow",
  "1.3.6.1.6.3.15.1.1.3.0": "The agent doesn't know that v3 user name.", "1.3.6.1.6.3.15.1.1.4.0": "unknownEngineID",
  "1.3.6.1.6.3.15.1.1.5.0": "Wrong authentication password or protocol (the signature didn't match).", "1.3.6.1.6.3.15.1.1.6.0": "Wrong privacy password or protocol (the agent couldn't decrypt).",
  "1.3.6.1.6.3.11.2.1.3.0": "The agent couldn't read the request (unknown PDU handler).", "1.3.6.1.6.3.12.1.5.0": "The agent doesn't know that context name." };
const ERRORS = ["", "tooBig: the answer is too big; ask for fewer at a time", "noSuchName: the agent doesn't have that OID", "badValue: the agent refused that value", "readOnly: that object can't be changed",
  "genErr: the agent failed to answer", "noAccess: this community or user can't do that", "wrongType: wrong type for that object", "wrongLength: wrong length for that object", "wrongEncoding",
  "wrongValue: the agent refused that value", "noCreation: that row can't be made", "inconsistentValue", "resourceUnavailable", "commitFailed", "undoFailed",
  "authorizationError: this community or user isn't allowed to do that", "notWritable: that object can't be changed", "inconsistentName"];

// ======================================================================================================================
// A session: one UDP socket to one agent, with retries; v3 learns the agent's engine ID, boots and time first.
// ======================================================================================================================
const engines = new Map();   // host:port -> { engineId, boots, time, at }
let nextId = crypto.randomInt(1, 0x3fffffff);
const newId = () => (nextId = (nextId % 0x7ffffff0) + 1);

class Session {
  constructor(o) {
    this.host = String(o.host || "").trim(); this.port = Math.max(1, Math.min(65535, +o.port || 161));
    this.version = String(o.version || "2c").replace(/^v/i, ""); if (!["1", "2c", "3"].includes(this.version)) throw new Error("The version is 1, 2c or 3.");
    const F = require("./fips"); if (F.on()) { if (this.version !== "3") throw new Error(F.no("snmp")); const v = o.v3 || {}, a = authOf(v.authProto), p = privOf(v.privProto); if (!v.authPass || !v.privPass || !a || a[0] === "md5" || !p || p[0] === "des") throw new Error(F.no("snmp3")); }
    this.community = String(o.community == null ? "public" : o.community);
    this.v3 = o.v3 || {}; this.timeout = Math.max(200, Math.min(30000, +o.timeout || 3000)); this.retries = Math.max(0, Math.min(5, o.retries == null ? 1 : +o.retries));
    this.context = String((o.v3 && o.v3.context) || ""); this.pending = new Map(); this.sock = null; this.keys = null; this.closed = false;
  }
  async open() {
    if (!this.host || !/^[\w.:%-]{1,253}$/.test(this.host)) throw new Error("Type the device's address.");
    let addr = this.host; if (!net.isIP(addr)) { try { addr = (await dns.promises.lookup(addr)).address; } catch (e) { throw new Error(`The name ${this.host} wasn't found.`); } }
    this.addr = addr; this.sock = dgram.createSocket(net.isIPv6(addr) ? "udp6" : "udp4");
    this.sock.on("message", (m, ri) => this.onMessage(m, ri)); this.sock.on("error", (e) => { for (const [, p] of this.pending) p.fail(e); });
    await new Promise((r) => this.sock.bind(0, r));
    return this;
  }
  close() { this.closed = true; for (const [, p] of this.pending) p.fail(new Error("stopped")); this.pending.clear(); try { this.sock && this.sock.close(); } catch (e) {} }
  onMessage(m) {
    try {
      if (versionOf(m) === 3) { const h = decV3Head(m), p = this.pending.get(`m${h.msgId}`); if (p) p.v3(h); return; }
      const r = decCommunity(m); if (r.community !== this.community) return; const p = this.pending.get(`r${r.pdu.reqId}`); if (p) p.ok(r.pdu);
    } catch (e) { /* not an SNMP answer we can read: ignored, the request retries */ }
  }
  // Sends one request and waits for its answer, sending it again after each timeout.
  exchange(key, build, onV3 = null) {
    return new Promise((resolve, reject) => {
      let tries = 0, timer = null;
      const done = (f, x) => { clearTimeout(timer); this.pending.delete(key); f(x); };
      const go = () => {
        if (this.closed) return done(reject, new Error("stopped"));
        let pkt; try { pkt = build(); } catch (e) { return done(reject, e); }
        this.sock.send(pkt, this.port, this.addr, (e) => { if (e) done(reject, e); });
        timer = setTimeout(() => { if (++tries > this.retries) done(reject, Object.assign(new Error(`No answer from ${this.host}:${this.port}. Check the address, the ${this.version === "3" ? "v3 user" : "community"}, that SNMP is on, and that UDP ${this.port} isn't blocked.`), { code: "timeout" })); else go(); }, this.timeout);
      };
      this.pending.set(key, { ok: (x) => done(resolve, x), fail: (e) => done(reject, e), v3: (h) => { try { const r = onV3(h); if (r !== undefined) done(resolve, r); } catch (e) { done(reject, e); } } });
      go();
    });
  }
  engineTime(e) { return e.time + Math.floor((Date.now() - e.at) / 1000); }
  async discover(force = false) {
    const id = `${this.addr}:${this.port}`; if (!force && engines.has(id)) return engines.get(id);
    const msgId = newId();
    const h = await this.exchange(`m${msgId}`, () => encV3({ msgId, engineId: Buffer.alloc(0), boots: 0, time: 0, keys: null, pdu: encPdu(PDU.GET, newId(), []) }), (h) => h);
    if (!h.engineId.length) throw new Error("The agent didn't give its engine ID.");
    const e = { engineId: h.engineId, boots: h.boots, time: h.time, at: Date.now() }; engines.set(id, e); return e;
  }
  async request(tag, binds, a = 0, c = 0) {
    if (this.version !== "3") {
      const reqId = newId(), ver = this.version === "1" ? 0 : 1;
      if (tag === PDU.BULK && ver === 0) throw new Error("Get bulk needs v2c or v3.");
      return this.exchange(`r${reqId}`, () => encCommunity(ver, this.community, encPdu(tag, reqId, binds, a, c)));
    }
    let e = await this.discover(), resynced = false;
    for (;;) {
      if (!this.keys || !this.keys.engine.equals(e.engineId)) this.keys = { ...v3Keys(this.v3, e.engineId), engine: e.engineId };
      const msgId = newId(), reqId = newId();
      const ans = await this.exchange(`m${msgId}`, () => encV3({ msgId, engineId: e.engineId, boots: e.boots, time: this.engineTime(e), keys: this.keys, pdu: encPdu(tag, reqId, binds, a, c), contextName: this.context }), (h) => {
        const keys = h.flags & 1 ? this.keys : null;
        const r = decV3Body(h, keys);
        if (r.pdu.tag === PDU.REPORT) return { report: r.pdu, h };
        if (r.pdu.reqId !== reqId) return undefined;
        return { pdu: r.pdu };
      });
      if (ans.pdu) return ans.pdu;
      const oid = ans.report.binds[0] ? ans.report.binds[0].oid : "", why = REPORTS[oid] || `The agent sent a report (${oid}).`;
      if ((why === "notInTimeWindow" || why === "unknownEngineID") && !resynced) {
        resynced = true; e = { engineId: ans.h.engineId.length ? ans.h.engineId : e.engineId, boots: ans.h.boots, time: ans.h.time, at: Date.now() }; engines.set(`${this.addr}:${this.port}`, e); continue;
      }
      throw new Error(why === "notInTimeWindow" ? "The agent's clock and ours disagree (notInTimeWindow)." : why === "unknownEngineID" ? "The agent didn't accept its own engine ID." : why);
    }
  }
}
const checkPdu = (p, binds) => { if (p.errorStatus) { const i = p.errorIndex, oid = i > 0 && binds[i - 1] ? binds[i - 1][0] : ""; throw Object.assign(new Error(`${ERRORS[p.errorStatus] || `error ${p.errorStatus}`}${oid ? ` (${oid})` : ""}`), { code: "pdu", status: p.errorStatus }); } return p.binds; };
async function withSession(o, f) { const s = await new Session(o).open(); try { return await f(s); } finally { s.close(); } }

const cleanOids = (oids) => { const list = (Array.isArray(oids) ? oids : [oids]).map((x) => String(x || "").trim().replace(/^\./, "")).filter(Boolean);
  if (!list.length) throw new Error("Type an OID."); for (const x of list) if (!/^\d+(\.\d+)+$/.test(x)) throw new Error(`"${x}" isn't an OID like 1.3.6.1.2.1.1.5.0.`); return list; };
async function get(o, oids) { const list = cleanOids(oids); return withSession(o, async (s) => {
  // Ask in groups so the answer stays small; v1 fails the whole request on one missing OID, so it asks one by one then.
  const out = [];
  for (let i = 0; i < list.length; i += 20) {
    const part = list.slice(i, i + 20).map((x) => [x]);
    try { out.push(...checkPdu(await s.request(PDU.GET, part), part)); }
    catch (e) { if (e.code !== "pdu" || s.version !== "1" || part.length === 1) throw e; for (const one of part) { try { out.push(...checkPdu(await s.request(PDU.GET, [one]), [one])); } catch (e2) { if (e2.code !== "pdu") throw e2; out.push({ oid: one[0], type: "NoSuchObject", value: null }); } } }
  }
  return out; }); }
async function getNext(o, oids) { const list = cleanOids(oids).map((x) => [x]); return withSession(o, async (s) => { try { return checkPdu(await s.request(PDU.NEXT, list), list); } catch (e) { if (e.code === "pdu" && e.status === 2) return list.map(([x]) => ({ oid: x, type: "EndOfMibView", value: null })); throw e; } }); }
async function getBulk(o, oids, nonRep = 0, maxRep = 10) { const list = cleanOids(oids).map((x) => [x]); return withSession(o, async (s) => checkPdu(await s.request(PDU.BULK, list, Math.max(0, +nonRep || 0), Math.max(1, Math.min(100, +maxRep || 10))), list)); }
async function set(o, items) {
  const binds = (items || []).map((x) => { const [oid] = cleanOids([x.oid]); return [oid, encValue(x.type, x.value)]; });
  if (!binds.length) throw new Error("Nothing to set.");
  return withSession(o, async (s) => checkPdu(await s.request(PDU.SET, binds), binds));
}
const under = (oid, root) => oid === root || oid.startsWith(root + ".");
const cmpOid = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i]; return x.length - y.length; };
// Every object under root, in order. onRows gets each batch; stop() ends it. A root that is a single object (a leaf
// with .0) gives that one object, as snmpwalk does.
async function walkWith(s, root, onRows, stopped = () => false, max = 100000, maxRep = 25) {
  let cur = root, n = 0, rep = maxRep;
  for (;;) {
    if (stopped()) return { n, stopped: true };
    let binds;
    try { binds = s.version === "1" ? checkPdu(await s.request(PDU.NEXT, [[cur]]), [[cur]]) : checkPdu(await s.request(PDU.BULK, [[cur]], 0, rep), [[cur]]); }
    catch (e) { if (e.code === "pdu" && e.status === 2) break; if (e.code === "pdu" && e.status === 1 && rep > 1) { rep = Math.max(1, Math.floor(rep / 2)); continue; } throw e; }
    const rows = [];
    let end = false;
    for (const b of binds) {
      if (b.type === "EndOfMibView" || !under(b.oid, root) || cmpOid(b.oid, cur) <= 0) { end = true; break; }
      rows.push(b); cur = b.oid;
    }
    if (rows.length) { n += rows.length; onRows(rows); }
    if (end || !binds.length || n >= max) break;
  }
  if (n === 0) { // the root itself may be one object
    try { const one = checkPdu(await s.request(PDU.GET, [[root]]), [[root]]); if (one[0] && !/^No|EndOf/.test(one[0].type)) { onRows(one); n = 1; } } catch (e) { /* nothing there */ }
  }
  return { n, limited: n >= max };
}
async function walkAll(o, roots, max = 20000) {
  const list = cleanOids(roots); return withSession(o, async (s) => { const out = {}; for (const r of list) { const rows = []; await walkWith(s, r, (x) => rows.push(...x), () => false, max); out[r] = rows; } return out; });
}

// ======================================================================================================================
// Trap receiver
// ======================================================================================================================
const GENERIC = ["coldStart", "warmStart", "linkDown", "linkUp", "authenticationFailure", "egpNeighborLoss", "enterpriseSpecific"];
const trap = { sock: null, port: 0, wc: null, users: [], communities: [], count: 0, keyCache: new Map() };
const SNMP_TRAP_OID = "1.3.6.1.6.3.1.1.4.1.0", SYS_UP = "1.3.6.1.2.1.1.3.0";
// v1 traps carry their own fields; RFC 3584 maps them to a v2 trap OID, so both show the same way on the page.
function v1TrapOid(p) { return p.generic === 6 ? `${p.enterprise}.0.${p.specific}` : `1.3.6.1.6.3.1.1.5.${p.generic + 1}`; }
function readTrap(m, ri) {
  const at = Date.now(), from = ri.address.replace(/^::ffff:/, ""), ver = versionOf(m);
  if (ver === 3) {
    const h = decV3Head(m), u = trap.users.find((x) => String(x.user || "") === h.user);
    if (!u && (h.flags & 1)) return { at, from, version: "3", user: h.user, error: `A v3 message from user "${h.user}", who isn't in the receiver's v3 users.` };
    let keys = null;
    if (u && (h.flags & 1)) { const id = `${h.user}\0${h.engineId.toString("hex")}`; keys = trap.keyCache.get(id); if (!keys) { keys = v3Keys(u, h.engineId); trap.keyCache.set(id, keys); } }
    let r; try { r = decV3Body(h, keys); } catch (e) { return { at, from, version: "3", user: h.user, error: e.message }; }
    const p = r.pdu, toid = (p.binds.find((b) => b.oid === SNMP_TRAP_OID) || {}).value, up = (p.binds.find((b) => b.oid === SYS_UP) || {}).value;
    if (p.tag === PDU.INFORM) return { at, from, version: "3", user: h.user, kind: "inform", trapOid: toid || "", uptime: up, binds: p.binds.filter((b) => b.oid !== SNMP_TRAP_OID && b.oid !== SYS_UP), note: "v3 informs aren't acknowledged (the sender will send it again)." };
    return { at, from, version: "3", user: h.user, kind: "trap", trapOid: toid || "", uptime: up, binds: p.binds.filter((b) => b.oid !== SNMP_TRAP_OID && b.oid !== SYS_UP), engineId: h.engineId.toString("hex") };
  }
  const r = decCommunity(m), p = r.pdu, v = r.version === 0 ? "1" : "2c";
  if (trap.communities.length && !trap.communities.includes(r.community)) return { at, from, version: v, community: r.community, error: `Community "${r.community}" isn't one the receiver accepts.` };
  if (p.tag === PDU.TRAP1) return { at, from, version: "1", community: r.community, kind: "trap", trapOid: v1TrapOid(p), generic: GENERIC[p.generic] || String(p.generic), specific: p.specific, enterprise: p.enterprise, agent: p.agent, uptime: p.uptime, binds: p.binds };
  if (p.tag === PDU.TRAP2 || p.tag === PDU.INFORM) {
    if (p.tag === PDU.INFORM) { const ack = encCommunity(r.version, r.community, encPdu(PDU.RESPONSE, p.reqId, p.binds.map((b) => [b.oid, null]))); // answered with the same binds, as RFC 3416 asks
      try { trap.sock.send(ackBinds(m) || ack, ri.port, ri.address); } catch (e) {} }
    const toid = (p.binds.find((b) => b.oid === SNMP_TRAP_OID) || {}).value, up = (p.binds.find((b) => b.oid === SYS_UP) || {}).value;
    return { at, from, version: v, community: r.community, kind: p.tag === PDU.INFORM ? "inform" : "trap", trapOid: toid || "", uptime: up, binds: p.binds.filter((b) => b.oid !== SNMP_TRAP_OID && b.oid !== SYS_UP) };
  }
  return null;
}
// The inform's answer is the inform itself with the PDU tag made a Response: the values come back exactly as sent.
function ackBinds(m) { try { const b = Buffer.from(m), top = readTlv(b, 0), k = kids(b, top); b[k[1].end] = PDU.RESPONSE; return b; } catch (e) { return null; } }
async function trapStart(wc, o) {
  if (trap.sock) await trapStop();
  const port = Math.max(1, Math.min(65535, +o.port || 162));
  trap.users = Array.isArray(o.users) ? o.users.filter((u) => u && u.user) : []; trap.communities = Array.isArray(o.communities) ? o.communities.map(String).filter(Boolean) : []; trap.keyCache.clear();
  // IPv6 and IPv4 on one socket where the computer has IPv6; IPv4 alone where it doesn't.
  const bind = (type, addr) => { const x = dgram.createSocket(type === "udp6" ? { type, ipv6Only: false } : { type });
    return new Promise((res, rej) => { x.once("error", (e) => { try { x.close(); } catch (y) {} rej(e); }); x.bind(port, addr, () => { x.removeAllListeners("error"); res(x); }); }); };
  let s;
  try { try { s = await bind("udp6", "::"); } catch (e) { if (e.code === "EACCES" || e.code === "EADDRINUSE") throw e; s = await bind("udp4", "0.0.0.0"); } }
  catch (e) {
    const fix = process.platform === "win32" ? "Another program (maybe another trap receiver) is using it." : "On Mac and Linux, ports under 1024 need the administrator, or another program is using it. Try port 1162 and send the traps there.";
    return { ok: false, code: e.code, message: e.code === "EACCES" || e.code === "EADDRINUSE" ? `UDP port ${port} can't be opened. ${fix}` : e.message };
  }
  s.on("message", (m, ri) => { let ev; try { ev = readTrap(m, ri); } catch (e) { ev = { at: Date.now(), from: ri.address.replace(/^::ffff:/, ""), error: `Not a readable SNMP message (${e.message}).` }; } if (ev) { trap.count++; send(trap.wc, "snmp:trap", ev); } });
  s.on("error", () => {});
  Object.assign(trap, { sock: s, port, wc, count: 0 });
  return { ok: true, port };
}
async function trapStop() { if (trap.sock) { try { trap.sock.close(); } catch (e) {} } trap.sock = null; return { ok: true }; }

// A test trap (or any trap) sent from here: v1 or v2c, to check a receiver, this one included.
async function sendTrap(o) {
  const host = String(o.host || "").trim() || "127.0.0.1", port = Math.max(1, Math.min(65535, +o.port || 162)), v = String(o.version || "2c").replace(/^v/i, "");
  const toid = cleanOids([o.trapOid || "1.3.6.1.6.3.1.1.5.1"])[0], binds = (o.binds || []).map((x) => [cleanOids([x.oid])[0], encValue(x.type, x.value)]);
  const up = Math.floor(process.uptime() * 100);
  let pdu;
  if (v === "1") {
    const m = toid.match(/^1\.3\.6\.1\.6\.3\.1\.1\.5\.(\d)$/), sm = toid.match(/^(.*)\.0\.(\d+)$/);
    const ent = m ? "1.3.6.1.4.1.8072" : sm ? sm[1] : toid, gen = m ? +m[1] - 1 : 6, spec = m ? 0 : sm ? +sm[2] : 0;
    pdu = tlv(PDU.TRAP1, Buffer.concat([encOid(ent), tlv(T.IP, Buffer.from([127, 0, 0, 1])), encInt(gen), encInt(spec), encInt(up, T.TICKS), encBinds(binds)]));
  } else pdu = encPdu(PDU.TRAP2, newId(), [["1.3.6.1.2.1.1.3.0", encInt(up, T.TICKS)], [SNMP_TRAP_OID, encOid(toid)], ...binds]);
  const msg = encCommunity(v === "1" ? 0 : 1, String(o.community || "public"), pdu);
  let addr = host; if (!net.isIP(addr)) { try { addr = (await dns.promises.lookup(addr)).address; } catch (e) { throw new Error(`The name ${host} wasn't found.`); } }
  const s = dgram.createSocket(net.isIPv6(addr) ? "udp6" : "udp4");
  await new Promise((res, rej) => s.send(msg, port, addr, (e) => { try { s.close(); } catch (x) {} e ? rej(e) : res(); }));
  return { ok: true };
}

// ======================================================================================================================
// The page's channels
// ======================================================================================================================
const walks = new Map();
async function walkJob(wc, id, o, root) {
  const [r] = cleanOids([root]); let stop = false, s;
  try { s = await new Session(o).open(); } catch (e) { return { ok: false, message: e.message }; }
  walks.set(id, { stop: () => { stop = true; s.close(); } });
  const t0 = Date.now();
  walkWith(s, r, (rows) => send(wc, "snmp:rows", id, rows), () => stop, Math.max(1, Math.min(500000, +o.max || 100000)), Math.max(1, Math.min(60, +o.maxRep || 25)))
    .then((x) => send(wc, "snmp:end", id, { ok: true, count: x.n, ms: Date.now() - t0, limited: !!x.limited, stopped: stop }))
    .catch((e) => send(wc, "snmp:end", id, { ok: false, message: stop ? "Stopped." : e.message, stopped: stop, ms: Date.now() - t0 }))
    .finally(() => { walks.delete(id); s.close(); });
  return { ok: true };
}
function register(isApp) {
  const okFrom = (e) => isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL());
  const h = (ch, fn) => ipcMain.handle(ch, async (e, ...a) => { if (!okFrom(e)) return { ok: false, message: "not allowed" }; try { return await fn(e.sender, ...a); } catch (err) { return { ok: false, code: err.code, message: err.message }; } });
  h("snmp:get", async (wc, o, oids) => ({ ok: true, rows: await get(o || {}, oids) }));
  h("snmp:next", async (wc, o, oids) => ({ ok: true, rows: await getNext(o || {}, oids) }));
  h("snmp:bulk", async (wc, o, oids, n, m) => ({ ok: true, rows: await getBulk(o || {}, oids, n, m) }));
  h("snmp:set", async (wc, o, items) => ({ ok: true, rows: await set(o || {}, items) }));
  h("snmp:table", async (wc, o, roots) => ({ ok: true, tables: await walkAll(o || {}, roots, Math.max(1, Math.min(50000, +(o && o.max) || 20000))) }));
  h("snmp:walk", (wc, id, o, root) => walkJob(wc, String(id), o || {}, root));
  h("snmp:stop", (wc, id) => { const w = walks.get(String(id)); if (w) w.stop(); return { ok: true }; });
  h("snmp:trapStart", (wc, o) => trapStart(wc, o || {}));
  h("snmp:trapStop", () => trapStop());
  h("snmp:sendTrap", (wc, o) => sendTrap(o || {}));
  h("snmp:trapStatus", () => ({ ok: true, running: !!trap.sock, port: trap.port, count: trap.count }));
}
function closeFor(wc) { for (const [, w] of walks) { try { w.stop(); } catch (e) {} } if (trap.wc === wc) trapStop(); }
const busy = () => [trap.sock && `SNMP trap receiver (UDP ${trap.port})`].filter(Boolean);

module.exports = { register, closeFor, busy, _test: { encOid, decOid, encInt, intBody, encValue, decBinds, readTlv, encPdu, decPdu, encCommunity, decCommunity, encV3, decV3Head, decV3Body, v3Keys,
  passwordToKey, localize, privKey, Session, get, getNext, getBulk, set, walkAll, walkWith, trapStart, trapStop, sendTrap, trap, PDU, T, octets, v1TrapOid, engines, cmpOid } };
