// VNC inside a session tab (the plan's "every row a Yes", 6 Dec 2026): noVNC draws the remote screen; its bytes go
// through the desktop app (electron/vnc.js) to the VNC server, so no websockify proxy is needed. The password comes
// from the vault when the session has one, otherwise it is asked here.
import { useEffect, useRef, useState } from "react";
import RFB from "@novnc/novnc";
import { Plug, Unplug, Maximize2, Keyboard, Clipboard } from "lucide-react";
import { desktop } from "../../lib/desktop";
import * as C from "../nc";

// A WebSocket-like channel over the desktop app's IPC, which noVNC accepts in place of a WebSocket.
class IpcChannel {
  binaryType = "arraybuffer"; protocol = ""; readyState = "connecting";
  onopen: any = null; onmessage: any = null; onclose: any = null; onerror: any = null;
  private q: ArrayBuffer[] = []; private id = ""; private V: any;
  constructor(V) { this.V = V; }
  start(id) { this.id = id; this.readyState = "open"; this.onopen && this.onopen({}); }
  data(b: Uint8Array) { const ab = b.slice().buffer as ArrayBuffer; if (this.onmessage) { this.flush(); this.onmessage({ data: ab }); } else this.q.push(ab); }
  flush() { while (this.q.length && this.onmessage) this.onmessage({ data: this.q.shift() }); }
  ended() { if (this.readyState === "closed") return; this.readyState = "closed"; this.onclose && this.onclose({ code: 1000, reason: "", wasClean: true }); }
  send(d) { const b = d instanceof ArrayBuffer ? new Uint8Array(d) : new Uint8Array(d.buffer || d, d.byteOffset || 0, d.byteLength ?? d.length); this.V.send(this.id, b); }
  close() { if (this.id) this.V.close(this.id); this.ended(); }
}

export function VncView({ s, vault, vkey, setNote }) {
  const V = desktop() && desktop().vnc, box = useRef<HTMLDivElement>(null), rfb = useRef<any>(null);
  const [state, setState] = useState<"off" | "connecting" | "on">("off"), [err, setErr] = useState(""), [ask, setAsk] = useState<null | { user: boolean }>(null), [pw, setPw] = useState(""), [user, setUser] = useState(s.user || ""), [scale, setScale] = useState(true), [viewOnly, setViewOnly] = useState(false), [name, setName] = useState("");
  const cred = s.cred && vault && (vault.items || {})[s.cred];
  const stop = () => { try { rfb.current && rfb.current.disconnect(); } catch (e) {} rfb.current = null; setState("off"); setAsk(null); };
  useEffect(() => () => stop(), []);
  useEffect(() => { if (rfb.current) { rfb.current.scaleViewport = scale; rfb.current.viewOnly = viewOnly; } }, [scale, viewOnly]);
  if (!V) return <div className="p-4 text-xs text-slate-400" id="ncfVnc">VNC opens in the NetConfig desktop app.</div>;
  const connect = async () => { setErr(""); setState("connecting"); const ch = new IpcChannel(V);
    const r = await V.open({ host: s.host, port: +(s.port || 5900), session: s.name }, (b) => ch.data(b), () => ch.ended());
    if (!r || !r.ok) { setState("off"); return setErr((r && r.message) || "The VNC connection couldn't be opened."); }
    const R = new (RFB as any)(box.current, ch, { shared: true });
    R.scaleViewport = scale; R.viewOnly = viewOnly; R.background = "#1e1e1e"; rfb.current = R; ch.start(r.id);
    R.addEventListener("connect", () => { setState("on"); setAsk(null); });
    R.addEventListener("desktopname", (e) => setName(e.detail.name || ""));
    R.addEventListener("disconnect", (e) => { rfb.current = null; setState("off"); setAsk(null); if (!e.detail.clean) setErr("The VNC connection ended."); });
    R.addEventListener("securityfailure", (e) => setErr(`The VNC server refused the sign-in${e.detail.reason ? `: ${e.detail.reason}` : ""}.`));
    R.addEventListener("credentialsrequired", async (e) => { const types = (e.detail && e.detail.types) || ["password"], needUser = types.includes("username");
      if (cred && vkey && !needUser) { try { R.sendCredentials({ password: await C.open(vkey, cred) }); return; } catch (x: any) { if (x && x.vault) setErr(x.message); } }
      setAsk({ user: needUser }); });
  };
  const sendCreds = () => { if (!rfb.current) return; rfb.current.sendCredentials(ask && ask.user ? { username: user, password: pw } : { password: pw }); setPw(""); setAsk(null); };
  const btn = "px-2 py-0.5 rounded text-[10px] flex items-center gap-1";
  return <div className="flex flex-col h-full min-h-[400px]" id="ncfVnc" data-vncstate={state}>
    <div className="flex flex-wrap items-center gap-2 px-2 py-1 text-[11px] bg-slate-800">
      {state === "off" ? <button type="button" data-connect onClick={connect} className={`${btn} text-white bg-emerald-600 hover:bg-emerald-500`}><Plug className="w-3 h-3" />Connect</button>
        : <button type="button" data-vncstop onClick={stop} className={`${btn} bg-slate-700`}><Unplug className="w-3 h-3" />Disconnect</button>}
      <span className="text-slate-400">VNC {s.host}:{s.port || 5900}{name ? ` · ${name}` : ""}{state === "connecting" ? " · connecting…" : ""}</span>
      <label className="flex items-center gap-1 text-slate-400"><input type="checkbox" aria-label="Fit to the window" checked={scale} onChange={(e) => setScale(e.target.checked)} /><Maximize2 className="w-3 h-3" />Fit</label>
      <label className="flex items-center gap-1 text-slate-400"><input type="checkbox" aria-label="View only" checked={viewOnly} onChange={(e) => setViewOnly(e.target.checked)} />View only</label>
      <button type="button" disabled={state !== "on"} onClick={() => rfb.current && rfb.current.sendCtrlAltDel()} className={`${btn} bg-slate-700 disabled:opacity-50`}><Keyboard className="w-3 h-3" />Ctrl+Alt+Del</button>
      <button type="button" disabled={state !== "on"} onClick={async () => { try { const t = await navigator.clipboard.readText(); rfb.current && rfb.current.clipboardPasteFrom(t); setNote("The clipboard is sent to the remote computer."); } catch (e) {} }} className={`${btn} bg-slate-700 disabled:opacity-50`}><Clipboard className="w-3 h-3" />Send clipboard</button>
    </div>
    {ask && <div className="flex items-center gap-2 px-2 py-1.5 text-[11px] bg-slate-900" id="ncfVncAsk">{ask.user && <input aria-label="VNC user" className="nc2-in h-6 rounded px-1" value={user} placeholder="User" onChange={(e) => setUser(e.target.value)} />}
      <input aria-label="VNC password" type="password" autoFocus className="nc2-in h-6 rounded px-1" value={pw} placeholder="VNC password" onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") sendCreds(); }} />
      <button type="button" data-vncpw onClick={sendCreds} className={`${btn} bg-blue-600 text-white`}>Sign in</button></div>}
    {err && <p role="alert" className="px-2 py-1 text-[11px] text-red-300">{err}</p>}
    <div ref={box} className="flex-1 min-h-0" style={{ background: "#1e1e1e" }} />
  </div>;
}
