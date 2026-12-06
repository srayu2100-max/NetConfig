// Xmodem, Xmodem-1K and Ymodem: a sender and a receiver talk to each other through a line that can lose or spoil
// bytes, and the file must arrive whole. Run: node scripts/test-xmodem.mjs (Node 22.18 or later reads the .ts itself).
const X = await import("../src/netconfig/xmodem.ts");
let fails = 0; const ok = (m) => console.log("  ✓ " + m), bad = (m) => { fails++; console.log("  ✗ " + m); };
const file = (n) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + 3) & 0xff);
const same = (a, b) => a && a.length === b.length && a.every((x, i) => x === b[i]);

// A pair over a line; spoil(dir, bytes) can change what passes.
function pair(proto, data, spoil = (d, b) => b) {
  return new Promise((res) => { let s, r, end = 0, result = {};
    const fin = () => { if (++end === 2) res(result); };
    const toR = (b) => setTimeout(() => r && r.feed(spoil("s", Uint8Array.from(b))), 1), toS = (b) => setTimeout(() => s && s.feed(spoil("r", Uint8Array.from(b))), 1);
    s = new X.XSend(toR, { name: "image.bin", data }, proto, { done: (e) => { result.send = e; fin(); } }, 5000, 500);
    if (proto === "y") r = new YRecv(toS, (e, d, name) => { result.recv = e; result.data = d; result.name = name; fin(); });
    else r = new X.XRecv(toS, { done: (e, d) => { result.recv = e; result.data = d; fin(); } }, 50);
  });
}
// A small Ymodem receiver for the test (block 0 has the name and size).
class YRecv { constructor(w, done) { this.w = w; this.done = done; this.st = 0; this.name = ""; this.size = 0; this.parts = []; this.w([0x43]); this.x = null; }
  feed(b) { if (this.st === 0) { if (b[0] !== 0x01) return; const meta = new TextDecoder().decode(b.subarray(3, 131)); const [n, sz] = meta.split("\0"); this.name = n; this.size = parseInt(sz, 10);
      this.st = 1; this.w([0x06]); this.x = new X.XRecv(this.w, { done: (e, d) => { if (e) return this.done(e); this.data = d.subarray(0, this.size); this.st = 2; this.w([0x43]); } }); return; }
    if (this.st === 1) return this.x.feed(b);
    if (this.st === 2 && b[0] === 0x01) { this.w([0x06]); this.done(null, this.data, this.name); this.st = 3; } } }

for (const [proto, n] of [["x", 1000], ["x", 128], ["x1k", 5000], ["x", 0]]) {
  const d = file(n), r = await pair(proto, d);
  if (r.send === null && r.recv === null && same(r.data, d)) ok(`${proto === "x1k" ? "Xmodem-1K" : "Xmodem"}: ${n} bytes arrive whole`); else bad(`${proto} ${n}: ${JSON.stringify({ s: r.send, r: r.recv, len: r.data && r.data.length })}`);
}
{ let hit = 0; const d = file(3000);
  const r = await pair("x", d, (dir, b) => { if (dir === "s" && b.length > 100 && (hit++ === 4)) { const c = b.slice(); c[50] ^= 0xff; return c; } return b; });
  if (r.send === null && same(r.data, d)) ok("a spoiled block is refused and sent again"); else bad("spoiled: " + JSON.stringify({ s: r.send, r: r.recv })); }
{ const d = file(4000), r = await pair("y", d);
  if (r.send === null && r.recv === null && r.name === "image.bin" && same(r.data, d)) ok("Ymodem: the name, the size and 4000 bytes arrive"); else bad("ymodem: " + JSON.stringify({ s: r.send, r: r.recv, name: r.name, len: r.data && r.data.length })); }
{ const got = []; const s = new X.XSend((b) => got.push(...b), { name: "a", data: file(10) }, "x", { done: (e) => { s.e = e; } }, 5000, 500);
  s.feed(Uint8Array.from([0x43])); s.feed(Uint8Array.from([0x18, 0x18]));
  if (s.e === "the device cancelled the transfer") ok("two CAN from the device stop the transfer"); else bad("cancel: " + s.e); }
{ const H = X.parseHex("1b 5b 41"), L = X.hexLines(Uint8Array.from([0x41, 0x0d, 0x0a]));
  if (same(H, [0x1b, 0x5b, 0x41]) && X.parseHex("zz") === null && /^41 0d 0a\s+A\.\.$/.test(L[0])) ok("hex parse and hex lines"); else bad("hex: " + L[0]); }
console.log(fails ? `\nFAIL — ${fails}` : "\nPASS"); process.exit(fails ? 1 : 0);
