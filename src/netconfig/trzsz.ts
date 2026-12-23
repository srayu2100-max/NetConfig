// trzsz (23 Dec 2026): trz and tsz on a server, like rz and sz but they also work inside tmux and take whole folders. The
// trzsz package does the protocol; this wraps it so a session treats it like the other transfers. It opens the file or
// folder window itself, which needs a click, so the session shows a button first and only then calls start().
import { TrzszFilter } from "trzsz";
// The "save the cursor" code in front of it (ESC 7) stays in the output: the device goes back there to write its result.
const START = /::TRZSZ:TRANSFER:([SRD]):(\d+\.\d+\.\d+)(:\d+)?(?::\d+)?\r?\n?/;
const seen = new Set<string>();
export type TrzszStart = { at: number; end: number; text: string; mode: "S" | "R" | "D" };
// tmux draws the start line again when the window changes; each one counts once.
export function trzszStart(text: string): TrzszStart | null { const m = START.exec(text); if (!m) return null; const id = m[3] || ""; if (id.length > 8) { if (seen.has(id)) return null; seen.add(id); }
  return { at: m.index, end: m.index + m[0].length, text: m[0], mode: m[1] as any }; }
export const TRZSZ_ASK = { S: "The device wants to send files (tsz)", R: "The device is ready to receive files (trz)", D: "The device is ready to receive a folder (trz -d)" };
export const TRZSZ_PICK = { S: "Choose where to save…", R: "Choose the files…", D: "Choose the folder…" };

export class Trzsz { private f: any; private on = false; private tick: any = null; private write: (b: Uint8Array) => void; private s: TrzszStart; private o: { bar: (x: string) => void; text: (x: string) => void; done: (stopped: boolean) => void; cols: number }; private stopped = false;
  constructor(write: (b: Uint8Array) => void, s: TrzszStart, o: { bar: (x: string) => void; text: (x: string) => void; done: (stopped: boolean) => void; cols: number }) { this.write = write; this.s = s; this.o = o; }
  private str(x: any) { return typeof x === "string" ? x : new TextDecoder().decode(x); }
  start() { if (this.f) return; const enc = new TextEncoder();
    // The progress bar is drawn on the screen only; what the device prints after the transfer is ordinary output.
    this.f = new TrzszFilter({ writeToTerminal: (x: any) => { const t = this.str(x); if (this.f.isTransferringFiles()) this.o.bar(t); else this.o.text(t); }, sendToServer: (x: any) => this.write(typeof x === "string" ? enc.encode(x) : x), terminalColumns: this.o.cols } as any);
    const o = this.o.text; this.o.text = () => {}; this.f.processServerOutput(this.s.text); this.o.text = o;   // the start line itself isn't shown
    const t0 = Date.now(); this.tick = setInterval(() => { if (this.f.isTransferringFiles()) this.on = true; else if (this.on || Date.now() - t0 > 3000) { clearInterval(this.tick); this.o.done(this.stopped); } }, 100); }
  feed(b: Uint8Array) { if (this.f) this.f.processServerOutput(b); else this.o.text(this.str(b)); }
  // Before the start, Ctrl+C ends trz or tsz on the device; during it, trzsz tells the device itself.
  cancel() { this.stopped = true; if (this.f && this.f.isTransferringFiles()) this.f.stopTransferringFiles(); else { clearInterval(this.tick); this.write(Uint8Array.of(3)); this.o.done(true); } }
}
