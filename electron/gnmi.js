// A small gNMI client (24 Dec 2026): Capabilities, Get and Subscribe (gRPC over HTTP/2, github.com/openconfig/gnmi). Reading only:
// changes go through NETCONF, which can be checked first and undone. The few protobuf messages are written by hand, so
// NetConfig needs no gRPC library.
const http2 = require("http2"), tls = require("tls"), net = require("net"); const { rootCas, why } = require("./ask.js");

// ---- protobuf
const varint = (n) => { let v = BigInt(n); if (v < 0n) v += 1n << 64n; const o = []; do { const b = Number(v & 127n); v >>= 7n; o.push(v ? b | 128 : b); } while (v); return Buffer.from(o); };
const num = (f, n) => n ? Buffer.concat([varint(f << 3), varint(n)]) : Buffer.alloc(0);
const bin = (f, b) => { b = Buffer.isBuffer(b) ? b : Buffer.from(String(b)); return Buffer.concat([varint((f << 3) | 2), varint(b.length), b]); };
function fields(b) { const out = []; let i = 0; const v = () => { let r = 0n, s = 0n; for (;;) { if (i >= b.length || s > 63n) throw new Error("The answer couldn't be read."); const x = b[i++]; r |= BigInt(x & 127) << s; if (!(x & 128)) return r; s += 7n; } };
  while (i < b.length) { const k = Number(v()), f = k >>> 3, w = k & 7; let x; if (w === 0) x = v(); else if (w === 2) { const n = Number(v()); x = b.subarray(i, i += n); } else if (w === 1) x = b.subarray(i, i += 8); else if (w === 5) x = b.subarray(i, i += 4); else throw new Error("The answer couldn't be read."); if (i > b.length) throw new Error("The answer is cut off."); out.push([f, x]); } return out; }
const big = (x) => x > 9007199254740991n ? String(x) : Number(x), str = (b) => b.toString("utf8"), signed = (n) => Number(BigInt.asIntN(64, n));

// /interfaces/interface[name=Gi1/0/1]/state, with "origin:" in front when the device needs one (rfc7951:, openconfig:).
function parsePath(t) { let s = String(t || "").trim(), origin = ""; const o = s.match(/^([\w.-]+):(?=\/|$)/); if (o) { origin = o[1]; s = s.slice(o[0].length); } const elems = []; let i = 0; const bad = () => new Error("The path should look like /interfaces/interface[name=Ethernet1]/state.");
  while (i < s.length) { if (s[i] === "/") { i++; continue; } let name = ""; while (i < s.length && s[i] !== "/" && s[i] !== "[") name += s[i++]; if (!name) throw bad(); const keys = [];
    while (s[i] === "[") { i++; let k = "", v = ""; while (i < s.length && s[i] !== "=") k += s[i++]; i++; while (i < s.length && s[i] !== "]") { if (s[i] === "\\") i++; v += s[i++] ?? ""; } if (s[i++] !== "]" || !k) throw bad(); keys.push([k, v]); } elems.push({ name, keys }); } return { origin, elems }; }
const encPath = (p) => Buffer.concat([...(p.origin ? [bin(2, p.origin)] : []), ...p.elems.map((e) => bin(3, Buffer.concat([bin(1, e.name), ...e.keys.map(([k, v]) => bin(2, Buffer.concat([bin(1, k), bin(2, v)])))])))]);
const decPath = (b) => { let s = ""; for (const [f, x] of fields(b)) { if (f === 1) s += `/${str(x)}`; if (f === 3) { let n = "", k = ""; for (const [g, y] of fields(x)) { if (g === 1) n = str(y); if (g === 2) { const m = Object.fromEntries(fields(y).map(([a, z]) => [a, str(z)])); k += `[${m[1] || ""}=${(m[2] || "").replace(/\]/g, "\\]")}]`; } } s += `/${n}${k}`; } } return s; };
function decValue(b) { const [[f, x] = [0]] = fields(b); const j = (t) => { try { return JSON.parse(t); } catch (e) { return t; } };
  switch (f) { case 1: case 12: return str(x); case 2: return signed(x); case 3: return big(x); case 4: return x === 1n; case 5: case 13: return `0x${x.toString("hex")}`; case 6: return x.readFloatLE(0); case 14: return x.readDoubleLE(0);
    case 7: { let d = 0, p = 0; for (const [g, y] of fields(x)) { if (g === 1) d = signed(y); if (g === 2) p = Number(y); } return d / 10 ** p; } case 8: return fields(x).map(([, y]) => decValue(y)); case 10: case 11: return j(str(x)); default: return null; } }
function decNote(b) { const r = { at: 0, updates: [], deleted: [] }; let pre = ""; const fs = fields(b); for (const [f, x] of fs) { if (f === 1) r.at = Number(BigInt.asIntN(64, x) / 1000000n); if (f === 2) pre = decPath(x); }
  for (const [f, x] of fs) { if (f === 5) r.deleted.push(pre + decPath(x)); if (f === 4) { let path = "", value = null; for (const [g, y] of fields(x)) { if (g === 1) path = decPath(y); if (g === 3) value = decValue(y); if (g === 2 && value === null) { const z = fields(y).find(([h]) => h === 1); if (z) { try { value = JSON.parse(str(z[1])); } catch (e) { value = str(z[1]); } } } } r.updates.push({ path: pre + path || "/", value }); } } return r; }
const ENC = ["JSON", "BYTES", "PROTO", "ASCII", "JSON_IETF"];
const decCaps = (b) => { const r = { models: [], encodings: [], version: "" }; for (const [f, x] of fields(b)) { if (f === 1) { const m = Object.fromEntries(fields(x).map(([g, y]) => [g, str(y)])); r.models.push({ name: m[1] || "", org: m[2] || "", version: m[3] || "" }); } if (f === 2) { if (typeof x === "bigint") r.encodings.push(ENC[Number(x)]); else { let v = 0; for (const c of x) { v = c; r.encodings.push(ENC[v]); } } } if (f === 3) r.version = str(x); } return r; };

// ---- gRPC
const CODES = { 1: "cancelled", 3: "The device doesn't understand the question", 5: "Not found on the device", 7: "Not allowed for this user", 12: "The device doesn't support this", 14: "gNMI isn't available", 16: "The user name or password was not accepted" };
// connect(o, pin): o = { host, port, user, password, plain }. pin(fingerprint, trusted) answers "" or why not.
function connect(o, pin) { return new Promise((res, rej) => { const who = `${o.host}:${o.port}`, no = (e) => rej(new Error(why(e, who))); let sock;
  const ready = () => { sock.setTimeout(0); const s = http2.connect(`${o.plain ? "http" : "https"}://${o.host.includes(":") ? `[${o.host}]` : o.host}:${o.port}`, { createConnection: () => sock }); s.on("error", no); s.once("remoteSettings", () => res(s)); setTimeout(() => { rej(new Error(`${who} doesn't speak gRPC on this port.`)); }, 10000).unref(); };
  if (o.plain) sock = net.connect({ host: o.host, port: o.port }, ready);
  else sock = tls.connect({ host: o.host, port: o.port, servername: net.isIP(o.host) ? undefined : o.host, ALPNProtocols: ["h2"], rejectUnauthorized: false, ca: rootCas() }, () => { const c = sock.getPeerCertificate(), m = pin(c && c.fingerprint256, sock.authorized); if (m) { sock.destroy(); return rej(m instanceof Error ? m : new Error(m)); } ready(); });
  sock.setTimeout(15000, () => sock.destroy(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" }))); sock.on("error", no); }); }
// call() sends one message and hears each answer; done(error|null) once. Answers a function that stops it.
function call(s, o, method, msg, on, done, keep = false) { let buf = Buffer.alloc(0), over = false, status = null; const end = (e) => { if (over) return; over = true; done(e); };
  const st = s.request({ ":method": "POST", ":path": `/gnmi.gNMI/${method}`, "content-type": "application/grpc", te: "trailers", "user-agent": "NetConfig", ...(o.user ? { username: o.user, password: o.password || "" } : {}) });
  const t = keep ? null : setTimeout(() => { end(new Error("The device didn't answer in time.")); st.close(); }, 60000);
  const see = (h) => { if (h["grpc-status"] != null) status = { code: +h["grpc-status"], text: (() => { try { return decodeURIComponent(h["grpc-message"] || ""); } catch (e) { return String(h["grpc-message"] || ""); } })() }; else if (h[":status"] && +h[":status"] !== 200) status = { code: 14, text: `HTTP ${h[":status"]}` }; };
  st.on("response", see); st.on("trailers", see); st.on("error", (e) => end(new Error(why(e, o.host))));
  st.on("data", (d) => { buf = Buffer.concat([buf, d]); if (buf.length > 80e6) { end(new Error("The answer is too long. Ask for a smaller path.")); return st.close(); } while (buf.length >= 5) { const n = buf.readUInt32BE(1); if (buf.length < 5 + n) break; const m = buf.subarray(5, 5 + n), z = buf[0]; buf = buf.subarray(5 + n); try { if (z) throw new Error("The answer is compressed, which NetConfig didn't ask for."); on(m); } catch (e) { end(e); st.close(); return; } } });
  st.on("close", () => { if (t) clearTimeout(t); end(!status || status.code === 0 ? null : new Error(`${CODES[status.code] || `gRPC error ${status.code}`}${status.text ? `: ${status.text}` : ""}`)); });
  const head = Buffer.alloc(5); head.writeUInt32BE(msg.length, 1); const all = Buffer.concat([head, msg]); if (keep) st.write(all); else st.end(all); return () => { over = true; if (t) clearTimeout(t); st.close(http2.constants.NGHTTP2_CANCEL); }; }
const one = (s, o, method, msg) => new Promise((res, rej) => { let got = null; call(s, o, method, msg, (m) => { got = m; }, (e) => e ? rej(e) : got ? res(got) : rej(new Error("The device sent an empty answer."))); });

async function caps(o, pin) { const s = await connect(o, pin); try { return decCaps(await one(s, o, "Capabilities", Buffer.alloc(0))); } finally { s.close(); } }
const encoding = (o) => Math.max(0, ENC.indexOf(o.encoding || "JSON_IETF"));
async function get(o, pin) { const p = encPath(parsePath(o.path)), s = await connect(o, pin); try { const m = await one(s, o, "Get", Buffer.concat([bin(2, p), num(3, { config: 1, state: 2 }[o.type] || 0), num(5, encoding(o))])); return fields(m).filter(([f]) => f === 1).flatMap(([, x]) => decNote(x).updates); } finally { s.close(); } }
// watch(): the device sends the values every o.seconds, until the answered function is called.
async function watch(o, pin, on, done) { const p = encPath(parsePath(o.path)), s = await connect(o, pin), secs = Math.max(1, Math.min(3600, +o.seconds || 10));
  const list = Buffer.concat([bin(2, Buffer.concat([bin(1, p), num(2, 2), num(3, BigInt(secs) * 1000000000n)])), num(8, encoding(o))]);
  const stop = call(s, o, "Subscribe", bin(1, list), (m) => { for (const [f, x] of fields(m)) if (f === 1) on(decNote(x)); }, (e) => { s.close(); done(e); }, true); return () => { stop(); s.close(); }; }
module.exports = { caps, get, watch, _test: { parsePath, encPath, decPath, fields } };
