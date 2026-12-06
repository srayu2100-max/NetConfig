// Xmodem, Xmodem-1K and Ymodem over a console cable or a session (the plan's "every row a Yes", 6 Dec 2026).
// Used for a ROMMON image upload (`xmodem -c flash:...` on a Cisco, `xmodem -s` on many others) and for devices that
// can only send a file this way. Pure byte logic: the caller feeds what the device sends and gives a write function,
// so the same code runs over Web Serial, the desktop app's serial port, SSH or Telnet, and in the tests.
export const SOH = 0x01, STX = 0x02, EOT = 0x04, ACK = 0x06, NAK = 0x15, CAN = 0x18, C = 0x43, SUB = 0x1a;

export function crc16(b: Uint8Array, from = 0, to = b.length) {
  let crc = 0;
  for (let i = from; i < to; i++) { crc ^= b[i] << 8; for (let k = 0; k < 8; k++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff; }
  return crc;
}
const sum8 = (b: Uint8Array, from: number, to: number) => { let s = 0; for (let i = from; i < to; i++) s = (s + b[i]) & 0xff; return s; };

export function block(n: number, data: Uint8Array, size: 128 | 1024, crc: boolean, pad = SUB) {
  const out = new Uint8Array(3 + size + (crc ? 2 : 1));
  out[0] = size === 1024 ? STX : SOH; out[1] = n & 0xff; out[2] = 0xff - (n & 0xff);
  out.fill(pad, 3, 3 + size); out.set(data.subarray(0, size), 3);
  if (crc) { const c = crc16(out, 3, 3 + size); out[3 + size] = c >> 8; out[4 + size] = c & 0xff; } else out[3 + size] = sum8(out, 3, 3 + size);
  return out;
}

type Write = (b: Uint8Array) => void | Promise<void>;
export type Proto = "x" | "x1k" | "y";
const cancelBytes = new Uint8Array([CAN, CAN, CAN, CAN, CAN, 8, 8, 8, 8, 8]);

// Send one file. done(null) when the device took it all, done("reason") when it stopped.
export class XSend {
  private blocks: Uint8Array[] = []; private i = -1; private crc = true; private stage: "start" | "data" | "eot" | "ystart" | "yend" | "done" = "start";
  private tries = 0; private timer: any = null; private cans = 0; sent = 0;
  private write: Write; private file: { name: string; data: Uint8Array }; private proto: Proto; private ackMs: number;
  private on: { progress?: (sent: number, total: number) => void; done: (err: string | null) => void };
  constructor(write: Write, file: { name: string; data: Uint8Array }, proto: Proto, on: { progress?: (sent: number, total: number) => void; done: (err: string | null) => void }, waitMs = 60000, ackMs = 10000) {
    this.write = write; this.file = file; this.proto = proto; this.on = on; this.ackMs = ackMs;
    this.arm(waitMs, "the device did not start receiving within 60 seconds");
  }
  private arm(ms: number, why: string) { clearTimeout(this.timer); this.timer = setTimeout(() => this.fail(why), ms); }
  private fail(why: string) { if (this.stage === "done") return; this.stage = "done"; clearTimeout(this.timer); this.write(cancelBytes); this.on.done(why); }
  cancel() { this.fail("stopped"); }
  private build() {
    const d = this.file.data, size = this.proto === "x" || !this.crc ? 128 : 1024; let n = 1;
    for (let o = 0; o < d.length; o += size) this.blocks.push(block(n++, d.subarray(o, o + size), size as any, this.crc));
    if (!d.length) this.blocks.push(block(1, new Uint8Array(0), 128, this.crc));
  }
  private send(b: Uint8Array) { this.write(b); this.arm(this.ackMs, "the device stopped answering"); }
  private next() { this.i++; this.tries = 0;
    if (this.i < this.blocks.length) { this.send(this.blocks[this.i]); this.sent = Math.min(this.file.data.length, this.i * (this.proto === "x" || !this.crc ? 128 : 1024)); this.on.progress && this.on.progress(this.sent, this.file.data.length); }
    else { this.stage = "eot"; this.sent = this.file.data.length; this.on.progress && this.on.progress(this.sent, this.file.data.length); this.send(new Uint8Array([EOT])); } }
  private header(empty = false) { const meta = new TextEncoder().encode(empty ? "" : `${this.file.name}\0${this.file.data.length} `);
    const b = new Uint8Array(empty ? 0 : meta.length + 1); b.set(meta); return block(0, b, meta.length + 1 > 128 ? 1024 : 128, true, 0); }
  feed(bytes: Uint8Array) {
    for (const x of bytes) {
      if (this.stage === "done") return;
      if (x === CAN) { if (++this.cans >= 2) { this.stage = "done"; clearTimeout(this.timer); this.on.done("the device cancelled the transfer"); } continue; } this.cans = 0;
      if (this.stage === "start") {
        if (this.proto === "y") { if (x === C) { this.crc = true; this.stage = "ystart"; this.send(this.header()); } continue; }
        if (x === C || x === NAK) { this.crc = x === C; this.build(); this.stage = "data"; this.next(); } continue;
      }
      if (this.stage === "ystart") { // block 0 sent: ACK, then the receiver asks again with C for the data
        if (x === ACK) { this.arm(this.ackMs, "the device stopped answering"); continue; }
        if (x === C && !this.blocks.length) { this.build(); this.stage = "data"; this.next(); continue; }
        if (x === NAK) { if (++this.tries > 10) return this.fail("the device kept refusing the file name block"); this.send(this.header()); } continue;
      }
      if (this.stage === "data") {
        if (x === ACK) this.next();
        else if (x === NAK || x === C) { if (++this.tries > 10) return this.fail(`block ${this.i + 1} was refused 10 times`); this.send(this.blocks[this.i]); }
        continue;
      }
      if (this.stage === "eot") {
        if (x === NAK) { if (++this.tries > 10) return this.fail("the device did not take the end of the file"); this.send(new Uint8Array([EOT])); }
        else if (x === ACK) { if (this.proto === "y") { this.stage = "yend"; this.arm(this.ackMs, "the device stopped answering"); } else { this.stage = "done"; clearTimeout(this.timer); this.on.done(null); } }
        continue;
      }
      if (this.stage === "yend") {
        if (x === C) this.send(this.header(true));
        else if (x === ACK) { this.stage = "done"; clearTimeout(this.timer); this.on.done(null); }
      }
    }
  }
}

// Receive one file with Xmodem (CRC, falling back to checksum) or Xmodem-1K. done(null, bytes) or done("reason").
export class XRecv {
  private buf: number[] = []; private got: number[] = []; private expect = 1; private crc = true; private asks = 0; private timer: any = null; private stage: "start" | "data" | "done" = "start";
  private write: Write; private askMs: number; private on: { progress?: (got: number) => void; done: (err: string | null, data?: Uint8Array) => void };
  constructor(write: Write, on: { progress?: (got: number) => void; done: (err: string | null, data?: Uint8Array) => void }, askMs = 3000) { this.write = write; this.on = on; this.askMs = askMs; this.ask(); }
  private ask() { if (this.stage === "done") return;
    if (this.stage === "start") { if (++this.asks > 20) return this.fail("the device did not start sending within a minute"); if (this.asks > 10) this.crc = false; this.write(new Uint8Array([this.crc ? C : NAK])); }
    else { if (++this.asks > 10) return this.fail("the device stopped sending"); this.buf = []; this.write(new Uint8Array([NAK])); }
    clearTimeout(this.timer); this.timer = setTimeout(() => this.ask(), this.stage === "start" ? this.askMs : this.askMs * 3); }
  private fail(why: string) { if (this.stage === "done") return; this.stage = "done"; clearTimeout(this.timer); this.write(cancelBytes); this.on.done(why); }
  cancel() { this.fail("stopped"); }
  feed(bytes: Uint8Array) {
    for (const x of bytes) this.buf.push(x);
    while (this.buf.length && this.stage !== "done") {
      const h = this.buf[0];
      if (h === EOT) { this.buf.shift(); this.write(new Uint8Array([ACK])); this.stage = "done"; clearTimeout(this.timer);
        let end = this.got.length; while (end > 0 && this.got[end - 1] === SUB) end--; this.on.done(null, Uint8Array.from(this.got.slice(0, end))); return; }
      if (h === CAN) { if (this.buf.length < 2) return; if (this.buf[1] === CAN) { this.stage = "done"; clearTimeout(this.timer); this.on.done("the device cancelled the transfer"); return; } this.buf.shift(); continue; }
      if (h !== SOH && h !== STX) { this.buf.shift(); continue; }
      const size = h === STX ? 1024 : 128, len = 3 + size + (this.crc ? 2 : 1); if (this.buf.length < len) return;
      const b = Uint8Array.from(this.buf.splice(0, len)), n = b[1];
      const good = b[2] === 0xff - n && (this.crc ? crc16(b, 3, 3 + size) === ((b[3 + size] << 8) | b[4 + size]) : sum8(b, 3, 3 + size) === b[3 + size]);
      if (!good) { this.write(new Uint8Array([NAK])); continue; }
      this.stage = "data"; this.asks = 0; clearTimeout(this.timer); this.timer = setTimeout(() => this.ask(), this.askMs * 3);
      if (n === (this.expect & 0xff)) { for (let i = 3; i < 3 + size; i++) this.got.push(b[i]); this.expect++; this.on.progress && this.on.progress(this.got.length); this.write(new Uint8Array([ACK])); }
      else if (n === ((this.expect - 1) & 0xff)) this.write(new Uint8Array([ACK]));
      else return this.fail("a block came out of order");
    }
  }
}

// Hex view of bytes from the device: offset-free lines of 16 bytes, then the printable characters.
export function hexLines(b: Uint8Array) {
  const out: string[] = [];
  for (let o = 0; o < b.length; o += 16) { const row = b.subarray(o, o + 16);
    out.push(Array.from(row, x => x.toString(16).padStart(2, "0")).join(" ").padEnd(48) + "  " + Array.from(row, x => x >= 32 && x < 127 ? String.fromCharCode(x) : ".").join("")); }
  return out;
}
// "1b 5b 41", "0x0d0a" or "\x03" typed by the person, as bytes; null when it isn't hex.
export function parseHex(s: string) {
  const t = s.replace(/0x/gi, "").replace(/\\x/gi, "").replace(/[\s,:]/g, "");
  if (!t || t.length % 2 || /[^0-9a-f]/i.test(t)) return null;
  return Uint8Array.from(t.match(/../g)!.map(h => parseInt(h, 16)));
}
