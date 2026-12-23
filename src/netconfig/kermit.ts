// Kermit over a console cable or a session (23 Dec 2026), for routers, PBXs, old Unix and embedded boxes that offer nothing
// else (U-Boot's loadb is Kermit). Like xmodem.ts it is pure byte logic, so it runs the same over any connection and in
// the tests. It speaks the protocol as Frank da Cruz's book sets it out: long packets up to 4,000 bytes, a CRC when both
// sides know it, 8-bit and repeat prefixes when the other side asks, and file size and type. One packet is on its way at a time.
const SOH = 1, CR = 13, HASH = 35, AMP = 38, TILDE = 126, Y = 89, N = 78, MAX = 4000;
const enc = new TextEncoder(), dec = new TextDecoder(), ch = (n: number) => n + 32, un = (c: number) => c - 32, ctl = (c: number) => c ^ 64;
export const crcK = (b: ArrayLike<number>) => { let c = 0; for (let i = 0; i < b.length; i++) { c ^= b[i]; for (let k = 0; k < 8; k++) c = c & 1 ? (c >> 1) ^ 0x8408 : c >> 1; } return c; };
const sum = (b: ArrayLike<number>) => { let s = 0; for (let i = 0; i < b.length; i++) s += b[i]; return s; };
const check = (b: ArrayLike<number>, type: number) => { if (type === 3) { const c = crcK(b); return [ch(c >> 12), ch((c >> 6) & 63), ch(c & 63)]; } const s = sum(b); return type === 2 ? [ch((s >> 6) & 63), ch(s & 63)] : [ch((s + ((s & 192) >> 6)) & 63)]; };
type Opt = { max: number; type: number; q8: number; rept: number; attrs: boolean; eol: number; pad: number; padc: number; qctl: number };
const BASE: Opt = { max: 80, type: 1, q8: 0, rept: 0, attrs: false, eol: CR, pad: 0, padc: 0, qctl: HASH };
type Pkt = { seq: number; t: string; d: Uint8Array };

export function packet(seq: number, t: string, data: ArrayLike<number>, o: Opt) {
  const type = t === "S" || t === "I" ? 1 : o.type, head: number[] = [], n = data.length;
  if (n + 2 + type > 94) { const x = n + type; head.push(32, ch(seq & 63), t.charCodeAt(0), ch(Math.floor(x / 95)), ch(x % 95)); head.push(...check(head, 1)); } else head.push(ch(n + 2 + type), ch(seq & 63), t.charCodeAt(0));
  const body = new Uint8Array(head.length + n); body.set(head); body.set(data as any, head.length);
  return Uint8Array.from([...Array(o.pad).fill(o.padc), SOH, ...body, ...check(body, type), o.eol]);
}
// Takes the packets out of what arrives; a damaged one is given as null, so it can be asked for again.
export class Reader { private buf: number[] = [];
  feed(b: ArrayLike<number>) { for (let i = 0; i < b.length; i++) this.buf.push(b[i]); }
  next(type: (t: string) => number): Pkt | null | undefined {
    for (;;) { const at = this.buf.indexOf(SOH); if (at < 0) { this.buf = []; return undefined; } if (at) this.buf.splice(0, at); const b = this.buf; if (b.length < 4) return undefined;
      const len = un(b[1]), t = String.fromCharCode(b[3]); if (len < 0 || len > 94 || len === 1 || len === 2) { b.shift(); continue; }
      const ct = type(t); let from = 4, end = 2 + len;   // where the data starts, and where the packet ends
      if (len === 0) { if (b.length < 7) return undefined; if (check(b.slice(1, 6), 1)[0] !== b[6]) { b.shift(); return null; } from = 7; end = 7 + un(b[4]) * 95 + un(b[5]); }
      if (end - from < ct || end > 9100) { b.shift(); return null; } if (b.length < end) return undefined;
      const p = b.slice(0, end), good = check(p.slice(1, end - ct), ct).every((c, i) => c === p[end - ct + i]); if (!good) { b.shift(); return null; }
      b.splice(0, end); return { seq: un(p[2]) & 63, t, d: Uint8Array.from(p.slice(from, end - ct)) }; } }
}
const hello = (q8: number) => [ch(94), ch(10), ch(0), ctl(0), ch(CR), HASH, q8 || Y, 51, TILDE, ch(2 | 8), ch(1), ch(Math.floor(MAX / 95)), ch(MAX % 95)];
// What both sides can do, from the other side's list.
export function agree(d: Uint8Array, mine: number): Opt { const g = (i: number, x: number) => i < d.length && d[i] >= 32 ? d[i] : x, cap = un(g(9, 32)), o = { ...BASE };
  o.max = un(g(0, ch(80))) || 80; if (cap & 2) { let i = 9; while (i < d.length && un(d[i]) & 1) i++; const l = un(g(i + 2, 32)) * 95 + un(g(i + 3, 32)); o.max = Math.min(MAX, l || 500); }
  o.pad = un(g(2, 32)); o.padc = ctl(d.length > 3 ? d[3] : 64); o.eol = un(g(4, ch(CR))); o.qctl = g(5, HASH); const q = g(6, N); o.q8 = (q > 32 && q < 63) || (q > 95 && q < 127) ? q : q === Y && mine ? mine : 0;
  o.type = g(7, 49) === 51 ? 3 : 1; o.rept = g(8, 32) === TILDE ? TILDE : 0; o.attrs = !!(cap & 8); return o; }
// One byte as it goes in a packet: control characters and the prefixes themselves are quoted.
function put(out: number[], c: number, o: Opt) { let x = c; if (o.q8 && c > 127) { out.push(o.q8); x = c & 127; } const l = x & 127;
  if (l < 32 || l === 127) out.push(o.qctl, ctl(x)); else if (l === o.qctl || (o.q8 && l === o.q8) || (o.rept && l === o.rept)) out.push(o.qctl, x); else out.push(x); }
export function unquote(d: Uint8Array, o: Opt, out: number[]) { for (let i = 0; i < d.length; i++) { let n = 1, hi = 0, c = d[i];
  if (o.rept && c === o.rept) { n = un(d[++i]); c = d[++i]; } if (o.q8 && c === o.q8) { hi = 128; c = d[++i]; }
  if (c === o.qctl) { c = d[++i]; const l = c & 127; if (l >= 63 && l <= 95) c = ctl(c); } if (c === undefined || !(n >= 0 && n < 95)) return; for (let k = 0; k < n; k++) out.push(c | hi); } }

type Write = (b: Uint8Array) => void | Promise<void>;
type File = { name: string; data: Uint8Array };
const reason = (d: Uint8Array) => { const o: number[] = []; unquote(d, BASE, o); return `the device says: ${dec.decode(Uint8Array.from(o)).trim() || "stopped"}`; };

// Send files. The device must be receiving (kermit -r, or loadb in U-Boot).
export class KSend {
  private r = new Reader(); private o = BASE; private seq = 0; private last: Uint8Array = new Uint8Array(0); private st = ""; private i = 0; private at = 0; private step = 0; private tries = 0; private timer: any = null; private size = 1000; private over = false;
  private write: Write; private files: File[]; private waitMs: number; private ackMs: number; private on: { progress?: (name: string, sent: number, total: number) => void; done: (err: string | null) => void };
  constructor(write: Write, files: File[], on: { progress?: (name: string, sent: number, total: number) => void; done: (err: string | null) => void }, waitMs = 60000, ackMs = 8000) { this.write = write; this.files = files; this.on = on; this.waitMs = waitMs; this.ackMs = ackMs; this.send("S", hello(0)); }
  private send(t: string, d: ArrayLike<number>) { this.st = t; this.tries = 0; this.last = packet(this.seq, t, d, this.o); this.go(); }
  private go() { this.write(this.last); clearTimeout(this.timer); this.timer = setTimeout(() => this.again("the device stopped answering"), this.st === "S" ? Math.min(3000, this.ackMs) : this.st === "B" ? Math.min(2000, this.ackMs) : this.ackMs); }
  private again(why: string) { if (this.over) return; if (this.st === "B" && this.tries >= 6) return this.end(null);   // every file was acknowledged; only the goodbye was lost
    if (++this.tries > (this.st === "S" ? Math.ceil(this.waitMs / Math.min(3000, this.ackMs)) : 10)) return this.fail(this.st === "S" ? "the device did not start receiving within a minute" : why); this.go(); }
  private end(e: string | null) { if (this.over) return; this.over = true; clearTimeout(this.timer); this.on.done(e); }
  private fail(why: string, tell = true) { if (this.over) return; if (tell) this.write(packet(this.seq, "E", enc.encode("Stopped"), this.o)); this.end(why); }
  cancel() { this.fail("stopped"); }
  // A packet is always sent again exactly as it was (the device may have it, and only its answer got lost): after an error the next ones are shorter.
  private data() { const f = this.files[this.i], out: number[] = [], max = Math.min(this.size, this.o.max - 8); let p = this.at;
    while (p < f.data.length) { const c = f.data[p]; let n = 1; if (this.o.rept) while (n < 94 && f.data[p + n] === c) n++; const one: number[] = []; if (n > 3) one.push(this.o.rept, ch(n)); else n = 1; put(one, c, this.o); if (out.length + one.length > max) break; out.push(...one); p += n; }
    this.step = p - this.at; this.send("D", out); }
  private more() { if (this.at < this.files[this.i].data.length) this.data(); else this.send("Z", []); }
  private name() { const out: number[] = []; for (const c of enc.encode(this.files[this.i].name.replace(/[^\x21-\x7e]+/g, "_"))) put(out, c, this.o); this.at = 0; this.send("F", out); }
  feed(b: ArrayLike<number>) { this.r.feed(b); for (;;) { if (this.over) return; const p = this.r.next((t) => (this.st === "S" ? 1 : this.o.type)); if (p === undefined) return; if (p === null) continue;
    if (p.t === "E") return this.fail(reason(p.d), false); let ok = p.t === "Y" && p.seq === (this.seq & 63);
    if (p.t === "N") { if (p.seq === ((this.seq + 1) & 63) && this.st !== "S") ok = true; else { if (p.seq === (this.seq & 63)) this.again("the device kept refusing a packet"); continue; } } if (!ok) continue;
    this.seq++; const f = this.files[this.i];
    if (this.st === "S") { this.o = agree(p.d, 0); this.size = Math.min(1000, this.o.max - 8); this.name(); }
    else if (this.st === "F") { if (this.o.attrs) { const n = String(f.data.length); this.send("A", [...enc.encode('"'), ch(2), ...enc.encode("B8"), ...enc.encode("1"), ch(n.length), ...enc.encode(n)]); } else this.more(); }
    else if (this.st === "A") { if (p.t === "Y" && p.d[0] === N) return this.fail(`the device refused ${f.name}`); this.more(); }
    else if (this.st === "D") { if (p.t === "Y" && (p.d[0] === 88 || p.d[0] === 90)) return this.fail("the device cancelled the transfer"); this.at += this.step; this.size = this.tries ? Math.max(90, this.size >> 1) : Math.min(1000, this.size * 2); this.on.progress && this.on.progress(f.name, this.at, f.data.length); this.more(); }
    else if (this.st === "Z") { this.i++; if (this.i < this.files.length) this.name(); else this.send("B", []); }
    else if (this.st === "B") return this.end(null); } }
}

// Receive files. The device must be sending (kermit -s name).
export class KRecv {
  private r = new Reader(); private o = BASE; private seq = 0; private reply: Uint8Array | null = null; private timer: any = null; private quiet = 0; private over = false; private started = false;
  private name = ""; private parts: number[][] = []; private size = 0; private total = 0; private text = false; private got: string[] = [];
  private write: Write; private askMs: number; private on: { progress?: (name: string, got: number, total: number) => void; file: (f: File) => void; done: (err: string | null, names: string[]) => void };
  constructor(write: Write, on: { progress?: (name: string, got: number, total: number) => void; file: (f: File) => void; done: (err: string | null, names: string[]) => void }, askMs = 4000) { this.write = write; this.on = on; this.askMs = askMs; this.wait(); }
  private wait() { clearTimeout(this.timer); this.timer = setTimeout(() => { if (this.over) return; if (++this.quiet > 15) return this.fail(this.started ? "the device stopped sending" : "the device did not start sending within a minute"); this.write(packet(this.seq, "N", [], this.o)); this.wait(); }, this.askMs); }
  private end(e: string | null) { if (this.over) return; this.over = true; clearTimeout(this.timer); this.on.done(e, this.got); }
  private fail(why: string, tell = true) { if (this.over) return; if (tell) this.write(packet(this.seq, "E", enc.encode("Stopped"), this.o)); this.end(why); }
  cancel() { this.fail("stopped"); }
  private ack(d: ArrayLike<number> = [], o = this.o) { this.reply = packet(this.seq, "Y", d, o); this.write(this.reply); this.seq = (this.seq + 1) & 63; }
  private attrs(d: Uint8Array) { for (let i = 0; i + 1 < d.length;) { const k = d[i], n = un(d[i + 1]), v = dec.decode(d.subarray(i + 2, i + 2 + n)); if (k === 49 && +v >= 0) this.total = +v; if (k === 34) this.text = v[0] === "A"; i += 2 + n; } }
  feed(b: ArrayLike<number>) { this.r.feed(b); for (;;) { if (this.over) return; const p = this.r.next((t) => (t === "S" || !this.started ? 1 : this.o.type)); if (p === undefined) return;
    if (p === null) { this.write(packet(this.seq, "N", [], this.o)); continue; } if (p.t === "E") return this.fail(reason(p.d), false); if (p.t === "Y" || p.t === "N") continue;   // our own packets, echoed
    this.quiet = 0; this.wait(); if (p.seq !== this.seq) { if (p.seq === ((this.seq + 63) & 63) && this.reply) this.write(this.reply); continue; }
    if (p.t === "S") { const q = p.d[6]; this.o = agree(p.d, 0); this.started = true; this.ack(hello(q > 32 && q !== Y && q !== N ? q : 0), BASE); }
    else if (!this.started) continue;
    else if (p.t === "F") { const o: number[] = []; unquote(p.d, this.o, o); this.name = dec.decode(Uint8Array.from(o)).split(/[\\/]/).pop()!.replace(/[\x00-\x1f:*?"<>|]/g, "_").replace(/^\.+/, "_") || "kermit.bin"; this.parts = []; this.size = 0; this.total = 0; this.text = false; this.ack(); }
    else if (p.t === "A") { this.attrs(p.d); this.ack(); }
    else if (p.t === "D") { const o: number[] = []; unquote(p.d, this.o, o); this.parts.push(o); this.size += o.length; this.on.progress && this.on.progress(this.name, this.size, this.total); this.ack(); }
    else if (p.t === "Z") { if (p.d[0] !== 68) { const all = new Uint8Array(this.size); let at = 0; for (const x of this.parts) { all.set(x, at); at += x.length; }
        // A text file travels with CR LF line ends whatever the device uses; here they are LF again.
        this.got.push(this.name); this.on.file({ name: this.name, data: this.text ? all.filter((c, i) => !(c === CR && all[i + 1] === 10)) : all }); } this.parts = []; this.ack(); }
    else if (p.t === "B") { this.ack(); return this.end(null); }
    else this.fail("the device sent something Kermit doesn't know"); } }
}
