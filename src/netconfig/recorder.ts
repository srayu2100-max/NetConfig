// Records a terminal tab (the market report's Should 29). The desktop app keeps the recording (electron/recording.js:
// passwords taken out, encrypted, its fingerprint in the audit log); this gives it what the terminal shows. Used by
// device sessions (screens/Session.tsx) and the terminal on this computer (screens/LocalTerm.tsx).
import { useEffect, useRef, useState } from "react";
import { desktop } from "../lib/desktop";

export type Recorder = { can: boolean; on: boolean; id: () => string | null; start: () => Promise<boolean>; stop: () => void; connected: (auto: boolean) => void; ended: () => void;
  data: (t: string) => void; size: (c: number, r: number) => void; mark: (t: string, via?: string) => void; hide: (...s: any[]) => void };

// info() answers { session, host, proto }; term() the xterm on the page. setErr shows why a recording couldn't start.
export function useRecorder(info: () => any, term: () => any, setNote: (s: string) => void, setErr: (s: string) => void): Recorder {
  const api = desktop() && desktop().rec, idR = useRef<string | null>(null), busy = useRef(false), want = useRef(false), secrets = useRef(new Set<string>()), [on, setOn] = useState(false);
  const end = () => { const id = idR.current; idR.current = null; setOn(false); if (id && api) api.stop(id).catch(() => {}); return !!id; };
  const start = async () => { if (!api || idR.current || busy.current) return false; busy.current = true;
    try { const t = term(); let id: string | null = null, over = "";
      const r = await api.start({ ...info(), cols: t ? t.cols : 80, rows: t ? t.rows : 24, hide: [...secrets.current] }, (x) => { over = (x && x.why) || "it ended"; if (id && idR.current === id) { idR.current = null; want.current = false; setOn(false); setErr(`The recording stopped: ${over}. What was recorded until then is kept.`); } });
      if (!r || !r.ok) { setErr((r && r.message) || "The recording couldn't be started."); return false; }
      if (over) return false; id = r.id; idR.current = r.id; setOn(true); setErr("");
      // What is already on the screen comes first, so the replay doesn't start in the middle of nothing.
      if (t) { const b = t.buffer.active, L: string[] = []; for (let i = b.baseY; i <= b.baseY + b.cursorY; i++) { const l = b.getLine(i); L.push(l ? l.translateToString(true) : ""); } const s = L.join("\r\n"); if (s.trim()) api.data(r.id, s); }
      return true; } catch (e) { setErr("The recording couldn't be started."); return false; } finally { busy.current = false; } };
  useEffect(() => () => { end(); }, []);
  return { can: !!api, on, id: () => idR.current,
    start: async () => { want.current = true; const ok = await start(); if (!ok && !idR.current) want.current = false; return ok; },
    stop: () => { want.current = false; if (end()) setNote("The recording is saved in Tools › Session recordings."); },
    // The session connected: record when it is set to, or when a recording was going when the link dropped.
    connected: (auto) => { if (auto || want.current) start(); }, ended: () => { end(); },
    data: (t) => { if (idR.current) api.data(idR.current, t); }, size: (c, r) => { if (idR.current) api.size(idR.current, c, r); },
    mark: (t, via = "") => { if (idR.current) api.mark(idR.current, t, via); },
    hide: (...list) => { for (const s of list) if (s && String(s).length > 3 && !secrets.current.has(String(s))) { secrets.current.add(String(s)); if (idR.current) api.hide(idR.current, String(s)); } } };
}
