// Remote Desktop inside a session tab (23 Dec 2026): IronRDP, Devolutions' RDP client as WebAssembly, draws the screen.
// Its bytes go through the desktop app (electron/rdp.js), which makes the TCP and TLS connection. The password comes from
// the vault when the session has one, otherwise it is asked here; the sign-in itself (NLA) is done in this page.
// Sound, drives, printers and smart cards aren't in this one: "Open in the Windows App" is still there for those.
import { useEffect, useRef, useState } from "react";
import { Plug, Unplug, Maximize2, Keyboard, Monitor, Download, Clipboard, Expand } from "lucide-react";
import { desktop } from "../../lib/desktop";
import { saveDocAsk } from "../../pdf/store";
import * as C from "../nc";

// Where each key is on a PC keyboard (PS/2 set 1). The remote computer applies its own keyboard layout. 0xE0.. are the extended keys.
const row = (from: number, codes: string) => codes.split(" ").map((c, i) => [c, from + i] as [string, number]);
const KEYS: Record<string, number> = Object.fromEntries([
  ...row(0x01, "Escape Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Enter ControlLeft KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Backquote ShiftLeft Backslash KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight NumpadMultiply AltLeft Space CapsLock F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 NumLock ScrollLock Numpad7 Numpad8 Numpad9 NumpadSubtract Numpad4 Numpad5 Numpad6 NumpadAdd Numpad1 Numpad2 Numpad3 Numpad0 NumpadDecimal"),
  ["IntlBackslash", 0x56], ["F11", 0x57], ["F12", 0x58], ["NumpadEqual", 0x59], ["F13", 0x64], ["F14", 0x65], ["F15", 0x66], ["IntlRo", 0x73], ["IntlYen", 0x7d], ["KanaMode", 0x70], ["Convert", 0x79], ["NonConvert", 0x7b],
  ["NumpadEnter", 0xe01c], ["ControlRight", 0xe01d], ["NumpadDivide", 0xe035], ["PrintScreen", 0xe037], ["AltRight", 0xe038], ["Home", 0xe047], ["ArrowUp", 0xe048], ["PageUp", 0xe049], ["ArrowLeft", 0xe04b], ["ArrowRight", 0xe04d],
  ["End", 0xe04f], ["ArrowDown", 0xe050], ["PageDown", 0xe051], ["Insert", 0xe052], ["Delete", 0xe053], ["MetaLeft", 0xe05b], ["MetaRight", 0xe05c], ["ContextMenu", 0xe05d]] as [string, number][]);
const CTRL = 0x1d, ALT = 0x38, DEL = 0xe053, WIN = 0xe05b, MAC = /Mac/.test(navigator.platform);

// The channel IronRDP opens as a WebSocket. It carries the desktop app's connection instead, so no port is opened on this computer.
const ADDRESS = "wss://rdp.netconfig.invalid/";
class Channel extends EventTarget {
  binaryType = "arraybuffer"; protocol = ""; extensions = ""; bufferedAmount = 0; readyState = 0; url = ADDRESS;
  onopen: any = null; onmessage: any = null; onclose: any = null; onerror: any = null;
  constructor(private R: any, private id: string) { super(); setTimeout(() => { if (this.readyState === 0) { this.readyState = 1; this.tell(new Event("open")); } }); }
  private tell(e: Event) { const f = (this as any)["on" + e.type]; if (f) f.call(this, e); this.dispatchEvent(e); }
  data(b: Uint8Array) { if (this.readyState < 2) this.tell(new MessageEvent("message", { data: b.slice().buffer })); this.R.took(this.id, b.length); }
  ended() { if (this.readyState === 3) return; this.readyState = 3; this.tell(new CloseEvent("close", { code: 1000, wasClean: true })); }
  // IronRDP hands over Blobs, which are read asynchronously, so everything goes through one queue to keep its order.
  private line: Promise<void> = Promise.resolve();
  send(d: any) { if (this.readyState !== 1) return; const b = d instanceof Blob ? d.arrayBuffer() : d instanceof ArrayBuffer ? d.slice(0) : d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength);
    this.line = this.line.then(async () => { const u = new Uint8Array(await b); if (this.readyState === 1) this.R.send(this.id, u); }); }
  close() { this.R.close(this.id); this.ended(); }
}
// IronRDP makes its own WebSocket, so while it connects, one to ADDRESS is given our channel; any other address is an ordinary one.
const waiting: Record<string, Channel> = {};
const Real = window.WebSocket;
const hook = () => { if ((window as any).WebSocket.ncRdp) return;
  const W: any = function (url: any, p?: any) { const u = String(url); if (u.startsWith(ADDRESS)) { const c = waiting[u.slice(ADDRESS.length).split(/[/?]/)[0]]; if (c) return c; throw new Error("no such connection"); } return p === undefined ? new Real(url) : new Real(url, p); };
  W.prototype = Real.prototype; W.CONNECTING = 0; W.OPEN = 1; W.CLOSING = 2; W.CLOSED = 3; W.ncRdp = true; (window as any).WebSocket = W; };

let engine: any = null;   // the 6 MB engine is loaded once, for the first Remote Desktop session
const load = () => engine || (engine = (async () => { const url = new URL("rdp-engine.js", location.href).href, m = await import(/* @vite-ignore */ url); await m.init("WARN"); return m; })().catch((e) => { engine = null; throw e; }));

export async function saveRdpFile(s, setNote) {
  const txt = `full address:s:${s.host}${s.port && +s.port !== 3389 ? `:${s.port}` : ""}\r\nusername:s:${s.user || ""}\r\nprompt for credentials:i:1\r\nadministrative session:i:1\r\n`, name = `${s.name}.rdp`;
  try { const r = await saveDocAsk(new File([txt], name, { type: "application/x-rdp" }), { tool: "NetConfig" }); if (!r) return setNote(`${name} wasn't saved.`); setNote(`${r.name} is saved; open it to connect.`); } catch (e: any) { setNote((e && e.message) || "The .rdp file couldn't be made."); }
}
const why = (e: any) => { const k = e && typeof e.kind === "function" ? e.kind() : -1;
  return k === 1 || k === 2 ? "The user name or password was not accepted." : k === 3 ? "This user isn't allowed to sign in with Remote Desktop." : k === 6 ? "The two sides couldn't agree on a way to sign in."
    : `The Remote Desktop connection couldn't be made.${e && e.message ? ` ${e.message}` : ""}`; };
// "CORP\user" is split into its domain; "user@corp.example" goes as it is.
const split = (u: string) => { const i = u.indexOf("\\"); return i > 0 ? { domain: u.slice(0, i), username: u.slice(i + 1) } : { domain: "", username: u }; };

export function RdpView({ s, vault, vkey, setNote, reg }) {
  const R = desktop() && desktop().rdp, box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), ses = useRef<any>(null), eng = useRef<any>(null), conn = useRef(""), run = useRef(0), clip = useRef<string | null>(null), shareR = useRef(true), size = useRef("");
  const [state, setState] = useState<"off" | "connecting" | "on">("off"), [err, setErr] = useState(""), [ask, setAsk] = useState(false), [pw, setPw] = useState(""), [user, setUser] = useState(s.user || ""), [fit, setFit] = useState(true), [share, setShare] = useState(true), [changed, setChanged] = useState(false), [dim, setDim] = useState("");
  const cred = s.cred && vault && (vault.items || {})[s.cred], where = { host: s.host, port: +(s.port || 3389) };
  shareR.current = share;
  const stop = () => { run.current++; const x = ses.current; ses.current = null; if (x) { try { x.releaseAllInputs(); } catch (e) {} try { x.shutdown(); } catch (e) {} } if (conn.current) R.close(conn.current); conn.current = ""; setState("off"); setAsk(false); };
  useEffect(() => () => stop(), []);

  // The size to ask the remote computer for: this tab in screen pixels, so text is sharp on a Retina screen, with the matching scale.
  const want = () => { const b = box.current!.getBoundingClientRect(), d = Math.max(1, window.devicePixelRatio || 1), n = (v: number, lo: number) => Math.min(8192, Math.max(lo, Math.floor(v * d)));
    return { w: n(b.width, 640) & ~1, h: n(b.height, 480), pct: Math.min(500, Math.max(100, Math.round(d * 100))) }; };
  const signIn = async (username: string, password: string) => {
    const me = ++run.current; setAsk(false); setErr(""); setChanged(false); setState("connecting"); clip.current = null;
    let id = "", said = "", ch: Channel | null = null, over = false; const early: any[] = [];
    const finish = (m: string) => { if (me !== run.current) return; run.current++; ses.current = null; conn.current = ""; if (id) R.close(id); setState("off"); setErr(m); };
    try {
      const m = await load(); if (me !== run.current) return; eng.current = m; hook();
      const r = await R.connect({ ...where, session: s.name }, { onData: (b) => ch ? ch.data(b) : early.push(b),
        onCert: (c) => { if (c.isNew) setNote(`New computer: its certificate ${c.fp} is saved.`); else if (me === run.current) setChanged(true); },
        onEnd: (t) => { over = true; said = t || ""; if (ch) ch.ended(); if (!ses.current && said) finish(said); } });
      if (!r || !r.ok) return finish((r && r.message) || "The Remote Desktop connection couldn't be opened.");
      if (me !== run.current) return R.close(r.id);
      id = conn.current = r.id; if (over) return finish(said || "The remote computer closed the connection.");
      ch = waiting[id] = new Channel(R, id); early.forEach((b) => ch!.data(b));
      const z = want(), who = split(username), B = m.Backend; size.current = `${z.w}x${z.h}`;
      const b = new B.SessionBuilder().destination(`${where.host.includes(":") ? `[${where.host}]` : where.host}:${where.port}`).proxyAddress(ADDRESS + id).authToken("local")
        .desktopSize(new B.DesktopSize(z.w, z.h)).renderCanvas(canvas.current).setCursorStyleCallbackContext(null)
        .setCursorStyleCallback((kind, data, x, y) => { if (canvas.current) canvas.current.style.cursor = kind === "none" ? "none" : kind === "url" && data ? `url(${data}) ${x || 0} ${y || 0}, default` : "default"; })
        .canvasResizedCallback(() => canvas.current && setDim(`${canvas.current.width}×${canvas.current.height}`))
        .remoteClipboardChangedCallback((c) => { if (!shareR.current || me !== run.current) return; const it = c.items().find((i) => /^text\/plain/.test(i.mimeType())); if (!it) return; const t = String(it.value()); clip.current = t; navigator.clipboard.writeText(t).catch(() => {}); })
        .forceClipboardUpdateCallback(() => { clip.current = null; toRemote(); })
        .extension(m.credentialsCallback(() => ({ username: who.username, password, ...(who.domain ? { domain: who.domain } : {}) })))
        .extension(m.displayControl(true)).extension(m.desktopScaleFactor(z.pct)).extension(m.clientName("NetConfig"));
      let x; try { x = await b.connect(); } finally { delete waiting[id]; }
      if (me !== run.current) { try { x.shutdown(); } catch (e) {} return; }
      ses.current = x; setState("on"); const got = x.desktopSize(); setDim(`${got.width}×${got.height}`); canvas.current!.focus();
      const end = await x.run(); const t = end && end.reason ? end.reason() : ""; finish(said || (t ? `The session ended: ${t}` : "The session ended."));
    } catch (e: any) { finish(said || why(e)); }
  };
  const connect = async () => { if (state !== "off") return; setErr("");
    if (cred && vkey && user) { try { return signIn(user, await C.open(vkey, cred)); } catch (e: any) { if (e && e.vault) setErr(e.message); } }
    setAsk(true); };
  // live() is about text: broadcast, scripts and the like type into live sessions, and this isn't one.
  useEffect(() => { if (reg) reg({ live: () => false, connect }); });

  // The remote desktop follows the tab's size, once the size has settled.
  useEffect(() => { if (state !== "on" || !box.current) return; let t: any = null;
    const o = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => { const x = ses.current; if (!x || !box.current || !box.current.clientWidth) return; const z = want(), k = `${z.w}x${z.h}`; if (k === size.current) return; size.current = k; try { x.resize(z.w, z.h, z.pct); } catch (e) {} }, 400); });
    o.observe(box.current); return () => { clearTimeout(t); o.disconnect(); }; }, [state]);

  const inputs = (...ev: any[]) => { const x = ses.current, B = eng.current && eng.current.Backend; if (!x) return; const t = new B.InputTransaction(); ev.forEach((e) => t.addEvent(e)); try { x.applyInputs(t); } catch (e) {} };
  const D = () => eng.current.Backend.DeviceEvent;
  const chord = (...k: number[]) => { if (!ses.current) return; inputs(...k.map((c) => D().keyPressed(c)), ...[...k].reverse().map((c) => D().keyReleased(c))); canvas.current && canvas.current.focus(); };
  const toRemote = async () => { if (!shareR.current || !eng.current) return; let t = ""; try { t = await navigator.clipboard.readText(); } catch (e) { return; }
    const x = ses.current; if (!x || t === clip.current) return; clip.current = t; const d = new eng.current.Backend.ClipboardData(); if (t) d.addText("text/plain", t); try { await x.onClipboardPaste(d); } catch (e) {} };
  const key = async (e: any, down: boolean) => { const c = KEYS[e.code]; if (!ses.current || c === undefined) return; e.preventDefault(); e.stopPropagation();
    // On a Mac, Cmd+C, Cmd+V and the like do what Ctrl does there. macOS sends no key-up for a letter held with Cmd, so the whole press is sent at once.
    if (MAC && /^Meta/.test(e.code)) return;
    if (MAC && e.metaKey) { if (!down) return; if (e.code === "KeyV") await toRemote(); return chord(...(e.shiftKey ? [CTRL, 0x2a] : [CTRL]), c); }
    if (down && e.code === "KeyV" && e.ctrlKey) await toRemote();
    inputs(down ? D().keyPressed(c) : D().keyReleased(c)); };
  const at = (e: any) => { const c = canvas.current!, r = c.getBoundingClientRect(), n = (v: number, m: number) => Math.min(m - 1, Math.max(0, Math.round(v))); return D().mouseMove(n((e.clientX - r.left) * c.width / r.width, c.width), n((e.clientY - r.top) * c.height / r.height, c.height)); };
  const wheel = (e: any) => { if (!ses.current) return; e.preventDefault(); const u = e.deltaMode === 0 ? 0 : e.deltaMode === 1 ? 1 : 2, ev: any[] = []; if (e.deltaY) ev.push(D().wheelRotations(true, -e.deltaY, u)); if (e.deltaX) ev.push(D().wheelRotations(false, -e.deltaX, u)); inputs(...ev); };
  useEffect(() => { const c = canvas.current; if (!c) return; c.addEventListener("wheel", wheel, { passive: false }); return () => c.removeEventListener("wheel", wheel); }, []);

  if (!R || !R.connect) return <div className="p-4 text-xs text-slate-400" id="ncfRdp">Remote Desktop opens in the NetConfig desktop app.</div>;
  const outside = async () => { const r = await R.open({ ...where, user: s.user || "", session: s.name }); if (r && r.ok) setNote(`Remote Desktop to ${s.host} is open in ${r.client}.`); else setErr((r && r.message) || "Remote Desktop couldn't be opened."); };
  const trust = async () => { await R.forget(where); setChanged(false); setErr(""); setNote("The saved certificate is removed. Connect again to trust the new one."); };
  const btn = "px-2 py-0.5 rounded text-[10px] flex items-center gap-1", on = state === "on";
  return <div className="flex flex-col h-full min-h-[400px]" id="ncfRdp" data-rdpstate={state}>
    <div className="flex flex-wrap items-center gap-2 px-2 py-1 text-[11px] bg-slate-800">
      {state === "off" ? <button type="button" data-connect onClick={connect} className={`${btn} text-white bg-emerald-600 hover:bg-emerald-500`}><Plug className="w-3 h-3" />Connect</button>
        : <button type="button" data-rdpstop onClick={stop} className={`${btn} bg-slate-700`}><Unplug className="w-3 h-3" />Disconnect</button>}
      <span className="text-slate-400">Remote Desktop {s.host}:{s.port || 3389}{on && dim ? ` · ${dim}` : ""}{state === "connecting" ? " · connecting…" : ""}</span>
      <label className="flex items-center gap-1 text-slate-400"><input type="checkbox" aria-label="Fit to the window" checked={fit} onChange={(e) => setFit(e.target.checked)} /><Maximize2 className="w-3 h-3" />Fit</label>
      <label className="flex items-center gap-1 text-slate-400" title="Text copied on one computer can be pasted on the other"><input type="checkbox" aria-label="Share the clipboard" checked={share} onChange={(e) => setShare(e.target.checked)} /><Clipboard className="w-3 h-3" />Share clipboard</label>
      <button type="button" disabled={!on} onClick={() => chord(CTRL, ALT, DEL)} className={`${btn} bg-slate-700 disabled:opacity-50`}><Keyboard className="w-3 h-3" />Ctrl+Alt+Del</button>
      <button type="button" disabled={!on} onClick={() => chord(WIN)} className={`${btn} bg-slate-700 disabled:opacity-50`}>Windows key</button>
      <button type="button" disabled={!on} onClick={() => box.current && box.current.requestFullscreen().then(() => canvas.current && canvas.current.focus()).catch(() => {})} className={`${btn} bg-slate-700 disabled:opacity-50`}><Expand className="w-3 h-3" />Full screen</button>
      <button type="button" data-rdpopen onClick={outside} title="With sound, drives, printers and smart cards" className={`${btn} bg-slate-700`}><Monitor className="w-3 h-3" />{MAC ? "Open in the Windows App" : "Open in this computer's client"}</button>
      <button type="button" onClick={() => saveRdpFile(s, setNote)} className={`${btn} bg-slate-700`}><Download className="w-3 h-3" />.rdp file</button>
    </div>
    {ask && <form className="flex items-center gap-2 px-2 py-1.5 text-[11px] bg-slate-900" id="ncfRdpAsk" onSubmit={(e) => { e.preventDefault(); const p = pw; setPw(""); signIn(user.trim(), p); }}>
      <input aria-label="Remote Desktop user" autoFocus={!user} className="nc2-in h-6 rounded px-1" value={user} placeholder="User or DOMAIN\user" onChange={(e) => setUser(e.target.value)} />
      <input aria-label="Remote Desktop password" type="password" autoFocus={!!user} className="nc2-in h-6 rounded px-1" value={pw} placeholder="Password" onChange={(e) => setPw(e.target.value)} />
      <button type="submit" data-rdppw disabled={!user.trim()} className={`${btn} bg-blue-600 text-white disabled:opacity-50`}>Sign in</button></form>}
    {err && <p role="alert" className="px-2 py-1 text-[11px] text-red-300 flex items-center gap-2">{err}{changed && <button type="button" data-rdptrust onClick={trust} title="Only trust it if you know the computer was reinstalled or its certificate was renewed." className={`${btn} text-white bg-red-700 hover:bg-red-600`}>Trust the new certificate</button>}</p>}
    <div ref={box} className={`flex-1 min-h-0 ${fit ? "overflow-hidden" : "overflow-auto"} flex`} style={{ background: "#1e1e1e" }}>
      <canvas ref={canvas} tabIndex={0} aria-label={`Screen of ${s.name}`} className="m-auto outline-none" style={{ visibility: on ? "visible" : "hidden", maxWidth: fit ? "100%" : "none", maxHeight: fit ? "100%" : "none", ...(fit ? {} : { width: canvas.current ? canvas.current.width / (window.devicePixelRatio || 1) : undefined }) }}
        onKeyDown={(e) => key(e, true)} onKeyUp={(e) => key(e, false)} onFocus={toRemote} onBlur={() => { try { ses.current && ses.current.releaseAllInputs(); } catch (e) {} }} onContextMenu={(e) => e.preventDefault()}
        onPointerMove={(e) => ses.current && inputs(at(e))} onPointerDown={(e) => { if (!ses.current) return; e.preventDefault(); canvas.current!.focus(); canvas.current!.setPointerCapture(e.pointerId); inputs(at(e), D().mouseButtonPressed(e.button)); }}
        onPointerUp={(e) => ses.current && inputs(at(e), D().mouseButtonReleased(e.button))} />
    </div>
  </div>;
}
