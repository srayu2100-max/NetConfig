// Mosh (https://mosh.org) for SSH sessions: the terminal goes on through a change of network, a lost Wi-Fi or a computer
// that slept, because each side only has to tell the other what its newest state is. SSH signs in and starts mosh-server
// on the device; everything after that is UDP, encrypted with the key mosh-server printed inside SSH.
// This is NetConfig's own client for the protocol of Mosh 1.2 to 1.4 (State Synchronization Protocol, version 2),
// tested against the real mosh-server (scripts/test-mosh.cjs). Mosh's guess at what typing will show is not in it.
const crypto = require("crypto"), dgram = require("dgram"), net = require("net"), zlib = require("zlib");

// ---- AES-128-OCB (RFC 7253, 96-bit nonce, 128-bit tag, no extra data) ----
// Written out here because Electron's crypto library has no OCB. Block encryption itself is the library's.
function ocb(key) {
  const enc = crypto.createCipheriv("aes-128-ecb", key, null).setAutoPadding(false), dec = crypto.createDecipheriv("aes-128-ecb", key, null).setAutoPadding(false);
  const dbl = (b) => { const r = Buffer.alloc(16), c = b[0] >> 7; for (let i = 0; i < 16; i++) r[i] = ((b[i] << 1) | (i < 15 ? b[i + 1] >> 7 : 0)) & 255; if (c) r[15] ^= 0x87; return r; };
  const xorTo = (a, b) => { for (let i = 0; i < 16; i++) a[i] ^= b[i]; return a; };
  const star = enc.update(Buffer.alloc(16)), dollar = dbl(star), L = [dbl(dollar)]; const l = (i) => { while (L.length <= i) L.push(dbl(L[L.length - 1])); return L[i]; };
  const ntz = (n) => { let z = 0; while (!(n & 1)) { n >>= 1; z++; } return z; };
  const start = (nonce) => { const n = Buffer.alloc(16); nonce.copy(n, 4); n[3] = 1; const bottom = n[15] & 63; n[15] &= 0xc0; const k = enc.update(n), s = Buffer.alloc(24); k.copy(s); for (let i = 0; i < 8; i++) s[16 + i] = k[i] ^ k[i + 1];
    const by = bottom >> 3, bi = bottom & 7, o = Buffer.alloc(16); for (let i = 0; i < 16; i++) o[i] = bi ? ((s[by + i] << bi) | (s[by + i + 1] >> (8 - bi))) & 255 : s[by + i]; return o; };
  const run = (nonce, data, sealing) => { const o = start(nonce), sum = Buffer.alloc(16), out = Buffer.alloc(data.length), full = data.length >> 4;
    for (let i = 0; i < full; i++) { xorTo(o, l(ntz(i + 1))); const b = Buffer.from(data.subarray(i * 16, i * 16 + 16)); if (sealing) xorTo(sum, b); xorTo(b, o); const r = xorTo((sealing ? enc : dec).update(b), o); if (!sealing) xorTo(sum, r); r.copy(out, i * 16); }
    const rest = data.length & 15; if (rest) { xorTo(o, star); const pad = enc.update(o), p = Buffer.alloc(16); for (let i = 0; i < rest; i++) { out[full * 16 + i] = data[full * 16 + i] ^ pad[i]; p[i] = sealing ? data[full * 16 + i] : out[full * 16 + i]; } p[rest] = 0x80; xorTo(sum, p); }
    return { out, tag: enc.update(xorTo(xorTo(sum, o), dollar)) }; };
  return { seal: (nonce, data) => { const { out, tag } = run(nonce, data, true); return Buffer.concat([out, tag]); },
    open: (nonce, data) => { if (data.length < 16) return null; const { out, tag } = run(nonce, data.subarray(0, -16), false); return crypto.timingSafeEqual(tag, data.subarray(-16)) ? out : null; } };
}

// ---- protobuf, as much as Mosh needs: numbers and byte strings ----
const vint = (n) => { n = BigInt(n); const o = []; do { const b = Number(n & 127n); n >>= 7n; o.push(n ? b | 128 : b); } while (n); return Buffer.from(o); };
const num = (f, n) => Buffer.concat([vint(f << 3), vint(n)]), bytes = (f, b) => Buffer.concat([vint((f << 3) | 2), vint(b.length), b]);
function fields(b) { const out = []; let i = 0; const v = () => { let r = 0n, s = 0n, x; do { if (i >= b.length || s > 63n) throw new Error("bad message"); x = b[i++]; r |= BigInt(x & 127) << s; s += 7n; } while (x & 128); return r; };
  while (i < b.length) { const t = Number(v()), f = t >> 3, w = t & 7; if (w === 0) out.push([f, v()]); else if (w === 2) { const n = Number(v()); if (i + n > b.length) throw new Error("bad message"); out.push([f, b.subarray(i, i += n)]); } else if (w === 5) i += 4; else if (w === 1) i += 8; else throw new Error("bad message"); }
  return out; }
const one = (F, f, d) => { const x = F.find(([k]) => k === f); return x ? x[1] : d; };

const LAST = (1n << 64n) - 1n;          // the state number that means "this side is closing"
const TO_CLIENT = 1n << 63n, MTU = 1200, ACK_EVERY = 3000, HOP_AFTER = 10000, QUIET = 6500;

// o: { host, port, key (22 characters), cols, rows, onData(Buffer), onEnd({ message, lost }), onQuiet(seconds or 0) }
function connect(o) {
  const box = ocb(Buffer.from(o.key + "==", "base64")), family = net.isIPv6(o.host) ? "udp6" : "udp4", dec = o.onData;
  let sock = null, seq = 0n, ended = false, fragId = 0n, lastHeard = Date.now(), lastHop = Date.now(), quiet = 0, answered = false;
  let srtt = 250, peerTime = -1, peerAt = 0, seenSeq = -1n;
  // What the person did (keys and window sizes), and the states sent: each is "everything up to event number upto".
  let events = [], base = 0, states = [{ n: 0n, upto: 0 }], sentAt = 0, dirty = false, mustAck = false, timer = null, closing = 0;
  // The newest screen received. Only a change from exactly that screen is used; the server sends again from the last one
  // acknowledged when a packet is lost, so nothing older has to be kept.
  let have = 0n, parts = null;
  const now16 = () => Date.now() & 0xffff;
  const open = () => { if (sock) try { sock.close(); } catch (e) {} sock = dgram.createSocket(family); sock.on("error", () => {}); sock.on("message", heard); lastHop = Date.now(); };
  const packet = (payload) => { const h = Buffer.alloc(4), held = Date.now() - peerAt; h.writeUInt16BE(now16(), 0); h.writeUInt16BE(peerTime >= 0 && held < 1000 ? (peerTime + held) & 0xffff : 0xffff, 2); if (peerTime >= 0) peerTime = -1;
    const n = Buffer.alloc(8); n.writeBigUInt64BE(seq++); const nonce = Buffer.concat([Buffer.alloc(4), n]); try { sock.send(Buffer.concat([n, box.seal(nonce, Buffer.concat([h, payload]))]), o.port, o.host, () => {}); } catch (e) {} };
  const message = (newN, diff) => { const body = zlib.deflateSync(Buffer.concat([num(1, 2), num(2, states[0].n), num(3, newN), num(4, have), num(5, states[0].n), bytes(6, diff)])), id = fragId++;
    for (let i = 0, k = 0; i < body.length; i += MTU, k++) { const h = Buffer.alloc(10); h.writeBigUInt64BE(id); h.writeUInt16BE(k | (i + MTU >= body.length ? 0x8000 : 0), 8); packet(Buffer.concat([h, body.subarray(i, i + MTU)])); } };
  const rto = () => Math.min(1000, Math.max(50, Math.round(srtt * 1.5 + 50)));
  const flush = () => { timer = null; if (ended) return;
    if (closing) message(LAST, Buffer.alloc(0));
    else { const upto = base + events.length, last = states[states.length - 1];
      if (dirty || last.upto !== upto || states.length === 1) states.push({ n: last.n + 1n, upto });   // new typing, or an empty state as a sign of life
      if (states.length > 32) states.splice(1, states.length - 32);
      const from = states[0].upto - base; message(states[states.length - 1].n, Buffer.concat(events.slice(from).map((e) => bytes(1, e)))); }
    dirty = false; mustAck = false; sentAt = Date.now(); };
  const soon = (ms) => { if (!timer && !ended) timer = setTimeout(flush, ms); };
  const finish = (info) => { if (ended) return; ended = true; clearTimeout(timer); clearInterval(beat); setTimeout(() => { try { sock.close(); } catch (e) {} }, 50); if (quiet) o.onQuiet(0); if (info) o.onEnd(info); };
  function heard(m) { if (ended || m.length < 28) return; const s = m.readBigUInt64BE(0); if (!(s & TO_CLIENT)) return;
    const p = box.open(Buffer.concat([Buffer.alloc(4), m.subarray(0, 8)]), m.subarray(8)); if (!p || p.length < 14) return;
    answered = true; lastHeard = Date.now(); if (quiet) { quiet = 0; o.onQuiet(0); }
    const n = s & ~TO_CLIENT; if (n > seenSeq) { seenSeq = n; peerTime = p.readUInt16BE(0); peerAt = Date.now(); const back = p.readUInt16BE(2); if (back !== 0xffff) { const r = (now16() - back) & 0xffff; if (r < 5000) srtt = srtt * 0.875 + r * 0.125; } }
    const id = p.readBigUInt64BE(4), k = p.readUInt16BE(12); if (!parts || parts.id !== id) { if (parts && id < parts.id) return; parts = { id, got: new Map(), total: 0 }; }
    parts.got.set(k & 0x7fff, p.subarray(14)); if (k & 0x8000) parts.total = (k & 0x7fff) + 1; if (!parts.total || parts.got.size < parts.total) return;
    const whole = Buffer.concat(Array.from({ length: parts.total }, (_, i) => parts.got.get(i) || Buffer.alloc(0))); parts = { id: id + 1n, got: new Map(), total: 0 };
    try { instruction(fields(zlib.inflateSync(whole, { maxOutputLength: 16e6 }))); } catch (e) { /* not a message this client knows: wait for the next */ } }
  function instruction(F) { if (one(F, 1, 0n) !== 2n) return finish({ message: "The device's mosh-server speaks another version of Mosh.", lost: false });
    const ack = one(F, 4, 0n), at = states.findIndex((x) => x.n === ack);
    if (closing && ack === LAST) return finish(null);
    if (at > 0) { states = states.slice(at); const drop = states[0].upto - base; if (drop > 0) { events.splice(0, drop); base += drop; } }
    const from = one(F, 2, 0n), to = one(F, 3, 0n), diff = one(F, 6, Buffer.alloc(0));
    if (to !== have && from === have && (to > have)) { have = to;
      for (const [f, ins] of fields(diff)) { if (f !== 1) continue; const h = one(fields(ins), 2); if (h) { const s = one(fields(h), 4); if (s && s.length) dec(s); } }
      if (to === LAST) { for (let i = 0; i < 3; i++) message(states[states.length - 1].n + 1n + BigInt(i), Buffer.alloc(0)); return finish({ message: "connection closed" }); }
      if (diff.length) mustAck = true; }
    else if (to !== have) mustAck = true;   // from a screen this side doesn't have: say again which one it has
    if (mustAck) soon(states.length > 1 && events.length ? 20 : 60); }
  // Every 50 ms: send again what isn't acknowledged, give a sign of life, try a new port after a silence, tell the page.
  const beat = setInterval(() => { const t = Date.now(), silent = t - lastHeard, idle = t - sentAt;
    if (closing) { if (t - closing > 1500) return finish(null); if (idle > 200) flush(); return; }
    const waiting = states[0].upto !== base + events.length; if (waiting && idle > (silent > 5000 ? 1000 : rto())) flush(); else if (idle > ACK_EVERY) { dirty = true; flush(); }
    if (silent > HOP_AFTER && t - lastHop > HOP_AFTER) open();
    if (!answered && silent > 20000) return finish({ message: `Mosh started on the device, but no answer comes back on UDP port ${o.port}. A firewall may block UDP 60000 to 61000. Turn Mosh off for this session, or open those ports.` });
    if (silent > QUIET) { const s = Math.floor(silent / 1000); if (s !== quiet) { quiet = s; o.onQuiet(s); } } }, 50);
  const event = (e) => { if (ended || closing) return; events.push(e); soon(8); };
  const size = (c, r) => event(bytes(3, Buffer.concat([num(5, c), num(6, r)])));
  open(); size(o.cols, o.rows);
  return { write: (t) => { const b = Buffer.from(t); for (let i = 0; i < b.length; i += 512) event(bytes(2, bytes(4, b.subarray(i, i + 512)))); }, resize: size,
    close: () => { if (ended || closing) return; closing = Date.now(); clearTimeout(timer); flush(); }, _hop: open };
}

// Starts mosh-server through a signed-in SSH client (ssh2) and answers { ok, port, key } or { ok: false, message }.
function start(client, locale = "en_US.UTF-8") {
  // Some systems keep it outside a plain SSH command's PATH (Homebrew, MacPorts, /usr/local).
  const cmd = `sh -c 'PATH="$PATH:/usr/local/bin:/opt/homebrew/bin:/opt/local/bin:/usr/pkg/bin"; exec mosh-server new -s -c 256 -l LANG=${locale}'`;
  return new Promise((res) => { let out = "", done = false; const end = (r) => { if (!done) { done = true; clearTimeout(t); res(r); } }, t = setTimeout(() => end({ ok: false, message: "mosh-server didn't start within 15 seconds." }), 15000);
    client.exec(cmd, (err, st) => { if (err) return end({ ok: false, message: `The device didn't run mosh-server: ${err.message}` });
      const add = (d) => { out = (out + d).slice(-8000); const m = out.match(/MOSH CONNECT (\d{1,5}) ([A-Za-z0-9+/]{22})(?=\s)/); if (m) end({ ok: true, port: +m[1], key: m[2] }); };
      st.on("data", add); st.stderr.on("data", add);
      st.on("close", async () => { if (done) return; if (/UTF-8/.test(out) && locale !== "C.UTF-8") return end(await start(client, "C.UTF-8"));
        end({ ok: false, code: "no_mosh", message: /not found|No such file|exec:/i.test(out) || !out.trim() ? "Mosh isn't installed on this device. Install the mosh package there (switches and firewalls don't have it), or turn Mosh off for this session." : `mosh-server didn't start: ${out.trim().split("\n").pop().slice(0, 200)}` }); }); }); });
}
module.exports = { connect, start, ocb };
